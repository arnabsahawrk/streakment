import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUnlocked } from "@/lib/session";
import { LIMITS, clamp } from "@/lib/limits";
import { MAX_GOAL_DAYS } from "@/lib/streak";
import type { EmailStreak } from "@/lib/emailTemplate";
import { sendCreatedEmailAfterReply } from "@/lib/notify";
import { failure, locked, serverError } from "@/lib/api";

/** On the home screen: every layer (challenge, legend, infinite) that has not
 *  ended, oldest first. A stopped Infinite has ended, so it is not here: it is
 *  in the archive.
 *  `?archived=true`: everything that has ended, newest first: archived
 *  Challenges and Legends (each Legend marked when it went on as an Infinite
 *  streakment) and Infinite streakments that were stopped for good. */
export async function GET(req: Request) {
  if (!(await isUnlocked())) return locked();

  const archived = new URL(req.url).searchParams.get("archived") === "true";
  try {
    const rows = archived
      ? await sql`
          select s.*,
                 exists(select 1 from streaks i where i.infinite_from = s.id) as continued_as_infinite
          from streaks s
          where s.archived = true or s.stopped_at is not null
          order by coalesce(s.archived_at, s.stopped_at) desc
        `
      : await sql`select * from streaks where archived = false and stopped_at is null order by created_at asc`;
    return NextResponse.json(rows);
  } catch (e) {
    return serverError("load your streakments", e);
  }
}

/** Starts an Accept Challenge or a Become Legend. An Infinite streakment is
 *  never made here: only "Archive and Infinite" on a succeeded Legend makes one. */
export async function POST(req: Request) {
  if (!(await isUnlocked())) return locked();

  const body = await req.json().catch(() => null);
  const name = clamp(body?.name, LIMITS.name);
  const why = clamp(body?.why_note, LIMITS.why);
  const type = body?.type;

  if (type === "infinite") {
    return failure("An Infinite streakment can only be made from a Legend that has succeeded.", 400);
  }
  if (type !== "challenge" && type !== "legend") {
    return failure("Choose Accept Challenge or Become Legend.", 400);
  }
  if (!name) return failure("Name is required.", 400);
  if (!why) return failure("Why is required.", 400);

  let goalDays: number | null = null;
  if (type === "challenge") {
    const n = Number(body?.goal_days);
    if (!Number.isInteger(n) || n < 1 || n > MAX_GOAL_DAYS) {
      return failure(`A challenge needs a whole number of days from 1 to ${MAX_GOAL_DAYS}.`, 400);
    }
    goalDays = n;
  }

  let row;
  try {
    [row] = await sql`
      insert into streaks (name, why_note, type, goal_days)
      values (${name}, ${why}, ${type}, ${goalDays})
      returning *
    `;
  } catch (e) {
    return serverError("save that", e);
  }

  // Its first email, a promise, goes out after the reply (best effort).
  sendCreatedEmailAfterReply(row as unknown as EmailStreak);

  return NextResponse.json(row, { status: 201 });
}
