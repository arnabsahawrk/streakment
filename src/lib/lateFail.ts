/** A Failed tapped after a Challenge or Legend has already reached its goal (or
 *  365) is written as if it had failed inside its run: on a day from 0 up to the
 *  last one before it would have succeeded. Which day is for the owner to say;
 *  with no answer it is that last day.
 *
 *  Nothing else is special. The row is written exactly as a normal Failed on that
 *  day would have written it (the Failed at that moment, the days it reached, the
 *  archive date), so Stats, the Archive, the Journey and the streak card read it
 *  like any other Failed, and no table changes. */

/** The latest day a late Failed can be placed on: the cap minus one. */
export function lastDayOf(cap: number): number {
  return Math.max(0, cap - 1);
}

export type DaysCheck = { ok: true; days: number } | { ok: false; error: string };

/** Checks the "days it really lasted" answer. No answer means the last day. */
export function lateFailDays(cap: number, given: unknown): DaysCheck {
  const last = lastDayOf(cap);
  if (given === undefined || given === null || given === "") return { ok: true, days: last };
  const n =
    typeof given === "number" ? given : typeof given === "string" && /^\s*\d+\s*$/.test(given) ? Number(given) : NaN;
  if (!Number.isInteger(n) || n < 0 || n > last) {
    return { ok: false, error: `Days must be a whole number from 0 to ${last}.` };
  }
  return { ok: true, days: n };
}
