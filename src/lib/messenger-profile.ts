import { z } from "zod";
import {
  welcomeGreeting,
  starters,
  type FacebookPage,
} from "./messenger-welcome";

import { pageCredentials } from "./facebook-pages";
const action = z.object({ question: z.string(), payload: z.string() });
const profile = z.object({
  greeting: z
    .array(z.object({ locale: z.string(), text: z.string() }))
    .default([]),
  ice_breakers: z
    .array(z.object({ locale: z.string(), call_to_actions: z.array(action) }))
    .default([]),
});
type Profile = z.infer<typeof profile>;
const response = z.object({ data: z.array(profile) });
export class ProfileError extends Error {}

function tokenError(page: string, subcode: unknown, identity: boolean) {
  const code =
    typeof subcode === "number" && Number.isSafeInteger(subcode)
      ? "190/" + subcode
      : "190";
  const reason =
    subcode === 492
      ? "Check the token owner's access to this Page."
      : subcode === 460
        ? "The account password changed. Reconnect the Page."
        : subcode === 463
          ? "The session expired or was revoked. Reconnect the Page."
          : subcode === 464
            ? "Log in to Facebook and complete account confirmation."
            : "Check the Page token in Meta’s Access Token Debugger.";
  return new ProfileError(
    (identity
      ? "Meta rejected the deployed token before verifying Page "
      : "Meta rejected the Messenger profile request for Page ") +
      page +
      " (" +
      code +
      "). " +
      reason,
  );
}

// Check the active deployment's token independently of Messenger permissions.
export async function verifyPageIdentity(kind: FacebookPage) {
  const credentials = pageCredentials(kind);
  if (!credentials)
    throw new ProfileError("Facebook Page credentials are missing.");
  const { id, token } = credentials;
  const key =
    kind === "inquiry"
      ? "FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN"
      : "FACEBOOK_PAGE_ACCESS_TOKEN";
  if (/^(?:Bearer\s|FACEBOOK_\w+=)|["'\s\\\u200b]/i.test(token))
    throw new ProfileError(
      key +
        " contains extra formatting. Save only the token in Production and redeploy.",
    );
  if (token === id)
    throw new ProfileError(key + " contains the Page ID instead of a token.");
  // A failed identity lookup alone must not block Page-specific requests.
  const res = await fetch("https://graph.facebook.com/v25.0/me?fields=id", {
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4800),
    headers: { Authorization: "Bearer " + token },
  }).catch(() => undefined);
  if (!res) return;
  const json = await res.json().catch(() => undefined);
  if (json?.error?.code === 190)
    throw tokenError(id, json.error.error_subcode, true);
  if (
    !res.ok ||
    json?.error ||
    typeof json?.id !== "string" ||
    !/^\d+$/.test(json.id)
  )
    return;
  if (json.id !== id)
    throw new ProfileError(
      "Meta accepted " +
        key +
        " but it identifies " +
        json.id +
        " instead of Page " +
        id +
        ". Check the Page ID and token pairing.",
    );
  return id;
}

async function graph(
  kind: FacebookPage,
  update?: Partial<Profile>,
  field?: keyof Profile,
) {
  const { id: page, token } = pageCredentials(kind) ?? {};
  if (!page || !/^\d+$/.test(page) || !token)
    throw new ProfileError("Facebook Page credentials are missing.");
  const url =
    "https://graph.facebook.com/v25.0/" +
    page +
    "/messenger_profile" +
    (update ? "" : "?fields=" + field);
  const res = await fetch(url, {
    method: update ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(4800),
    headers: {
      Authorization: "Bearer " + token,
      "Content-Type": "application/json",
    },
    body: update ? JSON.stringify(update) : undefined,
  });
  const json = await res.json();
  if (!res.ok || json?.error) {
    const code = json?.error?.code;
    if (code === 190) throw tokenError(page, json.error.error_subcode, false);
    if (code === 10 || code === 200)
      throw new ProfileError(
        "Meta denied access. Check the Page token and pages_messaging permission.",
      );
    throw new ProfileError(
      "Meta rejected the Messenger profile request" +
        (Number.isInteger(code) ? " (code " + code + ")" : "") +
        ".",
    );
  }
  return json;
}

async function readField<K extends keyof Profile>(
  kind: FacebookPage,
  field: K,
) {
  const parsed = response.safeParse(await graph(kind, undefined, field));
  if (!parsed.success)
    throw new ProfileError(
      "Could not read the Messenger " +
        (field === "greeting" ? "greeting" : "questions") +
        ".",
    );
  return parsed.data.data.flatMap(
    (item) => item[field] as Profile[K][number][],
  );
}
async function read(kind: FacebookPage): Promise<Profile> {
  const [greeting, ice_breakers] = await Promise.all([
    readField(kind, "greeting"),
    readField(kind, "ice_breakers"),
  ]);
  return { greeting, ice_breakers };
}
const normalize = (value: string) =>
  value
    .normalize("NFC")
    .replace(/\uFE0F/g, "")
    .replace(/\s+/g, " ")
    .trim();
function inspect(current: Profile, kind: FacebookPage) {
  const welcomeQuestions = starters[kind];
  const greeting = current.greeting.find((item) => item.locale === "default");
  const questions =
    current.ice_breakers.find((item) => item.locale === "default")
      ?.call_to_actions ?? [];
  const greetingOk =
    !!greeting && normalize(greeting.text) === normalize(welcomeGreeting[kind]);
  const missing = welcomeQuestions.filter(
    (expected) =>
      !questions.some(
        (q) =>
          q.payload === expected.payload &&
          normalize(q.question) === normalize(expected.question),
      ),
  );
  const questionsOk =
    !missing.length && questions.length === welcomeQuestions.length;
  const ok = greetingOk && questionsOk;
  const count = welcomeQuestions.length === 2 ? "both" : "all three";
  const message = ok
    ? "Meta confirmed the greeting and " + count + " options."
    : [
        greetingOk
          ? "Greeting confirmed."
          : greeting
            ? "The saved greeting differs."
            : "Meta returned no default greeting.",
        questionsOk
          ? "All " + welcomeQuestions.length + " options confirmed."
          : missing.length
            ? "Unconfirmed questions: " +
              missing.map((m) => m.question).join(" · ")
            : "Meta returned extra questions.",
      ].join(" ");
  return { ok, message, greetingOk, questionsOk };
}
export async function checkWelcome(kind: FacebookPage = "facebook") {
  return inspect(await read(kind), kind);
}
export async function publishWelcome(kind: FacebookPage = "facebook") {
  const current = await read(kind);
  const before = inspect(current, kind);
  if (before.ok) return before;
  const update: Partial<Profile> = {};
  if (!before.greetingOk)
    update.greeting = [
      { locale: "default", text: welcomeGreeting[kind] },
      ...current.greeting.filter((item) => item.locale !== "default"),
    ];
  if (!before.questionsOk)
    update.ice_breakers = [
      { locale: "default", call_to_actions: starters[kind] },
      ...current.ice_breakers.filter((item) => item.locale !== "default"),
    ];
  await graph(kind, update);
  // A successful write can precede visibility. Never retry the write automatically.
  let status = await checkWelcome(kind);
  for (const delay of [750, 1750]) {
    if (status.questionsOk) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    status = await checkWelcome(kind);
  }
  return status;
}
