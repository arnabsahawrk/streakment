import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUnlocked } from "@/lib/session";
import { failure, isId, locked, serverError } from "@/lib/api";
import { pageParams } from "@/lib/journal";
import { kindOf } from "@/lib/streak";

export const dynamic = "force-dynamic";

/** A page of a Become Legend's failed history, newest first, and how many there are
 *  in all: `?offset=` and `?limit=`. Only a Legend keeps one (a Challenge fails once
 *  and ends). */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isUnlocked())) return locked();
  const { id } = await params;
  if (!isId(id)) return failure("Not found.", 404);
  const { offset, limit } = pageParams(new URL(req.url).searchParams);

  try {
    const [streak] = await sql`select type, goal_days from streaks where id = ${id}`;
    if (!streak) return failure("Not found.", 404);
    if (kindOf(streak) !== "legend") return failure("Only a Become Legend keeps a failed history.", 404);

    const items = await sql`
      select id, streak_reached, note, run_start, failed_at from fail_log
      where streak_id = ${id} order by failed_at desc, id desc limit ${limit} offset ${offset}
    `;
    const [count] = await sql`select count(*)::int as n from fail_log where streak_id = ${id}`;
    return NextResponse.json({ items, total: count.n });
  } catch (e) {
    return serverError("load that", e);
  }
}
