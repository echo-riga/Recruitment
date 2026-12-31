"use client";
import { RecordSource, useRecordAccounts, SourceField } from "./record-source";
import RecordNotes from "./record-notes";
import { periods, updatedSince, type Period } from "@/lib/dashboard";
import {
  RecordTable,
  RecordPagination,
  pageSize,
  toolbarSx,
  column,
} from "./record-table";
import { EmptyTableRow } from "./empty-table-row";
import { useMemo, useState, type FormEvent, type MouseEvent } from "react";
import {
  Alert,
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
  Menu,
  ListItemIcon,
  Paper,
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableRow,
  TextField,
  Typography,
} from "@mui/material";
import {
  Download,
  Filter,
  MoreVertical,
  Plus,
  Search,
  Upload,
  X,
} from "lucide-react";
import {
  clientStatuses,
  clientFields,
  clientSchema,
  type Client,
} from "@/lib/agency";
import { exportClients } from "@/lib/spreadsheets";
import { paintLoadingState } from "@/lib/request";
import { useAgency } from "./use-agency";
import { LoadingState } from "./loading-feedback";
import ClientImportDialog from "./client-import-dialog";
type Agency = ReturnType<typeof useAgency>;
type ClientField = keyof typeof clientFields;
type ClientFilters = Record<ClientField, string> & { mode: "AND" | "OR" };
const emptyClientFilters: ClientFilters = {
  name: "",
  email: "",
  phone: "",
  address: "",
  status: "",
  notes: "",
  mode: "AND",
};
const fields = Object.keys(clientFields) as ClientField[];
function filterClients(clients: Client[], filters: ClientFilters) {
  const active = fields.filter((field) => filters[field].trim());
  return clients.filter((client) => {
    const matches = active.map((field) =>
      field === "status"
        ? client.status === filters.status
        : client[field]
            .replace(/\s+/g, " ")
            .toLowerCase()
            .includes(filters[field].trim().toLowerCase()),
    );
    return (
      !matches.length ||
      (filters.mode === "AND" ? matches.every(Boolean) : matches.some(Boolean))
    );
  });
}
export default function ClientsPage({
  range,
  clearRange,
  initialStatus = "",
  data,
  onProfile,
}: {
  range: Period;
  clearRange: () => void;
  initialStatus?: string;
  data: Agency;
  onProfile?: (id: string) => void;
}) {
  const [search, setSearch] = useState(""),
    [filters, setFilters] = useState<ClientFilters>({
      ...emptyClientFilters,
      status: initialStatus,
    }),
    [filterOpen, setFilterOpen] = useState(false),
    [importOpen, setImportOpen] = useState(false),
    [moreAnchor, setMoreAnchor] = useState<HTMLElement | null>(null),
    [page, setPage] = useState(0),
    [selected, setSelected] = useState<{
      client: Client;
      isNew: boolean;
    } | null>(null);
  const rows = useMemo(
    () =>
      filterClients(updatedSince(data.clients, range), filters)
        .filter((c) =>
          `${c.name} ${c.email} ${c.phone} ${c.address} ${c.notes}`
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.clients, filters, search, range],
  );
  const activeFilters = fields.filter((field) => filters[field].trim());
  const addButton = (
    <Button
      variant="contained"
      startIcon={<Plus size={22} />}
      onClick={() =>
        open(
          {
            id: crypto.randomUUID(),
            name: "",
            email: "",
            phone: "",
            address: "",
            status: "New",
            notes: "",
            updatedAt: new Date().toISOString(),
          },
          true,
        )
      }
    >
      Add client
    </Button>
  );
  const sourceAccounts = useRecordAccounts(rows);
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / pageSize) - 1),
  );
  const open = (client: Client, isNew = false) => {
    data.setError("");
    setSelected({ client, isNew });
  };
  if (data.loading) return <LoadingState label="Loading clients…" />;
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
    <>
      <Paper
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
              label="Search clients"
              placeholder="Name, email, phone, address, or notes"
              value={search}
              onChange={(e) => {
                setSearch(e.target.value);
                setPage(0);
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
              startIcon={<Filter size={21} />}
              onClick={() => setFilterOpen(true)}
            >
              Filters{activeFilters.length ? ` (${activeFilters.length})` : ""}
            </Button>
            {addButton}
            <IconButton
              aria-label="More actions"
              aria-haspopup="menu"
              aria-expanded={!!moreAnchor}
              loading={data.busy && data.busyLabel.includes("export")}
              onClick={(e: MouseEvent<HTMLElement>) =>
                setMoreAnchor(e.currentTarget)
              }
            >
              <MoreVertical size={24} />
            </IconButton>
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
              {rows.length} {rows.length === 1 ? "client" : "clients"}
            </Typography>
            {range !== "all" && (
              <Chip
                label={"Updated: " + periods[range]}
                onDelete={() => {
                  clearRange();
                  setPage(0);
                }}
              />
            )}
            {activeFilters.length > 0 && (
              <>
                <Typography color="text.secondary" sx={{ mr: 1 }}>
                  {filters.mode === "AND"
                    ? "Matching all filters"
                    : "Matching any filter"}
                </Typography>
                {activeFilters.map((field) => (
                  <Chip
                    key={field}
                    variant="outlined"
                    label={`${clientFields[field]}: ${filters[field]}`}
                    onDelete={() => {
                      setFilters({ ...filters, [field]: "" });
                      setPage(0);
                    }}
                  />
                ))}
                <Button
                  onClick={() => {
                    setFilters({ ...emptyClientFilters });
                    clearRange();
                    setPage(0);
                  }}
                >
                  Clear filters
                </Button>
              </>
            )}
          </Box>
          {data.error && !selected && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {data.error}
            </Alert>
          )}
        </Box>
        <RecordTable>
          <Table
            stickyHeader
            aria-label="Clients"
            sx={{
              tableLayout: "fixed",

              ...(!rows.length && {
                height: "100%",
                "& thead": { height: "1px" },
              }),
              width: "100%",
              "& td, & th": { overflowWrap: "anywhere" },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell
                  sx={{
                    width: "21%",
                    "@container (max-width: 540px)": { width: "35%" },
                  }}
                >
                  Name
                </TableCell>
                <TableCell sx={column(540, 132)}>Phone</TableCell>
                <TableCell sx={column(680, "22%")}>Email</TableCell>
                <TableCell sx={column(1200, "18%")}>Address</TableCell>
                <TableCell
                  sx={{
                    width: 145,
                    "@container (max-width: 540px)": { width: "29%" },
                  }}
                >
                  Status
                </TableCell>
                <TableCell sx={column(920, 122)}>Source</TableCell>
                <TableCell>Notes</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows
                .slice(current * pageSize, (current + 1) * pageSize)
                .map((c) => (
                  <TableRow
                    hover
                    tabIndex={0}
                    key={c.id}
                    onClick={() => open(c)}
                    onKeyDown={(e) => {
                      if (
                        e.target === e.currentTarget &&
                        (e.key === "Enter" || e.key === " ")
                      ) {
                        e.preventDefault();
                        open(c);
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
                    <TableCell title={c.name} sx={{ fontWeight: 600 }}>
                      {c.name}
                    </TableCell>
                    <TableCell sx={column(540)} title={c.phone}>
                      {c.phone || "--"}
                    </TableCell>
                    <TableCell sx={column(680)} title={c.email}>
                      {c.email || "--"}
                    </TableCell>
                    <TableCell sx={column(1200)} title={c.address}>
                      {c.address || "--"}
                    </TableCell>
                    <TableCell title={c.status}>{c.status}</TableCell>
                    <TableCell sx={column(920)}>
                      <RecordSource
                        value={c.source}
                        accounts={sourceAccounts}
                      />
                    </TableCell>
                    <RecordNotes
                      name={c.name}
                      notes={c.notes}
                      busy={data.busy}
                      error={data.error}
                      clearError={() => data.setError("")}
                      save={(notes) => data.saveNotes(c, notes)}
                    />
                  </TableRow>
                ))}
              {!rows.length && (
                <EmptyTableRow
                  columns={7}
                  message={
                    data.clients.length
                      ? activeFilters.length
                        ? "No clients match your search or filters."
                        : "No clients match your search."
                      : "No clients yet"
                  }
                  action={!data.clients.length && addButton}
                />
              )}
            </TableBody>
          </Table>
        </RecordTable>
        <RecordPagination count={rows.length} page={current} change={setPage} />
      </Paper>
      <Menu
        anchorEl={moreAnchor}
        open={!!moreAnchor}
        onClose={() => setMoreAnchor(null)}
      >
        <MenuItem
          onClick={() => {
            setMoreAnchor(null);
            data.setError("");
            setImportOpen(true);
          }}
        >
          <ListItemIcon>
            <Upload size={21} />
          </ListItemIcon>
          Import spreadsheet
        </MenuItem>
        {(["xlsx", "csv"] as const).map((format) => (
          <MenuItem
            key={format}
            disabled={data.busy}
            onClick={() => {
              setMoreAnchor(null);
              void data.run(
                async () => {
                  await paintLoadingState();
                  await exportClients(rows, format);
                  data.setNotice(`${rows.length} clients exported.`);
                },
                `Preparing ${format === "xlsx" ? "Excel" : "CSV"} export…`,
              );
            }}
          >
            <ListItemIcon>
              <Download size={21} />
            </ListItemIcon>
            Export {format === "xlsx" ? "Excel" : "CSV"}
          </MenuItem>
        ))}
      </Menu>
      {importOpen && (
        <ClientImportDialog
          data={data}
          onClose={() => {
            if (!data.busy) setImportOpen(false);
          }}
        />
      )}
      {filterOpen && (
        <ClientFilterDialog
          filters={filters}
          clients={updatedSince(data.clients, range)}
          onClose={() => setFilterOpen(false)}
          onApply={(next) => {
            setFilters(next);
            setPage(0);
            setFilterOpen(false);
          }}
        />
      )}
      {selected && (
        <ClientDialog
          onProfile={
            onProfile ? () => onProfile(selected.client.id) : undefined
          }
          key={selected.client.id}
          client={selected.client}
          isNew={selected.isNew}
          data={data}
          onClose={() => {
            if (!data.busy) setSelected(null);
          }}
        />
      )}
    </>
  );
}
function ClientFilterDialog({
  filters,
  clients,
  onClose,
  onApply,
}: {
  filters: ClientFilters;
  clients: Client[];
  onClose: () => void;
  onApply: (filters: ClientFilters) => void;
}) {
  const [draft, setDraft] = useState({ ...filters });
  return (
    <Dialog open onClose={onClose} aria-labelledby="client-filters-title">
      <Box
        component="form"
        onSubmit={(e: FormEvent) => {
          e.preventDefault();
          onApply(draft);
        }}
        sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
      >
        <DialogTitle id="client-filters-title" sx={{ pr: 8 }}>
          Filter clients
          <IconButton
            aria-label="Close filters"
            onClick={onClose}
            sx={{ position: "absolute", right: 12, top: 12 }}
          >
            <X />
          </IconButton>
        </DialogTitle>
        <DialogContent dividers>
          <Typography color="text.secondary" sx={{ mb: 3 }}>
            Choose one or more filters. Leave a field blank to include everyone.
          </Typography>
          <TextField
            label="How to match"
            select
            value={draft.mode}
            onChange={(e) =>
              setDraft({
                ...draft,
                mode: e.target.value as ClientFilters["mode"],
              })
            }
            slotProps={{
              select: { displayEmpty: true },
              inputLabel: { shrink: true },
            }}
            sx={{ mb: 3 }}
          >
            <MenuItem value="AND">Match all filters</MenuItem>
            <MenuItem value="OR">Match any filter</MenuItem>
          </TextField>
          <Box
            sx={{
              display: "grid",
              gridTemplateColumns: { xs: "1fr", sm: "1fr 1fr" },
              gap: 3,
            }}
          >
            {fields.map((field) =>
              field === "status" ? (
                <TextField
                  key={field}
                  select
                  label="Status"
                  value={draft.status || "all"}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      status: e.target.value === "all" ? "" : e.target.value,
                    })
                  }
                >
                  <MenuItem value="all">All</MenuItem>
                  {clientStatuses.map((v) => (
                    <MenuItem key={v} value={v}>
                      {v}
                    </MenuItem>
                  ))}
                </TextField>
              ) : (
                <TextField
                  key={field}
                  label={clientFields[field]}
                  value={draft[field]}
                  onChange={(e) =>
                    setDraft({ ...draft, [field]: e.target.value })
                  }
                />
              ),
            )}
          </Box>
          <Typography sx={{ mt: 3, fontWeight: 600 }} role="status">
            {filterClients(clients, draft).length} matching clients
          </Typography>
        </DialogContent>
        <DialogActions>
          <Button
            sx={{ mr: "auto" }}
            onClick={() => setDraft({ ...emptyClientFilters })}
          >
            Clear filters
          </Button>
          <Button onClick={onClose}>Cancel</Button>
          <Button variant="contained" type="submit">
            Apply filters
          </Button>
        </DialogActions>
      </Box>
    </Dialog>
  );
}
export function ClientDialog({
  transfer = false,
  onProfile,
  client,
  isNew,
  data,
  onClose,
}: {
  onProfile?: () => void;
  client: Client;
  isNew: boolean;
  transfer?: boolean;
  data: Pick<Agency, "busy" | "error" | "save"> &
    Partial<Pick<Agency, "remove">>;
  onClose: () => void;
}) {
  const [draft, setDraft] = useState(client),
    [editing, setEditing] = useState(isNew),
    [deleting, setDeleting] = useState(false),
    [validation, setValidation] = useState("");
  const submit = async (e: FormEvent) => {
    e.preventDefault();
    const result = clientSchema.safeParse(draft);
    if (!result.success) {
      setValidation(
        result.error.issues
          .map((i) => `${String(i.path[0])}: ${i.message}`)
          .join(". "),
      );
      return;
    }
    if (await data.save(result.data)) onClose();
  };
  return (
    <>
      <Dialog open onClose={onClose} aria-labelledby="client-title">
        <Box
          component={editing ? "form" : "div"}
          onSubmit={editing ? submit : undefined}
          sx={{ display: "flex", flexDirection: "column", minHeight: 0 }}
        >
          <DialogTitle id="client-title" sx={{ pr: 8 }}>
            {transfer
              ? "Add to Clients"
              : isNew
                ? "Add client"
                : editing
                  ? "Edit client"
                  : "Client details"}
            <IconButton
              aria-label="Close client details"
              onClick={onClose}
              disabled={data.busy}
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
                py: 1,
              }}
            >
              {Object.entries(clientFields).map(([key, label]) => {
                const field = key as keyof typeof clientFields;
                if (editing && field === "status")
                  return (
                    <TextField
                      key={field}
                      select
                      disabled={data.busy}
                      label="Status"
                      value={draft.status}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          status: e.target.value as Client["status"],
                        })
                      }
                    >
                      {clientStatuses.map((v) => (
                        <MenuItem key={v} value={v}>
                          {v}
                        </MenuItem>
                      ))}
                    </TextField>
                  );
                return editing ? (
                  <TextField
                    disabled={data.busy}
                    key={key}
                    label={label}
                    required={field === "name"}
                    type={field === "email" ? "email" : "text"}
                    multiline={field === "notes"}
                    minRows={field === "notes" ? 3 : undefined}
                    value={draft[field]}
                    onChange={(e) =>
                      setDraft({ ...draft, [field]: e.target.value })
                    }
                    sx={
                      field === "notes" || field === "address"
                        ? { gridColumn: "1 / -1" }
                        : undefined
                    }
                  />
                ) : (
                  <Box
                    key={key}
                    sx={
                      field === "notes" || field === "address"
                        ? { gridColumn: "1 / -1" }
                        : undefined
                    }
                  >
                    <Typography color="text.secondary" sx={{ mb: 1 }}>
                      {label}
                    </Typography>
                    <Typography
                      sx={{
                        fontWeight: 500,
                        whiteSpace: "pre-wrap",
                        overflowWrap: "anywhere",
                      }}
                    >
                      {client[field] || "--"}
                    </Typography>
                  </Box>
                );
              })}
              <SourceField
                value={draft.source}
                disabled={data.busy}
                onChange={
                  isNew && !transfer
                    ? (source) => setDraft({ ...draft, source })
                    : undefined
                }
              />
            </Box>
            {transfer && (
              <Typography sx={{ mt: 2 }} variant="body2">
                Saving also marks this message as reviewed.
              </Typography>
            )}
            {(validation || data.error) && (
              <Alert severity="error" sx={{ mt: 2 }}>
                {validation || data.error}
              </Alert>
            )}
          </DialogContent>
          <DialogActions>
            {editing ? (
              <>
                <Button
                  disabled={data.busy}
                  onClick={() => {
                    if (isNew) onClose();
                    else {
                      setDraft(client);
                      setValidation("");
                      setEditing(false);
                    }
                  }}
                >
                  Cancel
                </Button>
                <Button variant="contained" type="submit" loading={data.busy}>
                  {transfer ? "Add to Clients" : "Save client"}
                </Button>
              </>
            ) : (
              <>
                <Button
                  color="error"
                  disabled={data.busy}
                  sx={{ mr: "auto" }}
                  onClick={() => setDeleting(true)}
                >
                  Delete
                </Button>
                {onProfile && (
                  <Button
                    onClick={() => {
                      onClose();
                      onProfile();
                    }}
                  >
                    View contact
                  </Button>
                )}
                <Button onClick={onClose}>Close</Button>
                <Button variant="contained" onClick={() => setEditing(true)}>
                  Edit
                </Button>
              </>
            )}
          </DialogActions>
        </Box>
      </Dialog>
      <Dialog
        open={deleting}
        maxWidth="xs"
        onClose={() => {
          if (!data.busy) setDeleting(false);
        }}
        aria-labelledby="delete-client-title"
      >
        <DialogTitle id="delete-client-title">Delete client?</DialogTitle>
        <DialogContent>
          <Typography>Delete {client.name}? This cannot be undone.</Typography>
          {data.error && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {data.error}
            </Alert>
          )}
        </DialogContent>
        <DialogActions>
          <Button disabled={data.busy} onClick={() => setDeleting(false)}>
            Keep client
          </Button>
          <Button
            color="error"
            variant="contained"
            loading={data.busy}
            disabled={data.busy}
            onClick={async () => {
              if (await data.remove?.(client)) {
                setDeleting(false);
                onClose();
              }
            }}
          >
            Delete client
          </Button>
        </DialogActions>
      </Dialog>
    </>
  );
}
