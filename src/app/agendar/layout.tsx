import Link from "next/link";
import { isPatientPortalEnabled } from "@/lib/patient-portal";

export default async function BookingLayout({ children }: { children: React.ReactNode }) {
  if (await isPatientPortalEnabled()) return children;

  return (
    <main className="mx-auto max-w-xl space-y-4 px-6 py-20">
      <h1 className="text-2xl font-semibold">Agendamento pelo consultório</h1>
      <p>Entre em contato com o consultório para combinar sua sessão.</p>
      <Link href="/#localizacao" className="underline">Ver formas de contato</Link>
    </main>
  );
}
