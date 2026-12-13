"use client";
import { useId } from "react";
import {
  Box,
  CircularProgress,
  Dialog,
  DialogContent,
  Stack,
  Typography,
} from "@mui/material";
export function LoadingState({
  label,
  labelId,
}: {
  label: string;
  labelId?: string;
}) {
  return (
    <Box
      role="status"
      aria-live="polite"
      aria-busy="true"
      sx={{
        display: "flex",
        flex: 1,
        minHeight: 160,
        alignItems: "center",
        justifyContent: "center",
        p: 3,
      }}
    >
      <Stack spacing={2} sx={{ alignItems: "center" }}>
        <CircularProgress aria-label={label} />
        <Typography id={labelId}>{label}</Typography>
      </Stack>
    </Box>
  );
}
/** A modal progress message also prevents duplicate submissions while a request is pending. */
export function BusyOverlay({ label }: { label: string }) {
  const labelId = useId();
  return (
    <Dialog
      open={!!label}
      onClose={() => {}}
      maxWidth="xs"
      aria-labelledby={labelId}
      sx={{ zIndex: (theme) => theme.zIndex.modal + 10 }}
    >
      <DialogContent sx={{ py: 4 }}>
        <LoadingState label={label} labelId={labelId} />
        <Typography color="text.secondary" sx={{ textAlign: "center" }}>
          Please wait.
        </Typography>
      </DialogContent>
    </Dialog>
  );
}
