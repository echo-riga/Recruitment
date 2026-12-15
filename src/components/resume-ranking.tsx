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
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { ArrowLeft, Check, ListOrdered, Minus, X } from "lucide-react";

// Fictional CV summaries for the preview only. No applicant data is passed in.
const examples = [
  {
    name: "Mara Diaz",
    age: 24,
    years: 3,
    role: "Sales associate",
    degree: "BS Business Administration",
    summary:
      "Managed client accounts, tracked sales in Excel and trained new hires in customer service.",
  },
  {
    name: "Leo Reyes",
    age: 29,
    years: 6,
    role: "Credit analyst",
    degree: "BS Accountancy",
    summary:
      "Reviewed loan applications and prepared financial reports using Excel and SQL.",
  },
  {
    name: "Nina Lim",
    age: 19,
    years: 1,
    role: "Retail assistant",
    degree: "AB Communication student",
    summary:
      "Handled customer service requests and processed sales at a retail store.",
  },
  {
    name: "Paolo Cruz",
    age: 26,
    years: 4,
    role: "Account executive",
    degree: "BS Marketing",
    summary:
      "Led sales presentations, managed a CRM pipeline and coordinated client onboarding.",
  },
  {
    name: "Sofia Ramos",
    age: 18,
    years: 0,
    role: "Student volunteer",
    degree: "BS Information Technology student",
    summary: "Organized campus events and tracked registrations with Excel.",
  },
  {
    name: "Gio Tan",
    age: 22,
    years: 2,
    role: "Customer service specialist",
    degree: "BS Psychology",
    summary:
      "Resolved support cases, recorded calls in a CRM and coached new staff.",
  },
];
const sampleTerms = [
  "SQL",
  "Marketing",
  "Psychology",
  "Retail",
  "Credit analyst",
  "Information technology",
  "Financial reports",
  "Communication",
  "Sales",
  "Customer service",
  "Excel",
  "CRM",
  "Accountancy",
];

export default function ResumeRanking({
  onBack,
  onClose,
}: {
  onBack: () => void;
  onClose: () => void;
}) {
  const [prompt, setPrompt] = useState("");
  const [results, setResults] = useState(false);
  // Local preview only. A future ranking service can take the full prompt.
  const query = prompt.toLowerCase();
  const age = query.match(/\baged?\s*(?:at least\s*)?[+:]?\s*(\d{2})\b/)?.[1];
  const years = query
    .replace(/\b\d+\+?\s*years? old\b/g, "")
    .match(/\b(\d+(?:\.\d+)?)\+?\s*(?:years?|yrs?)\b/)?.[1];
  const terms = sampleTerms.filter((term) =>
    query.includes(term.toLowerCase()),
  );
  const ranked = examples
    .map((cv) => {
      const text = [cv.role, cv.degree, cv.summary].join(" ").toLowerCase();
      const checks = [
        ...(age
          ? [{ label: "Age " + age + "+", match: cv.age >= Number(age) }]
          : []),
        ...(years
          ? [{ label: years + "+ years", match: cv.years >= Number(years) }]
          : []),
        ...terms.map((term) => ({
          label: term,
          match: text.includes(term.toLowerCase()),
        })),
      ];
      return { ...cv, checks, score: checks.filter((c) => c.match).length };
    })
    .sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  const total = ranked[0].checks.length;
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
              placeholder="Find candidates with at least 2 years of sales experience. Prioritize customer service and Excel skills."
              value={prompt}
              onChange={(e) => setPrompt(e.target.value)}
              helperText="This preview matches keywords and minimums against six fictional résumés. AI is not connected yet."
            />
          ) : (
            <>
              <Typography
                sx={{
                  bgcolor: "background.default",
                  p: 2,
                  borderRadius: 2,
                  whiteSpace: "pre-wrap",
                  overflowWrap: "anywhere",
                }}
              >
                {prompt}
              </Typography>
              <Typography color="text.secondary" sx={{ my: 2 }}>
                {total
                  ? "Each matched criterion earns one point. Expand a résumé to see the details."
                  : "No criteria recognized in this preview. Showing all samples alphabetically. Try a skill like Excel or a minimum like 2 years."}
              </Typography>
              <Stack
                component="ol"
                spacing={1.5}
                sx={{ listStyle: "none", p: 0, m: 0 }}
              >
                {ranked.map((cv, i) => (
                  <Box
                    component="li"
                    key={cv.name}
                    sx={{
                      border: "1px solid",
                      borderColor: "divider",
                      borderRadius: 2,
                      p: 2,
                    }}
                  >
                    <Box component="details">
                      <Box component="summary" sx={{ cursor: "pointer" }}>
                        <Box component="span" sx={{ fontWeight: 700 }}>
                          #{i + 1} · {cv.name}
                        </Box>
                        <Chip
                          size="small"
                          sx={{ ml: 1 }}
                          color={
                            total && cv.score === total ? "success" : "default"
                          }
                          label={
                            !total
                              ? "Sample"
                              : cv.score + " of " + total + " matched"
                          }
                        />
                        <Typography color="text.secondary" sx={{ mt: 1 }}>
                          {cv.role} · Age {cv.age} · {cv.years}{" "}
                          {cv.years === 1 ? "year" : "years"} of experience
                        </Typography>
                      </Box>
                      <Typography sx={{ mt: 2, fontWeight: 600 }}>
                        {cv.degree}
                      </Typography>
                      <Typography>{cv.summary}</Typography>
                    </Box>
                    <Stack
                      direction="row"
                      sx={{ flexWrap: "wrap", gap: 1, mt: 1.5 }}
                    >
                      {cv.checks.map((c, j) => (
                        <Chip
                          key={j}
                          variant="outlined"
                          color={c.match ? "success" : "default"}
                          icon={
                            c.match ? <Check size={16} /> : <Minus size={16} />
                          }
                          label={c.label}
                          aria-label={
                            c.label + (c.match ? " matched" : " not matched")
                          }
                        />
                      ))}
                    </Stack>
                  </Box>
                ))}
              </Stack>
            </>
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
              startIcon={<ListOrdered />}
            >
              Rank résumés
            </Button>
          )}
        </DialogActions>
      </Box>
    </Dialog>
  );
}
