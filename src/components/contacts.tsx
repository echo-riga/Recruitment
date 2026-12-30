"use client";
import { useState, useEffect } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Drawer,
  IconButton,
  ListItemButton,
  MenuItem,
  Paper,
  Stack,
  TextField,
  Typography,
} from "@mui/material";
import {
  ArrowRight,
  Globe,
  Mail,
  MessageCircle,
  NotebookPen,
  Users,
  X,
} from "lucide-react";
import {
  roles,
  sources,
  type Person,
  type Detail,
  type Metrics,
  type Source,
} from "@/lib/contacts";
import { requestJson } from "@/lib/request";
import { LoadingState } from "./loading-feedback";

const date = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});
const when = (v: string) => date.format(new Date(v));
const colors = {
  website: "#087969",
  gmail: "#b52236",
  facebook: "#225fbd",
  directory: "#62667c",
};
const icons = {
  website: Globe,
  gmail: Mail,
  facebook: MessageCircle,
  directory: Users,
};
function SourceLabel({ source }: { source: Source }) {
  const Icon = icons[source];
  return (
    <Box
      component="span"
      sx={{
        display: "inline-flex",
        alignItems: "center",
        gap: 0.7,
        color: colors[source],
        fontSize: 15,
        fontWeight: 600,
      }}
    >
      <Icon size={16} />
      {sources[source]}
    </Box>
  );
}
function useContacts<T>(query: string | null, revision = 0, wait = 0) {
  const [data, setData] = useState<T>();
  const [error, setError] = useState("");
  const [attempt, retry] = useState(0);
  useEffect(() => {
    let current = true;
    setData(undefined);
    setError("");
    if (query === null) return;
    const timer = setTimeout(() => {
      void requestJson<T>("/api/contacts?" + query).then(
        (result) => {
          if (current) setData(result);
        },
        (e: Error) => {
          if (current) setError(e.message);
        },
      );
    }, wait);
    return () => {
      current = false;
      clearTimeout(timer);
    };
  }, [query, attempt, revision, wait]);
  return {
    data,
    feedback: error ? (
      <Alert
        severity="error"
        action={<Button onClick={() => retry((a) => a + 1)}>Retry</Button>}
      >
        {error}
      </Alert>
    ) : !data && query !== null ? (
      <LoadingState label="Loading contacts…" />
    ) : null,
  };
}
const compact = {
  "& .MuiButton-root": { minHeight: 40, px: 1.5, fontSize: 15 },
};
function Identity({ person: p }: { person: Person }) {
  return (
    <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
      <Typography sx={{ fontWeight: 650, fontSize: 17 }}>{p.name}</Typography>
      <Typography color="text.secondary" sx={{ fontSize: 14 }}>
        {[p.emails[0] === p.name ? "" : p.emails[0], p.phones[0]]
          .filter(Boolean)
          .join(" · ")}
      </Typography>
    </Box>
  );
}
function Tags({ person }: { person: Person }) {
  return (
    <Box sx={{ display: "flex", gap: 0.6, flexWrap: "wrap" }}>
      {person.roles.map((r) => (
        <Chip
          key={r}
          label={roles[r]}
          size="small"
          sx={{
            fontSize: 13,
            bgcolor:
              r === "client"
                ? "#e2f5ef"
                : r === "candidate"
                  ? "#efe9fa"
                  : "#edf1f7",
          }}
        />
      ))}
      {person.matches > 0 && (
        <Chip
          label={
            person.matches === 1
              ? "Possible match"
              : person.matches + " possible matches"
          }
          color="warning"
          variant="outlined"
          size="small"
          sx={{ fontSize: 13 }}
        />
      )}
    </Box>
  );
}
type Results = { items: (Person & { record: string })[]; total: number };
export function Contacts({
  open,
  revision,
}: {
  open: (id: string) => void;
  revision: number;
}) {
  const [filters, setFilters] = useState({ q: "", role: "", source: "" });
  const [page, setPage] = useState(0);
  const filter = (key: keyof typeof filters, value: string) => {
    setPage(0);
    setFilters({
      ...filters,
      [key]: value === "all" && key !== "q" ? "" : value,
    });
  };
  const query = new URLSearchParams(
    Object.entries(filters).filter(([, v]) => v),
  );
  query.set("page", String(page));
  const { data, feedback } = useContacts<Results>(
    query.toString(),
    revision,
    filters.q ? 200 : 0,
  );
  const cols = { xs: "1fr", md: "minmax(0,1.5fr) minmax(0,1.15fr) 1fr 1fr" };
  return (
    <Paper
      variant="outlined"
      sx={{ overflow: "auto", minHeight: 0, ...compact }}
    >
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", md: "2fr 1fr 1fr" },
          gap: 1.5,
          p: 2,
        }}
      >
        <TextField
          size="small"
          sx={{ gridColumn: { xs: "1/-1", md: "auto" } }}
          label="Search contacts"
          placeholder="Name, email or phone"
          value={filters.q}
          onChange={(e) => filter("q", e.target.value)}
        />
        {(["role", "source"] as const).map((k) => (
          <TextField
            key={k}
            size="small"
            select
            label={k === "role" ? "Type" : "Original source"}
            value={filters[k] || "all"}
            onChange={(e) => filter(k, e.target.value)}
          >
            <MenuItem value="all">
              {k === "role" ? "All types" : "All sources"}
            </MenuItem>
            {Object.entries(k === "role" ? roles : sources).map(
              ([v, label]) => (
                <MenuItem value={v} key={v}>
                  {label}
                </MenuItem>
              ),
            )}
          </TextField>
        ))}
      </Box>
      {feedback}
      {data && (
        <>
          <Box
            sx={{
              display: { xs: "none", md: "grid" },
              gridTemplateColumns: cols,
              gap: 2,
              px: 3,
              py: 1.5,
              bgcolor: "#f5f6f8",
              fontWeight: 600,
              fontSize: 15,
            }}
          >
            <span>Contact ({data.total})</span>
            <span>Type</span>
            <span>Original source</span>
            <span>Last activity</span>
          </Box>
          {!data.items.length && (
            <Typography sx={{ p: 3, textAlign: "center" }}>
              No contacts found.
            </Typography>
          )}
          {data.items.map((p) => (
            <ListItemButton
              key={p.id}
              onClick={() => open(p.record)}
              sx={{
                display: "grid",
                gridTemplateColumns: cols,
                px: 3,
                py: 2,
                gap: { xs: 1, md: 2 },
                borderTop: 1,
                borderColor: "divider",
              }}
            >
              <Identity person={p} />
              <Tags person={p} />
              <SourceLabel source={p.source} />
              <Typography sx={{ fontSize: 14, color: "text.secondary" }}>
                {when(p.last)}
              </Typography>
            </ListItemButton>
          ))}
          {(page > 0 || data.total > 25) && (
            <Stack
              direction="row"
              sx={{
                p: 1,
                justifyContent: "space-between",
                alignItems: "center",
              }}
            >
              <Button disabled={!page} onClick={() => setPage(page - 1)}>
                Previous
              </Button>
              {page + 1} / {Math.ceil(data.total / 25)}
              <Button
                disabled={25 * (page + 1) >= data.total}
                onClick={() => setPage(page + 1)}
              >
                Next
              </Button>
            </Stack>
          )}
        </>
      )}
    </Paper>
  );
}

export function Profile({
  record,
  close,
  changed,
}: {
  record: string;
  close: () => void;
  changed: (action: string) => void;
}) {
  const [revision, setRevision] = useState(0);
  const { data, feedback } = useContacts<Detail>("record=" + record, revision);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");
  const [mode, setMode] = useState<"client" | "candidate" | "merge" | "">("");
  const [other, setOther] = useState<Person>();
  const [search, setSearch] = useState("");
  const [body, setBody] = useState("");
  const person = data?.person;
  const found = useContacts<Results>(
    mode === "merge" && search.trim() && person
      ? new URLSearchParams({ q: search, exclude: person.id }).toString()
      : null,
    revision,
    220,
  );
  const reset = () => {
    setOther(undefined);
    setSearch("");
    setError("");
    setMode("");
  };
  async function save(action: string, values: Record<string, unknown>) {
    if (busy || !person) return;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await requestJson("/api/contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...values, action, id: person.id }),
      });
      reset();
      if (action === "note") setBody("");
      setNotice(
        action === "note"
          ? "Note saved."
          : action === "merge"
            ? "Profiles merged."
            : action === "client"
              ? "Added to Clients."
              : "Added to Candidates.",
      );
      setRevision((r) => r + 1);
      changed(action);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const parts =
    person?.name.includes("@") || person?.name.startsWith("Messenger ·")
      ? []
      : (person?.name.split(/\s+/) ?? []);
  return (
    <Drawer
      anchor="right"
      open
      onClose={() => {
        if (!busy) close();
      }}
      slotProps={{
        paper: {
          role: "dialog",
          "aria-label": "Contact profile",
          sx: {
            width: "min(100vw,560px)",
            overflowWrap: "anywhere",
            ...compact,
          },
        },
      }}
    >
      <Stack
        direction="row"
        sx={{
          alignItems: "center",
          justifyContent: "space-between",
          position: "sticky",
          top: 0,
          zIndex: 1,
          bgcolor: "white",
          px: 2.5,
          py: 1,
          borderBottom: 1,
          borderColor: "divider",
        }}
      >
        <Typography variant="h2" sx={{ fontSize: 21 }}>
          Contact profile
        </Typography>
        <IconButton aria-label="Close contact" disabled={busy} onClick={close}>
          <X />
        </IconButton>
      </Stack>
      <Stack spacing={2} sx={{ p: { xs: 2, sm: 3 } }}>
        {feedback}
        {notice && (
          <Alert severity="success" onClose={() => setNotice("")}>
            {notice}
          </Alert>
        )}
        {person && data && (
          <>
            <Stack direction="row" spacing={1.5} sx={{ alignItems: "center" }}>
              <Avatar
                src={person.photo}
                slotProps={{ img: { referrerPolicy: "no-referrer" } }}
                sx={{
                  bgcolor: "#fce8eb",
                  color: "primary.main",
                  fontWeight: 600,
                  width: 50,
                  height: 50,
                }}
              >
                {person.name.slice(0, 1).toUpperCase()}
              </Avatar>
              <Box>
                <Typography variant="h2" sx={{ mb: 0.7 }}>
                  {person.name}
                </Typography>
                <Tags person={person} />
              </Box>
            </Stack>
            <Box
              component="dl"
              sx={{
                display: "grid",
                gridTemplateColumns: "minmax(104px,35%) 1fr",
                gap: 1,
                fontSize: 16,
                "& dt": { color: "text.secondary" },
                "& dd": { m: 0 },
              }}
            >
              <dt>Email</dt>
              <dd>{person.emails.join(", ") || "—"}</dd>
              <dt>Phone</dt>
              <dd>{person.phones.join(", ") || "—"}</dd>
              <dt>Original source</dt>
              <dd>
                <SourceLabel source={person.source} />
              </dd>
              <dt>
                {person.source === "directory"
                  ? "First recorded"
                  : "First contact"}
              </dt>
              <dd>{when(person.first)}</dd>
              <dt>Last activity</dt>
              <dd>{when(person.last)}</dd>
            </Box>
            {!mode && (
              <Box sx={{ display: "flex", gap: 1, flexWrap: "wrap" }}>
                {!person.roles.includes("client") && (
                  <Button variant="outlined" onClick={() => setMode("client")}>
                    Add as client
                  </Button>
                )}
                {!person.roles.includes("candidate") && (
                  <Button
                    variant="outlined"
                    onClick={() => setMode("candidate")}
                  >
                    Add as candidate
                  </Button>
                )}
                <Button onClick={() => setMode("merge")}>
                  {person.matches ? "Review matches" : "Merge profiles"}
                </Button>
              </Box>
            )}
            {mode === "merge" && (
              <Stack
                spacing={1.5}
                sx={{ p: 2, bgcolor: "#f6f7fa", borderRadius: 2 }}
              >
                {other ? (
                  <>
                    <Typography sx={{ fontWeight: 600 }}>
                      Merge this contact with
                    </Typography>
                    <Identity person={other} />
                    <Tags person={other} />
                    <SourceLabel source={other.source} />
                    <Alert severity="warning">
                      Confirm these records belong to the same person. This
                      combines their history and notes permanently. The original
                      client and candidate records stay intact.
                    </Alert>
                    <Button
                      disabled={busy}
                      variant="contained"
                      onClick={() => save("merge", { other: other.id })}
                    >
                      Confirm merge
                    </Button>
                  </>
                ) : (
                  <>
                    <TextField
                      size="small"
                      label="Find another contact"
                      placeholder="Name, email or phone"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                    />
                    {found.feedback}
                    {!search.trim() && (
                      <Typography variant="body2">
                        {person.matches
                          ? "Possible matches by email or phone"
                          : "Search for the person you want to link."}
                      </Typography>
                    )}
                    {search.trim() && found.data?.total === 0 && (
                      <Typography>No matches found.</Typography>
                    )}
                    {(search.trim()
                      ? found.data?.items
                      : data.suggestions
                    )?.map((p) => (
                      <ListItemButton
                        key={p.id}
                        onClick={() => setOther(p)}
                        sx={{ bgcolor: "white", display: "block" }}
                      >
                        <Identity person={p} />
                        <SourceLabel source={p.source} />
                      </ListItemButton>
                    ))}
                  </>
                )}
                <Button disabled={busy} onClick={reset}>
                  Cancel
                </Button>
              </Stack>
            )}
            {(mode === "client" || mode === "candidate") && (
              <Stack
                component="form"
                spacing={1.5}
                sx={{ p: 2, bgcolor: "#f6f7fa", borderRadius: 2 }}
                onSubmit={(e) => {
                  e.preventDefault();
                  void save(
                    mode,
                    Object.fromEntries(new FormData(e.currentTarget)),
                  );
                }}
              >
                <Typography sx={{ fontWeight: 600 }}>
                  Confirm {mode} details
                </Typography>
                {person.matches > 0 && (
                  <Alert severity="warning">
                    Check possible matches before creating a new record.
                  </Alert>
                )}
                {mode === "client" ? (
                  <TextField
                    required
                    label="Full name"
                    name="name"
                    defaultValue={parts.join(" ")}
                  />
                ) : (
                  <>
                    <TextField
                      required
                      name="firstName"
                      label="First name"
                      defaultValue={
                        parts.length > 1
                          ? parts.slice(0, -1).join(" ")
                          : parts[0] || ""
                      }
                    />
                    <TextField
                      required
                      name="lastName"
                      label="Last name"
                      defaultValue={parts.length > 1 ? parts.at(-1) : ""}
                    />
                  </>
                )}
                <TextField
                  name="email"
                  type="email"
                  label="Email"
                  defaultValue={person.emails[0] || ""}
                />
                <TextField
                  name="phone"
                  label="Phone"
                  defaultValue={person.phones[0] || ""}
                />
                <Stack direction="row" spacing={1}>
                  <Button variant="contained" disabled={busy} type="submit">
                    Save {mode}
                  </Button>
                  <Button disabled={busy} onClick={reset}>
                    Cancel
                  </Button>
                </Stack>
              </Stack>
            )}
            {error && <Alert severity="error">{error}</Alert>}
            {!mode && (
              <Stack spacing={1} sx={{ alignItems: "flex-end" }}>
                <TextField
                  label="Staff note"
                  placeholder="Record a follow-up or meeting"
                  multiline
                  minRows={2}
                  value={body}
                  slotProps={{ htmlInput: { maxLength: 2000 } }}
                  onChange={(e) => setBody(e.target.value)}
                />
                <Button
                  startIcon={<NotebookPen size={17} />}
                  variant="contained"
                  disabled={!body.trim() || busy}
                  onClick={() => save("note", { body })}
                >
                  Save note
                </Button>
              </Stack>
            )}
            <Typography variant="h2" sx={{ fontSize: 21 }}>
              Activity timeline
            </Typography>
            {data.timeline.map((e) => (
              <Box
                key={e.id}
                sx={{
                  borderLeft: "3px solid",
                  borderColor: e.channel ? colors[e.channel] : "#ba8a24",
                  pl: 2,
                }}
              >
                <Stack
                  direction="row"
                  sx={{ alignItems: "center", gap: 1, flexWrap: "wrap" }}
                >
                  {e.channel && <SourceLabel source={e.channel} />}
                  {e.page}
                  <Typography sx={{ fontSize: 13, color: "text.secondary" }}>
                    {when(e.at)}
                  </Typography>
                </Stack>
                <Typography sx={{ fontSize: 16, fontWeight: 600 }}>
                  {e.title}
                </Typography>
                {e.sender && e.channel !== "facebook" && (
                  <Typography sx={{ fontSize: 14, color: "text.secondary" }}>
                    {e.sender}
                  </Typography>
                )}
                {e.subject && (
                  <Typography sx={{ fontWeight: 500, fontSize: 15 }}>
                    {e.subject}
                  </Typography>
                )}
                {e.body && (
                  <Typography sx={{ whiteSpace: "pre-wrap", fontSize: 15 }}>
                    {e.body}
                  </Typography>
                )}
              </Box>
            ))}
          </>
        )}
      </Stack>
    </Drawer>
  );
}

export function ContactDashboard({
  waiting,
  open,
}: {
  waiting?: number;
  open: (name: "Inbox" | "Contacts") => void;
}) {
  const { data, feedback } = useContacts<Metrics>("view=metrics");
  if (!data) return feedback;
  const total = Object.values(data.sources).reduce((a, b) => a + b, 0);
  return (
    <>
      <Box
        sx={{
          display: "grid",
          gridTemplateColumns: { xs: "1fr 1fr", lg: "repeat(4,1fr)" },
          gap: 2,
          mb: 2,
        }}
      >
        {[
          {
            label: "Waiting for review",
            value: waiting ?? "…",
            target: "Inbox",
          },
          {
            label: "Inquiries this month",
            value: data.monthly,
            target: "Inbox",
          },
          {
            label: "Potential clients",
            value: data.potential,
            target: "Contacts",
          },
          {
            label: "Converted clients",
            value: data.converted,
            target: "Contacts",
          },
        ].map(({ label, value, target }) => (
          <Paper key={label} variant="outlined" sx={{ overflow: "hidden" }}>
            <ListItemButton
              onClick={() => open(target as "Contacts" | "Inbox")}
              sx={{ p: 2.5, height: "100%", display: "block" }}
            >
              <Typography sx={{ fontSize: 16, color: "text.secondary" }}>
                {label}
              </Typography>
              <Stack
                direction="row"
                sx={{
                  alignItems: "center",
                  justifyContent: "space-between",
                  mt: 1,
                }}
              >
                <Typography
                  sx={{ fontSize: 34, fontWeight: 650, lineHeight: 1.2 }}
                >
                  {value}
                </Typography>
                <ArrowRight size={20} color="#b52236" />
              </Stack>
            </ListItemButton>
          </Paper>
        ))}
      </Box>
      <Paper variant="outlined" sx={{ p: 2.5, mb: 3 }}>
        <Stack
          direction="row"
          sx={{ justifyContent: "space-between", alignItems: "center", mb: 2 }}
        >
          <Typography variant="h2" sx={{ fontSize: 21 }}>
            Contacts by original source
          </Typography>
          <Button
            onClick={() => open("Contacts")}
            sx={{ minHeight: 36, fontSize: 15, px: 1 }}
          >
            {total} contacts
          </Button>
        </Stack>
        {(Object.keys(sources) as Source[]).map((key) => (
          <Box
            key={key}
            sx={{
              display: "grid",
              gridTemplateColumns: "120px 1fr 45px",
              alignItems: "center",
              gap: 1,
              my: 1,
            }}
          >
            <SourceLabel source={key} />
            <Box sx={{ height: 11, borderRadius: 4, bgcolor: "#eef1f5" }}>
              <Box
                sx={{
                  bgcolor: colors[key],
                  width: (100 * data.sources[key]) / (total || 1) + "%",
                  height: "100%",
                  borderRadius: 4,
                }}
              />
            </Box>
            <Typography
              sx={{ fontSize: 16, textAlign: "right", fontWeight: 600 }}
            >
              {data.sources[key]}
            </Typography>
          </Box>
        ))}
      </Paper>
      <Typography variant="h2" sx={{ fontSize: 21, mb: 2 }}>
        Recruitment
      </Typography>
    </>
  );
}
