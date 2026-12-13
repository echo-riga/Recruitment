import { candidateSchema, type Candidate } from "./model";
export type Details = Partial<
  Pick<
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
  >
>;
export const questions = {
  firstName: "What’s your full name?",
  age: "How old are you?",
  residence: "Which city or town do you live in?",
  employment: "Where do you work? Just the city or area is fine.",
  degree: "What course or degree did you take?",
  phone: "What’s the best mobile number to reach you?",
  email: "What’s your email address?",
};
export type Field = keyof typeof questions;
export const keys = Object.keys(questions) as Field[];
export function missing(d: Details, skipped: Field[] = []) {
  return keys.find(
    (k) =>
      !skipped.includes(k) && (!d[k] || (k === "firstName" && !d.lastName)),
  );
}
function clean(s: string) {
  return s
    .trim()
    .replace(/[.!]+$/, "")
    .replace(/\s+(?:po ako|ako|po)$/i, "")
    .trim();
}
function place(s: string) {
  return clean(s)
    .replace(/^(?:is|sa|in)\s+/i, "")
    .replace(/\b[a-z]/g, (c) => c.toUpperCase())
    .slice(0, 200);
}
function degree(s: string) {
  return clean(s)
    .replace(/\s+(?:degree|graduate|grad)$/i, "")
    .replace(/^(?:bs\w{0,5}|ba|mba)$/i, (v) => v.toUpperCase())
    .slice(0, 200);
}
const namePattern = /^[\p{L}][\p{L}.’'-]*(?:\s+[\p{L}][\p{L}.’'-]*){1,7}$/u;
const conversational =
  /\b(?:available|weekends?|only|question|interested|work|graduate|po|ako|lang|please|thanks|hello|hi|monday|saturday|sunday|would|can|want|is|my|the|yes|no|what|how|pwede|apply|contact|call|free|morning|evening|sorry|schedule|part time|after|before|interview|salamat)\b/i;
const citySuffix = /^([\p{L} .'-]+ (?:city|province))$/iu;
const homeLabel =
  /^(?:(?:my )?(?:city of residence|area of residence|home address|residence|address|city|location|hometown)(?: ko)?(?: is| ay)?[\s:=–-]+|(?:i live in|i['’]m from|from|nakatira (?:ako )?sa|living in)\s+|taga[- ]+)(.+)$/i;
const workLabel =
  /^(?:(?:my )?(?:area of employment|work location|workplace|work area|office location|employment|work)(?: ko)?(?: is| ay| in| at)?[\s:=–-]+|(?:i work in|i work at|working in|working at|nagwowork (?:ako )?sa|nagtatrabaho (?:ako )?sa)\s+)(.+)$/i;
const agePattern =
  /\b(?:(?:my )?age(?: ko)?(?: is| ay)?[\s:=.-]*|i am |i['’]m )(\d{1,3})\b(?!\s*(?:years? of|months?))(?:\s*(?:years? old|yrs? old|y\/o|yo)\b)?|\b(\d{1,3})\s*(?:years? old|yrs? old|y\/o|yo|age|na po ako|na ako|pala ako|anyos|taong gulang)\b/gi;

export function extract(
  text: string,
  current: Details,
  expected = missing(current),
  editing = false,
) {
  const d = { ...current };
  const corrections =
    editing ||
    /\b(?:sorry|correction|actually|pala|update|instead)\b/i.test(text);
  const ages = new Set<number>();
  const notes: string[] = [];
  let clarify = false;
  const parts = text
    .replace(/^(?:correction|update|actually)[: ]+/i, "")
    .split(
      /[\n,;]+|[.!]\s+|(?<!first|last|full|my|of|work)\s+(?=(?:age|(?:first |last |full )?name|email|phone|degree|residence|employment|work location)\s*[:=])|\s+(?:and )?(?=(?:taga[- ]|i live in |i work in |my age is |\d{1,3} years? old\b))/i,
    );
  for (const raw of parts) {
    let part = raw.trim().replace(/[.!]+$/, "");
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
      /(?<!\d)(?:(?:\+?63|0)9(?:[ -]?\d){9}|\+?\d{8,15})(?!\d)/,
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
    part = part
      .replace(agePattern, (_, a, b) => {
        ages.add(Number(a ?? b));
        return "";
      })
      .trim();
    part = clean(part);
    if (
      /^\d{1,3}$/.test(part) &&
      (expected === "age" || corrections || d.firstName)
    ) {
      ages.add(Number(part));
      continue;
    }
    if (
      !part ||
      /^(?:po|ako|sorry|ay sorry|years? old|salamat|thanks|thank you|and|ok|okay|yes|hello|hi)$/i.test(
        part,
      )
    )
      continue;
    const work =
      part.match(workLabel) ??
      part.match(
        /^(.+?)\s+(?:is my )?(?:work location|workplace|work area|area of employment)$/i,
      ) ??
      part.match(/^sa (.+?) ako (?:nagwowork|nagtatrabaho)/i);
    const home =
      part.match(homeLabel) ??
      part.match(
        /^(.+?)\s+(?:is my )?(?:residence|home address|city of residence)$/i,
      );
    const course =
      part.match(
        /^(?:(?:my )?(?:degree|course)(?: ko)?(?: is| ay)?|graduate of)[\s:=–-]+(.+)/i,
      ) ??
      part.match(/^(.+?)\s+(?:is my )?(?:degree|graduate|grad)$/i) ??
      part.match(/^((?:BS[a-z]{0,7}|BA|AB|MBA)(?:\s+.+)?|Bachelor of .+)$/i);
    if (work || home || course) {
      if (work) {
        const value = place(work[1]);
        if (
          corrections ||
          !d.employment?.toLowerCase().endsWith(" " + value.toLowerCase())
        )
          d.employment = value;
      } else if (home) {
        const value = place(home[1]);
        if (
          corrections ||
          d.residence?.toLowerCase() !== value.toLowerCase() + " city"
        )
          d.residence = value;
      } else if (course) d.degree = degree(course[1]);
      continue;
    }
    if (
      /^(?:not working(?: yet)?|unemployed|walang trabaho|no work|student|retired)$/i.test(
        part,
      ) ||
      (/^n\/?a$/i.test(part) && expected === "employment")
    ) {
      d.employment = part;
      continue;
    }
    if (citySuffix.test(part)) {
      if (expected === "employment" && d.residence) d.employment = place(part);
      else d.residence = place(part);
      continue;
    }
    const single = part.match(
      /^(first|last) name(?: is)?[\s:=]+([\p{L}.’' -]{1,100})$/iu,
    );
    if (single) {
      d[single[1].toLowerCase() === "first" ? "firstName" : "lastName"] =
        single[2].trim();
      continue;
    }
    const named =
      part.match(
        /^(?:(?:my )?(?:full )?name(?: is)?|ang pangalan ko (?:po )?ay|ako (?:po )?si|si|i am|i['’]m)\b[\s:=]+(.+)/i,
      ) ??
      part.match(
        /^(.+?)\s+(?:is my (?:full )?name|ang pangalan ko|po ang pangalan ko)$/i,
      );
    const name = clean(named?.[1] ?? part);
    if (
      (named ||
        (expected === "firstName" && !d.firstName) ||
        (editing && expected === "firstName")) &&
      namePattern.test(name) &&
      !conversational.test(name)
    ) {
      const [first, ...rest] = name.split(/\s+/);
      if (first.length <= 100 && rest.join(" ").length <= 100) {
        d.firstName = first;
        d.lastName = rest.join(" ");
        continue;
      }
    }
    if (
      !conversational.test(part) &&
      /^[\p{L}][\p{L} .'-]{1,65}$/u.test(part) &&
      part.split(/\s+/).length <= 6
    ) {
      if (expected === "residence" || expected === "employment") {
        d[expected] = place(part);
        continue;
      }
      if (expected === "degree") {
        d.degree = degree(part);
        continue;
      }
    }
    if (!part.includes("?") && !part.includes("@") && !/^\d+$/.test(part))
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
    d.notes = [...new Set([...(d.notes?.split("\n") ?? []), ...notes])]
      .join("\n")
      .slice(0, 5000);
  return { details: d, clarify };
}
