import { z } from "zod";
import { welcomeGreeting, welcomeQuestions } from "./messenger-welcome";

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

async function graph(update?: Partial<Profile>, field?: keyof Profile) {
  const page = process.env.FACEBOOK_PAGE_ID?.trim();
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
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
    if (code === 190)
      throw new ProfileError("The Facebook Page token expired or is invalid.");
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

async function readField<K extends keyof Profile>(field: K) {
  const parsed = response.safeParse(await graph(undefined, field));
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
async function read(): Promise<Profile> {
  const [greeting, ice_breakers] = await Promise.all([
    readField("greeting"),
    readField("ice_breakers"),
  ]);
  return { greeting, ice_breakers };
}
const normalize = (value: string) =>
  value
    .normalize("NFC")
    .replace(/\uFE0F/g, "")
    .replace(/\s+/g, " ")
    .trim();
function inspect(current: Profile) {
  const greeting = current.greeting.find((item) => item.locale === "default");
  const questions =
    current.ice_breakers.find((item) => item.locale === "default")
      ?.call_to_actions ?? [];
  const greetingOk =
    !!greeting && normalize(greeting.text) === normalize(welcomeGreeting);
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
  const message = ok
    ? "Meta confirmed the greeting and all three questions."
    : [
        greetingOk
          ? "Greeting confirmed."
          : greeting
            ? "The saved greeting differs."
            : "Meta returned no default greeting.",
        questionsOk
          ? "All three questions confirmed."
          : missing.length
            ? "Unconfirmed questions: " +
              missing.map((m) => m.question).join(" · ")
            : "Meta returned extra questions.",
      ].join(" ");
  return { ok, message, greetingOk, questionsOk };
}
export async function checkWelcome() {
  return inspect(await read());
}
export async function publishWelcome() {
  const current = await read();
  const before = inspect(current);
  if (before.ok) return before;
  const update: Partial<Profile> = {};
  if (!before.greetingOk)
    update.greeting = [
      { locale: "default", text: welcomeGreeting },
      ...current.greeting.filter((item) => item.locale !== "default"),
    ];
  if (!before.questionsOk)
    update.ice_breakers = [
      { locale: "default", call_to_actions: welcomeQuestions },
      ...current.ice_breakers.filter((item) => item.locale !== "default"),
    ];
  await graph(update);
  // A successful write can precede visibility. Never retry the write automatically.
  let status = await checkWelcome();
  for (const delay of [750, 1750]) {
    if (status.ok) break;
    await new Promise((resolve) => setTimeout(resolve, delay));
    status = await checkWelcome();
  }
  return status;
}
