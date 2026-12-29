import { handleIntake, type IntakeResult } from "./recruitment-intake";
import { applyLabel, menu, type Thread, type Reply } from "./messenger";
import {
  advisorLabel,
  starters,
  introduction,
  menuPrompt,
  type FacebookPage,
} from "./messenger-welcome";
import { pageCredentials } from "./facebook-pages";
import {
  readPlanForm,
  startPlanForm,
  wantsPlanHelp,
} from "./facebook-plan-form";
import { contactPrompt, missingContact } from "./quote-contact";

type SessionEvent = {
  text: string;
  button?: "postback" | "quick_reply";
  receivedAt?: Date;
  manual: boolean;
};

// The published ice breakers arrive as postbacks. In-chat quick replies and
// typed text can have exactly the same payload but don't reopen the chat.
export function startsMessengerSession(
  kind: FacebookPage,
  state: Thread,
  event: SessionEvent,
  previous: Date,
) {
  if (event.manual || (state.stage === "paused" && !state.handoff))
    return false;
  const text = event.text.trim();
  const actions = starters[kind];
  if (event.button === "postback")
    return actions.some((action) => action.payload === text);
  if (
    event.button ||
    (event.receivedAt?.getTime() ?? Date.now()) - previous.getTime() < 86400000
  )
    return false;

  const cmd = text.toLowerCase().replace(/[.!?]+$/, "");
  if (
    /^(?:hi|hello|hey|good (?:morning|afternoon|evening)|kumusta|kamusta)(?: po)?$/.test(
      cmd,
    )
  )
    return true;
  if (
    actions.some((action) => action.question.toLowerCase() === cmd) ||
    /^(?:i want to apply|apply|apply as an fa|i want a quote|get a quote|how (?:can|do) i apply|how to apply|paano (?:po )?(?:mag[ -]?)?apply|what (?:insurance )?plans do you offer)\b/i.test(
      cmd,
    )
  )
    return true;
  // A late answer, quote confirmation or change of plan continues the same flow.
  if (
    state.planDraft ||
    state.quoteContact ||
    state.draft ||
    !["menu", "complete"].includes(state.stage)
  )
    return false;
  if (
    /^(?:menu|start over|restart|yes|no|thanks|thank you|salamat|ok|okay|confirm|send it|change plan|view plans|[123])\b/i.test(
      cmd,
    )
  )
    return false;
  return (
    /\b(?:apply|application|hiring|career|financial advisor|maging fa|insurance|plans?|quote|quotation|pru\w+|inquire|inquiry|talk to an advisor)\b/i.test(
      cmd,
    ) &&
    !/\b(?:that|those|it|instead|another|other|previous|follow[ -]?up|status)\b/i.test(
      cmd,
    )
  );
}

export async function pageIntake(
  kind: FacebookPage,
  state: Thread,
  message: Parameters<typeof handleIntake>[1],
): Promise<IntakeResult> {
  const result = await routePageMessage(kind, state, message);
  if ((state.introduced || result.reply) && !result.state.introduced) {
    result.state = { ...result.state, introduced: true };
  }
  if (!state.introduced && result.reply) {
    const separator = result.reply.text.startsWith(menuPrompt) ? " " : "\n\n";
    result.reply = {
      ...result.reply,
      text: introduction[kind] + separator + result.reply.text,
    };
  }
  return result;
}

async function routePageMessage(
  kind: FacebookPage,
  state: Thread,
  message: Parameters<typeof handleIntake>[1],
): Promise<IntakeResult> {
  const recruitment = kind === "facebook";
  const actions = starters[kind];
  const options = actions.map((action) => action.payload);
  const greeting: Reply = {
    text:
      menuPrompt +
      "\n\n" +
      actions.map((action, i) => i + 1 + ". " + action.question).join("\n"),
    options,
  };
  const redirect = (): IntakeResult => {
    const other = pageCredentials(recruitment ? "inquiry" : "facebook");
    const topic = recruitment
      ? "insurance quotes and plans"
      : "financial advisor applications";
    return {
      state,
      reply: {
        text: other
          ? "For " +
            topic +
            ", please message our other Page at https://m.me/" +
            other.id
          : "For " +
            topic +
            ", please ask an advisor to direct you to the right Page.",
        options,
      },
    };
  };
  let text = message.text.trim();
  const cmd = text.toLowerCase().replace(/[.!?]+$/, "");
  if (
    state.stage === "paused" &&
    !state.handoff &&
    !/^(?:menu|restart|start over|get_started)$/.test(cmd)
  )
    return { state };
  const choosing = state.stage === "menu";
  const selected =
    choosing && /^[1-3]$/.test(cmd)
      ? actions[Number(cmd) - 1]
      : actions.find((action) =>
          [action.question, action.payload].some(
            (label) => label.toLowerCase() === cmd,
          ),
        );
  if (selected) text = selected.payload;
  if (
    /^(?:talk to an advisor|i want to talk to an advisor|general inquiry|i have a general inquiry)$/i.test(
      cmd,
    )
  )
    text = advisorLabel;
  else if (
    recruitment &&
    (selected === actions[0] ||
      cmd === "become an advisor" ||
      cmd === "how do i apply to be a financial advisor")
  )
    text = applyLabel;
  const advisor = text === advisorLabel;
  if (
    !advisor &&
    !/^(?:stop|cancel|unsubscribe|no thanks|please stop)\b/i.test(text)
  ) {
    if (
      !recruitment &&
      (message.uploadCv ||
        message.rejected ||
        /^(?:apply as an fa|i want to apply as a financial advisor|how do i apply to be a financial advisor)$/i.test(
          cmd,
        ))
    )
      return redirect();
    if (
      recruitment &&
      /^(?:i want (?:to get )?a quote|(?:i want to )?get (?:an insurance|a) plan|view plans|change plan|quote|can i get an insurance quote|(?:how can i |i want to )?inquire about (?:insurance )?plans)$/i.test(
        text.replace(/[?!.]+$/, ""),
      )
    )
      return redirect();
  }
  if (!recruitment && !advisor) {
    if (
      selected === actions[1] ||
      cmd === "how can i inquire about insurance plans"
    )
      return {
        state: { stage: "client" },
        reply: {
          text: "I’d be happy to help you explore our insurance plans. What would you like to learn more about?\n\n• Available insurance plans\n• Benefits and coverage\n• Premiums and payment options\n• Eligibility and requirements\n\nIf you already have a specific plan in mind, feel free to ask me about it.",
          options: [
            "View plans",
            "Benefits & coverage",
            "Premiums & payments",
            "Eligibility",
            advisorLabel,
          ],
        },
      };
    if (selected === actions[0]) return startPlanForm();
    if (
      state.stage === "client" &&
      /^(?:available insurance plans|benefits (?:and|&) coverage|premiums (?:and payment options|& payments)|eligibility(?: and requirements)?)$/i.test(
        cmd,
      )
    ) {
      if (cmd === "available insurance plans") text = "View plans";
      else
        return {
          state: { ...state, clientPlan: undefined },
          reply: {
            text:
              (cmd.startsWith("benefits")
                ? "Benefits and coverage vary by plan."
                : "An advisor can confirm personal premiums, payment options and eligibility.") +
              " Which plan would you like to know more about?",
            options: ["View plans", advisorLabel],
          },
        };
    }
    if (
      /^(?:i want (?:to get )?a quote|get a quote|quote|change plan)$/i.test(
        text,
      )
    )
      return startPlanForm();
    if (state.planDraft) {
      const help = wantsPlanHelp(text);
      if (help) text = help;
      else {
        const form = readPlanForm(state, text);
        if (form) return form;
      }
    }
  }
  // Old conversations may still have a quotation from before the split.
  const oldQuote =
    recruitment &&
    (state.quoteContact ||
      (state.stage === "client" && state.inquiryKind !== "general"));
  const current: Thread = oldQuote
    ? {
        stage: "menu",
        draft: state.draft,
        consentAt: state.consentAt,
        cvPath: state.cvPath,
      }
    : state;
  const result = await handleIntake(current, {
    ...message,
    text,
    messenger: true,
    uploadCv: recruitment ? message.uploadCv : undefined,
  });
  const reply = result.reply;
  if (!reply) {
    // A silent routing decision must not clear a legacy pending quote.
    if (oldQuote && result.state === current) return { state };
    return result;
  }
  if (!recruitment && state.planDraft) {
    if (result.state.stage === "client")
      result.state.planDraft = state.planDraft;
    if (result.quoteUpdate) {
      result.quoteUpdate.details = state.planDraft;
      const incomplete = missingContact(state.planDraft).length > 0;
      result.state.quoteContact = incomplete ? result.quoteUpdate : undefined;
      result.reply = {
        text: incomplete
          ? contactPrompt(state.planDraft, true)
          : "Thank you! I’ve sent your plan inquiry and contact details to an advisor for follow-up.",
      };
      return result;
    }
  }
  const choices = reply.options ?? [];
  if (
    reply === menu ||
    reply.options === menu.options ||
    (choices.includes(applyLabel) && choices.includes("View plans"))
  ) {
    return { ...result, reply: greeting };
  }
  if (
    recruitment &&
    (result.quoteUpdate ||
      (result.state.stage === "client" &&
        result.state.inquiryKind !== "general") ||
      choices.includes("View plans"))
  )
    return redirect();
  if (
    !recruitment &&
    (result.candidate ||
      ["consent", "intake", "review", "edit", "complete"].includes(
        result.state.stage,
      ) ||
      choices.includes(applyLabel))
  )
    return redirect();
  if (result.inquiry && advisor) {
    result.inquiryMessage = "I want to talk to an advisor";
    result.reply = {
      text: "Certainly! I’ve forwarded your request to an advisor who will assist you personally. Feel free to leave your questions here while you wait.",
    };
  } else if (reply.options) {
    result.reply = {
      ...reply,
      options: reply.options.map((label) =>
        label === "General inquiry" ? advisorLabel : label,
      ),
    };
  }
  return result;
}
