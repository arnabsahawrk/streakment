import {
  capOf,
  daysOf,
  isSucceeded,
  isStopped,
  kindOf,
  reachedCap,
  type Kind,
  type RuleRow,
} from "./streak";
import {
  GOLD,
  INFINITE_PAINT,
  LEGEND_TIER,
  NEUTRAL,
  NEUTRAL_PAINT,
  ZERO_STATE,
  getTier,
  nextTier,
  type Paint,
  type Tier,
} from "./tiers";
import { dayWord, fmtNum } from "./format";

export { GOLD, NEUTRAL };
export { MAX_GOAL_DAYS } from "./streak";

export const PAUSED_LINE = "Never miss twice. Begin again.";
export const CHALLENGE_PRESETS = [3, 7, 21, 30];

/** What `viewOf` needs from a streakment (a database row or an API object). */
export interface ViewRow extends RuleRow {
  max_streak?: number | null;
  renamed?: boolean | null;
}

export interface StreakView {
  kind: Kind;
  isPaused: boolean;
  /** Reached its goal / 365 and not archived yet. */
  isSucceeded: boolean;
  /** An Infinite that was stopped for good. */
  isStopped: boolean;
  isArchived: boolean;
  /** The count to show: capped at the goal or 365, never past it. */
  days: number;
  cap: number | null;
  goalDays: number | null;
  /** `days` with thousands separators, or "—" while paused. */
  daysLabel: string;
  /** 0 to 1, for the ring. */
  progress: number;
  /** The milestone (or day colour) it is on. */
  tier: Tier;
  /** Legend only: the next milestone, null once at 365. */
  upNext: Tier | null;
  daysToNext: number | null;
  /** Challenge only: days left to the goal. */
  daysToGo: number | null;
  paint: Paint;
  /** The solid colour of `paint`. */
  color: string;
  /** The one short line under the count (empty once succeeded: the badge says it). */
  line: string;
  caption: string;
  /** "Best: 12 days · 3 days to Control" on a Legend. Empty otherwise. */
  detail: string;
  /** "Succeeded", "Legend" or "Stopped"; null otherwise. */
  badge: string | null;
  /** A Legend's best run (never more than 365). */
  best: number | null;
  /** Only the Legend foil shimmers. */
  shimmer: boolean;

  canRename: boolean;
  /** Running or succeeded, and not archived yet. After it has succeeded a Failed is
   *  still possible, for the times it failed but could not be marked before then. */
  canFail: boolean;
  canBegin: boolean;
  /** Succeeded: Finish and Archive. */
  canFinish: boolean;
  /** Succeeded Legend: Archive and Infinite. */
  canArchiveInfinite: boolean;
  /** Legend, not succeeded: the small flag. */
  canArchiveEarly: boolean;
  /** The Journey (the journal, and for a Legend its failed history): an Accept
   *  Challenge and a Become Legend have one, an Infinite never does. */
  canJourney: boolean;
  canStop: boolean;
  /** The mute-emails bell. */
  canMute: boolean;
}

const NO_ACTIONS = {
  canRename: false,
  canFail: false,
  canBegin: false,
  canFinish: false,
  canArchiveInfinite: false,
  canArchiveEarly: false,
  canJourney: false,
  canStop: false,
  canMute: false,
};

/** Single source of truth for how a streakment renders. The card, the
 *  roadmap, the archive and the stats all read from here so they cannot
 *  drift apart. */
export function viewOf(
  s: ViewRow,
  /** The moment to count to. Cards pass the live clock's moment so the day
   *  flips on time even if the device clock is a little off. */
  asOf: string | Date | number = new Date(),
): StreakView {
  const kind = kindOf(s);
  const cap = capOf(s);
  const archived = !!s.archived;
  const stopped = isStopped(s);
  const days = daysOf(s, asOf);
  const succeeded = isSucceeded(s, asOf);
  const paused = kind === "legend" && !archived && s.start_date == null;
  const best = Math.max(s.max_streak ?? 0, days);
  const common = {
    kind,
    isPaused: paused,
    isSucceeded: succeeded,
    isStopped: stopped,
    isArchived: archived,
    cap,
    goalDays: kind === "challenge" ? cap : null,
  };

  // ---- Infinite: a big count in its own colour. Nothing else.
  if (kind === "infinite") {
    return {
      ...common,
      days,
      daysLabel: fmtNum(days),
      progress: 1,
      tier: LEGEND_TIER,
      upNext: null,
      daysToNext: null,
      daysToGo: null,
      paint: INFINITE_PAINT,
      color: INFINITE_PAINT.solid,
      line: stopped ? "Stopped" : "Infinite",
      caption: dayWord(days).toUpperCase(),
      detail: "",
      badge: stopped ? "Stopped" : null,
      best: null,
      // Only the Legend foil shimmers; Infinite has its own light instead.
      shimmer: false,
      ...NO_ACTIONS,
      canStop: !stopped,
    };
  }

  const canRename = !archived && !s.renamed && !succeeded;
  const canMute = !archived;

  // ---- A Legend that failed: waiting for Begin.
  if (paused) {
    return {
      ...common,
      days: 0,
      daysLabel: "—",
      progress: 0,
      tier: ZERO_STATE,
      upNext: null,
      daysToNext: null,
      daysToGo: null,
      paint: NEUTRAL_PAINT,
      color: NEUTRAL,
      line: PAUSED_LINE,
      caption: "PAUSED",
      detail: best > 0 ? `Best: ${fmtNum(best)} ${dayWord(best)}` : "",
      badge: null,
      best,
      shimmer: false,
      ...NO_ACTIONS,
      canRename,
      canBegin: true,
      canArchiveEarly: true,
      canJourney: true,
      canMute,
    };
  }

  const tier = getTier(days);

  // ---- Accept Challenge: wears the colour of the day it is on.
  if (kind === "challenge") {
    const goal = cap as number;
    const toGo = Math.max(0, goal - days);
    return {
      ...common,
      days,
      daysLabel: fmtNum(days),
      progress: Math.min(1, days / goal),
      tier,
      upNext: null,
      daysToNext: null,
      daysToGo: succeeded ? 0 : toGo,
      paint: tier,
      color: tier.solid,
      // Said once: the badge carries "Succeeded", so the line goes quiet.
      line: succeeded ? "" : `${fmtNum(toGo)} ${dayWord(toGo)} to go`,
      caption: `OF ${fmtNum(goal)} ${dayWord(goal).toUpperCase()}`,
      detail: "",
      badge: succeeded ? "Succeeded" : null,
      best: null,
      shimmer: tier.foil && !archived,
      ...NO_ACTIONS,
      canRename,
      canFail: !archived,
      canFinish: succeeded,
      canJourney: true,
      canMute,
    };
  }

  // ---- Become Legend: ten milestones, then it stops at 365.
  const upNext = nextTier(days);
  const daysToNext = upNext ? upNext.min - days : null;
  // "Best: 12 days · 3 days to Control". A best of 0 says nothing, so it is left out.
  const detail = [
    best > 0 ? `Best: ${fmtNum(best)} ${dayWord(best)}` : "",
    upNext ? `${fmtNum(daysToNext as number)} ${dayWord(daysToNext as number)} to ${upNext.name}` : "",
  ]
    .filter(Boolean)
    .join(" · ");
  return {
    ...common,
    days,
    daysLabel: fmtNum(days),
    progress: upNext ? (days - tier.min) / (upNext.min - tier.min) : 1,
    tier,
    upNext,
    daysToNext,
    daysToGo: null,
    paint: tier,
    color: tier.solid,
    // Said once: a succeeded Legend's badge says "Legend", so the line and
    // the "Best" (it is the 365 already shown) go quiet.
    line: succeeded ? "" : tier.name,
    caption: dayWord(days).toUpperCase(),
    detail: succeeded ? "" : detail,
    badge: succeeded ? "Legend" : null,
    best,
    shimmer: tier.foil && !archived,
    ...NO_ACTIONS,
    canRename,
    canFail: !archived,
    canFinish: succeeded,
    canArchiveInfinite: succeeded,
    canArchiveEarly: !archived && !succeeded,
    canJourney: true,
    canMute,
  };
}

export interface Result {
  tone: "succeeded" | "failed" | "archived";
  text: string;
}

/** How an archived streakment ended, for the Archive. The numbers are the
 *  capped ones: never past the goal, never past 365. */
export function resultOf(s: ViewRow): Result {
  const kind = kindOf(s);
  const days = daysOf(s);
  if (kind === "infinite") return { tone: "archived", text: `Stopped at ${fmtNum(days)} ${dayWord(days)}` };
  if (kind === "challenge") {
    const goal = s.goal_days as number;
    return reachedCap(s)
      ? { tone: "succeeded", text: `Succeeded: ${fmtNum(goal)} of ${fmtNum(goal)} ${dayWord(goal)}` }
      : { tone: "failed", text: `Failed: ${fmtNum(days)} of ${fmtNum(goal)} ${dayWord(goal)}` };
  }
  if (reachedCap(s)) return { tone: "succeeded", text: "Succeeded: 365 of 365 days" };
  // A Legend ended before 365 days failed, however it ended.
  if (!s.start_date) return { tone: "failed", text: "Failed: archived while paused" };
  return { tone: "failed", text: `Failed: ${fmtNum(days)} of 365 days` };
}
