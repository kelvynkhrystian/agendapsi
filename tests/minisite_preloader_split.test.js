const test = require("node:test");
const assert = require("node:assert");
const fs = require("node:fs");
const path = require("node:path");
const vm = require("node:vm");
const ts = require("typescript");

const root = process.cwd();

test("A página inicial é liberada se o carregamento não iniciar", () => {
  const source = fs.readFileSync(path.join(root, "src", "lib", "site-preloader.ts"), "utf-8");
  const { outputText } = ts.transpileModule(source, {
    compilerOptions: { target: ts.ScriptTarget.ES2022, module: ts.ModuleKind.CommonJS },
  });
  const exports = {};
  vm.runInNewContext(outputText, { exports });
  const attributes = new Map([["data-home-preload", "pending"]]);
  const timers = [];
  let disconnected = false;
  vm.runInNewContext(`(${exports.startSitePreloader.toString()})({})`, {
    MutationObserver: class {
      observe() {}
      disconnect() { disconnected = true; }
    },
    window: { setTimeout: (callback, delay) => timers.push({ callback, delay }) },
    document: {
      getElementById: () => null,
      documentElement: {
        getAttribute: (name) => attributes.get(name),
        removeAttribute: (name) => attributes.delete(name),
      },
    },
  });

  assert.equal(attributes.get("data-home-preload"), "pending");
  assert.equal(timers[0].delay, 5000);
  timers[0].callback();
  assert.ok(disconnected);
  assert.ok(!attributes.has("data-home-preload"));
});

test("1. O carregamento preenche a logo junto com o contador antes da abertura em colunas", () => {
  const preloaderPath = path.join(root, "src", "components", "minisite", "site-preloader.tsx");
  assert.ok(fs.existsSync(preloaderPath), "Arquivo src/components/minisite/site-preloader.tsx deve existir");

  const src = fs.readFileSync(preloaderPath, "utf-8");
  const runtime = fs.readFileSync(path.join(root, "src", "lib", "site-preloader.ts"), "utf-8");

  assert.ok(src.includes('id="psi-site-preloader"'), "Deve expor container #psi-site-preloader");
  assert.ok(src.includes("durationMs = 2000"), "Duração padrão do carregamento deve ser de dois segundos");
  assert.ok(src.includes("data-preloader-logo-base") && src.includes("data-preloader-logo-fill"));
  assert.match(runtime, /setProperty\("--logo-progress", `\$\{value\}%`\)/);
  assert.ok(src.includes("Carregando") && src.includes("data-preloader-percent"));
  assert.ok(src.includes("psi-preloader-counter") && src.includes("tabular-nums"));
  assert.ok(src.includes("length: 6") && src.includes('className="psi-preloader-columns"'));
  assert.ok(src.includes('className="psi-preloader-track"') && runtime.includes('scaleX(${value / 100})'));

  // Evento de conclusão para liberar reprodução de vídeos somente após o carregamento
  assert.ok(
    runtime.includes('export const PRELOADER_COMPLETE_EVENT = "psi:preloader-complete"'),
    "Preloader deve exportar e disparar PRELOADER_COMPLETE_EVENT após finalizar a abertura"
  );

  // Acessibilidade, noscript, reduced-motion e liberação de interação
  assert.ok(src.includes("<noscript>"), "Deve conter fallback <noscript> para não bloquear sem JavaScript");
  assert.ok(
    runtime.includes("(prefers-reduced-motion: reduce)"),
    "Deve respeitar prefers-reduced-motion com transição suave reduzida"
  );
  assert.ok(
    runtime.includes('overlay.dataset.preloaderState = "opening"') &&
    runtime.includes('root.removeAttribute("data-home-preload")'),
    "Deve liberar cliques durante a abertura e ocultar a sobreposição ao concluir"
  );
  assert.ok(
    runtime.includes("assetsReady") && runtime.includes("document.fonts?.ready"),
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
    pageSrc.includes("<MiniSitePreloader brandLogoUrl={sections.loadingLogoUrl ?? DEFAULT_LOADING_LOGO_URL} durationMs={2000} />"),
    "page.tsx deve usar a logo configurada ou a provisória"
  );

  // Todos os players públicos na home aguardam o preloader antes de iniciar o vídeo
  const waitMatches = pageSrc.match(/waitForPreloader/g) || [];
  assert.ok(
    waitMatches.length >= 4,
    `Todos os MiniSiteMediaPlayer públicos (hero, hero_mobile e about) devem usar waitForPreloader (encontrados: ${waitMatches.length})`
  );

  assert.ok(
    playerSrc.includes("PRELOADER_MEDIA_PLAY_EVENT") &&
      playerSrc.includes("autoPlay={effectiveAutoplay && preloaderReleased}") &&
      playerSrc.includes("v.currentTime = 0"),
    "MiniSiteMediaPlayer deve manter o vídeo pausado durante o carregamento e liberar a reprodução na transição"
  );

  assert.ok(
    controllerSrc.includes("PRELOADER_REVEAL_EVENT") && controllerSrc.includes("paused: shouldWaitForPreloader"),
    "MiniSiteMotionController deve pausar a entrada do Hero até o evento de abertura do preloader"
  );
  assert.ok(
    controllerSrc.includes("preloaderFallbackTimer"),
    "MiniSiteMotionController deve possuir failsafe caso o evento do preloader não dispare"
  );

  assert.ok(cssSrc.includes("background: var(--preloader-base)"));
  assert.match(cssSrc, /\.psi-preloader-counter \{[^}]*right:[^}]*bottom:/s);
  assert.match(cssSrc, /\.psi-preloader-columns \{[^}]*repeat\(3,/s);
  assert.match(cssSrc, /\.psi-preloader-columns \{[^}]*repeat\(6,/s);
  assert.match(cssSrc, /\.psi-preloader-columns span:nth-child\(n \+ 4\) \{\s*display: none/);
  assert.match(cssSrc, /@keyframes psiPreloaderColumnUp \{\s*to \{ transform: translateY\(-101%\)/);
  assert.match(cssSrc, /animation-delay: calc\(var\(--column-index\) \* var\(--column-delay\)\)/);
  assert.ok(cssSrc.includes("@keyframes psiPreloaderFade"));
  assert.ok(cssSrc.includes("clip-path: inset(calc(100% - var(--logo-progress, 0%)) 0 0)"));
  assert.ok(pageSrc.includes("MiniSitePreloader"));
});
