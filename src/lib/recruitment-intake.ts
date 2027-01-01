import {
  hireAnswer,
  hirePrompt,
  hireFields,
  receipt as facebookReceipt,
} from "./facebook-forms";
import { aiConfigured } from "./cloudflare-ai";
import { routeConversation } from "./messenger-routing";
import {
  contactPrompt,
  missingContact,
  readContact,
  type QuoteContact,
} from "./quote-contact";

import {
  advisorReply,
  applyLabel,
  clientStep,
  menu,
  applicationDetails,
  candidateDetails,
  saveApplication,
  type Thread,
  type Result,
} from "./messenger";
import type { Candidate } from "./model";
import { extract, type Details } from "./messenger-extract";
import { extractWithAI } from "./recruitment-ai";
import type { stageCv } from "./messenger-cv";
const automated =
  /\b(?:otp|verification code|password reset|unsubscribe|out of office|automatic reply)\b/i;
const greetingOnly =
  /^(?:(?:hi|hello|hey|good (?:day|morning|afternoon|evening)|kumusta|kamusta|magandang (?:araw|umaga|hapon|gabi)|thanks?|thank you|salamat)(?: po)?(?: (?:team|sir|ma'am))?[\s,.!?👋]*)+$/iu;

function relevantEmail(context: string) {
  const text = context.trim();
  if (!text || greetingOnly.test(text)) return false;
  // Routine file handoffs are not requests. Other nonempty first-contact mail
  // goes to the classifier so it can distinguish an unclear message from mail
  // that is clearly unrelated. Failed classification still has no broad reply.
  return !/^(?:please see|sharing|attached is|here is|here's) (?:the )?(?:attached )?(?:file|document|link)\b/i.test(
    text,
  );
}

export const applicationFields = {
  firstName: "Full name",
  birthDate: "Birth date",
  residence: "City of residence",
  employment: "Work location",
  degree: "Course",
  phone: "Mobile number",
  email: "Email",
} as const;
export function missingFields(d: Details) {
  return (
    Object.keys(applicationFields) as (keyof typeof applicationFields)[]
  ).filter((k) => !d[k] || (k === "firstName" && !d.lastName));
}
function form(
  d: Details,
  first = false,
  cvLimit?: number,
  dateQuestion?: string,
  messenger = false,
) {
  if (messenger) return hirePrompt(d, first, cvLimit, dateQuestion);
  const missing = missingFields(d);
  return (
    (first
      ? "Hi! Thanks for your interest in becoming a financial advisor. Could you share the details below so an advisor can review your application?\n\n"
      : "Thanks for sending your details. Could you also share the following?\n\n") +
    missing
      .map(
        (k) =>
          "• " +
          (k === "birthDate" && dateQuestion
            ? dateQuestion
            : applicationFields[k] +
              (k === "employment" ? " (if you're working)" : "")),
      )
      .join("\n") +
    (first && cvLimit
      ? "\n\nOptional CV: attach one PDF or DOCX up to " + cvLimit + " MB."
      : "") +
    (first
      ? "\n\nBy sending your details, you agree that we can use them and any CV you share to review your application and follow up with you."
      : "")
  );
}
export type IntakeResult = Result & {
  manual?: boolean;
  upload?: boolean;
  inquiry?: boolean;
  inquiryMessage?: string;
  quoteUpdate?: QuoteContact;
  cvPath?: string;
};
export function applicationReceipt(candidate: Candidate, hasCv: boolean) {
  if (candidate.university)
    return {
      text: facebookReceipt(
        candidate.firstName,
        hireFields(candidate),
        "application",
        hasCv,
      ),
    };
  return {
    text:
      `Thanks, ${candidate.firstName}! Here's what we received:\n\n` +
      applicationDetails(candidateDetails(candidate)).join("\n") +
      (hasCv ? "\nCV attached" : "") +
      "\n\nAn advisor will review your application and get in touch.",
  };
}
type IntakeMessage = {
  text: string;
  subject?: string;
  email?: string;
  messenger?: boolean;
  cvLimit?: number;
  hasCv?: boolean;
  uploadCv?: () => ReturnType<typeof stageCv>;
  rejected?: boolean;
};
const inquiryReply = {
  text: "Thanks for reaching out. An advisor will review your message and get back to you. You can reply here with any other details you'd like them to see.",
};
export async function handleIntake(
  state: Thread | undefined,
  message: IntakeMessage,
): Promise<IntakeResult> {
  // Older conversations stored a queued inquiry as a pause. Manual takeover and
  // opt-out have handoff=false or absent and must remain silent.
  const current: Thread | undefined =
    state?.stage === "paused" && state.handoff
      ? { stage: "menu", handoff: true, selectedPlan: state.selectedPlan }
      : state;
  const pending = current?.quoteContact;
  const input = message.text.trim();
  if (
    pending &&
    current.stage !== "paused" &&
    !/^(?:stop|cancel|no thanks|no|ayoko|decline|restart|start over|apply|menu|i want to apply)\b|(?:do not contact|unsubscribe|please stop|not interested)/i.test(
      input,
    ) &&
    !automated.test(input) &&
    !/^(?:birth date|work location|course|city of residence)\s*[:=]/im.test(
      input,
    )
  ) {
    const details = readContact(input, pending.details);
    if (details) {
      const update = { ...pending, details };
      const changed =
        JSON.stringify(details) !== JSON.stringify(pending.details);
      return {
        state: {
          ...current,
          quoteContact: missingContact(details).length ? update : undefined,
        },
        quoteUpdate: changed ? update : undefined,
        reply: { text: contactPrompt(details) },
      };
    }
  }
  const result = await processIntake(current, message);
  if (result.inquiry) {
    // The queue owns review status. Clear stale quote prompts before the next turn.
    result.state = {
      stage: "menu",
      handoff: true,
      selectedPlan: current?.selectedPlan,
    };
    if (
      result.inquiryMessage &&
      current?.clientPlan &&
      current.inquiryKind !== "general"
    ) {
      const details = message.email ? { email: message.email } : {};
      result.quoteUpdate = {
        id: crypto.randomUUID(),
        question: result.inquiryMessage,
        details,
      };
      result.state.quoteContact = result.quoteUpdate;
      result.reply = { text: contactPrompt(details, true) };
    }
  }
  if (
    pending &&
    !result.quoteUpdate &&
    ["menu", "client"].includes(result.state.stage) &&
    !/^(?:menu|start over|restart)$/i.test(input)
  )
    result.state = { ...result.state, quoteContact: pending };
  if (
    message.email &&
    (state?.stage === "complete" || state?.hasSubmission) &&
    ["client", "menu"].includes(result.state.stage)
  )
    result.state = { ...result.state, hasSubmission: true };
  // The same thread can browse plans while an application is incomplete.
  if (
    !(
      message.email && /^(restart|start over)[.!]*$/i.test(message.text.trim())
    ) &&
    state?.draft &&
    state.consentAt &&
    !result.candidate &&
    state.stage !== "complete" &&
    !result.state.draft &&
    (result.state.stage !== "paused" || result.state.handoff) &&
    ["menu", "client", "paused", "consent"].includes(result.state.stage)
  ) {
    if (result.state.stage === "consent") {
      return {
        state: {
          stage: "intake",
          draft: state.draft,
          consentAt: state.consentAt,
          cvPath: state.cvPath,
          aiConsent: state.aiConsent,
        },
        reply: {
          text: form(
            state.draft,
            false,
            undefined,
            undefined,
            message.messenger,
          ),
        },
      };
    }
    result.state = {
      ...result.state,
      draft: state.draft,
      consentAt: state.consentAt,
      cvPath: state.cvPath,
      aiConsent: state.aiConsent,
    };
  }
  return result;
}

async function processIntake(
  state: Thread | undefined,
  message: IntakeMessage,
): Promise<IntakeResult> {
  const text = message.text.trim();
  const command = text.toLowerCase().replace(/[.!]+$/, "");
  const choosing = !state || state.stage === "menu";
  const gmailStart =
    /^(?:become an? (?:fa|financial advisor)|apply|start over|restart|i want to apply)$/i.test(
      command,
    );
  const subject = message.subject?.trim() ?? "";
  const context = subject + "\n" + text;
  const messengerStart =
    (choosing && command === "1") ||
    command === applyLabel.toLowerCase() ||
    /^(?:become an? (?:fa|financial advisor)|apply|fa|i want to apply)$/i.test(
      command,
    );
  const handoff = (): IntakeResult => ({
    state: { ...state, stage: "paused", handoff: true },
    reply: message.messenger
      ? state?.handoff
        ? {
            text: "I've passed that along to the advisor too. Is there anything else I can help with?",
          }
        : advisorReply
      : state?.handoff
        ? undefined
        : inquiryReply,
    inquiry: true,
  });
  const stop =
    /^(?:stop|cancel|no thanks|unsubscribe|no|decline|ayoko|please stop)\b[.! ]*$/i;
  const optOut =
    /\b(?:stop emailing|do not contact|not interested|unsubscribe|cancel (?:my )?application|please stop)\b/i;
  if (message.messenger) {
    const greeting =
      /^(?:hi|hello|hey|good (?:morning|afternoon|evening)|kumusta|kamusta)(?: po)?$/i.test(
        command,
      );
    if (
      /^(?:menu|start over|restart|get_started)$/.test(command) ||
      (greeting &&
        (choosing ||
          state?.stage === "consent" ||
          state?.stage === "client" ||
          state?.stage === "complete"))
    )
      return { state: { stage: "menu" }, reply: menu };
    if (
      state?.stage === "client" &&
      /^(?:no|no thanks|hindi)(?: po)?$/.test(command)
    )
      return { state: { stage: "menu" }, reply: menu };
  }
  if (
    message.email &&
    state?.stage === "client" &&
    /^(?:no|no thanks|hindi|not now)(?: po)?$/.test(command)
  )
    return {
      state: { stage: "menu" },
      reply: { text: "Okay, I won't send that request." },
    };
  if (
    stop.test(text) ||
    optOut.test(text) ||
    (!state && (stop.test(subject) || optOut.test(subject)))
  )
    return { state: { stage: "paused" } };
  if (message.email && automated.test(context))
    return { state: state ?? { stage: "paused" } };
  if (message.messenger && state?.stage === "paused") return { state };
  if (
    message.messenger &&
    state?.handoff &&
    /^(thanks|thank you|ok|okay|salamat|maraming salamat)( po)?$/.test(command)
  )
    return {
      state,
      reply: { text: "You're welcome! I'm here if you have another question." },
    };
  const useAI = aiConfigured();
  const prefilled: Details = message.email ? { email: message.email } : {};
  const initialForm = {
    text: form(prefilled, true, message.cvLimit, undefined, message.messenger),
    options: message.messenger ? ["Menu", "General inquiry"] : undefined,
  };
  if (message.email) {
    const title = !state
      ? subject.replace(/^(?:(?:re|fw|fwd):\s*)+/i, "").trim()
      : "";
    const body = greetingOnly.test(text) ? "" : text;
    const input = body || title;
    const thread: Thread = state ?? { stage: "menu" };
    if (state && gmailStart)
      return { state: { stage: "consent" }, reply: initialForm };
    if (thread.stage === "paused") return { state: thread };
    if (
      thread.handoff &&
      !thread.clientPlan &&
      /^(?:yes|yes,? please|yes, send it|oo|opo|sige|sure|confirm|send it)$/.test(
        command,
      )
    )
      return { state: thread };
    if (!input && !message.hasCv && !message.rejected) return { state: thread };
    if (!state && !relevantEmail(title + "\n" + body)) return { state: thread };
    if (
      !state &&
      /\b(?:weekend|dinner|lunch|vacation|travel|wedding|birthday) plans?\b|\bplans? for (?:the )?(?:weekend|tonight|dinner|lunch)\b/i.test(
        input,
      )
    )
      return { state: thread };

    const continuing =
      thread.draft &&
      (message.hasCv ||
        message.rejected ||
        /^(?:full name|name|birth date|city of residence|work location|course|mobile number|email)\s*[:=]/im.test(
          body,
        ));
    const browsing =
      !continuing &&
      (choosing || thread.stage === "client" || thread.stage === "complete");
    if (continuing)
      state = { ...thread, stage: "intake", clientPlan: undefined };
    const routingThread: Thread =
      thread.stage === "complete" ? { stage: "menu" } : thread;
    if (!continuing && (browsing || (!message.hasCv && !message.rejected))) {
      const routed = await routeConversation(
        routingThread,
        input,
        initialForm,
        handoff,
        title,
      );
      if (routed) return routed;
    }
    if (browsing) {
      // Only explicit controls (such as a pending quote confirmation) reach here.
      const client = clientStep(routingThread, input);
      if (client) return client;
      if (!thread.draft) return { state: thread };
      state = { ...thread, stage: "intake" };
    }
  }
  if (message.messenger && messengerStart)
    return { state: { stage: "consent" }, reply: initialForm };
  if (
    message.messenger &&
    state?.stage !== "paused" &&
    command !== "general inquiry" &&
    command !== "talk to an advisor"
  ) {
    const thread: Thread = state ?? { stage: "menu" };
    if (
      command === "remove cv" &&
      ["consent", "intake", "review", "edit"].includes(thread.stage)
    ) {
      return {
        state: { ...thread, cvPath: undefined },
        reply: {
          text: thread.cvPath
            ? "I removed the CV from your application."
            : "There is no CV attached to your application.",
        },
      };
    }
    if (
      choosing ||
      thread.stage === "client" ||
      (!message.uploadCv && !message.rejected)
    ) {
      const routed = await routeConversation(
        thread,
        text,
        initialForm,
        handoff,
      );
      if (routed) return routed;
    }
    if (
      ["consent", "intake", "edit", "review"].includes(thread.stage) &&
      /^(?:thank you|thanks|salamat|ok|okay|yes|opo|sige|hi|hello)(?: po)?$/i.test(
        command,
      )
    ) {
      return {
        state: thread,
        reply: {
          text: "Take your time. You can send your application details here whenever you're ready.",
          options: ["Menu", "General inquiry"],
        },
      };
    }
    const client = clientStep(thread, text);
    if (client) return client;
  }
  const general =
    /^(?:human|agent|advisor|general inquir(?:y|ies)|general questions?|talk to an advisor|i have a question)\b/i;
  if (
    (message.messenger && choosing && command === "3") ||
    general.test(text) ||
    ((!state || state.stage === "menu") && general.test(subject)) ||
    /\b(?:talk|speak|chat) (?:to|with) (?:an? |your )?(?:human|advisor|person)\b/i.test(
      text,
    )
  )
    return handoff();
  if (state?.stage === "paused")
    return state.handoff && text ? handoff() : { state };
  if (state?.stage === "complete")
    return text.includes("?") ? handoff() : { state };
  if (!state || state.stage === "menu") {
    if (message.messenger && state?.handoff && text) return handoff();
    if (message.messenger) return { state: { stage: "menu" }, reply: menu };
    return { state: { stage: "menu" } };
  }
  if (text.includes("?") && !text.includes(":")) return handoff();
  const base = state.draft ?? (state.stage === "consent" ? prefilled : {});
  const answer = message.messenger ? hireAnswer(text, base) : undefined;
  const expected =
    message.messenger && !base.degree && base.birthDate && base.lastName
      ? "degree"
      : missingFields(base)[0];
  const local = extract(
    answer?.text ?? text,
    answer?.details ?? base,
    expected,
    state.stage === "review",
    {
      clarifyNumericDate: true,
    },
  );
  if (state.stage === "consent") {
    const submittedDetails = Object.entries(local.details).some(
      ([field, value]) =>
        value &&
        field !== "notes" &&
        field !== "firstName" &&
        field !== "lastName" &&
        value !== base[field as keyof Details],
    );
    const labelledName =
      local.details.firstName &&
      /^(?:(?:full|first) name|name)\s*[:=]/im.test(text);
    if (
      !submittedDetails &&
      !labelledName &&
      !(
        local.details.lastName &&
        !/^(?:thank you|many thanks|good day|good morning|good evening)$/i.test(
          command,
        )
      )
    )
      return { state, reply: initialForm };
    state = {
      ...state,
      stage: "intake",
      consentAt: new Date().toISOString(),
      aiConsent: useAI,
    };
  }
  if (
    message.hasCv &&
    !message.uploadCv &&
    !message.rejected &&
    state.consentAt &&
    message.cvLimit
  )
    return { state, upload: true };
  const draft = { ...local.details };
  delete draft.notes;
  if (
    state.aiConsent &&
    useAI &&
    text &&
    (missingFields(draft).length || (message.messenger && !draft.university)) &&
    !answer?.ordered &&
    (!local.ordered || local.details.notes)
  ) {
    const ai = await extractWithAI(text, expected, message.messenger);
    for (const key of Object.keys(ai ?? {}) as (keyof Details)[]) {
      if (draft[key] === base[key]) Object.assign(draft, { [key]: ai?.[key] });
    }
  }
  if (local.invalidDate || local.ambiguousDate) delete draft.birthDate;
  if (local.issues.phone) delete draft.phone;
  if (local.issues.email) delete draft.email;
  let cvPath = state.cvPath;
  const dateQuestion = local.ambiguousDate
    ? "Birth date (could you spell out the month?)"
    : local.invalidDate
      ? "Birth date (could you double-check the date?)"
      : undefined;
  let feedback = "";
  if (/^remove cv$/i.test(text)) cvPath = undefined;
  if (message.uploadCv || message.rejected || message.hasCv) {
    const cv =
      message.uploadCv && state.consentAt && message.cvLimit
        ? await message.uploadCv().catch(() => null)
        : null;
    if (cv) {
      cvPath = cv.path;
      for (const k of missingFields(draft)) {
        if (k === "firstName" && cv.details.lastName) {
          draft.firstName = cv.details.firstName;
          draft.lastName = cv.details.lastName;
        } else if (cv.details[k]) draft[k] = cv.details[k];
      }
    } else
      feedback = message.cvLimit
        ? "I couldn't attach your CV. You can try one PDF or DOCX up to " +
          message.cvLimit +
          " MB or continue without it.\n\n"
        : "I couldn't save your attachment with the application.\n\n";
  }
  const next: Thread = { ...state, stage: "intake", draft, cvPath };
  if (missingFields(draft).length || (message.messenger && !draft.university))
    return {
      state: next,
      reply: {
        text:
          feedback +
          form(draft, false, undefined, dateQuestion, message.messenger),
      },
    };
  const saved = saveApplication(next);
  const receipt = applicationReceipt(saved.candidate, !!cvPath);
  return {
    ...saved,
    cvPath,
    reply: {
      text:
        receipt.text +
        (feedback
          ? "\n\nWe couldn't save the new CV. You can send it to the advisor when they get in touch."
          : ""),
    },
  };
}
