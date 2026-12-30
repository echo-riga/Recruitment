// Standalone Apps Script. Configure Script Properties before running install().
function callServer(data) {
  const props = PropertiesService.getScriptProperties();
  const url = props.getProperty("WEBHOOK_URL");
  const key = props.getProperty("GMAIL_WEBHOOK_SECRET");
  if (!/^https:\/\/[^/]+\/api\/webhooks\/gmail$/.test(url) || !key)
    throw new Error("Check WEBHOOK_URL and GMAIL_WEBHOOK_SECRET.");
  const response = UrlFetchApp.fetch(url, {
    method: "post",
    contentType: "application/json",
    payload: JSON.stringify(data),
    headers: { "X-Gmail-Secret": key },
    followRedirects: false,
    muteHttpExceptions: true,
  });
  if (response.getResponseCode() !== 200)
    throw new Error("Gmail endpoint returned " + response.getResponseCode());
  return JSON.parse(response.getContentText());
}

function install() {
  if (!callServer({ check: true }).enabled)
    throw new Error("Enable both switches in Settings first.");
  const props = PropertiesService.getScriptProperties();
  if (!props.getProperty("start"))
    props.setProperty("start", String(Date.now()));
  if (!GmailApp.getUserLabelByName("RDFS-Review"))
    GmailApp.createLabel("RDFS-Review");
  // Create first so a failed upgrade leaves the existing schedule in place.
  const previous = ScriptApp.getProjectTriggers().filter(
    (t) =>
      t.getHandlerFunction() === "poll" &&
      t.getTriggerSource() === ScriptApp.TriggerSource.CLOCK,
  );
  ScriptApp.newTrigger("poll").timeBased().everyMinutes(1).create();
  for (const trigger of previous) ScriptApp.deleteTrigger(trigger);
}

function address(value) {
  const raw = (value || "").trim().toLowerCase();
  const email = (raw.match(/^[^<>]*<([^<>]+)>$/) || [null, raw])[1];
  return /^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ? email : "";
}

// Google passes an event object to timed triggers. Never treat it as a scope.
function poll() {
  return runPoll_(null, 0);
}

// Run once from the editor to authorize and check the mailbox owner's profile.
// This does not poll Gmail. Never return the Google identity token to the app.
function checkMailboxProfile() {
  const profile = mailboxProfile_();
  console.log(
    profile.photo ? "Mailbox photo available." : "No mailbox photo returned.",
  );
}

function mailboxProfile_() {
  const email = address(Session.getEffectiveUser().getEmail());
  if (!email) throw new Error("Mailbox owner unavailable.");
  const token = ScriptApp.getIdentityToken();
  const claims = token
    ? JSON.parse(
        Utilities.newBlob(
          Utilities.base64DecodeWebSafe(token.split(".")[1]),
        ).getDataAsString("UTF-8"),
      )
    : {};
  if (claims.email && address(claims.email) !== email)
    throw new Error("Mailbox mismatch.");
  if (claims.email && claims.name && claims.picture)
    return { email, name: claims.name, photo: claims.picture };

  // Google may omit optional profile fields from the ID token.
  try {
    const response = UrlFetchApp.fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: "Bearer " + ScriptApp.getOAuthToken() },
        followRedirects: false,
        muteHttpExceptions: true,
      },
    );
    if (response.getResponseCode() === 200) {
      const info = JSON.parse(response.getContentText());
      if (address(info.email) === email)
        return {
          email,
          name: info.name || claims.name,
          photo: info.picture || claims.picture,
        };
    }
  } catch {
    // Keep the verified profile fields available during an outage.
  }
  return claims.email
    ? { email, name: claims.name, photo: claims.picture }
    : { email };
}

function doPost(e) {
  const respond = (data) =>
    ContentService.createTextOutput(JSON.stringify(data)).setMimeType(
      ContentService.MimeType.JSON,
    );
  let request;
  try {
    const raw = e.postData.contents;
    if (raw.length > 1024) throw new Error();
    request = JSON.parse(raw);
    const { scope, time, signature } = request;
    if (
      typeof scope !== "string" ||
      !scope ||
      (scope !== "all" && scope !== "profile" && address(scope) !== scope) ||
      !Number.isSafeInteger(time) ||
      Math.abs(Date.now() - time) > 60000 ||
      typeof signature !== "string"
    )
      throw new Error();
    const secret = PropertiesService.getScriptProperties().getProperty(
      "GMAIL_WEBHOOK_SECRET",
    );
    if (!secret || secret.length < 32) throw new Error();
    const expected = Utilities.base64Encode(
      Utilities.computeHmacSha256Signature(
        (scope === "profile" ? "gmail-profile-v1\n" : "gmail-poll-v1\n") +
          time +
          "\n" +
          scope,
        secret,
        Utilities.Charset.UTF_8,
      ),
    );
    let difference = expected.length ^ signature.length;
    for (let i = 0; i < expected.length; i++)
      difference |= expected.charCodeAt(i) ^ signature.charCodeAt(i);
    if (difference !== 0) throw new Error();
  } catch {
    return respond({ status: "denied" });
  }
  try {
    if (request.scope === "profile") return respond(mailboxProfile_());
    return respond(
      runPoll_(request.scope === "all" ? null : request.scope, request.time),
    );
  } catch (error) {
    if (request.scope === "profile")
      console.error("Mailbox profile unavailable.");
    else console.error("Manual Gmail poll failed", error.message);
    return respond({ status: "failed" });
  }
}

function runPoll_(tester, requestTime) {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    console.log("Poll skipped because another run is active.");
    return { status: "busy" };
  }
  const counts = {
    threadsFound: 0,
    alreadyProcessed: 0,
    draft: 0,
    outsidePollWindow: 0,
    outsideInbox: 0,
    ownMessage: 0,
    automatedOrInvalidSender: 0,
    manualReview: 0,
    noReply: 0,
    sent: 0,
  };
  let disabled = false;
  try {
    const props = PropertiesService.getScriptProperties();
    const now = Date.now();
    if (requestTime) {
      const last = Number(props.getProperty("lastManualPoll"));
      if (requestTime <= last + 10000) return { status: "busy" };
      props.setProperty("lastManualPoll", String(requestTime));
    }
    const start = Number(props.getProperty("start"));
    if (!start && requestTime) return { status: "install" };
    if (!start) throw new Error("Run install first.");
    const since = Math.max(
      start,
      Number(props.getProperty("cursor")) - 600000,
      now - 172800000,
    );
    const mine = [
      Session.getEffectiveUser().getEmail(),
      ...GmailApp.getAliases(),
    ].map(address);
    const review = GmailApp.getUserLabelByName("RDFS-Review");
    const state = props.getProperties();
    for (const k in state)
      if (k.startsWith("seen_") && Number(state[k]) < now - 259200000)
        props.deleteProperty(k);
    const threads = GmailApp.search(
      "in:inbox after:" +
        Math.floor(since / 1000) +
        " -label:RDFS-Review" +
        (tester ? ' from:"' + tester + '"' : ""),
      0,
      101,
    );
    counts.threadsFound = threads.length;
    if (threads.length > 100)
      throw new Error("Over 100 threads. Review and archive backlog first.");
    if (threads.length && !callServer({ check: true }).enabled) {
      disabled = true;
      return { status: "disabled" };
    }
    for (const thread of threads) {
      const messages = thread.getMessages();
      const msg = messages[messages.length - 1];
      // Search matches entire threads. Only the newest sender may trigger a test.
      if (tester && address(msg.getFrom()) !== tester) continue;
      const mid = msg.getId();
      const key = "seen_" + mid;
      if (state[key]) {
        counts.alreadyProcessed++;
        continue;
      }
      if (msg.isDraft()) {
        counts.draft++;
        continue;
      }
      if (msg.getDate().getTime() < since) {
        counts.outsidePollWindow++;
        continue;
      }
      if (!msg.isInInbox()) {
        counts.outsideInbox++;
        continue;
      }
      const sender = address(msg.getFrom());
      if (sender && mine.includes(sender)) {
        counts.ownMessage++;
        continue;
      }
      if (
        !sender ||
        /^(?:no[-_.]?reply|mailer-daemon|postmaster|notifications?)@/.test(
          sender,
        ) ||
        msg.getHeader("List-Id") ||
        msg.getHeader("List-Unsubscribe") ||
        /bulk|list|junk/i.test(msg.getHeader("Precedence")) ||
        !/^(no)?$/i.test(msg.getHeader("Auto-Submitted") || "")
      ) {
        counts.automatedOrInvalidSender++;
        continue;
      }
      if (
        (msg.getReplyTo() && address(msg.getReplyTo()) !== sender) ||
        msg.getCc() ||
        msg.getTo().includes(",") ||
        messages.some((m) => ![sender, ...mine].includes(address(m.getFrom())))
      ) {
        thread.addLabel(review);
        counts.manualReview++;
        continue;
      }
      const files = msg.getAttachments({ includeInlineImages: false });
      const hasCv =
        files.length === 1 &&
        /\.(pdf|docx)$/i.test(files[0].getName()) &&
        files[0].getSize() <= 3145728;
      const data = {
        sender,
        thread: messages[0].getId(),
        mid,
        receivedAt: msg.getDate().toISOString(),
        subject: msg.getSubject().slice(0, 500),
        text: msg.getPlainBody().slice(0, 12000),
        hasCv,
        rejected: !!files.length && !hasCv,
      };
      let result = callServer(data);
      if (result.upload && hasCv) {
        data.cv = Utilities.base64Encode(files[0].getBytes());
        result = callServer(data);
      }
      if (result.enabled === false) {
        disabled = true;
        return { status: "disabled" };
      }
      if (result.manual) {
        thread.addLabel(review);
        counts.manualReview++;
      }
      if (result.reply) {
        const current = thread.refresh().getMessages();
        if (current[current.length - 1].getId() !== mid) {
          thread.addLabel(review);
          counts.manualReview++;
          continue;
        }
        // Claim before delivery. Ambiguous delivery failures require manual review.
        props.setProperty(key, String(now));
        try {
          msg.reply(result.reply);
          counts.sent++;
        } catch (error) {
          thread.addLabel(review);
          throw error;
        }
      } else {
        props.setProperty(key, String(now));
        if (!result.manual) counts.noReply++;
      }
    }
    if (!tester) props.setProperty("cursor", String(now));
    return {
      status: "ok",
      sent: counts.sent,
      noReply: counts.noReply,
      manualReview: counts.manualReview,
      alreadyProcessed: counts.alreadyProcessed,
    };
  } finally {
    lock.releaseLock();
    console.log("Gmail poll " + JSON.stringify({ disabled, ...counts }));
  }
}
