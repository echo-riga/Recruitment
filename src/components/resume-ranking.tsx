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
  TextField,
  Typography,
} from "@mui/material";
import { ArrowLeft, ChartColumn, Trophy, X } from "lucide-react";

import type { Candidate } from "@/lib/model";
import {
  duration,
  type Assessment,
  type Minimum,
  type Experience,
} from "@/lib/employment";
import { requestJson } from "@/lib/request";

type Match = Experience & { id: string; name: string };
function ExperienceChart({ matches }: { matches: Match[] }) {
  const [selected, setSelected] = useState(0);
  const ranked = matches.slice(0, 5);
  const active = matches[selected];
  const details = useRef<HTMLDivElement>(null);
  const center = Math.floor(ranked.length / 2) + 1;
  return (
    <Box
      sx={{
        "@keyframes rankingFade": { from: { opacity: 0 }, to: { opacity: 1 } },
        "@keyframes podiumRise": {
          from: { transform: "translateY(var(--bar-height))" },
          to: { transform: "translateY(0)" },
        },
        animation: "rankingFade 450ms ease-out",
        "@media (prefers-reduced-motion: reduce)": { animation: "none" },
      }}
    >
      <Box
        role="group"
        aria-label="Years of experience"
        sx={{
          display: "grid",
          gridTemplateColumns: "repeat(" + (2 * center - 1) + ",minmax(0,1fr))",
          alignItems: "end",
          clipPath: "inset(-8px -8px 0)",
          gap: { xs: 0.5, sm: 2 },
          mt: 3,
          borderBottom: "1px solid",
          borderColor: "divider",
        }}
      >
        {ranked.map((cv, i) => {
          const position = center + (i % 2 ? -1 : 1) * Math.ceil(i / 2);
          const delay = 200 * (1 - i / Math.max(1, ranked.length - 1));
          const color = i === 0 ? "#b52236" : i < 3 ? "#435770" : "#64768b";
          return (
            <ButtonBase
              key={cv.id}
              onClick={() => setSelected(i)}
              aria-pressed={selected === i}
              aria-label={
                "Rank " + (i + 1) + ", " + cv.name + ", " + duration(cv.months)
              }
              sx={{
                "--bar-height": `calc(38px + ${cv.months / Math.max(1, ranked[0].months)} * clamp(88px, 19vh, 180px))`,
                "@media (prefers-reduced-motion: no-preference)": {
                  animation: `podiumRise 800ms cubic-bezier(.22,.7,.25,1) ${delay}ms backwards`,
                },
                gridColumn: position,
                gridRow: 1,
                display: "flex",
                flexDirection: "column",
                width: "100%",
                maxWidth: 124,
                justifySelf: "center",
                borderRadius: "8px 8px 0 0",
                "&:focus-visible": {
                  outline: "2px solid",
                  outlineOffset: 2,
                },
                "&:hover": { bgcolor: "action.hover" },
              }}
            >
              {i === 0 && <Trophy color="#b52236" size={22} />}
              <Typography
                component="span"
                sx={{
                  fontWeight: 700,
                  fontSize: { xs: 12, sm: 17 },
                  lineHeight: 1.25,
                  my: 1,
                  color: selected === i ? "primary.main" : "text.primary",
                  overflowWrap: "anywhere",
                  width: "100%",
                }}
              >
                {cv.name}
              </Typography>
              <Typography
                component="span"
                sx={{
                  fontSize: { xs: 12, sm: 16 },
                  mb: 1,
                  color: "text.secondary",
                }}
              >
                {duration(cv.months)}
              </Typography>
              <Box
                component="span"
                sx={{
                  display: "flex",
                  justifyContent: "center",
                  pt: 1.25,
                  width: "100%",
                  height: "var(--bar-height)",
                  bgcolor: color,
                  borderRadius: "8px 8px 0 0",
                  color: "white",
                  fontSize: { xs: 15, sm: 21 },
                  fontWeight: 700,
                  boxShadow: selected === i ? "inset 0 -5px 0 #f9c76c" : "none",
                }}
              >
                #{i + 1}
              </Box>
            </ButtonBase>
          );
        })}
      </Box>
      <Box
        ref={details}
        aria-live="polite"
        sx={{ mt: 2, p: 2, bgcolor: "background.default", borderRadius: 2 }}
      >
        <Typography sx={{ fontWeight: 700, overflowWrap: "anywhere" }}>
          #{selected + 1} · {active.name} · {duration(active.months)}
        </Typography>
        <Typography variant="body2" color="text.secondary" sx={{ my: 1 }}>
          {active.estimated ? "Estimated from résumé" : "Employment dates"} ·{" "}
          {active.evidence.join(" · ")}
        </Typography>
        <Button
          size="small"
          href={"/api/resume?id=" + active.id}
          target="_blank"
          rel="noopener noreferrer"
        >
          Open résumé
        </Button>
      </Box>
      {matches.length > 5 && (
        <Box sx={{ mt: 2 }}>
          <Typography sx={{ fontWeight: 700 }}>All matches</Typography>
          {matches.map((cv, i) => (
            <ButtonBase
              key={cv.id}
              onClick={() => {
                setSelected(i);
                details.current?.scrollIntoView({ block: "nearest" });
              }}
              aria-pressed={selected === i}
              sx={{
                width: "100%",
                textAlign: "left",
                gap: 2,
                p: 1.5,
                borderBottom: 1,
                borderColor: "divider",
                bgcolor: i === selected ? "action.selected" : undefined,
              }}
            >
              <Typography color="text.secondary">#{i + 1}</Typography>
              <Typography sx={{ flex: 1, overflowWrap: "anywhere" }}>
                {cv.name}
              </Typography>
              <Typography>{duration(cv.months)}</Typography>
            </ButtonBase>
          ))}
        </Box>
      )}
    </Box>
  );
}

type Ranking = {
  matches: Match[];
  minimum: number;
  below: Match[];
  unknown: { id: string; name: string; reason: string }[];
};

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
  const [prompt, setPrompt] = useState(
    "Rank candidates with 2+ years of employment",
  );
  const [results, setResults] = useState<Ranking>();
  const [progress, setProgress] = useState<number>();
  const [error, setError] = useState("");
  const cache = useRef(new Map<string, Experience>());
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
    const pending = files.filter((c) => !cache.current.has(c.id));
    const problems = new Map<string, string>();
    setProgress(files.length - pending.length);
    try {
      let minimum = 0;
      for (let i = 0; i === 0 || i < pending.length; i += 4) {
        const ids = pending.slice(i, i + 4).map((c) => c.id);
        const data = await requestJson<{
          criteria?: Minimum;
          rows: Assessment[];
        }>("/api/resume/rank", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ ids, prompt: i === 0 ? prompt : undefined }),
        });
        if (token !== run.current) return;
        if (i === 0) minimum = data.criteria!.minimum;
        for (const row of data.rows) {
          if ("experience" in row) cache.current.set(row.id, row.experience);
          else problems.set(row.id, row.problem);
        }
        setProgress(files.length - pending.length + i + ids.length);
      }
      const matches: Match[] = [],
        below: Match[] = [],
        unknown: Ranking["unknown"] = [];
      for (const c of files) {
        const id = c.id,
          name = c.firstName + " " + c.lastName;
        const entry = cache.current.get(id);
        if (!entry)
          unknown.push({ id, name, reason: problems.get(id) ?? "Unavailable" });
        else
          (entry.months >= minimum ? matches : below).push({
            ...entry,
            id,
            name,
          });
      }
      matches.sort(
        (a, b) => b.months - a.months || a.name.localeCompare(b.name),
      );
      setResults({ matches, minimum, below, unknown });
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
      aria-labelledby="rank-title"
    >
      <DialogTitle
        id="rank-title"
        sx={{ display: "flex", alignItems: "center" }}
      >
        Résumé ranking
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
              <Typography component="h3" variant="h2" id="ranking-question">
                What do you want to look for?
              </Typography>
              <Typography color="text.secondary">
                {files.length} résumés attached across {candidates.length}{" "}
                candidates matching your current filters.
              </Typography>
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
                helperText="Ask for a minimum amount of total work experience in years or months. Results show the longest experience first."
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
          ) : (
            <>
              <Typography component="h3" variant="h2">
                {results.matches.length}{" "}
                {results.matches.length === 1 ? "match" : "matches"} ·{" "}
                {duration(results.minimum)} minimum
              </Typography>
              <Typography
                color="text.secondary"
                sx={{ mt: 1, overflowWrap: "anywhere" }}
              >
                {prompt}
              </Typography>
              {results.matches.length ? (
                <ExperienceChart matches={results.matches} />
              ) : (
                <Alert severity="info" sx={{ mt: 2 }}>
                  No readable résumé met this minimum.
                </Alert>
              )}
              <Typography variant="body2" color="text.secondary" sx={{ my: 2 }}>
                Overlapping jobs count once. Year-only dates and stated totals
                are estimates. Check the original résumé before making a
                decision.
              </Typography>
              {!!results.unknown.length && (
                <details>
                  <summary>Needs review ({results.unknown.length})</summary>
                  {results.unknown.map((c) => (
                    <Typography key={c.id} sx={{ my: 1 }}>
                      <a
                        href={"/api/resume?id=" + c.id}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {c.name}
                      </a>{" "}
                      · {c.reason}
                    </Typography>
                  ))}
                </details>
              )}
              {!!results.below.length && (
                <details>
                  <summary>Below minimum ({results.below.length})</summary>
                  {results.below.map((c) => (
                    <Typography key={c.id} sx={{ my: 1 }}>
                      <a
                        href={"/api/resume?id=" + c.id}
                        target="_blank"
                        rel="noopener noreferrer"
                      >
                        {c.name}
                      </a>{" "}
                      · {duration(c.months)} · {c.evidence.join(", ")}
                    </Typography>
                  ))}
                </details>
              )}
              <Typography variant="body2" color="text.secondary" sx={{ mt: 1 }}>
                {candidates.length - files.length} without a résumé
              </Typography>
            </>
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
