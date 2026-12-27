import { handleIntake, type IntakeResult } from "./recruitment-intake";
import { applyLabel, menu, type Thread, type Reply } from "./messenger";
import {
  advisorLabel,
  starters,
  welcomeGreeting,
  type FacebookPage,
} from "./messenger-welcome";
import { pageCredentials } from "./facebook-pages";

export async function pageIntake(
  kind: FacebookPage,
  state: Thread,
  message: Parameters<typeof handleIntake>[1],
): Promise<IntakeResult> {
  const recruitment = kind === "facebook";
  const first = starters[kind][0];
  const options = [
    recruitment ? "Become an advisor" : "I want a quote",
    advisorLabel,
  ];
  const greeting: Reply = {
    text:
      welcomeGreeting +
      "\n\n1. " +
      first.question +
      "\n2. " +
      starters[kind][1].question,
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
  if (
    /^(?:talk to an advisor|i want to talk to an advisor|general inquiry|i have a general inquiry)$/i.test(
      cmd,
    ) ||
    (choosing && cmd === "2")
  )
    text = advisorLabel;
  else if (
    (choosing && cmd === "1") ||
    cmd === options[0].toLowerCase() ||
    text === first.question
  )
    text = first.payload;
  const advisor = text === advisorLabel;
  if (
    !advisor &&
    !/^(?:stop|cancel|unsubscribe|no thanks|please stop)\b/i.test(text)
  ) {
    if (
      !recruitment &&
      (message.uploadCv ||
        message.rejected ||
        /\b(?:apply as|apply for (?:fa|a job)|become (?:an? )?(?:fa|financial advis[oe]r)|recruitment|hiring|career|maging fa)\b/i.test(
          text,
        ))
    )
      return redirect();
    if (
      recruitment &&
      /^(?:i want (?:to get )?a quote|view plans|change plan|quote|can i get an insurance quote)$/i.test(
        text.replace(/[?!.]+$/, ""),
      )
    )
      return redirect();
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
  if (!reply) return result;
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
      text: "I’ve passed your request to an advisor. They’ll reply here. You can send your question now, too.",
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
