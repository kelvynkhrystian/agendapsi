const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");

const root = process.cwd();

test("1. Componente MiniSitePreloader exibe nome editorial, linha horizonte 100%, pulso sereno + contagem e abertura 50/50", () => {
  const preloaderPath = path.join(root, "src", "components", "minisite", "site-preloader.tsx");
  assert.ok(fs.existsSync(preloaderPath), "Arquivo src/components/minisite/site-preloader.tsx deve existir");

  const src = fs.readFileSync(preloaderPath, "utf-8");

  assert.ok(src.includes('id="psi-site-preloader"'), "Deve expor container #psi-site-preloader");
  assert.ok(src.includes("durationMs = 2000"), "Duração padrão do carregamento deve ser de 2 segundos (2000ms)");
  assert.ok(
    src.includes("bg-[var(--button-bg,var(--primary))]"),
    "As duas metades da cortina devem usar a cor do tema com contraste acessível"
  );
  assert.ok(
    src.includes("var(--button-fg, #ffffff)"),
    "Texto e indicador devem usar branco acessível da paleta do tema"
  );
  assert.ok(src.includes("brandLabel") && src.includes("psi-preloader-brand"), "Deve exibir o nome do profissional em tipografia editorial");
  assert.ok(src.includes("Carregando"), "Deve exibir o rótulo Carregando em pt-BR");

  // Novo modelo: Pulso respiratório 3 barras + contador tabular 00% -> 100% + linha horizonte edge-to-edge
  assert.ok(
    src.includes("psi-preloader-pulse-bar") && src.includes("data-preloader-percent") && src.includes("tabular-nums"),
    "Novo modelo deve usar barras de pulso respiratório e contador tabular-nums 00%-100%"
  );
  assert.ok(
    src.includes("inset-x-0 top-1/2") && src.includes("psi-preloader-progress-bar"),
    "Linha de corte 50/50 deve expandir do centro até as bordas horizontais"
  );

  // Cortina dividida 50% superior (sobe) e 50% inferior (desce) via transform explícito (GPU)
  assert.ok(
    src.includes('data-preloader-panel="top"') && src.includes("translate3d(0, -102%, 0)"),
    "Metade superior (50%) deve deslizar para cima via transform GPU na abertura"
  );
  assert.ok(
    src.includes('data-preloader-panel="bottom"') && src.includes("translate3d(0, 102%, 0)"),
    "Metade inferior (50%) deve deslizar para baixo via transform GPU na abertura"
  );
  assert.ok(
    src.includes("h-[calc(50%+1px)]"),
    "Cada metade deve ocupar 50% da altura com +1px de proteção contra fresta subpixel"
  );

  // Evento de conclusão para liberar reprodução de vídeos somente após o carregamento
  assert.ok(
    src.includes('export const PRELOADER_COMPLETE_EVENT = "psi:preloader-complete"'),
    "Preloader deve exportar e disparar PRELOADER_COMPLETE_EVENT após finalizar a abertura"
  );

  // Acessibilidade, noscript, reduced-motion e liberação de interação
  assert.ok(src.includes("<noscript>"), "Deve conter fallback <noscript> para não bloquear sem JavaScript");
  assert.ok(
    src.includes("(prefers-reduced-motion: reduce)"),
    "Deve respeitar prefers-reduced-motion com transição suave reduzida"
  );
  assert.ok(
    src.includes("pointer-events-none") && src.includes('if (phase === "done")'),
    "Deve liberar cliques durante a abertura e desmontar completamente ao concluir"
  );
  assert.ok(
    src.includes("waitForHeroAssets") && src.includes("document.fonts?.ready"),
    "Deve aguardar carregamento de fontes e mídia principal do Hero dentro do teto seguro"
  );
});

test("2. Integração na home (/), coordenação com Hero e travamento de vídeos até o fim do carregamento", () => {
  const pageSrc = fs.readFileSync(path.join(root, "src", "app", "page.tsx"), "utf-8");
  const controllerSrc = fs.readFileSync(
    path.join(root, "src", "components", "minisite", "motion-controller.tsx"),
    "utf-8"
  );
  const playerSrc = fs.readFileSync(
    path.join(root, "src", "components", "minisite", "media-player.tsx"),
    "utf-8"
  );
  const cssSrc = fs.readFileSync(path.join(root, "src", "app", "globals.css"), "utf-8");

  assert.ok(
    pageSrc.includes('import { MiniSitePreloader } from "@/components/minisite/site-preloader"'),
    "page.tsx deve importar MiniSitePreloader"
  );
  assert.ok(
    pageSrc.includes("<MiniSitePreloader brandLabel={professionalName} durationMs={2000} />"),
    "page.tsx deve passar professionalName e 2000ms ao MiniSitePreloader"
  );

  // Todos os players públicos na home aguardam o preloader antes de iniciar o vídeo
  const waitMatches = pageSrc.match(/waitForPreloader/g) || [];
  assert.ok(
    waitMatches.length >= 4,
    `Todos os MiniSiteMediaPlayer públicos (hero, hero_mobile e about) devem usar waitForPreloader (encontrados: ${waitMatches.length})`
  );

  assert.ok(
    playerSrc.includes("PRELOADER_COMPLETE_EVENT") &&
      playerSrc.includes("autoPlay={effectiveAutoplay && preloaderReleased}") &&
      playerSrc.includes("v.currentTime = 0"),
    "MiniSiteMediaPlayer deve manter vídeos pausados em 0.0s durante o carregamento e iniciar somente após PRELOADER_COMPLETE_EVENT"
  );

  assert.ok(
    controllerSrc.includes("PRELOADER_REVEAL_EVENT") && controllerSrc.includes("paused: shouldWaitForPreloader"),
    "MiniSiteMotionController deve pausar a entrada do Hero até o evento de abertura do preloader"
  );
  assert.ok(
    controllerSrc.includes("preloaderFallbackTimer"),
    "MiniSiteMotionController deve possuir failsafe caso o evento do preloader não dispare"
  );

  assert.ok(
    cssSrc.includes("@keyframes psiPreloaderProgress") &&
      cssSrc.includes("@keyframes psiPreloaderPulseBar") &&
      cssSrc.includes(".psi-preloader-pulse-bar") &&
      cssSrc.includes(".psi-preloader-progress-bar"),
    "globals.css deve definir as animações GPU-composited do novo preloader"
  );
});
