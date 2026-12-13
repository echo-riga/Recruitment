export const maxResumeBytes = 5 * 1024 * 1024;
export const resumeTypes = {
  pdf: "application/pdf",
  docx: "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
};
export type ResumeType = keyof typeof resumeTypes;
export function resumeExtension(name: string) {
  const suffix = name.toLowerCase();
  return suffix.endsWith(".pdf")
    ? "pdf"
    : suffix.endsWith(".docx")
      ? "docx"
      : null;
}
