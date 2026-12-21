import { z } from "zod";

type Profile = { name?: string; photo?: string };
const profiles = new Map<
  string,
  { expires: number; value: Promise<Profile> }
>();

// Resolve existing and new inquiries alike. Messenger photo URLs can expire.
export function facebookProfile(sender: string): Promise<Profile> {
  const token = process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim();
  if (!token || !/^\d+$/.test(sender)) return Promise.resolve({});
  const key = process.env.FACEBOOK_PAGE_ID + ":" + sender;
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
