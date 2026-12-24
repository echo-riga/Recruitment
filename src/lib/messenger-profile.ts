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
const response = z.object({ data: z.array(profile).max(1) });
export class ProfileError extends Error {}

async function graph(update?: Profile) {
  const page = process.env.FACEBOOK_PAGE_ID?.trim();
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
  if (!page || !/^\d+$/.test(page) || !token)
    throw new ProfileError("Facebook Page credentials are missing.");
  const url =
    "https://graph.facebook.com/v25.0/" +
    page +
    "/messenger_profile" +
    (update ? "" : "?fields=greeting,ice_breakers");
  const res = await fetch(url, {
    method: update ? "POST" : "GET",
    cache: "no-store",
    redirect: "error",
    signal: AbortSignal.timeout(7000),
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
async function read() {
  const parsed = response.safeParse(await graph());
  if (!parsed.success)
    throw new ProfileError(
      "Could not verify the existing Messenger welcome settings.",
    );
  return parsed.data.data[0] ?? profile.parse({});
}
function active(current: Profile) {
  const questions = current.ice_breakers.find(
    (item) => item.locale === "default",
  )?.call_to_actions;
  return (
    current.greeting.some(
      (item) => item.locale === "default" && item.text === welcomeGreeting,
    ) &&
    questions?.length === welcomeQuestions.length &&
    welcomeQuestions.every(
      ({ question, payload }, i) =>
        questions[i].question === question && questions[i].payload === payload,
    )
  );
}
export async function publishWelcome() {
  const current = await read();
  if (active(current)) return;
  // Only replace the default locale. Leave other profile features alone.
  await graph({
    greeting: [
      { locale: "default", text: welcomeGreeting },
      ...current.greeting.filter((g) => g.locale !== "default"),
    ],
    ice_breakers: [
      { locale: "default", call_to_actions: welcomeQuestions },
      ...current.ice_breakers.filter((q) => q.locale !== "default"),
    ],
  });
  if (!active(await read()))
    throw new ProfileError(
      "Meta has not confirmed the greeting and all three questions yet. Retry in a minute.",
    );
}
