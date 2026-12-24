"use client";

import { useEffect, useRef, useState } from "react";
import {
  Box,
  Button,
  Alert,
  LinearProgress,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  ButtonBase,
  Paper,
  Popper,
  TextField,
  Typography,
} from "@mui/material";
import { ArrowLeft, ChartColumn, X } from "lucide-react";

import type { Candidate } from "@/lib/model";
import { duration } from "@/lib/employment";
import type { Plan } from "@/lib/rank-prompt";
import { qualifies, type Reading, type Assessment } from "@/lib/resume-match";
import { requestJson } from "@/lib/request";

type Match = Reading & { id: string; name: string };
function metric(cv: Match) {
  return cv.evidence.length
    ? cv.score + " pts"
    : duration(cv.experience!.months);
}
type Ranking = { matches: Match[]; plan: Plan; unreadable: number };
function ExperienceChart({ matches, plan }: Ranking) {
  const [selected, select] = useState<{ id: string; anchor: HTMLElement }>();
  const timer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const keep = () => clearTimeout(timer.current);
  useEffect(() => () => clearTimeout(timer.current), []);
  function leave() {
    keep();
    timer.current = setTimeout(() => select(undefined), 220);
  }
  return (
    <Box
      role="group"
      aria-label={plan.groups.length ? "Skill matches" : "Years of experience"}
      sx={{
        display: "flex",
        alignItems: "end",
        justifyContent: "safe center",
        overflowX: "auto",
        gap: 2,
        px: 1,
        pt: 1,
      }}
    >
      {matches.map((cv, i) => {
        const open = selected?.id === cv.id;
        const show = (anchor: HTMLElement) => {
          keep();
          select({ id: cv.id, anchor });
        };
        const closeKey = (event: React.KeyboardEvent) => {
          if (event.key === "Escape" && open) {
            event.stopPropagation();
            selected.anchor.focus();
            keep();
            select(undefined);
          }
        };
        return (
          <Box
            key={cv.id}
            sx={{ flex: "1 0 88px", maxWidth: 124 }}
            onKeyDown={closeKey}
            onBlur={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget)) leave();
            }}
            onMouseLeave={leave}
            onMouseEnter={keep}
          >
            <ButtonBase
              onMouseEnter={(e) => show(e.currentTarget)}
              onFocus={(e) => show(e.currentTarget)}
              onClick={(e) => show(e.currentTarget)}
              aria-expanded={open}
              aria-label={
                "Rank " + (i + 1) + ", " + cv.name + ", " + metric(cv)
              }
              sx={{
                width: "100%",
                display: "flex",
                flexDirection: "column",
                gap: 1,
                borderRadius: 1,
                "&:focus-visible": { outline: "2px solid", outlineOffset: 2 },
              }}
            >
              <Typography
                component="span"
                sx={{
                  fontWeight: 700,
                  fontSize: { xs: 13, sm: 16 },
                  color: open ? "primary.main" : "text.primary",
                  overflowWrap: "anywhere",
                  width: "100%",
                }}
              >
                {cv.name}
              </Typography>
              <Box
                component="span"
                sx={{
                  width: "100%",
                  height:
                    "calc(40px + " +
                    cv.score / Math.max(1, matches[0].score) +
                    " * clamp(80px,19vh,180px))",
                  bgcolor: i === 0 ? "#b52236" : "#435770",
                  borderRadius: "8px 8px 0 0",
                  color: "white",
                  fontSize: 19,
                  fontWeight: 700,
                  pt: 1,
                  opacity: open ? 0.88 : 1,
                }}
              >
                #{i + 1}
              </Box>
            </ButtonBase>
            {open && (
              <Popper
                open
                disablePortal
                anchorEl={selected.anchor}
                placement="top"
                popperOptions={{ strategy: "fixed" }}
                sx={{ zIndex: 1500 }}
                onMouseEnter={keep}
                onMouseLeave={leave}
                onFocus={keep}
              >
                <Paper
                  elevation={8}
                  sx={{
                    p: 2,
                    width: "min(310px, 85vw)",
                    maxHeight: "40vh",
                    overflowY: "auto",
                    overflowWrap: "anywhere",
                    borderRadius: 2,
                  }}
                >
                  <Typography sx={{ fontWeight: 700 }}>{cv.name}</Typography>
                  {cv.evidence.map((line, j) => (
                    <Typography key={j} variant="body2" sx={{ mt: 1 }}>
                      {line}
                    </Typography>
                  ))}
                  {cv.experience &&
                    (!plan.groups.length || plan.minimum > 0) && (
                      <Typography variant="body2" sx={{ mt: 1 }}>
                        {cv.experience.estimated ? "Estimated " : ""}
                        {duration(cv.experience.months)} ·{" "}
                        {cv.experience.evidence.join(" · ")}
                      </Typography>
                    )}
                  {!!cv.evidence.length && !cv.semantic && (
                    <Typography variant="caption" sx={{ display: "block" }}>
                      Local match · AI unavailable
                    </Typography>
                  )}
                  <Button
                    size="small"
                    sx={{ mt: 1 }}
                    href={"/api/resume?id=" + cv.id}
                    target="_blank"
                    rel="noopener noreferrer"
                  >
                    Open résumé
                  </Button>
                </Paper>
              </Popper>
            )}
          </Box>
        );
      })}
    </Box>
  );
}

export default function ResumeRanking({
  candidates,
  resumes,
  onBack,
  onClose,
}: {
  candidates: Candidate[];
  resumes: Record<string, string>;
  onBack: () => void;
  onClose: () => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [results, setResults] = useState<Ranking>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const cache = useRef(new Map<string, Reading>());
  const lastPlan = useRef<{ prompt: string; plan: Plan } | undefined>(
    undefined,
  );
  const cacheKey = useRef("");
  const run = useRef(0);
  useEffect(
    () => () => {
      run.current++;
    },
    [],
  );
  const files = candidates.filter((c) => resumes[c.id]);
  const busy = progress !== undefined;
  async function submit() {
    const token = ++run.current;
    setError("");
    setProgress(0);
    try {
      const plan =
        lastPlan.current?.prompt === prompt
          ? lastPlan.current.plan
          : (
              await requestJson<{ criteria: Plan }>("/api/resume/rank", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ ids: [], prompt }),
              })
            ).criteria;
      if (token !== run.current) return;
      lastPlan.current = { prompt, plan };
      const key = JSON.stringify([
        plan.groups,
        plan.scoped,
        !!plan.minimum && !!plan.groups.length,
      ]);
      if (cacheKey.current !== key) cache.current.clear();
      cacheKey.current = key;
      // Retry unavailable AI assessments on resubmission.
      const pending = files.filter(
        (c) =>
          !cache.current.has(c.id) ||
          (plan.groups.length && !cache.current.get(c.id)?.semantic),
      );
      const problems = new Map<string, string>();
      for (let i = 0; i < pending.length; i += 4) {
        const ids = pending.slice(i, i + 4).map((c) => c.id);
        const data = await requestJson<{ rows: Assessment[] }>(
          "/api/resume/rank",
          {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ ids, criteria: plan }),
          },
        );
        if (token !== run.current) return;
        for (const row of data.rows) {
          if ("reading" in row) cache.current.set(row.id, row.reading);
          else {
            cache.current.delete(row.id);
            problems.set(row.id, row.problem);
          }
        }
        setProgress(files.length - pending.length + i + ids.length);
      }
      const matches: Match[] = [];
      for (const c of files) {
        const entry = cache.current.get(c.id);
        if (entry && qualifies(entry, plan))
          matches.push({
            ...entry,
            id: c.id,
            name: c.firstName + " " + c.lastName,
          });
      }
      matches.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
      if (
        !matches.length &&
        plan.groups.length &&
        files.some(
          (c) => cache.current.has(c.id) && !cache.current.get(c.id)?.semantic,
        )
      ) {
        setError(
          "AI couldn’t assess every résumé and no matches were found. Try again.",
        );
        return;
      }
      setResults({ matches, plan, unreadable: problems.size });
    } catch (e) {
      if (token === run.current)
        setError(e instanceof Error ? e.message : "Please retry.");
    } finally {
      if (token === run.current) setProgress(undefined);
    }
  }
  return (
    <Dialog
      open
      fullWidth
      maxWidth="sm"
      onClose={onClose}
      aria-labelledby={results ? "rank-title" : "ranking-question"}
    >
      <DialogTitle
        id="rank-title"
        sx={{ display: "flex", alignItems: "center" }}
      >
        <span id="ranking-question">
          {results ? "Résumé ranking" : "What do you want to look for?"}
        </span>
        <IconButton
          aria-label="Close ranking"
          sx={{ ml: "auto" }}
          onClick={onClose}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <Box
        component="form"
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy && files.length && prompt.trim() && !results) void submit();
        }}
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        <DialogContent dividers key={String(!!results)}>
          {!results ? (
            <Box sx={{ display: "grid", gap: 2 }}>
              <TextField
                autoFocus
                fullWidth
                multiline
                minRows={3}
                maxRows={8}
                slotProps={{
                  htmlInput: {
                    "aria-labelledby": "ranking-question",
                    maxLength: 400,
                  },
                }}
                value={prompt}
                disabled={busy}
                onChange={(e) => {
                  setPrompt(e.target.value);
                  setError("");
                }}
              />
              {!files.length && (
                <Alert severity="info">
                  No résumés to rank. Attach a PDF or DOCX or broaden your
                  filters.
                </Alert>
              )}
              {busy && (
                <Box role="status">
                  <Typography>
                    Reading résumés · {progress} of {files.length}
                  </Typography>
                  <LinearProgress sx={{ mt: 1 }} />
                </Box>
              )}
              {error && <Alert severity="error">{error}</Alert>}
            </Box>
          ) : results.matches.length ? (
            <ExperienceChart {...results} />
          ) : (
            <Alert severity="info">
              {results.unreadable === files.length
                ? "No résumé could be assessed for this search."
                : "No matching résumé found."}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button
            type="button"
            startIcon={<ArrowLeft />}
            sx={{ mr: "auto" }}
            onClick={results ? () => setResults(undefined) : onBack}
          >
            {results ? "Edit prompt" : "Back to filters"}
          </Button>
          {results ? (
            <Button
              key="back"
              type="button"
              variant="contained"
              onClick={onBack}
            >
              Back to filters
            </Button>
          ) : (
            <Button
              key="rank"
              type="submit"
              variant="contained"
              disabled={!files.length || !prompt.trim() || busy}
              startIcon={<ChartColumn />}
            >
              Rank résumés
            </Button>
          )}
        </DialogActions>
      </Box>
    </Dialog>
  );
}
