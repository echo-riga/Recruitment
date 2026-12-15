import { test } from "node:test";
import assert from "node:assert/strict";
import { strToU8, zipSync } from "fflate";
import { events, receiveCv } from "../src/lib/facebook";
import { respond } from "../src/lib/messenger";
import { parseCv, stageCv } from "../src/lib/messenger-cv";
import { maxResumeBytes } from "../src/lib/resume";

const lines = [
  "Ana Cruz",
  "ana@example.org",
  "09171234567",
  "Course: BSIT",
  "Work location: Ortigas",
  "Employed since 05/01/2020",
  "References",
  "Name: Another Person",
];
const docx = Buffer.from(
  zipSync({
    "[Content_Types].xml": strToU8("<Types/>"),
    "word/document.xml": strToU8(
      lines.map((s) => "<w:p><w:t>" + s + "</w:t></w:p>").join(""),
    ),
  }),
);

function pdf() {
  const stream =
    "BT /F1 12 Tf 50 700 Td 16 TL " +
    lines.map((s) => "(" + s + ") Tj T*").join(" ") +
    " ET";
  const objects = [
    "<< /Type /Catalog /Pages 2 0 R >>",
    "<< /Type /Pages /Kids [3 0 R] /Count 1 >>",
    "<< /Type /Page /Parent 2 0 R /MediaBox [0 0 600 800] /Resources << /Font << /F1 4 0 R >> >> /Contents 5 0 R >>",
    "<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>",
    "<< /Length " + stream.length + " >>\nstream\n" + stream + "\nendstream",
  ];
  let body = "%PDF-1.4\n";
  let xref = "xref\n0 6\n0000000000 65535 f \n";
  objects.forEach((obj, i) => {
    xref += String(body.length).padStart(10, "0") + " 00000 n \n";
    body += i + 1 + " 0 obj\n" + obj + "\nendobj\n";
  });
  return Buffer.from(
    body +
      xref +
      "trailer\n<< /Size 6 /Root 1 0 R >>\nstartxref\n" +
      body.length +
      "\n%%EOF",
  );
}

test("PDF and DOCX extract applicant details without importing references or employment dates", async () => {
  for (const bytes of [docx, pdf()]) {
    const { details } = await parseCv(bytes);
    assert.deepEqual(details, {
      firstName: "Ana",
      lastName: "Cruz",
      email: "ana@example.org",
      phone: "09171234567",
      degree: "BSIT",
      employment: "Ortigas",
    });
  }
  await assert.rejects(parseCv(Buffer.from("invalid")));
  await assert.rejects(parseCv(Buffer.alloc(maxResumeBytes + 1)));
  await assert.rejects(stageCv("https://example.org/application.pdf"));
});

test("file-only Messenger messages require consent, and the CV is never required", async () => {
  const url = "https://cdn.fbsbx.com/cv.docx";
  const [event] = events(
    {
      object: "page",
      entry: [
        {
          id: "2",
          messaging: [
            {
              sender: { id: "1" },
              recipient: { id: "2" },
              timestamp: Date.now(),
              message: {
                mid: "a",
                attachments: [{ type: "file", payload: { url } }],
              },
            },
          ],
        },
      ],
    },
    "2",
  );
  assert.deepEqual(event.files, [url]);
  let uploads = 0;
  const upload = async () => {
    uploads++;
    return {
      path: "resumes/test.docx",
      details: (await parseCv(docx)).details,
    };
  };
  const consent = await receiveCv(
    { stage: "menu" },
    event.files!,
    event.text,
    upload,
  );
  assert.equal(uploads, 0);
  const start = respond(consent.state, "Yes");
  assert.match(start.reply!.text, /CV \(optional\)/);
  const cv = await receiveCv(start.state, [url], "", upload);
  assert.equal(cv.state.asked, "birthDate");
  assert.equal(cv.state.draft?.email, "ana@example.org");
  const answers =
    "Maria Cruz\n02/01/2000\nPasig\nMakati\nBSCS\n09171234568\nmaria@example.org";
  const review = respond(cv.state, answers);
  assert.equal(review.state.stage, "review");
  assert.equal(review.state.draft?.firstName, "Maria");
  assert.match(review.reply!.text, /CV attached/);
  const removed = respond(review.state, "Remove CV");
  assert.equal(removed.state.cvPath, undefined);
  assert.equal(
    respond(removed.state, "Yes, save it").candidate?.firstName,
    "Maria",
  );
  const late = await receiveCv(removed.state, [url], "", upload);
  assert.equal(late.state.draft?.email, "maria@example.org");
  assert.equal(late.state.cvPath, "resumes/test.docx");
  assert.equal(late.candidate, undefined);
  assert.equal(respond(late.state, "Start over").state.cvPath, undefined);
  const invalid = await receiveCv(start.state, [url], answers, async () => {
    throw Error();
  });
  assert.match(invalid.reply!.text, /couldn't attach/);
  assert.equal(invalid.state.stage, "review");
  assert.equal(invalid.state.cvPath, undefined);
});
