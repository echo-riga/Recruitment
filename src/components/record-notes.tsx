"use client";
import { useState } from "react";
import {
  Alert,
  Box,
  Button,
  ButtonBase,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  TableCell,
  TextField,
  Typography,
} from "@mui/material";
import { Pencil } from "lucide-react";

type Props = {
  inline?: boolean;
  name: string;
  notes: string;
  busy: boolean;
  error: string;
  clearError: () => void;
  save: (notes: string) => Promise<boolean>;
};
export default function RecordNotes({
  inline = false,
  name,
  notes,
  busy,
  error,
  clearError,
  save,
}: Props) {
  const [draft, setDraft] = useState<string | null>(null);
  const submit = async () => {
    if (!busy && draft !== null && draft !== notes && (await save(draft)))
      setDraft(null);
  };
  const preview = notes.replace(/\s+/g, " ").trim();
  const close = () => {
    if (!busy) {
      setDraft(null);
      clearError();
    }
  };
  const Wrapper = inline ? Box : TableCell;
  return (
    <Wrapper onClick={(e) => e.stopPropagation()}>
      <ButtonBase
        aria-label={"Edit notes for " + name}
        disabled={busy}
        onClick={() => {
          clearError();
          setDraft(notes);
        }}
        sx={{
          width: "100%",
          minHeight: 32,
          gap: 0.75,
          px: 0.5,
          justifyContent: "space-between",
          textAlign: "left",
          fontSize: 14,
          borderRadius: 1,
          color: preview ? "text.primary" : "primary.main",
          "&:hover,&:focus-visible": { bgcolor: "action.hover" },
          "&:focus-visible": {
            outline: "2px solid",
            outlineColor: "primary.main",
          },
        }}
      >
        <Box
          component="span"
          sx={{
            minWidth: 0,
            overflow: "hidden",
            textOverflow: "ellipsis",
            whiteSpace: "nowrap",
          }}
        >
          {preview || "Add note"}
        </Box>
        <Pencil
          size={15}
          color="#b52236"
          style={{ flexShrink: 0 }}
          aria-hidden
        />
      </ButtonBase>
      {draft !== null && (
        <Dialog
          open
          maxWidth="sm"
          onClose={close}
          aria-label={"Edit notes for " + name}
        >
          <DialogTitle>
            Edit notes
            <Typography
              component="span"
              sx={{
                display: "block",
                fontSize: 16,
                color: "text.secondary",
                overflowWrap: "anywhere",
              }}
            >
              {name}
            </Typography>
          </DialogTitle>
          <DialogContent dividers>
            <TextField
              autoFocus
              multiline
              label="Notes"
              minRows={4}
              maxRows={10}
              disabled={busy}
              value={draft}
              slotProps={{ htmlInput: { maxLength: 5000 } }}
              helperText={draft.length + " / 5,000"}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
                  e.preventDefault();
                  void submit();
                }
              }}
            />
            {error && (
              <Alert severity="error" sx={{ mt: 1 }}>
                {error}
              </Alert>
            )}
          </DialogContent>
          <DialogActions>
            <Button disabled={busy} onClick={close}>
              Cancel
            </Button>
            <Button
              variant="contained"
              disabled={draft === notes}
              loading={busy}
              onClick={submit}
            >
              Save notes
            </Button>
          </DialogActions>
        </Dialog>
      )}
    </Wrapper>
  );
}
