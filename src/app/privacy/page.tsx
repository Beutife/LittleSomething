import { LegalPage } from "../legal-page";
export const dynamic = "force-dynamic";
export const metadata = { title: "Privacy Policy" };
export default function Page() {
  return <LegalPage slug="privacy" />;
}
