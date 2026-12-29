import { z } from "zod";
import type { Thread } from "./messenger";
import { stageCvBytes } from "./messenger-cv";
import {
  applicationReceipt,
  handleIntake,
  type IntakeResult,
} from "./recruitment-intake";
import type { Candidate } from "./model";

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
  return (
    text
      .replace(/\r/g, "")
      .split(
        /^(?:>|\s*On .{1,500}wrote:\s*$|From: |-{2,}\s*(?:Original Message|Forwarded message)|-- *$|Sent from my )/im,
      )[0]
      // A sender's title, company and contact details are not their request.
      // Match a sign-off on its own line, never "Thanks for ..." in the body.
      .split(
        /^[ \t]*(?:(?:(?:best|warm|kind|with|sincere)[ \t]+)?regards|best wishes|all the best|sincerely(?: yours)?|yours (?:truly|sincerely|faithfully)|respectfully(?: yours)?|thanks and regards|(?:thanks|thank you|salamat)(?: po)?,)[,.!]*[ \t]*$/im,
      )[0]
      .replace(/^[ \t]*<?(?:https?:\/\/|www\.)\S+>?[ \t]*$/gim, "")
      .trim()
  );
}

export async function handleMail(
  state: Thread | undefined,
  mail: Mail,
  loadSubmission?: () => Promise<
    { candidate: Candidate; cv: string | null } | undefined
  >,
): Promise<IntakeResult> {
  const text = latestText(mail.text);
  if (
    (state?.stage === "complete" || state?.hasSubmission) &&
    /^review my details[.!]?$/i.test(text)
  ) {
    const record = await loadSubmission?.();
    if (!record || record.candidate.email.toLowerCase() !== mail.sender)
      return { state: { ...state, stage: "paused" }, manual: true };
    return { state, reply: applicationReceipt(record.candidate, !!record.cv) };
  }
  const cv = mail.cv;
  return handleIntake(state, {
    text,
    subject: mail.subject,
    email: mail.sender,
    cvLimit: process.env.BLOB_READ_WRITE_TOKEN ? 3 : undefined,
    hasCv: mail.hasCv,
    rejected: mail.rejected,
    uploadCv: cv ? () => stageCvBytes(Buffer.from(cv, "base64")) : undefined,
  });
}
