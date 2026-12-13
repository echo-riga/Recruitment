"use client";
import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  MenuItem,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Upload, X } from "lucide-react";
import {
  clientFieldKeys,
  clientFields,
  reviewClientImport,
  type Client,
} from "@/lib/agency";
import { exportClients, readFile, type Sheet } from "@/lib/spreadsheets";
import { paintLoadingState } from "@/lib/request";
import { useAgency } from "./use-agency";

export default function ClientImportDialog({
  data,
  onClose,
}: {
  data: ReturnType<typeof useAgency>;
  onClose: () => void;
}) {
  const [sheets, setSheets] = useState<Sheet[]>([]),
    [index, setIndex] = useState(0),
    [mapping, setMapping] = useState<Record<string, string>>({}),
    [step, setStep] = useState(0),
    [filename, setFilename] = useState("");
  const sheet = sheets[index];
  const rows = useMemo(
    () =>
      sheet?.rows.map((row) =>
        Object.fromEntries(
          clientFieldKeys
            .filter(
              (field) => mapping[field] !== undefined && mapping[field] !== "",
            )
            .map((field) => [field, row[Number(mapping[field])] || ""]),
        ),
      ) ?? [],
    [sheet, mapping],
  );
  const review = useMemo(
    () => reviewClientImport(rows, data.clients),
    [rows, data.clients],
  );
  function autoMap(s: Sheet) {
    const map: Record<string, string> = {};
    for (const field of clientFieldKeys) {
      const i = s.headers.findIndex(
        (header) =>
          header.trim().toLowerCase() === clientFields[field].toLowerCase(),
      );
      if (i >= 0) map[field] = String(i);
    }
    setMapping(map);
  }
  function upload(file?: File) {
    if (!file) return;
    void data.run(async () => {
      await paintLoadingState();
      const result = await readFile(file);
      const first = result.findIndex((s) => s.headers.length);
      if (first < 0) throw new Error("No column headers found in this file.");
      setSheets(result);
      setIndex(first);
      autoMap(result[first]);
      setFilename(file.name);
      setStep(1);
    }, "Reading spreadsheet…");
  }
  return (
    <Dialog
      open
      onClose={() => {
        if (!data.busy) onClose();
      }}
      aria-labelledby="client-import-title"
    >
      <DialogTitle id="client-import-title" sx={{ pr: 8 }}>
        {step === 0
          ? "Import client spreadsheet"
          : step === 1
            ? "Match columns"
            : "Review import"}
        <IconButton
          aria-label="Close import"
          disabled={data.busy}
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
              disabled={data.busy}
              loading={data.busy && data.busyLabel === "Reading spreadsheet…"}
            >
              Choose file
              <input
                type="file"
                aria-label="Upload client spreadsheet"
                accept=".xlsx,.csv"
                hidden
                disabled={data.busy}
                onChange={(e) => upload(e.target.files?.[0])}
              />
            </Button>
            <Typography color="text.secondary" sx={{ mt: 2 }}>
              Up to 5 MB and 2,000 rows.
            </Typography>
            <Button
              sx={{ mt: 2 }}
              disabled={data.busy}
              loading={data.busy && data.busyLabel === "Preparing template…"}
              onClick={() =>
                void data.run(async () => {
                  await paintLoadingState();
                  await exportClients([], "xlsx", true);
                }, "Preparing template…")
              }
            >
              Download blank template
            </Button>
          </Box>
        ) : step === 1 ? (
          <>
            <Typography sx={{ mb: 3 }}>
              {filename} — {sheet.rows.length} rows
            </Typography>
            <TextField
              label="Worksheet"
              select
              value={index}
              onChange={(e) => {
                const i = Number(e.target.value);
                setIndex(i);
                autoMap(sheets[i]);
              }}
              slotProps={{
                select: { displayEmpty: true },
                inputLabel: { shrink: true },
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
              {clientFieldKeys.map((field) => (
                <TextField
                  key={field}
                  label={clientFields[field]}
                  required={field === "name"}
                  select
                  value={mapping[field] ?? ""}
                  onChange={(e) =>
                    setMapping({ ...mapping, [field]: e.target.value })
                  }
                  slotProps={{
                    select: { displayEmpty: true },
                    inputLabel: { shrink: true },
                  }}
                >
                  <MenuItem value="">Do not import</MenuItem>
                  {sheet.headers.map((header, i) => (
                    <MenuItem key={i} value={i}>
                      {header}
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
                  {sheet.rows.slice(0, 3).map((row, i) => (
                    <TableRow key={i}>
                      {sheet.headers.map((_, j) => (
                        <TableCell key={j}>{row[j] || "--"}</TableCell>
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
                  <b>
                    {review.filter((item) => item.action === action).length}
                  </b>{" "}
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
                    <TableCell>Client</TableCell>
                    <TableCell>Action</TableCell>
                    <TableCell>Details</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {review.map((item) => (
                    <TableRow key={item.row}>
                      <TableCell>{item.row}</TableCell>
                      <TableCell>
                        {item.client?.name ?? "Invalid record"}
                      </TableCell>
                      <TableCell>{item.action}</TableCell>
                      <TableCell sx={{ minWidth: 250 }}>
                        {item.details}
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </TableContainer>
          </>
        )}
        {data.error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {data.error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        <Button
          disabled={data.busy}
          onClick={step === 0 ? onClose : () => setStep(step - 1)}
        >
          {step === 0 ? "Cancel" : "Back"}
        </Button>
        {step === 1 && (
          <Button
            variant="contained"
            disabled={
              data.busy ||
              mapping.name === undefined ||
              mapping.name === "" ||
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
            loading={data.busy}
            disabled={data.busy || !rows.length}
            onClick={async () => {
              if (await data.importClients(rows)) onClose();
            }}
          >
            Confirm import
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
