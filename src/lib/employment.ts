export type Experience = {
  months: number;
  evidence: string[];
  estimated: boolean;
};

export function duration(months: number) {
  const years = Math.floor(months / 12),
    remaining = months % 12;
  return (
    [
      years && years + " yr" + (years === 1 ? "" : "s"),
      remaining && remaining + " mo",
    ]
      .filter(Boolean)
      .join(" ") || "0 mo"
  );
}

// Use Manila's calendar and half-open month intervals. A closed end month
// counts as worked. For "present" count only completed calendar months.
const monthNames = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");
const month = String.raw`(?:jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|jun(?:e)?|jul(?:y)?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?|0?[1-9]|1[012])`;
const date = "(?:" + month + "[., /-]+)?(?:19|20)\\d{2}";
const ranges = new RegExp(
  "\\b(" +
    date +
    ")\\s*(?:[-–—]|to|until|through)\\s*(" +
    date +
    "|present|current|now|ongoing|today)\\b",
  "gi",
);
function index(value: string, now: number, end: boolean) {
  const year = value.slice(-4);
  if (!/^\d{4}$/.test(year)) return now;
  const start = Number(year) * 12;
  if (value.length === 4) return start;
  const m =
    parseInt(value, 10) ||
    monthNames.indexOf(value.slice(0, 3).toLowerCase()) + 1;
  return start + m - 1 + Number(end);
}
const work =
  /^(?:(?:professional|relevant|previous|work|career|employment|job|working|industry|corporate)\s+)*(?:experience[s]?|history|employment|work background|work record|career summary)\b/i;
const other =
  /^(?:educat(?:ion|ional background)|academic(?:s| background)?|(?:technical |key )?skills|certifications?|licenses?|references?|projects?|training|seminars?|awards?|volunteer(?:ing)?|organizations?|achievements?|personal (?:details|information)|qualifications?|interests?|languages?|activities|internships?)\b/i;
const role =
  /\b(?:worked|employed|employment|manager|cashier|agent|accountant|assistant|associate|engineer|analyst|developer|specialist|consultant|supervisor|representative|officer|executive|advisor|clerk|teacher|staff|coordinator|designer|technician|nurse|sales|customer service|freelance)\b/i;
export function employment(
  text: string,
  asOf = new Date(),
  relevant?: (line: string) => boolean,
): Experience | undefined {
  const today = new Date(asOf.getTime() + 8 * 3600000);
  const now = today.getUTCFullYear() * 12 + today.getUTCMonth();
  const intervals: { start: number; end: number }[] = [];
  const evidence = new Set<string>();
  let inWork = false,
    priorRole = false,
    estimated = false;
  const lines = text
    .replace(/\u00a0/g, " ")
    .replace(
      /(?<!\d[/-])\b((?:19|20)\d{2})[-/](0[1-9]|1[012])(?:[-/]\d{2})?\b/g,
      "$2/$1",
    )
    .replace(/\b(0?[1-9]|1[012])\/\d{1,2}\/((?:19|20)\d{2})\b/g, "$1/$2")
    .replace(/(\d{4})\s*([-–—]|to)\s*\n/gi, "$1 $2 ")
    .split(/\r?\n/);
  let previous = "";
  for (const raw of lines) {
    const line = raw.trim().replace(/^[•*|\s]+/, "");
    if (!line) continue;
    const title = previous;
    previous = line;
    if (other.test(line)) {
      inWork = false;
      priorRole = false;
      continue;
    }
    if (work.test(line)) inWork = true;
    const job = role.test(line);
    if (
      (inWork || job || priorRole) &&
      !/\b(?:university|college|bachelor|school|graduated|volunteer|internship|degree|diploma)\b/i.test(
        line,
      )
    ) {
      for (const match of line.matchAll(ranges)) {
        if (
          relevant &&
          !relevant(line) &&
          !(
            line.replace(match[0], "").trim().length < 4 &&
            !/\d{4}/.test(title) &&
            relevant(title)
          )
        )
          continue;
        const start = index(match[1], now, false),
          end = index(match[2], now, true);
        if (start >= end || end > now + 1 || end - start > 12 * 80) continue;
        intervals.push({ start, end });
        evidence.add(match[0]);
        if (/^\d{4}$/.test(match[1]) || /^\d{4}$/.test(match[2]))
          estimated = true;
      }
    }
    priorRole = job && !/\d{4}/.test(line);
  }
  if (!intervals.length) {
    if (relevant) return;
    // A standalone total is a fallback, never added to dated jobs.
    const compound = text.match(
      /\b(\d{1,2})\s*(?:years?|yrs?)\s*(?:,|and)?\s*(\d{1,2})\s*(?:months?|mos?)\s+(?:of\s+)?(?:(?:professional|work|employment)\s+)?experience\b/i,
    );
    if (compound) {
      const months = Number(compound[1]) * 12 + Number(compound[2]);
      if (months > 960 || Number(compound[2]) >= 12) return;
      return { months, evidence: [compound[0]], estimated: true };
    }
    const total =
      text.match(
        /\b(\d{1,3}(?:\.\d+)?)\+?\s*(years?|yrs?|months?)\s+(?:of\s+)?(?:(?:total|professional|work|working|employment|industry)\s+)*experience\b/i,
      ) ??
      text.match(
        /\b(?:total (?:experience|employment)|(?:work|professional|employment) experience|employment duration)\s*[:=-]\s*(\d{1,2}(?:\.\d+)?)\+?\s*(years?|yrs?|months?)\b/i,
      );
    if (!total || Number(total[1]) > (/^m/i.test(total[2]) ? 960 : 80)) return;
    return {
      months: Math.floor(Number(total[1]) * (/^m/i.test(total[2]) ? 1 : 12)),
      evidence: [total[0]],
      estimated: true,
    };
  }
  let months = 0,
    through = 0;
  for (const { start, end } of intervals.sort((a, b) => a.start - b.start)) {
    months += Math.max(0, end - Math.max(start, through));
    through = Math.max(end, through);
  }
  return { months, evidence: [...evidence], estimated };
}
