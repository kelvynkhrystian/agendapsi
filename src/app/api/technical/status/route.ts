import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import fs from "fs";
import path from "path";
import { prisma } from "@/lib/prisma";
import { getSession, verifyPassword } from "@/lib/auth";
import { getEmailCapability } from "@/lib/integrations-email";
import { getSmsCapability } from "@/lib/integrations-sms";
import { getWhatsAppCapability } from "@/lib/integrations-whatsapp";
import { getGatewayConfigs } from "@/lib/payments/registry";
import { sanitizeErrorMessage } from "@/lib/secrets";

function timingSafeCompare(a: string, b: string): boolean {
  const bufA = Buffer.from(a, "utf8");
  const bufB = Buffer.from(b, "utf8");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

/**
 * Extrai a senha/credencial enviada nos cabeçalhos suportados:
 * - Authorization: Bearer <SENHA>
 * - Authorization: Basic <base64(usuario:SENHA)>
 * - X-Technical-Password: <SENHA>
 * - X-Api-Password: <SENHA>
 */
function extractProvidedCredential(req: NextRequest): { provided: boolean; secret: string } {
  const authHeader = req.headers.get("authorization");
  if (authHeader && authHeader.trim().length > 0) {
    const trimmed = authHeader.trim();
    if (/^Bearer\s+/i.test(trimmed)) {
      return { provided: true, secret: trimmed.replace(/^Bearer\s+/i, "").trim() };
    }
    if (/^Basic\s+/i.test(trimmed)) {
      const encoded = trimmed.replace(/^Basic\s+/i, "").trim();
      try {
        const decoded = Buffer.from(encoded, "base64").toString("utf8");
        const colonIdx = decoded.indexOf(":");
        const pwd = colonIdx >= 0 ? decoded.slice(colonIdx + 1) : decoded;
        return { provided: true, secret: pwd.trim() };
      } catch {
        return { provided: true, secret: "" };
      }
    }
    return { provided: true, secret: trimmed };
  }

  const xTechPwd = req.headers.get("x-technical-password") || req.headers.get("x-api-password");
  if (xTechPwd !== null) {
    return { provided: true, secret: xTechPwd.trim() };
  }

  return { provided: false, secret: "" };
}

function mapHealthToTechnicalStatus(
  enabled: boolean,
  configured: boolean,
  persistedHealthStatus: string | null | undefined,
  lastDelivery?: { status: string; simulated: boolean } | null
): { status: string; ok: boolean } {
  if (!enabled) return { status: "DISABLED", ok: true };
  if (!configured) return { status: "MISCONFIGURED", ok: false };

  switch (persistedHealthStatus) {
    case "CONNECTED":
      return { status: "OPERATIONAL", ok: true };
    case "INVALID_AUTH":
      return { status: "AUTH_ERROR", ok: false };
    case "DEVICE_OFFLINE":
      return { status: "DEVICE_OFFLINE", ok: false };
    case "AWAITING_QR":
    case "RECONNECT_REQUIRED":
      return { status: "AWAITING_PAIRING", ok: false };
    case "SERVICE_UNAVAILABLE":
    case "CONNECTION_FAILED":
    case "ERROR":
    case "DISCONNECTED":
      return { status: "ERROR", ok: false };
    case "PARTIAL_API_ONLY":
    case "PARTIAL_SESSION_ONLY":
      return { status: "PARTIAL", ok: false };
    default:
      break;
  }

  if (lastDelivery) {
    if (lastDelivery.status === "DELIVERED" || lastDelivery.status === "ACCEPTED") {
      return { status: "OPERATIONAL", ok: true };
    }
    if (lastDelivery.status === "SIMULATED") {
      return { status: "CONFIGURED_SIMULATED", ok: true };
    }
    if (lastDelivery.status === "FAILED") {
      return { status: "DELIVERY_FAILED", ok: false };
    }
    return { status: "CONFIGURED", ok: true };
  }

  return { status: "CONFIGURED_UNTESTED", ok: true };
}

function mapGatewayOperationalStatus(gateway: {
  providerKey: string;
  isEnabled: boolean;
  hasCredentials: boolean;
  healthStatus: string;
}): { status: string; ok: boolean } {
  if (!gateway.isEnabled) {
    return { status: "DISABLED", ok: true };
  }
  if (gateway.providerKey === "IN_PERSON") {
    return { status: "OPERATIONAL", ok: true };
  }
  if (!gateway.hasCredentials) {
    return { status: "MISCONFIGURED", ok: false };
  }
  if (gateway.healthStatus === "CONNECTED") {
    return { status: "OPERATIONAL", ok: true };
  }
  if (gateway.healthStatus === "ERROR" || gateway.healthStatus === "DISCONNECTED") {
    return { status: "ERROR", ok: false };
  }
  return { status: "CONFIGURED_UNTESTED", ok: true };
}

/**
 * Validação rigorosa de condições para acesso não autenticado de desenvolvimento local.
 */
function isLocalTechnicalStatusPublicAllowed(req: NextRequest): boolean {
  if (process.env.NODE_ENV !== "development") return false;
  if (process.env.PSI_LOCAL_TECHNICAL_STATUS_PUBLIC !== "true") return false;

  const host = (req.headers.get("host") || "").split(":")[0].toLowerCase().trim();
  const urlHostname = req.nextUrl.hostname.toLowerCase().trim();

  const isLoopbackHost =
    host === "127.0.0.1" || host === "localhost" || host === "::1" || host === "[::1]";
  const isLoopbackUrl =
    urlHostname === "127.0.0.1" || urlHostname === "localhost" || urlHostname === "::1";

  if (!isLoopbackHost || !isLoopbackUrl) return false;
  if (req.headers.get("cf-connecting-ip")) return false;

  const forwardedHost = req.headers.get("x-forwarded-host");
  if (forwardedHost) {
    const fHostClean = forwardedHost.split(":")[0].toLowerCase().trim();
    if (fHostClean !== "127.0.0.1" && fHostClean !== "localhost" && fHostClean !== "::1") {
      return false;
    }
  }

  const forwardedFor = req.headers.get("x-forwarded-for");
  if (forwardedFor) {
    for (const ip of forwardedFor.split(",").map((s) => s.trim())) {
      if (ip !== "127.0.0.1" && ip !== "::1" && ip !== "::ffff:127.0.0.1") {
        return false;
      }
    }
  }

  const realIp = req.headers.get("x-real-ip")?.trim();
  if (realIp && realIp !== "127.0.0.1" && realIp !== "::1" && realIp !== "::ffff:127.0.0.1") {
    return false;
  }

  return true;
}

export async function GET(req: NextRequest) {
  const ipAddress = req.headers.get("x-forwarded-for") || req.headers.get("x-real-ip") || "127.0.0.1";
  const userAgent = req.headers.get("user-agent") || undefined;

  try {
    // 1. Carrega configuração dedicada da tabela de suporte
    const supportConfig = await prisma.supportMonitoringConfig.findUnique({
      where: { id: "default" },
    });

    // 2. Validação de autenticação:
    // - Prioridade 1: Senha configurada na tabela SupportMonitoringConfig (via Bearer, Basic ou X-Technical-Password)
    // - Fallback legado: TECHNICAL_STATUS_BEARER_TOKEN (apenas quando nenhuma senha foi cadastrada no banco)
    // - Sessão ADMIN autenticada (somente se não tiver sido enviado um cabeçalho de credencial inválido)
    const { provided: hasCredentialHeader, secret: providedSecret } = extractProvidedCredential(req);
    const configuredEnvToken = process.env.TECHNICAL_STATUS_BEARER_TOKEN?.trim() || "";

    let isPasswordValid = false;
    if (hasCredentialHeader && providedSecret.length > 0) {
      if (supportConfig?.apiPasswordHash) {
        isPasswordValid = await verifyPassword(providedSecret, supportConfig.apiPasswordHash);
      } else if (configuredEnvToken) {
        isPasswordValid = timingSafeCompare(providedSecret, configuredEnvToken);
      }
    }

    let isAdminSession = false;
    if (!hasCredentialHeader && !isPasswordValid) {
      try {
        const session = await getSession();
        if (session && session.role === "ADMIN") {
          isAdminSession = true;
        }
      } catch {
        isAdminSession = false;
      }
    }

    const isAuthenticated = isPasswordValid || isAdminSession;
    // Se uma senha da API já foi configurada em SupportMonitoringConfig, ela é sempre exigida (mesmo em localhost)
    const hasDbApiPassword = Boolean(supportConfig?.apiPasswordHash);
    const isPublicLocalAllowed =
      !hasDbApiPassword &&
      !hasCredentialHeader &&
      !isAuthenticated &&
      isLocalTechnicalStatusPublicAllowed(req);

    if (!isAuthenticated && !isPublicLocalAllowed) {
      await prisma.technicalAccessLog.create({
        data: {
          endpoint: "/api/technical/status",
          ipAddress,
          userAgent,
          success: false,
        },
      });

      return NextResponse.json(
        {
          error:
            "Acesso não autorizado. Envie a senha configurada em Segurança & Monitoramento no cabeçalho Authorization: Bearer <SENHA>.",
        },
        { status: 401 }
      );
    }

    // 3. Coleta exclusivamente dados operacionais e de saúde das integrações
    // (ZERO dados de pacientes, agendamentos, transações financeiras ou prontuários)
    const [settings, gateways, lastEmailDelivery, lastSmsDelivery, lastWaDelivery] =
      await Promise.all([
        prisma.systemSettings.findFirst(),
        getGatewayConfigs(req.nextUrl.origin),
        prisma.notificationDelivery.findFirst({
          where: { channel: "EMAIL" },
          orderBy: { sentAt: "desc" },
          select: { status: true, simulated: true, sentAt: true },
        }),
        prisma.notificationDelivery.findFirst({
          where: { channel: "SMS" },
          orderBy: { sentAt: "desc" },
          select: { status: true, simulated: true, sentAt: true },
        }),
        prisma.notificationDelivery.findFirst({
          where: { channel: "WHATSAPP" },
          orderBy: { sentAt: "desc" },
          select: { status: true, simulated: true, sentAt: true },
        }),
      ]);

    await prisma.technicalAccessLog.create({
      data: {
        endpoint: "/api/technical/status",
        ipAddress,
        userAgent,
        success: true,
      },
    });

    // 4. Saúde do disco local (sem expor contagem de arquivos de pacientes)
    let availableDiskSpaceBytes: number | null = null;
    let storageStatus = "OPERATIONAL";
    try {
      const storageDir = path.resolve(process.cwd(), process.env.STORAGE_DIR || "storage/uploads");
      if (!fs.existsSync(storageDir)) {
        fs.mkdirSync(storageDir, { recursive: true });
      }
      const stats = fs.statfsSync(storageDir);
      availableDiskSpaceBytes = Number(BigInt(stats.bavail) * BigInt(stats.bsize));
      if (availableDiskSpaceBytes < 100 * 1024 * 1024) {
        storageStatus = "LOW_DISK_SPACE";
      }
    } catch {
      availableDiskSpaceBytes = null;
      storageStatus = "UNAVAILABLE";
    }

    // 5. Saúde real dos gateways de pagamento configurados (qual está usando e se está OK)
    const paymentGatewaysStatus = gateways.map((g) => {
      const mapped = mapGatewayOperationalStatus(g);
      return {
        provider: g.providerKey,
        name: g.name,
        enabled: g.isEnabled,
        isDefault: g.isDefault,
        environment: g.environment,
        configured: g.providerKey === "IN_PERSON" ? true : g.hasCredentials,
        ok: mapped.ok,
        status: mapped.status,
        healthStatus: g.healthStatus,
        message: g.healthMessage ? sanitizeErrorMessage(g.healthMessage) : null,
        lastCheckedAt: g.lastCheckedAt,
        lastTestedAt: g.lastTestedAt,
        lastWebhookReceivedAt: g.lastWebhookReceivedAt,
      };
    });

    const activeGateways = paymentGatewaysStatus.filter((g) => g.enabled);
    const activeOkCount = activeGateways.filter((g) => g.ok).length;
    const activeErrorCount = activeGateways.filter((g) => !g.ok).length;

    let paymentsOverallStatus = "NOT_CONFIGURED";
    if (activeGateways.length > 0) {
      if (activeErrorCount === 0) {
        paymentsOverallStatus = "OPERATIONAL";
      } else if (activeOkCount > 0) {
        paymentsOverallStatus = "DEGRADED";
      } else {
        paymentsOverallStatus = "ERROR";
      }
    }

    const defaultActiveGateway =
      activeGateways.find((g) => g.isDefault) || activeGateways[0] || null;

    // 6. Saúde real das integrações de comunicação e teleconsulta (E-mail, SMS, WhatsApp, Vídeo)
    const emailCap = getEmailCapability(settings);
    const smsCap = getSmsCapability(settings);
    const waCap = getWhatsAppCapability(settings);

    const emailEval = mapHealthToTechnicalStatus(
      emailCap.enabled,
      emailCap.configured,
      settings?.emailHealthStatus,
      lastEmailDelivery
    );
    const smsEval = mapHealthToTechnicalStatus(
      smsCap.enabled,
      smsCap.configured,
      settings?.smsHealthStatus,
      lastSmsDelivery
    );
    const waEval = mapHealthToTechnicalStatus(
      waCap.enabled,
      waCap.configured,
      settings?.whatsappHealthStatus,
      lastWaDelivery
    );

    const activeVideoProvider = settings?.activeVideoProvider || "PEERJS";
    let videoOk = true;
    let videoStatus = "OPERATIONAL";
    if (activeVideoProvider === "GOOGLE_MEET") {
      const connected = settings?.googleMeetStatus === "CONNECTED";
      videoOk = connected;
      videoStatus = connected ? "OPERATIONAL" : "NOT_CONNECTED";
    } else if (activeVideoProvider === "PEERJS") {
      if (settings?.peerJsTestStatus === "ERROR" || settings?.peerJsTestStatus === "FAILED") {
        videoOk = false;
        videoStatus = "ERROR";
      }
    }

    const hasAnySubsystemError =
      paymentsOverallStatus === "ERROR" ||
      paymentsOverallStatus === "DEGRADED" ||
      !emailEval.ok ||
      !smsEval.ok ||
      !waEval.ok ||
      !videoOk ||
      storageStatus !== "OPERATIONAL";

    const applicationVersion = process.env.npm_package_version || "1.0.0";
    const installationId = process.env.INSTALLATION_ID || "psi-standalone-instance-default";
    const timestamp = new Date().toISOString();

    const basePayload = {
      installation: {
        applicationVersion,
        ...(isAuthenticated ? { installationId } : {}),
        timestamp,
        applicationStatus: hasAnySubsystemError ? "DEGRADED" : "OPERATIONAL",
        databaseStatus: "OPERATIONAL",
        encryptionAtRest: "AES-256-GCM",
      },
      ...(isAuthenticated
        ? {
            supportContact: {
              name: supportConfig?.contactName || null,
              phone: supportConfig?.contactPhone || null,
              email: supportConfig?.contactEmail || null,
              configured: Boolean(
                supportConfig?.contactName ||
                  supportConfig?.contactPhone ||
                  supportConfig?.contactEmail
              ),
            },
          }
        : {}),
      storage: {
        status: storageStatus,
        availableDiskSpaceBytes,
      },
      payments: {
        overallStatus: paymentsOverallStatus,
        ok: paymentsOverallStatus === "OPERATIONAL",
        activeProviders: activeGateways.map((g) => g.provider),
        activeProviderNames: activeGateways.map((g) => g.name),
        defaultProvider: defaultActiveGateway?.provider || null,
        gateways: paymentGatewaysStatus,
      },
      integrations: {
        email: {
          enabled: emailCap.enabled,
          configured: emailCap.configured,
          ok: emailEval.ok,
          status: emailEval.status,
          mode: settings?.emailMode || "DEFAULT",
          healthStatus: settings?.emailHealthStatus || "NOT_CONFIGURED",
          message: settings?.emailHealthMessage
            ? sanitizeErrorMessage(settings.emailHealthMessage)
            : null,
          lastCheckedAt: settings?.emailLastCheckedAt
            ? settings.emailLastCheckedAt.toISOString()
            : null,
          lastTestedAt: settings?.emailLastTestedAt
            ? settings.emailLastTestedAt.toISOString()
            : null,
        },
        sms: {
          enabled: smsCap.enabled,
          configured: smsCap.configured,
          ok: smsEval.ok,
          status: smsEval.status,
          provider: settings?.smsProvider || "TEXTBEE",
          hostingMode: settings?.textbeeHostingMode || "CLOUD",
          healthStatus: settings?.smsHealthStatus || "NOT_CONFIGURED",
          message: settings?.smsHealthMessage
            ? sanitizeErrorMessage(settings.smsHealthMessage)
            : null,
          lastCheckedAt: settings?.smsLastCheckedAt
            ? settings.smsLastCheckedAt.toISOString()
            : null,
          lastTestedAt: settings?.smsLastTestedAt
            ? settings.smsLastTestedAt.toISOString()
            : null,
        },
        whatsapp: {
          enabled: waCap.enabled,
          configured: waCap.configured,
          ok: waEval.ok,
          status: waEval.status,
          provider: settings?.whatsappProvider || "GENERIC",
          healthStatus: settings?.whatsappHealthStatus || "NOT_CONFIGURED",
          message: settings?.whatsappHealthMessage
            ? sanitizeErrorMessage(settings.whatsappHealthMessage)
            : null,
          lastCheckedAt: settings?.whatsappLastCheckedAt
            ? settings.whatsappLastCheckedAt.toISOString()
            : null,
          lastTestedAt: settings?.whatsappLastTestedAt
            ? settings.whatsappLastTestedAt.toISOString()
            : null,
        },
        video: {
          activeProvider: activeVideoProvider,
          ok: videoOk,
          status: videoStatus,
          lastTestedAt: settings?.peerJsLastTestedAt
            ? settings.peerJsLastTestedAt.toISOString()
            : null,
          testStatus: settings?.peerJsTestStatus || null,
        },
      },
      ...(isPublicLocalAllowed ? { accessMode: "UNAUTHENTICATED_LOCAL_DEV" } : {}),
      privacyNotice:
        "Endpoint operacional exclusivo para diagnóstico técnico de saúde das integrações e contato de suporte. Nenhum dado de paciente, agendamento, transação financeira, prontuário ou credencial é exposto.",
    };

    return NextResponse.json(basePayload, {
      headers: { "Cache-Control": "no-store" },
    });
  } catch (error) {
    console.error("Erro no status técnico:", error);
    return NextResponse.json(
      { error: "Erro interno ao processar diagnóstico técnico operacional." },
      { status: 500 }
    );
  }
}
