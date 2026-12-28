"use client";
import { useState } from "react";
import { requestJson } from "@/lib/request";
import {
  welcomeGreeting,
  starters,
  type FacebookPage,
} from "@/lib/messenger-welcome";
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
function MessengerWelcome({
  disabled,
  kind,
}: {
  disabled: boolean;
  kind: FacebookPage;
}) {
  const welcomeQuestions = starters[kind];
  const [saving, setSaving] = useState<"GET" | "POST">();
  const [result, setResult] = useState<{
    severity: "success" | "warning" | "error";
    message: string;
  }>();
  async function verify(method: "GET" | "POST") {
    setSaving(method);
    setResult(undefined);
    try {
      const status = await requestJson<{ ok: boolean; message: string }>(
        "/api/facebook/welcome?page=" + kind,
        { method },
      );
      setResult({
        severity: status.ok ? "success" : "warning",
        message: status.message,
      });
    } catch (e) {
      setResult({
        severity: "error",
        message:
          e instanceof Error
            ? e.message
            : "Could not verify the welcome screen.",
      });
    } finally {
      setSaving(undefined);
    }
  }
  return (
    <Box sx={{ mt: 2 }}>
      <Typography sx={{ fontWeight: 600 }}>Messenger welcome screen</Typography>
      <Typography variant="body2" color="text.secondary">
        Replace the default greeting and questions for first-time visitors.
      </Typography>
      <Box sx={{ my: 2, p: 2, borderRadius: 2, bgcolor: "background.default" }}>
        <Typography sx={{ mb: 1 }}>{welcomeGreeting[kind]}</Typography>
        {welcomeQuestions.map(({ question }) => (
          <Typography
            key={question}
            color="primary"
            variant="body2"
            sx={{ mt: 0.5 }}
          >
            {question}
          </Typography>
        ))}
      </Box>
      <Button
        variant="outlined"
        onClick={() => verify("POST")}
        disabled={disabled || !!saving}
      >
        {saving === "POST" ? "Publishing…" : "Publish welcome screen"}
      </Button>
      <Button disabled={!!saving} onClick={() => verify("GET")}>
        {saving === "GET" ? "Checking…" : "Check status"}
      </Button>
      {result && (
        <Alert severity={result.severity} sx={{ mt: 1 }}>
          {result.message}
        </Alert>
      )}
    </Box>
  );
}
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
          {data.demo && "No messages are being read or sent. "}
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
            {
              key: "facebook",
              label: "Facebook Page automation · Recruitment",
            },
            {
              key: "inquiry",
              label: "Facebook Page automation · Insurance plans",
            },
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
                        : (
                              channel.key === "facebook"
                                ? data.facebookConfigured
                                : data.inquiryConfigured
                            )
                          ? "Credentials configured"
                          : "Not connected"
                    }
                    sx={{ mt: 1 }}
                  />
                </Box>
              }
            />
            {channel.key !== "gmail" &&
              (channel.key === "facebook"
                ? data.facebookConfigured
                : data.inquiryConfigured) && (
                <MessengerWelcome
                  kind={channel.key}
                  disabled={
                    data.busy ||
                    !data.settings.enabled ||
                    !data.settings[channel.key]
                  }
                />
              )}
          </Box>
        ))}
      </Paper>
    </Box>
  );
}
