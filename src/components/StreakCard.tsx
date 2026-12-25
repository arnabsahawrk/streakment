"use client";

import { celebrate, useVisitConfetti } from "@/lib/celebrate";
import { useDayClock, useDisplay } from "@/lib/clock";
import { lastDayOf } from "@/lib/lateFail";
import { viewOf } from "@/lib/progress";
import { send } from "@/lib/request";
import { currentStreakDays } from "@/lib/streak";
import { GOLD, TIERS } from "@/lib/tiers";
import type { ArchiveResult, Streak } from "@/lib/types";
import { Bell, BellOff, Flag, History, Pencil, Route } from "lucide-react";
import { AnimatePresence, motion } from "motion/react";
import { memo, useEffect, useRef, useState } from "react";
import {
  ArchiveEarlyDialog,
  ArchiveInfiniteDialog,
  FailChallengeDialog,
  FailLegendDialog,
  FailSucceededDialog,
  FinishDialog,
  JourneySheet,
  RenameDialog,
  RoadmapSheet,
} from "./lazy";
import { NextDay, PausedFor } from "./LiveClock";
import ProgressRing from "./ProgressRing";
import StreakCounter from "./StreakCounter";

type Busy = "fail" | "begin" | "archive" | "mute" | "rename" | null;
type DialogName = "fail" | "failLate" | "finish" | "infinite" | "early" | "rename" | null;

/** One Accept Challenge or Become Legend card, in every state: running,
 *  paused (Legend), succeeded (Challenge or Legend). Infinite has its own
 *  card. Everything it shows comes from `viewOf`, so it can't disagree with
 *  the rules the server enforces. */
function StreakCard({
  streak,
  onSaved,
  onArchived,
}: {
  streak: Streak;
  /** The streakment changed; here is its new state. */
  onSaved: (s: Streak) => void;
  /** It left the home screen (archived, or a failed Challenge). */
  onArchived: (r: ArchiveResult) => void;
}) {
  const [dialog, setDialog] = useState<DialogName>(null);
  const [roadmapOpen, setRoadmapOpen] = useState(false);
  const [journeyOpen, setJourneyOpen] = useState(false);
  const [busy, setBusy] = useState<Busy>(null);
  const [pulse, setPulse] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const d = useDisplay();

  // Moves forward exactly when this streakment's day count changes, so the
  // number flips on its own, even on a card left open overnight.
  const clockNow = useDayClock(streak.start_date);
  const v = viewOf(streak, clockNow);
  /** The real days since it began. A succeeded Legend shows 365 but may be
   *  well past it; "Archive and Infinite" continues from the real number. */
  const realDays = currentStreakDays(streak.start_date, clockNow);

  const cardRef = useRef<HTMLDivElement>(null);

  // A succeeded card celebrates every time it is seen (when the app opens, when
  // I come back to it, when it scrolls into view) until it is archived.
  useVisitConfetti(cardRef, v.isSucceeded, v.color, v.paint.foil);

  // A milestone reached while this card is on screen celebrates right away: only
  // the count going UP counts, never page load. (A card that has just succeeded
  // celebrates through the visit above.)
  const seen = useRef({ days: v.days, succeeded: v.isSucceeded });
  useEffect(() => {
    const before = seen.current;
    seen.current = { days: v.days, succeeded: v.isSucceeded };
    const onStep = v.kind === "challenge" ? v.days === v.goalDays : TIERS.some((t) => t.min === v.days);
    const justSucceeded = v.isSucceeded && !before.succeeded;
    if (!(v.days > before.days && onStep) && !justSucceeded) return;

    if (!v.isSucceeded) celebrate(cardRef.current, v.color, v.paint.foil);
    setPulse(true);
    const t = setTimeout(() => setPulse(false), 900);
    return () => clearTimeout(t);
  }, [v.days, v.isSucceeded, v.kind, v.goalDays, v.color, v.paint.foil]);

  function open(name: Exclude<DialogName, null>) {
    setErr(null);
    setDialog(name);
  }

  async function run<T>(label: Exclude<Busy, null>, url: string, method: "POST" | "PATCH", body?: unknown) {
    setBusy(label);
    setErr(null);
    const r = await send<T>(url, method, body);
    setBusy(null);
    if (!r.ok) setErr(r.error);
    return r.ok ? r.data : null;
  }

  // `late` comes only from a Failed after it has succeeded (see FailSucceededDialog).
  // `days` is how many days it really lasted and may be left out: the server then
  // records it on its last day.
  async function fail(note: string, late = false, days?: number) {
    const body = !late ? { note } : days === undefined ? { note, late: true } : { note, late: true, days };
    const row = await run<Streak>("fail", `/api/streaks/${streak.id}/fail`, "POST", body);
    if (!row) return;
    setDialog(null);
    // A failed Challenge goes straight to the archive; a Legend waits for Begin.
    if (row.archived) onArchived({ archived: row, infinite: null });
    else onSaved(row);
  }

  async function begin() {
    const row = await run<Streak>("begin", `/api/streaks/${streak.id}/start`, "POST");
    if (row) onSaved(row);
  }

  async function archive(reason: string, infinite: boolean) {
    const data = await run<ArchiveResult>(
      "archive",
      `/api/streaks/${streak.id}/archive`,
      "POST",
      infinite ? { reason, infinite: true } : { reason },
    );
    if (!data) return;
    setDialog(null);
    onArchived(data);
  }

  async function rename(name: string, why: string) {
    const row = await run<Streak>("rename", `/api/streaks/${streak.id}`, "PATCH", { name, why_note: why });
    if (!row) return;
    setDialog(null);
    onSaved(row);
  }

  async function toggleEmail() {
    const next = !streak.email_enabled;
    onSaved({ ...streak, email_enabled: next }); // instant; undone below if it fails
    setBusy("mute");
    setErr(null);
    const r = await send<Streak>(`/api/streaks/${streak.id}`, "PATCH", { email_enabled: next });
    setBusy(null);
    if (!r.ok) {
      onSaved({ ...streak, email_enabled: !next });
      setErr("Couldn't change that.");
    }
  }

  const liveLine = "mt-1.5 font-mono text-[11px] tabular-nums text-paper-dim/80";
  const mainButton = "press mt-5 rounded-full px-7 py-2 text-sm font-semibold text-ash disabled:opacity-40";
  // The buttons of a succeeded card: one column, all the same width and height
  // (the gold one carries a clear border too, so it is not 2px shorter than the rest).
  const stackButton = "press w-full rounded-full px-5 py-2.5 text-sm";
  const iconButton =
    "press flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-paper-dim hover:text-paper disabled:opacity-40 min-[380px]:h-10 min-[380px]:w-10";

  // A succeeded card gets a hairline border in its own gradient (the foil
  // drifts slowly); a running one a soft tint of its colour.
  const frame = v.isSucceeded
    ? {
        border: "1px solid transparent",
        backgroundImage: `linear-gradient(#1C1815, #1C1815), ${v.paint.css}`,
        backgroundOrigin: "padding-box, border-box",
        backgroundClip: "padding-box, border-box",
      }
    : { borderColor: v.days > 0 ? `${v.paint.solid}40` : "#2E2620" };

  return (
    <motion.div
      ref={cardRef}
      animate={pulse ? { scale: [1, 1.02, 1] } : { scale: 1 }}
      transition={{ duration: 0.7, ease: "easeOut" }}
      className={`relative overflow-hidden rounded-2xl px-4 pb-3 pt-6 sm:px-6 ${
        v.isSucceeded ? (v.paint.foil ? "sm-foil-border" : "") : "border bg-ash-raised"
      }`}
      style={frame}
    >
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0"
        style={{ background: `radial-gradient(circle at 50% 28%, ${v.paint.glow}, transparent 68%)` }}
      />

      {v.canRename && (
        <button
          onClick={() => open("rename")}
          aria-label="Rename (one time)"
          className="press absolute right-1 top-1 z-10 flex h-10 w-10 items-center justify-center rounded-full text-paper-dim/60 hover:text-paper"
        >
          <Pencil size={14} />
        </button>
      )}

      <div className="relative flex flex-col items-center text-center">
        <h3 className="break-words px-7 text-lg font-semibold">{streak.name}</h3>
        <p className="mt-1 max-w-xs break-words text-center text-xs text-paper-dim">{streak.why_note}</p>

        <div className="mt-5">
          <ProgressRing progress={v.progress} paint={v.paint}>
            {v.isPaused ? (
              <div className="px-3 text-center">
                <p className="font-mono text-6xl font-bold leading-none text-paper-dim">—</p>
                <p className="mt-2 text-[10px] uppercase tracking-[0.25em] text-paper-dim">{v.caption}</p>
              </div>
            ) : (
              <StreakCounter value={v.days} caption={v.caption} paint={v.paint} live={!v.isSucceeded} shimmer={v.paint.foil} />
            )}
          </ProgressRing>
        </div>

        {v.badge && (
          <span
            className="mt-3 inline-flex items-center rounded-full border px-3 py-0.5 text-[11px] font-semibold"
            style={{ color: v.color, borderColor: `${v.color}66`, background: v.paint.glow }}
          >
            {v.badge}
          </span>
        )}

        {v.line && <p className="mt-3 max-w-xs text-sm font-bold text-paper">{v.line}</p>}
        {v.detail && <p className="mt-1.5 max-w-xs text-xs text-paper-dim">{v.detail}</p>}

        {!v.isPaused && !v.isSucceeded && streak.start_date && (
          <p className={liveLine}>
            <NextDay start={streak.start_date} />
          </p>
        )}
        {v.isPaused && streak.paused_at && (
          <p className={liveLine}>
            <PausedFor since={streak.paused_at} />
          </p>
        )}

        {/* Running or paused: one button, as it always was. Succeeded: one tidy column,
            every button the same width and height, the ways out first and Failed
            last (the hardest one to hit by accident). */}
        <div
          className={
            v.isSucceeded
              ? "mt-5 flex w-full max-w-xs flex-col gap-2"
              : "flex flex-wrap items-center justify-center gap-x-2"
          }
        >
          {v.canBegin && (
            <button onClick={begin} disabled={busy === "begin"} className={`${mainButton} bg-flame`}>
              {busy === "begin" ? "Starting…" : "Begin"}
            </button>
          )}
          {v.canFinish && (
            <button onClick={() => open("finish")} className={`${stackButton} border border-transparent bg-gold font-semibold text-ash`}>
              Finish and Archive
            </button>
          )}
          {v.canArchiveInfinite && (
            <button
              onClick={() => open("infinite")}
              className={`${stackButton} border font-semibold text-paper`}
              style={{ borderColor: `${GOLD}99`, background: "#FFC2331A" }}
            >
              Archive and Infinite
            </button>
          )}
          {v.canFail && (
            <button
              onClick={() => open(v.isSucceeded ? "failLate" : "fail")}
              className={
                v.isSucceeded
                  ? `${stackButton} border border-ember-line bg-ash font-medium transition-colors hover:border-red-400/50 hover:text-red-400`
                  : "press mt-5 rounded-full border border-ember-line bg-ash px-6 py-2 text-sm font-medium transition-colors hover:border-red-400/50 hover:text-red-400"
              }
            >
              Failed
            </button>
          )}
        </div>

        {/* Footer: one row, never wrapping, the same on every device. */}
        <div className="mt-4 flex w-full items-center justify-between gap-2 border-t border-ember-line pt-1.5">
          <span className="min-w-0 flex-1 truncate text-left font-mono text-[12px] text-paper-dim">
            {v.isPaused || !streak.start_date ? "Paused" : d.date(streak.start_date)}
          </span>
          <div className="flex shrink-0 items-center">
            {v.canMute && (
              <button
                onClick={toggleEmail}
                disabled={busy === "mute"}
                aria-label={streak.email_enabled ? "Mute emails for this streakment" : "Unmute emails for this streakment"}
                className={iconButton}
              >
                {streak.email_enabled ? <Bell size={18} /> : <BellOff size={18} />}
              </button>
            )}
            <button onClick={() => setRoadmapOpen(true)} aria-label="Open roadmap" className={iconButton}>
              <Route size={18} />
            </button>
            {v.canJourney && (
              <button onClick={() => setJourneyOpen(true)} aria-label="Open journey" className={iconButton}>
                <History size={18} />
              </button>
            )}
            {v.canArchiveEarly && (
              <button onClick={() => open("early")} aria-label="Archive early" className={iconButton}>
                <Flag size={18} />
              </button>
            )}
          </div>
        </div>

        <AnimatePresence>
          {err && !dialog && (
            <motion.p
              key="err"
              role="alert"
              initial={{ opacity: 0, y: -4 }}
              animate={{ opacity: 1, y: 0 }}
              exit={{ opacity: 0 }}
              className="mt-2 text-xs text-red-400"
            >
              {err}
            </motion.p>
          )}
        </AnimatePresence>
      </div>

      <AnimatePresence>
        {dialog === "fail" &&
          (v.kind === "challenge" ? (
            <FailChallengeDialog
              key="fail"
              busy={busy === "fail"}
              error={err}
              onCancel={() => setDialog(null)}
              onConfirm={fail}
            />
          ) : (
            <FailLegendDialog
              key="fail"
              day={v.days}
              busy={busy === "fail"}
              error={err}
              onCancel={() => setDialog(null)}
              onConfirm={fail}
            />
          ))}
        {dialog === "failLate" && (
          <FailSucceededDialog
            key="failLate"
            kind={v.kind === "challenge" ? "challenge" : "legend"}
            name={streak.name}
            last={lastDayOf(v.cap ?? 365)}
            busy={busy === "fail"}
            error={err}
            onCancel={() => setDialog(null)}
            onConfirm={(note, days) => fail(note, true, days)}
          />
        )}
        {dialog === "finish" && (
          <FinishDialog
            key="finish"
            busy={busy === "archive"}
            error={err}
            onCancel={() => setDialog(null)}
            onConfirm={(reason) => archive(reason, false)}
          />
        )}
        {dialog === "infinite" && (
          <ArchiveInfiniteDialog
            key="infinite"
            day={realDays}
            busy={busy === "archive"}
            error={err}
            onCancel={() => setDialog(null)}
            onConfirm={(reason) => archive(reason, true)}
          />
        )}
        {dialog === "early" && (
          <ArchiveEarlyDialog
            key="early"
            busy={busy === "archive"}
            error={err}
            onCancel={() => setDialog(null)}
            onConfirm={(reason) => archive(reason, false)}
          />
        )}
        {dialog === "rename" && (
          <RenameDialog
            key="rename"
            name={streak.name}
            why={streak.why_note}
            busy={busy === "rename"}
            error={err}
            onCancel={() => setDialog(null)}
            onConfirm={rename}
          />
        )}
        {roadmapOpen && <RoadmapSheet key="roadmap" streakId={streak.id} onClose={() => setRoadmapOpen(false)} />}
        {journeyOpen && v.canJourney && <JourneySheet key="journey" streakId={streak.id} onClose={() => setJourneyOpen(false)} />}
      </AnimatePresence>
    </motion.div>
  );
}

export default memo(StreakCard);
