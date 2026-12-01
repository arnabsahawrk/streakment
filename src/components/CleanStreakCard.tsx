"use client";

import { buildRecord, fmtPercent, type RecordFail } from "@/lib/clean";
import { now, useDisplay, useMinute } from "@/lib/clock";
import { dayWord, fmtNum } from "@/lib/format";
import { reducedMotion } from "@/lib/motion";
import type { StatStreak } from "@/lib/stats";
import { CHALLENGE_PAINT, FAILED_PAINT, NEUTRAL_PAINT, SUCCEEDED_PAINT, TIERS, ZERO_STATE, getTier, type Paint } from "@/lib/tiers";
import { Pause } from "lucide-react";
import { animate, motion } from "motion/react";
import { memo, useEffect, useMemo, useRef, useState, type CSSProperties } from "react";

/** The streak card: how long I have gone without a Failed, and how my results
 *  split between success and Failed. Short words only.
 *
 *  - Alive: a streakment is running, so the days count. Paused: nothing is
 *    running, so the count is held (never lost). Not started: nothing yet.
 *  - The pulse line beats while alive and goes flat when paused.
 *  - The meter is ten capsules, one per milestone, in the milestone colours
 *    (hot crimson cooling to the Legend foil): the longer I go, the cooler it
 *    looks. A white tick marks my best streak.
 *  - Success and Failed are percentages that always add up to exactly 100.
 *  Everything it says is worked out in `@/lib/clean`; this only draws it.
 *  It reads what Stats already loaded and saves nothing. */

const CARD_BG = "linear-gradient(160deg, #241E19 0%, #19150F 100%)";
const CAPTION = "text-[10px] uppercase leading-none tracking-[0.2em] text-paper-dim";
const FLAME = "#FF6B35";
const title = (word: string) => word.charAt(0).toUpperCase() + word.slice(1);

// ---------- the meter

const GAP = 4;
/** Each capsule is a tenth of the bar minus this much, so ten capsules and nine gaps fill it exactly. */
const SHRINK = (GAP * (TIERS.length - 1)) / TIERS.length;

/** How far `days` has got through each capsule. Capsule i is the climb to its
 *  milestone: day 0 to 1 for Begin, 1 to 3 for Commit, 180 to 365 for Legend. A
 *  full capsule is a milestone reached. */
function fills(days: number): number[] {
  return TIERS.map((t, i) => {
    const from = i === 0 ? 0 : TIERS[i - 1].min;
    return Math.min(1, Math.max(0, (days - from) / (t.min - from)));
  });
}

/** Where `days` sits on the meter: the capsule it is in, and how far through it (0 to 1). */
function place(days: number): { i: number; f: number } {
  const f = fills(days);
  const i = f.findIndex((x) => x < 1);
  return i === -1 ? { i: TIERS.length - 1, f: 1 } : { i, f: f[i] };
}

const Meter = memo(function Meter({ days, best, live, dim }: { days: number; best: number; live: boolean; dim: boolean }) {
  const target = fills(days);
  // Starts empty and fills on the next frame, so the capsules light one after
  // another when the card appears and glide on when the count changes.
  const [shown, setShown] = useState<number[]>(() => target.map(() => 0));
  const sig = target.join(",");
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(sig.split(",").map(Number)));
    return () => cancelAnimationFrame(id);
  }, [sig]);

  const here = place(days);
  const flag = best > days ? place(best) : null;

  return (
    <div className="relative pt-2" style={{ opacity: dim ? 0.45 : 1 }} role="img" aria-label="Streak meter">
      <div className="flex" style={{ gap: GAP }}>
        {TIERS.map((t, i) => (
          <span key={t.name} className="relative h-2.5 min-w-0 flex-1 rounded-full bg-ember-line">
            <span
              className="absolute inset-y-0 left-0 rounded-full"
              style={{
                width: `${shown[i] * 100}%`,
                backgroundImage: t.css,
                backgroundRepeat: "no-repeat",
                // The colours stay anchored to the whole capsule while it fills.
                backgroundSize: `${target[i] > 0 ? 100 / target[i] : 100}% 100%`,
                transition: "width 0.9s cubic-bezier(0.22, 1, 0.36, 1)",
                transitionDelay: `${i * 70}ms`,
              }}
            >
              {live && i === here.i && (
                <span aria-hidden className="absolute -right-1 top-1/2 flex h-2 w-2 -translate-y-1/2">
                  <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: t.solid }} />
                  <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: "#F2ECE3", boxShadow: `0 0 8px ${t.solid}` }} />
                </span>
              )}
            </span>
          </span>
        ))}
      </div>
      {flag && (
        <span
          aria-hidden
          title="Best streak"
          className="absolute top-0 h-5 w-0.5 -translate-x-1/2 rounded-full bg-paper"
          style={{ left: `calc(${(flag.i + flag.f) * 10}% + ${(flag.i * (GAP - SHRINK) - flag.f * SHRINK).toFixed(2)}px)` }}
        >
          <span className="absolute -top-0.5 left-1/2 h-1.5 w-1.5 -translate-x-1/2 rounded-full bg-paper" />
        </span>
      )}
    </div>
  );
});

// ---------- the pulse

const BEAT = 60;
const BEATS = 9;
const WIDE = BEAT * BEATS;
/** A heart monitor trace: nine beats side by side, so sliding it one beat to the left loops for ever. */
const BEATING = Array.from({ length: BEATS }, (_, k) => {
  const x = k * BEAT;
  return `H${x + 12} L${x + 16} 14 L${x + 20} 18 H${x + 26} L${x + 29} 5 L${x + 33} 31 L${x + 37} 18 H${x + 44} L${x + 48} 13 L${x + 52} 18 H${x + 60}`;
}).reduce((d, seg) => `${d} ${seg}`, "M0 18");
const FLAT = `M0 18 H${WIDE}`;
const FADE = "linear-gradient(90deg, transparent 0%, #000 22%, #000 78%, transparent 100%)";
const SLIDE = { x: [0, -BEAT] };
const STILL = { x: 0 };
const SLIDE_TIME = { duration: 1.9, ease: "linear", repeat: Infinity } as const;

const Pulse = memo(function Pulse({ color, live }: { color: string; live: boolean }) {
  const path = live ? BEATING : FLAT;
  return (
    <div aria-hidden className="relative h-9 min-w-0 flex-1 overflow-hidden" style={{ WebkitMaskImage: FADE, maskImage: FADE }}>
      <motion.div className="absolute left-0 top-0" animate={live ? SLIDE : STILL} transition={SLIDE_TIME}>
        <svg width={WIDE} height={36} viewBox={`0 0 ${WIDE} 36`} fill="none">
          <path d={path} stroke={color} strokeWidth={6} strokeLinecap="round" strokeLinejoin="round" opacity={0.2} />
          <path d={path} stroke={color} strokeWidth={2} strokeLinecap="round" strokeLinejoin="round" opacity={live ? 1 : 0.35} />
        </svg>
      </motion.div>
    </div>
  );
});

// ---------- the numbers

/** The big day count in the milestone's gradient. It counts up to its value, but
 *  writes each frame straight into the page instead of through React state. */
function Days({ value, paint, live, dim, none }: { value: number; paint: Paint; live: boolean; dim: boolean; none: boolean }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = prev.current;
    prev.current = value;
    if (from === value || reducedMotion()) {
      el.textContent = fmtNum(value);
      return;
    }
    const controls = animate(from, value, {
      duration: 0.9,
      ease: "easeOut",
      onUpdate: (v) => {
        el.textContent = fmtNum(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [value]);

  const digits = fmtNum(value).length;
  const size = digits <= 3 ? "text-5xl" : digits <= 5 ? "text-4xl" : "text-3xl";
  const plain = dim || none;
  // The number and its Day / Days label are one column on a single centre line.
  // The number's box is held at its final width (the font is monospaced, so
  // every character is exactly 1ch wide), so nothing shifts sideways while it
  // counts up.
  const numberBox: CSSProperties = plain ? { minWidth: `${digits}ch` } : { minWidth: `${digits}ch`, backgroundImage: paint.css };
  return (
    <div className="shrink-0 text-center">
      <p
        className={`font-mono ${size} font-bold leading-none tabular-nums ${plain ? "text-paper-dim" : "gradient-text"} ${
          paint.foil && !plain ? "sm-foil-slide" : ""
        } ${live ? "sm-flicker" : ""}`}
        style={numberBox}
        aria-label={none ? "No streak yet" : `${fmtNum(value)} ${dayWord(value)}`}
      >
        {none ? "—" : (
          <span ref={ref} aria-hidden>
            0
          </span>
        )}
      </p>
      {/* Letter-spacing is also added after the last letter, which would pull the
          label a hair to the left. The same amount of padding in front puts the
          letters themselves on the centre line, right under the number. */}
      <p className={`mt-2 pl-[0.2em] ${CAPTION}`}>{title(dayWord(value))}</p>
    </div>
  );
}

/** A percentage that counts up to its value. Frames go straight into the page. */
function Percent({ tenths }: { tenths: number }) {
  const ref = useRef<HTMLSpanElement>(null);
  const prev = useRef(0);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const from = prev.current;
    prev.current = tenths;
    if (from === tenths || reducedMotion()) {
      el.textContent = fmtPercent(tenths);
      return;
    }
    const controls = animate(from, tenths, {
      duration: 1.1,
      ease: "easeOut",
      onUpdate: (v) => {
        el.textContent = fmtPercent(Math.round(v));
      },
    });
    return () => controls.stop();
  }, [tenths]);
  return <span ref={ref}>0%</span>;
}

const Split = memo(function Split({ known, success, failed }: { known: boolean; success: number; failed: number }) {
  const bar = "mt-3 flex h-2.5 w-full gap-[3px] overflow-hidden rounded-full";
  if (!known) {
    return (
      <div>
        <div className="flex items-end justify-between gap-3 font-mono text-2xl font-bold leading-none text-paper-dim">
          <div>
            <p>—</p>
            <p className={`mt-1.5 font-sans font-normal ${CAPTION}`}>Success</p>
          </div>
          <div className="text-right">
            <p>—</p>
            <p className={`mt-1.5 font-sans font-normal ${CAPTION}`}>Failed</p>
          </div>
        </div>
        <div className={`${bar} bg-ember-line/60`} />
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-end justify-between gap-3">
        <div>
          <p className="gradient-text font-mono text-2xl font-bold leading-none tabular-nums" style={{ backgroundImage: SUCCEEDED_PAINT.css }}>
            <Percent tenths={success} />
          </p>
          <p className={`mt-1.5 ${CAPTION}`}>Success</p>
        </div>
        <div className="text-right">
          <p className="font-mono text-2xl font-bold leading-none tabular-nums" style={{ color: FAILED_PAINT.solid }}>
            <Percent tenths={failed} />
          </p>
          <p className={`mt-1.5 ${CAPTION}`}>Failed</p>
        </div>
      </div>
      {/* Each piece is as wide as its share: the two flex numbers are the very tenths printed above. */}
      <div role="img" aria-label={`${fmtPercent(success)} success, ${fmtPercent(failed)} failed`} className={bar}>
        {success > 0 && (
          <span className="sm-grow relative min-w-[6px] overflow-hidden rounded-full" style={{ flex: `${success} 1 0%`, background: SUCCEEDED_PAINT.css }}>
            <motion.span
              aria-hidden
              className="absolute inset-y-0 w-1/3"
              style={{ background: "linear-gradient(90deg, transparent, rgba(255,255,255,0.4), transparent)" }}
              initial={{ x: "-120%" }}
              animate={{ x: "420%" }}
              transition={{ duration: 1.6, ease: "easeInOut", repeat: Infinity, repeatDelay: 3.4, delay: 1.4 }}
            />
          </span>
        )}
        {failed > 0 && (
          <span className="sm-grow min-w-[6px] rounded-full" style={{ flex: `${failed} 1 0%`, background: FAILED_PAINT.css, animationDelay: "90ms" }} />
        )}
      </div>
    </div>
  );
});

// ---------- the card

function LiveDot({ color }: { color: string }) {
  return (
    <span aria-hidden className="relative flex h-2 w-2 shrink-0">
      <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: color }} />
      <span className="relative inline-flex h-2 w-2 rounded-full" style={{ background: color }} />
    </span>
  );
}

export default function CleanStreakCard({ streaks, fails }: { streaks: StatStreak[]; fails: RecordFail[] }) {
  const minute = useMinute();
  const d = useDisplay();
  const nowMs = minute ? minute * 60_000 : now();
  const { clean, rate } = useMemo(() => buildRecord(streaks, fails, nowMs), [streaks, fails, nowMs]);

  const alive = clean.state === "counting";
  const paused = clean.state === "hold";
  const empty = clean.state === "empty";
  const failedBefore = clean.lastFailedAt !== null;
  // The count wears the colour of its day; day 0 is the app's neutral grey.
  const paint: Paint = clean.days >= 1 ? getTier(clean.days) : ZERO_STATE;
  // The frame and the pulse: the same colour once it has days, flame orange on a fresh start, grey when not running.
  const look: Paint = alive ? (clean.days >= 1 ? paint : CHALLENGE_PAINT) : NEUTRAL_PAINT;
  const accent = alive && clean.days < 1 ? FLAME : look.solid;

  const gap = clean.best - clean.days;
  let progress: string;
  if (empty) progress = "Nothing yet";
  else if (paused) progress = "Nothing running";
  else if (clean.days < 1) progress = failedBefore ? "Fresh start" : "Just started";
  else if (clean.isBest) progress = "Longest streak yet";
  else progress = `${fmtNum(gap)} ${dayWord(gap)} to best`;

  const frame: CSSProperties = {
    border: "1px solid transparent",
    backgroundImage: `${CARD_BG}, ${look.css}`,
    backgroundOrigin: "padding-box, border-box",
    backgroundClip: "padding-box, border-box",
  };

  return (
    <section aria-label="Streak" className="sm-rise relative overflow-hidden rounded-2xl px-4 py-4" style={{ ...frame, animationDelay: "60ms" }}>
      <div aria-hidden className="pointer-events-none absolute inset-0" style={{ background: `radial-gradient(circle at 92% 0%, ${alive ? `${accent}26` : "transparent"}, transparent 55%)` }} />

      <div className="relative flex items-center justify-between gap-3">
        <p className="flex items-center gap-2 text-[11px] font-semibold uppercase leading-none tracking-[0.18em]" style={{ color: accent }}>
          {alive ? <LiveDot color={accent} /> : paused ? <Pause size={11} aria-hidden /> : <span aria-hidden className="h-2 w-2 rounded-full bg-ember-line" />}
          {alive ? "Alive" : paused ? "Paused" : "Not started"}
        </p>
        {!empty && (
          <p className="min-w-0 truncate text-[11px] leading-4 text-paper-dim">
            Last Failed <span className="ml-1 font-mono text-paper">{failedBefore ? d.date(clean.lastFailedAt as number) : "Never"}</span>
          </p>
        )}
      </div>

      <div className="relative mt-4 flex items-center gap-3">
        <Days value={clean.days} paint={paint} live={alive} dim={paused} none={empty} />
        <Pulse color={accent} live={alive} />
      </div>

      <div className="relative mt-3">
        <Meter days={clean.days} best={clean.best} live={alive} dim={!alive} />
      </div>

      <div className="relative mt-2 flex items-baseline justify-between gap-3 text-[11px] leading-4">
        <p className="min-w-0 truncate font-semibold" style={{ color: alive && clean.isBest ? accent : "#F2ECE3" }}>
          {progress}
        </p>
        <p className="shrink-0 text-paper-dim">
          Best streak{" "}
          <span className="ml-0.5 font-mono text-paper">{clean.best >= 1 ? `${fmtNum(clean.best)} ${dayWord(clean.best)}` : "—"}</span>
        </p>
      </div>

      <div className="relative mt-4 border-t border-ember-line pt-4">
        <Split known={rate.known} success={rate.success} failed={rate.failed} />
      </div>
    </section>
  );
}
