import { z } from "zod";
export const clientSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1, "Name is required").max(200),
  email: z.union([z.string().trim().email(), z.literal("")]),
  phone: z.string().trim().max(40),
  address: z.string().trim().max(500),
  notes: z.string().max(5000),
  updatedAt: z.string().datetime(),
});
export type Client = z.infer<typeof clientSchema>;
export const automationSchema = z.object({
  enabled: z.boolean(),
  gmail: z.boolean(),
  facebook: z.boolean(),
});
export type AutomationSettings = z.infer<typeof automationSchema>;
export const defaultAutomation: AutomationSettings = {
  enabled: false,
  gmail: false,
  facebook: false,
};
