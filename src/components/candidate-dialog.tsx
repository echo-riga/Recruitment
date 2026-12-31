"use client";
import { SourceField } from "./record-source";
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
  MenuItem,
} from "@mui/material";
import { DatePicker } from "@mui/x-date-pickers/DatePicker";
import type { DateValidationError } from "@mui/x-date-pickers/models";
import dayjs, { type Dayjs } from "dayjs";
import { X, Pencil, Trash2, FileText, Upload } from "lucide-react";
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
  transfer = false,
  onProfile,
  candidate,
  isNew,
  busy,
  error,
  onClose,
  onSave,
  onDelete,
  onResume,
  hasResume,
}: {
  transfer?: boolean;
  candidate: Candidate;
  isNew: boolean;
  busy: boolean;
  error: string;
  onClose: () => void;
  onSave: (c: Candidate) => Promise<boolean>;
  onDelete?: (c: Candidate) => Promise<boolean>;
  onProfile?: () => void;
  onResume?: () => void;
  hasResume: boolean;
}) {
  const [draft, setDraft] = useState(candidate),
    [editing, setEditing] = useState(isNew),
    [confirming, setConfirming] = useState(false),
    [validation, setValidation] = useState("");
  const [birthDate, setBirthDate] = useState<Dayjs | null>(
    candidate.birthDate ? dayjs(candidate.birthDate) : null,
  );
  const [dateError, setDateError] = useState<DateValidationError>(null);
  const title = transfer
    ? "Add to Recruits"
    : isNew
      ? "Add candidate"
      : editing
        ? "Edit candidate"
        : "Candidate details";
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setValidation("");
    if (dateError || (birthDate && !birthDate.isValid())) {
      setValidation("Choose a valid birth date that is not in the future.");
      return;
    }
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
                  if (f === "birthDate")
                    return (
                      <DatePicker
                        key={f}
                        label="Birth date"
                        value={birthDate}
                        onChange={(value) => {
                          setBirthDate(value);
                          if (!value) setDraft({ ...draft, birthDate: "" });
                          else if (value.isValid())
                            setDraft({
                              ...draft,
                              birthDate: value.format("YYYY-MM-DD"),
                            });
                        }}
                        onError={setDateError}
                        disableFuture
                        disabled={busy}
                        closeOnSelect={false}
                        format="MM/DD/YYYY"
                        openTo="year"
                        views={["year", "month", "day"]}
                        slotProps={{
                          textField: {
                            fullWidth: true,
                            error: !!dateError,
                            helperText: dateError
                              ? "Enter a valid date that is not in the future."
                              : "Month / day / year",
                          },
                          openPickerButton: {
                            "aria-label": "Choose birth date",
                          },
                          actionBar: { actions: ["clear", "cancel", "accept"] },
                        }}
                      />
                    );
                  const options =
                    f === "exam"
                      ? ["Unknown", "Passed", "Failed"]
                      : f === "debriefing"
                        ? ["Unknown", "Yes", "No"]
                        : f === "status"
                          ? ["In Progress", "Licensed", "Did Not Push Through"]
                          : null;
                  return (
                    <TextField
                      key={f}
                      disabled={busy}
                      label={labels[f]}
                      required={f === "firstName" || f === "lastName"}
                      value={
                        f === "age"
                          ? dateError
                            ? ""
                            : (getAge(draft) ?? "")
                          : f === "status" && draft.status === "Unknown"
                            ? ""
                            : (draft[f] ?? "")
                      }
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
                        f === "age" && !draft.birthDate
                          ? "number"
                          : f === "email"
                            ? "email"
                            : "text"
                      }
                      multiline={f === "notes"}
                      minRows={f === "notes" ? 3 : undefined}
                      slotProps={{
                        input: { readOnly: f === "age" && birthDate !== null },
                        htmlInput:
                          f === "age" ? { min: 18, max: 100 } : undefined,
                      }}
                      sx={f === "notes" ? { gridColumn: "1 / -1" } : undefined}
                      helperText={
                        f === "age"
                          ? draft.birthDate
                            ? "Calculated from birth date."
                            : "Enter age if the birth date is unknown."
                          : undefined
                      }
                    >
                      {options?.map((v) => (
                        <MenuItem key={v} value={v}>
                          {v === "Unknown" ? "--" : v}
                        </MenuItem>
                      ))}
                    </TextField>
                  );
                })
              ) : (
                <>
                  <Box
                    sx={{
                      gridColumn: "1 / -1",
                      display: "flex",
                      alignItems: "center",
                      justifyContent: "space-between",
                      flexWrap: "wrap",
                      gap: 1,
                    }}
                  >
                    <Typography variant="h2" sx={{ overflowWrap: "anywhere" }}>
                      {candidate.firstName} {candidate.lastName}
                    </Typography>
                    <Button
                      startIcon={hasResume ? <FileText /> : <Upload />}
                      sx={{ minHeight: 48, px: 1.5, bgcolor: "#fff2f4" }}
                      onClick={onResume}
                    >
                      {hasResume ? "View résumé" : "Upload résumé"}
                    </Button>
                  </Box>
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
                            ? (getAge(candidate) ?? "--")
                            : candidate[f] === "Unknown"
                              ? "--"
                              : candidate[f] || "--"}
                        </Typography>
                      </Box>
                    ))}
                </>
              )}
              <SourceField
                value={draft.source}
                disabled={busy}
                onChange={
                  isNew && !transfer
                    ? (source) => setDraft({ ...draft, source })
                    : undefined
                }
              />
            </Box>
            {transfer && (
              <Typography sx={{ mt: 2 }} variant="body2">
                Saving also marks this message as reviewed.
                {hasResume
                  ? " The attached resume will transfer with this application."
                  : ""}
              </Typography>
            )}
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
                      setBirthDate(
                        candidate.birthDate ? dayjs(candidate.birthDate) : null,
                      );
                      setDateError(null);
                      setValidation("");
                      setEditing(false);
                    }
                  }}
                  disabled={busy}
                >
                  Cancel
                </Button>
                <Button type="submit" variant="contained" loading={busy}>
                  {transfer ? "Add to Recruits" : "Save candidate"}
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
                {onProfile && (
                  <Button
                    onClick={() => {
                      onClose();
                      onProfile();
                    }}
                  >
                    View contact
                  </Button>
                )}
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
          {hasResume ? (
            <Typography>
              Remove the résumé before deleting this candidate.
            </Typography>
          ) : (
            <Typography>
              Delete {candidate.firstName} {candidate.lastName} from the
              candidate list? This cannot be undone.
            </Typography>
          )}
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
          {hasResume ? (
            <Button
              onClick={() => {
                setConfirming(false);
                onResume?.();
              }}
            >
              View résumé
            </Button>
          ) : (
            <Button
              color="error"
              variant="contained"
              loading={busy}
              disabled={busy}
              onClick={async () => {
                if (await onDelete?.(candidate)) {
                  setConfirming(false);
                  onClose();
                }
              }}
            >
              Delete candidate
            </Button>
          )}
        </DialogActions>
      </Dialog>
    </>
  );
}
