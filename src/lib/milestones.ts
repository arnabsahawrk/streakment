import { LEGEND_MIN, TIERS, type Tier } from "./tiers";
import { DAY_MS, currentStreakDays, kindOf, type RuleRow } from "./streak";

/** The days the ten milestones start on: 1, 3, 7, 15, 21, 30, 60, 90, 180, 365. */
export const MILESTONE_DAYS: readonly number[] = TIERS.map((t) => t.min);

/** The highest milestone reached after `days` days (never past Legend), or
 *  null before day 1. "Has reached", not "is exactly on", so a day the cron
 *  missed can never lose an email. */
export function highestMilestone(days: number): Tier | null {
  let found: Tier | null = null;
  for (const t of TIERS) if (days >= t.min && t.min <= LEGEND_MIN) found = t;
  return found;
}

export interface PendingRow extends RuleRow {
  fail_count?: number | null;
  email_enabled?: boolean | null;
  /** When the row was made. An Infinite needs it: the year it already had
   *  when it was made is covered by its first email, not a yearly one. */
  created_at?: string | Date | null;
}

export interface PendingEmail {
  kind: "milestone" | "challenge_complete" | "infinite_year";
  /** The milestone's first day, the challenge length, or an Infinite's year
   *  mark (365 times the years it has run). */
  day: number;
  /** What the email ledger records. A Legend that failed and began again
   *  gets its milestones emailed again, so a later run adds "-r<fails>". An
   *  Infinite's marker is "y<years>". */
  marker: string;
}

/** The email ledger only allows three kinds (a CHECK in schema.sql), and an
 *  Infinite's yearly mark is its milestone, so it is logged as one. Its
 *  marker ("y2", "y3") can never meet a Legend's: it is another streakment. */
export function ledgerKind(kind: PendingEmail["kind"]): "milestone" | "challenge_complete" {
  return kind === "challenge_complete" ? "challenge_complete" : "milestone";
}

/** Full years an Infinite has counted: day 730 is 2. */
export const YEAR_DAYS = 365;

/** An Infinite emails once for every full year of its count, from the next
 *  one after it was made, until it is stopped: made on day 369 (year 1), its
 *  first yearly email is day 730. Like the milestones it is "has reached", so
 *  a day the cron missed loses nothing. */
function infiniteYear(s: PendingRow, asOf: string | Date | number): PendingEmail | null {
  if (s.stopped_at || !s.start_date || !s.created_at) return null;
  const years = Math.floor(currentStreakDays(s.start_date, asOf) / YEAR_DAYS);
  const born = Math.floor(currentStreakDays(s.start_date, s.created_at) / YEAR_DAYS);
  if (years <= born) return null;
  return { kind: "infinite_year", day: years * YEAR_DAYS, marker: `y${years}` };
}

/** Which email, if any, is due for this streakment right now. Pure, so the
 *  daily cron and the tests use the very same rule.
 *
 *  - Archived or paused: nothing.
 *  - Infinite: once for every full year it has counted, until it is stopped.
 *    It has no per-card mute (its row keeps email_enabled off), so only the
 *    global switch silences it.
 *  - Muted: nothing.
 *  - Challenge: once its goal is reached, `challenge_complete`.
 *  - Legend: the highest milestone reached, capped at 365. */
export function pendingEmail(
  s: PendingRow,
  asOf: string | Date | number = new Date(),
): PendingEmail | null {
  const kind = kindOf(s);
  if (s.archived || !s.start_date) return null;
  if (kind === "infinite") return infiniteYear(s, asOf);
  if (s.email_enabled === false) return null;

  const days = currentStreakDays(s.start_date, asOf);
  if (days < 1) return null;

  if (kind === "challenge") {
    const goal = s.goal_days as number;
    return days >= goal ? { kind: "challenge_complete", day: goal, marker: String(goal) } : null;
  }

  const tier = highestMilestone(days);
  if (!tier) return null;
  const run = s.fail_count ?? 0;
  return { kind: "milestone", day: tier.min, marker: run > 0 ? `${tier.min}-r${run}` : String(tier.min) };
}

/** The moment an Infinite's next year mark falls, for the card and the emails. */
export function nextYearMs(startMs: number, days: number): number {
  return startMs + (Math.floor(days / YEAR_DAYS) + 1) * YEAR_DAYS * DAY_MS;
}
