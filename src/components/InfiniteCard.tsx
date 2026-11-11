"use client";

import { useDayClock, useDisplay } from "@/lib/clock";
import { elapsedLabel, fmtNum } from "@/lib/format";
import { YEAR_DAYS, nextYearMs } from "@/lib/milestones";
import { viewOf } from "@/lib/progress";
import { send } from "@/lib/request";
import { INFINITE_PAINT } from "@/lib/tiers";
import type { Streak } from "@/lib/types";
import { AnimatePresence } from "motion/react";
import { memo, useState } from "react";
import InfiniteOrbit from "./InfiniteOrbit";
import { StopDialog } from "./lazy";
import { NextDay } from "./LiveClock";
import Pill from "./Pill";
import StreakCounter from "./StreakCounter";

/** An Infinite streakment. It has no goal, so it has no ring to fill: its mark
 *  is a large ∞ in Infinite's own colour with two lights circling it for ever,
 *  and under it the count, in years and days too. Name, why, how long, one
 *  button: Stop. No milestones, no failed, no rename. Once a year it emails, on
 *  the day its count reaches another full year. Stop ends it for good: the card
 *  leaves this screen and the archive keeps its final count. */
function InfiniteCard({ streak, onStopped }: { streak: Streak; onStopped: (s: Streak) => void }) {
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const d = useDisplay();

  const clockNow = useDayClock(streak.start_date);
  const v = viewOf(streak, clockNow);
  const elapsed = elapsedLabel(v.days);
  // On day 369 it is in year 2, and the next year mark (2 years) is day 730.
  const year = Math.floor(v.days / YEAR_DAYS) + 1;
  const startMs = streak.start_date ? Date.parse(streak.start_date) : NaN;
  const nextAt = Number.isNaN(startMs) ? null : nextYearMs(startMs, v.days);

  async function stop() {
    setBusy(true);
    setErr(null);
    const r = await send<Streak>(`/api/streaks/${streak.id}/stop`, "POST");
    setBusy(false);
    if (!r.ok) {
      setErr(r.error);
      return;
    }
    setConfirm(false);
    onStopped(r.data);
  }

  return (
    <div
      className="relative overflow-hidden rounded-2xl px-4 pb-3 pt-4 sm:px-6"
      style={{
        border: "1px solid transparent",
        backgroundImage: `linear-gradient(#1C1815, #1C1815), ${INFINITE_PAINT.css}`,
        backgroundOrigin: "padding-box, border-box",
        backgroundClip: "padding-box, border-box",
      }}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(circle at 50% 26%, ${INFINITE_PAINT.glow}, transparent 62%), radial-gradient(circle at 100% 100%, #B72CD81F, transparent 52%)`,
        }}
      />

      <div className="relative flex items-center justify-between">
        <Pill paint={INFINITE_PAINT} over="#1C1815">
          Infinite
        </Pill>
        <span className="font-mono text-[11px] text-paper-dim">Year {fmtNum(year)}</span>
      </div>

      <div className="relative mt-4 flex flex-col items-center text-center">
        <h3 className="break-words px-2 text-lg font-semibold">{streak.name}</h3>
        <p className="mt-1 max-w-xs break-words text-xs text-paper-dim">{streak.why_note}</p>

        <InfiniteOrbit className="mt-4 h-auto max-w-full" />
        <div className="-mt-1">
          <StreakCounter value={v.days} caption={v.caption} paint={INFINITE_PAINT} live large />
        </div>

        {elapsed && <p className="mt-3 text-sm font-semibold text-paper">{elapsed}</p>}
        {streak.start_date && (
          <p className="mt-1.5 font-mono text-[11px] tabular-nums text-paper-dim/80">
            <NextDay start={streak.start_date} />
          </p>
        )}

        <button
          onClick={() => {
            setErr(null);
            setConfirm(true);
          }}
          className="press mt-5 rounded-full border border-ember-line bg-ash px-8 py-2 text-sm font-medium transition-colors hover:border-red-400/50 hover:text-red-400"
        >
          Stop
        </button>
      </div>

      <div className="relative mt-4 flex w-full items-center justify-between gap-3 border-t border-ember-line pt-2 pb-1 font-mono text-[11px] text-paper-dim">
        <span className="min-w-0 flex-1 truncate text-left">
          Since {streak.start_date ? d.date(streak.start_date) : "—"}
        </span>
        {nextAt !== null && (
          <span className="hidden shrink-0 min-[350px]:inline" title="The next year of its count">
            {fmtNum(year)} {year === 1 ? "year" : "years"} · {d.date(nextAt)}
          </span>
        )}
      </div>

      {err && !confirm && (
        <p role="alert" className="relative mt-2 text-center text-xs text-red-400">
          {err}
        </p>
      )}

      <AnimatePresence>
        {confirm && (
          <StopDialog key="stop" day={v.days} busy={busy} error={err} onCancel={() => setConfirm(false)} onConfirm={stop} />
        )}
      </AnimatePresence>
    </div>
  );
}

export default memo(InfiniteCard);
