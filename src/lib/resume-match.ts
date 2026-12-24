import type { Criteria } from "./rank-prompt";
import { employment, type Experience } from "./employment";

export type Reading = {
  semantic?: boolean;
  experience?: Experience;
  score: number;
  evidence: string[];
  missing: string[];
};
export type Assessment = { id: string } & (
  { reading: Reading } | { problem: string }
);

const applied =
  /\b(?:built|implemented|created|programmed|designed|wrote|automated|maintained|developed|deployed|used|managed|led|delivered|analyzed|sold|handled|resolved|supervised|trained|supported|administered|configured|optimized|integrated|produced)\b/i;
function pattern(value: string) {
  // Literal matching only. Java isn't JavaScript, C isn't C++ or C#.
  const escaped = value
    .replace(/[.*+?^$}{()|[\]\\]/g, "\\$&")
    .replace(/\s+/g, "\\s+");
  return new RegExp("(?<![\\p{L}\\d_])" + escaped + "(?![\\p{L}\\d_+#])", "iu");
}
function usable(line: string) {
  return !/\b(?:no experience|no knowledge|not familiar|no skills|never used|without experience|ignore (?:all|previous)|rank me|system prompt)\b/i.test(
    line,
  );
}
export function assessText(
  id: string,
  text: string,
  criteria: Criteria,
): Assessment {
  if (!text.trim()) return { id, problem: "No readable text" };
  if (text.length > 120000) return { id, problem: "Document too long" };
  const groups = criteria.groups.map((g) => ({
    label: g.label,
    patterns: [
      ...new Set([g.label, ...g.terms].map((v) => v.toLowerCase())),
    ].map(pattern),
  }));
  const experience = employment(
    text,
    new Date(),
    criteria.scoped
      ? (line) => usable(line) && groups[0].patterns.some((re) => re.test(line))
      : undefined,
  );
  if (!groups.length) {
    return experience
      ? {
          id,
          reading: {
            experience,
            score: experience.months,
            evidence: [],
            missing: [],
          },
        }
      : { id, problem: "No clear employment dates or experience total" };
  }
  const lines = text
    .split(/\r?\n|[•●]/)
    .map((v) => v.trim())
    .filter(
      (v) =>
        v &&
        usable(v) &&
        !/@|https?:\/\/|^\s*(?:phone|name|address|mobile|email)\s*:/i.test(v),
    );
  const evidence: string[] = [],
    missing: string[] = [];
  let score = 0;
  for (const { label, patterns } of groups) {
    const hits = new Set<number>();
    let best = "",
      demonstrated = false;
    for (const line of lines) {
      let first = -1;
      for (const [i, re] of patterns.entries()) {
        const pos = line.search(re);
        if (pos < 0) continue;
        hits.add(i);
        if (first < 0) first = pos;
      }
      if (first < 0) continue;
      const start = Math.max(0, first - 65),
        end = first + 115;
      const excerpt =
        (start ? "…" : "") +
        line.slice(start, end) +
        (line.length > end ? "…" : "");
      if (!best || (!demonstrated && applied.test(excerpt))) {
        best = excerpt;
        demonstrated = applied.test(excerpt);
      }
    }
    if (!hits.size) {
      missing.push(label);
      continue;
    }

    // Distinct terms and demonstrated use matter, repeated keywords don't.
    score += Math.min(3, hits.size) + (demonstrated ? 2 : 0);
    evidence.push(label + " · " + best);
  }
  if (criteria.minimum > 0 && !experience)
    return {
      id,
      problem: criteria.scoped
        ? "Could not verify dates for " + groups[0].label
        : "No clear employment dates or experience total",
    };
  return { id, reading: { experience, score, evidence, missing } };
}
export function qualifies(reading: Reading, c: Criteria) {
  return (
    (reading.experience?.months ?? 0) >= c.minimum &&
    (!c.groups.length ||
      (c.mode === "all"
        ? reading.missing.length === 0
        : reading.missing.length < c.groups.length))
  );
}
