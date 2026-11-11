import { NextResponse } from "next/server";
import sql from "@/lib/db";
import { ledgerKind, pendingEmail } from "@/lib/milestones";
import { sendEmail } from "@/lib/email";
import { buildStreakEmail, type EmailStreak } from "@/lib/emailTemplate";
import { NOTIFY_EMAIL } from "@/lib/config";

export const maxDuration = 60;

/** After this long the run stops starting new emails and leaves the rest for
 *  tomorrow (what is due stays due), so a big backlog can never run into the
 *  platform's time limit halfway through a send. */
const BUDGET_MS = 45_000;

/**
 * Runs once a day (vercel.json). Day counts are worked out on read and
 * nothing happens at midnight on its own, so this is what turns "you reached
 * a milestone" into an email. Three layers, three rhythms:
 *
 * - Become Legend: one email at each of the ten milestones, the last being
 *   Legend at 365.
 * - Accept Challenge: silent until its goal, then exactly one email.
 * - Infinite: one email for every full year it has counted (day 730, 1,095,
 *   ...), until it is stopped. Stopped and paused ones are skipped.
 *
 * (The first email of each layer, its promise, is sent when it is made: from
 * the streaks route, and from the archive route for an Infinite.)
 *
 * What is due comes from `pendingEmail` (pure, unit-tested). It uses "has
 * reached", not "is exactly on", so a day the cron missed can't lose an
 * email. Every send is claimed in email_log first (unique on streak, kind
 * and marker), so a retry, an overlapping run or a manual trigger can never
 * send the same email twice. One streakment failing never stops the others.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const auth = req.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [settings] = await sql`select email_milestones, timezone from user_settings where singleton = true`;
  if (!settings?.email_milestones) {
    return NextResponse.json({ ok: true, considered: 0, sent: 0, skipped: 0, note: "notifications are off" });
  }

  // An Infinite row keeps email_enabled off (the table requires it), so it is
  // picked by its type and by not being stopped, not by that flag.
  const rows = await sql`
    select id, name, why_note, type, goal_days, start_date, max_streak, fail_count,
           email_enabled, archived, stopped_at, created_at
    from streaks
    where archived = false and start_date is not null
      and ((type in ('challenge', 'legend') and email_enabled = true)
           or (type = 'infinite' and stopped_at is null))
  `;

  const began = Date.now();
  let sent = 0;
  let skipped = 0;
  let failed = 0;
  let deferred = 0;

  for (const r of rows) {
    const due = pendingEmail(r);
    if (!due) continue;

    if (Date.now() - began > BUDGET_MS) {
      deferred++;
      continue;
    }

    try {
      // Build the email first: if anything is wrong with it, skip this one
      // rather than claiming a send that never happens.
      const mail = buildStreakEmail(due.kind, r as unknown as EmailStreak, due.day, settings.timezone);

      // Claim the send. If this conflicts, an earlier run already did it.
      const claim = await sql`
        insert into email_log (streak_id, kind, marker)
        values (${r.id}, ${ledgerKind(due.kind)}, ${due.marker})
        on conflict do nothing
        returning id
      `;
      if (claim.length === 0) {
        skipped++;
        continue;
      }

      const ok = await sendEmail({ to: NOTIFY_EMAIL, subject: mail.subject, html: mail.html, text: mail.text });
      if (ok) {
        sent++;
      } else {
        // Release the claim so tomorrow's run can retry a failed send.
        await sql`delete from email_log where id = ${claim[0].id}`;
        failed++;
      }
    } catch (e) {
      failed++;
      console.error("couldn't send email:", e instanceof Error ? e.message : "unknown error");
    }
  }

  return NextResponse.json({ ok: true, considered: rows.length, sent, skipped, failed, deferred });
}
