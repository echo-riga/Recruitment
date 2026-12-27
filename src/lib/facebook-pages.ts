import type { FacebookPage } from "./messenger-welcome";

export const pageKinds: FacebookPage[] = ["facebook", "inquiry"];
export function pageCredentials(kind: FacebookPage) {
  const main = process.env.FACEBOOK_PAGE_ID?.trim();
  const id =
    kind === "facebook" ? main : process.env.FACEBOOK_INQUIRY_PAGE_ID?.trim();
  const token = (
    kind === "facebook"
      ? process.env.FACEBOOK_PAGE_ACCESS_TOKEN
      : process.env.FACEBOOK_INQUIRY_PAGE_ACCESS_TOKEN
  )?.trim();
  if (!id || !/^\d+$/.test(id) || !token) return;
  if (
    kind === "inquiry" &&
    (id === main || token === process.env.FACEBOOK_PAGE_ACCESS_TOKEN?.trim())
  )
    return;
  return { id, token };
}
export function threadPage(threadId: string) {
  const id = threadId.split(":")[0];
  return pageKinds.find((kind) => pageCredentials(kind)?.id === id);
}
export function configured(kind: FacebookPage = "facebook") {
  return !!(
    process.env.FACEBOOK_VERIFY_TOKEN &&
    process.env.FACEBOOK_APP_SECRET &&
    pageCredentials(kind)
  );
}
