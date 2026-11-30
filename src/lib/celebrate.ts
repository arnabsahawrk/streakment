import type confettiLib from "canvas-confetti";
import { useEffect, useRef, type RefObject } from "react";
import { GOLD } from "./tiers";

/** Confetti. A succeeded Challenge or Legend stays on the home screen until it
 *  is archived, and it celebrates every time it is seen: when the app opens,
 *  when I come back to it, and when its card scrolls into view. Only a card
 *  that is really on screen gets a burst, and bursts are spaced out, so a pile
 *  of succeeded cards never fires all at once. */

type Confetti = typeof confettiLib;

let loader: Promise<Confetti> | null = null;

/** Loaded only at the moment it's needed: most visits never see it. */
function load(): Promise<Confetti> {
  if (!loader) {
    loader = import("canvas-confetti").then((m) => m.default);
    loader.catch(() => {
      loader = null; // offline just now: try again next time
    });
  }
  return loader;
}

export function paletteOf(color: string, foil: boolean): string[] {
  return foil ? [GOLD, "#FF8AD0", "#A58BFF", "#5DE2FF", "#F2ECE3"] : [color, "#F2ECE3"];
}

const between = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** One burst from the middle of `el`, or from the lower middle of the screen without one. */
function burst(el: HTMLElement | null, colors: string[], big: boolean): void {
  load()
    .then((confetti) => {
      const r = el ? el.getBoundingClientRect() : null;
      const w = window.innerWidth || 1;
      const h = window.innerHeight || 1;
      const origin = r
        ? { x: between((r.left + r.width / 2) / w, 0.1, 0.9), y: between((r.top + r.height * 0.4) / h, 0.1, 0.9) }
        : { x: 0.5, y: 0.6 };
      confetti({
        particleCount: big ? 150 : 90,
        spread: big ? 100 : 75,
        origin,
        colors,
        disableForReducedMotion: true,
      });
    })
    .catch(() => {});
}

/** Swappable, so a test can watch the bursts without a canvas. */
export const engine = { burst };

/** A milestone reached while the card is on screen: right away, from the card. */
export function celebrate(el: HTMLElement | null, color: string, foil: boolean): void {
  engine.burst(el, paletteOf(color, foil), false);
}

// ---------- visits

/** Counts how many times the app has been (re)opened in this page's life. A card
 *  celebrates once per visit. */
let visit = 0;
const listeners = new Set<() => void>();

function newVisit() {
  visit++;
  listeners.forEach((l) => l());
}

if (typeof document !== "undefined") {
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") newVisit();
  });
  // The page came back from the browser's back/forward cache.
  window.addEventListener("pageshow", (e) => {
    if (e.persisted) newVisit();
  });
}

/** Let the card settle after it appears; then keep two bursts this far apart. */
const SETTLE = 500;
const GAP = 700;
let free = 0;

function schedule(run: () => void): ReturnType<typeof setTimeout> {
  const at = Math.max(Date.now() + SETTLE, free);
  free = at + GAP;
  return setTimeout(run, at - Date.now());
}

/** While `active`, burst once per visit whenever the card is (mostly) on screen. */
export function useVisitConfetti(
  ref: RefObject<HTMLElement | null>,
  active: boolean,
  color: string,
  foil: boolean,
): void {
  const celebrated = useRef(-1); // the last visit this card has celebrated
  const look = useRef({ color, foil });
  useEffect(() => {
    look.current = { color, foil };
  });

  useEffect(() => {
    const el = ref.current;
    if (!active || !el) return;
    let inView = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const go = () => {
      if (!inView || timer !== undefined || celebrated.current === visit) return;
      timer = schedule(() => {
        timer = undefined;
        // Scrolled away while waiting: nothing is spent, it celebrates when it is seen again.
        if (!inView || celebrated.current === visit) return;
        celebrated.current = visit;
        engine.burst(el, paletteOf(look.current.color, look.current.foil), false);
      });
    };

    listeners.add(go);
    let watcher: IntersectionObserver | undefined;
    if (typeof IntersectionObserver === "function") {
      watcher = new IntersectionObserver(
        (entries) => {
          inView = entries[entries.length - 1].isIntersecting;
          if (inView) go();
        },
        { threshold: 0.4 },
      );
      watcher.observe(el);
    } else {
      inView = true;
      go();
    }

    return () => {
      listeners.delete(go);
      watcher?.disconnect();
      if (timer !== undefined) clearTimeout(timer);
    };
  }, [ref, active]);
}
