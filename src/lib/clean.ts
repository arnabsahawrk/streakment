import { buildRuns, tierShelf, type StatFail, type StatStreak } from "./stats";
import { DAY_MS, LEGEND_DAYS, currentStreakDays, kindOf, reachedCap } from "./streak";

/** "Still standing": how long I have gone without a Failed, my best stretch,
 *  and how my results split between success and Failed. All of it is worked
 *  out from the streakments and the failed history the app already stores, so
 *  it costs the database nothing and needs no schema change. Pure and tested;
 *  the card only draws it.
 *
 *  A FAILED is any of these:
 *   - a Challenge that failed;
 *   - a Legend that failed and went back to the beginning (a run under a day
 *     isn't one: the app doesn't count it either);
 *   - a Legend archived early while it was running for at least a day;
 *   - an Infinite that was stopped.
 *  A Legend archived while paused is not a new Failed: its Failed was counted
 *  when it happened.
 *
 *  A SUCCESS (for the rate only) is any of these:
 *   - a Challenge that reached its goal;
 *   - each Legend milestone reached, once for every run that reached it;
 *   - each Infinite a Legend went on as.
 *
 *  THE COUNT runs only while something is alive. Every streakment has the
 *  stretch of time it was really running; where they overlap the time counts
 *  once. The streak is the whole 24-hour blocks of that running time since
 *  the last Failed, so two streakments side by side never count double.
 *  When nothing is running (a new app, a paused Legend, everything archived)
 *  the count is held: it is not lost and it does not grow. It picks up again
 *  the moment something runs. A Failed sends it back to 0, and the best is the
 *  longest stretch there has ever been. */

const ms = (iso: string) => Date.parse(iso);

/** A failed run as the stats read gives it. `run_start` is when the run that
 *  ended there began; an older answer may not carry it. */
export interface RecordFail extends StatFail {
  run_start?: string | null;
}

export type FailedKind = "challenge" | "legend" | "early" | "stopped";

export interface FailedEvent {
  /** When it happened, in ms. */
  at: number;
  kind: FailedKind;
  streakId: string;
}

/** Every Failed there has been, oldest first. */
export function failedEvents(streaks: StatStreak[], fails: RecordFail[], nowMs: number): FailedEvent[] {
  const out: FailedEvent[] = [];
  const legends = new Set<string>();

  for (const s of streaks) {
    const kind = kindOf(s);
    const endedAt = ms(s.archived_at ?? s.created_at);
    if (kind === "challenge") {
      // Do or die: a Challenge that is archived without reaching its goal failed.
      if (s.archived && !reachedCap(s, nowMs)) out.push({ at: endedAt, kind: "challenge", streakId: s.id });
    } else if (kind === "infinite") {
      if (s.stopped_at) out.push({ at: ms(s.stopped_at), kind: "stopped", streakId: s.id });
    } else {
      legends.add(s.id);
      const ranDays = s.start_date ? currentStreakDays(s.start_date, endedAt) : 0;
      if (s.archived && s.start_date && !reachedCap(s, nowMs) && ranDays >= 1) {
        out.push({ at: endedAt, kind: "early", streakId: s.id });
      }
    }
  }

  // A Legend's own failed runs come from the failed history (a Challenge's one
  // fail is already counted above, from the streakment itself).
  for (const f of fails) {
    if (legends.has(f.streak_id)) out.push({ at: ms(f.failed_at), kind: "legend", streakId: f.streak_id });
  }

  return out.filter((e) => Number.isFinite(e.at)).sort((a, b) => a.at - b.at);
}

interface Span {
  from: number;
  to: number;
  /** Still running at this moment. */
  open: boolean;
}

/** The stretches of time something was really running. */
function runningSpans(streaks: StatStreak[], fails: RecordFail[], nowMs: number): Span[] {
  const spans: Span[] = [];
  const add = (from: number, to: number, open: boolean) => {
    const end = Math.min(to, nowMs);
    if (Number.isFinite(from) && Number.isFinite(end) && end > from) spans.push({ from, to: end, open });
  };
  const legends = new Set<string>();

  for (const s of streaks) {
    const kind = kindOf(s);
    if (kind === "legend") legends.add(s.id);
    if (!s.start_date) continue; // a paused Legend is not running
    const from = ms(s.start_date);

    if (kind === "infinite") {
      add(from, s.stopped_at ? ms(s.stopped_at) : nowMs, !s.stopped_at);
      continue;
    }
    // A Challenge or Legend runs until it ends or reaches its cap, whichever is first.
    const cap = from + (kind === "challenge" ? (s.goal_days ?? 0) : LEGEND_DAYS) * DAY_MS;
    const stop = s.archived ? ms(s.archived_at ?? s.created_at) : nowMs;
    add(from, Math.min(stop, cap), !s.archived && nowMs < cap);
  }

  // A Legend's earlier runs, each from when it began to when it failed.
  for (const f of fails) {
    if (!legends.has(f.streak_id)) continue;
    const to = ms(f.failed_at);
    const from = f.run_start ? ms(f.run_start) : to - f.streak_reached * DAY_MS;
    add(from, to, false);
  }
  return spans;
}

/** `cover(t)` = how much running time there was before `t`, with overlaps
 *  counted once. Sorted, merged, with running totals, so each question is a
 *  binary search. */
function coverageOf(spans: Span[]): (t: number) => number {
  const sorted = spans.map((s): [number, number] => [s.from, s.to]).sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const [a, b] of sorted) {
    const last = merged[merged.length - 1];
    if (last && a <= last[1]) last[1] = Math.max(last[1], b);
    else merged.push([a, b]);
  }
  const before = [0];
  for (const [a, b] of merged) before.push(before[before.length - 1] + (b - a));

  return (t: number) => {
    let lo = 0;
    let hi = merged.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (merged[mid][1] <= t) lo = mid + 1;
      else hi = mid;
    }
    let total = before[lo]; // every stretch that ended by t
    if (lo < merged.length && merged[lo][0] < t) total += t - merged[lo][0]; // the one t falls inside
    return total;
  };
}

export type CleanState =
  /** No streakment has ever been made. */
  | "empty"
  /** Something is running, so the count is moving. */
  | "counting"
  /** Nothing is running right now: the count is held, not lost. */
  | "hold";

/** One stretch between two Faileds. */
export interface CleanRun {
  /** Whole days of running time in it. */
  days: number;
  /** When it began: the Failed before it, or the first moment anything ran. */
  from: number | null;
  /** The Failed that ended it. Null for the one still going. */
  to: number | null;
  current: boolean;
}

export interface CleanStreak {
  state: CleanState;
  /** Whole days of running time since the last Failed. */
  days: number;
  /** Running time into the day that is under way (0 up to 24 hours). */
  intoDayMs: number;
  /** The longest stretch there has been, this one included. */
  best: number;
  /** The stretch I am on is the longest so far. */
  isBest: boolean;
  /** When this stretch began: the last Failed, or the first moment anything ran. */
  since: number | null;
  lastFailedAt: number | null;
  /** Every stretch of a day or more, oldest first, and the one in progress. */
  runs: CleanRun[];
}

export function cleanStreak(streaks: StatStreak[], fails: RecordFail[], nowMs: number): CleanStreak {
  const events = failedEvents(streaks, fails, nowMs);
  const spans = runningSpans(streaks, fails, nowMs);
  const cover = coverageOf(spans);
  // A Failed stamped a moment ahead of this device's clock is held back to now.
  const cuts = events.map((e) => Math.min(e.at, nowMs));
  const firstRan = spans.length ? Math.min(...spans.map((s) => s.from)) : null;

  const runs: CleanRun[] = [];
  let best = 0;
  let liveNow = 0;
  for (let i = 0; i <= cuts.length; i++) {
    const lo = i === 0 ? 0 : cuts[i - 1];
    const hi = i === cuts.length ? nowMs : cuts[i];
    const live = Math.max(0, cover(hi) - cover(lo));
    const days = Math.floor(live / DAY_MS);
    const current = i === cuts.length;
    best = Math.max(best, days);
    if (current) liveNow = live;
    if (days >= 1 || current) runs.push({ days, from: i === 0 ? firstRan : lo, to: current ? null : hi, current });
  }

  const state: CleanState = streaks.length === 0 ? "empty" : spans.some((s) => s.open) ? "counting" : "hold";
  const days = Math.floor(liveNow / DAY_MS);
  const lastFailedAt = cuts.length ? cuts[cuts.length - 1] : null;

  return {
    state,
    days,
    intoDayMs: liveNow - days * DAY_MS,
    best,
    isBest: days >= 1 && days >= best,
    since: lastFailedAt ?? firstRan,
    lastFailedAt,
    runs: state === "empty" ? [] : runs,
  };
}

export interface Tally {
  success: number;
  failed: number;
}

/** Every success and every Failed there has been. The Faileds are the very
 *  ones the streak is cut by, so the two halves of the card can never
 *  disagree. */
export function tally(streaks: StatStreak[], fails: RecordFail[], nowMs: number): Tally {
  const won = streaks.filter((s) => kindOf(s) === "challenge" && reachedCap(s, nowMs)).length;
  const milestones = tierShelf(buildRuns(streaks, fails, nowMs)).reduce((sum, n) => sum + n, 0);
  const infinite = streaks.filter((s) => kindOf(s) === "infinite").length;
  return { success: won + milestones + infinite, failed: failedEvents(streaks, fails, nowMs).length };
}

export interface Rate {
  /** False until there is at least one success or Failed to weigh. */
  known: boolean;
  /** Tenths of a percent, 0 to 1000. The two always add up to exactly 1000. */
  success: number;
  failed: number;
}

/** The split, to a tenth of a percent. The success share is rounded half up
 *  using whole numbers only (no floating point), and the Failed share is what
 *  is left of 1000, so the two can never add up to 99.9 or 100.1. */
export function rateOf(t: Tally): Rate {
  const total = t.success + t.failed;
  if (total <= 0) return { known: false, success: 0, failed: 0 };
  const success = Math.floor((2000 * t.success + total) / (2 * total));
  return { known: true, success, failed: 1000 - success };
}

/** 875 -> "87.5%", 1000 -> "100%", 0 -> "0%". */
export function fmtPercent(tenths: number): string {
  const whole = Math.floor(tenths / 10);
  const tenth = tenths % 10;
  return tenth === 0 ? `${whole}%` : `${whole}.${tenth}%`;
}

export interface CleanRecord {
  clean: CleanStreak;
  rate: Rate;
}

export function buildRecord(streaks: StatStreak[], fails: RecordFail[], nowMs: number): CleanRecord {
  return { clean: cleanStreak(streaks, fails, nowMs), rate: rateOf(tally(streaks, fails, nowMs)) };
}
