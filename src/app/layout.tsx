import type { Metadata } from "next";
import "@fontsource-variable/roboto";
import "./globals.css";
import { AppRouterCacheProvider } from "@mui/material-nextjs/v16-appRouter";
import Providers from "@/components/providers";
export const metadata: Metadata = {
  title: "RDFS · Recruitment workspace",
  description: "A recruitment workspace for your agency.",
};
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en">
      <body>
        <AppRouterCacheProvider>
          <Providers>{children}</Providers>
        </AppRouterCacheProvider>
      </body>
    </html>
  );
}
