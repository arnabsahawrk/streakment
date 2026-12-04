import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUnlocked } from "@/lib/session";
import { LIMITS, clamp } from "@/lib/limits";
import { succeededSql, elapsedDaysSql } from "@/lib/sqlRules";
import { capOf } from "@/lib/streak";
import { lateFailDays } from "@/lib/lateFail";
import { failure, isId, locked, refusal, serverError } from "@/lib/api";

/** Failed. Every case is one atomic SQL statement whose WHERE holds every guard
 *  (and `for update` makes a double tap or a second tab wait, then find nothing
 *  left to do):
 *
 *  While it is running:
 *  - Become Legend: goes back to the beginning and waits, paused, until Begin. A
 *    note ("What happened?") is required. If the run lasted at least a day it
 *    counts (fail_count + 1) and is logged; a run under a day is just an
 *    accidental start.
 *  - Accept Challenge: do or die. Counts, is logged, and goes straight to the
 *    archive with the closing note (required). No restart.
 *
 *  After it has reached its goal / 365 and is not archived yet (`late: true`):
 *  the same two outcomes, for the times it failed but could not be marked before
 *  it succeeded. `days` is how many days it really lasted (0 up to the cap minus
 *  one; none given means the last day). It is written as if it had failed on that
 *  day, so the Failed, the days reached and the archive date all sit inside its
 *  run and nothing reads it as a success. No table changes.
 *
 *  Paused, archived or Infinite: refused. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isUnlocked())) return locked();
  const { id } = await params;
  if (!isId(id)) return failure("Not found.", 404);

  const body = await req.json().catch(() => ({}));
  const late = body?.late === true;

  try {
    const [cur] = await sql`select * from streaks where id = ${id}`;
    if (!cur) return failure("Not found.", 404);

    // A late Failed says which day it really failed on (the last one by default).
    let days = 0;
    if (late && (cur.type === "challenge" || cur.type === "legend")) {
      const checked = lateFailDays(capOf(cur) ?? 0, body?.days);
      if (!checked.ok) return failure(checked.error, 400);
      days = checked.days;
    }

    let row;
    if (cur.type === "challenge") {
      const note = clamp(body?.note, LIMITS.closingNote);
      if (!note) return failure("A closing note is required.", 400);
      row = late ? await failChallengeLate(id, note, days) : await failChallenge(id, note);
    } else if (cur.type === "legend") {
      const note = clamp(body?.note, LIMITS.failNote);
      if (!note) return failure("Write what happened. A note is required.", 400);
      row = late ? await failLegendLate(id, note, days) : await failLegend(id, note);
    }

    if (row) return NextResponse.json(row);
    const [now] = await sql`select * from streaks where id = ${id}`;
    const { status, message } = refusal(late ? "fail-late" : "fail", now);
    return failure(message, status);
  } catch (e) {
    return serverError("mark that failed", e);
  }
}

/** A running Challenge fails: archived now, counted and logged. */
async function failChallenge(id: string, note: string) {
  const [row] = await sql`
    with cur as (
      select id, start_date, ${elapsedDaysSql()} as days
      from streaks
      where id = ${id} and type = 'challenge' and archived = false
        and start_date is not null and not ${succeededSql()}
      for update
    ), upd as (
      update streaks s set
        fail_count = s.fail_count + 1,
        max_streak = greatest(s.max_streak, cur.days),
        archived = true,
        archived_at = now(),
        archive_reason = ${note}::text
      from cur
      where s.id = cur.id
      returning s.*
    ), logged as (
      insert into fail_log (streak_id, streak_reached, note, run_start)
      select cur.id, cur.days, ${note}::text, cur.start_date
      from cur join upd on upd.id = cur.id
    )
    select * from upd
  `;
  return row;
}

/** A running Legend fails: back to the beginning, paused, counted and logged
 *  when the run lasted at least a day. */
async function failLegend(id: string, note: string) {
  const [row] = await sql`
    with cur as (
      select id, start_date, ${elapsedDaysSql()} as days
      from streaks
      where id = ${id} and type = 'legend' and archived = false
        and start_date is not null and not ${succeededSql()}
      for update
    ), upd as (
      update streaks s set
        start_date = null,
        paused_at = now(),
        max_streak = greatest(s.max_streak, cur.days),
        fail_count = s.fail_count + (case when cur.days >= 1 then 1 else 0 end)
      from cur
      where s.id = cur.id
      returning s.*
    ), logged as (
      insert into fail_log (streak_id, streak_reached, note, run_start)
      select cur.id, cur.days, ${note}::text, cur.start_date
      from cur join upd on upd.id = cur.id
      where cur.days >= 1
    )
    select * from upd
  `;
  return row;
}

/** A Challenge that has already reached its goal is marked Failed: written as a
 *  Failed on day `days` of its run (archived and logged at that moment). */
async function failChallengeLate(id: string, note: string, days: number) {
  const [row] = await sql`
    with cur as (
      select id, start_date
      from streaks
      where id = ${id} and type = 'challenge' and archived = false
        and start_date is not null and ${succeededSql()}
      for update
    ), upd as (
      update streaks s set
        fail_count = s.fail_count + 1,
        max_streak = greatest(s.max_streak, ${days}::int),
        archived = true,
        archived_at = cur.start_date + ${days}::int * interval '24 hours',
        archive_reason = ${note}::text
      from cur
      where s.id = cur.id
      returning s.*
    ), logged as (
      insert into fail_log (streak_id, streak_reached, note, run_start, failed_at)
      select cur.id, ${days}::int, ${note}::text, cur.start_date,
             cur.start_date + ${days}::int * interval '24 hours'
      from cur join upd on upd.id = cur.id
    )
    select * from upd
  `;
  return row;
}

/** A Legend that has already reached 365 is marked Failed: back to the
 *  beginning and paused like any other Failed, written as a Failed on day
 *  `days` of its run (counted and logged when that is at least a day). */
async function failLegendLate(id: string, note: string, days: number) {
  const [row] = await sql`
    with cur as (
      select id, start_date
      from streaks
      where id = ${id} and type = 'legend' and archived = false
        and start_date is not null and ${succeededSql()}
      for update
    ), upd as (
      update streaks s set
        start_date = null,
        paused_at = now(),
        max_streak = greatest(s.max_streak, ${days}::int),
        fail_count = s.fail_count + (case when ${days}::int >= 1 then 1 else 0 end)
      from cur
      where s.id = cur.id
      returning s.*
    ), logged as (
      insert into fail_log (streak_id, streak_reached, note, run_start, failed_at)
      select cur.id, ${days}::int, ${note}::text, cur.start_date,
             cur.start_date + ${days}::int * interval '24 hours'
      from cur join upd on upd.id = cur.id
      where ${days}::int >= 1
    )
    select * from upd
  `;
  return row;
}
