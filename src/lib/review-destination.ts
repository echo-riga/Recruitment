import { z } from "zod";
import { facebookPageProfile } from "./facebook-profile";
import { threadPage } from "./facebook-pages";

type Entry = {
  id: string;
  channel: "facebook" | "gmail" | "website";
  threadId: string;
  version: string;
  sender: string;
};

export async function reviewDestination(entry: Entry) {
  if (entry.channel === "facebook") {
    const kind = threadPage(entry.threadId);
    if (!kind) return;
    const page = await facebookPageProfile(kind);
    return {
      ...page,
      href: "/api/recruits?view=messenger&id=" + encodeURIComponent(entry.id),
    };
  }

  const mailbox = z.email().safeParse(process.env.GMAIL_MAILBOX?.trim()).data;
  const url = new URL("https://mail.google.com/mail/");
  if (entry.channel === "website") {
    // Apps Script puts the review UUID in the recipient's message body.
    // Use the signed-in Gmail account, independent of the recruitment mailbox.
    url.hash =
      "search/" + encodeURIComponent('"Website reference: ' + entry.id + '"');
    return { name: "Gmail", href: url.href };
  }
  if (mailbox) url.searchParams.set("authuser", mailbox);
  // The stored Gmail thread key is hashed. Normal entries retain msg.getId()
  // as their version, while backfilled applications only have a sender.
  url.hash = /^[a-f0-9]{10,20}$/i.test(entry.version)
    ? "all/" + entry.version
    : z.email().safeParse(entry.sender).success
      ? "search/" + encodeURIComponent("from:" + entry.sender)
      : "inbox";
  return { name: mailbox ?? "RDFS Gmail", href: url.href };
}
