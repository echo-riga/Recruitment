"use client";
import { useEffect, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  IconButton,
  CircularProgress,
  Typography,
} from "@mui/material";
import {
  Upload,
  Download,
  FileText,
  Trash2,
  X,
  ExternalLink,
} from "lucide-react";
import type { Candidate } from "@/lib/model";
import type { useRecruitment } from "./use-recruitment";

function PdfPreview({ url }: { url: string }) {
  const [src, setSrc] = useState<string>();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    let objectUrl: string | undefined;
    async function load() {
      try {
        const response = await fetch(url, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (
          !response.ok ||
          response.headers.get("content-type") !== "application/pdf"
        )
          throw new Error();
        const pdf = await response.blob();
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(pdf);
        setSrc(objectUrl);
      } catch {
        if (!controller.signal.aborted) setFailed(true);
      }
    }
    void load();
    return () => {
      controller.abort();
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [url]);
  if (failed)
    return (
      <Alert severity="warning">
        Preview unavailable. Try downloading the PDF.
      </Alert>
    );
  return (
    <Box
      sx={{
        height: "min(62dvh, 850px)",
        display: "grid",
        placeItems: "center",
        bgcolor: "background.default",
      }}
    >
      {src ? (
        <iframe
          title="Résumé preview"
          src={src + "#toolbar=0&view=FitH"}
          style={{ width: "100%", height: "100%", border: 0 }}
        />
      ) : (
        <CircularProgress aria-label="Loading résumé" />
      )}
    </Box>
  );
}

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
  const viewing = !!ext && !file && !removing;
  const preview = viewing && ext === "pdf";
  const picker = (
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
  );
  return (
    <Dialog
      open
      maxWidth={preview ? "md" : "sm"}
      aria-labelledby="resume-title"
      onClose={() => {
        if (!data.busy) onClose();
      }}
    >
      <DialogTitle
        id="resume-title"
        sx={{
          display: "flex",
          alignItems: "center",
          gap: 2,
          py: 2,
          pr: 8,
          flexWrap: "wrap",
        }}
      >
        <Box
          component="span"
          sx={{
            display: "flex",
            alignItems: "center",
            gap: 1.5,
            flex: "1 1 210px",
          }}
        >
          <Box
            component="span"
            sx={{
              display: "grid",
              placeItems: "center",
              color: "primary.main",
              bgcolor: "#fff2f4",
              width: 48,
              height: 48,
              borderRadius: 1,
              flexShrink: 0,
            }}
          >
            <FileText />
          </Box>
          <Box component="span" sx={{ overflowWrap: "anywhere" }}>
            {candidate.firstName} {candidate.lastName}
            <Typography
              component="span"
              sx={{
                display: "block",
                fontSize: "1rem",
                color: "text.secondary",
              }}
            >
              {removing
                ? "Remove résumé"
                : file
                  ? "Review upload"
                  : viewing
                    ? "Résumé · " + ext.toUpperCase()
                    : "Upload résumé"}
            </Typography>
          </Box>
        </Box>
        {preview && (
          <Button
            href={url}
            target="_blank"
            rel="noopener"
            startIcon={<ExternalLink />}
            sx={{ px: 1 }}
          >
            Open PDF
          </Button>
        )}
        <IconButton
          aria-label="Close résumé"
          disabled={data.busy}
          onClick={onClose}
          sx={{ position: "absolute", right: 10, top: 16 }}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ p: preview ? 0 : 3, borderBottom: 0 }}>
        {removing ? (
          <Typography>
            Remove this résumé permanently? The candidate record will stay in
            the directory.
          </Typography>
        ) : (
          <>
            {preview ? (
              <PdfPreview url={url} />
            ) : viewing ? (
              <Typography>Download this résumé to open it in Word.</Typography>
            ) : data.storageReady ? (
              <>
                <Button
                  component="label"
                  disabled={data.busy}
                  variant={file ? "outlined" : "contained"}
                  startIcon={<Upload />}
                >
                  {file ? "Choose another file" : "Choose résumé"}
                  {picker}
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
      <DialogActions disableSpacing sx={{ py: 2 }}>
        {viewing && data.storageReady && (
          <>
            <Button
              startIcon={<Trash2 />}
              color="error"
              sx={{ mr: "auto" }}
              onClick={() => setRemoving(true)}
            >
              Remove
            </Button>
            <Button component="label" startIcon={<Upload />}>
              Replace
              {picker}
            </Button>
          </>
        )}
        {viewing ? (
          <Button
            variant="contained"
            href={url + "&download=1"}
            startIcon={<Download />}
          >
            Download {ext.toUpperCase()}
          </Button>
        ) : (
          <Button disabled={data.busy} onClick={onClose}>
            {file || removing ? "Cancel" : "Close"}
          </Button>
        )}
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
