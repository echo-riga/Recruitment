import { Stack, TableCell, TableRow, Typography } from "@mui/material";

export function EmptyTableRow({
  columns,
  message,
  action,
}: {
  columns: number;
  message: string;
  action: React.ReactNode;
}) {
  return (
    <TableRow>
      <TableCell
        colSpan={columns}
        align="center"
        sx={{ verticalAlign: "middle", border: 0, py: 3 }}
      >
        <Stack
          spacing={2.5}
          sx={{
            alignItems: "center",
            "& .MuiButton-root": {
              minHeight: 64,
              minWidth: 220,
              fontSize: "1.25rem",
            },
          }}
        >
          <Typography
            sx={{ fontSize: "clamp(1.5rem, 3vw, 2rem)", fontWeight: 600 }}
          >
            {message}
          </Typography>
          {action}
        </Stack>
      </TableCell>
    </TableRow>
  );
}
