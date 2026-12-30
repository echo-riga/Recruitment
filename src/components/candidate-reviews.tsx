"use client";
import { useState, useEffect, useRef } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  List,
  ListItemButton,
  Paper,
  Stack,
  Tab,
  Tabs,
  Tooltip,
  TextField,
  MenuItem,
  Chip,
  Typography,
} from "@mui/material";
import { Bell, Check, Mail, Trash2, X } from "lucide-react";
import type { Details } from "@/lib/messenger-extract";
import { requestJson } from "@/lib/request";
import { LoadingState } from "./loading-feedback";

type Inquiry = {
  category: Category;
  subject?: string;
  sender?: string;
  id: string;
  version: string;
  receivedAt: string;
  missing?: string[];
  fields?: [string, string][];
  channel: "facebook" | "gmail" | "website";
  pageLabel?: string;
  destination?: { name: string; photo?: string; href: string };
  name: string;
  message: string;
  photo?: string;
  reviewed: boolean;
  inProgress?: boolean;
};
type Data = {
  counts?: Record<Category, number>;
  count?: number;
  unseen?: boolean;
  items?: Inquiry[];
  drafts?: Draft[];
  more?: boolean;
};
type View = "waiting" | "drafts" | null;
type Mailbox = { email: string; name?: string; photo?: string };
const tabs = {
  candidate: "Candidates",
  client: "Potential clients",
  general: "General inquiries",
} as const;
type Category = keyof typeof tabs;

export default function CandidateReviews({
  live,
  visible,
  onUnseen,
  onCount,
  inline = false,
  onProfile,
  view: modalView,
  onChange,
}: {
  live: boolean;
  visible: boolean;
  onUnseen: (unseen: boolean) => void;
  onCount: (n: number) => void;
  inline?: boolean;
  onProfile: (id: string) => void;
  view: View;
  onChange: (view: View) => void;
}) {
  const view = inline ? "waiting" : modalView;
  const closeButton = useRef<HTMLButtonElement>(null);
  const [count, setCount] = useState<number>();
  const [counts, setCounts] = useState<Data["counts"]>();
  const [chosen, setTab] = useState<Category>("candidate");
  const [inboxTab, setInboxTab] = useState<Category | "all">("all");
  const tab = inline ? inboxTab : chosen;
  const [filters, setFilters] = useState({ source: "", status: "", date: "" });
  const filterString = inline
    ? new URLSearchParams(
        Object.entries(filters).filter(([, v]) => v),
      ).toString()
    : "";
  const filter = (k: keyof typeof filters, v: string) => {
    setFilters({ ...filters, [k]: v === "all" ? "" : v });
    reset("waiting");
  };
  const [page, setPage] = useState(0);
  const [data, setData] = useState<Data>();
  const [mailbox, setMailbox] = useState<Mailbox | null>(null);
  const [selected, setSelected] = useState("");
  const [deleting, setDeleting] = useState<Inquiry>();
  const [error, setError] = useState("");
  const [pending, setPending] = useState(false);
  const [refresh, setRefresh] = useState(0);
  function reset(next: View, p = 0) {
    setDeleting(undefined);
    setSelected("");
    setPage(p);
    setData(undefined);
    setError("");
    if (!inline) onChange(next);
  }
  useEffect(() => {
    setPage(0);
    setData(undefined);
    setSelected("");
    setDeleting(undefined);
  }, [inline]);
  useEffect(() => {
    if (!live) return;
    let current = true;
    const url =
      "/api/recruits?view=" +
      (view ?? "count") +
      "&page=" +
      page +
      (view === "waiting" ? "&tab=" + tab + "&" + filterString : "");
    void requestJson<Data>(url).then(
      (result) => {
        if (!current) return;
        setError("");
        if (page && !result.items?.length && !result.drafts?.length) {
          setPage(0);
          setData(undefined);
          return;
        }
        if (result.count !== undefined) {
          setCount(result.count);
          onCount(result.count);
        }
        if (result.counts) setCounts(result.counts);
        if (result.unseen !== undefined) onUnseen(result.unseen);
        setData(result);
      },
      (reason: Error) => {
        if (current) setError(reason.message);
      },
    );
    return () => {
      current = false;
    };
  }, [live, page, view, tab, refresh, onUnseen, onCount, filterString, inline]);

  // A cold Apps Script deployment can take several seconds. Load it separately
  // from the queue and share the result across all visible Gmail entries.
  const showMailbox =
    live &&
    visible &&
    view === "waiting" &&
    data?.items?.some((item) => item.channel !== "facebook");
  useEffect(() => {
    if (!showMailbox) return;
    let current = true;
    const load = () => {
      if (document.hidden) return;
      void requestJson<Mailbox | null>("/api/recruits?view=mailbox").then(
        (profile) => {
          if (current) setMailbox(profile);
        },
        () => {
          if (current) setMailbox(null);
        },
      );
    };
    load();
    const timer = window.setInterval(load, 300000);
    document.addEventListener("visibilitychange", load);
    return () => {
      current = false;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", load);
    };
  }, [showMailbox]);

  useEffect(() => {
    if (!live) return;
    const reload = () => {
      if (!document.hidden) setRefresh((n) => n + 1);
    };
    const timer = window.setInterval(reload, 30000);
    document.addEventListener("visibilitychange", reload);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", reload);
    };
  }, [live]);

  async function update(
    { id, version, reviewed, category }: Inquiry,
    action: "reviewed" | "delete",
  ) {
    setPending(true);
    try {
      await requestJson("/api/recruits", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ id, version, action }),
      });
      // Reflect the successful change while the refreshed list loads profiles.
      if (!reviewed && counts?.[category] && count) {
        setCounts({ ...counts, [category]: counts[category] - 1 });
        setCount(count - 1);
        onCount(count - 1);
        onUnseen(count > 1);
      }
      if (action === "delete") {
        closeButton.current?.focus({ preventScroll: true });
        setSelected("");
      }
      setData(
        (previous) =>
          previous && {
            ...previous,
            items: previous.items?.flatMap((row) => {
              if (row.id !== id || row.version !== version) return [row];
              return action === "delete" ? [] : [{ ...row, reviewed: true }];
            }),
          },
      );
      setRefresh((n) => n + 1);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setDeleting(undefined);
      setPending(false);
    }
  }
  // Keep polling the shared menu notification on every workspace page.
  if (!visible) return null;
  const label =
    view === "drafts" ? "Applications in progress" : "Waiting for review";
  const number = live ? (count ?? (error ? "!" : "...")) : 0;
  const panel = (
    <>
      {view === "waiting" && (
        <Tabs
          value={tab}
          aria-label="Review categories"
          variant="fullWidth"
          onChange={(_, next: Category | "all") => {
            if (inline) setInboxTab(next);
            else if (next !== "all") setTab(next);
            reset("waiting");
          }}
          sx={{
            flexShrink: 0,
            "& .MuiTab-root": {
              minWidth: 0,
              px: 0.5,
              py: 1,
              minHeight: 72,
              textTransform: "none",
              fontSize: { xs: 12, sm: 14 },
              lineHeight: 1.25,
            },
          }}
        >
          {(
            Object.keys(inline ? { all: "All", ...tabs } : tabs) as (
              Category | "all"
            )[]
          ).map((key) => (
            <Tab
              key={key}
              value={key}
              disabled={pending}
              id={"review-tab-" + key}
              aria-controls="review-panel"
              label={
                <Stack spacing={0.5} sx={{ alignItems: "center" }}>
                  <Box
                    sx={{
                      fontWeight: 700,
                      fontSize: 14,
                      lineHeight: "22px",
                      borderRadius: 4,
                      minWidth: 28,
                      px: 1,
                      bgcolor: tab === key ? "primary.main" : "action.hover",
                      color:
                        tab === key ? "primary.contrastText" : "text.secondary",
                    }}
                  >
                    {(key === "all" ? count : counts?.[key]) ??
                      (live ? "…" : 0)}
                  </Box>
                  <Box
                    sx={{
                      minHeight: { xs: 30, sm: 18 },
                      display: "grid",
                      placeItems: "center",
                    }}
                  >
                    {key === "all" ? "All" : tabs[key]}
                  </Box>
                </Stack>
              }
            />
          ))}
        </Tabs>
      )}
      {inline && (
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr 1fr", sm: "1fr 1fr 1fr" },
            gap: 1.5,
            p: 2,
          }}
        >
          <TextField
            select
            label="Source"
            size="small"
            value={filters.source || "all"}
            onChange={(e) => filter("source", e.target.value)}
          >
            <MenuItem value="all">All sources</MenuItem>
            <MenuItem value="website">Website</MenuItem>
            <MenuItem value="gmail">Gmail</MenuItem>
            <MenuItem value="facebook">Messenger</MenuItem>
          </TextField>
          <TextField
            select
            label="Status"
            size="small"
            value={filters.status || "all"}
            onChange={(e) => filter("status", e.target.value)}
          >
            <MenuItem value="all">All statuses</MenuItem>
            <MenuItem value="waiting">Waiting</MenuItem>
            <MenuItem value="progress">In progress</MenuItem>
            <MenuItem value="reviewed">Reviewed</MenuItem>
          </TextField>
          <TextField
            type="date"
            size="small"
            sx={{ gridColumn: { xs: "1/-1", sm: "auto" } }}
            label="Received in Manila"
            slotProps={{ inputLabel: { shrink: true } }}
            value={filters.date}
            onChange={(e) => filter("date", e.target.value)}
          />
        </Box>
      )}
      <DialogContent
        key={tab + filterString}
        dividers
        sx={{ p: 0, ...(inline ? { flex: "1 0 260px" } : {}) }}
        {...(view === "waiting"
          ? {
              role: "tabpanel",
              id: "review-panel",
              "aria-labelledby": "review-tab-" + tab,
            }
          : {})}
      >
        {error && (
          <Alert
            severity="error"
            action={
              <Button size="small" onClick={() => setRefresh((n) => n + 1)}>
                Retry
              </Button>
            }
          >
            {error}
          </Alert>
        )}
        {live && !data && !error && <LoadingState label="Loading..." />}
        {view === "waiting" && (
          <>
            {(!live || data?.items?.length === 0) && (
              <Typography
                sx={{ p: 4, textAlign: "center" }}
                color="text.secondary"
              >
                {inline
                  ? "No inquiries match these filters."
                  : "No entries in this category."}
              </Typography>
            )}
            {!!data?.items?.length && (
              <List disablePadding>
                {data.items.map((item) => {
                  const expanded = selected === item.id;
                  return (
                    <Box
                      key={item.id}
                      component="li"
                      sx={{
                        "&:not(:last-child)": {
                          borderBottom: 1,
                          borderColor: "divider",
                        },
                      }}
                    >
                      <ListItemButton
                        aria-expanded={expanded}
                        onClick={() => setSelected(expanded ? "" : item.id)}
                        sx={{
                          px: { xs: 2, sm: 3 },
                          py: 2,
                          alignItems: "flex-start",
                          gap: 1.75,
                        }}
                      >
                        <Avatar
                          src={item.photo}
                          alt=""
                          slotProps={{
                            img: { referrerPolicy: "no-referrer" },
                          }}
                          sx={{
                            width: 44,
                            height: 44,
                            bgcolor: "#e5eefa",
                            color: "#244e83",
                            fontSize: 17,
                            fontWeight: 600,
                          }}
                        >
                          {item.name
                            .split(/\s+/)
                            .slice(0, 2)
                            .map((word) => word[0])
                            .join("")
                            .toUpperCase()}
                        </Avatar>
                        <Box sx={{ minWidth: 0, overflowWrap: "anywhere" }}>
                          <Stack
                            direction="row"
                            sx={{
                              alignItems: "center",
                              flexWrap: "wrap",
                              columnGap: 1,
                            }}
                          >
                            <Typography
                              sx={{
                                fontSize: 17,
                                fontWeight: item.reviewed ? 500 : 700,
                              }}
                            >
                              {item.name}
                            </Typography>
                            {inline && (
                              <>
                                <Chip
                                  label={
                                    item.category === "candidate"
                                      ? "Candidate"
                                      : item.category === "client"
                                        ? "Potential client"
                                        : "General inquiry"
                                  }
                                  size="small"
                                  variant="outlined"
                                />
                                {!item.reviewed && (
                                  <Chip
                                    size="small"
                                    sx={{
                                      bgcolor: "#fff0d8",
                                      color: "#924700",
                                    }}
                                    label={
                                      item.inProgress
                                        ? "In progress"
                                        : "Waiting"
                                    }
                                  />
                                )}
                              </>
                            )}
                            {item.reviewed && (
                              <Typography
                                variant="caption"
                                color="text.secondary"
                                sx={{
                                  display: "inline-flex",
                                  alignItems: "center",
                                  gap: 0.4,
                                }}
                              >
                                <Check size={15} aria-hidden /> Reviewed
                              </Typography>
                            )}
                          </Stack>
                          <Typography
                            component="div"
                            variant="caption"
                            color="text.secondary"
                          >
                            {channelNames[item.channel]}
                            {item.pageLabel && " · " + item.pageLabel}
                            {item.receivedAt &&
                              " · " +
                                dateFormat.format(new Date(item.receivedAt))}
                          </Typography>
                          {item.subject && (
                            <Typography sx={{ fontSize: 15, fontWeight: 600 }}>
                              {item.subject}
                            </Typography>
                          )}
                          {expanded &&
                            item.channel === "gmail" &&
                            item.sender !== item.name && (
                              <Typography variant="body2">
                                {item.sender}
                              </Typography>
                            )}
                          {item.missing && (
                            <Box
                              component="span"
                              sx={{
                                display: "inline-block",
                                mt: 0.6,
                                px: 1,
                                py: 0.25,
                                fontWeight: 600,
                                fontSize: 13,
                                borderRadius: 1,
                                bgcolor: item.missing.length
                                  ? "#fff0d8"
                                  : "#e0f5ea",
                                color: item.missing.length
                                  ? "#924700"
                                  : "#125c39",
                              }}
                            >
                              {item.missing.length
                                ? item.missing.length +
                                  (item.missing.length === 1
                                    ? " field missing"
                                    : " fields missing")
                                : "Complete"}
                            </Box>
                          )}
                          <Typography
                            sx={{
                              mt: 0.3,
                              fontSize: 15,
                              color: "text.secondary",
                              whiteSpace: expanded ? "pre-wrap" : "normal",
                              ...(!expanded && {
                                display: "-webkit-box",
                                WebkitBoxOrient: "vertical",
                                WebkitLineClamp: 2,
                                overflow: "hidden",
                              }),
                            }}
                          >
                            {item.message}
                          </Typography>
                        </Box>
                      </ListItemButton>
                      {expanded &&
                        (item.missing || item.channel === "website") && (
                          <Box
                            sx={{
                              px: { xs: 2, sm: 3 },
                              pb: 2,
                              overflowWrap: "anywhere",
                            }}
                          >
                            <Box
                              component="dl"
                              sx={{
                                m: 0,
                                display: "grid",
                                gridTemplateColumns:
                                  "minmax(80px, 1fr) minmax(0,2fr)",
                                gap: 1,
                                "& dd": { m: 0 },
                              }}
                            >
                              {item.fields?.map(([key, value]) => (
                                <Box key={key} sx={{ display: "contents" }}>
                                  <Typography
                                    component="dt"
                                    variant="body2"
                                    color="text.secondary"
                                  >
                                    {key}
                                  </Typography>
                                  <Typography component="dd" variant="body2">
                                    {value}
                                  </Typography>
                                </Box>
                              ))}
                            </Box>
                            {!!item.missing?.length && (
                              <Typography
                                variant="body2"
                                sx={{ mt: 1, color: "#924700" }}
                              >
                                Still needed: {item.missing.join(", ")}
                              </Typography>
                            )}
                          </Box>
                        )}
                      {item.destination && (!inline || expanded) && (
                        <DestinationLink
                          item={item}
                          destination={item.destination}
                          mailbox={mailbox}
                        />
                      )}
                      {expanded && (
                        <Box
                          sx={{
                            display: "flex",
                            flexWrap: "wrap",
                            justifyContent: "end",
                            px: 2,
                            pb: 1.5,
                            gap: 1,
                            alignItems: "center",
                            "& .MuiButton-root": {
                              minHeight: 38,
                              fontSize: 14,
                              px: 1.5,
                            },
                          }}
                        >
                          <Button
                            variant="outlined"
                            onClick={() => onProfile(item.id)}
                          >
                            View contact
                          </Button>
                          {!item.reviewed && (
                            <Button
                              disabled={pending}
                              variant="contained"
                              onClick={() => void update(item, "reviewed")}
                            >
                              Mark as reviewed
                            </Button>
                          )}
                          <Tooltip title="Delete review entry">
                            <IconButton
                              color="error"
                              aria-label={
                                "Delete review entry for " + item.name
                              }
                              disabled={pending}
                              onClick={() => setDeleting(item)}
                            >
                              <Trash2 size={19} />
                            </IconButton>
                          </Tooltip>
                        </Box>
                      )}
                    </Box>
                  );
                })}
              </List>
            )}
          </>
        )}
        {view === "drafts" && data?.drafts && <Drafts drafts={data.drafts} />}
        {(!!page || data?.more) && (
          <Stack
            direction="row"
            sx={{ justifyContent: "space-between", px: 1 }}
          >
            <Button disabled={!page} onClick={() => reset(view, page - 1)}>
              Previous
            </Button>
            <Button
              disabled={!data?.more}
              onClick={() => reset(view, page + 1)}
            >
              Next
            </Button>
          </Stack>
        )}
      </DialogContent>
    </>
  );
  return (
    <>
      {inline ? (
        <Paper
          component="section"
          aria-label="Inbox messages"
          variant="outlined"
          sx={{
            display: "flex",
            flexDirection: "column",
            minHeight: 0,
            flex: 1,
            overflow: "auto",
          }}
        >
          {panel}
        </Paper>
      ) : (
        <>
          <Tooltip title="Waiting for review">
            <Button
              aria-label={number + " waiting for review"}
              aria-haspopup="dialog"
              onClick={() => {
                setTab(
                  counts?.candidate
                    ? "candidate"
                    : counts?.client
                      ? "client"
                      : counts?.general
                        ? "general"
                        : "candidate",
                );
                reset("waiting");
              }}
              sx={{
                borderRadius: 10,
                minHeight: 36,
                minWidth: 54,
                px: 1.4,
                py: 0.5,
                gap: 0.8,
                fontSize: 16,
                fontWeight: 700,
                bgcolor: count ? "#fff0d8" : "#e8edf5",
                color: count ? "#924700" : "#41536a",
                "&:hover": { bgcolor: count ? "#ffe1aa" : "#d9e3ef" },
              }}
            >
              <Bell size={17} aria-hidden />
              {number}
            </Button>
          </Tooltip>
          <Dialog
            open={!!view}
            onClose={() => reset(null)}
            maxWidth="sm"
            aria-labelledby="review-title"
            slotProps={{
              paper: { sx: { borderRadius: 3, width: "100%", m: 2 } },
            }}
          >
            <DialogTitle
              sx={{
                display: "flex",
                alignItems: "center",
                justifyContent: "space-between",
                gap: 1,
                py: 1.5,
                pr: 1.5,
                fontSize: 22,
              }}
            >
              <span id="review-title">{label}</span>
              <IconButton
                ref={closeButton}
                aria-label="Close"
                onClick={() => reset(null)}
              >
                <X size={22} />
              </IconButton>
            </DialogTitle>
            {panel}
          </Dialog>
        </>
      )}
      <Dialog
        open={!!deleting}
        onClose={() => {
          if (!pending) setDeleting(undefined);
        }}
        aria-labelledby="delete-review-title"
        maxWidth="xs"
      >
        <DialogTitle id="delete-review-title">Delete review entry?</DialogTitle>
        <DialogContent sx={{ overflowWrap: "anywhere" }}>
          Remove the{" "}
          {deleting?.category === "general" && deleting.channel !== "website"
            ? "grouped inquiries"
            : "entry"}{" "}
          for <strong>{deleting?.name}</strong> from{" "}
          {deleting && tabs[deleting.category]}? This cannot be undone.
          Candidate and client records and the original conversation will stay
          intact.
        </DialogContent>
        <DialogActions>
          <Button
            autoFocus
            disabled={pending}
            onClick={() => setDeleting(undefined)}
          >
            Cancel
          </Button>
          <Button
            disabled={pending}
            color="error"
            variant="contained"
            onClick={() => deleting && void update(deleting, "delete")}
          >
            Delete entry
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
function DestinationLink({
  item,
  destination,
  mailbox,
}: {
  item: Inquiry;
  destination: NonNullable<Inquiry["destination"]>;
  mailbox: Mailbox | null;
}) {
  const facebook = item.channel === "facebook";
  if (!facebook && mailbox?.email) {
    const url = new URL(destination.href);
    url.searchParams.set("authuser", mailbox.email);
    destination = {
      href: url.href,
      photo: mailbox.photo,
      name: mailbox.name || mailbox.email,
    };
  }
  return (
    <Box sx={{ ml: { xs: 8.25, sm: 9.25 }, mr: 2, mt: -1, mb: 1 }}>
      <Button
        component="a"
        href={destination.href}
        target="_blank"
        rel="noopener noreferrer"
        sx={{
          maxWidth: "100%",
          textAlign: "left",
          justifyContent: "flex-start",
          textTransform: "none",
          gap: 1.25,
          minHeight: 44,
          color: facebook ? "#075ee4" : "#b51d34",
        }}
      >
        <Box
          component="span"
          sx={{ position: "relative", flexShrink: 0 }}
          aria-hidden="true"
        >
          <Avatar
            src={destination.photo}
            alt=""
            slotProps={{ img: { referrerPolicy: "no-referrer" } }}
            sx={{
              width: 32,
              height: 32,
              fontSize: 13,
              fontWeight: 700,
              bgcolor: facebook ? "#e5eefa" : "#fce9ec",
              color: "inherit",
            }}
          >
            {destination.name
              .split(/[\s.@_-]+/)
              .filter(Boolean)
              .slice(0, 2)
              .map((word) => word[0])
              .join("")
              .toUpperCase()}
          </Avatar>
          <Box
            component="span"
            sx={{
              position: "absolute",
              bottom: -3,
              right: -4,
              bgcolor: "background.paper",
              display: "grid",
              placeItems: "center",
              width: 18,
              height: 18,
              borderRadius: "50%",
            }}
          >
            {facebook ? (
              <svg
                width="16"
                height="16"
                viewBox="0 0 24 24"
                aria-hidden="true"
              >
                <path
                  fill="#0866ff"
                  d="M12 1C5.8 1 1 5.5 1 11.5c0 3.3 1.4 6.2 4 8.1V23l3.6-2A12 12 0 0012 22c6.2 0 11-4.5 11-10.5S18.2 1 12 1Z"
                />
                <path
                  fill="white"
                  d="m4.7 15.3 6-6.5 3.2 2.5 5.4-3.1-6 6.5-3.2-2.5z"
                />
              </svg>
            ) : (
              <Mail size={14} aria-hidden="true" />
            )}
          </Box>
        </Box>
        <Box
          component="span"
          sx={{
            fontSize: 14,
            lineHeight: 1.4,
            overflowWrap: "anywhere",
            minWidth: 0,
          }}
        >
          {facebook
            ? "Open in Messenger"
            : item.channel === "website"
              ? "Compose in Gmail"
              : "Open in Gmail"}
        </Box>
      </Button>
    </Box>
  );
}

type Channel = "gmail" | "facebook";
type Draft = {
  id: string;
  channel: Channel;
  stage: string;
  details: Details;
  hasCv: boolean;
  updatedAt: string;
};
const channelNames = {
  gmail: "Gmail",
  facebook: "Messenger",
  website: "Website",
};
const dateFormat = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeStyle: "short",
  timeZone: "Asia/Manila",
});

function Drafts({ drafts }: { drafts: Draft[] }) {
  return (
    <Stack spacing={2} sx={{ p: 2 }}>
      {!drafts.length && (
        <Typography color="text.secondary">
          No applications in progress on this page.
        </Typography>
      )}
      {drafts.map(({ id, channel, details, stage, hasCv, updatedAt }) => {
        const name = [details.firstName, details.lastName]
          .filter(Boolean)
          .join(" ");
        const fields = [
          ["Birth date", details.birthDate],
          ["Age", details.age],
          ["City of residence", details.residence],
          ["Work location", details.employment],
          ["Course", details.degree],
          ["Mobile number", details.phone],
          ["Email", details.email],
        ].filter(([, value]) => value);
        return (
          <Paper key={id} variant="outlined" sx={{ p: 2 }}>
            <Stack spacing={1}>
              <Typography variant="subtitle1">
                {name || "Name pending"}
              </Typography>
              <Typography variant="body2" color="text.secondary">
                {channelNames[channel]} ·{" "}
                {stage === "review"
                  ? "Pending submission"
                  : stage === "paused"
                    ? "Paused"
                    : "Incomplete"}{" "}
                · {dateFormat.format(new Date(updatedAt))}
              </Typography>
              <Box
                component="dl"
                sx={{
                  m: 0,
                  display: "grid",
                  gridTemplateColumns: "max-content minmax(0, 1fr)",
                  gap: "4px 12px",
                  overflowWrap: "anywhere",
                  "& dd": { m: 0 },
                }}
              >
                {fields.map(([label, value]) => (
                  <Box key={label} sx={{ display: "contents" }}>
                    <Typography component="dt" variant="body2">
                      {label}
                    </Typography>
                    <Typography component="dd" variant="body2">
                      {value}
                    </Typography>
                  </Box>
                ))}
              </Box>
              {hasCv && <Typography variant="body2">CV attached</Typography>}
            </Stack>
          </Paper>
        );
      })}
    </Stack>
  );
}
