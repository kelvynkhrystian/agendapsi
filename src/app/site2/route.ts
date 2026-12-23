import { readFile } from "node:fs/promises";
import path from "node:path";
import { buildWhatsAppChatUrl, formatFullAddress, getGoogleMapsDestinationUrl, getGoogleMapsEmbedSrc } from "@/lib/minisite-helpers";
import { prisma } from "@/lib/prisma";
import { DEVELOPER_ATTRIBUTION, getServicePortraits, orderSiteServices, parseSiteSectionsConfig } from "@/lib/site-sections";


const pageFile = path.join(process.cwd(), "src", "app", "site2", "index.html");

function escapeHtml(value: string) {
  return value.replace(/[&<>"']/g, (character) => ({
    "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;",
  })[character] ?? character);
}

function imageUrl(value?: string | null) {
  const url = value?.trim();
  if (!url || /\.(mp4|webm|mov|avi)([?#]|$)/i.test(url)) return undefined;
  if (/^\/(?!\/)[^\\\r\n]*$/.test(url) || /^https:\/\//i.test(url)) return url;
  return undefined;
}

function isGoogleMapsEmbed(value: string | null): value is string {
  if (!value || !URL.canParse(value)) return false;
  const url = new URL(value);
  return url.protocol === "https:"
    && ["www.google.com", "maps.google.com"].includes(url.hostname)
    && (url.pathname.startsWith("/maps/embed") || (url.pathname === "/maps" && url.searchParams.get("output") === "embed"));
}

export async function GET() {
  const [template, site, profile, activeServices, legalPages] = await Promise.all([
    readFile(pageFile, "utf8"),
    prisma.siteSettings.findUnique({ where: { id: "default" } }),
    prisma.professionalProfile.findUnique({ where: { id: "default" } }),
    prisma.service.findMany({ where: { isActive: true }, orderBy: { priceCents: "asc" } }),
    prisma.legalPage.findMany({ where: { isPublished: true }, select: { id: true } }),
  ]);

  const name = profile?.displayName?.trim() || profile?.fullName?.trim() || "Helena Cardoso";
  const brand = site?.clinicName?.trim() || name;
  const title = profile?.title?.trim() || "Psicologia clínica";
  const savedIntro = site?.heroSubtitle?.trim();
  const intro = savedIntro && savedIntro !== "Subtítulo do Hero Original" ? savedIntro : "Conheça os atendimentos e encontre um horário para começar.";
  const bio = profile?.bio?.trim() || site?.aboutText?.trim() || intro;
  const registration = profile?.crpCrm?.trim();
  const credentials = [title, registration].filter(Boolean).join(" · ");
  const logo = imageUrl(site?.logoUrl) || undefined;
  const favicon = imageUrl(site?.faviconUrl);
  const portrait = imageUrl(site?.heroPosterUrl)
    || imageUrl(site?.heroMediaType === "IMAGE" ? site.heroMediaUrl : undefined)
    || imageUrl(profile?.avatarUrl)
    || "/images/helena-cardoso/escuta.webp";
  const sections = parseSiteSectionsConfig(site?.sectionsConfigJson);
  const services = sections.atendimentos.isVisible ? orderSiteServices(activeServices, sections.siteServiceOrder) : [];
  const servicePhotos = getServicePortraits(sections.diferenciais.items, name);
  const cards = services.map((service, index) => {
    const configured = sections.atendimentos.cardMedia[service.id];
    const photo = configured?.mediaMode === "icon"
      ? undefined
      : imageUrl(configured?.portraitUrl || servicePhotos[index % servicePhotos.length]);
    const url = `/agendar?serviceId=${encodeURIComponent(service.id)}`;
    return `<article class="card reveal" id="servico-${index}">
      ${photo ? `<div class="card__img ph"><img src="${escapeHtml(photo)}" alt="" loading="lazy"></div>` : ""}
      <div class="card__body">
        <h3><a class="card__link" href="${url}">${escapeHtml(service.name)}</a></h3>
        ${service.description ? `<p>${escapeHtml(service.description)}</p>` : ""}
        <a class="card__cta btn btn--ghost btn--sm" href="${url}">Ver horários →</a>
      </div>
    </article>`;
  }).join("\n");
  const steps = sections.comoFunciona.isVisible ? sections.comoFunciona.steps : [];
  const testimonials = sections.depoimentos.isVisible
    ? sections.depoimentos.items.filter((item) => item.isVisible && item.consentConfirmed && item.quote.trim())
    : [];
  const whatsapp = buildWhatsAppChatUrl(site?.whatsappNumber || site?.phone, site?.whatsappDefaultMessage, name);
  const location = site?.showLocation === false ? null : site;
  const address = formatFullAddress(location);
  const maps = getGoogleMapsDestinationUrl(location);
  const savedEmbed = getGoogleMapsEmbedSrc(location);
  const mapEmbed = isGoogleMapsEmbed(savedEmbed)
    ? savedEmbed
    : location && getGoogleMapsEmbedSrc({ ...location, googleMapsEmbedUrl: null });
  const directions = maps?.startsWith("https://")
    ? `<a class="btn btn--ghost btn--sm contact__directions" href="${escapeHtml(maps)}" target="_blank" rel="noopener noreferrer">
      <span>Como chegar via Google Maps</span><svg class="ico" aria-hidden="true"><use href="#i-arrow"/></svg>
    </a>`
    : "";
  const phone = site?.phone?.trim() || site?.whatsappNumber?.trim() || "";
  const email = site?.email?.trim() || "";
  const contactFields = [
    address ? { label: "Endereço Oficial", value: escapeHtml(address) } : null,
    phone ? { label: "Telefone & WhatsApp", value: whatsapp
      ? `<a href="${escapeHtml(whatsapp)}" target="_blank" rel="noopener noreferrer">${escapeHtml(phone)}</a>`
      : escapeHtml(phone) } : null,
    email ? { label: "E-mail Institucional", value: `<a href="mailto:${escapeHtml(email)}">${escapeHtml(email)}</a>` } : null,
  ].filter((field) => field !== null);
  const footer = sections.rodape;
  const published = new Set(legalPages.map(({ id }) => id));
  const legalLinks = [
    { id: "privacy", enabled: footer.showPrivacyLink, href: "/politica-de-privacidade", label: "Política de Privacidade" },
    { id: "terms", enabled: footer.showTermsLink, href: "/termos-de-uso", label: "Termos de Uso" },
    { id: "lgpd", enabled: footer.showLgpdLink, href: "/protecao-de-dados", label: "LGPD" },
    { id: "ethics", enabled: footer.showEthicsLink, href: "/etica-profissional", label: "Ética Profissional" },
  ].filter(({ id, enabled }) => enabled && published.has(id))
    .map(({ href, label }) => `<li><a href="${href}">${label}</a></li>`);
  if (footer.showCookiePreferences) {
    legalLinks.push('<li><a href="/?preferencias-de-cookies=1">Preferências de cookies</a></li>');
  }
  const instagram = site?.instagram?.trim().replace(/^@/, "");
  const socialLinks = [
    whatsapp ? `<a href="${escapeHtml(whatsapp)}" target="_blank" rel="noopener noreferrer" aria-label="WhatsApp"><svg class="ico" aria-hidden="true"><use href="#i-wa"/></svg></a>` : "",
    instagram && /^[a-z0-9_.]+$/i.test(instagram) ? `<a href="https://www.instagram.com/${encodeURIComponent(instagram)}/" target="_blank" rel="noopener noreferrer" aria-label="Instagram"><svg class="ico" aria-hidden="true"><use href="#i-ig"/></svg></a>` : "",
  ].join("");

  const values: Record<string, string> = {
    brand: escapeHtml(brand),
    name: escapeHtml(name),
    title: escapeHtml(title),
    intro: escapeHtml(intro),
    bio: escapeHtml(bio),
    portrait: escapeHtml(portrait),
    credentials: escapeHtml(credentials),
    heroRegistration: registration ? `<p class="eyebrow">${escapeHtml(registration)}</p>` : "",
    favicon: favicon ? `<link rel="icon" href="${escapeHtml(favicon)}">` : "",
    aboutBadgeIcon: favicon ? `<img class="badge__icon" src="${escapeHtml(favicon)}" alt="">` : '<span class="badge__drop"></span>',
    logo: logo ? `<img src="${escapeHtml(logo)}" alt="${escapeHtml(brand)}">` : escapeHtml(brand),
    whatsapp: whatsapp ? `<a class="btn btn--ghost btn--whatsapp" href="${escapeHtml(whatsapp)}" target="_blank" rel="noopener noreferrer">
      <svg class="ico" aria-hidden="true"><use href="#i-wa"/></svg>WhatsApp
    </a>` : "",
    floatingWhatsApp: whatsapp ? `<a class="btn floating-actions__whatsapp" href="${escapeHtml(whatsapp)}" target="_blank" rel="noopener noreferrer" aria-label="Conversar pelo WhatsApp">
      <svg class="ico" aria-hidden="true"><use href="#i-wa"/></svg>
    </a>` : "",
    contactEyebrow: escapeHtml(sections.localizacao.eyebrow || "Contato"),
    contactTitle: escapeHtml(sections.localizacao.title.trim().replace(/\s+do consultório$/i, "") || "Localização"),
    contactSubtitle: sections.localizacao.subtitle ? `<p class="lead">${escapeHtml(sections.localizacao.subtitle)}</p>` : "",
    contactInfo: contactFields.length ? `<dl class="info">${contactFields.map(({ label, value }) => `
      <div><dt class="info__l">${label}</dt><dd>${value}</dd></div>
    `).join("")}</dl>` : "",
    contactDirections: mapEmbed ? "" : directions,
    contactMap: mapEmbed ? `<div class="contact__stage">
      <span class="plate plate--line" aria-hidden="true"></span>
      <div class="contact__map"><iframe src="${escapeHtml(mapEmbed)}" title="Mapa de localização de ${escapeHtml(brand)}" loading="lazy" allowfullscreen referrerpolicy="no-referrer-when-downgrade"></iframe></div>
      ${directions}
    </div>` : "",
    footerLogo: logo ? `<img class="footer__logo" src="${escapeHtml(logo)}" alt="${escapeHtml(brand)}">` : `<strong>${escapeHtml(brand)}</strong>`,
    footerDescription: footer.showDescription && footer.description?.trim() ? `<p class="footer__desc">${escapeHtml(footer.description.trim())}</p>` : "",
    footerServices: services.length ? `<nav class="footer__col" aria-label="Serviços">
      <h2 class="footer__title">Serviços</h2><ul class="footer__list">
        ${services.map((service, index) => `<li><a href="#servico-${index}">${escapeHtml(service.name)}</a></li>`).join("")}
      </ul>
    </nav>` : "",
    footerContact: contactFields.length ? `<ul class="footer__list footer__contact">
      ${contactFields.map(({ value }) => `<li>${value}</li>`).join("")}
    </ul>` : "",
    footerSocial: socialLinks ? `<div class="footer__social">${socialLinks}</div>` : "",
    footerLegal: legalLinks.length ? `<nav aria-label="Informações legais"><ul class="footer__legal">${legalLinks.join("")}</ul></nav>` : "",
    footerCopyright: escapeHtml(footer.copyrightText?.trim() || `© ${new Date().getFullYear()} ${brand}. Todos os direitos reservados.`),
    footerCredit: `${escapeHtml(DEVELOPER_ATTRIBUTION.prefix)} <a href="${escapeHtml(DEVELOPER_ATTRIBUTION.url)}" target="_blank" rel="noopener noreferrer">${escapeHtml(DEVELOPER_ATTRIBUTION.brandName)}</a>`,
    servicesNav: services.length ? `<li class="has-sub"><a href="#especialidades">Atendimentos</a>
      <div class="submenu"><ul class="submenu__box">${services.map((service, index) => `<li><a href="#servico-${index}">${escapeHtml(service.name)}</a></li>`).join("")}</ul></div></li>` : "",
    stepsNav: steps.length ? '<li><a href="#como-funciona">Como funciona</a></li>' : "",
    services: cards ? `<section class="section" id="especialidades" aria-labelledby="esp-titulo">
      <span class="ghost" aria-hidden="true" data-speed="-.14" data-axis="x">cuidado</span>
      <div class="wrap"><div class="section__head reveal"><h2 id="esp-titulo" class="split">Atendimentos</h2></div>
      <div class="cards">${cards}</div></div>
    </section>` : "",
    steps: steps.length ? `<section class="section section--sand" id="como-funciona" aria-labelledby="como-titulo">
      <div class="wrap"><div class="section__head section__head--center reveal">
        <h2 id="como-titulo" class="split">Como funciona</h2></div>
        <ol class="steps">${steps.map((step, index) => `<li class="step reveal">
          <span class="step__n">${String(index + 1).padStart(2, "0")}</span>
          <h3>${escapeHtml(step.title)}</h3><p>${escapeHtml(step.description)}</p>
        </li>`).join("")}</ol></div>
    </section>` : "",
    testimonials: testimonials.length ? `<section class="section" id="depoimentos" aria-labelledby="dep-titulo">
      <div class="wrap"><div class="section__head reveal"><h2 id="dep-titulo" class="split">Depoimentos</h2></div>
        <div class="site2-testimonials">${testimonials.map((item) => `<figure class="reveal">
          <blockquote>${escapeHtml(item.quote)}</blockquote><figcaption>${escapeHtml(item.author)}</figcaption>
        </figure>`).join("")}</div></div>
    </section>` : "",
  };

  return new Response(template.replace(/\{\{(\w+)\}\}/g, (_, key: string) => values[key] ?? ""), {
    headers: {
      "Content-Type": "text/html; charset=utf-8",
      "Content-Security-Policy": [
        "sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox",
        "default-src 'none'", "base-uri 'none'", "form-action 'none'",
        "script-src 'self' 'unsafe-inline'", "style-src 'self' 'unsafe-inline'",
        "font-src 'self' data:", "img-src 'self' data: https:",
        "frame-src https://www.google.com https://maps.google.com",
      ].join("; "),
      "X-Robots-Tag": "noindex, nofollow",
    },
  });
}
