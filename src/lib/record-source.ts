import { z } from "zod";
export const manualSources = [
  "directory",
  "gmail",
  "hire",
  "inquire",
  "website",
  "referral",
  "walkin",
] as const;
export const recordSource = z.enum([...manualSources, "facebook"]);
