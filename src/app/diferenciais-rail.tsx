"use client";

import { Children, cloneElement, isValidElement, type ReactNode, useLayoutEffect, useRef } from "react";
import styles from "./diferenciais.module.css";

export function DiferenciaisRail({ children }: { children: ReactNode }) {
  const railRef = useRef<HTMLDivElement>(null);
  const cards = Children.toArray(children).filter(
    isValidElement<{ "data-rail-copy"?: boolean; "aria-hidden"?: true; inert?: boolean }>
  );
  const cardCount = cards.length;
  const copies = cardCount > 1 ? 2 : 0;
  const copyCard = (card: (typeof cards)[number], position: string) =>
    cloneElement(card, { key: `${position}-${card.key}`, "data-rail-copy": true, "aria-hidden": true, inert: true });

  useLayoutEffect(() => {
    const rail = railRef.current;
    if (!rail || copies === 0) return;

    const mobile = window.matchMedia("(width < 64rem)");
    let settleTimer: number | undefined;
    const centerOffset = (card: HTMLElement) =>
      card.offsetLeft - (rail.clientWidth - card.offsetWidth) / 2;
    const centerFirstCard = () => {
      const firstCard = rail.children.item(copies);
      if (mobile.matches && firstCard instanceof HTMLElement) {
        rail.scrollLeft = centerOffset(firstCard);
      }
    };
    const wrapCopiedCard = () => {
      const firstCard = rail.children.item(copies);
      const nextLoop = rail.children.item(copies + cardCount);
      if (!mobile.matches || !(firstCard instanceof HTMLElement) || !(nextLoop instanceof HTMLElement)) return;

      const start = centerOffset(firstCard);
      const end = centerOffset(nextLoop);
      const period = end - start;
      const position = rail.scrollLeft;
      if (period <= 0) return;
      if (position < start - 2) rail.scrollLeft = position + period;
      else if (position >= end - 2) rail.scrollLeft = position - period;
    };
    const scheduleWrap = () => {
      window.clearTimeout(settleTimer);
      settleTimer = window.setTimeout(wrapCopiedCard, 150);
    };

    centerFirstCard();
    mobile.addEventListener("change", centerFirstCard);
    const supportsScrollEnd = Reflect.has(rail, "onscrollend");
    if (supportsScrollEnd) rail.addEventListener("scrollend", wrapCopiedCard);
    else rail.addEventListener("scroll", scheduleWrap, { passive: true });
    return () => {
      mobile.removeEventListener("change", centerFirstCard);
      if (supportsScrollEnd) rail.removeEventListener("scrollend", wrapCopiedCard);
      else rail.removeEventListener("scroll", scheduleWrap);
      window.clearTimeout(settleTimer);
    };
  }, [cardCount, copies]);

  return (
    <div
      ref={railRef}
      id="diferenciais-grid"
      className={styles.rail}
      role="region"
      aria-labelledby="diferenciais-title"
      tabIndex={0}
    >
      {copies > 0 && cards.slice(-copies).map((card) => copyCard(card, "before"))}
      {cards}
      {copies > 0 && cards.slice(0, copies).map((card) => copyCard(card, "after"))}
    </div>
  );
}
