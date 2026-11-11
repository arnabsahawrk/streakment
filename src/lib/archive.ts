import { daysOf, kindOf, reachedCap, type Kind } from "./streak";
import { CHALLENGE_PAINT, FAILED_PAINT, FOIL_PAINT, INFINITE_PAINT, NEUTRAL_PAINT, SUCCEEDED_PAINT, getTier, type Paint } from "./tiers";
import type { Streak } from "./types";

/** Everything the Archive screen decides about its list: what each card
 *  highlights, and how the list is filtered and sorted. All pure and tested;
 *  the screen only draws it. It always opens on All, newest first. */

export type ArchiveType = "all" | Kind;
/** The outcome pills. With none picked there is no outcome filter at all. */
export type ArchiveOutcome = "succeeded" | "failed" | "infinite";
export type ArchiveSort = "recent" | "oldest" | "longest" | "shortest" | "mostFailed";

export interface ArchivePrefs {
  type: ArchiveType;
  sort: ArchiveSort;
  outcome: ArchiveOutcome | null;
}

export const DEFAULT_PREFS: ArchivePrefs = { type: "all", sort: "recent", outcome: null };

/** Cards drawn at a time. More come with "Show more", which only exists once
 *  the list is longer than this. */
export const ARCHIVE_PAGE = 20;

/** The filter, sort and search bar only appears once there is enough in the
 *  archive to need it. */
export const CONTROLS_FROM = 6;

export const TYPE_OPTIONS: { key: ArchiveType; label: string }[] = [
  { key: "all", label: "All" },
  { key: "challenge", label: "Accept Challenge" },
  { key: "legend", label: "Become Legend" },
  { key: "infinite", label: "Infinite Streakment" },
];

export const OUTCOME_LABELS: Record<ArchiveOutcome, string> = {
  succeeded: "Succeeded",
  failed: "Failed",
  infinite: "Infinite",
};

/** Each pill wears the colour of what it says. */
export const OUTCOME_PAINTS: Record<ArchiveOutcome, Paint> = {
  succeeded: SUCCEEDED_PAINT,
  failed: FAILED_PAINT,
  infinite: INFINITE_PAINT,
};

export const SORT_LABELS: Record<ArchiveSort, string> = {
  recent: "Newest",
  oldest: "Oldest",
  longest: "Longest",
  shortest: "Shortest",
  mostFailed: "Most failed",
};

const BASIC_SORTS: ArchiveSort[] = ["recent", "oldest", "longest", "shortest"];

const SORTS_FOR: Record<ArchiveType, ArchiveSort[]> = {
  all: BASIC_SORTS,
  challenge: BASIC_SORTS,
  legend: [...BASIC_SORTS, "mostFailed"],
  infinite: BASIC_SORTS,
};

/** The sort choices that make sense for what is being looked at. */
export function sortOptionsFor(type: ArchiveType): { key: ArchiveSort; label: string }[] {
  return SORTS_FOR[type].map((key) => ({ key, label: SORT_LABELS[key] }));
}

/** The outcome pills that make sense for what is being looked at. A stopped
 *  Infinite has no outcome to choose between, so it has none. */
export function outcomeOptionsFor(type: ArchiveType): ArchiveOutcome[] {
  switch (type) {
    case "challenge":
      return ["succeeded", "failed"];
    case "infinite":
      return [];
    default:
      return ["succeeded", "failed", "infinite"];
  }
}

/** A choice that no longer exists for the new view falls back to the default. */
export function normalizePrefs(p: ArchivePrefs): ArchivePrefs {
  return {
    type: p.type,
    sort: SORTS_FOR[p.type].includes(p.sort) ? p.sort : "recent",
    outcome: p.outcome && outcomeOptionsFor(p.type).includes(p.outcome) ? p.outcome : null,
  };
}

/** The colour each layer goes by: Accept Challenge in flame orange, Become
 *  Legend in the gold foil, Infinite in its own. */
export const LAYER_PAINTS: Record<Kind, Paint> = {
  challenge: CHALLENGE_PAINT,
  legend: FOIL_PAINT,
  infinite: INFINITE_PAINT,
};

export interface Badge {
  label: string;
  paint: Paint;
}

const SUCCEEDED_BADGE: Badge = { label: "Succeeded", paint: SUCCEEDED_PAINT };
const FAILED_BADGE: Badge = { label: "Failed", paint: FAILED_PAINT };
const INFINITE_BADGE: Badge = { label: "Infinite", paint: INFINITE_PAINT };

/** The pills on a card, so the story reads before any text does. Each takes
 *  the colour of what it names:
 *  - Accept Challenge: Succeeded or Failed.
 *  - Become Legend: the highest milestone it reached (Legend at 365), then
 *    Succeeded or Failed (a Legend archived early failed), then Infinite if
 *    it went on as one.
 *  - Infinite Streakment: Infinite, then Stopped. */
export function badgesOf(row: Streak): Badge[] {
  const kind = kindOf(row);
  if (kind === "infinite") return [INFINITE_BADGE, { label: "Stopped", paint: NEUTRAL_PAINT }];

  const outcome = reachedCap(row) ? SUCCEEDED_BADGE : FAILED_BADGE;
  if (kind === "challenge") return [outcome];

  const tier = getTier(runDays(row));
  const badges: Badge[] = [{ label: tier.name, paint: tier }, outcome];
  if (row.continued_as_infinite) badges.push(INFINITE_BADGE);
  return badges;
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

function matchesOutcome(row: Streak, outcome: ArchiveOutcome | null): boolean {
  if (!outcome) return true;
  const kind = kindOf(row);
  switch (outcome) {
    case "succeeded":
      return kind !== "infinite" && reachedCap(row);
    case "failed":
      // A failed Challenge, or a Legend archived before 365.
      return kind !== "infinite" && !reachedCap(row);
    case "infinite":
      // Only the Legends that went on as one: never the stopped Infinite cards.
      return kind === "legend" && !!row.continued_as_infinite;
  }
}

export interface ArchiveFilter {
  type: ArchiveType;
  outcome: ArchiveOutcome | null;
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
  const by: Record<ArchiveSort, (a: Streak, b: Streak) => number> = {
    recent,
    oldest: (a, b) => endedAtMs(a) - endedAtMs(b) || a.name.localeCompare(b.name),
    longest: (a, b) => runDays(b) - runDays(a) || recent(a, b),
    shortest: (a, b) => runDays(a) - runDays(b) || recent(a, b),
    mostFailed: (a, b) => b.fail_count - a.fail_count || recent(a, b),
  };
  return [...rows].sort(by[sort]);
}
