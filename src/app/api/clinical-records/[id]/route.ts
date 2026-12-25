import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";

const updateSchema = z.object({
  noteRichText: z.string().min(1),
  summary: z.string().nullable().optional(),
  moodRating: z.number().int().min(1).max(10).nullable().optional(),
});
const archiveSchema = z.object({ archived: z.boolean() });

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    if (await isRestoreInProgress()) {
      return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    }

    const result = archiveSchema.safeParse(await req.json().catch(() => null));
    if (!result.success) {
      return NextResponse.json({ error: "Ação inválida para a evolução clínica." }, { status: 400 });
    }

    const { id } = await params;
    const { archived } = result.data;
    const record = await prisma.$transaction(async (tx) => {
      const change = await tx.clinicalRecord.updateMany({
        where: { id, archivedAt: archived ? null : { not: null } },
        data: { archivedAt: archived ? new Date() : null },
      });
      if (change.count) {
        await tx.auditLog.create({
          data: {
            userId: admin.userId,
            userRole: "ADMIN",
            action: archived ? "CLINICAL_RECORD_ARCHIVED" : "CLINICAL_RECORD_RESTORED",
            resource: "ClinicalRecord",
            resourceId: id,
          },
        });
      }
      return tx.clinicalRecord.findUnique({ where: { id }, select: { id: true, archivedAt: true } });
    });

    return record
      ? NextResponse.json(record)
      : NextResponse.json({ error: "Evolução clínica não encontrada." }, { status: 404 });
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso restrito ao profissional." }, { status: 403 });
    }
    console.error("Erro ao alterar a visibilidade da evolução clínica:", error);
    return NextResponse.json({ error: "Não foi possível atualizar a evolução clínica." }, { status: 500 });
  }
}

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id } = await params;

    const record = await prisma.clinicalRecord.findUnique({
      where: { id },
      include: {
        patient: true,
        revisions: { orderBy: { revisedAt: "desc" } },
      },
    });

    if (!record) {
      return NextResponse.json({ error: "Prontuário não encontrado." }, { status: 404 });
    }

    return NextResponse.json(record);
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso restrito ao profissional." }, { status: 403 });
    }
    console.error("Erro ao carregar prontuário:", error);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}

export async function PUT(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const adminSession = await requireAdmin();
    const { id } = await params;
    const body = await req.json();
    const result = updateSchema.safeParse(body);

    if (!result.success) {
      return NextResponse.json(
        { error: "Dados inválidos", details: result.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const { noteRichText, summary, moodRating } = result.data;

    const existing = await prisma.clinicalRecord.findUnique({
      where: { id },
    });

    if (!existing) {
      return NextResponse.json({ error: "Prontuário não encontrado." }, { status: 404 });
    }

    // Salva revisão anterior e atualiza o prontuário em transação atômica
    const updated = await prisma.$transaction(async (tx) => {
      // 1. Cria snapshot da revisão anterior
      await tx.clinicalRecordRevision.create({
        data: {
          recordId: id,
          contentSnapshot: existing.noteRichText,
          moodRatingSnapshot: existing.moodRating,
          revisedBy: adminSession.userId,
        },
      });

      // 2. Atualiza registro clínico
      const rec = await tx.clinicalRecord.update({
        where: { id },
        data: {
          noteRichText,
          ...(summary !== undefined ? { summary: summary ? summary.trim() || null : null } : {}),
          ...(moodRating !== undefined ? { moodRating } : {}),
        },
      });

      // 3. Auditoria
      await tx.auditLog.create({
        data: {
          userId: adminSession.userId,
          userRole: "ADMIN",
          action: "CLINICAL_RECORD_REVISED",
          resource: "ClinicalRecord",
          resourceId: id,
          ipAddress: req.headers.get("x-forwarded-for") || "127.0.0.1",
        },
      });

      return rec;
    });

    return NextResponse.json(updated);
  } catch (error: unknown) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso restrito ao profissional." }, { status: 403 });
    }
    console.error("Erro ao atualizar prontuário:", error);
    return NextResponse.json({ error: "Erro interno." }, { status: 500 });
  }
}
