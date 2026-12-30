import test from "node:test";
import assert from "node:assert/strict";
import { runInNewContext } from "node:vm";
import { readFileSync } from "node:fs";
import { createHmac } from "node:crypto";
import {
  issueTesterLink,
  testerIdentity,
  runGmailPoll,
  gmailMailboxProfile,
} from "../src/lib/gmail-poll";
import { createSession } from "../src/lib/auth";
import { POST } from "../src/app/api/gmail/poll/route";
import { jwtVerify } from "jose";

const tester = "intern@example.org";
const secret = crypto.randomUUID();
const url = "https://script.google.com/macros/s/example/exec";
Object.assign(process.env, {
  SESSION_SECRET: crypto.randomUUID(),
  GMAIL_WEBHOOK_SECRET: secret,
  GMAIL_POLL_URL: url,
  ADMIN_EMAIL: "team@example.org",
  ADMIN_PASSWORD: crypto.randomUUID(),
});

test("install replaces the old poll schedule without resetting the mailbox", () => {
  const trigger = (handler: string, minutes: number) => ({
    getHandlerFunction: () => handler,
    getTriggerSource: () => "CLOCK",
    minutes,
  });
  const other = trigger("other", 5);
  const triggers = new Set([other, trigger("poll", 5)]);
  const install = runInNewContext(
    readFileSync("gmail/Code.gs", "utf8") + "\ncallServer=server;install",
    {
      server: () => ({ enabled: true }),
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: () => "existing" }),
      },
      GmailApp: { getUserLabelByName: () => true },
      ScriptApp: {
        TriggerSource: { CLOCK: "CLOCK" },
        getProjectTriggers: () => [...triggers],
        newTrigger: (handler: string) => ({
          timeBased: () => ({
            everyMinutes: (minutes: number) => ({
              create: () => triggers.add(trigger(handler, minutes)),
            }),
          }),
        }),
        deleteTrigger: (old: ReturnType<typeof trigger>) =>
          triggers.delete(old),
      },
    },
  );
  install();
  install();
  assert.ok(triggers.has(other));
  assert.deepEqual(
    [...triggers].map((t) => [t.getHandlerFunction(), t.minutes]),
    [
      ["other", 5],
      ["poll", 1],
    ],
  );
});

test("tester links are time-limited, address-bound, and separate from administrator login", async () => {
  const token = await issueTesterLink("  INTERN@example.org ");
  assert.equal(await testerIdentity(token), tester);
  assert.equal(await testerIdentity(await createSession()), null);
  const key = new TextEncoder().encode(process.env.SESSION_SECRET);
  const { payload } = await jwtVerify(token, key);
  assert.equal(payload.exp! - payload.iat!, 8 * 3600);
  await assert.rejects(jwtVerify(token, key, { audience: "rdfs-admin" }));
  const run = (action: string, origin = "https://example.org") =>
    POST(
      new Request("https://example.org/api/gmail/poll", {
        method: "POST",
        headers: { origin, authorization: "Bearer " + token },
        body: JSON.stringify({ action, email: "different@example.org" }),
      }),
    );
  assert.deepEqual(await (await run("info")).json(), { sender: tester });
  assert.equal((await run("invite")).status, 403);
  assert.equal((await run("poll", "https://another.example")).status, 403);
});
test("signed manual poll checks only the tester's latest mail and preserves the regular cursor", async (t) => {
  const props: Record<string, string> = {
    start: String(Date.now() - 3600000),
    cursor: String(Date.now() - 1000),
    GMAIL_WEBHOOK_SECRET: secret,
  };
  const cursor = props.cursor;
  const sent: string[] = [],
    queries: string[] = [];
  const msg = (from: string, id: string) => ({
    getId: () => id,
    isDraft: () => false,
    getDate: () => new Date(),
    isInInbox: () => true,
    getFrom: () => from,
    getHeader: () => "",
    getReplyTo: () => from,
    getTo: () => "team@example.org",
    getCc: () => "",
    getAttachments: () => [],
    getSubject: () => "Career",
    getPlainBody: () => "I want to apply",
    reply: () => sent.push(id),
  });
  const intern = msg(tester, "intern"),
    customer = msg("customer@example.org", "customer");
  const thread = (messages: unknown[]) => ({
    getMessages: () => messages,
    refresh: () => ({ getMessages: () => messages }),
  });
  const { doPost, poll } = runInNewContext(
    readFileSync("gmail/Code.gs", "utf8") +
      "\ncallServer=server;({doPost,poll})",
    {
      console: { log() {}, error() {} },
      PropertiesService: {
        getScriptProperties: () => ({
          getProperty: (k: string) => props[k] ?? null,
          getProperties: () => ({ ...props }),
          setProperty: (k: string, v: string) => (props[k] = v),
        }),
      },
      ContentService: {
        MimeType: { JSON: "json" },
        createTextOutput: (data: string) => ({
          setMimeType: () => JSON.parse(data),
        }),
      },
      Utilities: {
        Charset: { UTF_8: "utf8" },
        computeHmacSha256Signature: (data: string, key: string) =>
          createHmac("sha256", key).update(data).digest(),
        base64Encode: (v: Buffer) => v.toString("base64"),
      },
      LockService: {
        getScriptLock: () => ({ tryLock: () => true, releaseLock() {} }),
      },
      Session: {
        getEffectiveUser: () => ({ getEmail: () => "team@example.org" }),
      },
      GmailApp: {
        getAliases: () => [],
        getUserLabelByName: () => ({}),
        search: (query: string) => {
          queries.push(query);
          return query.includes("from:")
            ? [thread([intern]), thread([intern, customer])]
            : [thread([customer]), thread([intern])];
        },
      },
      server: () => ({ enabled: true, reply: "Sample reply" }),
    },
  );
  const post = (body: unknown) =>
    doPost({ postData: { contents: JSON.stringify(body) } });
  assert.equal(
    post({ scope: "all", time: Date.now(), signature: "invalid" }).status,
    "denied",
  );
  assert.equal(queries.length, 0);
  t.mock.method(
    globalThis,
    "fetch",
    async (target: string, opts: RequestInit) => {
      assert.equal(target, url);
      const signed = JSON.parse(String(opts.body));
      assert.equal(post({ ...signed, scope: "all" }).status, "denied");
      const result = post(signed);
      assert.equal(post(signed).status, "busy");
      return Response.json(result);
    },
  );
  assert.equal((await runGmailPoll(tester)).sent, 1);
  assert.equal(props.cursor, cursor);
  assert.match(queries[0], /from:"intern@example.org"/);
  assert.deepEqual(sent, ["intern"]);
  poll({ triggerUid: "timer" });
  assert.deepEqual(sent, ["intern", "customer"]);
  assert.notEqual(props.cursor, cursor);
});
test("Apps Script redirects only retrieve results from Google without resending the request", async (t) => {
  let calls = 0;
  t.mock.method(
    globalThis,
    "fetch",
    async (target: string | URL, opts: RequestInit) => {
      calls++;
      if (calls === 1) {
        assert.equal(JSON.parse(String(opts.body)).scope, "all");
        return Response.redirect(
          "https://script.googleusercontent.com/macros/echo",
          302,
        );
      }
      if (calls === 2) {
        assert.equal(opts.body, undefined);
        return Response.json({ status: "ok", sent: 2, privateData: "ignore" });
      }
      return Response.redirect("https://example.org/other", 302);
    },
  );
  const result = await runGmailPoll(null);
  assert.equal(result.sent, 2);
  assert.equal("privateData" in result, false);
  await assert.rejects(runGmailPoll(null), /Unexpected deployment redirect/);
  assert.equal(calls, 3);
});

test("profile requests are signed separately and never poll, send or expose the identity token", async (t) => {
  const owner = {
    email: "owner@example.org",
    name: "Mailbox Owner",
    photo: "https://lh3.googleusercontent.com/a/owner",
  };
  const original = process.env.GMAIL_POLL_URL;
  t.after(() => {
    process.env.GMAIL_POLL_URL = original;
  });
  let email = owner.email;
  let claimsEmail = email;
  let lookups = 0;
  let missingPhoto = false;
  let userInfoRequests = 0;
  const post = runInNewContext(
    readFileSync("gmail/Code.gs", "utf8") + "\ndoPost",
    {
      console: { error() {} },
      Session: { getEffectiveUser: () => ({ getEmail: () => email }) },
      UrlFetchApp: {
        fetch(target: string, options: RequestInit) {
          userInfoRequests++;
          assert.equal(
            target,
            "https://openidconnect.googleapis.com/v1/userinfo",
          );
          assert.equal(
            new Headers(options.headers).get("authorization"),
            "Bearer google-only",
          );
          return {
            getResponseCode: () => 200,
            getContentText: () =>
              JSON.stringify({ email, picture: owner.photo }),
          };
        },
      },
      ScriptApp: {
        getOAuthToken: () => "google-only",
        getIdentityToken() {
          lookups++;
          const claims = {
            email: claimsEmail,
            name: owner.name,
            picture: missingPhoto ? undefined : owner.photo,
            sub: "private",
          };
          return (
            "header." +
            Buffer.from(JSON.stringify(claims)).toString("base64url") +
            ".signature"
          );
        },
      },
      PropertiesService: {
        getScriptProperties: () => ({ getProperty: () => secret }),
      },
      ContentService: {
        MimeType: { JSON: "json" },
        createTextOutput: (data: string) => ({
          setMimeType: () => JSON.parse(data),
        }),
      },
      Utilities: {
        Charset: { UTF_8: "utf8" },
        computeHmacSha256Signature: (data: string, key: string) =>
          createHmac("sha256", key).update(data).digest(),
        base64Encode: (v: Buffer) => v.toString("base64"),
        base64DecodeWebSafe: (v: string) => Buffer.from(v, "base64url"),
        newBlob: (v: Buffer) => ({ getDataAsString: () => v.toString() }),
      },
    },
  );
  const request = (body: unknown) =>
    post({ postData: { contents: JSON.stringify(body) } });
  const calls = t.mock.method(
    globalThis,
    "fetch",
    async (_target: string, options: RequestInit) => {
      const body = JSON.parse(String(options.body));
      const wrong = createHmac("sha256", secret)
        .update("gmail-poll-v1\n" + body.time + "\nprofile")
        .digest("base64");
      assert.equal(request({ ...body, signature: wrong }).status, "denied");
      assert.equal(request({ ...body, scope: "all" }).status, "denied");
      const result = request(body);
      if (result.email) assert.deepEqual(result, { ...owner, email });
      return Response.json(result);
    },
  );
  const profiles = await Promise.all([
    gmailMailboxProfile(),
    gmailMailboxProfile(),
  ]);
  assert.deepEqual(profiles, [owner, owner]);
  assert.equal(lookups, 1);
  assert.equal(userInfoRequests, 0);
  assert.equal(calls.mock.callCount(), 1);
  process.env.GMAIL_POLL_URL = url.replace("example", "other");
  email = "different@example.org";
  assert.equal(await gmailMailboxProfile(), null);
  process.env.GMAIL_POLL_URL = url.replace("example", "new");
  claimsEmail = email;
  missingPhoto = true;
  assert.deepEqual(await gmailMailboxProfile(), { ...owner, email });
  assert.equal(userInfoRequests, 1);
  await assert.rejects(runGmailPoll("profile"));
});
