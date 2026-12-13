"use client";
import { useMemo, useState, type FormEvent } from "react";
import {
  Alert,
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogTitle,
  IconButton,
  InputAdornment,
  Paper,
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
import { Plus, Search, X } from "lucide-react";
import { clientSchema, type Client } from "@/lib/agency";
import { useAgency } from "./use-agency";
import { LoadingState } from "./loading-feedback";
type Agency = ReturnType<typeof useAgency>;
const clientFields = {
  name: "Name",
  email: "Email",
  phone: "Phone",
  address: "Address",
  notes: "Notes",
} as const;
export default function ClientsPage({ data }: { data: Agency }) {
  const [search, setSearch] = useState(""),
    [page, setPage] = useState(0),
    [size, setSize] = useState(10),
    [selected, setSelected] = useState<{
      client: Client;
      isNew: boolean;
    } | null>(null);
  const rows = useMemo(
    () =>
      data.clients
        .filter((c) =>
          `${c.name} ${c.email} ${c.phone} ${c.address}`
            .toLowerCase()
            .includes(search.trim().toLowerCase()),
        )
        .sort((a, b) => a.name.localeCompare(b.name)),
    [data.clients, search],
  );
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
  const current = Math.min(
    page,
    Math.max(0, Math.ceil(rows.length / size) - 1),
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
            p: 3,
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
              placeholder="Name, email, phone, or address"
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
            {addButton}
          </Box>
          <Typography color="text.secondary" sx={{ mt: 2 }}>
            {rows.length} {rows.length === 1 ? "client" : "clients"}
          </Typography>
          {data.error && !selected && (
            <Alert severity="error" sx={{ mt: 2 }}>
              {data.error}
            </Alert>
          )}
        </Box>
        <TableContainer sx={{ flex: 1, minHeight: 0, overflow: "auto" }}>
          <Table
            stickyHeader
            aria-label="Clients"
            sx={{
              tableLayout: "fixed",
              width: "100%",
              "& td, & th": { overflowWrap: "anywhere" },
            }}
          >
            <TableHead>
              <TableRow>
                <TableCell>Name</TableCell>
                <TableCell>Email</TableCell>
                <TableCell>Phone</TableCell>
              </TableRow>
            </TableHead>
            <TableBody>
              {rows.slice(current * size, (current + 1) * size).map((c) => (
                <TableRow
                  hover
                  tabIndex={0}
                  key={c.id}
                  onClick={() => open(c)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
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
                  <TableCell sx={{ fontWeight: 600 }}>{c.name}</TableCell>
                  <TableCell>{c.email || "Not recorded"}</TableCell>
                  <TableCell>{c.phone || "Not recorded"}</TableCell>
                </TableRow>
              ))}
              {!rows.length && (
                <TableRow>
                  <TableCell colSpan={3} sx={{ textAlign: "center", py: 6 }}>
                    {data.clients.length ? (
                      "No clients match your search."
                    ) : (
                      <Box
                        sx={{
                          display: "flex",
                          alignItems: "center",
                          justifyContent: "center",
                          flexWrap: "wrap",
                          gap: 1.5,
                        }}
                      >
                        No clients yet. Select {addButton} to create a record.
                      </Box>
                    )}
                  </TableCell>
                </TableRow>
              )}
            </TableBody>
          </Table>
        </TableContainer>
        <TablePagination
          component="div"
          count={rows.length}
          page={current}
          onPageChange={(_, p) => setPage(p)}
          rowsPerPage={size}
          onRowsPerPageChange={(e) => {
            setSize(Number(e.target.value));
            setPage(0);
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
      {selected && (
        <ClientDialog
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
function ClientDialog({
  client,
  isNew,
  data,
  onClose,
}: {
  client: Client;
  isNew: boolean;
  data: Agency;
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
            {isNew ? "Add client" : editing ? "Edit client" : "Client details"}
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
                      {client[field] || "Not recorded"}
                    </Typography>
                  </Box>
                );
              })}
            </Box>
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
                  Save client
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
              if (await data.remove(client)) {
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
