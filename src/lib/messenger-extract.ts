import { candidateSchema, getAge, type Candidate } from "./model";
export type Details = Partial<
  Pick<
    Candidate,
    | "firstName"
    | "lastName"
    | "birthDate"
    | "age"
    | "university"
    | "degree"
    | "email"
    | "phone"
    | "residence"
    | "employment"
    | "notes"
  >
>;
export const questions = {
  firstName: "Please send your first and last name together, like Ana Cruz.",
  birthDate:
    "When were you born? For example, February 1, 2005 or 02/01/2005 (month/day/year).",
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
      !skipped.includes(k) &&
      !(k === "age" && d.birthDate) &&
      (!d[k] || (k === "firstName" && !d.lastName)),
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
function employmentStatus(text: string) {
  const answer = clean(text).replace(/[’‘]/g, "'");
  if (/^(?:(?:i am|i'm|currently)\s+)*(?:(?:an?|still|just)\s+)*(?:student|studying)(?:\s+(?:lang|pa|currently|right now|at the moment))*$/i.test(answer))
    return "Student";
  if (/^(?:(?:i am|i'm|currently)\s+)*(?:retired)$/i.test(answer))
    return "Retired";
  if (/^(?:(?:i am|i'm|currently)\s+)*(?:not (?:currently )?(?:working|employed)|unemployed|wala(?:ng)? (?:pa(?:ng)? )?(?:akong? )?trabaho|no (?:job|work)|(?:i )?(?:do not|don't) (?:work|have a job))(?:\s+(?:pa|yet|ngayon|right now|currently|at the moment))*$/i.test(answer))
    return "Not working";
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

const months =
  "january february march april may june july august september october november december".split(
    " ",
  );
// Read full dates before splitting on commas or looking for phone numbers.
const datePattern =
  /\b(?:(?:my )?(?:date of birth|birth\s*date|birthday|bday|dob|i was born|born)(?: ko)?(?: is| on| ay)?[\s:=-]+)?(\d{4}[-/.]\d{1,2}[-/.]\d{1,2}|\d{1,2}[-/.]\d{1,2}[-/.]\d{4}|[a-z]{3,9}\.?\s+\d{1,2}(?:st|nd|rd|th)?,?\s+\d{4}|\d{1,2}(?:st|nd|rd|th)?\s+(?:of\s+)?[a-z]{3,9}\.?,?\s+\d{4})\b/gi;
export function birthDate(value: string) {
  const parts = value
    .toLowerCase()
    .replace(/\./g, " ")
    .replace(/,|\bof\s+/g, "")
    .trim()
    .replace(/(\d)(st|nd|rd|th)\b/, "$1")
    .split(/[\s/-]+/);
  const named = parts.findIndex((p) => /^[a-z]/.test(p));
  let [month, day, year] = parts.map(Number);
  if (named >= 0) {
    month =
      months.findIndex(
        (m) =>
          m === parts[named] ||
          m.slice(0, 3) === parts[named] ||
          (m === "september" && parts[named] === "sept"),
      ) + 1;
    if (!month) return;
    day = Number(parts[1 - named]);
  } else if (parts[0].length === 4) {
    [year, month, day] = parts.map(Number);
  } else if (month > 12 && day <= 12) {
    [month, day] = [day, month];
  }
  const iso = [
    year,
    String(month).padStart(2, "0"),
    String(day).padStart(2, "0"),
  ].join("-");
  return candidateSchema.shape.birthDate.safeParse(iso).success ? iso : "";
}
// Use the name and date slots to recognize the form. Keep blank
// lines so a skipped city doesn't move the work location into its slot.
function orderedForm(text: string) {
  const lines = text
    .trim()
    .split(/\r?\n/)
    .map((line) => line.trim());
  if (lines[0].match(datePattern)?.[0] === lines[0]) lines.unshift("");
  if (lines.length < 4 || lines.length > 7 || lines.some((s) => s.includes(":")))
    return;
  const [name, date, home, work, course = "", phone = "", email = ""] = lines;
  const partialName = /^[\p{L}][\p{L}.’'-]{0,99}$/u.test(name);
  if (name && ((!partialName && !namePattern.test(name)) || conversational.test(name))) return;
  if (date ? date.match(datePattern)?.[0] !== date : !phone && !email) return;
  if (
    lines.slice(2, 5).some(
      (s) => /[@?]|\d{7}/.test(s) || homeLabel.test(s) || workLabel.test(s),
    )
  )
    return;
  if (phone && !/^[+\d ()-]+$/.test(phone) && !phone.includes("@")) return;
  return [
    name && (partialName ? "First name: " : "Full name: ") + name,
    date,
    home && "City of residence: " + home,
    work && "Work location: " + work,
    course && "Course: " + course,
    phone.replace(/[()]/g, ""),
    email && "Email: " + email,
  ].join("\n");
}

export function extract(
  text: string,
  current: Details,
  expected = missing(current),
  editing = false,
  options: { clarifyNumericDate?: boolean } = {},
) {
  const d = { ...current };
  // Normalize spaced date separators without joining separate form lines.
  text = text.replace(/(?<=\d)[ \t]*\/[ \t]*(?=\d)/g, "/");
  const issues: Partial<Record<"phone" | "email", string>> = {};
  const form = orderedForm(text);
  if (form) text = form;
  const corrections =
    editing ||
    /\b(?:sorry|correction|actually|pala|update|instead)\b/i.test(text);
  const ages = new Set<number>();
  const notes: string[] = [];
  let clarify = false;
  let invalidDate = false;
  let ambiguousDate = false;
  const dates = new Set<string>();
  text = text.replace(datePattern, (match, value: string) => {
    const iso = birthDate(value);
    if (iso === undefined) return match;
    const numeric = /^(\d{1,2})[-/.](\d{1,2})[-/.]\d{4}$/.exec(value);
    if (iso && options.clarifyNumericDate && numeric &&
        Number(numeric[1]) <= 12 && Number(numeric[2]) <= 12 &&
        Number(numeric[1]) !== Number(numeric[2])) {
      ambiguousDate = true;
      return "\n";
    }
    if (!iso) invalidDate = true;
    else dates.add(iso);
    return "\n";
  });
  if (dates.size > 1) invalidDate = true;
  if (!invalidDate && dates.size === 1) d.birthDate = [...dates][0];
  if (
    expected === "birthDate" &&
    /^\s*(?:\d{1,4}[-/]){1,2}\d{1,4}\s*$/.test(text)
  ) {
    invalidDate = true;
    text = "";
  }
  const parts = text
    .replace(/^(?:correction|update|actually)[: ]+/i, "")
    .split(
      /[\n,;]+|[.!]\s+|(?<!first|last|full|my|of|work)\s+(?=(?:age|(?:first |last |full )?name|email|phone|degree|residence|employment|work location)\s*[:=])|\s+(?:and )?(?=(?:taga[- ]|i live in |i work in |my age is |\d{1,3} years? old\b))/i,
    );
  for (const raw of parts) {
    let part = raw.trim().replace(/[.!]+$/, "");
    // Ignore labels left blank in the copied application form.
    if (
      !part ||
      /^(full name|birth date|city of residence|work location|course|mobile number|email):$/i.test(part)
    )
      continue;
    const address = part.replace(
      /^(?:my )?e-?mail(?: address)?(?: is)?[\s:=]+/i,
      "",
    );
    if (/^[^\s@]+@(?:gmial\.com|gmai\.com|gmail\.(?:con|cm|coom|cmo))$/i.test(address)) {
      issues.email =
        "Did you mean @gmail.com? Please resend your full email address so I can get it right.";
      continue;
    }
    if (
      (address !== part || /[@“”"]|gmail\.com$/i.test(address)) &&
      (!/\s/.test(address) || /^[^\s@]+\s*[@“”"]\s*\S+$/.test(address)) &&
      !candidateSchema.shape.email.safeParse(address).success
    ) {
      issues.email = !address.includes("@")
        ? "Your email looks like it’s missing the @ symbol. Could you resend it in the format name@gmail.com?"
        : "Could you check your email address and resend it without spaces, like name@gmail.com?";
      continue;
    }
    const email = part.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    if (email && candidateSchema.shape.email.safeParse(email).success) {
      d.email = email;
      part = part
        .replace(email, "")
        .replace(/^(?:my )?e-?mail(?: address)?(?: is)?[\s:=]*/i, "")
        .trim();
    }
    const mobile = part
      .replace(/^(?:my )?(?:mobile|phone|contact|cell)(?: number| no)?(?: is)?[\s:=]+/i, "")
      .replace(/[ ()-]/g, "");
    if (/^09\d+$/.test(mobile) && mobile.length !== 11) {
      issues.phone =
        "I counted " + mobile.length +
        " digits. Mobile numbers starting with 09 need 11 digits. Could you check and resend your number?";
      continue;
    }
    const phone = part.match(
      /(?<!\d)(?:(?:\+?63|0)9(?:[ -]?\d){9}|\+?\d{8,15})(?!\d)/,
    )?.[0];
    if (phone) {
      const number = phone.replace(/[ -]/g, "");
      if (!number.startsWith("09") || number.length === 11) d.phone = number;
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
        const value = employmentStatus(work[1]) ?? place(work[1]);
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
    const status = employmentStatus(part);
    if (status || (/^n\/?a$/i.test(part) && expected === "employment")) {
      d.employment = status ?? part;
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
        (expected === "firstName" && (!d.firstName || !d.lastName)) ||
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
  if (d.birthDate) {
    d.age = getAge({ birthDate: d.birthDate, age: null });
  } else if (ages.size) {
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
  return { details: d, clarify, invalidDate, ambiguousDate, ordered: !!form, issues };
}
