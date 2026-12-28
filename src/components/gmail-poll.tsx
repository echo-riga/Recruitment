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
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import { Link2, RefreshCw } from "lucide-react";
import { requestJson } from "@/lib/request";

function request<T>(action: string, token?: string, email?: string) {
  return requestJson<T>(
    "/api/gmail/poll",
    {
      method: "POST",
      cache: "no-store",
      credentials: token ? "omit" : "same-origin",
      headers: {
        "Content-Type": "application/json",
        ...(token ? { Authorization: "Bearer " + token } : {}),
      },
      body: JSON.stringify({ action, email }),
    },
    60000,
  );
}
type Counts = {
  sent: number;
  manualReview: number;
  noReply: number;
  alreadyProcessed: number;
};
function PollControls({
  token,
  disabled = false,
}: {
  token?: string;
  disabled?: boolean;
}) {
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<{ error?: boolean; message: string }>();
  async function run() {
    setBusy(true);
    setResult(undefined);
    try {
      const c = await request<Counts>("poll", token);
      const summary = [
        c.sent && "Replies sent: " + c.sent,
        c.manualReview && "For manual review: " + c.manualReview,
        c.noReply && "No reply needed: " + c.noReply,
      ]
        .filter(Boolean)
        .join(" · ");
      setResult({
        message:
          summary ||
          (c.alreadyProcessed
            ? "Already processed. Check your inbox."
            : "No new eligible messages found."),
      });
    } catch (error) {
      setResult({ error: true, message: (error as Error).message });
    } finally {
      setBusy(false);
    }
  }
  return (
    <Stack spacing={1.5}>
      <Box sx={{ display: "flex", flexWrap: "wrap", gap: 1 }}>
        <Button
          variant="contained"
          startIcon={<RefreshCw size={17} />}
          disabled={disabled || busy}
          onClick={run}
        >
          {busy ? "Checking Gmail…" : "Run Gmail poll"}
        </Button>
        {!token && <InviteTester disabled={disabled || busy} />}
      </Box>
      {result && (
        <Alert severity={result.error ? "error" : "info"}>
          {result.message}
        </Alert>
      )}
    </Stack>
  );
}
function InviteTester({ disabled }: { disabled: boolean }) {
  const [open, setOpen] = useState(false);
  const [email, setEmail] = useState("");
  const [link, setLink] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  async function create() {
    setBusy(true);
    setMessage("");
    try {
      const { token } = await request<{ token: string }>(
        "invite",
        undefined,
        email,
      );
      setLink(window.location.origin + "/gmail-test#" + token);
    } catch (error) {
      setMessage((error as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function copy() {
    try {
      await navigator.clipboard.writeText(link);
      setCopied(true);
      setMessage("");
    } catch {
      setMessage("Select the link and copy it manually.");
    }
  }
  return (
    <>
      <Button
        variant="outlined"
        startIcon={<Link2 size={18} />}
        disabled={disabled}
        onClick={() => {
          setOpen(true);
          setEmail("");
          setLink("");
          setMessage("");
          setCopied(false);
        }}
      >
        Tester link
      </Button>
      <Dialog
        open={open}
        maxWidth="xs"
        onClose={() => {
          if (!busy) setOpen(false);
        }}
      >
        <DialogTitle>Gmail tester link</DialogTitle>
        <DialogContent>
          <Stack spacing={2}>
            <Typography>
              Anyone with this link can run a live poll for messages from{" "}
              {link ? email : "one email address"} for 8 hours. They can’t open
              the workspace.
            </Typography>
            <Typography color="text.secondary">
              Tests can send replies, create records and notify advisors.
            </Typography>
            {link ? (
              <TextField
                label="Private tester link"
                value={link}
                slotProps={{ htmlInput: { readOnly: true } }}
                onFocus={(e) => e.target.select()}
              />
            ) : (
              <TextField
                label="Tester’s email address"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                disabled={busy}
              />
            )}
            {message && <Alert severity="error">{message}</Alert>}
          </Stack>
        </DialogContent>
        <DialogActions>
          <Button disabled={busy} onClick={() => setOpen(false)}>
            Close
          </Button>
          <Button
            variant="contained"
            disabled={busy || !email.trim()}
            onClick={link ? copy : create}
          >
            {link
              ? copied
                ? "Copied"
                : "Copy link"
              : busy
                ? "Creating…"
                : "Create link"}
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}

export function AdminPoll({
  configured,
  disabled,
}: {
  configured: boolean;
  disabled: boolean;
}) {
  if (!configured)
    return (
      <Box
        component="details"
        sx={{
          "& summary": {
            cursor: "pointer",
            color: "primary.main",
            fontWeight: 600,
          },
        }}
      >
        <summary>Set up manual polling</summary>
        <Typography sx={{ mt: 1 }} variant="body2">
          Deploy the updated Gmail script as a web app and add GMAIL_POLL_URL in
          Vercel.{" "}
          <a
            href="https://github.com/echo-riga/Recruitment/blob/main/gmail/README.md#manual-polling"
            target="_blank"
            rel="noreferrer"
          >
            Setup guide
          </a>
        </Typography>
      </Box>
    );
  return (
    <Stack spacing={1}>
      <Typography variant="body2" color="text.secondary">
        Running a poll sends replies to eligible inbox messages.
      </Typography>
      <PollControls disabled={disabled} />
    </Stack>
  );
}

export function TesterPage() {
  const [access, setAccess] = useState<{ token: string; sender: string }>();
  const [error, setError] = useState("");
  useEffect(() => {
    let active = true;
    const token = window.location.hash.slice(1);
    if (!token) {
      setError("Open the private tester link provided by your administrator.");
      return;
    }
    request<{ sender: string }>("info", token)
      .then(({ sender }) => {
        if (active) setAccess({ token, sender });
      })
      .catch((e) => {
        if (active) setError(e.message);
      });
    return () => {
      active = false;
    };
  }, []);
  return (
    <Box
      component="main"
      sx={{
        height: "100dvh",
        overflowY: "auto",
        display: "grid",
        placeItems: "center",
        p: 2,
      }}
    >
      <Paper
        variant="outlined"
        sx={{
          p: { xs: 3, sm: 4 },
          maxWidth: 480,
          width: "100%",
          overflowWrap: "anywhere",
        }}
      >
        <Stack spacing={2.5}>
          <Typography component="h1" variant="h2">
            Gmail testing
          </Typography>
          {error ? (
            <Alert severity="warning">{error}</Alert>
          ) : access ? (
            <>
              <Typography>
                Send a message from <strong>{access.sender}</strong> to the
                recruitment inbox, then run the poll. Check your email for the
                reply.
              </Typography>
              <Alert severity="warning">
                Use fictional details. This live test can create records and
                notify advisors.
              </Alert>
              <PollControls token={access.token} />
            </>
          ) : (
            <Typography>Checking your link…</Typography>
          )}
        </Stack>
      </Paper>
    </Box>
  );
}
