"use client";
import { useState, useEffect } from "react";
import {
  Alert,
  Avatar,
  Box,
  Button,
  Chip,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  MenuItem,
  Paper,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import { Filter, Search, X } from "lucide-react";
import { periods, type Period } from "@/lib/dashboard";
import {
  RecordTable,
  RecordPagination,
  pageSize,
  toolbarSx,
  column,
} from "./record-table";
import { EmptyTableRow } from "./empty-table-row";
import { LoadingState } from "./loading-feedback";
import type { Inquiry, Mailbox } from "./candidate-reviews";

const sources = {
  gmail: "Gmail",
  hire: "Facebook Hire Page",
  inquire: "Facebook Inquire Page",
};
const types = {
  candidate: "Recruits",
  client: "Clients",
};
const statuses = {
  waiting: "Waiting",
  progress: "In progress",
  reviewed: "Reviewed",
};
const filterFields = {
  source: { label: "Source", options: sources },
  category: { label: "Category", options: types },
  status: { label: "Status", options: statuses },
};
type FilterKey = keyof typeof filterFields;
const emptyFilters = { source: "", category: "", status: "", date: "" };
type Filters = typeof emptyFilters;
export const defaultInboxQuery = {
  ...emptyFilters,
  period: "all" as Period,
  q: "",
  size: String(pageSize),
};
export type InboxQuery = typeof defaultInboxQuery;
const date = new Intl.DateTimeFormat("en-PH", {
  dateStyle: "medium",
  timeZone: "Asia/Manila",
});

function Source({ item, mailbox }: { item: Inquiry; mailbox: Mailbox | null }) {
  const gmail = item.channel === "gmail";
  const label = gmail
    ? sources.gmail
    : item.pageKind === "facebook"
      ? sources.hire
      : item.pageKind === "inquiry"
        ? sources.inquire
        : "Facebook";
  const short = gmail
    ? "Gmail"
    : item.pageKind === "facebook"
      ? "FB Hire"
      : item.pageKind === "inquiry"
        ? "FB Inquire"
        : "Facebook";
  const account = gmail && mailbox ? mailbox : item.destination;
  return (
    <Stack
      direction="row"
      title={label}
      aria-label={label}
      role="img"
      sx={{ alignItems: "center", gap: 0.75 }}
    >
      <Avatar
        src={account?.photo}
        alt=""
        slotProps={{ img: { referrerPolicy: "no-referrer" } }}
        sx={{
          width: 27,
          height: 27,
          fontSize: 14,
          fontWeight: 700,
          bgcolor: gmail ? "#fce9ec" : "#e5eefa",
          color: gmail ? "#b51d34" : "#244e83",
        }}
      >
        {(account?.name || (gmail && mailbox?.email) || label)
          .split(/[\s.@_-]+/)
          .filter(Boolean)
          .slice(0, 2)
          .map((w) => w[0])
          .join("")
          .toUpperCase()}
      </Avatar>
      <Box
        component="span"
        sx={{
          fontSize: 14,
          display: "none",
          "@container (min-width: 570px)": { display: "inline" },
        }}
      >
        {short}
      </Box>
    </Stack>
  );
}

function FilterDialog({
  mails,
  filters,
  apply,
  close,
}: {
  mails: boolean;
  filters: Filters;
  apply: (filters: Filters) => void;
  close: () => void;
}) {
  const [draft, setDraft] = useState<Filters>({
    source: filters.source,
    category: filters.category,
    status: filters.status,
    date: filters.date,
  });
  return (
    <Dialog
      open
      onClose={close}
      maxWidth="sm"
      aria-labelledby="inbox-filter-title"
    >
      <DialogTitle id="inbox-filter-title">
        {mails ? "Filter mails" : "Filter items for review"}
        <IconButton
          aria-label="Close filters"
          onClick={close}
          sx={{ position: "absolute", right: 12, top: 12 }}
        >
          <X />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers>
        <Box
          sx={{
            display: "grid",
            gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
            gap: 3,
            pt: 1,
          }}
        >
          {(Object.keys(filterFields) as FilterKey[])
            .filter((key) => !mails || key === "status")
            .map((key) => (
              <TextField
                key={key}
                select
                label={filterFields[key].label}
                value={draft[key] || "all"}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    [key]: e.target.value === "all" ? "" : e.target.value,
                  })
                }
              >
                <MenuItem value="all">All</MenuItem>
                {Object.entries(filterFields[key].options).map(
                  ([value, label]) =>
                    mails && value === "progress" ? null : (
                      <MenuItem value={value} key={value}>
                        {label}
                      </MenuItem>
                    ),
                )}
              </TextField>
            ))}
          <TextField
            label="Received in Manila"
            type="date"
            slotProps={{ inputLabel: { shrink: true } }}
            value={draft.date}
            onChange={(e) => setDraft({ ...draft, date: e.target.value })}
          />
        </Box>
      </DialogContent>
      <DialogActions sx={{ flexWrap: "wrap" }}>
        <Button sx={{ mr: "auto" }} onClick={() => setDraft(emptyFilters)}>
          Clear filters
        </Button>
        <Button onClick={close}>Cancel</Button>
        <Button variant="contained" onClick={() => apply(draft)}>
          Apply filters
        </Button>
      </DialogActions>
    </Dialog>
  );
}

export default function InboxTable({
  mails,
  query,
  change,
  items,
  total,
  page,
  setPage,
  open,
  mailbox,
  error,
  retry,
}: {
  mails: boolean;
  query: InboxQuery;
  change: (next: InboxQuery) => void;
  items?: Inquiry[];
  total?: number;
  page: number;
  setPage: (p: number) => void;
  open: (id: string) => void;
  mailbox: Mailbox | null;
  error: string;
  retry: () => void;
}) {
  const title = mails ? "Mails" : "For Review";
  const [showFilters, setShowFilters] = useState(false);
  const [search, setSearch] = useState(query.q);
  useEffect(() => {
    if (search.trim() === query.q) return;
    const timer = window.setTimeout(
      () => change({ ...query, q: search.trim() }),
      250,
    );
    return () => clearTimeout(timer);
  }, [search, query, change]);
  const active = (Object.keys(emptyFilters) as (keyof Filters)[]).filter(
    (k) => query[k],
  );
  const filtered = !!(active.length || query.period !== "all" || query.q);
  const count = total ?? items?.length ?? 0;
  return (
    <>
      <Paper
        component="section"
        aria-label={title + " messages"}
        variant="outlined"
        sx={{
          display: "flex",
          flexDirection: "column",
          flex: 1,
          minHeight: 0,
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            ...toolbarSx,
            flexShrink: 0,
            borderBottom: "1px solid",
            borderColor: "divider",
            maxHeight: "45%",
            overflowY: "auto",
          }}
        >
          <Box
            sx={{
              display: "flex",
              gap: 2,
              alignItems: "center",
              flexWrap: "wrap",
            }}
          >
            <TextField
              label={mails ? "Search mails" : "Search for review"}
              placeholder={
                mails
                  ? "Subject, email, or message"
                  : "Name, subject, or message"
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              sx={{ flex: "1 1 280px" }}
              slotProps={{
                htmlInput: { maxLength: 200 },
                input: {
                  startAdornment: (
                    <InputAdornment position="start">
                      <Search size={22} />
                    </InputAdornment>
                  ),
                },
              }}
            />
            <Button
              variant="outlined"
              startIcon={<Filter size={21} />}
              onClick={() => setShowFilters(true)}
            >
              Filters{active.length ? " (" + active.length + ")" : ""}
            </Button>
          </Box>
          <Box
            sx={{
              display: "flex",
              flexWrap: "wrap",
              alignItems: "center",
              gap: 1,
              mt: { xs: 2, sm: 1 },
            }}
          >
            <Typography color="text.secondary" sx={{ mr: 1 }}>
              {items
                ? count +
                  " " +
                  (mails
                    ? count === 1
                      ? "message"
                      : "messages"
                    : count === 1
                      ? "inquiry"
                      : "inquiries")
                : error
                  ? title + " unavailable"
                  : mails
                    ? "Loading messages..."
                    : "Loading inquiries..."}
            </Typography>
            {query.period !== "all" && (
              <Chip
                label={"Received: " + periods[query.period]}
                onDelete={() => change({ ...query, period: "all" })}
              />
            )}{" "}
            {active.map((k) => {
              const label = k === "date" ? "Received" : filterFields[k].label;
              const value =
                k === "date"
                  ? query.date
                  : (filterFields[k].options as Record<string, string>)[
                      query[k]
                    ];
              return (
                <Chip
                  key={k}
                  variant="outlined"
                  label={label + ": " + value}
                  onDelete={() => change({ ...query, [k]: "" })}
                />
              );
            })}
            {active.length > 0 && (
              <Button
                onClick={() =>
                  change({ ...query, ...emptyFilters, period: "all" })
                }
              >
                Clear filters
              </Button>
            )}
          </Box>
          {error && (
            <Alert
              severity="error"
              sx={{ mt: 2 }}
              action={<Button onClick={retry}>Retry</Button>}
            >
              {error}
            </Alert>
          )}
        </Box>
        {!items && !error && (
          <LoadingState label={"Loading " + title + "..."} />
        )}
        {items && (
          <RecordTable>
            <Table
              stickyHeader
              aria-label={title}
              sx={{
                tableLayout: "fixed",
                width: "100%",
                ...(!items.length && {
                  height: "100%",
                  "& thead": { height: "1px" },
                }),
                "& td, & th": { overflowWrap: "anywhere" },
              }}
            >
              <TableHead>
                <TableRow>
                  <TableCell
                    sx={{
                      width: mails ? "22%" : "18%",
                      "@container (max-width: 560px)": { width: "33%" },
                    }}
                  >
                    {mails ? "Subject" : "Name"}
                  </TableCell>
                  {mails ? (
                    <TableCell sx={column(485, "21%")}>Email</TableCell>
                  ) : (
                    <TableCell
                      sx={{
                        width: 130,
                        "@container (max-width: 569px)": { width: 46 },
                      }}
                    >
                      Source
                    </TableCell>
                  )}
                  {!mails && (
                    <TableCell sx={column(1030, "16%")}>Subject</TableCell>
                  )}
                  <TableCell>Message</TableCell>
                  <TableCell sx={column(770, 122)}>Received</TableCell>
                  <TableCell sx={column(570, 100)}>Status</TableCell>
                </TableRow>
              </TableHead>
              <TableBody>
                {items.map((item) => {
                  const at = new Date(item.receivedAt);
                  const status = item.reviewed
                    ? "reviewed"
                    : item.inProgress
                      ? "progress"
                      : "waiting";
                  const statusLabel = (
                    <Typography
                      sx={{
                        fontSize: 16,
                        fontWeight: 500,
                        color:
                          status === "reviewed"
                            ? "#237345"
                            : status === "progress"
                              ? "#245eb2"
                              : "#924700",
                      }}
                    >
                      {statuses[status]}
                    </Typography>
                  );
                  const heading = mails ? item.subject || item.name : item.name;
                  return (
                    <TableRow
                      hover
                      key={item.id}
                      tabIndex={0}
                      onClick={() => open(item.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault();
                          open(item.id);
                        }
                      }}
                      sx={{
                        cursor: "pointer",
                        "&:focus-visible": {
                          outline: "2px solid",
                          outlineColor: "primary.main",
                          outlineOffset: -2,
                        },
                      }}
                    >
                      <TableCell title={heading} sx={{ fontWeight: 600 }}>
                        {heading}
                      </TableCell>
                      {mails ? (
                        <TableCell sx={column(485)} title={item.sender}>
                          {item.sender}
                        </TableCell>
                      ) : (
                        <TableCell>
                          <Source item={item} mailbox={mailbox} />
                        </TableCell>
                      )}
                      {!mails && (
                        <TableCell sx={column(1030)} title={item.subject}>
                          {item.subject || "--"}
                        </TableCell>
                      )}
                      <TableCell>{item.message}</TableCell>
                      <TableCell sx={column(770)}>
                        <Box component="span" sx={{ fontSize: 14 }}>
                          {date.format(at)}
                        </Box>
                      </TableCell>
                      <TableCell sx={column(570)}>{statusLabel}</TableCell>
                    </TableRow>
                  );
                })}
                {!items.length && (
                  <EmptyTableRow
                    columns={mails ? 5 : 6}
                    message={
                      filtered
                        ? mails
                          ? "No messages match your search or filters."
                          : "No inquiries match your search or filters."
                        : mails
                          ? "No portfolio messages yet"
                          : "No inquiries yet"
                    }
                    action={null}
                  />
                )}
              </TableBody>
            </Table>
          </RecordTable>
        )}
        <RecordPagination
          count={count}
          page={items ? page : 0}
          change={setPage}
        />
      </Paper>
      {showFilters && (
        <FilterDialog
          mails={mails}
          filters={query}
          close={() => setShowFilters(false)}
          apply={(draft) => {
            setShowFilters(false);
            change({ ...query, ...draft });
          }}
        />
      )}
    </>
  );
}
