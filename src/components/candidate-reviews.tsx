"use client";
import type { Account } from "@/lib/dashboard";
import { useState, useEffect } from "react";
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
  Paper,
  Stack,
  Tooltip,
  Chip,
  Typography,
} from "@mui/material";
import { Check, Mail, Trash2, X } from "lucide-react";
import type { Details } from "@/lib/messenger-extract";
import { requestJson } from "@/lib/request";
import { LoadingState } from "./loading-feedback";

import type { Period } from "@/lib/dashboard";
import { ClientDialog } from "./clients-page";
import CandidateDialog, { createCandidate } from "./candidate-dialog";
import type { Candidate } from "@/lib/model";
import type { Client } from "@/lib/agency";
import RecordNotes from "./record-notes";
import InboxTable, {
  sourceAccount,
  useReviewPages,
  defaultInboxQuery,
  type InboxQuery,
} from "./inbox-table";
type Target = "candidate" | "client";
export type Inquiry = {
  addedTo?: Target;
  notes?: string;
  hasCv?: boolean;
  prefill?: Details & {
    name: string;
    email: string;
    phone: string;
    address: string;
  };
  pageKind?: "facebook" | "inquiry";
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
  mailCount?: number;
  total?: number;
  items?: Inquiry[];
  drafts?: Draft[];
  more?: boolean;
};
type View = "waiting" | "drafts" | null;
export type Mailbox = { email: string; name?: string; photo?: string };
const categoryLabels = { candidate: "Recruits", client: "Clients" };
type Category = "candidate" | "client" | "general";

export default function CandidateReviews({
  live,
  visible,
  websiteOnly,
  onAdded,
  initialStatus,
  initialRange,
  onMailCount,
  onCount,
  inline = false,
  view: modalView,
  onChange,
}: {
  live: boolean;
  visible: boolean;
  websiteOnly: boolean;
  onAdded: (kind: Target) => void;
  initialStatus: string;
  initialRange: Period;
  onMailCount: (n: number) => void;
  onCount: (n: number) => void;
  inline?: boolean;
  view: View;
  onChange: (view: View) => void;
}) {
  const view = inline ? "waiting" : modalView;
  const [count, setCount] = useState<number>();
  const [counts, setCounts] = useState<Data["counts"]>();
  const [query, setQuery] = useState<InboxQuery>({
    ...defaultInboxQuery,
    status: initialStatus,
    source: websiteOnly ? "website" : "",
    period: initialRange,
  });
  const tab = query.category || "all";
  const filterString = inline
    ? new URLSearchParams(
        Object.entries(query).filter(
          ([key, value]) => key !== "category" && !!value,
        ),
      ).toString()
    : "";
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
    setTarget(undefined);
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
        if (result.mailCount !== undefined) onMailCount(result.mailCount);
        if (result.counts) setCounts(result.counts);
        setData(result);
      },
      (reason: Error) => {
        if (current) setError(reason.message);
      },
    );
    return () => {
      current = false;
    };
  }, [
    live,
    page,
    view,
    tab,
    refresh,
    onCount,
    onMailCount,

    filterString,
    inline,
  ]);

  // A cold Apps Script deployment can take several seconds. Load it separately
  // from the queue and share the result across all visible Gmail entries.
  const pages = useReviewPages(visible && live ? data?.items : undefined);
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
      }
      setSelected("");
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
  const [target, setTarget] = useState<Target>();
  const [feedback, setFeedback] = useState("");
  const [noteError, setNoteError] = useState("");
  function noteProps(item: Inquiry) {
    return {
      name: item.name,
      notes: item.notes ?? "",
      busy: pending,
      error: noteError,
      clearError: () => setNoteError(""),
      save: async (notes: string) => {
        setPending(true);
        try {
          await requestJson("/api/recruits", {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              id: item.id,
              version: item.version,
              action: "notes",
              notes,
              previous: item.notes ?? "",
            }),
          });
          setData(
            (d) =>
              d && {
                ...d,
                items: d.items?.map((r) =>
                  r.id === item.id ? { ...r, notes } : r,
                ),
              },
          );
          setRefresh((n) => n + 1);
          return true;
        } catch (e) {
          setNoteError((e as Error).message);
          return false;
        } finally {
          setPending(false);
        }
      },
    };
  }
  if (!visible) return null;
  const messages = data?.items?.filter((item) => item.id === selected);
  const mail = messages?.[0]?.channel === "website";
  const panel = (
    <>
      <DialogContent key={tab + filterString} dividers sx={{ p: 0 }}>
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
                No entries in this category.
              </Typography>
            )}
            {!!messages?.length && (
              <List disablePadding>
                {messages.map((item) => {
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
                      {item.channel === "website" ? (
                        <MailDetails item={item} />
                      ) : (
                        <>
                          {" "}
                          <Box
                            sx={{
                              display: "flex",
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
                                    {item.category !== "general" && (
                                      <Chip
                                        label={categoryLabels[item.category]}
                                        size="small"
                                        variant="outlined"
                                      />
                                    )}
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
                                    dateFormat.format(
                                      new Date(item.receivedAt),
                                    )}
                              </Typography>
                              {item.subject &&
                                item.subject
                                  .replace(/^\[Demo\]\s*/i, "")
                                  .trim()
                                  .toLowerCase() !==
                                  item.message.trim().toLowerCase() && (
                                  <Typography
                                    sx={{ fontSize: 15, fontWeight: 600 }}
                                  >
                                    {item.subject}
                                  </Typography>
                                )}
                              {item.channel === "gmail" &&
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
                                  whiteSpace: "pre-wrap",
                                }}
                              >
                                {item.message}
                              </Typography>
                            </Box>
                          </Box>
                          {item.missing && (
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
                        </>
                      )}{" "}
                      <Box sx={{ px: 3, pb: 2 }}>
                        <Typography sx={{ fontWeight: 600 }}>Notes</Typography>
                        <RecordNotes inline {...noteProps(item)} />
                        {item.hasCv && (
                          <Button
                            component="a"
                            target="_blank"
                            rel="noopener noreferrer"
                            href={"/api/resume?review=1&id=" + item.id}
                          >
                            {"View r\u00e9sum\u00e9"}
                          </Button>
                        )}
                      </Box>
                      <DestinationLink
                        item={item}
                        mailbox={mailbox}
                        account={sourceAccount(item, mailbox, pages)}
                      />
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
                        {item.addedTo ? (
                          <Chip
                            label={
                              item.addedTo === "candidate"
                                ? "Added to Recruits"
                                : "Added to Clients"
                            }
                          />
                        ) : (
                          (["client", "candidate"] as const)
                            .filter(
                              (kind) =>
                                item.category === "general" ||
                                item.category === kind,
                            )
                            .map((kind) => (
                              <Button
                                key={kind}
                                disabled={pending}
                                variant="contained"
                                onClick={() => {
                                  setError("");
                                  setTarget(kind);
                                }}
                              >
                                {kind === "client"
                                  ? "Add to Clients"
                                  : "Add to Recruits"}
                              </Button>
                            ))
                        )}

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
                              item.channel === "website"
                                ? "Delete mail " + (item.subject || item.name)
                                : "Delete review entry for " + item.name
                            }
                            disabled={pending}
                            onClick={() => setDeleting(item)}
                          >
                            <Trash2 size={19} />
                          </IconButton>
                        </Tooltip>
                      </Box>
                    </Box>
                  );
                })}
              </List>
            )}
          </>
        )}
        {view === "drafts" && data?.drafts && <Drafts drafts={data.drafts} />}
        {!inline && (!!page || data?.more) && (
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
        <>
          {feedback && (
            <Alert severity="success" onClose={() => setFeedback("")}>
              {feedback}
            </Alert>
          )}
          {target && messages?.[0] && (
            <TransferDialog
              item={messages[0]}
              target={target}
              busy={pending}
              error={error}
              cancel={() => {
                setTarget(undefined);
                setError("");
              }}
              save={async (fields) => {
                const item = messages[0];
                setPending(true);
                setError("");
                try {
                  await requestJson("/api/recruits", {
                    method: "PATCH",
                    headers: { "Content-Type": "application/json" },
                    body: JSON.stringify({
                      action: target,
                      id: item.id,
                      version: item.version,
                      previous: item.notes ?? "",
                      record: fields,
                    }),
                  });
                  onAdded(target);
                  setFeedback(
                    target === "client"
                      ? "Added to Clients and marked as reviewed."
                      : "Added to Recruits and marked as reviewed.",
                  );
                  setTarget(undefined);
                  setSelected("");
                  setRefresh((n) => n + 1);
                  return true;
                } catch (e) {
                  setError((e as Error).message);
                  return false;
                } finally {
                  setPending(false);
                }
              }}
            />
          )}
          <InboxTable
            pages={pages}
            noteProps={noteProps}
            query={query}
            change={(next) => {
              setQuery(next);
              reset("waiting");
              setRefresh((n) => n + 1);
            }}
            items={live ? data?.items : []}
            total={data?.total}
            page={page}
            setPage={(p) => reset("waiting", p)}
            open={setSelected}
            mailbox={mailbox}
            error={error}
            retry={() => setRefresh((n) => n + 1)}
          />
          <Dialog
            open={!!messages?.length}
            maxWidth="sm"
            aria-labelledby="inquiry-title"
            onClose={() => {
              if (!pending) setSelected("");
            }}
          >
            <DialogTitle id="inquiry-title">
              {mail ? "Mail details" : "Review details"}
              <IconButton
                aria-label={mail ? "Close mail" : "Close review"}
                disabled={pending}
                onClick={() => setSelected("")}
                sx={{ position: "absolute", top: 12, right: 12 }}
              >
                <X />
              </IconButton>
            </DialogTitle>
            {panel}
          </Dialog>
        </>
      ) : (
        <>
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
              <span id="review-title">Applications in progress</span>
              <IconButton aria-label="Close" onClick={() => reset(null)}>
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
          for <strong>{deleting?.name}</strong> from For Review? This cannot be
          undone. Candidate and client records and the original conversation
          will stay intact.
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
function MailDetails({ item }: { item: Inquiry }) {
  const fields = [
    ["Subject", item.subject || item.name],
    ["Email", item.sender],
    ["Phone number", item.fields?.find(([key]) => key === "Phone number")?.[1]],
    ["Received", dateFormat.format(new Date(item.receivedAt))],
    ["Status", item.reviewed ? "Reviewed" : "Waiting"],
  ];
  return (
    <Box sx={{ p: { xs: 2, sm: 3 }, overflowWrap: "anywhere" }}>
      <Box
        component="dl"
        sx={{
          m: 0,
          display: "grid",
          gridTemplateColumns: "auto minmax(0,1fr)",
          gap: 1.25,
          "& dd": { m: 0 },
        }}
      >
        {fields.map(
          ([label, value]) =>
            value && (
              <Box key={label} sx={{ display: "contents" }}>
                <Typography
                  component="dt"
                  color="text.secondary"
                  variant="body2"
                >
                  {label}
                </Typography>
                <Typography
                  component="dd"
                  variant="body2"
                  sx={{ fontWeight: label === "Subject" ? 600 : 400 }}
                >
                  {value}
                </Typography>
              </Box>
            ),
        )}
      </Box>
      <Typography
        sx={{
          borderTop: 1,
          borderColor: "divider",
          pt: 2,
          mt: 2,
          whiteSpace: "pre-wrap",
        }}
      >
        {item.message}
      </Typography>
    </Box>
  );
}
function DestinationLink({
  item,
  account,
  mailbox,
}: {
  item: Inquiry;
  account?: Account;
  mailbox: Mailbox | null;
}) {
  const facebook = item.channel === "facebook";
  const inboxOnly = !item.destination;
  let destination =
    item.destination ??
    (facebook
      ? { name: "Messenger", href: "https://www.messenger.com/" }
      : { name: "Gmail", href: "https://mail.google.com/mail/#inbox" });
  if (item.channel === "gmail" && mailbox?.email && !inboxOnly) {
    const url = new URL(destination.href);
    url.searchParams.set("authuser", mailbox.email);
    destination = {
      href: url.href,
      photo: mailbox.photo,
      name: mailbox.name || mailbox.email,
    };
  }
  return (
    <Box sx={{ px: { xs: 2, sm: 3 }, pb: 1 }}>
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
            src={account?.photo}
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
            {(account?.name || destination.name)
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
          {facebook ? "Open in Messenger" : "Open in Gmail"}
        </Box>
      </Button>
      {!inboxOnly && item.channel === "website" ? (
        <Typography variant="body2" color="text.secondary">
          Searches for the notification in the signed-in Gmail account.
        </Typography>
      ) : null}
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

function TransferDialog({
  item,
  target,
  busy,
  error,
  cancel,
  save,
}: {
  item: Inquiry;
  target: Target;
  busy: boolean;
  error: string;
  cancel: () => void;
  save: (record: Candidate | Client) => Promise<boolean>;
}) {
  const [defaults] = useState(() => {
    const p = item.prefill;
    const name = p?.name?.trim() ?? "";
    const parts = name.split(/\s+/);
    const source =
      item.pageKind === "facebook"
        ? "hire"
        : item.pageKind === "inquiry"
          ? "inquire"
          : item.channel;
    const common = {
      source,
      email: p?.email ?? "",
      phone: p?.phone ?? "",
      notes: item.notes ?? "",
    } as const;
    const client: Client = {
      ...common,
      id: crypto.randomUUID(),
      updatedAt: new Date().toISOString(),
      status: "New",
      name,
      address: p?.address ?? "",
    };
    const candidate: Candidate = {
      ...createCandidate(),
      ...common,
      firstName:
        p?.firstName ??
        (parts.length > 1 ? parts.slice(0, -1).join(" ") : name),
      lastName: p?.lastName ?? (parts.length > 1 ? parts.at(-1)! : ""),
      birthDate: p?.birthDate ?? "",
      age: p?.age ?? null,
      degree: p?.degree ?? "",
      employment: p?.employment ?? "",
      residence: p?.address ?? "",
      notes: [p?.notes, item.notes].filter(Boolean).join("\n"),
    };
    return { client, candidate };
  });
  return target === "client" ? (
    <ClientDialog
      transfer
      isNew
      client={defaults.client}
      data={{ busy, error, save }}
      onClose={cancel}
    />
  ) : (
    <CandidateDialog
      transfer
      isNew
      candidate={defaults.candidate}
      busy={busy}
      error={error}
      hasResume={!!item.hasCv}
      onClose={cancel}
      onSave={save}
    />
  );
}
