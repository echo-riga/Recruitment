"use client";
import { Box, CircularProgress, Stack, Typography } from "@mui/material";
export function LoadingState({ label }: { label: string }) {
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
        <Typography>{label}</Typography>
      </Stack>
    </Box>
  );
}
