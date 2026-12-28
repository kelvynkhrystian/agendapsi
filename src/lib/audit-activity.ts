import { prisma } from "@/lib/prisma";
import { EMAIL_PROVIDERS_META, type EmailProviderKey } from "@/lib/email/types";
import { formatActivityAction, formatDate, formatTime } from "@/lib/utils";
import { bookingRequestSummaryDetails } from "@/lib/booking-request";

export const RECENT_ACTIVITY_LIMIT = 11;

export interface AuditActivity {
  id: string;
  action: string;
  label: string;
  createdAt: string;
  actor: string;
  subject?: string;
  context?: string;
  previousStartAt?: string;
  newStartAt?: string;
}

const resourceLabels: Record<string, string> = {
  AdminAccount: "Acesso do profissional",
  Appointment: "Agendamento",
  BackupJob: "Backup",
  BookingRequest: "Solicitação de agendamento",
  ClinicalRecord: "Prontuário",
  EmailProviderConfig: "Provedor de e-mail",
  FormTemplate: "Formulário",
  Patient: "Paciente",
  PatientFormAssignment: "Envio de formulário",
  Payment: "Pagamento",
  Service: "Serviço",
  StoredFile: "Documento",
  StoredFileShare: "Compartilhamento de documento",
  SystemSettings: "Configurações do sistema",
};

function readDetails(value: string | null): Record<string, unknown> {
  if (!value) return {};
  try {
    const parsed: unknown = JSON.parse(value);
    return parsed && typeof parsed === "object" && !Array.isArray(parsed) ? parsed as Record<string, unknown> : {};
  } catch {
    return {};
  }
}

function shortText(value: unknown) {
  return typeof value === "string" ? value.trim().replace(/\s+/g, " ").slice(0, 150) || undefined : undefined;
}

function auditDate(value: unknown) {
  return typeof value === "string" && /^\d{4}-\d{2}-\d{2}T/.test(value) && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : undefined;
}

export function formatActivityDate(date: string, timezone: string) {
  return `${formatDate(date, timezone)} às ${formatTime(date, timezone)}`;
}

export async function readAuditActivities({ skip = 0, take }: { skip?: number; take: number }): Promise<AuditActivity[]> {
  const logs = await prisma.auditLog.findMany({
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    skip,
    take,
    select: { id: true, action: true, createdAt: true, userId: true, userRole: true, resource: true, resourceId: true, details: true },
  });
  const entries = logs.map((log) => ({ ...log, metadata: readDetails(log.details) }));
  const adminIds = new Set<string>();
  const patientIds = new Set<string>();
  const appointmentIds = new Set<string>();
  const bookingRequestIds = new Set<string>();

  for (const entry of entries) {
    if (entry.userId && entry.userRole === "ADMIN") adminIds.add(entry.userId);
    if (entry.userId && entry.userRole === "PATIENT") patientIds.add(entry.userId);
    if (entry.resourceId && entry.resource === "Patient") patientIds.add(entry.resourceId);
    if (entry.resourceId && entry.resource === "Appointment") appointmentIds.add(entry.resourceId);
    if (entry.resourceId && entry.resource === "BookingRequest") bookingRequestIds.add(entry.resourceId);
    if (["Appointment", "StoredFile", "StoredFileShare", "PatientFormAssignment", "ClinicalRecord", "Payment"].includes(entry.resource) && typeof entry.metadata.patientId === "string") {
      patientIds.add(entry.metadata.patientId);
    }
  }

  const idsFor = (resource: string) => entries.flatMap(entry =>
    entry.resource === resource && entry.resourceId ? [entry.resourceId] : []
  );
  const paymentIds = idsFor("Payment");
  const recordIds = idsFor("ClinicalRecord");
  const assignmentIds = idsFor("PatientFormAssignment");
  const patientSelect = { id: true, patient: { select: { fullName: true } } } as const;
  const [admins, patients, appointments, bookingRequests, payments, records, assignments] = await Promise.all([
    adminIds.size ? prisma.adminAccount.findMany({ where: { id: { in: [...adminIds] } }, select: { id: true, name: true } }) : [],
    patientIds.size ? prisma.patient.findMany({ where: { id: { in: [...patientIds] } }, select: { id: true, fullName: true } }) : [],
    appointmentIds.size ? prisma.appointment.findMany({
      where: { id: { in: [...appointmentIds] } },
      select: { id: true, patient: { select: { fullName: true } }, service: { select: { name: true } } },
    }) : [],
    bookingRequestIds.size ? prisma.bookingRequest.findMany({
      where: { id: { in: [...bookingRequestIds] } },
      select: { id: true, fullName: true, serviceName: true, modality: true, durationMinutes: true, priceCents: true, requestedStartAt: true },
    }) : [],
    paymentIds.length ? prisma.payment.findMany({ where: { id: { in: paymentIds } }, select: patientSelect }) : [],
    recordIds.length ? prisma.clinicalRecord.findMany({ where: { id: { in: recordIds } }, select: patientSelect }) : [],
    assignmentIds.length ? prisma.patientFormAssignment.findMany({ where: { id: { in: assignmentIds } }, select: patientSelect }) : [],
  ]);
  const adminNames = new Map(admins.map((admin) => [admin.id, admin.name]));
  const patientNames = new Map(patients.map((patient) => [patient.id, patient.fullName]));
  const appointmentInfo = new Map(appointments.map((appointment) => [appointment.id, appointment]));
  const bookingRequestInfo = new Map(bookingRequests.map((request) => [request.id, request]));

  return entries.map(({ id, action, createdAt, userId, userRole, resource, resourceId, metadata }) => {
    const actorName = userRole === "ADMIN" ? adminNames.get(userId ?? "") : patientNames.get(userId ?? "");
    const actorRole = userRole === "ADMIN" ? "Profissional" : userRole === "PATIENT" ? "Paciente" : userRole === "SYSTEM" ? "Sistema" : "Responsável não identificado";
    const actor = actorName && (userRole === "ADMIN" || userRole === "PATIENT") ? `${actorName} · ${actorRole}` : actorRole;
    const activity: AuditActivity = { id, action, label: formatActivityAction(action), createdAt: createdAt.toISOString(), actor };

    const knownPatient = typeof metadata.patientId === "string" ? patientNames.get(metadata.patientId) : undefined;
    // A interface só recebe os campos permitidos para cada tipo de registro.
    switch (resource) {
      case "Appointment": {
        const appointment = appointmentInfo.get(resourceId ?? "");
        activity.subject = shortText(metadata.patientName) ?? knownPatient ?? appointment?.patient.fullName;
        activity.context = shortText(metadata.serviceName) ?? appointment?.service.name;
        if (action === "APPOINTMENT_RESCHEDULED") {
          activity.previousStartAt = auditDate(metadata.previousStartAt);
          activity.newStartAt = auditDate(metadata.newStartAt);
        } else if (action === "APPOINTMENT_CREATED" || action === "APPOINTMENT_DELETED") {
          activity.newStartAt = auditDate(metadata.startAt);
        }
        break;
      }
      case "Patient":
        activity.subject = shortText(metadata.fullName) ?? patientNames.get(resourceId ?? "");
        break;
      case "BookingRequest": {
        const request = bookingRequestInfo.get(resourceId ?? "");
        const service = shortText(metadata.serviceName) ?? shortText(request?.serviceName);
        const previous = auditDate(metadata.previousStartAt);
        activity.subject = shortText(request?.fullName);
        activity.context = [service, request && bookingRequestSummaryDetails(request)].filter(Boolean).join(" · ") || undefined;
        activity.newStartAt = auditDate(metadata.newStartAt) ?? previous ?? auditDate(metadata.startAt) ?? request?.requestedStartAt.toISOString();
        activity.previousStartAt = previous !== activity.newStartAt ? previous : undefined;
        break;
      }
      case "StoredFile":
        activity.subject = shortText(metadata.title);
        activity.context = knownPatient;
        if (!knownPatient && typeof metadata.sharesRevokedCount === "number" && metadata.sharesRevokedCount > 0) {
          activity.context = metadata.sharesRevokedCount === 1 ? "1 compartilhamento encerrado" : metadata.sharesRevokedCount + " compartilhamentos encerrados";
        }
        break;
      case "StoredFileShare":
        activity.subject = knownPatient;
        break;
      case "Payment":
        activity.subject = knownPatient ?? payments.find(item => item.id === resourceId)?.patient.fullName;
        break;
      case "ClinicalRecord":
        activity.subject = knownPatient ?? records.find(item => item.id === resourceId)?.patient.fullName;
        break;
      case "FormTemplate":
        activity.subject = shortText(metadata.title);
        break;
      case "PatientFormAssignment":
        activity.subject = shortText(metadata.formTitle);
        activity.context = shortText(metadata.patientName) ?? knownPatient ?? assignments.find(item => item.id === resourceId)?.patient.fullName;
        break;
      case "Service":
        activity.subject = shortText(metadata.name) ?? shortText(metadata.serviceName);
        break;
      case "BackupJob":
        activity.subject = shortText(metadata.filename)?.split(/[/\\]/).pop();
        break;
      case "EmailProviderConfig": {
        const key = typeof metadata.providerKey === "string" ? metadata.providerKey as EmailProviderKey : undefined;
        activity.subject = key && Object.hasOwn(EMAIL_PROVIDERS_META, key) ? EMAIL_PROVIDERS_META[key].name : undefined;
        const enabled = metadata.isEnabled;
        if (typeof enabled === "boolean") activity.context = enabled ? "Provedor ativo" : "Provedor desativado";
        break;
      }
      case "SystemSettings":
        if (action === "PATIENT_PORTAL_CHANGED" && typeof metadata.enabled === "boolean") {
          activity.context = metadata.enabled ? "Painel do paciente ativado" : "Modo interno ativado";
        }
        if (action === "INTEGRATION_EMAIL_UPDATED" && typeof metadata.enabled === "boolean") {
          activity.context = metadata.enabled ? "Envio de e-mails ativado" : "Envio de e-mails desativado";
        }
        if (action === "BACKUP_SETTINGS_UPDATED" && typeof metadata.autoBackupEnabled === "boolean") {
          activity.context = metadata.autoBackupEnabled ? "Backup automático ativado" : "Backup automático desativado";
        }
        break;
    }

    if (activity.label === "Atividade registrada no sistema" && resourceLabels[resource]) {
      activity.label = `Atividade em ${resourceLabels[resource]}`;
    }
    if (userRole === "PATIENT" && !activity.subject && !activity.context) activity.subject = actorName;
    return activity;
  });
}
