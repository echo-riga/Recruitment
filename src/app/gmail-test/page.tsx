import { TesterPage } from "@/components/gmail-poll";

export const metadata = {
  title: "Gmail testing",
  robots: { index: false, follow: false },
  referrer: "no-referrer" as const,
};
export default function Page() {
  return <TesterPage />;
}
