"use client";
import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  TextField,
  Typography,
} from "@mui/material";
import { X, Pencil, Trash2 } from "lucide-react";
import {
  fields,
  labels,
  getAge,
  candidateSchema,
  type Candidate,
} from "@/lib/model";
export const createCandidate = (): Candidate => ({
  id: crypto.randomUUID(),
  firstName: "",
  lastName: "",
  email: "",
  phone: "",
  birthDate: "",
  age: null,
  degree: "",
  residence: "",
  employment: "",
  exam: "Unknown",
  debriefing: "Unknown",
  status: "In Progress",
  notes: "",
  updatedAt: new Date().toISOString(),
});
export default function CandidateDialog({
  candidate,
  isNew,
  busy,
  error,
  onClose,
  onSave,
  onDelete,
}: {
  candidate: Candidate;
  isNew: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (c: Candidate) => Promise<boolean>;
  onDelete: (c: Candidate) => Promise<boolean>;
}) {
  const [draft, setDraft] = useState(candidate),
    [editing, setEditing] = useState(isNew),
    [confirming, setConfirming] = useState(false),
    [validation, setValidation] = useState("");
  const title = isNew
    ? "Add candidate"
    : editing
      ? "Edit candidate"
      : "Candidate details";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setValidation("");
    const result = candidateSchema.safeParse(draft);
    if (!result.success) {
      setValidation(
        result.error.issues
          .map((i) => `${labels[String(i.path[0])] || "Record"}: ${i.message}`)
          .join(". "),
      );
      return;
    }
    if (await onSave(result.data)) onClose();
  };
  return (
    <>
      <Dialog
        open
        onClose={() => {
          if (!busy) onClose();
        }}
        aria-labelledby="candidate-title"
      >
        <Box
          component={editing ? "form" : "div"}
          onSubmit={editing ? submit : undefined}
          sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        >
          <DialogTitle id="candidate-title" sx={{ pr: 8 }}>
            {title}
            <IconButton
              aria-label="Close candidate details"
              onClick={onClose}
              disabled={busy}
              sx={{ position: "absolute", right: 12, top: 12 }}
            >
              <X />
            </IconButton>
          </DialogTitle>
          <DialogContent dividers>
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
                gap: 3,
                py: 1,
              }}
            >
              {editing ? (
                fields.map((f) => {
                  const options =
                    f === "exam"
                      ? ["Unknown", "Passed", "Failed"]
                      : f === "debriefing"
                        ? ["Unknown", "Yes", "No"]
                        : f === "status"
                          ? [
                              "Unknown",
                              "In Progress",
                              "Licensed",
                              "Did Not Push Through",
                            ]
                          : null;
                  return (
                    <TextField
                      key={f}
                      label={labels[f]}
                      required={f === "firstName" || f === "lastName"}
                      value={draft[f] ?? ""}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          [f]:
                            f === "age"
                              ? e.target.value
                                ? Number(e.target.value)
                                : null
                              : e.target.value,
                        })
                      }
                      select={!!options}
                      type={
                        f === "birthDate"
                          ? "date"
                          : f === "age"
                            ? "number"
                            : f === "email"
                              ? "email"
                              : "text"
                      }
                      multiline={f === "notes"}
                      minRows={f === "notes" ? 3 : undefined}
                      slotProps={{
                        inputLabel:
                          f === "birthDate" ? { shrink: true } : undefined,
                        select: options ? { native: true } : undefined,
                        htmlInput:
                          f === "age" ? { min: 18, max: 100 } : undefined,
                      }}
                      sx={f === "notes" ? { gridColumn: "1 / -1" } : undefined}
                      helperText={
                        f === "age"
                          ? "Calculated from birth date when available."
                          : undefined
                      }
                    >
                      {options?.map((v) => (
                        <option key={v} value={v}>
                          {v === "Unknown" ? "Not recorded" : v}
                        </option>
                      ))}
                    </TextField>
                  );
                })
              ) : (
                <>
                  <Typography variant="h2" sx={{ gridColumn: "1 / -1" }}>
                    {candidate.firstName} {candidate.lastName}
                  </Typography>
                  {fields
                    .filter((f) => f !== "firstName" && f !== "lastName")
                    .map((f) => (
                      <Box
                        key={f}
                        sx={
                          f === "notes" ? { gridColumn: "1 / -1" } : undefined
                        }
                      >
                        <Typography color="text.secondary" sx={{ mb: 0.75 }}>
                          {labels[f]}
                        </Typography>
                        <Typography
                          sx={{
                            fontWeight: 500,
                            whiteSpace: "pre-wrap",
                            overflowWrap: "anywhere",
                          }}
                        >
                          {f === "age"
                            ? (getAge(candidate) ?? "Not recorded")
                            : candidate[f] === "Unknown"
                              ? "Not recorded"
                              : candidate[f] || "Not recorded"}
                        </Typography>
                      </Box>
                    ))}
                </>
              )}
            </Box>
            {(validation || error) && (
              <Alert severity="error" sx={{ mt: 3 }} role="alert">
                {validation || error}
              </Alert>
            )}
          </DialogContent>
          <DialogActions>
            {editing ? (
              <>
                <Button
                  onClick={() => {
                    if (isNew) onClose();
                    else {
                      setDraft(candidate);
                      setValidation("");
                      setEditing(false);
                    }
                  }}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="contained" disabled={busy}>
                  {busy ? "Saving…" : "Save candidate"}
                </Button>
              </>
            ) : (
              <>
                <Button
                  color="error"
                  startIcon={<Trash2 size={20} />}
                  onClick={() => setConfirming(true)}
                  disabled={busy}
                  sx={{ mr: "auto" }}
                >
                  Delete
                </Button>
                <Button onClick={onClose}>Close</Button>
                <Button
                  variant="contained"
                  startIcon={<Pencil size={20} />}
                  onClick={() => setEditing(true)}
                >
                  Edit
                </Button>
              </>
            )}
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={confirming}
        onClose={() => {
          if (!busy) setConfirming(false);
        }}
        maxWidth="xs"
        aria-labelledby="delete-title"
      >
        <DialogTitle id="delete-title">Delete candidate?</DialogTitle>
        <DialogContent>
          <Typography>
            Delete {candidate.firstName} {candidate.lastName} from the candidate
            list? This cannot be undone.
          </Typography>
          {error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setConfirming(false)} disabled={busy}>
            Keep candidate
          </Button>
          <Button
            color="error"
            variant="contained"
            disabled={busy}
            onClick={async () => {
              if (await onDelete(candidate)) {
                setConfirming(false);
                onClose();
              }
            }}
          >
            {busy ? "Deleting…" : "Delete candidate"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
