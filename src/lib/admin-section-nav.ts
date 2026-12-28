export const SITE_SECTIONS = {
  "sec-loading": "Geral",
  "sec-1": "Início",
  "sec-2": "Atendimentos",
  "sec-3": "Sobre Mim",
  "sec-4": "Diferenciais",
  "sec-5": "Como Funciona",
  "sec-6": "Depoimentos",
  "sec-7": "Localização",
  "sec-contact": "Contato",
  "sec-8": "Chamada Final",
  "sec-9": "Rodapé",
} as const;

export const SETTINGS_SECTIONS = {
  profile: "Geral",
  appearance: "Aparência",
  security: "Segurança & Monitoramento",
  info: "Info",
} as const;

export const PATIENT_SECTIONS = {
  overview: "Visão Geral",
  records: "Prontuário Clínico",
  anamnesis: "Anamnese",
  appointments: "Agendamentos",
  documents: "Documentos",
  forms: "Formulários",
  payments: "Financeiro",
} as const;

export const INTEGRATION_SECTIONS = {
  email: "E-mail",
  consultas: "Consultas Virtuais",
  pagamentos: "Pagamentos",
} as const;

export const EMAIL_SECTIONS = {
  "/admin/lembretes": "Modelos de e-mail",
  "/admin/lembretes/envios": "Envios em massa",
  "/admin/lembretes/registros": "Registros",
} as const;

export const SITE_SECTION_NAVIGATION = "psi:navigate-site-section";

export function getAdminTab<T extends Record<string, string>>(
  sections: T,
  value: string | null,
  fallback: keyof T & string
): keyof T & string {
  return value && Object.hasOwn(sections, value) ? (value as keyof T & string) : fallback;
}
