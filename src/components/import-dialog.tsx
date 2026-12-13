"use client";
import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
  MenuItem,
} from "@mui/material";
import { X, Upload } from "lucide-react";
import { fields, labels, reviewImport, type Candidate } from "@/lib/model";
import { exportRecords, readFile, type Sheet } from "@/lib/spreadsheets";
import { paintLoadingState } from "@/lib/request";
export default function ImportDialog({
  candidates,
  busy,
  busyLabel,
  error,
  run,
  onClose,
  onImport,
}: {
  candidates: Candidate[];
  busy: boolean;
  busyLabel: string;
  error: string;
  run: (fn: () => Promise<void>, label?: string) => Promise<boolean>;
  onClose: () => void;
  onImport: (rows: Record<string, string>[], title: string) => Promise<boolean>;
}) {
  const [sheets, setSheets] = useState<Sheet[]>([]),
    [index, setIndex] = useState(0),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [step, setStep] = useState(0),
    [fileName, setFileName] = useState("");
  const sheet = sheets[index];
  const rows = useMemo(
    () =>
      sheet?.rows.map((row) =>
        Object.fromEntries(
          fields
            .filter((f) => mapping[f] !== undefined && mapping[f] !== "")
            .map((f) => [f, row[Number(mapping[f])] || ""]),
        ),
      ) || [],
    [sheet, mapping],
  );
  const review = useMemo(
    () => reviewImport(rows, candidates),
    [rows, candidates],
  );
  const autoMap = (s: Sheet) => {
    const map: Record<string, string> = {};
    fields.forEach((f) => {
      const i = s.headers.findIndex(
        (h) =>
          h.toLowerCase().replace(/[^a-z]/g, "") === f.toLowerCase() ||
          h.toLowerCase() === labels[f].toLowerCase(),
      );
      if (i >= 0) map[f] = String(i);
    });
    setMapping(map);
  };
  const upload = (file?: File) => {
    if (!file) return;
    void run(async () => {
      await paintLoadingState();
      const result = await readFile(file);
      const first = result.findIndex((s) => s.headers.length);
      if (first < 0) throw new Error("No column headers found in this file.");
      setSheets(result);
      setIndex(first);
      autoMap(result[first]);
      setFileName(file.name);
      setStep(1);
    }, "Reading spreadsheet…");
  };
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      aria-labelledby="import-title"
    >
      <DialogTitle id="import-title" sx={{ pr: 8 }}>
        {step === 0
          ? "Import spreadsheet"
          : step === 1
            ? "Match columns"
            : "Review import"}
        <IconButton
          aria-label="Close import"
          disabled={busy}
          onClick={onClose}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {step === 0 ? (
          <Box sx={{ py: 3 }}>
            <Typography sx={{ mb: 3 }}>
              Choose an Excel or CSV file. You can review the records before
              saving them.
            </Typography>
            <Button
              component="label"
              variant="contained"
              startIcon={<Upload size={20} />}
              disabled={busy}
              loading={busy && busyLabel === "Reading spreadsheet…"}
            >
              Choose file
              <input
                type="file"
                aria-label="Upload candidate spreadsheet"
                accept=".xlsx,.csv"
                hidden
                disabled={busy}
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </Button>
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              Up to 5 MB and 2,000 rows.
            </Typography>
            <Button
              sx={{ mt: 2 }}
              disabled={busy}
              loading={busy && busyLabel === "Preparing template…"}
              onClick={() =>
                void run(async () => {
                  await paintLoadingState();
                  await exportRecords([], "xlsx", true);
                }, "Preparing template…")
              }
            >
              Download blank template
            </Button>
          </Box>
        ) : step === 1 ? (
          <>
            <Typography sx={{ mb: 3 }}>
              {fileName} — {sheet.rows.length} rows
            </Typography>
            <TextField
              label="Worksheet"
              select
              slotProps={{
                select: { displayEmpty: true },
                inputLabel: { shrink: true },
              }}
              value={index}
              onChange={(e) => {
                const i = Number(e.target.value);
                setIndex(i);
                autoMap(sheets[i]);
              }}
              sx={{ mb: 3 }}
            >
              {sheets.map((s, i) => (
                <MenuItem key={i} value={i}>
                  {s.name}
                </MenuItem>
              ))}
            </TextField>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 3,
              }}
            >
              {fields.map((f) => (
                <TextField
                  key={f}
                  label={labels[f]}
                  required={f === "firstName" || f === "lastName"}
                  select
                  slotProps={{
                    select: { displayEmpty: true },
                    inputLabel: { shrink: true },
                  }}
                  value={mapping[f] ?? ""}
                  onChange={(e) =>
                    setMapping({ ...mapping, [f]: e.target.value })
                  }
                >
                  <MenuItem value="">Do not import</MenuItem>
                  {sheet.headers.map((h, i) => (
                    <MenuItem key={i} value={i}>
                      {h}
                    </MenuItem>
                  ))}
                </TextField>
              ))}
            </Box>
            <Typography sx={{ mt: 3, mb: 1, fontWeight: 600 }}>
              Preview (first 3 rows)
            </Typography>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    {sheet.headers.map((h, i) => (
                      <TableCell key={i}>{h}</TableCell>
                    ))}
                  </TableRow>
                </TableHead>
                <TableBody>
                  {sheet.rows.slice(0, 3).map((r, i) => (
                    <TableRow key={i}>
                      {sheet.headers.map((_, j) => (
                        <TableCell key={j}>{r[j] || "--"}</TableCell>
                      ))}
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        ) : (
          <>
            <Box sx={{ display: "flex", gap: 3, flexWrap: "wrap", mb: 3 }}>
              {["Add", "Update", "Review", "Invalid", "Skip"].map((action) => (
                <Typography key={action}>
                  <b>{review.filter((r) => r.action === action).length}</b>{" "}
                  {action === "Review"
                    ? "need review"
                    : action === "Skip"
                      ? "unchanged"
                      : action.toLowerCase()}
                </Typography>
              ))}
            </Box>
            <Alert severity="info" sx={{ mb: 2 }}>
              Possible duplicates and invalid rows will be skipped. Blank cells
              will not erase existing information.
            </Alert>
            <TableContainer>
              <Table>
                <TableHead>
                  <TableRow>
                    <TableCell>Row</TableCell>
                    <TableCell>Candidate</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>Details</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {review.map((r) => (
                    <TableRow key={r.row}>
                      <TableCell>{r.row}</TableCell>
                      <TableCell>
                        {r.candidate
                          ? `${r.candidate.firstName} ${r.candidate.lastName}`
                          : "Invalid record"}
                      </TableCell>
                      <TableCell>{r.action}</TableCell>
                      <TableCell sx={{ minWidth: 250 }}>
                        {r.errors.join("; ") ||
                          r.changes.join("; ") ||
                          (r.action === "Add" ? "New candidate" : "No changes")}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
        {error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          disabled={busy}
          onClick={step === 0 ? onClose : () => setStep(step - 1)}
        >
          {step === 0 ? "Cancel" : "Back"}
        </Button>
        {step === 1 && (
          <Button
            variant="contained"
            disabled={
              busy ||
              mapping.firstName === undefined ||
              mapping.firstName === "" ||
              mapping.lastName === undefined ||
              mapping.lastName === "" ||
              !rows.length
            }
            onClick={() => setStep(2)}
          >
            Review records
          </Button>
        )}
        {step === 2 && (
          <Button
            variant="contained"
            loading={busy}
            disabled={busy || !rows.length}
            onClick={async () => {
              if (await onImport(rows, fileName)) onClose();
            }}
          >
            Confirm import
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
