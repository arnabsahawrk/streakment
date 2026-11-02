import { daysOf, kindOf, reachedCap, type Kind } from "./streak";
import { FOIL_PAINT, getTier, makePaint, type Paint } from "./tiers";
import type { Streak } from "./types";

/** Everything the Archive screen decides about its list: what each card
 *  highlights, and how the list is filtered and sorted. All pure and tested;
 *  the screen only draws it. It always opens on All, newest first. */

export type ArchiveType = "all" | Kind;
export type ArchiveOutcome = "any" | "succeeded" | "failed" | "early" | "infinite";
export type ArchiveSort =
  | "recent"
  | "oldest"
  | "longest"
  | "shortest"
  | "name"
  | "succeededFirst"
  | "failedFirst"
  | "goalLong"
  | "goalShort"
  | "milestone"
  | "mostFailed";

export interface ArchivePrefs {
  type: ArchiveType;
  sort: ArchiveSort;
  outcome: ArchiveOutcome;
}

export const DEFAULT_PREFS: ArchivePrefs = { type: "all", sort: "recent", outcome: "any" };

export const TYPE_OPTIONS: { key: ArchiveType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "challenge", label: "Accept Challenge" },
  { key: "legend", label: "Become Legend" },
  { key: "infinite", label: "Infinite Streakment" },
];

export const OUTCOME_LABELS: Record<ArchiveOutcome, string> = {
  any: "Any outcome",
  succeeded: "Succeeded",
  failed: "Failed",
  early: "Archived early",
  infinite: "Continued as Infinite",
};

export const SORT_LABELS: Record<ArchiveSort, string> = {
  recent: "Newest first",
  oldest: "Oldest first",
  longest: "Longest run",
  shortest: "Shortest run",
  name: "Name A to Z",
  succeededFirst: "Succeeded first",
  failedFirst: "Failed first",
  goalLong: "Longest goal",
  goalShort: "Shortest goal",
  milestone: "Highest milestone",
  mostFailed: "Most failed",
};

const SORTS_FOR: Record<ArchiveType, ArchiveSort[]> = {
  all: ["recent", "oldest", "longest", "shortest", "name"],
  challenge: ["recent", "oldest", "succeededFirst", "failedFirst", "longest", "shortest", "goalLong", "goalShort", "name"],
  legend: ["recent", "oldest", "milestone", "longest", "shortest", "mostFailed", "name"],
  infinite: ["recent", "oldest", "longest", "shortest", "name"],
};

/** The sort choices that make sense for what is being looked at. */
export function sortOptionsFor(type: ArchiveType): { key: ArchiveSort; label: string }[] {
  return SORTS_FOR[type].map((key) => ({ key, label: SORT_LABELS[key] }));
}

/** The outcome chips that make sense for what is being looked at. */
export function outcomeOptionsFor(type: ArchiveType): ArchiveOutcome[] {
  switch (type) {
    case "challenge":
      return ["any", "succeeded", "failed"];
    case "legend":
      return ["any", "succeeded", "early", "infinite"];
    case "infinite":
      return ["any"];
    default:
      return ["any", "succeeded", "failed", "early", "infinite"];
  }
}

/** A choice that no longer exists for the new view falls back to the default. */
export function normalizePrefs(p: ArchivePrefs): ArchivePrefs {
  return {
    type: p.type,
    sort: SORTS_FOR[p.type].includes(p.sort) ? p.sort : "recent",
    outcome: outcomeOptionsFor(p.type).includes(p.outcome) ? p.outcome : "any",
  };
}

export const SUCCEEDED_PAINT: Paint = makePaint("#FFC233", "#FFC233", "#FF8A3D");
export const FAILED_PAINT: Paint = makePaint("#E5564F", "#F0877F", "#FF9A8F");

export interface Badge {
  label: string;
  paint: Paint;
}

/** The highlight on a card, so the story reads before any text does:
 *  - Accept Challenge: Succeeded or Failed.
 *  - Become Legend: Infinite if it went on as one, otherwise the highest
 *    milestone it reached (Day Zero ... Legend).
 *  - Infinite Streakment: Stopped. */
export function badgeOf(row: Streak): Badge {
  const kind = kindOf(row);
  if (kind === "challenge") {
    return reachedCap(row) ? { label: "Succeeded", paint: SUCCEEDED_PAINT } : { label: "Failed", paint: FAILED_PAINT };
  }
  if (kind === "infinite") return { label: "Stopped", paint: FOIL_PAINT };
  if (row.continued_as_infinite) return { label: "Infinite", paint: FOIL_PAINT };
  const tier = getTier(runDays(row));
  return { label: tier.name, paint: tier };
}

/** When it ended: archived, or (an Infinite) stopped. */
export function endedAtMs(row: Streak): number {
  return Date.parse(row.archived_at ?? row.stopped_at ?? row.created_at);
}

/** How far it got: a Legend's best run (never past 365), otherwise the run it had. */
export function runDays(row: Streak): number {
  const days = daysOf(row);
  return kindOf(row) === "legend" ? Math.max(row.max_streak, days) : days;
}

export function countByType(rows: Streak[]): Record<ArchiveType, number> {
  const out: Record<ArchiveType, number> = { all: rows.length, challenge: 0, legend: 0, infinite: 0 };
  for (const r of rows) out[kindOf(r)]++;
  return out;
}

function matchesOutcome(row: Streak, outcome: ArchiveOutcome): boolean {
  const kind = kindOf(row);
  switch (outcome) {
    case "any":
      return true;
    case "succeeded":
      return kind !== "infinite" && reachedCap(row);
    case "failed":
      return kind === "challenge" && !reachedCap(row);
    case "early":
      return kind === "legend" && !reachedCap(row);
    case "infinite":
      return kind === "legend" && !!row.continued_as_infinite;
  }
}

export interface ArchiveFilter {
  type: ArchiveType;
  outcome: ArchiveOutcome;
  query: string;
}

export function filterArchive(rows: Streak[], f: ArchiveFilter): Streak[] {
  const q = f.query.trim().toLowerCase();
  return rows.filter((r) => {
    if (f.type !== "all" && kindOf(r) !== f.type) return false;
    if (!matchesOutcome(r, f.outcome)) return false;
    if (!q) return true;
    return [r.name, r.why_note, r.archive_reason ?? ""].some((t) => t.toLowerCase().includes(q));
  });
}

export function sortArchive(rows: Streak[], sort: ArchiveSort): Streak[] {
  const recent = (a: Streak, b: Streak) => endedAtMs(b) - endedAtMs(a) || a.name.localeCompare(b.name);
  const win = (r: Streak) => (kindOf(r) !== "infinite" && reachedCap(r) ? 1 : 0);
  const by: Record<ArchiveSort, (a: Streak, b: Streak) => number> = {
    recent,
    oldest: (a, b) => endedAtMs(a) - endedAtMs(b) || a.name.localeCompare(b.name),
    longest: (a, b) => runDays(b) - runDays(a) || recent(a, b),
    shortest: (a, b) => runDays(a) - runDays(b) || recent(a, b),
    name: (a, b) => a.name.localeCompare(b.name, undefined, { sensitivity: "base" }) || recent(a, b),
    succeededFirst: (a, b) => win(b) - win(a) || recent(a, b),
    failedFirst: (a, b) => win(a) - win(b) || recent(a, b),
    goalLong: (a, b) => (b.goal_days ?? 0) - (a.goal_days ?? 0) || recent(a, b),
    goalShort: (a, b) => (a.goal_days ?? 0) - (b.goal_days ?? 0) || recent(a, b),
    milestone: (a, b) => getTier(runDays(b)).min - getTier(runDays(a)).min || runDays(b) - runDays(a) || recent(a, b),
    mostFailed: (a, b) => b.fail_count - a.fail_count || recent(a, b),
  };
  return [...rows].sort(by[sort]);
}
