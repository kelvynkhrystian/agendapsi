import { NextResponse } from "next/server";
import { z } from "zod";
import { getSession } from "@/lib/auth";
import { isPatientPortalEnabled } from "@/lib/patient-portal";
import { prisma } from "@/lib/prisma";

const settingsSchema = z.object({ enabled: z.boolean() });

export async function GET() {
  const admin = await getSession();
  if (admin?.role !== "ADMIN") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
  return NextResponse.json({ enabled: await isPatientPortalEnabled() }, {
    headers: { "Cache-Control": "no-store" },
  });
}

export async function PUT(request: Request) {
  const admin = await getSession();
  if (admin?.role !== "ADMIN") return NextResponse.json({ error: "Acesso restrito." }, { status: 403 });
  const parsed = settingsSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Configuração inválida." }, { status: 400 });
  const { enabled } = parsed.data;

  await prisma.$transaction(async (tx) => {
    await tx.systemSettings.upsert({
      where: { id: "default" },
      update: { patientPortalEnabled: enabled },
      create: { id: "default", patientPortalEnabled: enabled },
    });
    await tx.auditLog.create({
      data: {
        userId: admin.userId, userRole: admin.role, action: "PATIENT_PORTAL_CHANGED",
        resource: "SystemSettings", resourceId: "default", details: JSON.stringify({ enabled }),
      },
    });
  });
  return NextResponse.json({ enabled });
}
