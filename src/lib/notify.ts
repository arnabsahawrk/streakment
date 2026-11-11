import { after } from "next/server";
import sql from "./db";
import { NOTIFY_EMAIL } from "./config";
import { sendEmail } from "./email";
import { buildStreakEmail, type EmailStreak } from "./emailTemplate";
import { currentStreakDays, kindOf } from "./streak";

/** The first email of a streakment, its promise: a new Challenge, a new Legend,
 *  or an Infinite made from a finished Legend. Best effort: the streakment
 *  exists either way, so a mail problem never fails the request that made it.
 *  Only the daily cron needs the claim-then-send dance (it retries); this fires
 *  exactly once, and its ledger row is written only after the send worked.
 *
 *  An Infinite has no per-card mute, so like its yearly emails its first one
 *  follows the global switch alone. */
export async function sendCreatedEmail(row: EmailStreak): Promise<void> {
  try {
    const [settings] = await sql`select email_milestones, timezone from user_settings where singleton = true`;
    if (!settings?.email_milestones) return;

    // An Infinite starts on the day its Legend had reached, so its first email says so.
    const day = kindOf(row) === "infinite" ? currentStreakDays(row.start_date) : 0;
    const mail = buildStreakEmail("created", row, day, settings.timezone);
    const ok = await sendEmail({ to: NOTIFY_EMAIL, subject: mail.subject, html: mail.html, text: mail.text });
    if (ok) {
      await sql`insert into email_log (streak_id, kind, marker) values (${row.id}, 'created', '0') on conflict do nothing`;
    }
  } catch (e) {
    console.error("creation email failed:", e instanceof Error ? e.message : "unknown error");
  }
}

/** Sends it once the reply has gone out, so tapping Start or Archive and
 *  Infinite never waits on a mail server. */
export function sendCreatedEmailAfterReply(row: EmailStreak): void {
  after(() => sendCreatedEmail(row));
}
