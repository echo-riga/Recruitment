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
const suggestions = [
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
  const [age, setAge] = useState("");
  const [years, setYears] = useState("");
  const [keywords, setKeywords] = useState("");
  const [results, setResults] = useState(false);
  const terms = [
    ...new Set(
      keywords
        .toLowerCase()
        .split(",")
        .map((s) => s.trim())
        .filter(Boolean),
    ),
  ];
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
        ...terms.map((term) => ({ label: term, match: text.includes(term) })),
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
          if (total) setResults(true);
        }}
      >
        <DialogContent dividers key={String(results)}>
          <Typography component="h3" variant="h2">
            {results ? "Ranked sample résumés" : "What should we look for?"}
          </Typography>
          <Typography color="text.secondary" sx={{ mt: 1, mb: 3 }}>
            {results
              ? "Each match earns one point. Ties are sorted by name. Expand a résumé to see the evidence."
              : "Choose one or more criteria to try with six fictional résumés. Your candidate records and filters stay unchanged."}
          </Typography>
          {!results ? (
            <Stack spacing={3}>
              <Stack direction={{ xs: "column", sm: "row" }} spacing={2}>
                <TextField
                  label="Minimum age"
                  type="number"
                  value={age}
                  placeholder="19"
                  onChange={(e) => setAge(e.target.value)}
                  slotProps={{
                    htmlInput: { min: 18, max: 100 },
                    inputLabel: { shrink: true },
                  }}
                />
                <TextField
                  label="Minimum years of experience"
                  type="number"
                  value={years}
                  placeholder="2"
                  onChange={(e) => setYears(e.target.value)}
                  slotProps={{
                    htmlInput: { min: 0, max: 80, step: 0.5 },
                    inputLabel: { shrink: true },
                  }}
                />
              </Stack>
              <Box>
                <TextField
                  label="Skills, roles or qualifications"
                  value={keywords}
                  onChange={(e) => setKeywords(e.target.value)}
                  helperText="Separate keywords with commas. Each keyword counts as one criterion."
                  slotProps={{ htmlInput: { maxLength: 160 } }}
                />
                <Stack direction="row" sx={{ flexWrap: "wrap", gap: 1, mt: 2 }}>
                  {suggestions.map((label) => {
                    const term = label.toLowerCase(),
                      active = terms.includes(term);
                    return (
                      <Chip
                        key={label}
                        label={label}
                        variant={active ? "filled" : "outlined"}
                        color={active ? "primary" : "default"}
                        aria-pressed={active}
                        onClick={() =>
                          setKeywords(
                            (active
                              ? terms.filter((t) => t !== term)
                              : [...terms, term]
                            ).join(", "),
                          )
                        }
                      />
                    );
                  })}
                </Stack>
              </Box>
            </Stack>
          ) : (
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
                        color={cv.score === total ? "success" : "default"}
                        label={cv.score + " of " + total + " matched"}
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
          )}
        </DialogContent>
        <DialogActions>
          <Button
            type="button"
            startIcon={<ArrowLeft />}
            onClick={back}
            sx={{ mr: "auto" }}
          >
            {results ? "Edit criteria" : "Back to filters"}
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
              disabled={!total}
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
