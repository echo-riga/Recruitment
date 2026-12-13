import { Box } from "@mui/material";
import { LoadingState } from "@/components/loading-feedback";
export default function Loading() {
  return (
    <Box sx={{ height: "100dvh", display: "flex" }}>
      <LoadingState label="Opening workspace…" />
    </Box>
  );
}
