import { put } from "@vercel/blob";
import { unzipSync } from "fflate";
import { extract, type Details } from "./messenger-extract";
import { maxResumeBytes, resumeTypes, type ResumeType } from "./resume";
import { validResume } from "./validate-resume";

async function download(url: string) {
  const target = new URL(url);
  if (
    target.protocol !== "https:" ||
    target.port ||
    !/\.(fbcdn\.net|fbsbx\.com|facebook\.com)$/.test(target.hostname)
  )
    throw new Error("Unexpected file source");
  const response = await fetch(target, {
    redirect: "error",
    signal: AbortSignal.timeout(6000),
    cache: "no-store",
  });
  if (!response.ok || !response.body) throw new Error("File unavailable");
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let size = 0;
  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > maxResumeBytes) {
      await reader.cancel();
      throw new Error("File too large");
    }
    chunks.push(value);
  }
  return Buffer.concat(chunks);
}

export async function readText(bytes: Buffer, ext: ResumeType, fullDocument = false) {
  if (ext === "pdf") {
    const { getDocumentProxy, extractText } = await import("unpdf");
    const pdf = await getDocumentProxy(new Uint8Array(bytes));
    try {
      if (fullDocument && pdf.numPages > 20) throw new Error("Too many pages");
      const pages = Array.from(
        { length: fullDocument ? pdf.numPages : Math.min(pdf.numPages, 5) },
        (_, i) => i + 1,
      );
      return (await extractText(pdf, { pages })).text.join("\n");
    } finally {
      await pdf.loadingTask.destroy();
    }
  }
  const name = "word/document.xml";
  const xml = unzipSync(bytes, {
    filter: (entry) =>
      entry.name === name && entry.originalSize <= maxResumeBytes,
  })[name];
  return xml
    ? Buffer.from(xml)
        .toString("utf8")
        .replace(/<\/w:p>|<w:(?:br|tab)\b[^>]*>/g, "\n")
        .replace(/<[^>]*>/g, "")
        .replace(/&amp;/g, "&")
    : "";
}

// Read only applicant fields. Employment dates, references and free text
// from a CV must not become birth dates, contact details or staff notes.
function cvDetails(text: string): Details {
  const lines = text
    .slice(0, 30000)
    .split(/\r?\n/)
    .map((s) => s.trim())
    .filter(Boolean);
  const details: Details = {};
  for (const [index, line] of lines.entries()) {
    if (/^(?:character |professional )?references\b/i.test(line)) break;
    const labelled =
      /^(?:(?:full )?name|birth ?date|date of birth|dob|city of residence|residence|work location|course|degree|age)\s*[:=-]/i.test(
        line,
      );
    const heading =
      index === 0 &&
      !/^(résumé|resume|curriculum vitae|personal details|contact information)$/i.test(
        line,
      );
    const degree = /^(?:Bachelor of |BS[A-Z]{1,7}$|MBA$)/.test(line);
    const email = line.match(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/i)?.[0];
    const phone = line.match(/(?<!\d)(?:\+?63|0)9(?:[ -]?\d){9}(?!\d)/)?.[0];
    if (!labelled && !heading && !degree && !email && !phone) continue;
    const fields = extract(
      labelled || degree || heading ? line : [email, phone].join("\n"),
      {},
    ).details;
    if ((heading && fields.lastName) || /^(?:full )?name\s*[:=-]/i.test(line)) {
      details.firstName ??= fields.firstName;
      details.lastName ??= fields.lastName;
    }
    if (labelled && /^(birth ?date|date of birth|dob)/i.test(line))
      details.birthDate ??= fields.birthDate;
    if (labelled && /^age/i.test(line)) details.age ??= fields.age;
    if (labelled || degree) {
      details.degree ??= fields.degree;
      details.residence ??= fields.residence;
      details.employment ??= fields.employment;
    }
    if (email) details.email ??= fields.email;
    if (phone) details.phone ??= fields.phone;
  }
  return Object.fromEntries(
    Object.entries(details).filter(([, value]) => value != null),
  );
}

export async function parseCv(bytes: Buffer) {
  const ext: ResumeType =
    bytes.subarray(0, 5).toString() === "%PDF-" ? "pdf" : "docx";
  if (!validResume(bytes, ext)) throw new Error("Invalid CV");
  const details: Details = await readText(bytes, ext)
    .then(cvDetails)
    .catch(() => ({}));
  return { ext, details };
}

export async function stageCv(url: string) {
  const bytes = await download(url);
  return stageCvBytes(bytes);
}
export async function stageCvBytes(bytes:Buffer) {
  const { ext, details } = await parseCv(bytes);
  const file = await put("resumes/" + crypto.randomUUID() + "." + ext, bytes, {
    access: "private",
    contentType: resumeTypes[ext],
    ttlDays: 1,
  });
  return { path: file.pathname, details };
}
