import { NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { findPublicForm, hashPublicFormToken, pendingPublicFormStatuses, publicFormAnswersSchema, publicFormSnapshotSchema, validatePublicFormAnswers } from "@/lib/public-patient-forms";

const submissionSchema = z.object({ answers: publicFormAnswersSchema });
const headers = { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" };

function reply(body: { error: string } | { completed: true }, status = 200) {
  return NextResponse.json(body, { status, headers });
}

export async function POST(request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const assignment = await findPublicForm(token);
  if (!assignment) return reply({ error: "Página não encontrada." }, 404);
  if (assignment.status === "COMPLETED") return reply({ error: "Este formulário já foi respondido." }, 409);

  const form = publicFormSnapshotSchema.safeParse(assignment.snapshot);
  if (!form.success) return reply({ error: "Formulário indisponível." }, 404);
  const input = submissionSchema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply({ error: "Verifique as respostas informadas." }, 400);
  const result = validatePublicFormAnswers(form.data, input.data.answers);
  if (!result.answers) return reply({ error: result.error }, 400);

  const now = new Date();
  const accepted = await prisma.$transaction(async (tx) => {
    const update = await tx.patientFormAssignment.updateMany({
      where: {
        id: assignment.id, publicTokenHash: hashPublicFormToken(token),
        status: { in: [...pendingPublicFormStatuses] }, expiresAt: { gt: now },
      },
      data: { status: "COMPLETED", submittedAt: now, answers: result.answers },
    });
    if (!update.count) return false;
    await tx.auditLog.create({
      data: { userRole: "SYSTEM", action: "PUBLIC_FORM_COMPLETED", resource: "PatientFormAssignment", resourceId: assignment.id },
    });
    return true;
  });
  if (accepted) return reply({ completed: true });
  const current = await findPublicForm(token);
  if (current?.status === "COMPLETED") return reply({ error: "Este formulário já foi respondido." }, 409);
  return reply({ error: "Página não encontrada." }, 404);
}
