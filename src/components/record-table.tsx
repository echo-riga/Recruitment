import { TableContainer, TablePagination } from "@mui/material";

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
        containerType: "size",
        "& thead th, & tbody tr[tabindex] td": {
          overflow: "hidden",
          whiteSpace: "nowrap",
          textOverflow: "ellipsis",
          px: 0.75,
          fontSize: 14,
        },
        [tablet]: {
          "& thead th": {
            height: 34,
            py: 0,
            px: { xs: 0.5, md: 1 },
            fontSize: 14,
            lineHeight: 1.15,
          },
          // Divide the remaining height among ten rows. Keep a readable minimum on short screens.
          "& tbody tr[tabindex] td": {
            height: "max(34px, calc(10cqh - 3.5px))",
            px: { xs: 0.5, md: 1 },
            py: 0,
            fontSize: 16,
            lineHeight: "18px",
            whiteSpace: "nowrap",
            overflow: "hidden",
            textOverflow: "ellipsis",
            "& .MuiButton-root": { minHeight: 32, py: 0, fontSize: 14 },
            "& .MuiTypography-root": {
              fontSize: "clamp(13px, 2.5cqh, 16px)",
              lineHeight: 1.15,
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
// Use the same width threshold for a field's heading and cells.
export function column(min: number, width?: number | string) {
  return {
    width,
    display: "none",
    ["@container (min-width: " + min + "px)"]: { display: "table-cell" },
  } as const;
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
