import {
  TableContainer,
  TablePagination,
  Box,
  IconButton,
} from "@mui/material";
import { ContactRound } from "lucide-react";
import type { ReactNode } from "react";

export const pageSize = 10;
export const tablet = "@media (min-width: 720px)";
export const toolbarSx = {
  p: { xs: 2, sm: 1.5 },
  [tablet]: {
    "& > .MuiBox-root:first-of-type": { gap: 1 },
    "& .MuiButton-root": { fontSize: 16, px: 1.5, minHeight: 48 },
    "& .MuiInputBase-input": { py: 1.5, fontSize: 16 },
    "& .MuiTypography-root": { fontSize: 15 },
  },
} as const;
export function RecordTable({ children }: { children: ReactNode }) {
  return (
    <TableContainer
      sx={{
        flex: 1,
        minHeight: 0,
        overflow: "auto",
        position: "relative",
        [tablet]: {
          containerType: "size",
          "& thead th": {
            height: 34,
            py: 0,
            px: 1,
            fontSize: 14,
            lineHeight: 1.15,
          },
          // Divide the remaining height among ten rows. Keep a readable minimum on short screens.
          "& tbody tr[tabindex] td": {
            height: "clamp(34px, calc(10cqh - 3.6px), 44px)",
            px: 1,
            py: 0,
            fontSize: 16,
            lineHeight: "18px",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            "& .MuiButton-root": { minHeight: 32, py: 0, fontSize: 14 },
            "& .MuiTypography-root": {
              fontSize: 13,
              lineHeight: "15px",
              mt: 0,
              whiteSpace: "nowrap",
              overflow: "hidden",
              textOverflow: "ellipsis",
            },
          },
        },
      }}
    >
      {children}
    </TableContainer>
  );
}
export function RecordName({
  name,
  view,
}: {
  name: string;
  view?: () => void;
}) {
  return (
    <Box sx={{ display: "flex", alignItems: "center", gap: 0.5 }}>
      <Box
        component="span"
        title={name}
        sx={{ overflow: "hidden", textOverflow: "ellipsis" }}
      >
        {name}
      </Box>
      {view && (
        <IconButton
          aria-label={"View contact for " + name}
          title="View contact"
          color="primary"
          sx={{ p: 0.5, minWidth: 32, minHeight: 32, ml: "auto" }}
          onClick={(e) => {
            e.stopPropagation();
            view();
          }}
        >
          <ContactRound size={18} />
        </IconButton>
      )}
    </Box>
  );
}
export function RecordPagination({
  count,
  page,
  change,
}: {
  count: number;
  page: number;
  change: (page: number) => void;
}) {
  return (
    <TablePagination
      component="div"
      count={count}
      page={page}
      onPageChange={(_, p) => change(p)}
      rowsPerPage={pageSize}
      rowsPerPageOptions={[pageSize]}
      sx={{
        flexShrink: 0,
        borderTop: "1px solid",
        borderColor: "divider",
        "& .MuiTablePagination-toolbar": { minHeight: 48 },
      }}
    />
  );
}
