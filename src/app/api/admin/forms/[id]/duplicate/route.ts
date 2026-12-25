import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requireAdmin } from "@/lib/auth";
import { anamnesisQuestions } from "@/lib/forms-system";

export async function POST(
  _req: NextRequest,
  { params }: { params: Promise<{ id: string }> }
) {
  try {
    const admin = await requireAdmin();
    const { id } = await params;

    const source = await prisma.formTemplate.findUnique({
      where: { id },
      include: {
        questions: {
          orderBy: { orderIndex: "asc" },
        },
      },
    });

    if (!source) {
      return NextResponse.json({ error: "Formulário de origem não encontrado." }, { status: 404 });
    }

    const duplicated = await prisma.$transaction(async (tx) => {
      const record = await tx.formTemplate.create({
        data: {
          title: `Cópia de ${source.title}`.slice(0, 190),
          description: source.description,
          instructions: source.instructions,
          status: "DRAFT",
          version: 1,
          questions: {
            create: anamnesisQuestions(source.id, source.questions).map((q) => ({
              type: q.type,
              label: q.label,
              description: q.description,
              placeholder: q.placeholder,
              isRequired: q.isRequired,
              orderIndex: q.orderIndex,
              options: q.options as any,
            })),
          },
        },
        include: {
          questions: true,
        },
      });
      await tx.auditLog.create({ data: {
        userId: admin.userId,
        userRole: admin.role,
        action: "FORM_DUPLICATED",
        resource: "FormTemplate",
        resourceId: record.id,
        details: JSON.stringify({ title: record.title }),
      } });
      return record;
    });

    return NextResponse.json({ form: duplicated }, { status: 201 });
  } catch (err: any) {
    if (err?.message === "UNAUTHORIZED" || err?.message === "FORBIDDEN") {
      return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
    }
    console.error("Erro ao duplicar formulário:", err);
    return NextResponse.json({ error: "Erro interno ao duplicar formulário." }, { status: 500 });
  }
}
