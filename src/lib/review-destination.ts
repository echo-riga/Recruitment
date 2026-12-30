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
    // The original notification belongs to the portfolio owner, not recruitment.
    const recipient = z.email().safeParse(entry.sender);
    if (!recipient.success) return;
    const account = mailbox ?? "rigaecho@gmail.com";
    url.searchParams.set("authuser", account);
    url.searchParams.set("view", "cm");
    url.searchParams.set("fs", "1");
    url.searchParams.set("to", recipient.data);
    url.searchParams.set(
      "su",
      "Re: Website inquiry [" + entry.id.slice(0, 8) + "]",
    );
    return { name: account, href: url.href };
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
