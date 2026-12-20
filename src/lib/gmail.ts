import { z } from "zod";
import type { Thread } from "./messenger";
import { stageCvBytes } from "./messenger-cv";
import { handleIntake } from "./recruitment-intake";

export { classify } from "./recruitment-intake";

export const mailSchema = z.object({
  sender: z.string().email().max(254).toLowerCase(),
  thread: z.string().regex(/^[\w-]{1,128}$/),
  mid: z.string().regex(/^[\w-]{1,128}$/),
  receivedAt: z.iso.datetime().optional(),
  subject: z.string().max(500),
  text: z.string().max(12000),
  cv: z.string().max(4194304).optional(),
  hasCv: z.boolean().optional(),
  rejected: z.boolean().optional(),
});

type Mail = z.infer<typeof mailSchema>;

export function latestText(text: string) {
  return text
    .replace(/\r/g, "")
    .split(
      /^(?:>|\s*On .{1,500}wrote:\s*$|From: |-{2,}\s*(?:Original Message|Forwarded message)|-- *$|Sent from my )/im,
    )[0]
    .trim();
}

export function handleMail(state: Thread | undefined, mail: Mail) {
  const cv = mail.cv;
  return handleIntake(state, {
    text: latestText(mail.text),
    subject: mail.subject,
    email: mail.sender,
    cvLimit: process.env.BLOB_READ_WRITE_TOKEN ? 3 : undefined,
    hasCv: mail.hasCv,
    rejected: mail.rejected,
    uploadCv: cv ? () => stageCvBytes(Buffer.from(cv, "base64")) : undefined,
  });
}
