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
  if (
    !ScriptApp.getProjectTriggers().some(
      (t) => t.getHandlerFunction() === "poll",
    )
  )
    ScriptApp.newTrigger("poll").timeBased().everyMinutes(5).create();
}

function address(value) {
  const raw = (value || "").trim().toLowerCase();
  const email = (raw.match(/^[^<>]*<([^<>]+)>$/) || [null, raw])[1];
  return /^[a-z0-9_+.'%-]+@[a-z0-9.-]+\.[a-z]{2,}$/.test(email) ? email : "";
}

function poll() {
  const lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) {
    console.log("Poll skipped because another run is active.");
    return;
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
    const start = Number(props.getProperty("start"));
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
      "in:inbox after:" + Math.floor(since / 1000) + " -label:RDFS-Review",
      0,
      101,
    );
    counts.threadsFound = threads.length;
    if (threads.length > 100)
      throw new Error("Over 100 threads. Review and archive backlog first.");
    if (threads.length && !callServer({ check: true }).enabled) {
      disabled = true;
      return;
    }
    for (const thread of threads) {
      const messages = thread.getMessages();
      const msg = messages[messages.length - 1];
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
        return;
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
    props.setProperty("cursor", String(now));
  } finally {
    lock.releaseLock();
    console.log("Gmail poll " + JSON.stringify({ disabled, ...counts }));
  }
}
