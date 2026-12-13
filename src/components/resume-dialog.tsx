"use client";
import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Typography,
} from "@mui/material";
import { Upload, Download } from "lucide-react";
import type { Candidate } from "@/lib/model";
import type { useRecruitment } from "./use-recruitment";

export default function ResumeDialog({
  candidate,
  data,
  onClose,
}: {
  candidate: Candidate;
  data: ReturnType<typeof useRecruitment>;
  onClose: () => void;
}) {
  const [file, setFile] = useState<File>(),
    [removing, setRemoving] = useState(false);
  const ext = data.resumes[candidate.id];
  const url = "/api/resume?id=" + candidate.id;
  return (
    <Dialog
      open
      maxWidth="sm"
      aria-labelledby="resume-title"
      onClose={() => {
        if (!data.busy) onClose();
      }}
    >
      <DialogTitle id="resume-title">CV / Résumé</DialogTitle>
      <DialogContent dividers>
        <Typography variant="h2" sx={{ mb: 2, overflowWrap: "anywhere" }}>
          {candidate.firstName} {candidate.lastName}
        </Typography>
        {removing ? (
          <Typography>
            Remove this résumé permanently? The candidate record will stay in
            the directory.
          </Typography>
        ) : (
          <>
            {ext && (
              <Box sx={{ display: "flex", gap: 2, flexWrap: "wrap", mb: 2 }}>
                {ext === "pdf" && (
                  <Button
                    variant="contained"
                    href={url}
                    target="_blank"
                    rel="noopener"
                  >
                    View PDF
                  </Button>
                )}
                <Button href={url + "&download=1"} startIcon={<Download />}>
                  Download {ext.toUpperCase()}
                </Button>
              </Box>
            )}
            {data.storageReady ? (
              <>
                <Button
                  component="label"
                  disabled={data.busy}
                  variant="outlined"
                  startIcon={<Upload />}
                >
                  {file
                    ? "Choose another file"
                    : ext
                      ? "Replace résumé"
                      : "Choose résumé"}
                  <input
                    hidden
                    type="file"
                    aria-label="Choose résumé file"
                    accept=".pdf,.docx"
                    disabled={data.busy}
                    onChange={(e) => {
                      if (e.target.files?.[0]) setFile(e.target.files[0]);
                      data.setError("");
                      e.target.value = "";
                    }}
                  />
                </Button>
                <Typography color="text.secondary" sx={{ mt: 1 }}>
                  PDF or DOCX, up to 5 MB
                </Typography>
                {file && (
                  <Typography sx={{ mt: 2, overflowWrap: "anywhere" }}>
                    {file.name}
                  </Typography>
                )}
              </>
            ) : (
              <Alert severity="info">
                {data.mode === "demo"
                  ? "Résumé uploads require a signed-in workspace."
                  : "Connect a private Vercel Blob store to enable résumé uploads."}
              </Alert>
            )}
          </>
        )}
        {data.error && (
          <Alert severity="error" sx={{ mt: 2 }}>
            {data.error}
          </Alert>
        )}
      </DialogContent>
      <DialogActions>
        {ext && !file && !removing && data.storageReady && (
          <Button
            color="error"
            sx={{ mr: "auto" }}
            onClick={() => setRemoving(true)}
          >
            Remove
          </Button>
        )}
        <Button disabled={data.busy} onClick={onClose}>
          {file || removing ? "Cancel" : "Close"}
        </Button>
        {(file || removing) && (
          <Button
            variant="contained"
            color={removing ? "error" : "primary"}
            loading={data.busy}
            onClick={async () => {
              if (await data.changeResume(candidate.id, file)) onClose();
            }}
          >
            {removing
              ? "Remove résumé"
              : ext
                ? "Confirm replacement"
                : "Upload résumé"}
          </Button>
        )}
      </DialogActions>
    </Dialog>
  );
}
