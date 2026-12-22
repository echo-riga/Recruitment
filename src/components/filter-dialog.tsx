"use client";
import { useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  TextField,
  Typography,
  MenuItem,
} from "@mui/material";
import { ListOrdered, X } from "lucide-react";
import ResumeRanking from "./resume-ranking";
import {
  emptyFilters,
  labels,
  filterCandidates,
  type Filters,
  type Candidate,
} from "@/lib/model";
export default function FilterDialog({
  filters,
  resumes,
  candidates,
  busy,
  error,
  onClose,
  onApply,
}: {
  filters: Filters;
  resumes: Record<string, string>;
  candidates: Candidate[];
  busy: boolean;
  error: string;
  onClose: () => void;
  onApply: (f: Filters) => Promise<void>;
}) {
  const [ranking, setRanking] = useState(false);
  const [draft, setDraft] = useState({ ...filters }),
    [validation, setValidation] = useState("");
  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (
      draft.minAge &&
      draft.maxAge &&
      Number(draft.minAge) > Number(draft.maxAge)
    ) {
      setValidation("Minimum age must be less than or equal to maximum age.");
      return;
    }
    setValidation("");
    void onApply(draft);
  };
  if (ranking)
    return (
      <ResumeRanking
        candidates={filterCandidates(candidates, draft)}
        resumes={resumes}
        onBack={() => setRanking(false)}
        onClose={onClose}
      />
    );
  return (
    <Dialog
      open
      onClose={() => {
        if (!busy) onClose();
      }}
      aria-labelledby="filters-title"
    >
      <Box
        component="form"
        onSubmit={submit}
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        <DialogTitle id="filters-title" sx={{ pr: 8 }}>
          Filter candidates
          <IconButton
            aria-label="Close filters"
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
              display: "flex",
              gap: 2,
              alignItems: "center",
              flexWrap: "wrap",
              mb: 3,
            }}
          >
            <Typography color="text.secondary" sx={{ flex: "1 1 320px" }}>
              Choose one or more filters. Leave a field blank to include
              everyone.
            </Typography>
            <Button
              type="button"
              variant="outlined"
              startIcon={<ListOrdered />}
              disabled={busy}
              onClick={() => setRanking(true)}
            >
              Résumé ranking
            </Button>
          </Box>
          <TextField
            label="How to match"
            select
            value={draft.mode}
            onChange={(e) =>
              setDraft({ ...draft, mode: e.target.value as Filters["mode"] })
            }
            slotProps={{
              select: { displayEmpty: true },
              inputLabel: { shrink: true },
            }}
            sx={{ mb: 3 }}
          >
            <MenuItem value="AND">Match all filters</MenuItem>
            <MenuItem value="OR">Match any filter</MenuItem>
          </TextField>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 3,
            }}
          >
            <TextField
              label="Name"
              value={draft.name}
              onChange={(e) => setDraft({ ...draft, name: e.target.value })}
            />
            <Box sx={{ display: "flex", gap: 2 }}>
              <TextField
                label="Minimum age"
                type="number"
                value={draft.minAge}
                slotProps={{ htmlInput: { min: 18, max: 100 } }}
                onChange={(e) => setDraft({ ...draft, minAge: e.target.value })}
              />
              <TextField
                label="Maximum age"
                type="number"
                value={draft.maxAge}
                slotProps={{ htmlInput: { min: 18, max: 100 } }}
                onChange={(e) => setDraft({ ...draft, maxAge: e.target.value })}
              />
            </Box>
            {(["degree", "residence", "employment"] as const).map((k) => (
              <TextField
                key={k}
                label={labels[k]}
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              />
            ))}
            {(["exam", "debriefing", "status"] as const).map((k) => (
              <TextField
                key={k}
                label={labels[k]}
                select
                slotProps={{
                  select: { displayEmpty: true },
                  inputLabel: { shrink: true },
                }}
                value={draft[k]}
                onChange={(e) => setDraft({ ...draft, [k]: e.target.value })}
              >
                <MenuItem value="">Any</MenuItem>
                {(k === "exam"
                  ? ["Passed", "Failed", "Unknown"]
                  : k === "debriefing"
                    ? ["Yes", "No", "Unknown"]
                    : [
                        "Licensed",
                        "In Progress",
                        "Did Not Push Through",
                        "Unknown",
                      ]
                ).map((v) => (
                  <MenuItem key={v} value={v}>
                    {v === "Unknown" ? "--" : v}
                  </MenuItem>
                ))}
              </TextField>
            ))}
          </Box>
          <Typography sx={{ mt: 3, fontWeight: 600 }} role="status">
            {filterCandidates(candidates, draft).length} matching candidates
          </Typography>
          {(validation || error) && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {validation || error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            onClick={() => {
              setDraft({ ...emptyFilters });
              setValidation("");
            }}
            disabled={busy}
            sx={{ mr: "auto" }}
          >
            Clear filters
          </Button>
          <Button onClick={onClose} disabled={busy}>
            Cancel
          </Button>
          <Button variant="contained" type="submit" loading={busy}>
            Apply filters
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
