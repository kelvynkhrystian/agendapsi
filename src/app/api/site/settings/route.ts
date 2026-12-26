import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { parseSiteSectionsConfig } from "@/lib/site-sections";
import { isPatientPortalEnabled } from "@/lib/patient-portal";

export async function GET() {
  try {
    const [site, profile, services, publishedLegalPages, patientPortalEnabled] = await Promise.all([
      prisma.siteSettings.findUnique({ where: { id: "default" } }),
      prisma.professionalProfile.findUnique({ where: { id: "default" } }),
      prisma.service.findMany({
        where: { isActive: true },
        orderBy: { priceCents: "asc" },
      }),
      prisma.legalPage.findMany({
        where: { isPublished: true },
        select: { id: true },
      }),
      isPatientPortalEnabled(),
    ]);

    return NextResponse.json({
      site,
      profile,
      services,
      patientPortalEnabled,
      sectionsConfig: parseSiteSectionsConfig(site?.sectionsConfigJson),
      publishedLegalPageIds: publishedLegalPages.map((p) => p.id),
    });
  } catch (error) {
    console.error("Erro ao buscar dados do Site:", error);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
