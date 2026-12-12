"use client";

import { useEffect } from "react";
import { useGSAP } from "@gsap/react";
import {
  gsap,
  ScrollTrigger,
  SplitText,
  TextPlugin,
  isReducedMotion,
  EASINGS,
  createTypewriterTween,
  type TypewriterHandle,
} from "@/lib/animation/gsap";
import { PRELOADER_REVEAL_EVENT } from "@/components/minisite/site-preloader";

declare global {
  interface Window {
    __psiHeroPendingTimer?: ReturnType<typeof setTimeout>;
  }
}

export function MiniSiteMotionController() {
  useGSAP(() => {
    if (typeof window !== "undefined" && window.__psiHeroPendingTimer) {
      clearTimeout(window.__psiHeroPendingTimer);
      window.__psiHeroPendingTimer = undefined;
    }

    if (typeof window !== "undefined") {
      gsap.registerPlugin(ScrollTrigger, SplitText, TextPlugin);
    }

    const rootEl = typeof document !== "undefined" ? document.documentElement : null;

    // Se o usuário prefere redução de movimento, garante visibilidade imediata e cancela movimentos espaciais
    if (isReducedMotion()) rootEl?.classList.remove("hero-anim-pending");
    if (isReducedMotion()) return;

    const isDesktop = typeof window !== "undefined" && window.innerWidth >= 768;
    const isHeroDesktop = typeof window !== "undefined" && window.innerWidth >= 1024;
    const viewportHeight = typeof window !== "undefined" ? window.innerHeight : 900;

    // ============================================================================
    // REFERÊNCIAS E RESERVA DE LAYOUT DO HERO
    // ============================================================================
    const heroNameEl = document.querySelector("#hero-name") as HTMLElement | null;
    const heroTextEl = document.querySelector("#hero-name-text") as HTMLElement | null;
    const heroTitleEl = document.querySelector("#hero-title") as HTMLElement | null;
    const heroTitleTextEl = document.querySelector("#hero-title-text") as HTMLElement | null;
    const heroAccentLineEl = document.querySelector("#hero-accent-line") as HTMLElement | null;
    const heroSubtitleEl = document.querySelector("#hero-subtitle") as HTMLElement | null;
    const heroSubtitleTextEl = document.querySelector("#hero-subtitle-text") as HTMLElement | null;
    const ctaContainer = document.querySelector("#hero-cta") as HTMLElement | null;
    const ctaItems = document.querySelectorAll("#hero-cta .hero-cta-item");
    const benefitsContainer = document.querySelector("#hero-benefits") as HTMLElement | null;
    const benefitItems = document.querySelectorAll("#hero-benefits .hero-benefit-item");

    const typewriterEntries: Array<{ handle: TypewriterHandle; target: HTMLElement }> = [];
    let specialtySplit: SplitText | null = null;
    let subtitleSplit: SplitText | null = null;
    let subtitleDone = false;
    let subtitleTargetTl: gsap.core.Timeline | null = null;
    let subtitleInsertPos = 0;

    // Prepara SplitText de Especialidade e Descrição APENAS no Desktop (>= 1024px) preservando animações existentes
    const desktopTitleTarget = heroTitleTextEl || heroTitleEl;
    const desktopSubtitleTarget = heroSubtitleTextEl || heroSubtitleEl;

    if (isHeroDesktop && desktopTitleTarget) {
      specialtySplit = SplitText.create(desktopTitleTarget, {
        type: "words",
        mask: "words",
        wordsClass: "hero-title-word",
        aria: "auto",
      });
      if (specialtySplit.words.length > 0) {
        gsap.set(specialtySplit.words, { y: 18 });
      }
    }

    const createDesktopSpecialtyWordsTween = () => {
      if (specialtySplit && specialtySplit.words.length > 0) {
        return gsap.fromTo(
          specialtySplit.words,
          { y: 18 },
          {
            y: 0,
            duration: 0.5,
            stagger: 0.065,
            ease: "power3.out",
            clearProps: "transform",
            onComplete: () => {
              specialtySplit?.revert();
            },
          }
        );
      }
      if (desktopTitleTarget) {
        return gsap.fromTo(
          desktopTitleTarget,
          { y: 18 },
          {
            y: 0,
            duration: 0.5,
            ease: "power3.out",
            clearProps: "transform",
          }
        );
      }
      return null;
    };

    const mountDesktopSubtitleMaskSplit = (targetTl: gsap.core.Timeline, insertAt: number) => {
      if (!desktopSubtitleTarget) return;
      subtitleTargetTl = targetTl;
      subtitleInsertPos = insertAt;

      subtitleSplit = SplitText.create(desktopSubtitleTarget, {
        type: "lines",
        mask: "lines",
        linesClass: "hero-subtitle-line",
        aria: "auto",
        autoSplit: true,
        onSplit: (self) => {
          if (subtitleDone || self.lines.length === 0) return;

          const tween = gsap.fromTo(
            self.lines,
            { yPercent: 105 },
            {
              yPercent: 0,
              duration: 0.6,
              stagger: 0.1,
              ease: "power3.out",
              clearProps: "transform",
              onComplete: () => {
                subtitleDone = true;
                self.revert();
              },
            }
          );

          if (subtitleTargetTl) {
            subtitleTargetTl.add(tween, subtitleInsertPos);
          }
          return tween;
        },
      });
    };

    // Verifica se elementos do Hero no Mobile estão inicialmente fora/abaixo da dobra visível
    const isBelowMobileFold = (el: Element | null, thresholdRatio = 0.88) => {
      if (isHeroDesktop || !el || typeof window === "undefined") return false;
      if (window.scrollY > 40) return true;
      const rect = el.getBoundingClientRect();
      return rect.top >= viewportHeight * thresholdRatio;
    };

    const isHeroElementBelowMobileFold = (el: Element | null) => {
      if (isHeroDesktop || !el || typeof window === "undefined") return false;
      if (window.scrollY > 40) return false;
      const rect = el.getBoundingClientRect();
      return rect.top >= viewportHeight * 0.9;
    };

    // ============================================================================
    // 1. HERO CONTENT ENTRANCE SEQUENCE
    // Desktop: Header -> CRP -> Nome (Typewriter) -> Especialidade (SplitText words) -> Descrição (SplitText lines) -> CTAs -> Benefícios
    // Mobile:  Header -> CRP -> Nome (Typewriter) -> Especialidade (Typewriter) -> Linha decorativa -> Descrição (Typewriter) -> CTAs -> Benefícios
    // ============================================================================
    // REGRA ESTRITA: A mídia do Hero (#hero-media-container, video, canvas, img) NUNCA é animada
    // ou escalada na entrada. Ela é renderizada em 100% do tamanho e opacidade desde o 1º frame.
    const preloaderEl =
      typeof document !== "undefined" ? document.getElementById("psi-site-preloader") : null;
    const preloaderState = preloaderEl?.getAttribute("data-preloader-state");
    const shouldWaitForPreloader = Boolean(
      preloaderState === "loading" || preloaderState === "fading"
    );

    const heroTl = gsap.timeline({
      defaults: { ease: EASINGS.smooth },
      paused: shouldWaitForPreloader,
    });

    // 1 — HEADER (primeiro elemento a entrar, de baixo para cima, sem deslocar o <header> fixo)
    const desktopHeaderTargets = isDesktop
      ? [
          document.querySelector("#hero-header-logo"),
          document.querySelector("#hero-header-pill"),
          document.querySelector("#hero-header-auth"),
        ].filter((el): el is Element => Boolean(el))
      : [];
    const mobileHeaderTargets = !isDesktop
      ? [
          document.querySelector("#hero-header-mobile-logo"),
          document.querySelector("#hero-header-mobile-toggle"),
        ].filter((el): el is Element => Boolean(el))
      : [];

    if (desktopHeaderTargets.length > 0) {
      heroTl.fromTo(
        desktopHeaderTargets,
        { y: 28 },
        {
          y: 0,
          duration: 0.45,
          stagger: 0.04,
          ease: "power3.out",
          clearProps: "transform",
        },
        0
      );
    } else if (mobileHeaderTargets.length > 0) {
      heroTl.fromTo(
        mobileHeaderTargets,
        { y: 18 },
        {
          y: 0,
          duration: 0.42,
          stagger: 0.05,
          ease: "power3.out",
          clearProps: "transform",
        },
        0
      );
    }

    // 2 — BADGE CRP/CRM DO PROFISSIONAL (no mobile já integra o cabeçalho; no tablet/desktop entra após o header)
    if (isDesktop && document.querySelector("#hero-badge")) {
      heroTl.fromTo(
        "#hero-badge",
        { y: 36 },
        {
          y: 0,
          duration: 0.45,
          ease: "power3.out",
          clearProps: "transform",
        },
        desktopHeaderTargets.length > 0 || mobileHeaderTargets.length > 0 ? 0.12 : 0
      );
    }

    let mobileHeroTextTl: gsap.core.Timeline | null = null;
    const deferHeroTextToMobileScroll = !isHeroDesktop && isBelowMobileFold(heroNameEl, 0.85);

    if (!isHeroDesktop) {
      // ==========================================================================
      // FLUXO COORDENADO DO HERO MOBILE (3x Typewriter compartilhado + Linha Decorativa)
      // ==========================================================================
      const nameTargetEl = heroTextEl;
      const specialtyTargetEl = heroTitleTextEl || heroTitleEl;
      const subtitleTargetEl = heroSubtitleTextEl || heroSubtitleEl;

      const mobileNameHandle = createTypewriterTween({
        target: nameTargetEl,
        variant: "name",
      });
      const mobileSpecialtyHandle = createTypewriterTween({
        target: specialtyTargetEl,
        variant: "specialty",
      });
      const mobileSubtitleHandle = createTypewriterTween({
        target: subtitleTargetEl,
        variant: "description",
      });

      if (mobileNameHandle.tween && nameTargetEl) {
        typewriterEntries.push({ handle: mobileNameHandle, target: nameTargetEl });
      }
      if (mobileSpecialtyHandle.tween && specialtyTargetEl) {
        typewriterEntries.push({ handle: mobileSpecialtyHandle, target: specialtyTargetEl });
      }
      if (mobileSubtitleHandle.tween && subtitleTargetEl) {
        typewriterEntries.push({ handle: mobileSubtitleHandle, target: subtitleTargetEl });
      }

      if (heroAccentLineEl) {
        gsap.set(heroAccentLineEl, {
          scaleX: 0,
          transformOrigin: "center center",
        });
      }

      const populateMobileHeroSequence = (
        targetTl: gsap.core.Timeline,
        initialOffset: number,
        allowBelowFoldTriggers: boolean
      ) => {
        // 3 — NOME PROFISSIONAL (Typewriter via utilitário compartilhado)
        const nameStart = initialOffset;
        if (mobileNameHandle.tween) {
          targetTl.add(mobileNameHandle.tween, nameStart);
        }
        const nameEnd = nameStart + mobileNameHandle.duration;

        // 4 — ESPECIALIDADE (mesmo efeito Typewriter, inicia somente após concluir o nome)
        const specialtyStart = nameEnd;
        if (mobileSpecialtyHandle.tween) {
          targetTl.add(mobileSpecialtyHandle.tween, specialtyStart);
        }
        const specialtyEnd = specialtyStart + mobileSpecialtyHandle.duration;

        // 5 — LINHA DECORATIVA HORIZONTAL (cor primária oficial, aparece suavemente após especialidade)
        const accentStart = specialtyEnd;
        let accentDuration = 0;
        if (heroAccentLineEl) {
          accentDuration = 0.26;
          targetTl.fromTo(
            heroAccentLineEl,
            { scaleX: 0, transformOrigin: "center center" },
            {
              scaleX: 1,
              duration: accentDuration,
              ease: "power2.out",
              immediateRender: false,
              clearProps: "transform",
            },
            accentStart
          );
        }

        // 6 — DESCRIÇÃO (mesmo efeito Typewriter com intervalo mais rápido após especialidade e linha)
        const subtitleStart = accentStart + accentDuration;
        if (mobileSubtitleHandle.tween) {
          targetTl.add(mobileSubtitleHandle.tween, subtitleStart);
        }
        const subtitleEnd = subtitleStart + mobileSubtitleHandle.duration;

        // 7 — BOTÕES DE AÇÃO HERO (Appointment e WhatsApp de baixo para cima)
        const ctaStart = subtitleEnd;
        let ctaDeferred = false;
        let ctaUnlocked = false;
        let mobileCtaTween: gsap.core.Tween | null = null;

        if (ctaItems.length > 0) {
          if (allowBelowFoldTriggers && isHeroElementBelowMobileFold(ctaContainer)) {
            ctaDeferred = true;
            gsap.fromTo(
              ctaItems,
              { y: 36 },
              {
                y: 0,
                duration: 0.45,
                stagger: 0.08,
                ease: "power3.out",
                immediateRender: false,
                clearProps: "transform",
                scrollTrigger: {
                  trigger: "#hero-cta",
                  start: "top 92%",
                  once: true,
                },
              }
            );
          } else {
            mobileCtaTween = gsap.fromTo(
              ctaItems,
              { y: 36 },
              {
                y: 0,
                duration: 0.45,
                stagger: 0.08,
                ease: "power3.out",
                immediateRender: false,
                clearProps: "transform",
                onStart: () => {
                  ctaUnlocked = true;
                },
              }
            );
            targetTl.add(mobileCtaTween, ctaStart);

            if (!allowBelowFoldTriggers) {
              ScrollTrigger.create({
                trigger: ctaContainer || "#hero-cta",
                start: "top 42%",
                once: true,
                onEnter: () => {
                  if (!ctaUnlocked) {
                    ctaUnlocked = true;
                    mobileCtaTween?.kill();
                    gsap.to(ctaItems, {
                      y: 0,
                      duration: 0.36,
                      stagger: 0.06,
                      ease: "power3.out",
                      clearProps: "transform",
                    });
                  }
                },
              });
            }
          }
        }

        // 8 — ITENS DE BENEFÍCIO (Acolhimento, Saúde, Bem-estar com stagger sutil)
        const benefitsStart = ctaStart + (ctaItems.length > 0 ? 0.14 : 0);
        let benefitsUnlocked = false;
        let mobileBenefitsTween: gsap.core.Tween | null = null;

        if (benefitItems.length > 0) {
          if (allowBelowFoldTriggers && (ctaDeferred || isHeroElementBelowMobileFold(benefitsContainer))) {
            gsap.fromTo(
              benefitItems,
              { y: 28 },
              {
                y: 0,
                duration: 0.45,
                stagger: 0.09,
                ease: "power3.out",
                immediateRender: false,
                clearProps: "transform",
                scrollTrigger: {
                  trigger: "#hero-benefits",
                  start: "top 93%",
                  once: true,
                },
              }
            );
          } else {
            mobileBenefitsTween = gsap.fromTo(
              benefitItems,
              { y: 28 },
              {
                y: 0,
                duration: 0.45,
                stagger: 0.09,
                ease: "power3.out",
                immediateRender: false,
                clearProps: "transform",
                onStart: () => {
                  benefitsUnlocked = true;
                },
              }
            );
            targetTl.add(mobileBenefitsTween, benefitsStart);

            if (!allowBelowFoldTriggers) {
              ScrollTrigger.create({
                trigger: benefitsContainer || "#hero-benefits",
                start: "top 45%",
                once: true,
                onEnter: () => {
                  if (!benefitsUnlocked) {
                    benefitsUnlocked = true;
                    mobileBenefitsTween?.kill();
                    gsap.to(benefitItems, {
                      y: 0,
                      duration: 0.36,
                      stagger: 0.07,
                      ease: "power3.out",
                      clearProps: "transform",
                    });
                  }
                },
              });
            }
          }
        }
      };

      if (deferHeroTextToMobileScroll) {
        mobileHeroTextTl = gsap.timeline({
          defaults: { ease: EASINGS.smooth },
          scrollTrigger: {
            trigger: heroNameEl || "#hero-title-group",
            start: "top 88%",
            once: true,
          },
        });
        populateMobileHeroSequence(mobileHeroTextTl, 0, false);
      } else {
        populateMobileHeroSequence(heroTl, 0.2, true);
      }
    } else {
      // ==========================================================================
      // FLUXO PRESERVADO DO HERO DESKTOP (>= 1024px)
      // ==========================================================================
      // 3 — NOME PROFISSIONAL (Typewriter via TextPlugin com cursor piscante e duração adaptada)
      const nameStartTime = 0.24;
      const desktopNameHandle = createTypewriterTween({
        target: heroTextEl,
        variant: "name",
      });
      if (desktopNameHandle.tween && heroTextEl) {
        typewriterEntries.push({ handle: desktopNameHandle, target: heroTextEl });
        heroTl.add(desktopNameHandle.tween, nameStartTime);
      }

      // 4 — ESPECIALIDADE (SplitText palavra por palavra — inicia apenas quando o Typewriter termina)
      const specialtyStartTime = desktopNameHandle.tween
        ? nameStartTime + desktopNameHandle.duration
        : nameStartTime;
      const specialtyTween = createDesktopSpecialtyWordsTween();
      if (specialtyTween) {
        heroTl.add(specialtyTween, specialtyStartTime);
      }

      // 5 — DESCRIÇÃO / SUBTÍTULO DE ACOLHIMENTO (SplitText máscara linha a linha)
      const subtitleStartTime = specialtyStartTime + (specialtyTween ? 0.24 : 0);
      if (desktopSubtitleTarget) {
        mountDesktopSubtitleMaskSplit(heroTl, subtitleStartTime);
      }

      // 6 — BOTÕES DE AÇÃO HERO ("Agende sua consulta" e "Chamar no WhatsApp")
      const ctaStartTime = (desktopSubtitleTarget ? subtitleStartTime : specialtyStartTime) + 0.22;
      if (ctaItems.length > 0) {
        heroTl.fromTo(
          ctaItems,
          { y: 36 },
          {
            y: 0,
            duration: 0.5,
            stagger: 0.08,
            ease: "power3.out",
            clearProps: "transform",
          },
          ctaStartTime
        );
      }

      // 7 — ITENS DE BENEFÍCIO (Acolhimento, Saúde, Bem-estar)
      const benefitsStartTime = ctaStartTime + (ctaItems.length > 0 ? 0.14 : 0);
      if (benefitItems.length > 0) {
        heroTl.fromTo(
          benefitItems,
          { y: 28 },
          {
            y: 0,
            duration: 0.5,
            stagger: 0.09,
            ease: "power3.out",
            clearProps: "transform",
          },
          benefitsStartTime
        );
      }

      // Indicador de scroll animado no Hero desktop (revelação suave ao final da sequência)
      if (document.querySelector("#hero-scroll-indicator")) {
        heroTl.fromTo(
          "#hero-scroll-indicator",
          { y: 18 },
          {
            y: 0,
            duration: 0.48,
            ease: "power3.out",
            clearProps: "transform",
          },
          benefitsStartTime + 0.1
        );
      }
    }

    // Todos os estados iniciais do Hero já foram preparados — remove bloqueio anti-flash do HTML
    rootEl?.classList.remove("hero-anim-pending");

    // Coordena o início da sequência do Hero com a abertura 50/50 do preloader (com failsafe garantido)
    let preloaderReleaseCleanup: (() => void) | null = null;
    if (shouldWaitForPreloader && typeof window !== "undefined") {
      let heroStarted = false;
      const startHeroSequence = () => {
        if (heroStarted) return;
        heroStarted = true;
        heroTl.play();
        ScrollTrigger.refresh();
      };

      const onPreloaderReveal = () => {
        startHeroSequence();
      };

      window.addEventListener(PRELOADER_REVEAL_EVENT, onPreloaderReveal, { once: true });
      const preloaderFallbackTimer = window.setTimeout(startHeroSequence, 4200);

      preloaderReleaseCleanup = () => {
        window.removeEventListener(PRELOADER_REVEAL_EVENT, onPreloaderReveal);
        window.clearTimeout(preloaderFallbackTimer);
      };
    }

    // ============================================================================
    // 1.8 TRANSIÇÃO PARALLAX DO HERO NO DESKTOP (GSAP ScrollTrigger independente)
    // ============================================================================
    const mm = gsap.matchMedia();
    mm.add("(min-width: 1024px)", () => {
      if (document.querySelector("#hero-parallax-layer") && document.querySelector("#inicio")) {
        gsap.to("#hero-parallax-layer", {
          scrollTrigger: {
            trigger: "#inicio",
            start: "top top",
            end: "bottom top",
            scrub: 0.6,
            invalidateOnRefresh: true,
          },
          yPercent: 12,
          ease: "none",
        });
      }
    });

    // Cada bloco entra quando chega à viewport. No mobile, o trilho de Diferenciais
    // se desloca como um conjunto para manter o gesto de deslizar entre os cards.
    const enterOnScroll = (selector: string, movement: gsap.TweenVars, group?: string) => {
      const blocks = gsap.utils.toArray<HTMLElement>(selector);
      if (blocks.length === 0) return;

      const enter = (targets: HTMLElement | HTMLElement[], trigger: Element) => {
        gsap.from(targets, {
          duration: 0.64,
          ease: "power3.out",
          immediateRender: false,
          clearProps: "transform",
          ...movement,
          scrollTrigger: { trigger, start: "top 96%", once: true },
        });
      };

      const groupTrigger = group ? document.querySelector(group) : null;
      if (groupTrigger) {
        enter(blocks, groupTrigger);
      } else {
        blocks.forEach((block) => enter(block, block));
      }
    };

    enterOnScroll("#atendimentos-header", { y: 30 });
    enterOnScroll("#services-list > a", { y: 48, scale: 0.97 });

    enterOnScroll("#sobre-media", { x: isDesktop ? -58 : -18, y: 28, duration: 0.76 });
    enterOnScroll(
      "#sobre-content > *",
      { x: isDesktop ? 44 : 0, y: isDesktop ? 8 : 30, stagger: 0.06 },
      "#sobre-content"
    );

    enterOnScroll("#diferenciais-header", { y: 30 });
    if (isHeroDesktop) {
      enterOnScroll(
        "#diferenciais-grid > div:not([data-rail-copy])",
        { y: (index: number) => index % 2 === 0 ? 48 : 30, stagger: 0.07 },
        "#diferenciais-grid"
      );
    } else {
      enterOnScroll("#diferenciais-grid", { y: 46, duration: 0.72 });
    }

    enterOnScroll("#como-funciona-header", { y: 28 });
    enterOnScroll(
      "#como-funciona-steps > div",
      { x: isDesktop ? -24 : 0, y: isDesktop ? 28 : 40, stagger: 0.07 },
      isDesktop ? "#como-funciona-steps" : undefined
    );
    enterOnScroll("#como-funciona-cta", { y: 26, duration: 0.52 });

    const stepHoverCleanups: Array<() => void> = [];
    if (window.matchMedia("(hover: hover)").matches) {
      document.querySelectorAll("#como-funciona-steps > div").forEach((stepEl) => {
        const iconWrap = stepEl.querySelector(".como-funciona-icon-wrap");
        if (!iconWrap) return;

        const handleMouseEnter = () => {
          gsap.to(iconWrap, { y: -5, duration: 0.25, ease: "power2.out", overwrite: "auto" });
        };
        const handleMouseLeave = () => {
          gsap.to(iconWrap, { y: 0, duration: 0.28, ease: "power2.out", overwrite: "auto", clearProps: "transform" });
        };
        stepEl.addEventListener("mouseenter", handleMouseEnter);
        stepEl.addEventListener("mouseleave", handleMouseLeave);
        stepHoverCleanups.push(() => {
          stepEl.removeEventListener("mouseenter", handleMouseEnter);
          stepEl.removeEventListener("mouseleave", handleMouseLeave);
          gsap.killTweensOf(iconWrap);
          gsap.set(iconWrap, { clearProps: "transform" });
        });
      });
    }

    enterOnScroll("#depoimentos-header", { y: 28 });
    enterOnScroll("#depoimentos-carrossel", { x: isDesktop ? 36 : 0, y: 32 });
    enterOnScroll("#localizacao-header", { y: 28 });
    enterOnScroll("#localizacao-info", { x: isDesktop ? -44 : 0, y: 34 });
    enterOnScroll("#localizacao-map", { x: isDesktop ? 44 : 0, y: 44, duration: 0.72 });
    enterOnScroll("#cta-final-box", { scale: 0.96, y: 46, duration: 0.72 });

    ScrollTrigger.refresh();

    // Failsafe após o término previsto da sequência principal: garante visibilidade caso alguma trigger falhe
    const preloaderBufferMs = shouldWaitForPreloader ? 2800 : 0;
    const failSafeDelayMs = Math.max(
      4500 + preloaderBufferMs,
      Math.ceil(Math.max(heroTl.duration(), mobileHeroTextTl?.duration() ?? 0) * 1000) +
        1200 +
        preloaderBufferMs
    );
    const failSafeTimer = setTimeout(() => {
      rootEl?.classList.remove("hero-anim-pending");
      ScrollTrigger.refresh();

      if (heroTl.isActive() || mobileHeroTextTl?.isActive()) return;

      const vhNow = typeof window !== "undefined" ? window.innerHeight : 900;
      typewriterEntries.forEach(({ handle, target }) => {
        const rect = target.getBoundingClientRect();
        if (
          rect.top < vhNow * 0.92 &&
          target.classList.contains("hero-typewriter-primed") &&
          !target.classList.contains("hero-typewriter-typing")
        ) {
          handle.cleanup();
        }
      });

    }, failSafeDelayMs);

    return () => {
      preloaderReleaseCleanup?.();
      stepHoverCleanups.forEach((cleanup) => cleanup());
      clearTimeout(failSafeTimer);
      typewriterEntries.forEach(({ handle }) => handle.cleanup());
      specialtySplit?.revert();
      subtitleSplit?.revert();
      mm.revert();
      rootEl?.classList.remove("hero-anim-pending");
    };
  }, []);

  // Recálculo ao carregar fontes ou imagens tardias
  useEffect(() => {
    const handleLoad = () => {
      ScrollTrigger.refresh();
    };

    window.addEventListener("load", handleLoad);
    if (document.fonts?.ready) {
      document.fonts.ready.then(() => {
        ScrollTrigger.refresh();
      });
    }

    return () => {
      window.removeEventListener("load", handleLoad);
    };
  }, []);

  return null;
}
