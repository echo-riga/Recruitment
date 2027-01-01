import { browse, planInfo } from "./insurance-plans";
import type { Thread } from "./messenger";
import { birthDate } from "./messenger-extract";
import { readContact, type Contact } from "./quote-contact";
import type { IntakeResult } from "./recruitment-intake";
import {
  inquiryFields,
  missingLabels,
  receipt,
  requestFields,
} from "./facebook-forms";

export function startPlanForm(planDraft: Contact = {}): IntakeResult {
  return {
    state: { stage: "client", planDraft },
    reply: {
      text:
        requestFields(
          inquiryFields(planDraft),
          "Thank you for your interest! To help you get started, kindly provide the following details:",
        ) +
        "\n\nAn advisor will review your information and guide you through the next steps." +
        "\n\nBy sending your details, you agree that we can use them to respond to your insurance inquiry and follow up with you.",
    },
  };
}

function readBirthday(value: string) {
  const compact = value.match(/^(\d{2})[/-]?(\d{2})[/-]?(\d{2}|\d{4})$/);
  if (!compact) return birthDate(value);
  const [, month, day, year] = compact;
  const yyyy =
    year.length === 4
      ? year
      : (Number(year) <= new Date().getFullYear() % 100 ? "20" : "19") + year;
  return birthDate([yyyy, month, day].join("-"));
}

const label =
  /^(?:(?:preferred )?(?:insurance )?plan(?: name)?|(?:full )?name|birth\s*date(?: \(mmddyy\))?|dob|occupation|job|location(?:\s*\/\s*residence)?|residence|address|(?:mobile|phone)(?: number)?|email(?: address)?)\s*[:=]\s*/i;

// Keep form values out of conversational routing, including partial replies.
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
    .replace(/[,;]\s*(?=[a-z /()]{2,35}[:=])/gi, "\n")
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[•*-]\s*/, ""))
    .filter(Boolean);
  if (
    lines.length === 1 &&
    !label.test(text) &&
    (/[?？]/.test(text) ||
      /\b(?:explain|how|what|cost|price|magkano|benefits?|details|tell me|available|apply|application|quote)\b/i.test(
        text,
      ) ||
      planInfo(text, undefined, true)?.options)
  )
    return;

  const details = { ...state.planDraft };
  if (!details.plan && state.clientPlan && state.inquiryKind !== "general")
    details.plan = state.selectedPlan ?? state.clientPlan;
  const missing = missingLabels(inquiryFields(details));
  const ordered =
    lines.length === missing.length && !lines.some((line) => label.test(line));
  let recognized = false;
  for (const [i, line] of lines.entries()) {
    const prefix = line.match(label)?.[0];
    const key = (prefix || (ordered ? missing[i] : "")).toLowerCase();
    const value = line.slice(prefix?.length ?? 0).trim();
    if (!value) continue;
    if (prefix) recognized = true;
    const product =
      !prefix && !/[:=@]|\d{7}/.test(value)
        ? planInfo(value, undefined, true)?.selected
        : undefined;
    if (/plan/.test(key) || product) {
      if (value.length <= 150 && !/[@?]|\d{7}/.test(value)) {
        details.plan = product || value;
        recognized = true;
      }
      continue;
    }
    if (
      /birth|dob/.test(key) ||
      /^\d{6}$|^\d{1,4}[/-]\d{1,2}[/-]\d{2,4}$|^[a-z]{3,9} \d{1,2},? \d{4}$/i.test(
        value,
      )
    ) {
      details.birthDate = readBirthday(value);
      recognized = true;
      continue;
    }
    if (
      /occupation|job/.test(key) ||
      (!key &&
        details.name &&
        details.birthDate &&
        !details.occupation &&
        !/[@\d]/.test(value))
    ) {
      if (value.length <= 150 && /\p{L}/u.test(value) && !value.includes("@")) {
        details.occupation = value;
        recognized = true;
      }
      continue;
    }
    const address =
      (/address|location|residence/.test(key) && !key.startsWith("email")) ||
      (!key &&
        details.occupation &&
        !details.address &&
        !/[@]|\d{7}/.test(value));
    const contact = readContact(address ? "Address: " + value : line, details);
    if (contact) {
      Object.assign(details, contact);
      recognized = true;
    }
  }
  if (!recognized && !ordered) return;
  const fields = inquiryFields(details);
  if (missingLabels(fields).length || !details.name || !details.plan)
    return {
      state: { stage: "client", planDraft: details },
      reply: { text: requestFields(fields) },
    };
  return {
    state: { stage: "menu", handoff: true, selectedPlan: details.plan },
    inquiry: true,
    inquiryMessage: details.plan,
    quoteUpdate: { id: crypto.randomUUID(), question: details.plan, details },
    reply: {
      text: receipt(details.name.split(/\s+/)[0], fields, "insurance inquiry"),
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
