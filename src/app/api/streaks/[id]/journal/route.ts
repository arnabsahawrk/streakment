import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUnlocked } from "@/lib/session";
import { failure, isId, locked, serverError } from "@/lib/api";
import { checkEntry, pageParams } from "@/lib/journal";
import { kindOf } from "@/lib/streak";
import { isMissingTable } from "@/lib/webauthn";

export const dynamic = "force-dynamic";

const MISSING = "The journal table is missing. Run section 6 of schema.sql in Neon.";

/** A page of the journal, newest first, and how many notes there are in all:
 *  `?offset=` and `?limit=`. Only an Accept Challenge or a Become Legend has one. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isUnlocked())) return locked();
  const { id } = await params;
  if (!isId(id)) return failure("Not found.", 404);
  const { offset, limit } = pageParams(new URL(req.url).searchParams);

  try {
    const [streak] = await sql`select type, goal_days from streaks where id = ${id}`;
    if (!streak) return failure("Not found.", 404);
    if (kindOf(streak) === "infinite") return failure("An Infinite streakment has no journal.", 403);

    const items = await sql`
      select id, body, created_at from journal
      where streak_id = ${id} order by created_at desc, id desc limit ${limit} offset ${offset}
    `;
    const [count] = await sql`select count(*)::int as n from journal where streak_id = ${id}`;
    return NextResponse.json({ items, total: count.n });
  } catch (e) {
    if (isMissingTable(e)) return failure(MISSING, 503);
    return serverError("load that", e);
  }
}

/** Adds a note. Written once: there is no way to edit or delete it afterwards, and
 *  it is saved with the moment it was written. It is one guarded INSERT, so a note
 *  can only be added to a streakment that is a Challenge or a Legend and is not
 *  archived (an archived one has ended: its journal is locked). A note over the
 *  word limit is refused, never cut short. */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isUnlocked())) return locked();
  const { id } = await params;
  if (!isId(id)) return failure("Not found.", 404);

  const body = await req.json().catch(() => null);
  const checked = checkEntry(body?.body);
  if (!checked.ok) return failure(checked.error, 400);

  try {
    const [row] = await sql`
      insert into journal (streak_id, body)
      select id, ${checked.body}::text from streaks
      where id = ${id} and type in ('challenge', 'legend') and archived = false
      returning id, body, created_at
    `;
    if (!row) {
      const [cur] = await sql`select type, goal_days from streaks where id = ${id}`;
      if (!cur) return failure("Not found.", 404);
      if (kindOf(cur) === "infinite") return failure("An Infinite streakment has no journal.", 403);
      return failure("It's archived. Its journal is locked.", 409);
    }
    const [count] = await sql`select count(*)::int as n from journal where streak_id = ${id}`;
    return NextResponse.json({ item: row, total: count.n }, { status: 201 });
  } catch (e) {
    if (isMissingTable(e)) return failure(MISSING, 503);
    return serverError("save that note", e);
  }
}
