"use client";
import { EmptyTableRow } from "./empty-table-row";
import { useMemo, useState, type MouseEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Chip,
  CircularProgress,
  Fab,
  Fade,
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
  useMediaQuery,
} from "@mui/material";
import {
  Bell,
  Inbox,
  BookUser,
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
import { Contacts, ContactDashboard, Profile } from "./contacts";
import { useAgency } from "./use-agency";
import { paintLoadingState } from "@/lib/request";

function ReviewAlert({ floating = false }: { floating?: boolean }) {
  return (
    <Box
      component="span"
      role="img"
      aria-label="Unseen inquiries"
      sx={{
        display: "grid",
        placeItems: "center",
        borderRadius: "50%",
        width: 24,
        height: 24,
        bgcolor: "#df1836",
        color: "white",
        pointerEvents: "none",
        ...(floating
          ? {
              position: "absolute",
              top: -4,
              right: -5,
              boxShadow: "0 0 0 2px white",
            }
          : { ml: "auto" }),
      }}
    >
      <Bell size={14} fill="currentColor" aria-hidden />
    </Box>
  );
}

export default function Workspace() {
  const reduceMotion = useMediaQuery("(prefers-reduced-motion: reduce)");
  const data = useRecruitment();
  const agency = useAgency(data.mode, data.signedIn);
  const [page, setPage] = useState<
      "Dashboard" | "Inbox" | "Contacts" | "Candidates" | "Clients" | "Settings"
    >("Dashboard"),
    [navAnchor, setNavAnchor] = useState<HTMLElement | null>(null),
    [unseen, setUnseen] = useState(false),
    [waiting, setWaiting] = useState<number>(),
    [record, setRecord] = useState(""),
    [revision, setRevision] = useState(0),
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
  const changePage = (next: typeof page) => {
    setPage(next);
    setReviewView(null);
    setRecord("");
    setNavAnchor(null);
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
  const live = data.mode === "live";
  const navItems = [
    { label: "Dashboard", Icon: LayoutDashboard },
    { label: "Inbox", Icon: Inbox },
    { label: "Contacts", Icon: BookUser },
    { label: "Candidates", Icon: Users },
    { label: "Clients", Icon: ContactRound },
    { label: "Settings", Icon: Settings },
  ] as const;
  return (
    <>
      <Fab
        disabled={data.busy || agency.busy}
        color="primary"
        aria-label={navAnchor ? "Close page menu" : "Open page menu"}
        aria-description={unseen ? "Unseen inquiries in Inbox" : undefined}
        aria-haspopup="menu"
        aria-expanded={!!navAnchor}
        aria-controls={navAnchor ? "page-menu" : undefined}
        onClick={(e: MouseEvent<HTMLButtonElement>) =>
          setNavAnchor(navAnchor ? null : e.currentTarget)
        }
        sx={{
          position: "fixed",
          top: 24,
          left: 24,
          zIndex: 1100,
          overflow: "visible",
          width: 56,
          height: 56,
          boxShadow: 2,
        }}
      >
        <Box
          component="span"
          aria-hidden="true"
          sx={{
            display: "grid",
            gap: "5px",
            transform: navAnchor ? "rotate(180deg)" : "rotate(0deg)",
            transition: reduceMotion
              ? "none"
              : "transform 260ms cubic-bezier(.4,0,.2,1)",
            "& span": {
              width: 22,
              height: 2,
              borderRadius: 1,
              bgcolor: "currentColor",
              transition: reduceMotion
                ? "none"
                : "transform 220ms ease, opacity 120ms ease",
            },
            ...(navAnchor && {
              "& span:first-child": {
                transform: "translateY(7px) rotate(45deg)",
              },
              "& span:nth-child(2)": { opacity: 0, transform: "scaleX(0)" },
              "& span:last-child": {
                transform: "translateY(-7px) rotate(-45deg)",
              },
            }),
          }}
        >
          <span />
          <span />
          <span />
        </Box>
        {unseen && <ReviewAlert floating />}
      </Fab>
      <Menu
        id="page-menu"
        anchorEl={navAnchor}
        open={!!navAnchor}
        onClose={() => setNavAnchor(null)}
        anchorOrigin={{ vertical: "bottom", horizontal: "center" }}
        transformOrigin={{ vertical: "top", horizontal: 28 }}
        slots={{ transition: Fade }}
        transitionDuration={reduceMotion ? 0 : { enter: 150, exit: 120 }}
        slotProps={{
          transition: {
            style: {
              transitionDelay: navAnchor && !reduceMotion ? "100ms" : "0ms",
            },
          },
        }}
        sx={{ "& .MuiPaper-root": { minWidth: 252, mt: 1 } }}
      >
        <MenuItem
          selected={page === "Dashboard"}
          onClick={() => changePage("Dashboard")}
        >
          <ListItemIcon>
            <LayoutDashboard color="#2563cc" size={22} />
          </ListItemIcon>
          Dashboard
        </MenuItem>
        {live && (
          <MenuItem
            aria-label="Inbox"
            selected={page === "Inbox"}
            onClick={() => changePage("Inbox")}
          >
            <ListItemIcon>
              <Inbox size={22} color="#b52236" />
            </ListItemIcon>
            Inbox{" "}
            {waiting ? (
              <Chip
                sx={{ ml: "auto" }}
                color="primary"
                size="small"
                label={waiting}
              />
            ) : null}
          </MenuItem>
        )}
        {live && (
          <MenuItem
            selected={page === "Contacts"}
            onClick={() => changePage("Contacts")}
          >
            <ListItemIcon>
              <BookUser size={22} color="#246292" />
            </ListItemIcon>
            Contacts
          </MenuItem>
        )}
        <MenuItem
          aria-label="Candidates"
          aria-description={unseen ? "Unseen inquiries" : undefined}
          selected={page === "Candidates"}
          onClick={() => changePage("Candidates")}
        >
          <ListItemIcon>
            <Users color="#7044bb" size={22} />
          </ListItemIcon>
          Candidates
          {unseen && <ReviewAlert />}
        </MenuItem>
        <MenuItem
          selected={page === "Clients"}
          onClick={() => changePage("Clients")}
        >
          <ListItemIcon>
            <ContactRound color="#00796b" size={22} />
          </ListItemIcon>
          Clients
        </MenuItem>
        <MenuItem
          selected={page === "Settings"}
          onClick={() => changePage("Settings")}
        >
          <ListItemIcon>
            <Settings color="#b65c06" size={22} />
          </ListItemIcon>
          Settings
        </MenuItem>
        {data.mode === "live" && (
          <MenuItem
            disabled={data.busy}
            onClick={() => {
              void data.logout().then((ok) => {
                if (ok) {
                  changePage("Dashboard");
                  setWaiting(undefined);
                  setUnseen(false);
                }
              });
            }}
          >
            <ListItemIcon>
              {data.busyLabel === "Signing out…" ? (
                <CircularProgress size={22} aria-label="Signing out" />
              ) : (
                <LogOut color="#b52236" size={22} />
              )}
            </ListItemIcon>
            Sign out
          </MenuItem>
        )}
      </Menu>
      {live && (
        <Box
          component="nav"
          aria-label="Workspace"
          sx={{
            display: { xs: "none", lg: "block" },
            position: "fixed",
            inset: "0 auto 0 0",
            width: 224,
            bgcolor: "white",
            borderRight: 1,
            borderColor: "divider",
            pt: 3,
            px: 1.5,
            overflow: "auto",
          }}
        >
          <Typography
            sx={{
              height: 56,
              pl: 10,
              display: "flex",
              alignItems: "center",
              mb: 4,
              fontWeight: 700,
              fontSize: 22,
            }}
          >
            RDFS
          </Typography>
          {navItems.map(({ label, Icon }) => (
            <Button
              key={label}
              disabled={data.busy || agency.busy}
              onClick={() => changePage(label)}
              aria-current={page === label ? "page" : undefined}
              startIcon={<Icon size={20} />}
              sx={{
                width: "100%",
                justifyContent: "flex-start",
                minHeight: 48,
                fontSize: 16,
                mb: 0.6,
                px: 2,
                color: page === label ? "primary.main" : "text.secondary",
                bgcolor: page === label ? "#fcecef" : "transparent",
              }}
            >
              {label}
              {label === "Inbox" && !!waiting && (
                <Chip
                  size="small"
                  sx={{ ml: "auto", height: 24 }}
                  color="primary"
                  label={waiting}
                />
              )}
            </Button>
          ))}
        </Box>
      )}
      <Box
        component="main"
        aria-busy={data.busy || agency.busy}
        sx={{
          maxWidth: 1600,
          mx: "auto",
          ml: live ? { lg: "224px" } : undefined,
          px: { xs: 2, sm: 3, md: 5 },
          pt: 3,
          pb: 3,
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
            ml: { xs: 9, sm: 10, lg: live ? 0 : 10 },
            mb: 3,
            ...(page === "Inbox" ? { display: "contents" } : {}),
          }}
        >
          <Typography
            component="h1"
            variant="h1"
            sx={{
              fontSize: { xs: "clamp(1.35rem,7vw,2.25rem)", sm: "2.25rem" },
              ...(page === "Inbox"
                ? {
                    minHeight: 56,
                    display: "flex",
                    alignItems: "center",
                    ml: { xs: 9, sm: 10, lg: 0 },
                    mb: 3,
                  }
                : {}),
            }}
          >
            {page}
          </Typography>
          <CandidateReviews
            visible={page === "Candidates" || page === "Inbox"}
            inline={page === "Inbox"}
            onProfile={setRecord}
            onCount={setWaiting}
            onUnseen={setUnseen}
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
              setRevision((v) => v + 1);
              if (action === "client") agency.retry();
              if (action === "candidate")
                void data.refresh().catch((e) => data.setError(e.message));
            }}
          />
        )}
        {page === "Inbox" ? null : page === "Contacts" ? (
          <Contacts open={setRecord} revision={revision} />
        ) : page === "Clients" ? (
          <ClientsPage data={agency} onProfile={live ? setRecord : undefined} />
        ) : page === "Settings" ? (
          <SettingsPage data={agency} />
        ) : page === "Dashboard" ? (
          <Box sx={{ overflowY: "auto", minHeight: 0, flex: 1 }}>
            {live && <ContactDashboard waiting={waiting} open={changePage} />}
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
                aria-label="Candidates"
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
