import { LegalPage } from "../legal-page";
export const dynamic = "force-dynamic";
export const metadata = { title: "Terms of Use" };
export default function Page() {
  return <LegalPage slug="terms" />;
}
