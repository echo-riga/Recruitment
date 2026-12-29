import { pageCredentials } from "./facebook-pages";
import type { FacebookPage } from "./messenger-welcome";
import { z } from "zod";

type Profile = { name?: string; photo?: string };
const profiles = new Map<
  string,
  { expires: number; value: Promise<Profile> }
>();

// Page identity is distinct from the applicant's Page-scoped sender profile.
// Share the in-flight lookup across every row addressed to the same Page.
export function facebookPageProfile(kind: FacebookPage): Promise<Profile> {
  const page = pageCredentials(kind);
  const fallback = { name: kind === "facebook" ? "RDFS Hire" : "RDFS Inquire" };
  if (!page) return Promise.resolve(fallback);
  const key = "page:" + page.id;
  const cached = profiles.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  const value = lookupPage(page).catch(() => fallback);
  profiles.set(key, { expires: Date.now() + 300000, value });
  return value;
}

async function lookupPage(page: {
  id: string;
  token: string;
}): Promise<Profile> {
  const response = await fetch(
    "https://graph.facebook.com/v25.0/me?fields=id,name,picture",
    {
      headers: { Authorization: "Bearer " + page.token },
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    },
  );
  if (!response.ok) throw new Error("Page profile unavailable");
  const data = z
    .object({
      id: z.literal(page.id),
      name: z.string().trim().min(1),
      picture: z
        .object({ data: z.object({ url: z.string() }) })
        .optional()
        .catch(undefined),
    })
    .parse(await response.json());
  const photo = data.picture?.data.url;
  return {
    name: data.name,
    photo:
      photo?.startsWith("https://") && !photo.includes(page.token)
        ? photo
        : undefined,
  };
}

// Resolve existing and new inquiries alike. Messenger photo URLs can expire.
export function facebookProfile(
  sender: string,
  kind: FacebookPage = "facebook",
): Promise<Profile> {
  const token = pageCredentials(kind)?.token;
  if (!token || !/^\d+$/.test(sender)) return Promise.resolve({});
  const key = pageCredentials(kind)?.id + ":" + sender;
  const cached = profiles.get(key);
  if (cached && cached.expires > Date.now()) return cached.value;
  if (profiles.size >= 500) profiles.delete(profiles.keys().next().value!);
  const value = lookup(sender, token).catch(() => ({}));
  profiles.set(key, { value, expires: Date.now() + 300000 });
  return value;
}

async function lookup(sender: string, token: string): Promise<Profile> {
  const response = await fetch(
    "https://graph.facebook.com/v25.0/" +
      sender +
      "?fields=first_name,last_name,profile_pic",
    {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(2000),
    },
  );
  if (!response.ok) return {};
  const field = z.string().trim().catch("");
  const data = z
    .object({ first_name: field, last_name: field, profile_pic: field })
    .parse(await response.json());
  return {
    name:
      [data.first_name, data.last_name].filter(Boolean).join(" ") || undefined,
    photo: data.profile_pic.startsWith("https://")
      ? data.profile_pic
      : undefined,
  };
}

// Resolve on click. A Page-scoped sender ID is not a Messenger thread ID.
export async function messengerDestination(
  sender: string,
  kind: FacebookPage = "facebook",
): Promise<string> {
  const page = pageCredentials(kind)?.id;
  const token = pageCredentials(kind)?.token;
  const inbox = new URL("https://business.facebook.com/latest/inbox/messenger");
  if (!page || !/^\d+$/.test(page)) return inbox.href;
  inbox.searchParams.set("asset_id", page);
  if (!token || !/^\d+$/.test(sender)) return inbox.href;
  try {
    const endpoint = new URL(
      "https://graph.facebook.com/v25.0/" + page + "/conversations",
    );
    endpoint.search = new URLSearchParams({
      platform: "messenger",
      user_id: sender,
      fields: "link",
      limit: "1",
    }).toString();
    const response = await fetch(endpoint, {
      headers: { Authorization: "Bearer " + token },
      cache: "no-store",
      signal: AbortSignal.timeout(3500),
    });
    if (!response.ok) return inbox.href;
    const link = (await response.json()).data?.[0]?.link;
    if (typeof link === "string" && link) {
      const url = new URL(link, "https://www.facebook.com");
      if (
        [
          "https://www.facebook.com",
          "https://facebook.com",
          "https://business.facebook.com",
        ].includes(url.origin) &&
        url.pathname.includes("/inbox/")
      )
        return url.href;
    }
  } catch {
    // Staff can still search the Page inbox if Meta cannot return a thread.
  }
  return inbox.href;
}
