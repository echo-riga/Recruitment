import type { Details } from "./messenger-extract";
import { getAge } from "./model";
import type { Contact } from "./quote-contact";

export function hireFields(d: Details) {
  return {
    "Full name":
      d.firstName && d.lastName ? d.firstName + " " + d.lastName : "",
    "Birth date": d.birthDate,
    Age: getAge({
      birthDate: d.birthDate || "",
      age: d.age ?? null,
    })?.toString(),
    "Name of University/College": d.university,
    "Degree / Course Completed": d.degree,
    "City of residence": d.residence,
    "Work or business location": d.employment,
    "Mobile number": d.phone,
    "Email address": d.email,
  };
}

export function inquiryFields(d: Contact) {
  return {
    "Preferred insurance plan": d.plan,
    "Full name": d.name,
    "Birthdate (MMDDYY)": d.birthDate?.replace(
      /^\d{2}(\d\d)-(\d\d)-(\d\d)$/,
      "$2$3$1",
    ),
    Occupation: d.occupation,
    "Location/Residence": d.address,
    "Mobile number": d.phone,
    "Email address": d.email,
  };
}

type Fields = Record<string, string | undefined>;
export function missingLabels(fields: Fields) {
  return Object.keys(fields).filter((label) => !fields[label]);
}

export function requestFields(
  fields: Fields,
  opening = "Thank you for sending your details! Could you also provide the following missing information?",
) {
  return (
    opening +
    "\n\n" +
    missingLabels(fields)
      .map((label) => "• " + label)
      .join("\n")
  );
}

export function receipt(
  name: string,
  fields: Fields,
  subject: "application" | "insurance inquiry",
  cv = false,
) {
  return (
    "Thank you, " +
    name +
    "! Here’s a summary of the information we received:\n\n" +
    Object.entries(fields)
      .map(([key, value]) => key + ": " + value)
      .join("\n") +
    (cv ? "\nCV attached" : "") +
    "\n\nYour " +
    subject +
    " has been successfully submitted. An advisor will review your information and get in touch with you regarding the next steps."
  );
}

export function hirePrompt(
  d: Details,
  first: boolean,
  limit?: number,
  clarification?: string,
) {
  const fields = hireFields(d);
  if (!first)
    return requestFields(fields).replace(
      "• Birth date",
      "• " + (clarification || "Birth date"),
    );
  return (
    requestFields(
      fields,
      "Thank you for your interest in joining our team! If you are a graduate of any 4-year course, kindly provide the following details:",
    ) +
    "\n\nAn advisor will review your application and guide you through the next steps." +
    (limit
      ? "\n\nOptional CV: Attach one PDF or DOCX up to " + limit + " MB."
      : "") +
    "\n\nBy sending your details, you agree that we can use them and any CV you share to review your application and follow up with you."
  );
}

// Translate the Messenger field order into labels understood by the shared extractor.
export function hireAnswer(text: string, base: Details) {
  const lines = text
    .split(/\r?\n/)
    .map((line) => line.trim().replace(/^[•*-]\s*/, ""))
    .filter(Boolean);
  const missing = missingLabels(hireFields(base));
  const ageIndex = missing.indexOf("Age");
  const withAge = ageIndex >= 0 && /^\d{1,3}\b/.test(lines[ageIndex] ?? "");
  // A birth date supplies the age even when it is omitted from the response.
  const order = withAge ? missing : missing.filter((label) => label !== "Age");
  const ordered =
    lines.length <= order.length &&
    (lines.length === order.length ||
      withAge ||
      /\b(?:university|college)\b/i.test(
        lines[order.indexOf("Name of University/College")] ?? "",
      )) &&
    lines.every((line, i) => {
      if (line.includes("@")) return order[i] === "Email address";
      if (/^\+?\d[\d -]{8,}$/.test(line) && !line.includes("-"))
        return order[i] === "Mobile number";
      return true;
    }) &&
    lines.length > 1 &&
    !lines.some((line) => /[:=]/.test(line));
  let university = base.university;
  const answers = lines.map((line, i) => {
    if (ordered) line = order[i] + ": " + line;
    const school = line.match(
      /^(?:name of )?(?:university\s*\/\s*college|university|college|school)\s*[:=-]\s*(.*)/i,
    );
    if (
      school ||
      (!/[:=@?]/.test(line) &&
        !university &&
        (/\b(?:university|college|institute of technology)\b/i.test(line) ||
          (missing[0] === "Name of University/College" &&
            lines.length === 1 &&
            !/^\d|^(?:BS|BA|Bachelor|Master)\b/i.test(line))))
    ) {
      const value = (school?.[1] ?? line).trim();
      if (value && value.length <= 200) university = value;
      return "";
    }
    return line
      .replace(/^degree\s*\/\s*course completed/i, "Course")
      .replace(/^work or business location/i, "Work location");
  });
  return {
    text: answers.join("\n"),
    details: { ...base, university },
    ordered,
  };
}
