export const periods = {
  all: "All time",
  today: "Today",
  month: "This month",
  year: "This year",
} as const;
export type Period = keyof typeof periods;
export type Destination = "Clients" | "Recruits" | "Website Messages";
export const origins = {
  hire: "Facebook Hire",
  inquire: "Facebook Inquire",
  gmail: "Gmail",
  website: "Website",
  directory: "Manual",
  referral: "Referral",
  walkin: "Walk-in",
  facebook: "Other Facebook",
} as const;
export type Origin = keyof typeof origins;
export type Account = { name?: string; photo?: string };
export type Summary = {
  mail: { total: number; waiting: number; reviewed: number; monthly: number };
  sources: Partial<Record<Origin, number>>;
};
export function startOfPeriod(period: Period, now = Date.now()) {
  if (period === "all") return null;
  const day = new Date(now + 8 * 3600000).toISOString().slice(0, 10);
  const start =
    period === "today"
      ? day
      : period === "month"
        ? day.slice(0, 7) + "-01"
        : day.slice(0, 4) + "-01-01";
  return start + "T00:00:00+08:00";
}
export function updatedSince<T extends { updatedAt: string }>(
  rows: T[],
  period: Period,
) {
  const start = startOfPeriod(period);
  if (!start) return rows;
  const cutoff = Date.parse(start);
  return rows.filter((r) => Date.parse(r.updatedAt) >= cutoff);
}
