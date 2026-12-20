"use client";
import {
  Alert,
  Button,
  Box,
  Chip,
  CircularProgress,
  FormControlLabel,
  Paper,
  Switch,
  Typography,
} from "@mui/material";
import { useAgency } from "./use-agency";
import { LoadingState } from "./loading-feedback";
export default function SettingsPage({
  data,
}: {
  data: ReturnType<typeof useAgency>;
}) {
  if (data.loading) return <LoadingState label="Loading settings…" />;
  if (data.loadFailed)
    return (
      <Alert
        severity="error"
        action={<Button onClick={data.retry}>Retry loading</Button>}
      >
        {data.error}
      </Alert>
    );
  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto" }}>
      <Paper variant="outlined" sx={{ maxWidth: 900, p: 3 }}>
        <Box
          sx={{
            display: "flex",
            alignItems: "center",
            justifyContent: "space-between",
            mb: 2,
            gap: 2,
          }}
        >
          <Typography component="h2" variant="h2">
            Automation
          </Typography>
          {data.busy && (
            <Box
              role="status"
              sx={{ display: "flex", gap: 1, alignItems: "center" }}
            >
              <CircularProgress size={18} aria-label="Saving settings" />
              <Typography color="text.secondary">Saving…</Typography>
            </Box>
          )}
        </Box>
        <Alert severity="info" sx={{ mb: 3 }}>
          Turn on Allow automations and each channel you want to use. Facebook
          requires a Page subscription in Meta. Gmail requires the Google Apps
          Script in the project setup guide. Once installed, it sends replies
          automatically when both Allow automations and Gmail automation are on.
        </Alert>
        {data.error && (
          <Alert severity="error" sx={{ mb: 2 }}>
            {data.error}
          </Alert>
        )}
        <FormControlLabel
          sx={{
            m: 0,
            width: "100%",
            display: "flex",
            justifyContent: "space-between",
          }}
          labelPlacement="start"
          control={
            <Switch
              checked={data.settings.enabled}
              disabled={data.busy}
              onChange={(_, checked) =>
                void data.saveSettings({ ...data.settings, enabled: checked })
              }
            />
          }
          label={
            <Box>
              <Typography sx={{ fontWeight: 600 }}>
                Allow automations
              </Typography>
              <Typography color="text.secondary">
                Turn off to pause all channels.
              </Typography>
            </Box>
          }
        />
        {(
          [
            { key: "gmail", label: "Gmail automation" },
            { key: "facebook", label: "Facebook Page automation" },
          ] as const
        ).map((channel) => (
          <Box
            key={channel.key}
            sx={{
              borderTop: "1px solid",
              borderColor: "divider",
              mt: 3,
              pt: 3,
            }}
          >
            <FormControlLabel
              sx={{
                m: 0,
                width: "100%",
                display: "flex",
                justifyContent: "space-between",
              }}
              labelPlacement="start"
              control={
                <Switch
                  checked={data.settings[channel.key]}
                  disabled={data.busy || !data.settings.enabled}
                  onChange={(_, checked) =>
                    void data.saveSettings({
                      ...data.settings,
                      [channel.key]: checked,
                    })
                  }
                />
              }
              label={
                <Box>
                  <Typography sx={{ fontWeight: 600 }}>
                    {channel.label}
                  </Typography>
                  <Chip
                    variant="outlined"
                    label={
                      channel.key === "gmail"
                        ? data.gmailConfigured
                          ? "Server ready · verify Apps Script"
                          : "Server setup required"
                        : data.facebookConfigured
                          ? "Credentials configured"
                          : "Not connected"
                    }
                    sx={{ mt: 1 }}
                  />
                </Box>
              }
            />
          </Box>
        ))}
      </Paper>
    </Box>
  );
}
