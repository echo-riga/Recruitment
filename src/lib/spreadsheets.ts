import * as XLSX from "xlsx";
import { fields, labels, getAge, type Candidate } from "./model";
import { clientFieldKeys, clientFields, type Client } from "./agency";
export type Sheet = { name: string; headers: string[]; rows: string[][] };
export async function readFile(file: File): Promise<Sheet[]> {
  if (file.size > 5 * 1024 * 1024)
    throw new Error("Choose a file smaller than 5 MB.");
  if (file.name.toLowerCase().endsWith(".csv")) {
    const text = await file.text();
    const rows = parseCsv(text);
    return [toSheet(file.name, rows)];
  }
  if (!file.name.toLowerCase().endsWith(".xlsx"))
    throw new Error("Please choose an .xlsx or .csv file.");
  const workbook = XLSX.read(await file.arrayBuffer(), {
    type: "array",
    cellDates: true,
    sheetRows: 2002,
  });
  return workbook.SheetNames.map((name) => {
    const ws = workbook.Sheets[name];
    const range = XLSX.utils.decode_range(ws["!fullref"] || ws["!ref"] || "A1");
    if (range.e.r > 2000 || range.e.c > 99)
      throw new Error("Import up to 2,000 rows and 100 columns at a time.");
    const raw = XLSX.utils.sheet_to_json<unknown[]>(ws, {
      header: 1,
      raw: true,
      defval: "",
    });
    const rows = raw.map((row) =>
      row.map((cell) =>
        cell instanceof Date
          ? cell.toISOString().slice(0, 10)
          : String(cell ?? ""),
      ),
    );
    return toSheet(name, rows);
  });
}
function toSheet(name: string, rows: string[][]): Sheet {
  const nonempty = rows.filter((r) => r.some((v) => v.trim()));
  if (nonempty.length > 2001 || nonempty.some((r) => r.length > 100))
    throw new Error("Import up to 2,000 rows and 100 columns at a time.");
  const headers = nonempty[0] || [];
  if (new Set(headers).size !== headers.length)
    throw new Error("Column headers must be unique.");
  return { name, headers, rows: nonempty.slice(1) };
}
export function parseCsv(text: string) {
  const rows: string[][] = [];
  let row: string[] = [];
  let value = "";
  let quoted = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === '"') {
      if (quoted && text[i + 1] === '"') {
        value += '"';
        i++;
      } else quoted = !quoted;
    } else if (c === "," && !quoted) {
      row.push(value);
      value = "";
    } else if ((c === "\n" || c === "\r") && !quoted) {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(value);
      rows.push(row);
      row = [];
      value = "";
    } else value += c;
  }
  if (quoted) throw new Error("Unclosed quote in CSV file.");
  if (value || row.length) {
    row.push(value);
    rows.push(row);
  }
  return rows.map((r) => r.map((v) => v.replace(/^\uFEFF/, "").trim()));
}
const safe = (v: unknown) => {
  const s = String(v ?? "");
  return /^[=+@\-\t\r]/.test(s) ? `'${s}` : s;
};
export async function exportRecords(
  records: Candidate[],
  format: "csv" | "xlsx",
  template = false,
) {
  const headers = fields.map((k) => labels[k]);
  const rows = records.map((c) =>
    fields.map((k) => safe(k === "age" ? getAge(c) : c[k])),
  );
  downloadSheet(
    headers,
    rows,
    format,
    "Candidates",
    `rdfs-${template ? "template" : new Date().toISOString().slice(0, 10)}`,
  );
}
export async function exportClients(
  records: Client[],
  format: "csv" | "xlsx",
  template = false,
) {
  downloadSheet(
    clientFieldKeys.map((k) => clientFields[k]),
    records.map((c) => clientFieldKeys.map((k) => safe(c[k]))),
    format,
    "Clients",
    `rdfs-clients-${template ? "template" : new Date().toISOString().slice(0, 10)}`,
  );
}
function downloadSheet(
  headers: string[],
  rows: string[][],
  format: "csv" | "xlsx",
  sheetName: string,
  filename: string,
) {
  let blob: Blob;
  if (format === "csv") {
    const csv = [headers, ...rows]
      .map((row) => row.map((v) => '"' + v.replace(/"/g, '""') + '"').join(","))
      .join("\r\n");
    blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8;" });
  } else {
    const wb = XLSX.utils.book_new();
    const sheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    sheet["!cols"] = headers.map(() => ({ wch: 24 }));
    XLSX.utils.book_append_sheet(wb, sheet, sheetName);
    const buffer = XLSX.write(wb, { bookType: "xlsx", type: "array" });
    blob = new Blob([buffer], {
      type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    });
  }
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = `${filename}.${format}`;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
