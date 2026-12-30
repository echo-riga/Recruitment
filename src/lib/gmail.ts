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

const roleOverviewEn =
  "A financial advisor helps clients understand their insurance options. To become an FA with our team, you can apply here. An advisor will review your application and get in touch about requirements and next steps. What would you like to know about the role?";
const roleOverviewTl =
  "Ang financial advisor ay tumutulong sa mga kliyente na maintindihan ang kanilang insurance options. Kung gusto mong maging FA, puwede kang mag-apply dito. Susuriin ng advisor ang application mo at makikipag-ugnayan tungkol sa requirements at susunod na hakbang. May gusto ka bang itanong tungkol sa trabaho?";

/** Normalize the text body at the Gmail boundary, leaving shared/Messenger replies untouched. */
export function formatGmailReply(text: string) {
  let formatted = text
    .replace(/\r\n?/g, "\n")
    .replace(/[ \t]+\n/g, "\n")
    .replace(/\n[ \t]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();

  if (formatted === roleOverviewEn)
    formatted =
      "A financial advisor helps clients understand their insurance options.\n\n" +
      "To become an FA with our team, you can apply here. An advisor will review your application and get in touch about requirements and next steps.\n\n" +
      "What would you like to know about the role?";
  else if (formatted === roleOverviewTl)
    formatted =
      "Ang financial advisor ay tumutulong sa mga kliyente na maintindihan ang kanilang insurance options.\n\n" +
      "Kung gusto mong maging FA, puwede kang mag-apply dito. Susuriin ng advisor ang application mo at makikipag-ugnayan tungkol sa requirements at susunod na hakbang.\n\n" +
      "May gusto ka bang itanong tungkol sa trabaho?";

  // Put a trailing question or the plan description in its own paragraph.
  formatted = formatted
    .replace(
      /([.!?]) (?=(?:What would you like|Would you like|Which plan would you like|Are you interested|Please let us know|Is there anything|Can I help|Could you share)\b)/g,
      "$1\n\n",
    )
    .replace(/\? (?=I can also explain\b)/g, "?\n\n")
    .replace(
      /^(Yes, we offer [^.]+\.|Here is how [^.]+ works\.|For [^.]+, an advisor can prepare a personal quote\.) (.+)$/s,
      "$1\n\n$2",
    );

  return formatted.replace(/\n{3,}/g, "\n\n").trim();
}

function formatGmailResult(result: IntakeResult): IntakeResult {
  if (result.reply)
    result.reply = {
      ...result.reply,
      text: formatGmailReply(result.reply.text),
    };
  return result;
}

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
    return formatGmailResult({
      state,
      reply: applicationReceipt(record.candidate, !!record.cv),
    });
  }
  const cv = mail.cv;
  const result = await handleIntake(state, {
    text,
    subject: mail.subject,
    email: mail.sender,
    cvLimit: process.env.BLOB_READ_WRITE_TOKEN ? 3 : undefined,
    hasCv: mail.hasCv,
    rejected: mail.rejected,
    uploadCv: cv ? () => stageCvBytes(Buffer.from(cv, "base64")) : undefined,
  });
  return formatGmailResult(result);
}
