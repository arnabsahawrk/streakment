"use client";

import { now, useDisplay, useSecond } from "@/lib/clock";
import { buildRecord, fmtPercent, type RecordFail } from "@/lib/clean";
import { dayWord, fmtNum } from "@/lib/format";
import { reducedMotion } from "@/lib/motion";
import type { StatStreak } from "@/lib/stats";
import { DAY_MS } from "@/lib/streak";
import { FAILED_PAINT, NEUTRAL_PAINT, SUCCEEDED_PAINT, TIERS, ZERO_STATE, getTier, type Paint } from "@/lib/tiers";
import { fmtCountdown } from "@/lib/zone";
import { Pause, ShieldCheck } from "lucide-react";
import { animate, motion } from "motion/react";
import { memo, useEffect, useId, useRef, useState, type CSSProperties } from "react";
import StreakCounter from "./StreakCounter";

/** "Still standing": how long I have gone without a Failed, in a colour dial of
 *  ten capsules (one per milestone, hot crimson cooling to the Legend foil, so
 *  the longer I stand, the cooler and safer it looks), with my best marked on
 *  it, the stretches I have held, and the split between success and Failed.
 *  Everything it says is worked out in `@/lib/clean`; this only draws it.
 *
 *  It ticks once a second on its own, so the rest of the Stats screen never
 *  redraws. Nothing here is saved: it reads what Stats already loaded. */

const CARD_BG = "linear-gradient(160deg, #241E19 0%, #19150F 100%)";
const LABEL = "text-[10px] uppercase tracking-[0.18em] text-paper-dim";
const delay = (ms: number): CSSProperties => ({ animationDelay: `${ms}ms` });

// ---------- the dial

const SIZE = 200;
const MID = SIZE / 2;
const RADIUS = 86;
const STROKE = 9;
const CIRC = 2 * Math.PI * RADIUS;
/** Ten capsules of 25 degrees, one every 36, so a round-capped end never touches the next. */
const STEP = 36;
const SPREAD = 25;
const CAPSULE = (CIRC * SPREAD) / 360;
const rad = (deg: number) => (deg * Math.PI) / 180;
const capsuleStart = (i: number) => -90 + i * STEP + (STEP - SPREAD) / 2;

/** How far `days` has got through each capsule. Capsule i is the climb to its
 *  milestone: day 0 to 1 for Begin, 1 to 3 for Commit, 180 to 365 for Legend. A
 *  full capsule is a milestone reached. */
function fills(days: number): number[] {
  return TIERS.map((t, i) => {
    const from = i === 0 ? 0 : TIERS[i - 1].min;
    return Math.min(1, Math.max(0, (days - from) / (t.min - from)));
  });
}

/** Where `days` sits on the dial, as a screen angle in degrees. */
function angleAt(days: number): number {
  const f = fills(days);
  const open = f.findIndex((x) => x < 1);
  return open === -1 ? capsuleStart(TIERS.length - 1) + SPREAD : capsuleStart(open) + f[open] * SPREAD;
}

/** A point on the dial's track, as percentages of its box, so a plain HTML
 *  dot can sit on it. */
function onTrack(deg: number): CSSProperties {
  const k = (RADIUS / SIZE) * 100;
  return { left: `${50 + k * Math.cos(rad(deg))}%`, top: `${50 + k * Math.sin(rad(deg))}%` };
}

const Dial = memo(function Dial({
  days,
  best,
  live,
  held,
  paint,
  children,
}: {
  days: number;
  best: number;
  live: boolean;
  held: boolean;
  paint: Paint;
  children: React.ReactNode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  // Starts empty and fills on the next frame, so the capsules light one after
  // another when the card appears and glide on when the count changes.
  const target = fills(days);
  const [shown, setShown] = useState<number[]>(() => target.map(() => 0));
  const key = target.join(",");
  useEffect(() => {
    const id = requestAnimationFrame(() => setShown(key.split(",").map(Number)));
    return () => cancelAnimationFrame(id);
  }, [key]);

  // The capsules' gradient runs along the arc: from where it starts to where it ends.
  const endX = MID + RADIUS * Math.cos(rad(SPREAD));
  const endY = MID + RADIUS * Math.sin(rad(SPREAD));
  const head = angleAt(days);
  const showBest = best >= 1 && best > days;

  return (
    <div className="relative mx-auto" style={{ width: SIZE, height: SIZE, maxWidth: "100%" }}>
      {!held && (
        <div
          aria-hidden
          className="pointer-events-none absolute -inset-3 rounded-full"
          style={{ background: `radial-gradient(circle, ${paint.glow}, transparent 66%)` }}
        />
      )}
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} width="100%" height="100%" aria-hidden className="relative" style={{ opacity: held ? 0.5 : 1 }}>
        <defs>
          {TIERS.map((t, i) => (
            <linearGradient key={t.name} id={`${uid}-${i}`} gradientUnits="userSpaceOnUse" x1={MID + RADIUS} y1={MID} x2={endX} y2={endY}>
              {t.stops.map((st) => (
                <stop key={st.at} offset={`${st.at}%`} stopColor={st.color} />
              ))}
            </linearGradient>
          ))}
        </defs>
        {TIERS.map((t, i) => {
          const turn = `rotate(${capsuleStart(i)} ${MID} ${MID})`;
          return (
            <g key={t.name} transform={turn}>
              <circle cx={MID} cy={MID} r={RADIUS} fill="none" stroke="#2E2620" strokeWidth={STROKE} strokeLinecap="round" strokeDasharray={`${CAPSULE} ${CIRC}`} />
              {shown[i] > 0.001 && (
                <circle
                  cx={MID}
                  cy={MID}
                  r={RADIUS}
                  fill="none"
                  stroke={`url(#${uid}-${i})`}
                  strokeWidth={STROKE}
                  strokeLinecap="round"
                  strokeDasharray={`${CAPSULE} ${CIRC}`}
                  strokeDashoffset={CAPSULE * (1 - shown[i])}
                  style={{ transition: "stroke-dashoffset 0.9s cubic-bezier(0.22, 1, 0.36, 1)", transitionDelay: `${i * 70}ms` }}
                />
              )}
            </g>
          );
        })}
      </svg>

      {showBest && !held && (
        <span
          aria-hidden
          title="My best"
          className="absolute h-2.5 w-2.5 rounded-full"
          style={{ ...onTrack(angleAt(best)), margin: -5, background: "#14110E", border: "2px solid #F2ECE3", boxShadow: "0 0 8px #F2ECE388" }}
        />
      )}
      {live && (
        <span aria-hidden className="absolute flex h-3 w-3" style={{ ...onTrack(head), margin: -6 }}>
          <span className="absolute inline-flex h-full w-full animate-ping rounded-full opacity-60" style={{ background: paint.solid }} />
          <span className="relative inline-flex h-3 w-3 rounded-full" style={{ background: "#F2ECE3", boxShadow: `0 0 10px ${paint.solid}` }} />
        </span>
      )}

      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
    </div>
  );
});

// ---------- the stretches I have held

const RunBars = memo(
  function RunBars({ days }: { days: number[] }) {
    const top = Math.max(1, ...days);
    const last = days.length - 1;
    return (
      <div role="img" aria-label={`Stretches without a Failed, oldest to newest: ${days.map((n) => `${n} ${dayWord(n)}`).join(", ")}`}>
        <div className="flex h-12 items-end gap-1.5">
          {days.map((n, i) => {
            const paint = n >= 1 ? getTier(n) : NEUTRAL_PAINT;
            const now = i === last;
            return (
              <span
                key={i}
                title={`${n} ${dayWord(n)}`}
                className={`sm-growy block min-w-[6px] flex-1 rounded-t-md ${now ? "sm-flicker" : ""}`}
                style={{
                  height: `${Math.max(10, Math.round((n / top) * 100))}%`,
                  maxWidth: 26,
                  background: paint.css,
                  opacity: now ? 1 : 0.78,
                  boxShadow: now ? `0 0 12px ${paint.solid}66` : undefined,
                  ...delay(i * 60),
                }}
              />
            );
          })}
        </div>
      </div>
    );
  },
  (a, b) => a.days.length === b.days.length && a.days.every((n, i) => n === b.days[i]),
);

// ---------- the split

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
  if (!known) {
    return (
      <div>
        <p className={LABEL}>Success rate</p>
        <p className="mt-2 font-mono text-4xl font-bold leading-none text-paper-dim">—</p>
        <div className="mt-3 h-3 w-full rounded-full bg-ember-line/60" />
        <p className="mt-2 text-[11px] text-paper-dim">It fills in with the first milestone, finish or Failed.</p>
      </div>
    );
  }
  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div className="min-w-0">
          <p className={LABEL}>Success rate</p>
          <p className="gradient-text mt-2 font-mono text-4xl font-bold leading-none tabular-nums" style={{ backgroundImage: SUCCEEDED_PAINT.css }}>
            <Percent tenths={success} />
          </p>
        </div>
        <div className="shrink-0 text-right">
          <p className={LABEL}>Failed</p>
          <p className="mt-2 font-mono text-xl font-semibold leading-none tabular-nums" style={{ color: FAILED_PAINT.solid }}>
            <Percent tenths={failed} />
          </p>
        </div>
      </div>
      {/* Each piece is as wide as its share: the two flex numbers are the very tenths printed above. */}
      <div
        role="img"
        aria-label={`${fmtPercent(success)} success, ${fmtPercent(failed)} Failed`}
        className="mt-3 flex h-3 w-full gap-[3px] overflow-hidden rounded-full"
      >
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
          <span className="sm-grow min-w-[6px] rounded-full" style={{ flex: `${failed} 1 0%`, background: FAILED_PAINT.css, ...delay(90) }} />
        )}
      </div>
    </div>
  );
});

// ---------- the card

export default function CleanStreakCard({ streaks, fails }: { streaks: StatStreak[]; fails: RecordFail[] }) {
  const sec = useSecond();
  const d = useDisplay();
  const nowMs = sec ? sec * 1000 : now();
  const { clean, rate } = buildRecord(streaks, fails, nowMs);

  const counting = clean.state === "counting";
  const held = clean.state === "hold";
  const empty = clean.state === "empty";
  const failedBefore = clean.lastFailedAt !== null;
  // A held count keeps its colour but dims; day 0 is the app's neutral grey.
  const paint: Paint = clean.days >= 1 ? getTier(clean.days) : ZERO_STATE;
  const gap = clean.best - clean.days;

  let headline: string;
  let line: string;
  if (empty) {
    headline = "Nothing to hold yet.";
    line = "The count starts with my first streakment.";
  } else if (held) {
    headline = clean.days >= 1 ? `Held at ${fmtNum(clean.days)} ${dayWord(clean.days)}.` : "Ready for the next one.";
    line = "It counts again as soon as a streakment is running.";
  } else if (clean.days >= 1) {
    headline = clean.isBest ? "My longest stretch yet." : `${fmtNum(gap)} ${dayWord(gap)} to my best.`;
    line = `Next day in ${fmtCountdown(DAY_MS - clean.intoDayMs)}`;
  } else {
    headline = failedBefore ? "A fresh start." : "Day one is under way.";
    line = `Next day in ${fmtCountdown(DAY_MS - clean.intoDayMs)}`;
  }

  const frame: CSSProperties = {
    border: "1px solid transparent",
    backgroundImage: `${CARD_BG}, ${empty || held ? NEUTRAL_PAINT.css : paint.css}`,
    backgroundOrigin: "padding-box, border-box",
    backgroundClip: "padding-box, border-box",
  };
  const accent = empty || held ? NEUTRAL_PAINT.solid : paint.solid;
  const runs = clean.runs.map((r) => r.days).slice(-12);

  return (
    <section aria-label="Still standing" className="sm-rise relative overflow-hidden rounded-2xl p-5" style={{ ...frame, ...delay(60) }}>
      <div className="relative flex items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-2">
          <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full" style={{ background: `${accent}1F`, border: `1px solid ${accent}55` }}>
            <ShieldCheck size={14} aria-hidden style={{ color: accent }} />
          </span>
          <p className={LABEL}>Still standing</p>
        </div>
        {counting && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border px-2.5 py-1 text-[11px] font-medium" style={{ borderColor: `${accent}66`, color: accent, background: `${accent}14` }}>
            <span aria-hidden className="h-1.5 w-1.5 rounded-full" style={{ background: accent }} />
            Counting
          </span>
        )}
        {held && (
          <span className="inline-flex shrink-0 items-center gap-1.5 rounded-full border border-ember-line px-2.5 py-1 text-[11px] font-medium text-paper-dim">
            <Pause size={11} aria-hidden />
            On hold
          </span>
        )}
      </div>

      <div className="relative mt-4">
        <Dial days={clean.days} best={clean.best} live={counting} held={held || empty} paint={paint}>
          {empty ? (
            <div className="px-3 text-center">
              <p className="font-mono text-6xl font-bold leading-none text-paper-dim">—</p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.25em] text-paper-dim">Not started</p>
            </div>
          ) : held ? (
            <div className="px-3 text-center">
              <p className="font-mono text-6xl font-bold leading-none tabular-nums text-paper-dim">{fmtNum(clean.days)}</p>
              <p className="mt-2 text-[10px] uppercase tracking-[0.25em] text-paper-dim">On hold</p>
            </div>
          ) : (
            <StreakCounter value={clean.days} caption={`${dayWord(clean.days).toUpperCase()} STANDING`} paint={paint} live shimmer={paint.foil} />
          )}
        </Dial>
      </div>

      <div className="relative mt-4 text-center">
        <p className="text-sm font-bold text-paper">{headline}</p>
        <p className="mt-1.5 font-mono text-[11px] tabular-nums text-paper-dim/80">{line}</p>
      </div>

      {!empty && (
        <dl className="relative mt-4 grid grid-cols-2 gap-x-4 border-t border-ember-line pt-3 text-xs">
          <div>
            <dt className={LABEL}>Best</dt>
            <dd className="mt-1 font-mono text-sm tabular-nums">{clean.best >= 1 ? `${fmtNum(clean.best)} ${dayWord(clean.best)}` : "—"}</dd>
          </div>
          <div className="text-right">
            <dt className={LABEL}>{failedBefore ? "Since my last Failed" : "Since I began"}</dt>
            <dd className="mt-1 font-mono text-sm tabular-nums">{clean.since !== null ? d.date(clean.since) : "—"}</dd>
          </div>
        </dl>
      )}

      {runs.length >= 2 && (
        <div className="relative mt-4 border-t border-ember-line pt-3">
          <p className={`${LABEL} mb-2`}>Every stretch I held</p>
          <RunBars days={runs} />
        </div>
      )}

      <div className="relative mt-4 border-t border-ember-line pt-4">
        <Split known={rate.known} success={rate.success} failed={rate.failed} />
      </div>

      <p className="relative mt-4 text-[10px] leading-relaxed text-paper-dim/70">
        The count runs while a streakment is alive. A Failed, a stopped Infinite or an early archive starts it again. Milestones, finishes and Infinite starts are the successes.
      </p>
    </section>
  );
}
