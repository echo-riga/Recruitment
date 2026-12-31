import { recordSource } from "./record-source";
import { z } from "zod";
export const clientStatuses = [
  "New",
  "For Follow-up",
  "Active",
  "Inactive",
  "Did Not Proceed",
] as const;
export const clientSchema = z.object({
  id: z.string().uuid(),
  source: recordSource.optional(),
  name: z.string().trim().min(1, "Name is required").max(200),
  email: z.union([z.string().trim().email(), z.literal("")]),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(500),
  status: z.enum(clientStatuses).default("New"),
  notes: z.string().max(5000),
  updatedAt: z.string().datetime(),
});
export type Client = z.infer<typeof clientSchema>;
export const clientFields = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  notes: "Notes",
  status: "Status",
} as const;
export const clientFieldKeys = Object.keys(
  clientFields,
) as (keyof typeof clientFields)[];

export function reviewClientImport(
  rows: Record<string, string>[],
  existing: Client[],
) {
  const seen = [...existing];
  return rows.map((row, index) => {
    const parsed = clientSchema.safeParse({
      id: crypto.randomUUID(),
      name: row.name ?? "",
      email: row.email ?? "",
      phone: row.phone ?? "",
      address: row.address ?? "",
      status: row.status?.trim() || undefined,
      notes: row.notes ?? "",
      updatedAt: new Date().toISOString(),
    });
    if (!parsed.success)
      return {
        row: index + 2,
        client: null,
        action: "Invalid" as const,
        details: parsed.error.issues
          .map((issue) => `${String(issue.path[0])}: ${issue.message}`)
          .join("; "),
      };
    const client = parsed.data;
    const phone = client.phone.replace(/\D/g, "");
    const matches = seen.filter(
      (c) =>
        c.name.toLowerCase() === client.name.toLowerCase() ||
        (!!client.email &&
          c.email.toLowerCase() === client.email.toLowerCase()) ||
        (phone.length >= 7 && c.phone.replace(/\D/g, "") === phone),
    );
    if (matches.length > 1)
      return {
        row: index + 2,
        client,
        action: "Review" as const,
        details: "Multiple possible matches; skipped.",
      };
    const match = matches[0];
    if (match) {
      const sameName = match.name.toLowerCase() === client.name.toLowerCase();
      const strong =
        (!!client.email &&
          match.email.toLowerCase() === client.email.toLowerCase()) ||
        (phone.length >= 7 && match.phone.replace(/\D/g, "") === phone);
      if (!sameName || !strong)
        return {
          row: index + 2,
          client,
          action: "Review" as const,
          details: "Possible duplicate or conflicting identity; skipped.",
        };
      const merged = {
        ...match,
        ...Object.fromEntries(
          clientFieldKeys
            .filter(
              (key) =>
                client[key] !== "" && (key !== "status" || row.status?.trim()),
            )
            .map((key) => [key, client[key]]),
        ),
        updatedAt: client.updatedAt,
      };
      const changes = clientFieldKeys
        .filter((key) => merged[key] !== match[key])
        .map(
          (key) =>
            `${clientFields[key]}: ${match[key] || "--"} → ${merged[key] || "--"}`,
        );
      seen[seen.findIndex((c) => c.id === match.id)] = merged;
      return {
        row: index + 2,
        client: merged,
        action: changes.length ? ("Update" as const) : ("Skip" as const),
        details: changes.join("; ") || "No changes",
      };
    }
    seen.push(client);
    return {
      row: index + 2,
      client,
      action: "Add" as const,
      details: "New client",
    };
  });
}
export const automationSchema = z.object({
  enabled: z.boolean(),
  gmail: z.boolean(),
  facebook: z.boolean(),
  inquiry: z.boolean().default(false),
});
export type AutomationSettings = z.infer<typeof automationSchema>;
export const defaultAutomation: AutomationSettings = {
  enabled: false,
  gmail: false,
  facebook: false,
  inquiry: false,
};
