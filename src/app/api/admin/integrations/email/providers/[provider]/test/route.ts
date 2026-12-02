import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import { EMAIL_PROVIDER_SLUG_MAP, type EmailProviderKey } from "@/lib/email/types";
import { getEmailProviderByKey, verifyOrTestEmailProvider } from "@/lib/email/registry";
import { isRestoreInProgress, RESTORE_MAINTENANCE_MESSAGE } from "@/lib/backup";

const testProviderSchema = z.object({
  smtpHost: z.string().max(255).optional().nullable(),
  smtpPort: z.number().int().min(1).max(65535).optional().nullable(),
  smtpEncryption: z.enum(["TLS", "SSL", "NONE"]).optional(),
  smtpUser: z.string().max(255).optional().nullable(),
  smtpPass: z.string().max(512).optional().nullable(),
  senderEmail: z.string().max(255).optional().nullable(),
  senderName: z.string().max(120).optional().nullable(),
  replyTo: z.string().max(255).optional().nullable(),
  recipientEmail: z.string().email("Informe um e-mail de destino válido.").optional().or(z.literal("")),
});

function resolveProviderKey(raw: string): EmailProviderKey | null {
  const normalized = (raw || "").trim().toLowerCase();
  if (EMAIL_PROVIDER_SLUG_MAP[normalized]) return EMAIL_PROVIDER_SLUG_MAP[normalized];
  const upper = (raw || "").trim().toUpperCase();
  if (
    upper === "GMAIL" ||
    upper === "BREVO" ||
    upper === "MAILJET" ||
    upper === "RESEND" ||
    upper === "MAILGUN" ||
    upper === "CUSTOM_SMTP"
  ) {
    return upper;
  }
  return null;
}

export async function POST(
  req: NextRequest,
  context: { params: Promise<{ provider: string }> }
) {
  try {
    const admin = await requireAdmin();
    if (await isRestoreInProgress()) {
      return NextResponse.json({ error: RESTORE_MAINTENANCE_MESSAGE }, { status: 503 });
    }

    const { provider } = await context.params;
    const providerKey = resolveProviderKey(provider);
    if (!providerKey) {
      return NextResponse.json({ error: "Provedor de e-mail inválido." }, { status: 404 });
    }

    const rawBody = await req.json().catch(() => ({}));
    const parsed = testProviderSchema.safeParse(rawBody || {});
    if (!parsed.success) {
      return NextResponse.json(
        { error: "Dados de teste inválidos.", details: parsed.error.flatten().fieldErrors },
        { status: 400 }
      );
    }

    const result = await verifyOrTestEmailProvider(providerKey, {
      ...parsed.data,
      recipientEmail: parsed.data.recipientEmail?.trim() || null,
    });

    const updatedProvider = await getEmailProviderByKey(providerKey);

    await prisma.auditLog
      .create({
        data: {
          userId: admin.userId,
          userRole: "ADMIN",
          action: parsed.data.recipientEmail?.trim()
            ? "EMAIL_PROVIDER_TEST_SENT"
            : "EMAIL_PROVIDER_VERIFIED",
          resource: "EmailProviderConfig",
          resourceId: updatedProvider?.id || providerKey,
          details: JSON.stringify({
            providerKey,
            ok: result.ok,
            healthStatus: result.healthStatus,
            latencyMs: result.latencyMs,
          }),
        },
      })
      .catch(() => undefined);

    return NextResponse.json(
      {
        success: result.ok,
        ...result,
        provider: updatedProvider,
      },
      { status: result.ok ? 200 : 422 }
    );
  } catch (error: unknown) {
    if (
      error instanceof Error &&
      (error.message === "UNAUTHORIZED" || error.message === "FORBIDDEN")
    ) {
      return NextResponse.json({ error: "Acesso restrito ao administrador." }, { status: 403 });
    }
    console.error("[PSI] Erro ao testar provedor de e-mail:", error);
    return NextResponse.json(
      { error: "Erro interno ao testar conexão do provedor de e-mail." },
      { status: 500 }
    );
  }
}
