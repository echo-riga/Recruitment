import { unzipSync } from "fflate";
import { maxResumeBytes, type ResumeType } from "./resume";
export function validResume(bytes: Buffer, ext: ResumeType) {
  if (!bytes.length || bytes.length > maxResumeBytes) return false;
  if (ext === "pdf")
    return (
      bytes.subarray(0, 5).toString() === "%PDF-" &&
      bytes.subarray(-1024).includes("%%EOF")
    );
  try {
    // Inspect the ZIP directory without decompressing untrusted entries.
    const entries = new Set<string>();
    unzipSync(bytes, {
      filter: (file) => {
        entries.add(file.name);
        return false;
      },
    });
    return (
      entries.has("[Content_Types].xml") &&
      entries.has("word/document.xml") &&
      !entries.has("word/vbaProject.bin")
    );
  } catch {
    return false;
  }
}
