"use client";
import {
  Alert,
  Button,
  Box,
  Chip,
  CircularProgress,
  FormControlLabel,
  Paper,
  Stack,
  Switch,
  Typography,
} from "@mui/material";
import { useAgency } from "./use-agency";
import { LoadingState } from "./loading-feedback";
export default function SettingsPage({
  data,
  onCandidateAdded,
}: {
  data: ReturnType<typeof useAgency>;
  onCandidateAdded?: () => void;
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
          With both automation switches on, Gmail is checked every five minutes. On the local app, keep it open in a browser; the deployed Vercel app uses its scheduled check. Groq reviews message text and Gmail authentication headers; uncertain applications stay in this review queue. AI scores and mail authentication cannot prove a sender’s identity. Message text is sent to Groq.
        </Alert>
        <Alert severity={data.facebookConfigured ? "info" : "warning"} sx={{ mb: 3 }}>
          {data.facebookConfigured ? "Facebook credentials are configured. Subscribe the Page in Meta and enable Facebook Page automation to reply to Messenger inquiries." : "Facebook Messenger setup is incomplete. Its switch saves a preference until credentials and the Meta Page webhook are configured."}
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
                      data.facebookConfigured ? "Credentials configured" : "Not connected"
                    }
                    sx={{ mt: 1 }}
                  />
                </Box>
              }
            />
          </Box>
        ))}
        <Box sx={{ borderTop: "1px solid", borderColor: "divider", mt: 3, pt: 3 }}>
          <Stack direction={{ xs: "column", sm: "row" }} spacing={2} sx={{ alignItems: { sm: "center" }, justifyContent: "space-between" }}>
            <Box>
              <Typography sx={{ fontWeight: 600 }}>Gmail applications</Typography>
              <Typography color="text.secondary">
                {data.gmailEmail ? `Connected: ${data.gmailEmail}` : "Connect the mailbox that receives advisor applications."}
              </Typography>
              <Chip variant="outlined" label={data.gmailConfigured ? (data.gmailEmail ? "Connected" : "Ready to connect") : "OAuth setup required"} sx={{ mt: 1 }} />
            </Box>
            <Stack direction="row" spacing={1}>
              {data.gmailEmail ? (
                <>
                  <Button variant="outlined" disabled={data.busy || !data.settings.enabled || !data.settings.gmail} onClick={async () => { if (await data.syncGmail()) onCandidateAdded?.(); }}>
                    Check inbox now
                  </Button>
                  <Button variant="outlined" component="a" href="/api/gmail/connect" disabled={!data.gmailConfigured || data.busy}>
                    Reconnect Gmail
                  </Button>
                </>
              ) : (
                <Button variant="contained" component="a" href="/api/gmail/connect" disabled={!data.gmailConfigured || data.busy}>
                  Connect Gmail
                </Button>
              )}
              {data.gmailEmail && (
                <Button variant="outlined" disabled={data.busy} onClick={() => void data.disconnectGmail()}>
                  Disconnect
                </Button>
              )}
            </Stack>
          </Stack>
          <FormControlLabel
            sx={{ mt: 2, m: 0, width: "100%", display: "flex", justifyContent: "space-between" }}
            labelPlacement="start"
            control={<Switch checked={data.settings.gmail} disabled={data.busy || !data.settings.enabled || !data.gmailEmail} onChange={(_, checked) => void data.saveSettings({ ...data.settings, gmail: checked })} />}
            label={<Box><Typography sx={{ fontWeight: 600 }}>Gmail automation</Typography><Typography color="text.secondary">Automatically screen new unread inbox messages.</Typography></Box>}
          />
        </Box>
      </Paper>
      {data.gmailEmail && (
        <Paper variant="outlined" sx={{ maxWidth: 900, p: 3, mt: 3 }}>
          <Stack direction="row" sx={{ justifyContent: "space-between", alignItems: "center", mb: 2 }}>
            <Typography component="h2" variant="h2">Email review</Typography>
            <Chip label={`${data.emailApplications.filter((email) => email.status === "review").length} need review`} color={data.emailApplications.some((email) => email.status === "review") ? "warning" : "default"} />
          </Stack>
          {data.emailApplications.length === 0 ? (
            <Typography color="text.secondary">No messages received yet. Unread inbox messages from the last 30 days will appear here.</Typography>
          ) : (
            <Stack spacing={2}>
              {data.emailApplications.map((email) => {
                const canAdd = typeof email.details.firstName === "string" && !!email.details.firstName && typeof email.details.lastName === "string" && !!email.details.lastName;
                return (
                  <Paper key={email.id} variant="outlined" sx={{ p: 2 }}>
                    <Stack direction={{ xs: "column", sm: "row" }} sx={{ justifyContent: "space-between", gap: 2 }}>
                      <Box sx={{ minWidth: 0 }}>
                        <Stack direction="row" spacing={1} sx={{ flexWrap: "wrap", gap: 1 }}>
                          <Chip size="small" label={email.status === "added" ? "Added to Candidates" : email.status === "spam" ? "Marked spam" : "Needs review"} color={email.status === "added" ? "success" : email.status === "spam" ? "default" : "warning"} />
                          <Chip size="small" variant="outlined" label={`${email.classification} · ${email.confidence}%`} />
                        </Stack>
                        <Typography sx={{ fontWeight: 700, mt: 1, overflowWrap: "anywhere" }}>{email.subject || "(no subject)"}</Typography>
                        <Typography color="text.secondary" sx={{ overflowWrap: "anywhere" }}>{email.senderName ? `${email.senderName} · ` : ""}{email.senderEmail} · {new Date(email.receivedAt).toLocaleString()}</Typography>
                        <Typography sx={{ mt: 1 }}>{email.reason}</Typography>
                        <Typography color="text.secondary" sx={{ mt: 1, overflowWrap: "anywhere" }}>
                          Extracted: {Object.entries(email.details).map(([key, value]) => `${key}: ${value ?? ""}`).join(" · ") || "No application details extracted"}
                        </Typography>
                        <Typography color="text.secondary" sx={{ mt: 1, overflowWrap: "anywhere" }}>
                          Gmail authentication: {email.mailAuthentication || "No Authentication-Results header"}
                        </Typography>
                        <Box component="details" sx={{ mt: 1 }}>
                          <Typography component="summary" sx={{ cursor: "pointer", color: "primary.main" }}>View email text</Typography>
                          <Typography component="pre" sx={{ whiteSpace: "pre-wrap", overflowWrap: "anywhere", font: "inherit", maxHeight: 300, overflow: "auto" }}>{email.body}</Typography>
                        </Box>
                      </Box>
                      {email.status !== "added" && (
                        <Stack direction={{ xs: "row", sm: "column" }} spacing={1}>
                          <Button size="small" variant="contained" disabled={data.busy || !canAdd} title={!canAdd ? "First and last name are needed before adding a candidate." : undefined} onClick={async () => { if (await data.emailAction(email.id, "approve-email")) onCandidateAdded?.(); }}>Add candidate</Button>
                          {email.status === "spam" ? (
                            <Button size="small" disabled={data.busy} onClick={() => void data.emailAction(email.id, "restore-email")}>Return to review</Button>
                          ) : (
                            <Button size="small" disabled={data.busy} onClick={() => void data.emailAction(email.id, "mark-spam")}>Mark spam</Button>
                          )}
                        </Stack>
                      )}
                    </Stack>
                  </Paper>
                );
              })}
            </Stack>
          )}
        </Paper>
      )}
    </Box>
  );
}
