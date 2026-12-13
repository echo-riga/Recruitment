"use client";
import { CssBaseline, ThemeProvider, createTheme } from "@mui/material";
import { LocalizationProvider } from "@mui/x-date-pickers/LocalizationProvider";
import { AdapterDayjs } from "@mui/x-date-pickers/AdapterDayjs";
const theme = createTheme({
  palette: {
    primary: { main: "#b52236" },
    background: { default: "#f5f6f8", paper: "#ffffff" },
    text: { primary: "#20242b", secondary: "#525b68" },
  },
  typography: {
    fontFamily: '"Roboto Variable", Arial, sans-serif',
    fontSize: 16,
    h1: { fontSize: "2.25rem", fontWeight: 700 },
    h2: { fontSize: "1.5rem", fontWeight: 600 },
    button: { textTransform: "none", fontWeight: 600, fontSize: "1.125rem" },
  },
  shape: { borderRadius: 8 },
  components: {
    MuiButton: {
      defaultProps: { size: "large", disableElevation: true },
      styleOverrides: {
        root: { minHeight: 56, paddingInline: 20, fontSize: "1.125rem" },
      },
    },
    MuiIconButton: {
      styleOverrides: { root: { minHeight: 48, minWidth: 48 } },
    },
    MuiTextField: { defaultProps: { fullWidth: true, variant: "outlined" } },
    MuiTableCell: {
      styleOverrides: {
        root: {
          fontSize: "1.125rem",
          padding: "14px clamp(12px, 1.5vw, 20px)",
        },
        head: { fontWeight: 700, backgroundColor: "#f5f6f8" },
      },
    },
    MuiTablePagination: {
      styleOverrides: {
        selectLabel: { fontSize: "1rem" },
        displayedRows: { fontSize: "1rem" },
      },
    },
    MuiChip: {
      styleOverrides: { root: { fontSize: "0.9375rem", height: 34 } },
    },
    MuiDialog: {
      defaultProps: { fullWidth: true, maxWidth: "md" },
      styleOverrides: { paper: { margin: 24, maxHeight: "calc(100% - 48px)" } },
    },
    MuiDialogTitle: {
      styleOverrides: {
        root: { fontSize: "1.5rem", fontWeight: 600, padding: "24px" },
      },
    },
    MuiDialogActions: {
      styleOverrides: {
        root: {
          padding: "20px 24px",
          gap: 8,
          borderTop: "1px solid #e4e7ec",
          flexWrap: "wrap",
        },
      },
    },
    MuiMenuItem: {
      styleOverrides: {
        root: { "&&": { minHeight: 56 }, fontSize: "1.125rem" },
      },
    },
  },
});
export default function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider theme={theme}>
      <CssBaseline />
      <LocalizationProvider dateAdapter={AdapterDayjs}>
        {children}
      </LocalizationProvider>
    </ThemeProvider>
  );
}
