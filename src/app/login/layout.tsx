import { PatientAccessProvider } from "@/components/auth/patient-access-context";
import { isPatientPortalEnabled } from "@/lib/patient-portal";

export default async function LoginLayout({ children }: { children: React.ReactNode }) {
  return <PatientAccessProvider enabled={await isPatientPortalEnabled()}>{children}</PatientAccessProvider>;
}
