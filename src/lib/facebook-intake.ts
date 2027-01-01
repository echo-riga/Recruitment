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
import { facebookCatalog, planTopics } from "./insurance-plans";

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
      ? "insurance inquiries and quotes"
      : "financial advisor applications and career opportunities";
    return {
      state,
      reply: {
        text: other
          ? "For " +
            topic +
            ", please message our " +
            (recruitment ? "insurance" : "recruitment") +
            " Page through the link below.\n\nhttps://m.me/" +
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
  const topic =
    planTopics.find((name) => name.toLowerCase() === cmd) ??
    (/^(?:vul|investment-linked|investment-linked or vul|vul plans)$/.test(cmd)
      ? planTopics[1]
      : /^(?:payouts|plans with payouts)$/.test(cmd)
        ? planTopics[2]
        : undefined);
  const broad = cmd
    .replace(/\bpru\s*life(?: uk)?\b/g, "")
    .replace(/[,?!]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .replace(/^(?:hi|hello|good day) /, "")
    .replace(
      /^(?:(?:what|which)(?: are)?|is there|are there|do you have|can i see|list of|show me|may|meron|ano|anong) /,
      "",
    );
  const catalogRequest =
    /^(?:(?:po|bang|ba|kayong|ang|mga|the|your|any|all|of|available|insurance) )*plans?(?: (?:available|po|ba|do you offer|do you have|you offer|you have|sa|ng|for|in|from))*$/.test(
      broad,
    );
  if (
    !advisor &&
    (topic ||
      catalogRequest ||
      (wantsPlanHelp(text) && (!recruitment || /plans/i.test(text))))
  ) {
    if (recruitment) return redirect();
    return {
      state: { stage: "client", planDraft: state.planDraft },
      reply: {
        text: facebookCatalog(topic),
        options: ["Get a plan", advisorLabel],
      },
    };
  }
  if (!recruitment && !advisor) {
    if (
      selected === actions[1] ||
      cmd === "how can i inquire about insurance plans"
    )
      return {
        state: { stage: "client", planDraft: state.planDraft },
        reply: {
          text: "I’d be happy to help you explore our insurance plans. What would you like to learn more about?\n\n• Traditional plans\n• Investment-linked or VUL plans\n• Insurance with payouts\n\nIf you already have a specific plan in mind, feel free to ask me about it.",
          options: [
            "Traditional plans",
            "VUL plans",
            "Plans with payouts",
            "View plans",
            advisorLabel,
          ],
        },
      };
    if (
      selected === actions[0] ||
      /^(?:i want to |i would like to |can i )?(?:get|buy|avail)(?: of)? (?:an? )?(?:insurance )?plan$/.test(
        cmd,
      )
    )
      return startPlanForm(
        state.planDraft ??
          (state.stage === "client" && state.selectedPlan
            ? { plan: state.selectedPlan }
            : {}),
      );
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
      return startPlanForm({
        ...state.planDraft,
        plan:
          cmd === "change plan"
            ? undefined
            : (state.selectedPlan ?? state.planDraft?.plan),
      });
    if (
      state.planDraft &&
      state.clientPlan &&
      !state.inquiryKind &&
      /^(?:yes|yes, send it|send it|confirm)$/.test(cmd)
    )
      return startPlanForm({
        ...state.planDraft,
        plan: state.selectedPlan ?? state.clientPlan,
      });
    if (state.planDraft) {
      const form = readPlanForm(state, text);
      if (form) return form;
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
  if (!recruitment) {
    if (result.quoteUpdate && !state.quoteContact)
      return startPlanForm(state.planDraft ?? { plan: state.selectedPlan });
    if (reply.text.startsWith("Yes, we offer several Pru Life UK plans."))
      reply.text = facebookCatalog();
    if (result.state.stage === "client" && state.planDraft)
      result.state.planDraft = state.planDraft;
    if (
      result.state.clientPlan &&
      result.state.inquiryKind !== "general" &&
      reply.options?.includes("Yes, send it")
    ) {
      result.state.clientPlan = undefined;
      reply.text = reply.text.replace(
        /\n\n(?:Would you like me to ask an advisor for a quote|Gusto mo bang humingi ng quote sa advisor)\?$/,
        "",
      );
      reply.options = ["Get a plan", "View plans", advisorLabel];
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
  if (
    result.inquiry &&
    !result.quoteUpdate &&
    (advisor || (!state.handoff && !result.inquiryMessage))
  ) {
    if (advisor) result.inquiryMessage = "I want to talk to an advisor";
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
