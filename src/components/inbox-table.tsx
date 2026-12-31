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
import RecordNotes from "./record-notes";
import { Globe, Filter, Search, X } from "lucide-react";
import { useContacts } from "./contacts";
import { periods, type Period, type Account } from "@/lib/dashboard";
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
  website: "Website",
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

type PageAvatars = { hire?: Account; inquire?: Account };
export function useReviewPages(items?: Inquiry[]) {
  // Demo rows have no reply destination. Share one read-only Page lookup.
  const needsPages = items?.some(
    (item) =>
      item.channel === "facebook" && item.pageKind && !item.destination?.photo,
  );
  const { data: pages } = useContacts<PageAvatars>(
    needsPages ? "view=avatars" : null,
  );

  return pages;
}
export function sourceAccount(
  item: Inquiry,
  mailbox: Mailbox | null,
  pages?: PageAvatars,
): Account | undefined {
  if (item.channel !== "facebook")
    return mailbox?.photo
      ? mailbox
      : item.destination?.photo
        ? item.destination
        : (mailbox ?? item.destination);
  const page =
    item.pageKind === "facebook"
      ? pages?.hire
      : item.pageKind === "inquiry"
        ? pages?.inquire
        : undefined;
  return item.destination?.photo
    ? item.destination
    : (page ?? item.destination);
}
function Source({
  item,
  mailbox,
  pages,
}: {
  item: Inquiry;
  mailbox: Mailbox | null;
  pages?: PageAvatars;
}) {
  if (item.channel === "website")
    return (
      <Box
        role="img"
        aria-label="Website"
        title="Website"
        sx={{ display: "flex", alignItems: "center", gap: 0.75, fontSize: 14 }}
      >
        <Globe color="#087969" size={24} />
        <Box
          component="span"
          sx={{ "@container (max-width:569px)": { display: "none" } }}
        >
          Website
        </Box>
      </Box>
    );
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
  const account = sourceAccount(item, mailbox, pages);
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
  filters,
  apply,
  close,
}: {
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
        Filter items for review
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
          {(Object.keys(filterFields) as FilterKey[]).map((key) => (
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
                ([value, label]) => (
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
  query,
  change,
  items,
  total,
  page,
  setPage,
  open,
  mailbox,
  pages,
  error,
  retry,
  noteProps,
}: {
  query: InboxQuery;
  change: (next: InboxQuery) => void;
  items?: Inquiry[];
  total?: number;
  page: number;
  setPage: (p: number) => void;
  open: (id: string) => void;
  mailbox: Mailbox | null;
  pages?: PageAvatars;
  error: string;
  retry: () => void;
  noteProps: (item: Inquiry) => React.ComponentProps<typeof RecordNotes>;
}) {
  const title = "For Review";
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
              label="Search for review"
              placeholder="Name, email, subject, message, or notes"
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
                ? count + (count === 1 ? " message" : " messages")
                : error
                  ? title + " unavailable"
                  : "Loading messages..."}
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
                      width: "16%",
                      "@container (max-width:560px)": { width: "28%" },
                    }}
                  >
                    Name
                  </TableCell>
                  <TableCell
                    sx={{
                      width: 126,
                      "@container (max-width:569px)": { width: 46 },
                    }}
                  >
                    Source
                  </TableCell>
                  <TableCell sx={column(1210, "14%")}>Subject</TableCell>
                  <TableCell>Message</TableCell>
                  <TableCell sx={column(850, 83)}>Type</TableCell>
                  <TableCell sx={column(1050, 120)}>Received</TableCell>
                  <TableCell sx={column(600, 104)}>Status</TableCell>
                  <TableCell
                    sx={{
                      width: "16%",
                      "@container (max-width:600px)": { width: "27%" },
                    }}
                  >
                    Notes
                  </TableCell>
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
                  const heading = item.name;
                  return (
                    <TableRow
                      hover
                      key={item.id}
                      tabIndex={0}
                      onClick={() => open(item.id)}
                      onKeyDown={(e) => {
                        if (
                          e.currentTarget === e.target &&
                          (e.key === "Enter" || e.key === " ")
                        ) {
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
                      <TableCell>
                        <Source item={item} mailbox={mailbox} pages={pages} />
                      </TableCell>
                      <TableCell sx={column(1210)} title={item.subject}>
                        {item.subject && item.subject !== heading
                          ? item.subject
                          : "--"}
                      </TableCell>
                      <TableCell title={item.message}>{item.message}</TableCell>
                      <TableCell sx={column(880)}>
                        {item.category === "candidate"
                          ? "Recruit"
                          : item.category === "client"
                            ? "Client"
                            : "General"}
                      </TableCell>
                      <TableCell sx={column(1050)}>
                        <Box component="span" sx={{ fontSize: 14 }}>
                          {date.format(at)}
                        </Box>
                      </TableCell>
                      <TableCell sx={column(600)}>{statusLabel}</TableCell>
                      <RecordNotes {...noteProps(item)} />
                    </TableRow>
                  );
                })}
                {!items.length && (
                  <EmptyTableRow
                    columns={8}
                    message={
                      filtered
                        ? "No messages match your search or filters."
                        : "No messages yet"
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
