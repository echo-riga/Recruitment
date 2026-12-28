import { browse, planInfo } from "./insurance-plans";
import type { Contact, QuoteContact } from "./quote-contact";
import { candidateSchema, getAge, type Candidate } from "./model";
import {
  extract,
  keys,
  missing,
  questions,
  type Details,
  type Field,
} from "./messenger-extract";
export { extract };
export type Thread = {
  stage:
    | "menu"
    | "client"
    | "consent"
    | "intake"
    | "review"
    | "edit"
    | "paused"
    | "complete";
  clientPlan?: string;
  planDraft?: Contact;
  quoteContact?: QuoteContact;
  hasSubmission?: boolean;
  inquiryKind?: "general";
  routingHistory?: { user: string; assistant: string }[];
  selectedPlan?: string;
  draft?: Details;
  cvPath?: string;
  consentAt?: string;
  handoff?: boolean;
  aiConsent?: boolean;
  asked?: Field;
  issues?: Partial<Record<"phone" | "email", string>>;
  skipped?: Field[];
  reviewing?: boolean;
  greetedAt?: number;
  introduced?: boolean;
  aiHistory?: { user: string; assistant: string }[];
};
export type Reply = { text: string; options?: string[] };
export type Result = { state: Thread; candidate?: Candidate; reply?: Reply };
export const applyLabel = "How to apply for FA";
export function faOverview(filipino = false): Result {
  return {
    state: { stage: "menu" },
    reply: {
      text: filipino
        ? "Ang financial advisor ay tumutulong sa mga kliyente na maintindihan ang kanilang insurance options. Kung gusto mong maging FA, puwede kang mag-apply dito. Susuriin ng advisor ang application mo at makikipag-ugnayan tungkol sa requirements at susunod na hakbang. May gusto ka bang itanong tungkol sa trabaho?"
        : "A financial advisor helps clients understand their insurance options. To become an FA with our team, you can apply here. An advisor will review your application and get in touch about requirements and next steps. What would you like to know about the role?",
      options: [applyLabel, "Talk to an advisor", "Menu"],
    },
  };
}
const options = [applyLabel, "I want to get a quote", "General inquiry"];
export const menu: Reply = {
  text:
    "Hi! I'm the team's chatbot. How can we help you today?\n\n" +
    options.map((label, i) => i + 1 + ". " + label).join("\n"),
  options,
};
export const advisorReply = {
  text: "Got it! An advisor will review your message and reply here. You can keep asking me questions while you wait.",
};
function planPrompt(): Result {
  return {
    state: { stage: "client" },
    reply: {
      text: "Which plan would you like a quote for? I can also explain the available Pru Life UK plans.",
      options: [browse, "Talk to an advisor", "Menu"],
    },
  };
}
export function clientStep(
  thread: Thread,
  text: string,
): (Result & { inquiry?: boolean; inquiryMessage?: string }) | undefined {
  const cmd = text
    .trim()
    .toLowerCase()
    .replace(/[.!?]+$/, "")
    .replace(/ po$/, "");
  if (
    /^(?:(?:i want (?:to )?)?(?:get )?a quote|quote|pa quote|pa-quote|become a client|client|change plan)$/.test(
      cmd,
    ) ||
    (thread.stage === "menu" && cmd === "2")
  ) {
    return planPrompt();
  }
  const direct = thread.stage === "menu";
  if (!direct && thread.stage !== "client") return;
  if (
    /\b(?:general inquiry|human|claims?|talk to|speak (?:to|with)|chat with|hiring|apply|application|recruitment|job|career)\b/.test(
      cmd,
    )
  )
    return;
  if (!direct && /^(thanks|thank you|salamat|maraming salamat)$/.test(cmd))
    return {
      state: thread,
      reply: {
        text: "You are welcome! Let me know if you have any other questions.",
      },
    };
  const info = planInfo(text.trim(), thread.selectedPlan, direct);
  if (direct && !info) return;
  if (/^(?:no|no thanks|not now|hindi|menu)$/.test(cmd))
    return { state: { stage: "menu" }, reply: menu };
  const yes =
    /^(?:yes|yes please|yes, please|yes, send it|oo|opo|sige|sure|confirm|send it)$/.test(
      cmd,
    );
  if (thread.clientPlan && yes && /[?\uFF1F]/.test(text))
    return {
      state: thread,
      reply: {
        text: "Would you like me to send your inquiry to the advisor?",
        options: ["Yes, send it", "No thanks"],
      },
    };
  if (thread.clientPlan && yes)
    return {
      state: { stage: "paused", handoff: true },
      inquiry: true,
      inquiryMessage: thread.clientPlan,
      reply: advisorReply,
    };
  if (!cmd || yes) return planPrompt();

  if (info?.options)
    return {
      state: { stage: "client" },
      reply: {
        text: info.text,
        options: [...info.options, "Talk to an advisor", "Menu"],
      },
    };
  if (info?.inquiry)
    return {
      state: {
        stage: "client",
        selectedPlan: info.selected,
        clientPlan: info.inquiry,
        inquiryKind: info.unlisted ? "general" : undefined,
      },
      reply: {
        text: info.unlisted
          ? info.text
          : info.text + "\n\nWould you like me to ask an advisor for a quote?",
        options: ["Yes, send it", browse, "No thanks"],
      },
    };
  const plan = text.trim();

  return {
    state: { stage: "client", clientPlan: plan, inquiryKind: "general" },
    reply: {
      text:
        "I can ask an advisor about that. Would you like me to send your question?\n\n" +
        plan.slice(0, 1800) +
        (plan.length > 1800 ? "..." : ""),
      options: ["Yes, send it", "Change plan", "No thanks"],
    },
  };
}
const names: Record<Field, string> = {
  firstName: "Name",
  birthDate: "Birth date",
  age: "Age",
  residence: "Home city",
  employment: "Work location",
  degree: "Course",
  phone: "Mobile number",
  email: "Email",
};
const consent: Reply = {
  text: "I'm the team's chatbot. We collect contact details, birth date, age and education for an advisor to review and follow up. You can also attach a CV if you’d like. May we collect and save your information?",
  options: ["Yes, that’s okay", "No thanks"],
};
const applicationForm: Reply = {
  text: `Thank you! Send your answers in one message, one per line in this order. No labels needed. Use MM/DD/YYYY for your birth date. For work location, enter the city or area, or write “Not working”.

Full name:
Birth date:
City of residence:
Work location:
Course:
Mobile number:
Email:

CV (optional): Attach one PDF or DOCX up to 5 MB before you confirm.

Leave a blank line for anything you're unsure about. I'll follow up only on missing details.`,
};
export function applicationDetails(d: Details) {
  const values = {
    ...d,
    firstName: [d.firstName, d.lastName].filter(Boolean).join(" "),
    birthDate: d.birthDate
      ? new Date(d.birthDate + "T00:00:00Z").toLocaleDateString("en-US", {
          month: "long",
          day: "numeric",
          year: "numeric",
          timeZone: "UTC",
        })
      : "",
    age: getAge({ birthDate: d.birthDate ?? "", age: d.age ?? null }),
  };
  const lines = keys.map(
    (k) => names[k] + ": " + (values[k] === "" ? "--" : (values[k] ?? "--")),
  );
  if (d.notes) lines.push("Other details: " + d.notes.slice(0, 300));
  return lines;
}
export function review(thread: Thread): Result {
  const lines = applicationDetails(thread.draft ?? {});
  lines.push(
    thread.cvPath
      ? "CV attached • Type Remove CV to detach it."
      : "Optional: Attach a CV before saving (PDF or DOCX, up to 5 MB).",
  );
  return {
    state: { ...thread, stage: "review", asked: undefined, reviewing: true },
    reply: {
      text:
        "Could you check that we got your details right?\n\n" +
        lines.join("\n"),
      options: ["Yes, save it", "Change something", "Talk to an advisor"],
    },
  };
}
export function ask(thread: Thread, field?: Field, lead = ""): Result {
  const d = thread.draft ?? {};
  const next = field ?? missing(d, thread.skipped);
  if (!next) return review(thread);
  const buttons: string[] = [];
  if (next === "employment") buttons.push("Not working");
  if (next !== "firstName" && !thread.reviewing) buttons.push("Skip for now");
  if (d.firstName && d.lastName && !thread.reviewing)
    buttons.push("Review my details");
  return {
    state: { ...thread, stage: "intake", asked: next },
    reply: {
      text:
        lead +
        (next === "phone" || next === "email"
          ? (thread.issues?.[next] ?? questions[next])
          : questions[next]),
      options: buttons.length ? buttons : undefined,
    },
  };
}
export function candidateDetails(c: Candidate): Details {
  return {
    firstName: c.firstName,
    lastName: c.lastName,
    birthDate: c.birthDate,
    age: getAge(c),
    email: c.email,
    phone: c.phone,
    residence: c.residence,
    employment: c.employment,
    degree: c.degree,
  };
}
export function saveApplication(
  thread: Thread,
): Result & { candidate: Candidate } {
  const d = thread.draft!;
  const birthDate = d.birthDate || "";
  const candidate = candidateSchema.parse({
    id: crypto.randomUUID(),
    firstName: "",
    lastName: "",
    email: "",
    phone: "",
    degree: "",
    residence: "",
    employment: "",
    exam: "Unknown",
    debriefing: "Unknown",
    status: "In Progress",
    ...d,
    birthDate,
    age: birthDate ? null : (d.age ?? null),
    notes: d.notes ?? "",
    updatedAt: new Date().toISOString(),
  });
  return {
    candidate,
    state: {
      stage: "complete",
      consentAt: thread.consentAt,
      aiConsent: thread.aiConsent,
    },
    reply: {
      text: `Thanks, ${candidate.firstName}. We received your application. An advisor will review it and get in touch.`,
      options: ["Start over", "Review my details", "Talk to an advisor"],
    },
  };
}
export const confirmationCommand =
  /^(yes|yes, save it|save|save my details|confirm|i confirm|correct|yes po|tama|opo|looks good)$/;

export function respond(
  thread: Thread,
  input: string,
  existing?: Candidate,
  aiDetails?: Details,
): Result {
  const text = input.trim(),
    cmd = text
      .toLowerCase()
      .replace(/[.!]+$/, "")
      .replace(/’/g, "'");
  if (cmd === "start over" || cmd === "restart")
    return { state: { stage: "consent" }, reply: consent };
  if (cmd === "menu") return { state: { stage: "menu" }, reply: menu };
  if (thread.stage === "paused") return { state: thread };
  if (cmd === "remove cv" && thread.cvPath) {
    const cleared = { ...thread, cvPath: undefined };
    return thread.stage === "review"
      ? review(cleared)
      : ask(cleared, thread.asked, "CV removed. ");
  }
  if (
    /^(stop|cancel|no thanks|decline|ayoko)$/.test(cmd) ||
    (thread.stage === "consent" && cmd === "no")
  ) {
    return {
      state: { stage: "paused" },
      reply: { text: "No problem. We’ll stop here.", options: ["Menu"] },
    };
  }
  if (
    /^(general inquiry|general question|talk to an advisor|human|advisor|agent|i have a question)$/.test(
      cmd,
    )
  ) {
    return {
      state: { stage: "paused", handoff: true },
      reply: advisorReply,
    };
  }
  const greeting =
    /^(hi|hello|hey|good morning|good afternoon|good evening|kumusta|kamusta)( po)?$/.test(
      cmd,
    );
  if (
    /^(how to apply for fa|become an fa|become a financial advisor|apply|fa|i want to apply|how (do|can) i apply\??|interested po|interested)$/.test(
      cmd,
    )
  ) {
    return { state: { stage: "consent" }, reply: consent };
  }
  const client = clientStep(thread, text);
  if (client) return client;
  if (thread.stage === "menu") {
    if (greeting && thread.greetedAt && Date.now() - thread.greetedAt < 15000)
      return { state: thread };
    return { state: { stage: "menu", greetedAt: Date.now() }, reply: menu };
  }
  if (thread.stage === "consent") {
    if (
      !/^(i agree|yes(,? that's okay| po)?|agree|oo|opo|sure|okay|ok|sige( po)?|go ahead)$/.test(
        cmd,
      )
    )
      return {
        state: thread,
        reply: consent,
      };
    const start: Thread = {
      stage: "intake",
      consentAt: new Date().toISOString(),
      aiConsent: true,
      draft: {},
    };
    return { state: start, reply: applicationForm };
  }
  const confirm = confirmationCommand.test(cmd);
  if (thread.stage === "complete" && existing) {
    if (confirm)
      return {
        state: thread,
        reply: {
          text: "Your application is already saved.",
          options: ["Review my details", "Start over"],
        },
      };
    if (greeting || cmd === "thanks" || cmd === "thank you")
      return {
        state: thread,
        reply: {
          text: "Hi! Would you like to check your details or speak with our team?",
          options: ["Review my details", "Start over", "Talk to an advisor"],
        },
      };
    thread = {
      ...thread,
      stage: "review",
      draft: candidateDetails(existing),
      reviewing: true,
    };
  }
  const base = thread.draft ?? {};
  const ready = !!(base.firstName && base.lastName);
  if (ready && /^(done|review my details|review|finish)$/.test(cmd))
    return review({ ...thread, draft: base });
  if (confirm) {
    if (!ready) return ask(thread, "firstName");
    if (thread.stage === "review") return saveApplication(thread);
    if (/^(save|save my details|yes, save it|confirm|i confirm)$/.test(cmd))
      return review(thread);
    return ask(thread, thread.asked);
  }
  if (/^(change something|edit|change|no|not quite)$/.test(cmd) && ready) {
    return {
      state: { ...thread, stage: "edit", reviewing: true },
      reply: {
        text: "Which detail would you like to change?",
        options: [
          ...keys
            .filter((k) => k !== "age" || !base.birthDate)
            .map((k) => names[k]),
          ...(base.notes ? ["Remove extra notes"] : []),
        ],
      },
    };
  }
  if (thread.stage === "edit") {
    if (cmd === "remove extra notes")
      return review({ ...thread, draft: { ...base, notes: "" } });
    const field = keys.find((k) => names[k].toLowerCase() === cmd);
    if (field) return ask(thread, field);
  }
  if (greeting || cmd === "keep going") {
    if (!thread.asked && !thread.reviewing && !Object.keys(base).length)
      return { state: thread, reply: applicationForm };
    return thread.reviewing ? review(thread) : ask(thread, thread.asked);
  }
  if (text.endsWith("?") && !aiDetails)
    return {
      state: thread,
      reply: {
        text: "Would you like someone from our team to answer that?",
        options: ["Talk to an advisor", "Keep going"],
      },
    };
  const expected = thread.asked ?? missing(base, thread.skipped);
  if (
    /^(skip|skip for now|later)$/.test(cmd) &&
    expected &&
    expected !== "firstName"
  ) {
    if (thread.reviewing) return review(thread);
    return ask({ ...thread, skipped: [...(thread.skipped ?? []), expected] });
  }
  const extracted = extract(
    text,
    base,
    expected,
    !!thread.reviewing || thread.asked === "age",
  );
  const { clarify, invalidDate } = extracted;
  const details = aiDetails ? { ...base, ...aiDetails } : extracted.details;
  if (aiDetails && invalidDate) details.birthDate = base.birthDate;
  if (aiDetails && clarify) details.age = base.age;
  if (details.birthDate)
    details.age = getAge({ birthDate: details.birthDate, age: null });
  const issues = { ...thread.issues, ...extracted.issues };
  for (const field of ["phone", "email"] as const) {
    if (details[field] && !extracted.issues[field]) delete issues[field];
  }
  const next: Thread = { ...thread, draft: details, issues };
  if (
    (expected === "phone" || expected === "email") &&
    extracted.issues[expected]
  )
    return ask(next, expected);
  if (invalidDate) return ask(next, "birthDate", "Could you check that date? ");
  if (clarify)
    return ask(next, "age", "I want to make sure I got that right. ");
  if (thread.reviewing && details.firstName && details.lastName)
    return review(next);
  const lead =
    !ready && details.firstName && details.lastName
      ? "Nice to meet you, " + details.firstName + "! "
      : "";
  return ask(next, undefined, lead);
}
