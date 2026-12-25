import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { anamnesisQuestions, ensureSystemAnamnesisFormTemplate, SYSTEM_ANAMNESIS_FORM_ID } from "@/lib/forms-system";
import { isPatientPortalEnabled } from "@/lib/patient-portal";
import { resolvePublicOrigin } from "@/lib/public-origin";
import { createPublicFormToken, hashPublicFormToken, publicFormValidityMs } from "@/lib/public-patient-forms";

const assignFormSchema = z.object({
  templateId: z.string().min(1).optional(),
  anamnesis: z.boolean().optional(),
  shareByLink: z.boolean().optional(),
  expiresAt: z.string().datetime().optional().nullable(),
  notes: z.string().max(2000).optional().nullable(),
}).refine((input) => Boolean(input.templateId) !== Boolean(input.anamnesis));

const renewLinkSchema = z.object({ assignmentId: z.string().min(1).max(80) });

export async function GET(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    await requireAdmin();
    const { id: patientId } = await params;

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
      select: { id: true, fullName: true, email: true },
    });

    if (!patient) {
      return NextResponse.json({ error: "Paciente não encontrado." }, { status: 404 });
    }

    const assignments = await prisma.patientFormAssignment.findMany({
      where: { patientId },
      include: {
        template: {
          select: {
            id: true,
            title: true,
            status: true,
            version: true,
          },
        },
      },
      orderBy: { createdAt: "desc" },
    });

    // Atualiza automaticamente itens expirados se necessário
    const now = new Date();
    const formatted = assignments.map((a) => {
      let currentStatus = a.status;
      if (
        (currentStatus === "PENDING" || currentStatus === "IN_PROGRESS") &&
        a.expiresAt &&
        new Date(a.expiresAt) < now
      ) {
        currentStatus = "EXPIRED";
      }

      const snapshot = a.snapshot as any;
      const questionsCount = Array.isArray(snapshot?.questions) ? snapshot.questions.length : 0;
      const answersObj = (a.answers as Record<string, any>) || {};
      const answeredCount = Object.keys(answersObj).filter(
        (k) => answersObj[k] !== undefined && answersObj[k] !== null && answersObj[k] !== ""
      ).length;

      return {
        id: a.id,
        patientId: a.patientId,
        templateId: a.templateId,
        isAnamnesis: a.templateId === SYSTEM_ANAMNESIS_FORM_ID,
        sharedByLink: Boolean(a.publicTokenHash),
        formTitle: snapshot?.title || a.template?.title || "Formulário",
        formVersion: a.formVersion,
        status: currentStatus,
        expiresAt: a.expiresAt ? a.expiresAt.toISOString() : null,
        submittedAt: a.submittedAt ? a.submittedAt.toISOString() : null,
        createdAt: a.createdAt.toISOString(),
        updatedAt: a.updatedAt.toISOString(),
        notes: a.notes,
        hasPdf: a.status === "COMPLETED",
        totalQuestions: questionsCount,
        answeredQuestions: answeredCount,
      };
    });

    return NextResponse.json({ assignments: formatted });
  } catch (error: any) {
    if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 403 });
    }
    console.error("Erro ao listar atribuições do paciente:", error);
    return NextResponse.json({ error: "Erro interno ao listar formulários." }, { status: 500 });
  }
}

export async function POST(
  req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id: patientId } = await params;

    const patient = await prisma.patient.findUnique({
      where: { id: patientId },
    });

    if (!patient) {
      return NextResponse.json({ error: "Paciente não encontrado." }, { status: 404 });
    }

    const body = await req.json();
    const parsed = assignFormSchema.safeParse(body);

    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados inválidos.", details: parsed.error.format() },
        { status: 400 }
      );
    }

    const { anamnesis, expiresAt, notes, shareByLink } = parsed.data;
    const shared = !(await isPatientPortalEnabled()) || Boolean(shareByLink) || Boolean(anamnesis);
    const rawToken = shared ? createPublicFormToken() : null;
    const templateId = anamnesis
      ? (await ensureSystemAnamnesisFormTemplate())?.id
      : parsed.data.templateId;
    if (!templateId) return NextResponse.json({ error: "Modelo de formulário indisponível." }, { status: 404 });

    // Busca o template e suas questões ordenadas
    const template = await prisma.formTemplate.findUnique({
      where: { id: templateId },
      include: {
        questions: {
          orderBy: { orderIndex: "asc" },
        },
      },
    });

    if (!template) {
      return NextResponse.json({ error: "Modelo de formulário não encontrado." }, { status: 404 });
    }

    if (template.status !== "PUBLISHED") {
      return NextResponse.json(
        { error: "Apenas formulários com status 'Publicado' podem ser atribuídos a pacientes." },
        { status: 400 }
      );
    }

    // Congela o Snapshot Imutável para que futuras alterações no template não alterem esta atribuição
    const snapshot = {
      templateId: template.id,
      title: template.title,
      description: template.description,
      instructions: template.instructions,
      version: template.version,
      snapshottedAt: new Date().toISOString(),
      questions: anamnesisQuestions(template.id, template.questions).map((q) => ({
        id: q.id,
        type: q.type,
        label: q.label,
        description: q.description,
        placeholder: q.placeholder,
        isRequired: q.isRequired,
        orderIndex: q.orderIndex,
        options: q.options,
      })),
    };

    const assignment = await prisma.$transaction(async (tx) => {
      const created = await tx.patientFormAssignment.create({
        data: {
          patientId,
          templateId,
          formVersion: template.version,
          status: "PENDING",
          snapshot,
          answers: {},
          expiresAt: shared ? new Date(Date.now() + publicFormValidityMs) : expiresAt ? new Date(expiresAt) : null,
          publicTokenHash: rawToken ? hashPublicFormToken(rawToken) : null,
          notes: notes || null,
        },
      });

      // Cria notificação interna para o paciente
      if (!shared) await tx.notification.create({
        data: {
          recipientId: patient.id,
          recipientRole: "PATIENT",
          eventType: "FORM_ASSIGNED",
          title: "Novo formulário atribuído",
          message: `Você tem um novo formulário para preencher: "${template.title}". Acesse sua área do paciente para responder.`,
          targetUrl: `/paciente/formularios/${created.id}`,
          relatedEntityType: "FORM_ASSIGNMENT",
          relatedEntityId: created.id,
        },
      });

      // Registra no AuditLog
      await tx.auditLog.create({
        data: {
          userId: admin.userId,
          userRole: admin.role,
          action: shared ? "PUBLIC_FORM_LINK_CREATED" : "ASSIGN_FORM",
          resource: "PatientFormAssignment",
          resourceId: created.id,
          details: JSON.stringify({
            patientId,
            patientName: patient.fullName,
            templateId: template.id,
            formTitle: template.title,
            formVersion: template.version,
          }),
        },
      });

      return created;
    });

    return NextResponse.json({
      message: shared ? "Link do formulário gerado." : "Formulário atribuído com sucesso.",
      assignmentId: assignment.id,
      ...(rawToken ? { publicLink: `${resolvePublicOrigin(req)}/responder/${rawToken}`, token: rawToken, expiresAt: assignment.expiresAt } : {}),
    }, { status: 201, headers: { "Cache-Control": "no-store" } });
  } catch (error: any) {
    if (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 403 });
    }
    console.error("Erro ao atribuir formulário ao paciente:", error);
    return NextResponse.json({ error: "Erro interno ao atribuir formulário." }, { status: 500 });
  }
}

export async function PATCH(req: NextRequest, { params }: { params: Promise<{ id: string }> }) {
  try {
    const admin = await requireAdmin();
    const { id: patientId } = await params;
    const parsed = renewLinkSchema.safeParse(await req.json().catch(() => null));
    if (!parsed.success) return NextResponse.json({ error: "Formulário inválido." }, { status: 400 });
    const { assignmentId } = parsed.data;
    const token = createPublicFormToken();
    const expiresAt = new Date(Date.now() + publicFormValidityMs);

    const changed = await prisma.$transaction(async (tx) => {
      const updated = await tx.patientFormAssignment.updateMany({
        where: { id: assignmentId, patientId, status: { in: ["PENDING", "IN_PROGRESS", "EXPIRED"] } },
        data: { status: "PENDING", publicTokenHash: hashPublicFormToken(token), expiresAt },
      });
      if (!updated.count) return false;
      await tx.auditLog.create({
        data: {
          userId: admin.userId, userRole: admin.role, action: "PUBLIC_FORM_LINK_CREATED",
          resource: "PatientFormAssignment", resourceId: assignmentId,
        },
      });
      return true;
    });
    if (!changed) return NextResponse.json({ error: "Formulário indisponível para compartilhar." }, { status: 404 });
    return NextResponse.json({ publicLink: `${resolvePublicOrigin(req)}/responder/${token}`, token, expiresAt }, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    if (error instanceof Error && (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")) {
      return NextResponse.json({ error: "Acesso não autorizado." }, { status: 403 });
    }
    return NextResponse.json({ error: "Não foi possível gerar o novo link." }, { status: 500 });
  }
}
