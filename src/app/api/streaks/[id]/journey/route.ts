import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { isUnlocked } from "@/lib/session";
import { failure, isId, locked, serverError } from "@/lib/api";
import { JOURNEY_PAGE } from "@/lib/journal";
import { kindOf } from "@/lib/streak";
import { isMissingTable } from "@/lib/webauthn";

export const dynamic = "force-dynamic";

/** What the Journey opens with: the streakment, and for each list its first page and
 *  how many there are in all. The next pages come from /fails and /journal.
 *
 *  A Challenge fails once and ends, so it has no failed history and gets no `fails`.
 *  An Infinite has no journey at all. If the journal table isn't there yet (its SQL
 *  hasn't been run) that only costs the journal: everything else still loads. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!(await isUnlocked())) return locked();
  const { id } = await params;
  if (!isId(id)) return failure("Not found.", 404);

  try {
    const [streak] = await sql`select * from streaks where id = ${id}`;
    if (!streak) return failure("Not found.", 404);
    const kind = kindOf(streak);
    if (kind === "infinite") return failure("An Infinite streakment has no journey.", 403);

    let fails = null;
    if (kind === "legend") {
      const items = await sql`
        select id, streak_reached, note, run_start, failed_at from fail_log
        where streak_id = ${id} order by failed_at desc, id desc limit ${JOURNEY_PAGE}
      `;
      const [count] = await sql`select count(*)::int as n from fail_log where streak_id = ${id}`;
      fails = { items, total: count.n };
    }

    let journal = null;
    let journalMissing = false;
    try {
      const items = await sql`
        select id, body, created_at from journal
        where streak_id = ${id} order by created_at desc, id desc limit ${JOURNEY_PAGE}
      `;
      const [count] = await sql`select count(*)::int as n from journal where streak_id = ${id}`;
      journal = { items, total: count.n };
    } catch (e) {
      if (!isMissingTable(e)) throw e;
      journalMissing = true;
    }

    return NextResponse.json({ streak, fails, journal, journal_missing: journalMissing });
  } catch (e) {
    return serverError("load that", e);
  }
}
