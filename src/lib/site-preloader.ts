export const PRELOADER_REVEAL_EVENT = "psi:preloader-reveal";
export const PRELOADER_MEDIA_PLAY_EVENT = "psi:preloader-media-play";
export const PRELOADER_COMPLETE_EVENT = "psi:preloader-complete";
export const PRELOADER_TRANSITION_MS = 1730;

// Executada pelo script inline do layout antes da hidratação do React.
// As dependências em tempo de execução chegam pelo argumento.
export function startSitePreloader({
  revealEvent,
  mediaPlayEvent,
  completeEvent,
  transitionMs,
}: {
  revealEvent: string;
  mediaPlayEvent: string;
  completeEvent: string;
  transitionMs: number;
}) {
  const root = document.documentElement;
  const observer = new MutationObserver(startWhenReady);
  const startupTimer = window.setTimeout(() => {
    observer.disconnect();
    if (root.getAttribute("data-home-preload") === "pending") {
      root.removeAttribute("data-home-preload");
    }
  }, 5000);

  function startWhenReady() {
    const overlay = document.getElementById("psi-site-preloader");
    const hero = document.getElementById("hero-media-container");
    const counter = overlay?.querySelector("[data-preloader-value]");
    const track = overlay?.querySelector<HTMLElement>("[data-preloader-line]");
    const logoFill = overlay?.querySelector<HTMLElement>("[data-preloader-logo-fill]");
    if (!overlay || !hero || !counter || !track) return;

    observer.disconnect();
    window.clearTimeout(startupTimer);
    root.setAttribute("data-home-preload", "running");

    const setProgress = (value: number) => {
      counter.textContent = String(value).padStart(2, "0");
      track.style.transform = `scaleX(${value / 100})`;
      logoFill?.style.setProperty("--logo-progress", `${value}%`);
    };

    const finish = () => {
      overlay.dataset.preloaderState = "done";
      root.removeAttribute("data-home-preload");
      window.dispatchEvent(new Event(completeEvent));
    };

    const startHeroVideo = () => {
      if (!overlay.isConnected) return;
      root.setAttribute("data-home-preload", "playing");
      for (const video of hero.querySelectorAll<HTMLVideoElement>("video[data-hero-autoplay]")) {
        if (video.getClientRects().length === 0 || video.ended) continue;
        const speed = Number(video.dataset.heroAutoplay);
        video.defaultPlaybackRate = speed;
        video.playbackRate = speed;
        video.muted = true;
        void video.play().catch(() => {});
      }
      window.dispatchEvent(new Event(mediaPlayEvent));
    };

    const open = (revealAfterMs: number) => {
      overlay.dataset.preloaderState = "opening";
      overlay.setAttribute("aria-hidden", "true");
      overlay.setAttribute("aria-busy", "false");
      window.setTimeout(() => {
        if (!overlay.isConnected) return;
        if (root.getAttribute("data-home-preload") === "running") {
          root.setAttribute("data-home-preload", "revealed");
        }
        window.dispatchEvent(new Event(revealEvent));
      }, revealAfterMs);
    };

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setProgress(100);
      window.setTimeout(() => {
        open(0);
        startHeroVideo();
        window.setTimeout(finish, 220);
      }, 320);
      return;
    }

    const holdMs = Number(overlay.dataset.preloaderHoldMs);
    const maxWaitMs = Number(overlay.dataset.preloaderMaxWaitMs);
    const start = performance.now();
    let frame = 0;
    const tick = (now: number) => {
      const fraction = Math.min(1, (now - start) / holdMs);
      setProgress(Math.round((1 - (1 - fraction) ** 2.35) * 99));
      if (fraction < 1) frame = window.requestAnimationFrame(tick);
    };
    frame = window.requestAnimationFrame(tick);

    const listeners = new AbortController();
    const assets: Promise<unknown>[] = document.fonts?.ready ? [document.fonts.ready] : [];
    const mediaToLoad = [...hero.querySelectorAll("img, video"), ...overlay.querySelectorAll("[data-preloader-logo-base]")];
    for (const media of mediaToLoad) {
      if (media.getClientRects().length === 0) continue;
      const isImage = media instanceof HTMLImageElement;
      if (isImage ? media.complete : (media as HTMLVideoElement).readyState >= 2) continue;
      assets.push(new Promise<void>((resolve) => {
        const finishAsset = () => resolve();
        const options = { once: true, signal: listeners.signal };
        media.addEventListener(isImage ? "load" : "loadeddata", finishAsset, options);
        media.addEventListener("error", finishAsset, options);
      }));
    }

    const assetsReady = new Promise<void>((resolve) => {
      const timer = window.setTimeout(resolve, maxWaitMs);
      void Promise.allSettled(assets).then(() => {
        window.clearTimeout(timer);
        resolve();
      });
    });
    const minimumHold = new Promise<void>((resolve) => {
      window.setTimeout(resolve, holdMs);
    });

    void Promise.all([minimumHold, assetsReady]).then(() => {
      listeners.abort();
      window.cancelAnimationFrame(frame);
      if (!overlay.isConnected) return;
      setProgress(100);
      overlay.dataset.preloaderState = "fading";
      window.setTimeout(() => {
        if (!overlay.isConnected) return;
        open(320);
        window.setTimeout(startHeroVideo, transitionMs - 1000);
        window.setTimeout(finish, transitionMs);
      }, 180);
    });
  }

  observer.observe(root, { childList: true, subtree: true });
  startWhenReady();
}
