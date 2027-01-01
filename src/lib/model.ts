import { recordSource } from "./record-source";
import { z } from "zod";
// Use the agency's calendar day on both Vercel and the applicant's device.
const manilaDate = new Intl.DateTimeFormat("sv-SE", {
  timeZone: "Asia/Manila",
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
});
export const candidateSchema = z.object({
  id: z.string().uuid(),
  source: recordSource.optional(),
  firstName: z.string().trim().min(1).max(100),
  lastName: z.string().trim().min(1).max(100),
  email: z.union([z.string().email(), z.literal("")]),
  phone: z.string().max(40),
  birthDate: z
    .string()
    .refine(
      (v) =>
        !v ||
        (/^\d{4}-\d{2}-\d{2}$/.test(v) &&
          !isNaN(Date.parse(v)) &&
          new Date(v).toISOString().slice(0, 10) === v &&
          v <= manilaDate.format(new Date())),
      "Invalid birth date",
    ),
  age: z.number().int().min(18).max(100).nullable(),
  university: z.string().max(200).optional(),
  degree: z.string().max(200),
  residence: z.string().max(200),
  employment: z.string().max(200),
  exam: z.enum(["Passed", "Failed", "Unknown"]),
  debriefing: z.enum(["Yes", "No", "Unknown"]),
  status: z.enum([
    "In Progress",
    "Licensed",
    "Did Not Push Through",
    "Unknown",
  ]),
  notes: z.string().max(5000),
  updatedAt: z.string(),
});
export type Candidate = z.infer<typeof candidateSchema>;
export type Activity = {
  id: string;
  kind: "Import" | "Filter" | "Update" | "Delete";
  title: string;
  date: string;
  added: number;
  updated: number;
  skipped: number;
  errors: string[];
  criteria?: string;
  count?: number;
};
export type Filters = {
  name: string;
  minAge: string;
  maxAge: string;
  degree: string;
  residence: string;
  employment: string;
  exam: string;
  debriefing: string;
  status: string;
  mode: "AND" | "OR";
};
export const emptyFilters: Filters = {
  name: "",
  minAge: "",
  maxAge: "",
  degree: "",
  residence: "",
  employment: "",
  exam: "",
  debriefing: "",
  status: "",
  mode: "AND",
};
export const fields = [
  "firstName",
  "lastName",
  "email",
  "phone",
  "birthDate",
  "age",
  "degree",
  "residence",
  "employment",
  "exam",
  "debriefing",
  "status",
  "notes",
] as const;
export const labels: Record<string, string> = {
  firstName: "First name",
  lastName: "Last name",
  email: "Email",
  phone: "Phone",
  birthDate: "Birth date",
  age: "Age",
  degree: "Degree",
  residence: "Area of residence",
  employment: "Area of employment",
  exam: "Exam result",
  debriefing: "Debriefing",
  status: "Status",
  notes: "Notes",
  name: "Name",
  minAge: "Minimum age",
  maxAge: "Maximum age",
};
export function getAge(
  c: Pick<Candidate, "age" | "birthDate">,
  now = new Date(),
) {
  if (!c.birthDate) return c.age;
  const today = manilaDate.format(now);
  const years = Number(today.slice(0, 4)) - Number(c.birthDate.slice(0, 4));
  return years - Number(today.slice(5) < c.birthDate.slice(5));
}
export function filterCandidates(rows: Candidate[], f: Filters) {
  return rows.filter((c) => {
    const tests: boolean[] = [];
    if (f.name)
      tests.push(
        `${c.firstName} ${c.lastName}`
          .toLowerCase()
          .includes(f.name.toLowerCase()),
      );
    if (f.minAge || f.maxAge) {
      const age = getAge(c);
      tests.push(
        age !== null &&
          (!f.minAge || age >= Number(f.minAge)) &&
          (!f.maxAge || age <= Number(f.maxAge)),
      );
    }
    for (const key of ["degree", "residence", "employment"] as const)
      if (f[key])
        tests.push(c[key].toLowerCase().includes(f[key].toLowerCase()));
    for (const key of ["exam", "debriefing", "status"] as const)
      if (f[key]) tests.push(c[key] === f[key]);
    return (
      !tests.length ||
      (f.mode === "AND" ? tests.every(Boolean) : tests.some(Boolean))
    );
  });
}
export function summarize(f: Filters) {
  return (
    Object.entries(f)
      .filter(([k, v]) => k !== "mode" && v)
      .map(([k, v]) => `${labels[k] || k}: ${v}`)
      .join(` ${f.mode} `) || "All candidates"
  );
}
export type Proposal = {
  row: number;
  candidate: Candidate | null;
  action: "Add" | "Update" | "Review" | "Invalid" | "Skip";
  errors: string[];
  changes: string[];
};
export function reviewImport(
  data: Record<string, string>[],
  existing: Candidate[],
): Proposal[] {
  const seen = [...existing];
  return data.map((r, i) => {
    const normalized = { ...r };
    for (const key of ["exam", "debriefing", "status"]) {
      const options =
        key === "exam"
          ? ["Passed", "Failed"]
          : key === "debriefing"
            ? ["Yes", "No"]
            : ["In Progress", "Licensed", "Did Not Push Through"];
      normalized[key] =
        options.find(
          (v) => v.toLowerCase() === (r[key] || "").trim().toLowerCase(),
        ) ||
        (!(r[key] || "").trim() || r[key].toLowerCase() === "unknown"
          ? "Unknown"
          : r[key]);
    }
    const parsed = candidateSchema.safeParse({
      id: crypto.randomUUID(),
      firstName: r.firstName || "",
      lastName: r.lastName || "",
      email: (r.email || "").trim().toLowerCase(),
      phone: r.phone || "",
      birthDate: r.birthDate || "",
      age: r.age ? Number(r.age) : null,
      degree: r.degree || "",
      residence: r.residence || "",
      employment: r.employment || "",
      exam: normalized.exam,
      debriefing: normalized.debriefing,
      status: normalized.status,
      notes: r.notes || "",
      updatedAt: new Date().toISOString(),
    });
    if (!parsed.success)
      return {
        row: i + 2,
        candidate: null,
        action: "Invalid",
        errors: parsed.error.issues.map(
          (e) => `${e.path.join(".")}: ${e.message}`,
        ),
        changes: [],
      };
    let c = parsed.data;
    const phoneKey = c.phone.replace(/\D/g, "");
    const matches = seen.filter(
      (x) =>
        (c.email && x.email.toLowerCase() === c.email) ||
        (phoneKey.length >= 7 && x.phone.replace(/\D/g, "") === phoneKey) ||
        (x.firstName.toLowerCase() === c.firstName.toLowerCase() &&
          x.lastName.toLowerCase() === c.lastName.toLowerCase()),
    );
    if (matches.length > 1)
      return {
        row: i + 2,
        candidate: c,
        action: "Review",
        errors: [
          "Multiple possible matches. Resolve these records before importing.",
        ],
        changes: [],
      };
    const match = matches[0];
    if (match) {
      const sameName =
        match.firstName.toLowerCase() === c.firstName.toLowerCase() &&
        match.lastName.toLowerCase() === c.lastName.toLowerCase();
      const strong =
        (c.email && match.email.toLowerCase() === c.email) ||
        (phoneKey.length >= 7 && match.phone.replace(/\D/g, "") === phoneKey) ||
        (c.birthDate && c.birthDate === match.birthDate);
      if (!sameName || !strong)
        return {
          row: i + 2,
          candidate: c,
          action: "Review",
          errors: [
            "Possible duplicate. Name-only or conflicting identity match; skipped for manual review.",
          ],
          changes: [],
        };
      c = {
        ...match,
        ...Object.fromEntries(
          Object.entries(c).filter(
            ([k, v]) => k !== "id" && v !== "" && v !== null && v !== "Unknown",
          ),
        ),
        id: match.id,
      } as Candidate;
      const changes = fields
        .filter((k) => c[k] !== match[k])
        .map(
          (k) =>
            `${labels[k]}: ${match[k] ?? "Unknown"} → ${c[k] ?? "Unknown"}`,
        );
      seen[seen.findIndex((x) => x.id === match.id)] = c;
      return {
        row: i + 2,
        candidate: c,
        action: changes.length ? "Update" : "Skip",
        errors: [],
        changes,
      };
    }
    seen.push(c);
    return { row: i + 2, candidate: c, action: "Add", errors: [], changes: [] };
  });
}
