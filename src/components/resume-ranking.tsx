"use client";

import { useState } from "react";
import {
  Box,
  Button,
  Chip,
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

// Fictional CV summaries for the preview only. No applicant data is passed in.
const examples = [
  {
    name: "Mara Diaz",
    years: 3,
    role: "Sales associate",
    degree: "BS Business Administration",
    summary:
      "Managed client accounts, tracked sales in Excel and trained new hires in customer service.",
  },
  {
    name: "Leo Reyes",
    years: 6,
    role: "Credit analyst",
    degree: "BS Accountancy",
    summary:
      "Reviewed loan applications and prepared financial reports using Excel and SQL.",
  },
  {
    name: "Nina Lim",
    years: 1,
    role: "Retail assistant",
    degree: "AB Communication student",
    summary:
      "Handled customer service requests and processed sales at a retail store.",
  },
  {
    name: "Paolo Cruz",
    years: 4,
    role: "Account executive",
    degree: "BS Marketing",
    summary:
      "Led sales presentations, managed a CRM pipeline and coordinated client onboarding.",
  },
  {
    name: "Sofia Ramos",
    years: 0,
    role: "Student volunteer",
    degree: "BS Information Technology student",
    summary: "Organized campus events and tracked registrations with Excel.",
  },
  {
    name: "Gio Tan",
    years: 2,
    role: "Customer service specialist",
    degree: "BS Psychology",
    summary:
      "Resolved support cases, recorded calls in a CRM and coached new staff.",
  },
  {
    name: "Iris Yu",
    years: 5,
    role: "Branch supervisor",
    degree: "BS Management",
    summary: "Led a team of six advisors and managed daily branch operations.",
  },
];

function ExperienceChart({ prompt }: { prompt: string }) {
  const [selected, setSelected] = useState(0);
  const minimum = Number(
    prompt.match(/\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/i)?.[1] ?? 0,
  );
  const ranked = examples
    .filter((cv) => cv.years >= minimum)
    .sort((a, b) => b.years - a.years);
  const center = Math.floor(ranked.length / 2) + 1;
  const active = ranked[selected];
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
      <Typography
        color="text.secondary"
        sx={{ overflowWrap: "anywhere", whiteSpace: "pre-wrap" }}
      >
        {prompt}
      </Typography>
      {!active ? (
        <Typography sx={{ mt: 3 }}>
          No sample résumé meets this experience minimum.
        </Typography>
      ) : (
        <>
          <Box
            role="group"
            aria-label="Years of experience"
            sx={{
              display: "grid",
              gridTemplateColumns:
                "repeat(" + (2 * center - 1) + ",minmax(0,1fr))",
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
                  key={cv.name}
                  onClick={() => setSelected(i)}
                  aria-pressed={selected === i}
                  aria-label={
                    "Rank " +
                    (i + 1) +
                    ", " +
                    cv.name +
                    ", " +
                    cv.years +
                    " years"
                  }
                  sx={{
                    "--bar-height": `calc(38px + ${cv.years / ranked[0].years} * clamp(88px, 19vh, 180px))`,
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
                    {cv.years} {cv.years === 1 ? "yr" : "yrs"}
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
                      boxShadow:
                        selected === i ? "inset 0 -5px 0 #f9c76c" : "none",
                    }}
                  >
                    #{i + 1}
                  </Box>
                </ButtonBase>
              );
            })}
          </Box>
          <Box
            aria-live="polite"
            sx={{ mt: 2, p: 2, bgcolor: "background.default", borderRadius: 2 }}
          >
            <Typography sx={{ fontWeight: 700 }}>
              {active.name} · {active.role}
            </Typography>
            <Typography color="text.secondary">{active.degree}</Typography>
            <Typography sx={{ mt: 1 }}>{active.summary}</Typography>
          </Box>
        </>
      )}
    </Box>
  );
}

export default function ResumeRanking({
  onBack,
  onClose,
}: {
  onBack: () => void;
  onClose: () => void;
}) {
  const [prompt, setPrompt] = useState("2 years minimum exp");
  const [results, setResults] = useState(false);
  const back = results ? () => setResults(false) : onBack;
  return (
    <Dialog open onClose={onClose} aria-labelledby="rank-title">
      <DialogTitle
        id="rank-title"
        sx={{ display: "flex", alignItems: "center", gap: 1, flexWrap: "wrap" }}
      >
        Résumé ranking
        <Chip size="small" label="Prototype" />
        <IconButton
          aria-label="Close ranking"
          onClick={onClose}
          sx={{ ml: "auto" }}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <Box
        component="form"
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        onSubmit={(e) => {
          e.preventDefault();
          if (prompt.trim()) setResults(true);
        }}
      >
        <DialogContent dividers key={String(results)}>
          <Typography
            component="h3"
            id="ranking-question"
            variant="h2"
            sx={{ mb: 2 }}
          >
            {results
              ? "Ranked sample résumés"
              : "What do you want to look for?"}
          </Typography>
          {!results ? (
            <TextField
              autoFocus
              multiline
              minRows={5}
              maxRows={10}
              slotProps={{
                htmlInput: { "aria-labelledby": "ranking-question" },
              }}
              placeholder="Describe what you want to look for..."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              helperText="This preview ranks fictional candidates by years of experience."
            />
          ) : (
            <ExperienceChart prompt={prompt} />
          )}
        </DialogContent>
        <DialogActions>
          <Button
            type="button"
            startIcon={<ArrowLeft />}
            onClick={back}
            sx={{ mr: "auto" }}
          >
            {results ? "Edit prompt" : "Back to filters"}
          </Button>
          {results ? (
            <Button
              key="done"
              variant="contained"
              type="button"
              onClick={onBack}
            >
              Back to filters
            </Button>
          ) : (
            <Button
              key="rank"
              type="submit"
              variant="contained"
              disabled={!prompt.trim()}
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
