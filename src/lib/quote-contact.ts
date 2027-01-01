import { z } from "zod";
import type { Client } from "./agency";

export type Contact = Partial<
  Pick<Client, "name" | "phone" | "email" | "address">
> & { plan?: string; birthDate?: string; occupation?: string };
export type QuoteContact = { id: string; question: string; details: Contact };
export const contactFields = {
  name: "Full name",
  phone: "Phone number",
  email: "Email",
  address: "Address",
} as const;
export function missingContact(details: Contact) {
  return (Object.keys(contactFields) as (keyof typeof contactFields)[]).filter(
    (key) => !details[key],
  );
}

export function contactPrompt(details: Contact, first = false) {
  const missing = missingContact(details);
  if (!missing.length)
    return "Thank you! We have your contact details. An advisor will follow up about your quote.";
  return (
    (first
      ? "I've sent your quote request to an advisor. Could you share these details so they can follow up?"
      : "Could you also share the following for your quote?") +
    "\n\n" +
    missing.map((key) => "• " + contactFields[key]).join("\n") +
    (first
      ? (details.email
          ? "\n\nWe'll use your sender email unless you provide a different one."
          : "") +
        "\n\nBy sharing these details, you agree that we can use them to respond to your insurance inquiry."
      : "")
  );
}

const phonePattern = /(?:\+?\d[\d ().-]{5,}\d)/;
const emailPattern = /[^\s,;<>]+@[^\s,;<>]+\.[a-z]{2,}/i;
const label =
  /^(?:(?:my )?(full name|name|phone(?: number)?|mobile(?: number)?|contact number|e-?mail(?: address)?|(?:home )?address)(?: is)?(?:\s*[:=-]\s*|\s+)|(?:i am|i'm|ako si|i live in|nakatira ako sa)\s+)(.+)$/i;
const namePattern = /^[\p{L}][\p{L}.'’\-]*(?:\s+[\p{L}][\p{L}.'’\-]*){1,8}$/u;
const conversation =
  /\b(?:yes|no|thanks?|thank|salamat|hello|hi|po|magkano|how|what|when|where|why|can|could|would|please|call|available|tomorrow|plans?|health|life|accident|coverage|quotes?|insurance|advisor|apply|application|change|menu|interested|stop|cancel|decline|general|inquir(?:y|ies)|want|need|review|send|price|cost|opo|paano|ano|pwede|pru\w*)\b/i;

// Contact answers stay separate from recruitment fields and from AI routing.
export function readContact(
  text: string,
  previous: Contact,
): Contact | undefined {
  const details = { ...previous };
  let recognized = false;
  const lines = text
    .replace(
      /[,;]\s*(?=(?:full name|name|phone(?: number)?|mobile|email|address)\s*[:=])/gi,
      "\n",
    )
    .replace(/[,;]\s*(?=\+?\d[\d ()-]{6,}\d|[^\s,;]+@)/g, "\n")
    .replace(/(@[^\s,;]+|\d{7,})[,;]\s*/g, "$1\n")
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  for (const line of lines) {
    const match = line.match(label);
    const field = match?.[1]?.toLowerCase() ?? "";
    let value = (match?.[2] ?? line).trim();
    if (match) recognized = true;
    if (
      (field.endsWith("address") && !field.startsWith("e")) ||
      /^(?:i live in|nakatira ako sa)\s/i.test(line)
    ) {
      if (value.length >= 2 && value.length <= 500) details.address = value;
      continue;
    }
    if (!match && /[?？]/.test(line)) continue;
    const email = value.match(emailPattern)?.[0];
    if (email || value.includes("@") || field.startsWith("e")) {
      recognized = true;
      if (email && z.email().safeParse(email).success)
        details.email = email.toLowerCase();
      if (field.startsWith("e") || !email) continue;
      value = value.replace(email, "").trim();
    }
    const phone = value.match(phonePattern)?.[0];
    if (phone || /phone|mobile|contact/.test(field)) {
      recognized = true;
      const digits = phone?.replace(/\D/g, "") ?? "";
      if (
        phone &&
        digits.length >= 7 &&
        digits.length <= 15 &&
        (!digits.startsWith("09") || digits.length === 11)
      )
        details.phone = phone.trim();
      if (/phone|mobile|contact/.test(field) || !phone) continue;
      value = value.replace(phone, "").trim();
    }
    value = value.replace(/^[,\s;]+|[,\s;]+$/g, "");
    if (!value || conversation.test(value)) continue;
    if (
      (field.includes("name") || !details.name) &&
      namePattern.test(value) &&
      value.length <= 200 &&
      !/\b(?:city|street|road|barangay|brgy)\b/i.test(value)
    ) {
      details.name = value;
      recognized = true;
    } else if (
      !match &&
      !details.address &&
      value.length <= 500 &&
      (/\b(?:city|street|st|road|avenue|barangay|brgy|village|district)\b/i.test(
        value,
      ) ||
        (details.name &&
          missingContact(details).length === 1 &&
          /\p{L}/u.test(value)))
    ) {
      details.address = value;
      recognized = true;
    }
  }
  return recognized ? details : undefined;
}
