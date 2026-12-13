import { candidateSchema, getAge, type Candidate } from "./model";

type Details = Pick<
  Candidate,
  | "firstName"
  | "lastName"
  | "age"
  | "degree"
  | "email"
  | "phone"
  | "residence"
  | "employment"
  | "notes"
>;
export type Thread = {
  stage: "menu" | "consent" | "intake" | "paused" | "complete";
  draft?: Partial<Details>;
  consentAt?: string;
};
export type Reply = { text: string; options?: string[] };
type Result = { state: Thread; candidate?: Candidate; reply?: Reply };
const options = ["Become an FA", "General inquiry", "Talk to an advisor"];
const menu: Reply = {
  text: "Hi! I’m the automated Page assistant. How can we help?",
  options,
};
const fields = {
  firstName: "full name (first and last)",
  age: "age",
  email: "email",
  phone: "mobile number",
  degree: "degree",
  residence: "city of residence",
  employment: "work location (or N/A)",
};
function missing(d: Partial<Details>) {
  return (Object.keys(fields) as (keyof typeof fields)[]).filter(
    (k) => !d[k] || (k === "firstName" && !d.lastName),
  );
}
function prompt(d: Partial<Details>) {
  if (!missing(d).length)
    return "Your details are already saved. Type Update followed by a correction or Done to finish.";
  return (
    "Please send your " +
    missing(d)
      .map((k) => fields[k])
      .join(", ") +
    ". You can send several together using labels." +
    (d.firstName ? " Type Done to finish." : "") +
    " Type Stop to pause."
  );
}
const namePattern = /^[\p{L}][\p{L}.’'-]*(?:\s+[\p{L}][\p{L}.’'-]*){1,8}$/u;
export function extract(text: string, current: Partial<Details>) {
  const d: Partial<Details> = { ...current };
  const notes: string[] = [];
  const corrections = /\b(?:sorry|correction|actually|pala|update)\b/i.test(
    text,
  );
  text = text.replace(/^(?:correction|update)[: ]+/i, "");
  let clarify = false;
  const ages = new Set<number>();
  const next = missing(d)[0];
  for (let part of text.split(
    /[\n,;]+|[.!]\s+|(?<!first|last|full)\s+(?=(?:age|(?:first |last |full )?name|email|phone|degree|residence|employment)\s*[:=])|\s+(?:and )?(?=(?:taga[- ]|i live in |i work in |my age is |\d{1,3} years? old\b))/i,
  )) {
    part = part.trim().replace(/[.!]+$/, "");
    if (!part) continue;
    const email = part.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    if (email && candidateSchema.shape.email.safeParse(email).success) {
      d.email = email;
      part = part
        .replace(email, "")
        .replace(/^(?:my )?e-?mail(?: address)?(?: is)?[\s:=]*/i, "")
        .trim();
    }
    const phone = part.match(
      /(?:\+?63|0)9(?:[ -]?\d){9}(?!\d)|\+?\d{8,15}\b/,
    )?.[0];
    if (phone) {
      d.phone = phone.replace(/[ -]/g, "");
      part = part
        .replace(phone, "")
        .replace(
          /^(?:my )?(?:mobile|phone|contact|cell)(?: number| no)?(?: is)?[\s:=]*/i,
          "",
        )
        .trim();
    }
    if (!part) continue;
    const agePattern =
      /\b(?:(?:my )?age(?: ko)?(?: is)?[\s:=.-]*|i am |i['’]m )(\d{1,3})\b(?!\s*(?:years? of|months?))|\b(\d{1,3})\s*(?:years? old|yrs? old|y\/o|yo|age|na po ako|na ako|pala ako)\b/gi;
    part = part
      .replace(agePattern, (_, a, b) => {
        ages.add(Number(a ?? b));
        return "";
      })
      .trim();
    if (/^\d{1,3}(?: po)?$/i.test(part) && (next === "age" || corrections)) {
      ages.add(parseInt(part));
      continue;
    }
    if (
      !part ||
      /^(?:po|ako|sorry|ay sorry|years? old|salamat|thanks|thank you)$/i.test(
        part,
      )
    )
      continue;
    const home = part.match(
      /^(?:taga[- ]?|(?:i live in|from|nakatira (?:ako )?sa|residence|address|city|location|area of residence)\b[\s:=]+)(.+)/i,
    );
    const work =
      part.match(
        /^(?:i work in|work location|employment|area of employment|work)\b[\s:=]+(.+)/i,
      ) ?? part.match(/^sa (.+?) ako (?:nagwowork|nagtatrabaho)/i);
    const degree =
      part.match(/^(?:degree|course|graduate of)\b[\s:=]+(.+)/i) ??
      part.match(
        /^((?:BS[a-z]{0,8}|BA|AB|MBA|BSc)(?:\s+.+)?|Bachelor of .+)$/i,
      );
    const clean = (s: string) =>
      s
        .replace(/\s+(?:po|ako|po ako|graduate)$/i, "")
        .trim()
        .slice(0, 200);
    if (work) {
      d.employment = clean(work[1]);
      continue;
    }
    if (home) {
      d.residence = clean(home[1]);
      continue;
    }
    if (degree) {
      d.degree = clean(degree[1]);
      continue;
    }
    if (/^n\/?a$|^unemployed$/i.test(part) && next === "employment") {
      d.employment = part;
      continue;
    }
    const single = part.match(
      /^(first|last) name[\s:=]+([\p{L}.’' -]{1,100})$/iu,
    );
    if (single) {
      d[single[1].toLowerCase() === "first" ? "firstName" : "lastName"] =
        single[2].trim();
      continue;
    }
    const named = part.match(
      /^(?:full name|name|my name is|ako (?:po )?si|i am|i['’]m)\b[\s:=]+(.+)/i,
    );
    const name = clean(named?.[1] ?? part);
    if (
      (named ||
        (!d.firstName &&
          /^\p{Lu}[\p{L}.’'-]*\s+(?:\p{Lu}|de |del |van )/u.test(name))) &&
      namePattern.test(name) &&
      !/\b(?:available|weekends?|only|question|interested|work|graduate|po|ako|lang|please|thanks|hello|hi|monday|saturday|sunday)\b/i.test(
        name,
      )
    ) {
      const [first, ...rest] = name.split(/\s+/);
      if (first.length <= 100 && rest.join(" ").length <= 100) {
        d.firstName = first;
        d.lastName = rest.join(" ");
        continue;
      }
    }
    if (
      (next === "degree" || next === "residence" || next === "employment") &&
      missing(current).length === 1 &&
      /^[\p{Lu}][\p{L} -]{1,70}$/u.test(part) &&
      !/\b(?:available|weekends?|only|interested|question|lang|po)\b/i.test(
        part,
      )
    ) {
      d[next] = part;
      continue;
    }
    notes.push(part);
  }
  const [age] = ages;
  if (ages.size) {
    if (
      ages.size !== 1 ||
      age < 18 ||
      age > 100 ||
      (current.age && current.age !== age && !corrections)
    )
      clarify = true;
    else d.age = age;
  }
  if (notes.length)
    d.notes = [d.notes, ...notes].filter(Boolean).join("\n").slice(0, 5000);
  return { details: d, clarify };
}
export function respond(
  thread: Thread,
  input: string,
  existing?: Candidate,
): Result {
  const text = input.trim(),
    cmd = text.toLowerCase();
  if (cmd === "menu" || cmd === "restart")
    return { state: { stage: "menu" }, reply: menu };
  if (thread.stage === "paused") return { state: thread };
  if (/^(stop|cancel|no|decline)$/.test(cmd))
    return {
      state: { stage: "paused" },
      reply: { text: "Automation paused. Type Menu to restart." },
    };
  if (
    /^(general inquiry|general question|talk to an advisor|human|advisor|agent)$/.test(
      cmd,
    )
  )
    return {
      state: { stage: "paused" },
      reply: {
        text: "Please leave your question here for the team. Automatic replies are paused. Type Menu to restart.",
      },
    };
  if (/^(become an fa|become a financial advisor|apply|fa)$/.test(cmd)) {
    return {
      state: { stage: "consent" },
      reply: {
        text: "May our recruitment team store your answers, including age, education, contact details and any extra notes, to process your application and follow up? Send only relevant information. Ask the team here to correct or delete it. Type Stop to pause.",
        options: ["I agree", "No"],
      },
    };
  }
  if (thread.stage === "menu") return { state: thread, reply: menu };
  if (thread.stage === "consent") {
    if (!/^(i agree|yes|agree|oo|opo)$/.test(cmd))
      return {
        state: thread,
        reply: {
          text: "Please choose whether to share your details for recruitment first.",
          options: ["I agree", "No"],
        },
      };
    return {
      state: { stage: "intake", consentAt: new Date().toISOString() },
      reply: { text: prompt(existing ?? {}) },
    };
  }
  if (thread.stage === "complete" && !/^(update|correction)\b/i.test(text))
    return {
      state: thread,
      reply: {
        text: "Type Update followed by your correction, or choose an option.",
        options,
      },
    };
  if (/^done$/i.test(text) && existing)
    return {
      state: { ...thread, stage: "complete" },
      reply: { text: "Your details are saved. Type Menu for other questions." },
    };
  const base = existing
    ? { ...existing, age: getAge(existing) }
    : (thread.draft ?? {});
  const { details, clarify } = extract(text, base);
  const state: Thread = { ...thread, draft: details };
  if (!details.firstName || !details.lastName)
    return { state, reply: { text: prompt(details) } };
  const candidate = candidateSchema.parse({
    id: crypto.randomUUID(),
    email: "",
    phone: "",
    birthDate: "",
    age: null,
    degree: "",
    residence: "",
    employment: "",
    exam: "Unknown",
    debriefing: "Unknown",
    status: "In Progress",
    notes: "",
    ...existing,
    ...details,
    updatedAt: new Date().toISOString(),
  });
  if (existing?.birthDate) candidate.age = existing.age;
  delete state.draft;
  const complete = !missing(details).length && !clarify;
  state.stage = complete ? "complete" : "intake";
  return {
    state,
    candidate,
    reply: {
      text: clarify
        ? "Please confirm your age using Correction: Age: 23 with your correct age."
        : complete
          ? "Thank you! Your details are saved. Type Update followed by any correction, or Menu for other questions."
          : prompt(details),
    },
  };
}
