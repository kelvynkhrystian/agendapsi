import { redirect } from "next/navigation";
import { isPatientPortalEnabled } from "@/lib/patient-portal";

export default async function RegistrationLayout({ children }: { children: React.ReactNode }) {
  if (!(await isPatientPortalEnabled())) redirect("/agendar");
  return children;
}
