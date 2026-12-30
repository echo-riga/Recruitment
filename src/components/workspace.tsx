"use client";
import { EmptyTableRow } from "./empty-table-row";
import { useMemo, useState } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  IconButton,
  InputAdornment,
  ListItemIcon,
  Menu,
  MenuItem,
  Paper,
  Snackbar,
  Stack,
  Table,
  TableBody,
  TableCell,
  TableContainer,
  TableHead,
  TablePagination,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import {
  Inbox,
  Mail,
  LayoutDashboard,
  Users,
  Filter,
  Plus,
  MoreVertical,
  Search,
  Upload,
  Download,
  LogOut,
  ContactRound,
  Settings,
} from "lucide-react";
import {
  emptyFilters,
  filterCandidates,
  getAge,
  labels,
  type Candidate,
  type Filters,
} from "@/lib/model";
import { exportRecords } from "@/lib/spreadsheets";
import { useRecruitment } from "./use-recruitment";
import CandidateDialog, { createCandidate } from "./candidate-dialog";
import ResumeDialog from "./resume-dialog";
import FilterDialog from "./filter-dialog";
import ImportDialog from "./import-dialog";
import ClientsPage from "./clients-page";
import SettingsPage from "./settings-page";
import CandidateReviews from "./candidate-reviews";
import { ContactDashboard, Profile } from "./contacts";
import { useAgency } from "./use-agency";
import { paintLoadingState } from "@/lib/request";

const navItems = [
  { label: "Dashboard", Icon: LayoutDashboard },
  { label: "Inbox", Icon: Inbox },
  { label: "Recruits", Icon: Users },
  { label: "Clients", Icon: ContactRound },
  { label: "Mails", Icon: Mail },
  { label: "Settings", Icon: Settings },
] as const;
type Page = (typeof navItems)[number]["label"];

export default function Workspace() {
  const data = useRecruitment();
  const agency = useAgency(data.mode, data.signedIn);
  const [page, setPage] = useState<Page>("Dashboard"),
    [mailCount, setMailCount] = useState<number>(),
    [waiting, setWaiting] = useState<number>(),
    [record, setRecord] = useState(""),
    [reviewView, setReviewView] = useState<"waiting" | "drafts" | null>(null),
    [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null),
    [search, setSearch] = useState(""),
    [filters, setFilters] = useState<Filters>({ ...emptyFilters }),
    [filterOpen, setFilterOpen] = useState(false),
    [resume, setResume] = useState<Candidate | null>(null),
    [importOpen, setImportOpen] = useState(false),
    [selected, setSelected] = useState<{
      candidate: Candidate;
      isNew: boolean;
    } | null>(null),
    [pageIndex, setPageIndex] = useState(0),
    [rowsPerPage, setRowsPerPage] = useState(10);
  const activeFilters = Object.entries(filters).filter(
    ([key, value]) => key !== "mode" && value,
  );
  const visible = useMemo(
    () =>
      filterCandidates(data.candidates, filters)
        .filter((c) =>
          `${c.firstName} ${c.lastName} ${c.email} ${c.residence}`
            .toLowerCase()
            .includes(search.toLowerCase().trim()),
        )
        .sort((a, b) =>
          `${a.firstName} ${a.lastName}`.localeCompare(
            `${b.firstName} ${b.lastName}`,
          ),
        ),
    [data.candidates, filters, search],
  );
  const currentPage = Math.min(
    pageIndex,
    Math.max(0, Math.ceil(visible.length / rowsPerPage) - 1),
  );
  const openCandidate = (candidate: Candidate, isNew = false) => {
    data.setError("");
    setSelected({ candidate, isNew });
  };
  const addButton = (
    <Button
      variant="contained"
      disabled={data.busy}
      startIcon={<Plus size={22} />}
      onClick={() => openCandidate(createCandidate(), true)}
    >
      Add candidate
    </Button>
  );
  const changePage = (next: Page) => {
    setPage(next);
    setReviewView(null);
    setRecord("");
  };
  const exportFile = (format: "csv" | "xlsx") => {
    setMoreAnchor(null);
    void data.run(
      async () => {
        await paintLoadingState();
        await exportRecords(visible, format);
        data.setNotice(`${visible.length} candidates exported.`);
      },
      format === "xlsx" ? "Preparing Excel export…" : "Preparing CSV export…",
    );
  };
  const modalOpen =
    !!reviewView || filterOpen || importOpen || !!selected || !!resume;
  const openResume = (c: Candidate) => {
    data.setError("");
    setResume(c);
  };
  if (data.mode === "loading")
    return (
      <Box
        sx={{ height: "100dvh", display: "grid", placeItems: "center", p: 4 }}
      >
        {data.error ? (
          <Alert severity="error">
            {data.error}
            <Button onClick={() => location.reload()}>Reload</Button>
          </Alert>
        ) : (
          <Typography
            role="status"
            aria-live="polite"
            aria-busy="true"
            color="primary"
            sx={{
              fontSize: "1.375rem",
              fontWeight: 600,
              "& span": {
                display: "inline-block",
                width: "0.24em",
                height: "0.24em",
                ml: "0.16em",
                borderRadius: "50%",
                bgcolor: "currentColor",
                "@media (prefers-reduced-motion: no-preference)": {
                  animation: "recordDot 1.2s ease-in-out infinite",
                  "&:nth-of-type(2)": { animationDelay: "150ms" },
                  "&:nth-of-type(3)": { animationDelay: "300ms" },
                },
              },
              "@keyframes recordDot": {
                "0%, 40%, 100%": { transform: "translateY(0)" },
                "20%": { transform: "translateY(-0.32em)" },
              },
            }}
          >
            Loading records
            <span aria-hidden="true" />
            <span aria-hidden="true" />
            <span aria-hidden="true" />
          </Typography>
        )}
      </Box>
    );
  if (data.mode === "live" && !data.signedIn)
    return (
      <Box
        sx={{ height: "100dvh", display: "grid", placeItems: "center", p: 3 }}
      >
        <Paper
          variant="outlined"
          sx={{
            p: 4,
            width: "100%",
            maxWidth: 460,
            maxHeight: "100%",
            overflowY: "auto",
          }}
        >
          <Typography variant="h1" sx={{ mb: 3 }}>
            RDFS sign in
          </Typography>
          <Stack
            spacing={3}
            component="form"
            onSubmit={(e) => {
              e.preventDefault();
              const form = new FormData(e.currentTarget);
              void data.login(
                String(form.get("email") ?? ""),
                String(form.get("password") ?? ""),
              );
            }}
          >
            <TextField
              type="email"
              name="email"
              autoComplete="username"
              label="Email"
              required
            />
            <TextField
              type="password"
              name="password"
              autoComplete="current-password"
              label="Password"
              required
            />
            {!data.configured && (
              <Alert severity="warning">
                Sign-in is unavailable. Ask the administrator to check the
                server configuration.
              </Alert>
            )}
            {data.error && <Alert severity="error">{data.error}</Alert>}
            <Button
              type="submit"
              variant="contained"
              loading={data.busy}
              disabled={data.busy || !data.configured}
            >
              Login
            </Button>
          </Stack>
        </Paper>
      </Box>
    );
  const isList = page === "Inbox" || page === "Mails";
  const live = data.mode === "live";

  return (
    <>
      <Box
        component="nav"
        aria-label="Workspace"
        sx={{
          position: "fixed",
          zIndex: 1000,
          bottom: 0,
          left: 0,
          top: { lg: 0 },
          width: { xs: "100%", lg: 224 },
          display: "flex",
          flexDirection: { xs: "row", lg: "column" },
          bgcolor: "white",
          borderTop: { xs: 1, lg: 0 },
          borderRight: { lg: 1 },
          borderColor: "divider",
          pt: { lg: 3 },
          px: { lg: 1.5 },
          pb: "env(safe-area-inset-bottom)",
          overflowY: { lg: "auto" },
        }}
      >
        <Typography
          sx={{
            display: { xs: "none", lg: "flex" },
            alignItems: "center",
            height: 56,
            mb: 3,
            pl: 2,
            fontWeight: 700,
            fontSize: 22,
          }}
        >
          RDFS
        </Typography>
        {navItems.map(({ label, Icon }) => {
          const badge =
            label === "Inbox" ? waiting : label === "Mails" ? mailCount : 0;
          return (
            <Button
              key={label}
              aria-label={label}
              aria-current={page === label ? "page" : undefined}
              disabled={data.busy || agency.busy}
              onClick={() => changePage(label)}
              sx={{
                flex: { xs: "1 1 0", lg: "0 0 auto" },
                minWidth: 0,
                flexDirection: { xs: "column", lg: "row" },
                justifyContent: { lg: "flex-start" },
                minHeight: 56,
                gap: { xs: 0.45, lg: 1.5 },
                fontSize: { xs: "clamp(10px, 2.65vw, 13px)", sm: 14, lg: 16 },
                lineHeight: 1.2,
                mb: { lg: 0.6 },
                p: { xs: 0, lg: 2 },
                borderRadius: { xs: 0, lg: 1 },
                color: page === label ? "primary.main" : "text.secondary",
                bgcolor: page === label ? "#fcecef" : "transparent",
              }}
            >
              <Icon size={20} aria-hidden />
              {label}
              {!!badge && (
                <Box
                  component="span"
                  role="status"
                  aria-label={badge + " waiting in " + label}
                  sx={{
                    position: { xs: "absolute", lg: "static" },
                    top: 2,
                    left: "calc(50% + 6px)",
                    ml: { lg: "auto" },
                    px: 0.6,
                    minWidth: 18,
                    borderRadius: 6,
                    fontSize: { xs: 11, lg: 14 },
                    lineHeight: { xs: "18px", lg: "24px" },
                    bgcolor: "primary.main",
                    color: "white",
                  }}
                >
                  {badge}
                </Box>
              )}
            </Button>
          );
        })}
      </Box>
      <Box
        component="main"
        aria-busy={data.busy || agency.busy}
        sx={{
          maxWidth: 1600,
          mx: "auto",
          ml: { lg: "224px" },
          position: "relative",
          px: { xs: 2, sm: 3, md: 5 },
          pt: 3,
          pb: { xs: "calc(72px + env(safe-area-inset-bottom))", lg: 3 },
          height: "100dvh",
          minHeight: 0,
          display: "flex",
          flexDirection: "column",
          overflow: "hidden",
        }}
      >
        <Box
          sx={{
            minHeight: 56,
            flexShrink: 0,
            display: "flex",
            alignItems: "center",
            justifyContent: "flex-start",
            gap: 1.5,

            mb: 3,
            ...(isList ? { display: "contents" } : {}),
          }}
        >
          <Typography
            component="h1"
            variant="h1"
            sx={{
              fontSize: { xs: "clamp(1.35rem,7vw,2.25rem)", sm: "2.25rem" },
              ...(isList
                ? {
                    minHeight: 56,
                    display: "flex",
                    alignItems: "center",

                    mb: 3,
                  }
                : {}),
            }}
          >
            {page}
          </Typography>
          {live && (
            <Button
              aria-label="Sign out"
              disabled={data.busy || agency.busy}
              onClick={async () => {
                if (await data.logout()) {
                  changePage("Dashboard");
                  setWaiting(undefined);
                  setMailCount(undefined);
                }
              }}
              sx={{
                position: "absolute",
                top: 28,
                right: { xs: 16, sm: 24, md: 40 },
                minWidth: 44,
                minHeight: 44,
                px: 1.25,
                fontSize: 15,
                gap: 1,
                color: "text.secondary",
              }}
            >
              {data.busyLabel === "Signing out\u2026" ? (
                <CircularProgress size={20} aria-label="Signing out" />
              ) : (
                <LogOut size={20} />
              )}
              <Box
                component="span"
                sx={{ display: { xs: "none", sm: "inline" } }}
              >
                Sign out
              </Box>
            </Button>
          )}
          <CandidateReviews
            key={isList ? page : "shortcut"}
            mails={page === "Mails"}
            onMailCount={setMailCount}
            visible={page === "Recruits" || isList}
            inline={isList}
            onProfile={setRecord}
            onCount={setWaiting}
            live={data.mode === "live"}
            view={reviewView}
            onChange={setReviewView}
          />
        </Box>
        {data.error && !modalOpen && (
          <Alert
            severity="error"
            onClose={() => data.setError("")}
            sx={{ mb: 3 }}
          >
            {data.error}
          </Alert>
        )}
        {record && live && (
          <Profile
            key={record}
            record={record}
            close={() => setRecord("")}
            changed={(action) => {
              if (action === "client") agency.retry();
              if (action === "candidate")
                void data.refresh().catch((e) => data.setError(e.message));
            }}
          />
        )}
        {isList ? null : page === "Clients" ? (
          <ClientsPage data={agency} onProfile={live ? setRecord : undefined} />
        ) : page === "Settings" ? (
          <SettingsPage data={agency} />
        ) : page === "Dashboard" ? (
          <Box sx={{ overflowY: "auto", minHeight: 0, flex: 1 }}>
            {live && (
              <ContactDashboard
                mailCount={mailCount}
                waiting={waiting}
                open={changePage}
              />
            )}
            <Box
              sx={{
                display: "grid",
                gridTemplateColumns: {
                  xs: "1fr",
                  sm: "1fr 1fr",
                  lg: "repeat(4,1fr)",
                },
                gap: 3,
              }}
            >
              {[
                { label: "Total candidates", value: data.candidates.length },
                {
                  label: "Licensed advisors",
                  value: data.candidates.filter((c) => c.status === "Licensed")
                    .length,
                },
                {
                  label: "In progress",
                  value: data.candidates.filter(
                    (c) => c.status === "In Progress",
                  ).length,
                },
                {
                  label: "Passed examination",
                  value: data.candidates.filter((c) => c.exam === "Passed")
                    .length,
                },
              ].map((stat) => (
                <Paper
                  key={stat.label}
                  variant="outlined"
                  component="section"
                  aria-label={stat.label}
                  sx={{ p: 3 }}
                >
                  <Typography
                    component="h2"
                    sx={{ fontSize: 21, color: "text.secondary", mb: 2 }}
                  >
                    {stat.label}
                  </Typography>
                  <Typography
                    sx={{ fontSize: 52, fontWeight: 600, lineHeight: 1.2 }}
                  >
                    {stat.value}
                  </Typography>
                </Paper>
              ))}
            </Box>
          </Box>
        ) : (
          <Paper
            variant="outlined"
            sx={{
              overflow: "hidden",
              display: "flex",
              flexDirection: "column",
              flex: 1,
              minHeight: 0,
            }}
          >
            <Box
              sx={{
                p: 3,
                borderBottom: "1px solid",
                borderColor: "divider",
                flexShrink: 0,
                maxHeight: "45%",
                overflowY: "auto",
              }}
            >
              <Box
                sx={{
                  display: "flex",
                  flexWrap: "wrap",
                  alignItems: "center",
                  gap: 2,
                }}
              >
                <TextField
                  label="Search candidates"
                  placeholder="Name, email, or residence"
                  value={search}
                  onChange={(e) => {
                    setSearch(e.target.value);
                    setPageIndex(0);
                  }}
                  sx={{ flex: "1 1 280px" }}
                  slotProps={{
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
                  disabled={data.busy}
                  startIcon={<Filter size={21} />}
                  onClick={() => {
                    data.setError("");
                    setFilterOpen(true);
                  }}
                >
                  Filters
                  {activeFilters.length ? ` (${activeFilters.length})` : ""}
                </Button>
                {addButton}
                <IconButton
                  aria-label="More actions"
                  loading={data.busy && data.busyLabel.includes("export")}
                  aria-haspopup="menu"
                  aria-expanded={!!moreAnchor}
                  onClick={(e) => setMoreAnchor(e.currentTarget)}
                >
                  <MoreVertical size={24} />
                </IconButton>
              </Box>
              <Box
                sx={{
                  display: "flex",
                  alignItems: "center",
                  flexWrap: "wrap",
                  gap: 1,
                  mt: 2.5,
                }}
              >
                <Typography color="text.secondary" sx={{ mr: 1 }}>
                  {visible.length}{" "}
                  {visible.length === 1 ? "candidate" : "candidates"}
                </Typography>
                {activeFilters.length > 0 && (
                  <>
                    <Typography color="text.secondary" sx={{ mr: 1 }}>
                      {filters.mode === "AND"
                        ? "Matching all filters"
                        : "Matching any filter"}
                    </Typography>
                    {activeFilters.map(([key, value]) => (
                      <Chip
                        key={key}
                        variant="outlined"
                        label={`${labels[key]}: ${value === "Unknown" ? "--" : value}`}
                        onDelete={() => {
                          setFilters({ ...filters, [key]: "" });
                          setPageIndex(0);
                        }}
                      />
                    ))}
                    <Button
                      onClick={() => {
                        setFilters({ ...emptyFilters });
                        setPageIndex(0);
                      }}
                    >
                      Clear filters
                    </Button>
                  </>
                )}
              </Box>
            </Box>
            <TableContainer
              sx={{
                position: "relative",
                flex: 1,
                minHeight: 0,
                overflow: "auto",
              }}
            >
              <Table
                stickyHeader
                aria-label="Recruits"
                sx={{
                  width: "100%",
                  tableLayout: "fixed",
                  ...(!visible.length && {
                    height: "100%",
                    "& thead": { height: "1px" },
                  }),
                  "& th, & td": { overflowWrap: "anywhere" },
                }}
              >
                <TableHead>
                  <TableRow>
                    <TableCell sx={{ width: "25%" }}>Name</TableCell>
                    <TableCell sx={{ width: "10%" }}>Age</TableCell>
                    <TableCell>Residence</TableCell>
                    <TableCell>Exam result</TableCell>
                    <TableCell>Status</TableCell>
                    <TableCell sx={{ width: 110 }}>Résumé</TableCell>
                  </TableRow>
                </TableHead>
                <TableBody>
                  {visible
                    .slice(
                      currentPage * rowsPerPage,
                      (currentPage + 1) * rowsPerPage,
                    )
                    .map((c) => (
                      <TableRow
                        key={c.id}
                        hover
                        tabIndex={0}
                        onClick={() => openCandidate(c)}
                        onKeyDown={(e) => {
                          if (
                            e.target === e.currentTarget &&
                            (e.key === "Enter" || e.key === " ")
                          ) {
                            e.preventDefault();
                            openCandidate(c);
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
                        <TableCell
                          aria-label={c.firstName + " " + c.lastName}
                          sx={{ fontWeight: 600 }}
                        >
                          {c.firstName} {c.lastName}{" "}
                          {live && (
                            <Button
                              sx={{
                                display: "block",
                                fontSize: 14,
                                minHeight: 30,
                                p: 0,
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setRecord(c.id);
                              }}
                            >
                              View contact
                            </Button>
                          )}
                        </TableCell>
                        <TableCell>{getAge(c) ?? "--"}</TableCell>
                        <TableCell>{c.residence || "--"}</TableCell>
                        <TableCell>
                          {c.exam === "Unknown" ? "--" : c.exam}
                        </TableCell>
                        <TableCell>
                          {c.status === "Unknown" ? "--" : c.status}
                        </TableCell>
                        <TableCell sx={{ px: 0.5 }}>
                          <Button
                            disabled={data.busy}
                            sx={{ minWidth: 0, px: 1 }}
                            aria-label={
                              (data.resumes[c.id] ? "View" : "Upload") +
                              " résumé for " +
                              c.firstName +
                              " " +
                              c.lastName
                            }
                            onClick={(e) => {
                              e.stopPropagation();
                              openResume(c);
                            }}
                          >
                            {data.resumes[c.id] ? "View" : "Upload"}
                          </Button>
                        </TableCell>
                      </TableRow>
                    ))}
                  {!visible.length && (
                    <EmptyTableRow
                      columns={6}
                      message={
                        data.candidates.length
                          ? "No candidates match your search or filters."
                          : "No candidates yet"
                      }
                      action={!data.candidates.length && addButton}
                    />
                  )}
                </TableBody>
              </Table>
            </TableContainer>
            <TablePagination
              component="div"
              count={visible.length}
              page={currentPage}
              onPageChange={(_, next) => setPageIndex(next)}
              rowsPerPage={rowsPerPage}
              onRowsPerPageChange={(e) => {
                setRowsPerPage(Number(e.target.value));
                setPageIndex(0);
              }}
              rowsPerPageOptions={[10, 25, 50]}
              sx={{
                flexShrink: 0,
                borderTop: "1px solid",
                borderColor: "divider",
                "& .MuiTablePagination-toolbar": {
                  minHeight: 72,
                  flexWrap: "wrap",
                },
              }}
            />
          </Paper>
        )}
      </Box>
      <Menu
        anchorEl={moreAnchor}
        open={!!moreAnchor}
        onClose={() => setMoreAnchor(null)}
      >
        {data.mode === "live" && (
          <MenuItem
            onClick={() => {
              setMoreAnchor(null);
              setReviewView("drafts");
            }}
          >
            <ListItemIcon>
              <Users size={21} />
            </ListItemIcon>
            Applications in progress
          </MenuItem>
        )}
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            data.setError("");
            setImportOpen(true);
          }}
        >
          <ListItemIcon>
            <Upload color="#2563cc" size={21} />
          </ListItemIcon>
          Import spreadsheet
        </MenuItem>
        <MenuItem
          disabled={!visible.length || data.busy}
          onClick={() => exportFile("xlsx")}
        >
          <ListItemIcon>
            <Download color="#00796b" size={21} />
          </ListItemIcon>
          Export Excel
        </MenuItem>
        <MenuItem
          disabled={!visible.length || data.busy}
          onClick={() => exportFile("csv")}
        >
          <ListItemIcon>
            <Download color="#00796b" size={21} />
          </ListItemIcon>
          Export CSV
        </MenuItem>
      </Menu>
      {filterOpen && (
        <FilterDialog
          resumes={data.resumes}
          filters={filters}
          candidates={data.candidates}
          busy={data.busy}
          error={data.error}
          onClose={() => {
            if (!data.busy) setFilterOpen(false);
          }}
          onApply={async (next) => {
            if (
              await data.logFilter(
                next,
                filterCandidates(data.candidates, next).length,
              )
            ) {
              setFilters({ ...next });
              setPageIndex(0);
              setFilterOpen(false);
            }
          }}
        />
      )}
      {resume && (
        <ResumeDialog
          candidate={resume}
          data={data}
          onClose={() => {
            setResume(null);
            data.setError("");
          }}
        />
      )}
      {selected && (
        <CandidateDialog
          onResume={() => openResume(selected.candidate)}
          hasResume={!!data.resumes[selected.candidate.id]}
          key={selected.candidate.id}
          candidate={selected.candidate}
          isNew={selected.isNew}
          busy={data.busy}
          error={data.error}
          onClose={() => {
            if (!data.busy) setSelected(null);
          }}
          onSave={data.save}
          onDelete={data.remove}
        />
      )}
      {importOpen && (
        <ImportDialog
          candidates={data.candidates}
          busy={data.busy}
          busyLabel={data.busyLabel}
          error={data.error}
          run={data.run}
          onClose={() => {
            if (!data.busy) setImportOpen(false);
          }}
          onImport={data.importRows}
        />
      )}
      <Snackbar
        open={!!data.notice || !!agency.notice}
        autoHideDuration={4500}
        onClose={() => {
          data.setNotice("");
          agency.setNotice("");
        }}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
      >
        <Alert
          severity="success"
          variant="filled"
          onClose={() => {
            data.setNotice("");
            agency.setNotice("");
          }}
        >
          {agency.notice || data.notice}
        </Alert>
      </Snackbar>
    </>
  );
}
