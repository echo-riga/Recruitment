import { browse, planInfo } from "./insurance-plans";
import type { Thread } from "./messenger";
import { contactFields, missingContact, readContact } from "./quote-contact";
import type { IntakeResult } from "./recruitment-intake";

export function startPlanForm(): IntakeResult {
  return {
    state: { stage: "client", planDraft: {} },
    reply: {
      text: `Thank you for your interest! To help you get started, kindly provide the following details:

• Preferred insurance plan
• Full name
• Phone number
• Email address
• Address

An advisor will review your information and guide you through the next steps.

By sharing your details, you agree that we can use them to respond to your inquiry.`,
    },
  };
}

// Keep contact lines out of plan descriptions and AI routing.
export function readPlanForm(
  state: Thread,
  text: string,
): IntakeResult | undefined {
  if (!state.planDraft || state.stage !== "client") return;
  if (
    /^(?:yes|no|confirm|send it|sure|oo|opo|sige|hindi|menu|stop|cancel|unsubscribe|restart|start over|change plan|not now|no thanks|please stop|do not contact|not interested|apply|talk to|speak to|human|agent|advisor|help|hi|hello|thanks|thank you)\b/i.test(
      text,
    )
  )
    return;
  const lines = text
    .replace(
      /[,;]\s*(?=(?:(?:preferred )?(?:insurance )?plan(?: name)?|full name|name|phone(?: number)?|mobile|email(?: address)?|address)\s*[:=])/gi,
      "\n",
    )
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[•*-]\s*/, ""))
    .filter(Boolean);
  const label = /^(?:preferred )?(?:insurance )?plan(?: name)?\s*[:=]\s*/i;
  const index = lines.findIndex((line) => label.test(line));
  const first = lines[0] ?? "";
  const info = /[:=@]|\d{7}/.test(first)
    ? undefined
    : planInfo(first, undefined, true);
  if (
    index < 0 &&
    lines.length === 1 &&
    (/[?？]/.test(first) ||
      /\b(?:explain|how|what|cost|price|magkano|benefits?|details|tell me|available)\b/i.test(
        first,
      ) ||
      info?.options)
  )
    return;
  let plan = state.clientPlan;
  if (
    index >= 0 ||
    info?.selected ||
    info?.unlisted ||
    (lines.length >= 5 && !/[:=@\d]/.test(first))
  ) {
    const name = lines
      .splice(Math.max(index, 0), 1)[0]
      .replace(label, "")
      .trim();
    if (name && name.length <= 150 && !/[@?]|\d{7}/.test(name)) plan = name;
  }
  const details = readContact(lines.join("\n"), state.planDraft);
  if (!details && plan === state.clientPlan && index < 0) return;
  const planDraft = details ?? state.planDraft;
  const missing = missingContact(planDraft).map((key) => contactFields[key]);
  const next: Thread = {
    stage: "client",
    planDraft,
    clientPlan: plan,
    selectedPlan: plan ? planInfo(plan, undefined, true)?.selected : undefined,
  };
  if (!plan)
    return {
      state: next,
      reply: {
        text: "Which insurance plan would you like to inquire about? If you’re unsure, I can walk you through the available options.",
      },
    };
  const remaining = missing.length
    ? "Could you also share the following?\n• " + missing.join("\n• ") + "\n\n"
    : "";
  return {
    state: next,
    reply: {
      text:
        remaining +
        "Would you like me to send your inquiry about " +
        plan +
        " to an advisor?",
      options: ["Yes, send it", "No thanks"],
    },
  };
}

export function wantsPlanHelp(text: string) {
  return /^(?:(?:can you |please )?walk me through (?:the |your )?(?:available )?(?:options|plans)|not sure|unsure|i(?:’|')?m (?:still )?(?:not sure|unsure)|i don['’]?t know|di ko alam|hindi ko alam|explain (?:the )?(?:available )?plans|show (?:me )?(?:the )?plans|view plans)(?: yet| po)?[.!?]*$/i.test(
    text,
  )
    ? browse
    : undefined;
}
