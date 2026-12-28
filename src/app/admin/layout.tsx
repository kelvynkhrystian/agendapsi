"use client";

import React, { Suspense, useEffect, useRef, useState } from "react";
import Image from "next/image";
import type { AvatarSource } from "@/lib/minisite-media";
import Link from "next/link";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { AnimatePresence, LayoutGroup, MotionConfig, motion, useReducedMotion } from "motion/react";
import { cn, formatBRL } from "@/lib/utils";
import { resolveAdminContainerClass } from "@/lib/layout-containers";
import { usePortalMobileMenu } from "@/components/ui/use-portal-mobile-menu";
import { usePortalSession } from "@/components/ui/use-portal-session";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { Button } from "@/components/ui/button";
import adminStyles from "./admin-shell.module.css";
import { NotificationBell } from "@/components/notifications/notification-bell";
import { WhatsAppIcon } from "@/components/ui/whatsapp-icon";
import { ADMIN_SERVICES_PATH, getServiceTab, SERVICE_TABS, serviceTabHref, type ServiceTab } from "@/lib/admin-service-tabs";
import { EMAIL_SECTIONS, getAdminTab, INTEGRATION_SECTIONS, PATIENT_SECTIONS, SETTINGS_SECTIONS, SITE_SECTION_NAVIGATION, SITE_SECTIONS } from "@/lib/admin-section-nav";
import { resolveSafeTz } from "@/lib/analytics-series";
import {
  Home, Heart, MapPin, MessageCircle, Star, Megaphone, PanelBottom, Palette, Info,
  Video, CreditCard, Send, History, FilePen, Clock, SlidersHorizontal, CalendarClock, ListChecks, Sparkles, BookOpen, ClipboardCheck,
  LayoutDashboard,
  Activity,
  Calendar,
  Users,
  Briefcase,
  Boxes,
  DollarSign,
  Globe,
  HardDrive,
  Settings,
  LogOut,
  Menu,
  X,
  Stethoscope,
  ChevronRight,
  ArrowLeft,
  BellRing,
  Mail,
  Share2,
  FileText,
  ClipboardList,
  Plus,
  Search,
  ShieldCheck,
  User,
} from "pulsoicon-react";

interface NavGroup {
  groupLabel: string;
  items: Array<{
    href: string;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }>;
}

const navGroups: NavGroup[] = [
  {
    groupLabel: "Atendimento",
    items: [
      { href: "/admin", label: "Painel Geral", icon: LayoutDashboard },
      { href: "/admin/agenda", label: "Agenda", icon: Calendar },
      { href: "/admin/solicitacoes", label: "Solicitações", icon: ClipboardList },
      { href: "/admin/pacientes", label: "Pacientes", icon: Users },
      { href: "/admin/documentos", label: "Documentos", icon: FileText },
      { href: "/admin/formularios", label: "Formulários", icon: ClipboardList },
    ],
  },
  {
    groupLabel: "Gestão & Receita",
    items: [
      { href: ADMIN_SERVICES_PATH, label: "Serviços", icon: Briefcase },
      { href: "/admin/financeiro", label: "Financeiro", icon: DollarSign },
    ],
  },
  {
    groupLabel: "Site & Sistema",
    items: [
      { href: "/admin/minisite", label: "Site", icon: Globe },
      { href: "/admin/paginas-informativas", label: "Páginas Info", icon: FileText },
      { href: "/admin/lembretes", label: "E-mails", icon: Mail },
      { href: "/admin/integracoes", label: "Integrações", icon: Share2 },
      { href: "/admin/arquivos", label: "Backup", icon: HardDrive },
      { href: "/admin/configuracoes", label: "Configurações", icon: Settings },
    ],
  },
];

const allNavItems = navGroups.flatMap((g) => g.items);

interface QuickCommandItem {
  id: string;
  label: string;
  group: string;
  href: string;
  keywords: string;
  icon: React.ComponentType<{ className?: string }>;
}

const quickCommandItems: QuickCommandItem[] = [
  {
    id: "qa-agenda",
    label: "Novo Agendamento",
    group: "Ações Rápidas",
    href: "/admin/agenda?novo=true",
    keywords: "agendar consulta sessao horario novo",
    icon: Plus,
  },
  {
    id: "qa-paciente",
    label: "Cadastrar Novo Paciente",
    group: "Ações Rápidas",
    href: "/admin/pacientes/novo",
    keywords: "paciente cadastro novo ficha",
    icon: Users,
  },
  {
    id: "qa-formulario",
    label: "Criar Novo Formulário",
    group: "Ações Rápidas",
    href: "/admin/formularios/novo",
    keywords: "formulario questionario anamnese criar novo",
    icon: ClipboardList,
  },
  {
    id: "qa-2fa",
    label: "Segurança, 2FA e Monitoramento Técnico",
    group: "Ações Rápidas",
    href: "/admin/configuracoes?tab=security",
    keywords: "2fa seguranca autenticacao dois fatores qr code monitoramento api",
    icon: ShieldCheck,
  },
  {
    id: "qa-prontuarios",
    label: "Prontuários Clínicos",
    group: "Atendimento",
    href: "/admin/prontuarios",
    keywords: "prontuario evolucao sessao sigilo clinico",
    icon: FileText,
  },
  {
    id: "qa-pacotes",
    label: "Pacotes de Sessões",
    group: "Gestão & Receita",
    href: "/admin/servicos?tab=pacotes",
    keywords: "pacotes sessoes planos recorrencia desconto proposta",
    icon: Boxes,
  },
  {
    id: "qa-horarios",
    label: "Horários de Atendimento",
    group: "Gestão & Receita",
    href: "/admin/servicos?tab=horarios",
    keywords: "horarios turnos disponibilidade atendimento grade semanal",
    icon: Calendar,
  },
  ...navGroups.flatMap((g) =>
    g.items.map((item) => ({
      id: `nav-${item.href}`,
      label: item.label,
      group: g.groupLabel,
      href: item.href,
      keywords: `${item.label} ${g.groupLabel}`,
      icon: item.icon,
    }))
  ),
];

function normalizeSearchText(str: string): string {
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

type AdminSection = {
  label: string;
  icon: React.ComponentType<{ className?: string }>;
  backHref?: string;
  parentLabel?: string;
};

function getAdminSection(pathname: string): AdminSection {
  const section = allNavItems.find(({ href }) => pathname === href || (href !== "/admin" && pathname.startsWith(`${href}/`)));
  if (pathname === "/admin/notificacoes") return { label: "Notificações", icon: BellRing };
  if (pathname === "/admin/auditoria") return { label: "Histórico de Atividades", icon: Activity, backHref: "/admin" };
  if (pathname === "/admin/prontuarios") return { label: "Prontuários", icon: Stethoscope };
  if (pathname === "/admin/pacotes") return { label: "Pacotes", icon: Boxes, backHref: ADMIN_SERVICES_PATH };
  if (!section || section.href === pathname) return section ?? allNavItems[0];

  const internalLabels: Record<string, string> = {
    "/admin/pacientes/novo": "Novo Paciente",
    "/admin/formularios/novo": "Novo Formulário",
    "/admin/formularios/importar": "Importar Formulário",
    "/admin/lembretes/envios": "Envios em massa",
    "/admin/lembretes/registros": "Registros de E-mails",
  };
  const parts = pathname.split("/");
  let label = internalLabels[pathname] ?? section.label;
  let backHref: string | undefined = section.href;
  if (section.href === "/admin/pacientes" && !internalLabels[pathname]) {
    label = parts[4] === "editar" ? "Editar Paciente" : "Detalhes do Paciente";
    if (parts[4] === "editar") backHref = pathname.slice(0, -"/editar".length);
    else if (parts.length === 4) backHref = undefined;
  }
  if (section.href === "/admin/formularios" && parts[4] === "editar") label = "Editar Formulário";
  if (section.href === "/admin/paginas-informativas") label = "Editar Página";
  if (pathname.startsWith("/admin/lembretes/registros/")) {
    label = "Detalhes do Lembrete";
    backHref = "/admin/lembretes/registros";
  }
  return { label, icon: section.icon, backHref };
}

const headerActionClass = "inline-flex size-10 shrink-0 items-center justify-center rounded-full border border-[#E5E5E5] bg-white text-[var(--button-outline-fg,var(--primary))] transition-colors hover:border-[var(--primary)]/40 hover:bg-[var(--primary)]/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] dark:border-[#2C2C2C] dark:bg-[#1E1E1E] dark:text-[#D0D0D0] dark:hover:bg-[#262626]";
const sidebarFooterActionClass = "border border-[#E5E5E5] bg-[#F5F5F5] text-[#404040] hover:border-[#D4D4D4] hover:bg-[#EDEDED] focus-visible:ring-2 focus-visible:ring-[#737373] dark:border-[#333333] dark:bg-[#242424] dark:text-[#D0D0D0] dark:hover:border-[#525252] dark:hover:bg-[#303030]";
const mobileHeaderActionClass = "max-lg:size-9 max-lg:rounded-xl";

function AdminSectionHeading({ section: { label, icon: SectionIcon, backHref, parentLabel } }: {
  section: AdminSection;
}) {
  return (
    <nav aria-label="Localização no painel" className="flex min-w-0 items-center justify-center gap-1.5 font-heading text-[0.84375rem] font-semibold lg:justify-start lg:gap-2 lg:text-lg">
      {backHref && parentLabel && (
        <>
          <Link href={backHref} className="shrink-0 rounded-sm text-[#666666] hover:underline focus-visible:ring-2 focus-visible:ring-[var(--primary)] dark:text-[#A6A6A6]">
            {parentLabel}
          </Link>
          <ChevronRight className="size-3 shrink-0 text-[#666666] dark:text-[#A6A6A6]" aria-hidden="true" />
        </>
      )}
      {backHref && !parentLabel && (
        <Link href={backHref} aria-label="Voltar à seção anterior" className="mr-1 flex size-8 shrink-0 items-center justify-center rounded-md text-[#666666] hover:bg-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] dark:text-[#A6A6A6] dark:hover:bg-white/10">
          <ArrowLeft className="size-4" aria-hidden="true" />
        </Link>
      )}
      <span aria-current="page" className="flex min-w-0 items-center gap-1.5">
        <SectionIcon className={cn("size-4 shrink-0 text-[#666666] dark:text-[#A6A6A6]", parentLabel && "hidden lg:block")} aria-hidden="true" />
        <span className={parentLabel ? "min-w-0 leading-tight [overflow-wrap:anywhere] sm:truncate" : "truncate"}>{label}</span>
      </span>
    </nav>
  );
}

const HEADER_TABS: Record<string, string> = {
  email: "E-mail",
  consultas: "Consultas Virtuais",
  video: "Consultas Virtuais",
  pagamentos: "Pagamentos",
};

function TabSectionHeading({ section, pathname }: { section: AdminSection; pathname: string }) {
  const searchParams = useSearchParams();
  const tab = searchParams.get("tab");
  const label = pathname === ADMIN_SERVICES_PATH ? SERVICE_TABS[getServiceTab(tab)] : HEADER_TABS[tab ?? ""] ?? HEADER_TABS.email;
  return <AdminSectionHeading section={{
    ...section,
    label,
    parentLabel: section.label,
    backHref: pathname,
  }} />;
}

interface AdminProfile {
  name: string;
  avatarSources?: AvatarSource[];
}

function AdminProfileIdentity({ profile }: { profile: AdminProfile }) {
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const avatar = profile.avatarSources?.find(({ src }) => !failedSources.includes(src));
  const markUnavailable = (src: string) => setFailedSources((previous) => [...previous, src]);

  return (
    <>
      <span className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[var(--primary)]/12 text-[var(--primary-text,var(--primary))] ring-1 ring-[var(--primary)]/20 dark:text-[var(--primary-foreground)]">
        {avatar?.kind === "image" ? (
          <Image
            key={avatar.src}
            src={avatar.src}
            alt=""
            width={40}
            height={40}
            unoptimized
            onError={() => markUnavailable(avatar.src)}
            className={"size-full object-cover object-top"}
          />
        ) : avatar?.kind === "video" ? (
          <video
            key={avatar.src}
            src={avatar.src}
            preload="metadata"
            muted
            playsInline
            aria-hidden="true"
            className="size-full object-cover object-top"
            onLoadedMetadata={(event) => {
              const video = event.currentTarget;
              if (Number.isFinite(video.duration) && video.duration > 0) {
                video.currentTime = Math.min(0.1, video.duration / 2);
              }
            }}
            onError={() => markUnavailable(avatar.src)}
          />
        ) : <User aria-hidden="true" className="size-5" />}
      </span>
      <span className="flex min-w-0 flex-col leading-tight">
        <span className="mb-0.5 text-xs text-[#666666] dark:text-[#A6A6A6]">Seja bem-vindo(a)</span>
        <span title={profile.name} className="truncate font-heading text-sm font-semibold tracking-tight">{profile.name}</span>
      </span>
    </>
  );
}

type SubmenuKey = keyof typeof SITE_SECTIONS | keyof typeof SETTINGS_SECTIONS | keyof typeof INTEGRATION_SECTIONS
  | keyof typeof PATIENT_SECTIONS | keyof typeof EMAIL_SECTIONS | ServiceTab;

const submenuIcons = {
  "sec-loading": Settings, "sec-1": Home, "sec-2": Stethoscope, "sec-3": User, "sec-4": Sparkles,
  "sec-5": ListChecks, "sec-6": Star, "sec-7": MapPin, "sec-contact": MessageCircle,
  "sec-8": Megaphone, "sec-9": PanelBottom,
  services: Briefcase, packages: Boxes, fixed: CalendarClock, horarios: Clock, general: Settings,
  profile: SlidersHorizontal, appearance: Palette, security: ShieldCheck, info: Info,
  email: Mail, consultas: Video, pagamentos: CreditCard,
  overview: LayoutDashboard, records: BookOpen, anamnesis: Heart, appointments: Calendar,
  documents: FileText, forms: ClipboardCheck, payments: DollarSign,
  "/admin/lembretes": FilePen, "/admin/lembretes/envios": Send, "/admin/lembretes/registros": History,
} satisfies Record<SubmenuKey, React.ComponentType<{ className?: string }>>;

function SubmenuIcon({ id }: { id: string }) {
  const Icon = submenuIcons[id as SubmenuKey];
  return <Icon aria-hidden="true" className="size-4 shrink-0" />;
}

function ServiceSectionLinks({ current, onNavigate }: { current: boolean; onNavigate: () => void }) {
  const searchParams = useSearchParams();
  const activeTab = current ? getServiceTab(searchParams.get("tab")) : null;

  return (
    <ul className="ml-6 space-y-0.5 border-l border-[var(--primary)]/20 pl-2">
      {(Object.keys(SERVICE_TABS) as ServiceTab[]).map((tab) => (
        <li key={tab}>
          <Link
            href={serviceTabHref(tab)}
            onClick={onNavigate}
            aria-current={tab === activeTab ? "page" : undefined}
            className={cn(
              "admin-service-subnav-link admin-subnav-link flex items-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
              tab === activeTab
                ? "font-semibold"
                : "text-[#525252] hover:bg-[#F4F4F5] dark:text-[#B8B8B8] dark:hover:bg-[#1E1E1E]"
            )}
          >
            <SubmenuIcon id={tab} />
            {SERVICE_TABS[tab]}
          </Link>
        </li>
      ))}
    </ul>
  );
}

function ServicesMenu({ current, onNavigate }: { current: boolean; onNavigate: () => void }) {
  const router = useRouter();
  const [expanded, setExpanded] = useState(current);
  const reducedMotion = useReducedMotion();
  const generalHref = serviceTabHref("general");

  useEffect(() => {
    setExpanded(current);
  }, [current]);
  const rowClassName = cn(
    "flex items-center rounded-xl font-heading text-sm font-medium transition-colors",
    current
      ? "font-semibold"
      : "text-[#525252] hover:bg-[#F4F4F5] dark:text-[#B8B8B8] dark:hover:bg-[#1E1E1E]"
  );
  const chevronClassName = cn(
    "size-4 shrink-0 opacity-65 transition-transform motion-reduce:transition-none",
    expanded && "rotate-90"
  );

  return (
    <div>
      <div className={cn(rowClassName, "admin-menu-section hidden lg:flex")} data-current={current || undefined}>
        <Link
          href={generalHref}
          onNavigate={() => setExpanded(true)}
          className="flex min-w-0 flex-1 items-center gap-3 rounded-l-xl py-2 pl-3.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <Briefcase aria-hidden="true" className="size-4 shrink-0" />
          Serviços
        </Link>
        <button
          type="button"
          aria-label={expanded ? "Recolher opções de Serviços" : "Expandir Serviços e abrir Configurações Gerais"}
          aria-expanded={expanded}
          aria-controls="admin-service-sections"
          onClick={() => {
            setExpanded(!expanded);
            if (!expanded) router.push(generalHref);
          }}
          className="flex size-9 shrink-0 cursor-pointer items-center justify-center rounded-r-xl hover:bg-[var(--primary)]/10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]"
        >
          <ChevronRight aria-hidden="true" className={chevronClassName} />
        </button>
      </div>
      <button
        type="button"
        data-current={current || undefined}
        aria-expanded={expanded}
        aria-controls="admin-service-sections"
        onClick={() => setExpanded((value) => !value)}
        className={cn(
          rowClassName,
          "admin-services-menu-button admin-menu-disclosure w-full cursor-pointer gap-3 px-3.5 py-2 text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] lg:hidden"
        )}
      >
        <Briefcase aria-hidden="true" className="size-4 shrink-0" />
        Serviços
        <ChevronRight aria-hidden="true" className={cn(chevronClassName, "ml-auto")} />
      </button>
      <div id="admin-service-sections" inert={!expanded} aria-hidden={!expanded}>
        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div
              key="service-links"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: reducedMotion ? 0 : 0.24, ease: "easeInOut" }}
              className="overflow-hidden"
            >
              <div className="pb-1 pt-0.5">
                <Suspense>
                  <ServiceSectionLinks current={current} onNavigate={onNavigate} />
                </Suspense>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </div>
  );
}

function AdminSecondaryMenu({ item, pathname, current, onNavigate }: {
  item: NavGroup["items"][number];
  pathname: string;
  current: boolean;
  onNavigate: () => void;
}) {
  const tab = useSearchParams().get("tab");
  const [expanded, setExpanded] = useState(current);
  const Icon = item.icon;
  const isSite = item.href === "/admin/minisite";
  const isEmail = item.href === "/admin/lembretes";
  const isPatient = item.href === "/admin/pacientes";
  const baseHref = isPatient ? pathname : item.href;
  const sections = isSite ? SITE_SECTIONS
    : isEmail ? EMAIL_SECTIONS
    : item.href === "/admin/configuracoes" ? SETTINGS_SECTIONS
    : item.href === "/admin/integracoes" ? INTEGRATION_SECTIONS
    : PATIENT_SECTIONS;
  const fallback = Object.keys(sections)[0];
  const requestedTab = isEmail
    ? pathname.startsWith("/admin/lembretes/registros/") ? "/admin/lembretes/registros" : pathname
    : tab === "video" && item.href === "/admin/integracoes" ? "consultas" : tab;
  const active = current ? getAdminTab(sections as Record<string, string>, requestedTab, fallback) : null;
  const sectionsId = `admin-sections-${item.href.split("/").at(-1)}`;

  useEffect(() => setExpanded(current), [current]);

  const navigateToSection = (event: { preventDefault: () => void }, section: string) => {
    if (isSite && current && !window.dispatchEvent(new CustomEvent(SITE_SECTION_NAVIGATION, { detail: section, cancelable: true }))) {
      event.preventDefault();
    }
    onNavigate();
  };

  return (
    <div>
      <div className={cn(
        "admin-menu-section flex items-center rounded-xl font-heading text-sm font-medium",
        current ? "font-semibold"
          : "text-[#525252] hover:bg-[#F4F4F5] dark:text-[#B8B8B8] dark:hover:bg-[#1E1E1E]"
      )} data-current={current || undefined}>
        <Link href={item.href} onNavigate={(event) => navigateToSection(event, fallback)} className={cn("hidden min-w-0 flex-1 items-center gap-3 rounded-l-xl py-2 pl-3.5 focus-visible:ring-2 focus-visible:ring-[var(--primary)] lg:flex", isPatient && "rounded-r-xl")}>
          <Icon aria-hidden="true" className="size-4 shrink-0" />
          {item.label}
        </Link>
        <button
          type="button"
          data-current={current || undefined}
          aria-label={`${expanded ? "Recolher" : "Expandir"} opções de ${item.label}`}
          aria-expanded={expanded}
          aria-controls={sectionsId}
          onClick={() => setExpanded(!expanded)}
          className={cn("admin-menu-disclosure flex min-h-9 w-full cursor-pointer items-center gap-3 rounded-xl px-3.5 text-left focus-visible:ring-2 focus-visible:ring-[var(--primary)] lg:w-9 lg:justify-center lg:rounded-l-none lg:px-0", isPatient && "lg:hidden")}
        >
          <Icon aria-hidden="true" className="size-4 shrink-0 lg:hidden" />
          <span className="lg:hidden">{item.label}</span>
          <ChevronRight aria-hidden="true" className={cn("ml-auto size-4 shrink-0 opacity-65 transition-transform lg:ml-0", expanded && "rotate-90")} />
        </button>
      </div>
      <ul id={sectionsId} className={cn(
        "ml-6 space-y-0.5 border-l border-[var(--primary)]/20 pb-1 pl-2 pt-0.5",
        !expanded && "hidden",
        isPatient && "mt-2 lg:hidden"
      )}>
        {Object.entries(sections).map(([key, label]) => (
          <li key={key}>
            <Link
              href={isEmail ? key : `${baseHref}?tab=${key}`}
              aria-current={key === active ? "page" : undefined}
              onNavigate={(event) => navigateToSection(event, key)}
              className={cn(
                "admin-subnav-link flex items-center gap-2 rounded-lg px-3 py-2 text-sm focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                key === active ? "font-semibold"
                  : "text-[#525252] hover:bg-[#F4F4F5] dark:text-[#B8B8B8] dark:hover:bg-[#1E1E1E]"
              )}
            >
              <SubmenuIcon id={key} />
              {label}
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}

export default function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  usePortalSession();
  const { sidebarOpen, setSidebarOpen, menuTriggerRef, menuCloseRef } = usePortalMobileMenu();
  const [commandOpen, setCommandOpen] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [commandActiveIdx, setCommandActiveIdx] = useState(0);
  const [pendingRequestCount, setPendingRequestCount] = useState(0);
  const commandInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    let request: AbortController | undefined;
    const refreshPendingRequests = async () => {
      if (document.visibilityState !== "visible") return;
      request?.abort();
      const controller = new AbortController();
      request = controller;
      try {
        const response = await fetch("/api/admin/booking-requests/count", { signal: controller.signal });
        if (!response.ok) return;
        const { count } = await response.json();
        if (!controller.signal.aborted && Number.isSafeInteger(count) && count >= 0) setPendingRequestCount(count);
      } catch {
        // Preserve the last count until the next refresh.
      }
    };

    void refreshPendingRequests();
    const interval = window.setInterval(refreshPendingRequests, 30_000);
    document.addEventListener("visibilitychange", refreshPendingRequests);
    window.addEventListener("psi:booking-requests-changed", refreshPendingRequests);
    return () => {
      request?.abort();
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshPendingRequests);
      window.removeEventListener("psi:booking-requests-changed", refreshPendingRequests);
    };
  }, []);

  useEffect(() => {
    if (commandOpen) commandInputRef.current?.focus();
  }, [commandOpen]);

  // Atalho global Ctrl+K / Cmd+K (Lei de Hick + Lei de Miller)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandOpen((prev) => !prev);
        setCommandQuery("");
        setCommandActiveIdx(0);
      } else if (e.key === "Escape") {
        setCommandOpen(false);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const filteredCommands = (() => {
    const q = normalizeSearchText(commandQuery);
    if (!q) return quickCommandItems;
    return quickCommandItems.filter((item) =>
      normalizeSearchText(`${item.label} ${item.group} ${item.keywords}`).includes(q)
    );
  })();

  const handleSelectCommand = (href: string) => {
    setCommandOpen(false);
    setCommandQuery("");
    if (href.includes("/admin/agenda?novo=true")) {
      window.dispatchEvent(new CustomEvent("psi:open-new-appointment"));
    }
    router.push(href);
  };
  const [adminMeta, setAdminMeta] = useState<{
    profile: AdminProfile;
    timezone: string;
    todayCount: number;
    todayCompletionPct: number;
    monthRealCents: number;
  }>({
    profile: { name: "Profissional" },
    timezone: "America/Sao_Paulo",
    todayCount: 0,
    todayCompletionPct: 0,
    monthRealCents: 0,
  });

  useEffect(() => {
    let active = true;
    fetch("/api/admin/dashboard-stats")
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (!active || !d || d.error) return;
        setAdminMeta({
          profile: d.adminProfile ?? { name: d.adminDisplayName || "Profissional" },
          timezone: resolveSafeTz(d.timezone),
          todayCount: d.todayAppointments?.length ?? 0,
          todayCompletionPct: d.analytics?.todaySummary?.completionRatePct ?? 0,
          monthRealCents: d.revenueMonth?.realCents ?? 0,
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [pathname]);

  const handleLogout = async () => {
    try {
      await fetch("/api/auth/logout", { method: "POST" });
      router.push("/login");
      router.refresh();
    } catch (e) {
      console.error(e);
    }
  };

  const openCommand = () => {
    setCommandOpen(true);
    setCommandQuery("");
    setCommandActiveIdx(0);
  };

  const ringRadius = 15;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset =
    ringCircumference - (Math.min(100, Math.max(0, adminMeta.todayCompletionPct)) / 100) * ringCircumference;

  const headerSection = getAdminSection(pathname);
  const headerDate = new Intl.DateTimeFormat("pt-BR", {
    weekday: "short",
    day: "numeric",
    month: "short",
    timeZone: adminMeta.timezone,
  }).format(new Date());
  const activeNavHref =
    allNavItems
      .filter((item) =>
        item.href === "/admin"
          ? pathname === "/admin"
          : pathname === item.href || pathname.startsWith(item.href)
      )
      .sort((a, b) => b.href.length - a.href.length)[0]?.href ?? null;

  return (
    <MotionConfig reducedMotion="user">
      <div data-portal-menu-open={sidebarOpen} className={`${adminStyles.shell} psi-private-shell min-h-screen flex bg-[#F8F8F8] dark:bg-[#0C0C0C] text-[#171717] dark:text-[#F5F5F5] selection:bg-[var(--primary)] selection:text-white`}>
      <aside
        id="admin-portal-menu"
        className="portal-mobile-menu fixed top-0 bottom-0 left-0 z-50 w-64 border-r border-[#E5E5E5] dark:border-[#242424] bg-white dark:bg-[#141414] flex flex-col shadow-xs"
      >
        <div className="h-[4.5rem] shrink-0 px-4 border-b border-[#E5E5E5] dark:border-[#242424] flex items-center justify-between gap-2">
          <Link href="/admin" onClick={() => setSidebarOpen(false)} className="flex min-w-0 items-center gap-2.5 rounded-lg hover:opacity-80">
            <AdminProfileIdentity profile={adminMeta.profile} />
          </Link>
          {sidebarOpen && <button
            type="button"
            ref={menuCloseRef}
            onClick={() => setSidebarOpen(false)}
            className={cn(headerActionClass, "lg:hidden")}
            aria-label="Fechar menu"
          >
            <X className="h-5 w-5" />
          </button>}
        </div>

        {/* Atalho Rápido de Abertura (+ Novo) inspirado no painel de referência */}
        <div className="px-3.5 pt-3.5 pb-1">
          <Link
            href="/admin/agenda?novo=true"
            onClick={() => {
              setSidebarOpen(false);
              window.dispatchEvent(new CustomEvent("psi:open-new-appointment"));
            }}
          >
            <div className="w-full h-9 px-3 rounded-xl bg-white border border-[var(--primary)]/25 text-[var(--button-outline-fg,var(--button-bg,var(--primary)))] hover:border-[var(--primary)]/50 hover:bg-[var(--primary)]/[0.04] dark:bg-[#1B1B1B] dark:border-[#2C2C2C] dark:text-[#F5F5F5] dark:hover:bg-[#242424] flex items-center justify-between text-xs font-heading font-semibold transition-all shadow-2xs cursor-pointer">
              <span className="flex items-center gap-2">
                <Plus className="h-3.5 w-3.5 text-current" />
                <span>Novo Agendamento</span>
              </span>
              <ChevronRight className="h-3.5 w-3.5 opacity-60" />
            </div>
          </Link>
          <div className="mt-2 flex items-center gap-2 lg:hidden">
            <button
              type="button"
              onClick={() => {
                setSidebarOpen(false);
                openCommand();
              }}
              className="flex h-10 min-w-0 flex-1 items-center gap-2 rounded-xl border border-[#E5E5E5] px-3 text-left text-sm text-[var(--button-outline-fg,var(--primary))] hover:bg-[var(--primary)]/[0.04] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)] dark:border-[#2C2C2C] dark:text-[#D0D0D0]"
            >
              <Search aria-hidden="true" className="size-4 shrink-0" />
              <span className="truncate">Buscar no painel</span>
            </button>
            <ThemeToggle showLabel />
          </div>
        </div>

        {/* Grouped Navigation */}
        <LayoutGroup id="admin-sidebar-nav">
          <motion.nav
            layoutScroll
            className="relative isolate flex-1 px-3 py-2 space-y-2.5 overflow-y-auto overflow-x-hidden [scrollbar-width:thin] [scrollbar-color:#A3A3A3_transparent] hover:[scrollbar-color:#737373_transparent] dark:[scrollbar-color:color-mix(in_srgb,var(--primary)_75%,transparent)_transparent] dark:hover:[scrollbar-color:var(--primary)_transparent]"
          >
            {navGroups.map((group) => (
              <div key={group.groupLabel} className="space-y-0.5">
                <p className="px-3 pb-0.5 text-[10px] font-heading font-bold uppercase tracking-wider text-[#737373] dark:text-[#737373]">
                  {group.groupLabel}
                </p>
                {group.items.map((item) => {
                  const Icon = item.icon;
                  const isActive = item.href === activeNavHref;
                  const showPendingCount = item.href === "/admin/solicitacoes" && pendingRequestCount > 0;

                  if (item.href === ADMIN_SERVICES_PATH) {
                    return (
                      <ServicesMenu
                        key={item.href}
                        current={isActive}
                        onNavigate={() => setSidebarOpen(false)}
                      />
                    );
                  }

                  if (["/admin/minisite", "/admin/configuracoes", "/admin/integracoes", "/admin/lembretes"].includes(item.href) ||
                    (item.href === "/admin/pacientes" && pathname !== "/admin/pacientes/novo" && /^\/admin\/pacientes\/[^/]+$/.test(pathname))) {
                    return (
                      <Suspense key={item.href}>
                        <AdminSecondaryMenu item={item} pathname={pathname} current={isActive} onNavigate={() => setSidebarOpen(false)} />
                      </Suspense>
                    );
                  }

                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setSidebarOpen(false)}
                      aria-current={isActive ? "page" : undefined}
                      className={cn(
                        "group/nav relative flex items-center gap-3 px-3.5 py-2 rounded-xl text-xs sm:text-sm font-heading font-medium transition-[color,background-color,transform] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--primary)]",
                        isActive
                          ? "text-[var(--button-fg,#ffffff)] font-semibold"
                          : "text-[#525252] dark:text-[#B8B8B8] hover:bg-[#F4F4F5] dark:hover:bg-[#1E1E1E] hover:text-[#171717] dark:hover:text-[#FFFFFF] active:scale-[0.99]"
                      )}
                    >
                      {isActive && (
                        <motion.span
                          layoutId="admin-sidebar-active-pill"
                          aria-hidden="true"
                          transition={{
                            type: "spring",
                            stiffness: 440,
                            damping: 36,
                            mass: 0.85,
                          }}
                          className="portal-nav-highlight pointer-events-none absolute inset-0 z-0 rounded-xl bg-[var(--button-bg,var(--primary))] dark:bg-[var(--button-bg,var(--primary))] shadow-sm"
                          style={{
                            background: "var(--admin-sidebar-gradient)",
                          }}
                        />
                      )}
                      <span
                        className={cn(
                          "relative z-10 flex items-center justify-center shrink-0 transition-transform duration-200",
                          !isActive && "group-hover/nav:translate-x-0.5"
                        )}
                      >
                        <Icon
                          className={cn(
                            "h-4 w-4 shrink-0 transition-colors duration-200",
                            isActive
                              ? "text-white"
                              : "text-[#737373] dark:text-[#8C8C8C] group-hover/nav:text-[#171717] dark:group-hover/nav:text-[#F5F5F5]"
                          )}
                        />
                      </span>
                      <span className="relative z-10 truncate">{item.label}</span>
                      {showPendingCount && (
                        <span title="Solicitações pendentes de todas as datas" className={cn(
                          "relative z-10 ml-auto inline-flex h-5 min-w-5 shrink-0 items-center justify-center rounded-full px-1.5 text-[11px] leading-none font-bold tabular-nums",
                          isActive ? "bg-white/20 text-white" : "bg-[var(--configured-panel-highlight,var(--primary))] text-[var(--button-fg,#fff)]"
                        )}>
                          <span aria-hidden="true">{pendingRequestCount}</span>
                          <span className="sr-only">{pendingRequestCount} {pendingRequestCount === 1 ? "solicitação pendente" : "solicitações pendentes"} de todas as datas</span>
                        </span>
                      )}
                      <ChevronRight aria-hidden="true" className={cn("portal-mobile-chevron relative z-10 size-4 shrink-0", !showPendingCount && "ml-auto")} />
                    </Link>
                  );
                })}
              </div>
            ))}
          </motion.nav>
        </LayoutGroup>

        {/* Bottom Compact Summary + Logout */}
        <div className="p-3.5 border-t border-[#E5E5E5] dark:border-[#242424] space-y-2.5">
          <div className="p-3 rounded-xl bg-[#F8F8F8] dark:bg-[#1A1A1A] border border-[#E5E5E5] dark:border-[#2C2C2C] flex items-center gap-3">
            <div className="relative h-9 w-9 shrink-0">
              <svg width="36" height="36" viewBox="0 0 36 36" className="-rotate-90">
                <circle
                  cx="18"
                  cy="18"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="3.5"
                  className="stroke-[#E5E5E5] dark:stroke-[#2C2C2C]"
                />
                <circle
                  cx="18"
                  cy="18"
                  r={ringRadius}
                  fill="none"
                  strokeWidth="3.5"
                  stroke="var(--ring)"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  strokeLinecap="round"
                />
              </svg>
              <span className="absolute inset-0 flex items-center justify-center text-[9px] font-bold tabular-nums text-[#171717] dark:text-[#F5F5F5]">
                {adminMeta.todayCompletionPct}%
              </span>
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[10px] font-medium text-[#737373] dark:text-[#8C8C8C]">
                Hoje no consultório
              </p>
              <p className="font-heading text-xs font-bold text-[#171717] dark:text-[#F5F5F5] tabular-nums truncate">
                {formatBRL(adminMeta.monthRealCents)}/mês
              </p>
              <p className="text-[10px] text-[#737373] dark:text-[#A6A6A6] tabular-nums">
                {adminMeta.todayCount} {adminMeta.todayCount === 1 ? "atendimento hoje" : "atendimentos hoje"}
              </p>
            </div>
          </div>

          {/* Botão de Suporte Técnico */}
          <a
            href="https://wa.me/5598991054292?text=Ol%C3%A1%2C%20vim%20do%20Chamada%20PSI%2C%20preciso%20de%20suporte"
            target="_blank"
            rel="noopener noreferrer"
            className={cn("w-full h-9 px-3 rounded-xl transition-colors flex items-center justify-center gap-2 text-xs font-heading font-semibold shadow-2xs", sidebarFooterActionClass)}
          >
            <WhatsAppIcon className="h-4 w-4 shrink-0" variant="monochrome" />
            <span>Suporte no WhatsApp</span>
          </a>

          <Button
            type="button"
            variant="ghost"
            className={cn("w-full justify-start gap-2 rounded-xl h-9", sidebarFooterActionClass)}
            onClick={handleLogout}
          >
            <LogOut className="h-4 w-4 text-current" />
            <span>Sair do Sistema</span>
          </Button>
        </div>
      </aside>

      {/* Main Content Area */}
      <div inert={sidebarOpen} className="portal-mobile-content flex-1 flex flex-col lg:pl-64 min-w-0">
        <header className="sticky top-0 z-30 grid h-[4.5rem] grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-2 border-b border-[#E5E5E5] bg-white/95 px-3 backdrop-blur-md dark:border-[#242424] dark:bg-[#141414]/95 sm:px-6 lg:flex lg:justify-between lg:gap-3 lg:px-8">
          <button
            type="button"
            ref={menuTriggerRef}
            aria-controls="admin-portal-menu"
            aria-expanded={sidebarOpen}
            onClick={() => setSidebarOpen(true)}
            className={cn(headerActionClass, mobileHeaderActionClass, "lg:hidden")}
            aria-label="Abrir menu"
          >
            <Menu className="size-5" />
          </button>

          {pathname === ADMIN_SERVICES_PATH || pathname === "/admin/integracoes" ? (
            <Suspense fallback={<AdminSectionHeading section={headerSection} />}>
              <TabSectionHeading section={headerSection} pathname={pathname} />
            </Suspense>
          ) : <AdminSectionHeading section={headerSection} />}

          <div className="ml-auto flex shrink-0 items-center gap-1 lg:gap-2">
            <button
              type="button"
              onClick={openCommand}
              aria-label="Busca rápida (Ctrl+K)"
              title="Busca rápida (Ctrl+K)"
              className={cn(headerActionClass, mobileHeaderActionClass, "cursor-pointer text-xs lg:w-auto lg:gap-2 lg:px-3")}
            >
              <Search className="h-3.5 w-3.5 shrink-0" />
              <span className="hidden lg:inline">Ir para...</span>
              <kbd className="hidden lg:inline-flex items-center px-1.5 py-0.5 text-[10px] font-mono rounded bg-white dark:bg-[#262626] border border-[#E5E5E5] dark:border-[#333333] text-[#737373] dark:text-[#A6A6A6]">
                Ctrl K
              </kbd>
            </button>

            <span className="hidden h-10 items-center gap-1.5 rounded-full border border-[#E5E5E5] bg-white px-3 text-xs font-medium capitalize dark:border-[#2C2C2C] dark:bg-[#1E1E1E] lg:inline-flex">
              <span aria-hidden="true" className="size-1.5 rounded-full bg-[var(--ring)]" />
              {headerDate}
            </span>
            <Link
              href="/"
              target="_blank"
              title="Abrir Site público em nova aba"
              className={cn(headerActionClass, "hidden w-auto gap-1.5 px-3 text-xs font-semibold sm:inline-flex")}
            >
              <Globe aria-hidden="true" className="size-4" />
              <span>Ver Site</span>
            </Link>
            <div className="flex">
              <ThemeToggle className={cn("size-10 rounded-full", mobileHeaderActionClass)} />
            </div>
            <NotificationBell role="ADMIN" mobileHeader />
          </div>
        </header>

        <main className="flex-1 p-3.5 sm:p-6 lg:p-8 w-full">
          <div
            key={pathname}
            className={cn(
              resolveAdminContainerClass(pathname),
              pathname !== "/admin" && "admin-page-stage"
            )}
          >
            {children}
          </div>
        </main>
      </div>

      {/* Paleta de Busca Rápida (Ctrl+K — Lei de Hick + Lei de Miller) */}
      {commandOpen && (
        <div
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/50 backdrop-blur-xs pt-[12vh] px-4"
          onClick={() => setCommandOpen(false)}
          role="dialog"
          aria-modal="true"
          aria-label="Navegação rápida do painel"
        >
          <div
            className={cn(adminStyles.commandPanel, "w-full max-w-lg rounded-2xl border border-[#E5E5E5] dark:border-[#2E2E2E] bg-white dark:bg-[#191919] shadow-2xl overflow-hidden")}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2.5 px-4 py-3 border-b border-[#E5E5E5] dark:border-[#262626]">
              <Search className="h-4 w-4 text-[#737373] dark:text-[#8C8C8C] shrink-0" />
              <input
                ref={commandInputRef}
                type="text"
                value={commandQuery}
                onChange={(e) => {
                  setCommandQuery(e.target.value);
                  setCommandActiveIdx(0);
                }}
                onKeyDown={(e) => {
                  if (e.key === "ArrowDown") {
                    e.preventDefault();
                    setCommandActiveIdx((prev) =>
                      filteredCommands.length > 0 ? (prev + 1) % filteredCommands.length : 0
                    );
                  } else if (e.key === "ArrowUp") {
                    e.preventDefault();
                    setCommandActiveIdx((prev) =>
                      filteredCommands.length > 0
                        ? (prev - 1 + filteredCommands.length) % filteredCommands.length
                        : 0
                    );
                  } else if (e.key === "Enter" && filteredCommands[commandActiveIdx]) {
                    e.preventDefault();
                    handleSelectCommand(filteredCommands[commandActiveIdx].href);
                  }
                }}
                placeholder="Buscar tela ou ação (ex: agenda, 2fa, novo paciente, financeiro)..."
                className="flex-1 bg-transparent text-sm text-[#171717] dark:text-[#F5F5F5] placeholder:text-[#737373] focus:outline-none"
              />
              <button
                type="button"
                onClick={() => setCommandOpen(false)}
                className="text-[11px] font-mono px-1.5 py-0.5 rounded border border-[#E5E5E5] dark:border-[#333333] text-[#737373] hover:text-[#171717] dark:hover:text-[#F5F5F5] cursor-pointer"
              >
                ESC
              </button>
            </div>

            <div className="max-h-80 overflow-y-auto p-2 space-y-1">
              {filteredCommands.length === 0 ? (
                <div className="py-8 text-center text-xs text-[#737373] dark:text-[#8C8C8C]">
                  Nenhum atalho encontrado para &ldquo;{commandQuery}&rdquo;.
                </div>
              ) : (
                filteredCommands.map((item, idx) => {
                  const Icon = item.icon;
                  const isHighlighted = idx === commandActiveIdx;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onMouseEnter={() => setCommandActiveIdx(idx)}
                      onClick={() => handleSelectCommand(item.href)}
                      className={cn(
                        "w-full flex items-center justify-between gap-3 px-3 py-2.5 rounded-xl text-left transition-colors cursor-pointer",
                        isHighlighted
                          ? "bg-[var(--primary)]/12 text-[#171717] dark:text-[#F5F5F5]"
                          : "text-[#404040] dark:text-[#CCCCCC] hover:bg-[#F5F5F5] dark:hover:bg-[#222222]"
                      )}
                    >
                      <div className="flex items-center gap-3 min-w-0">
                        <div
                          className={cn(
                            "h-8 w-8 rounded-lg flex items-center justify-center shrink-0",
                            isHighlighted
                              ? "bg-[var(--primary)] text-white"
                              : "bg-[#F3F3F3] dark:bg-[#242424] text-[#737373] dark:text-[#A6A6A6]"
                          )}
                        >
                          <Icon className="h-4 w-4" />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-semibold truncate">{item.label}</p>
                          <p className="text-[11px] text-[#737373] dark:text-[#8C8C8C]">{item.group}</p>
                        </div>
                      </div>
                      <ChevronRight className="h-3.5 w-3.5 text-[#A3A3A3] shrink-0" />
                    </button>
                  );
                })
              )}
            </div>
          </div>
        </div>
      )}
    </div>
    </MotionConfig>
  );
}
