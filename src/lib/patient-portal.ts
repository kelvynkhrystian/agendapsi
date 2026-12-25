import { prisma } from "@/lib/prisma";

export async function isPatientPortalEnabled() {
  const settings = await prisma.systemSettings.findUnique({
    where: { id: "default" },
    select: { patientPortalEnabled: true },
  });
  return settings?.patientPortalEnabled ?? true;
}
