"use client";
import { useState, useEffect } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogTitle,
  DialogContent,
  DialogActions,
  ListItemButton,
  Avatar,
  Paper,
  Typography,
  Stack,
  MenuItem,
  TextField,
  IconButton,
} from "@mui/material";
import {
  ContactRound,
  Users,
  Mail,
  Globe,
  BookUser,
  X,
  ChevronRight,
  ChartColumn,
} from "lucide-react";
import { clientStatuses, type Client } from "@/lib/agency";
import type { Candidate } from "@/lib/model";
import type { Person } from "@/lib/contacts";
import {
  periods,
  origins,
  updatedSince,
  type Period,
  type Destination,
  type Origin,
  type Summary,
  type Account,
} from "@/lib/dashboard";
import { requestJson } from "@/lib/request";
import { useContacts, Identity } from "./contacts";
type Open = (page: Destination, status: string, period: Period) => void;
type Stat = [label: string, value: number, status: string, period?: Period];
const palette = { Clients: "#08796a", Recruits: "#3959a0", Mails: "#b52236" };
function Section({
  title,
  target,
  stats,
  open,
  period,
}: {
  title: string;
  target: Destination;
  stats: Stat[];
  open: Open;
  period: Period;
}) {
  const Icon = { Clients: ContactRound, Recruits: Users, Mails: Mail }[target];
  const color = palette[target];
  return (
    <Paper
      component="section"
      variant="outlined"
      sx={{ p: { xs: 2, sm: 2.5 } }}
    >
      <Stack
        direction="row"
        sx={{ alignItems: "center", gap: 1.25, mb: 2, flexWrap: "wrap" }}
      >
        <Icon size={23} color={color} />
        <Typography variant="h2" sx={{ fontSize: 21 }}>
          {title}
        </Typography>
        <Typography sx={{ ml: "auto", fontSize: 14, color: "text.secondary" }}>
          {target === "Mails" ? "By date received" : "By last update"}
        </Typography>
      </Stack>
      <Box
        sx={{
          display: "grid",
          gap: 1,
          gridTemplateColumns: {
            xs: "repeat(2,minmax(0,1fr))",
            sm:
              "repeat(" +
              (stats.length === 6 ? 3 : stats.length) +
              ",minmax(0,1fr))",
            lg: "repeat(" + stats.length + ",minmax(0,1fr))",
          },
        }}
      >
        {stats.map(([label, value, status, range]) => (
          <ListItemButton
            key={label}
            onClick={() => open(target, status, range ?? period)}
            sx={{
              borderRadius: 1,
              p: 1.75,
              flexDirection: "column",
              alignItems: "stretch",
              justifyContent: "space-between",
              gap: 1,
              bgcolor: status ? "#f6f7fa" : color + "10",
              "&:hover": { bgcolor: color + "1b" },
            }}
          >
            <Typography
              sx={{ fontSize: 15, fontWeight: 500, color: "text.secondary" }}
            >
              {label}
            </Typography>
            <Stack
              direction="row"
              sx={{ alignItems: "center", justifyContent: "space-between" }}
            >
              <Typography
                sx={{
                  fontWeight: 700,
                  fontSize: 29,
                  color: status ? "text.primary" : color,
                  lineHeight: 1.1,
                }}
              >
                {value}
              </Typography>
              <ChevronRight color={color} size={17} />
            </Stack>
          </ListItemButton>
        ))}
      </Box>
    </Paper>
  );
}
function SourceDialog({
  origin,
  period,
  close,
  profile,
}: {
  origin: Origin;
  period: Period;
  close: () => void;
  profile: (id: string) => void;
}) {
  const [page, setPage] = useState(0);
  const { data, feedback } = useContacts<{
    items: (Person & { record: string })[];
    total: number;
  }>("origin=" + origin + "&period=" + period + "&page=" + page);
  return (
    <Dialog open onClose={close} maxWidth="sm" aria-labelledby="source-title">
      <DialogTitle id="source-title">
        {origins[origin]} contacts
        <IconButton
          onClick={close}
          aria-label="Close contacts"
          sx={{ position: "absolute", right: 10, top: 10 }}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        {feedback}
        {data?.items.map((p) => (
          <ListItemButton key={p.id} onClick={() => profile(p.record)}>
            <Identity person={p} />
          </ListItemButton>
        ))}
        {data && !data.items.length && "No matching contacts."}
      </DialogContent>
      <DialogActions>
        <Button disabled={!page} onClick={() => setPage(page - 1)}>
          Previous
        </Button>
        <Button
          disabled={!data || (page + 1) * 25 >= data.total}
          onClick={() => setPage(page + 1)}
        >
          Next
        </Button>
      </DialogActions>
    </Dialog>
  );
}
const colors = {
  hire: "#3359ae",
  inquire: "#6888c6",
  gmail: "#bf3447",
  website: "#00796b",
  directory: "#646e80",
  facebook: "#415985",
};
function Sources({
  counts,
  live,
  period,
  profile,
}: {
  counts: Summary["sources"];
  live: boolean;
  period: Period;
  profile: (id: string) => void;
}) {
  const [chosen, choose] = useState<Origin>();
  const { data: accounts } = useContacts<Partial<Record<Origin, Account>>>(
    live ? "view=avatars" : null,
  );
  const [gmail, setGmail] = useState<Account>();
  useEffect(() => {
    if (!live) return;
    let active = true;
    void requestJson<Account>("/api/recruits?view=mailbox").then(
      (a) => {
        if (active) setGmail(a);
      },
      () => {},
    );
    return () => {
      active = false;
    };
  }, [live]);
  const total = Object.values(counts).reduce((n, v) => n + v, 0);
  return (
    <Paper
      component="section"
      variant="outlined"
      sx={{ p: { xs: 2, sm: 2.5 } }}
    >
      <Stack
        direction="row"
        sx={{ gap: 1, alignItems: "center", mb: 1.5, flexWrap: "wrap" }}
      >
        <ChartColumn size={22} color="#b52236" />
        <Typography variant="h2" sx={{ fontSize: 21 }}>
          Contacts by original source
        </Typography>
        <Typography sx={{ ml: "auto", fontSize: 14, color: "text.secondary" }}>
          {total} contacts
        </Typography>
      </Stack>
      {(Object.keys(origins) as Origin[])
        .filter((k) => k !== "facebook" || counts[k])
        .map((k) => {
          const n = counts[k] ?? 0,
            pct = total ? (100 * n) / total : 0,
            color = colors[k];
          const account = k === "gmail" ? gmail : accounts?.[k];
          return (
            <ListItemButton
              key={k}
              disabled={!n}
              onClick={() => choose(k)}
              sx={{
                px: 0.5,
                display: "grid",
                gridTemplateColumns: {
                  xs: "32px 1fr auto auto",
                  sm: "34px 160px 1fr 52px 56px",
                },
                gap: 1.25,
                borderRadius: 1,
                "&.Mui-disabled": { opacity: 1 },
              }}
            >
              {k === "website" ? (
                <Globe size={27} color={color} />
              ) : k === "directory" ? (
                <BookUser size={26} color={color} />
              ) : (
                <Avatar
                  src={account?.photo}
                  alt=""
                  slotProps={{ img: { referrerPolicy: "no-referrer" } }}
                  sx={{
                    height: 32,
                    width: 32,
                    color,
                    bgcolor: color + "15",
                    fontSize: 14,
                    fontWeight: 600,
                  }}
                >
                  {(account?.name || origins[k])
                    .split(/\s+/)
                    .slice(0, 2)
                    .map((w) => w[0])
                    .join("")
                    .toUpperCase()}
                </Avatar>
              )}
              <Typography sx={{ fontSize: 16, fontWeight: 500 }}>
                {origins[k]}
              </Typography>
              <Box
                sx={{
                  gridRow: { xs: 2, sm: 1 },
                  gridColumn: { xs: "2/-1", sm: 3 },
                  height: 9,
                  bgcolor: "#eef1f5",
                  borderRadius: 5,
                }}
              >
                <Box
                  sx={{
                    height: "100%",
                    width: pct + "%",
                    bgcolor: color,
                    borderRadius: 5,
                  }}
                />
              </Box>
              <Typography sx={{ textAlign: "right", fontWeight: 650 }}>
                {n}
              </Typography>
              <Typography
                sx={{
                  textAlign: "right",
                  fontSize: 14,
                  color: "text.secondary",
                }}
              >
                {Math.round(pct)}%
              </Typography>
            </ListItemButton>
          );
        })}
      {chosen && (
        <SourceDialog
          origin={chosen}
          period={period}
          close={() => choose(undefined)}
          profile={(id) => {
            choose(undefined);
            profile(id);
          }}
        />
      )}
    </Paper>
  );
}
export default function Dashboard({
  clientState,
  retry,
  clients,
  candidates,
  live,
  period,
  setPeriod,
  open,
  profile,
  revision,
}: {
  clientState: "loading" | "error" | "ready";
  retry: () => void;
  clients: Client[];
  candidates: Candidate[];
  live: boolean;
  period: Period;
  setPeriod: (period: Period) => void;
  open: Open;
  profile: (id: string) => void;
  revision?: number;
}) {
  const { data, feedback } = useContacts<Summary>(
    live ? "view=metrics&period=" + period : null,
    revision,
  );
  const c = updatedSince(clients, period),
    r = updatedSince(candidates, period);
  const mail = data?.mail ?? { total: 0, waiting: 0, reviewed: 0, monthly: 0 };
  return (
    <Stack
      spacing={2}
      sx={{
        overflowY: "auto",
        minHeight: 0,
        flex: 1,
        "& > *": { flexShrink: 0 },
      }}
    >
      <Stack
        direction="row"
        sx={{
          justifyContent: "space-between",
          alignItems: "center",
          gap: 1,
          pt: 1,
          flexWrap: "wrap",
        }}
      >
        <Typography color="text.secondary" sx={{ fontSize: 15 }}>
          Dates use Manila time. Sources use the first contact date.
        </Typography>
        <TextField
          select
          size="small"
          label="Date range"
          value={period}
          sx={{ width: 180 }}
          onChange={(e) => setPeriod(e.target.value as Period)}
        >
          {Object.entries(periods).map(([key, label]) => (
            <MenuItem key={key} value={key}>
              {label}
            </MenuItem>
          ))}
        </TextField>
      </Stack>
      {clientState === "loading" ? (
        <Typography>Loading clients...</Typography>
      ) : clientState === "error" ? (
        <Alert severity="error" action={<Button onClick={retry}>Retry</Button>}>
          Client totals unavailable.
        </Alert>
      ) : (
        <Section
          title="Clients"
          target="Clients"
          period={period}
          open={open}
          stats={[
            ["Total clients", c.length, ""],
            ...clientStatuses.map((s): Stat => [
              s,
              c.filter((x) => x.status === s).length,
              s,
            ]),
          ]}
        />
      )}
      <Section
        title="Recruitment"
        target="Recruits"
        period={period}
        open={open}
        stats={[
          ["Total recruits", r.length, ""],
          ...["In Progress", "Licensed", "Did Not Push Through", "Unknown"].map(
            (s): Stat => [s, r.filter((x) => x.status === s).length, s],
          ),
        ]}
      />
      {feedback}
      {(!live || data) && (
        <>
          <Section
            title="Emails"
            target="Mails"
            period={period}
            open={open}
            stats={[
              ["Total emails", mail.total, ""],
              ["Waiting for review", mail.waiting, "waiting"],
              ["Reviewed", mail.reviewed, "reviewed"],
              ...(period === "all" || period === "year"
                ? [["Received this month", mail.monthly, "", "month"] as Stat]
                : []),
            ]}
          />
          <Sources
            counts={data?.sources ?? {}}
            period={period}
            live={live}
            profile={profile}
          />
        </>
      )}
    </Stack>
  );
}
