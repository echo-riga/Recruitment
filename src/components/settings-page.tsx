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
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  Stack,
  CircularProgress,
  Paper,
  Switch,
  Typography,
} from "@mui/material";
import { AdminPoll } from "./gmail-poll";
import {
  Mail,
  BriefcaseBusiness,
  ShieldCheck,
  ChevronRight,
} from "lucide-react";
import { pageLabels } from "@/lib/messenger-welcome";
import { useAgency } from "./use-agency";
import { LoadingState } from "./loading-feedback";
function MessengerWelcome({
  disabled,
  kind,
}: {
  disabled: boolean;
  kind: FacebookPage;
}) {
  const [open, setOpen] = useState(false);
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
    <>
      <Button
        aria-label={"Welcome screen · " + pageLabels[kind]}
        onClick={() => setOpen(true)}
        endIcon={<ChevronRight size={16} />}
        sx={{ px: 0, minHeight: 36, fontSize: "0.95rem" }}
      >
        Welcome screen
      </Button>
      <Dialog open={open} onClose={() => setOpen(false)} maxWidth="sm">
        <DialogTitle>{pageLabels[kind]} · Welcome screen</DialogTitle>
        <DialogContent>
          <Typography variant="body2" color="text.secondary">
            Publish after changing the greeting or options.
          </Typography>
          <Box
            sx={{ my: 2, p: 2, borderRadius: 2, bgcolor: "background.default" }}
          >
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
          <Stack direction={{ xs: "column", sm: "row" }} spacing={1}>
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
          </Stack>
          {result && (
            <Alert severity={result.severity} sx={{ mt: 1 }}>
              {result.message}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button onClick={() => setOpen(false)}>Close</Button>
        </DialogActions>
      </Dialog>
    </>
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
  const { settings, busy } = data;
  const channels = [
    {
      key: "gmail",
      name: "Gmail",
      icon: Mail,
      ready: data.gmailConfigured,
      label: "Gmail automation",
    },
    {
      key: "facebook",
      name: "Facebook · Recruitment",
      icon: BriefcaseBusiness,
      ready: data.facebookConfigured,
      label: "Facebook Page automation · Recruitment",
    },
    {
      key: "inquiry",
      name: "Facebook · Insurance plans",
      icon: ShieldCheck,
      ready: data.inquiryConfigured,
      label: "Facebook Page automation · Insurance plans",
    },
  ] as const;
  function toggle(key: keyof typeof settings, label: string) {
    return (
      <Switch
        checked={settings[key]}
        disabled={busy || (key !== "enabled" && !settings.enabled)}
        slotProps={{ input: { "aria-label": label } }}
        onChange={(_, checked) =>
          void data.saveSettings({ ...settings, [key]: checked })
        }
      />
    );
  }
  return (
    <Box sx={{ flex: 1, minHeight: 0, overflowY: "auto", pb: 2 }}>
      <Paper
        variant="outlined"
        sx={{
          maxWidth: 780,
          mx: "auto",
          overflow: "hidden",
          "& .MuiButton-root": { minHeight: 42, fontSize: "1rem" },
        }}
      >
        <Stack
          direction="row"
          sx={{
            alignItems: "center",
            justifyContent: "space-between",
            p: { xs: 2, sm: 3 },
          }}
        >
          <Typography component="h2" variant="h2">
            Allow automations
          </Typography>
          {busy && (
            <Stack
              direction="row"
              role="status"
              spacing={1}
              sx={{ alignItems: "center", fontSize: 14 }}
            >
              <CircularProgress size={18} aria-label="Saving settings" />
              <span>Saving…</span>
            </Stack>
          )}
          {toggle("enabled", "Allow automations")}
        </Stack>
        {data.demo && (
          <Alert severity="info">No messages are being read or sent.</Alert>
        )}
        {data.error && <Alert severity="error">{data.error}</Alert>}
        {channels.map(({ key, name, label, ready, icon: Icon }) => (
          <Box
            key={key}
            sx={{
              borderTop: "1px solid",
              borderColor: "divider",
              p: { xs: 2, sm: 2.5 },
            }}
          >
            <Stack direction="row" sx={{ alignItems: "center" }} spacing={1.5}>
              <Box
                sx={{
                  display: "grid",
                  placeItems: "center",
                  width: 40,
                  height: 40,
                  flexShrink: 0,
                  borderRadius: 1.5,
                  bgcolor: "background.default",
                  color: "text.secondary",
                }}
              >
                <Icon size={21} />
              </Box>
              <Box sx={{ flex: 1 }}>
                <Typography sx={{ fontWeight: 600 }}>{name}</Typography>
                {!ready && (
                  <Typography color="text.secondary" variant="body2">
                    {key === "gmail"
                      ? "Server setup required"
                      : "Not connected"}
                  </Typography>
                )}
                {ready && key !== "gmail" && (
                  <MessengerWelcome
                    kind={key}
                    disabled={busy || !settings.enabled || !settings[key]}
                  />
                )}
              </Box>
              {toggle(key, label)}
            </Stack>
            {key === "gmail" && ready && (
              <Box sx={{ ml: { xs: 0, sm: 6.5 }, mt: 1 }}>
                <AdminPoll
                  configured={data.pollConfigured}
                  disabled={busy || !settings.enabled || !settings.gmail}
                />
              </Box>
            )}
          </Box>
        ))}
      </Paper>
    </Box>
  );
}
