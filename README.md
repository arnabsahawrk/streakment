# STREAKMENT

**Keep the streakment alive.**

*Streakment* = **Streak** + **Commitment**. A private app that tracks the
promises I make to myself. One person, no accounts, no sign-up: an optional
passcode (and Touch ID / Face ID on top of it) stands between anyone else and
my data. Live at [streakment.vercel.app](https://streakment.vercel.app). It is
not indexed by search engines.

## The path

**Accept Challenge → Become Legend → Infinite Streakment**

1. **Accept Challenge.** Small and fixed: 1 to 365 days. It counts to its goal
   and stops. *Failed* is do or die: it ends, a closing note is required, and
   it goes to the archive. No restart. It can only fail once, so it has no
   failed count and no journey.
2. **Become Legend.** Exactly 365 days, through ten milestones: Begin (1),
   Commit (3), Control (7), Discipline (15), Consistent (21), Thrive (30),
   Strong (60), Dedicated (90), Master (180), Legend (365). It counts to 365
   and stops. *Failed* sends it back to the beginning, **paused until I tap
   Begin**, and each fail is counted and kept in its journey. Every Failed needs
   a note ("What happened?"). A Failed under one day isn't counted. A Legend can still be archived early, with a
   closing note.
3. **Infinite Streakment.** Made only by **Archive and Infinite** on a Legend
   that has succeeded, and it keeps counting from the real day (convert on
   day 369 and it starts at 369). It keeps the why it began with. No
   milestones, no Failed. It has no goal, so instead of a ring its card has an
   ∞ with two lights circling it for ever, the count, and its age in years and
   days. It can only be **stopped**, once: the count freezes for good and the
   card leaves the home screen for the archive.

An Accept Challenge that reaches its goal, or a Legend that reaches day 365,
has **succeeded**: it stops counting and offers **Finish and Archive** (a Legend
also offers **Archive and Infinite**) and still offers **Failed** (see below). A succeeded card throws confetti every time
it is seen (when the app opens, when I come back to it, when it scrolls into
view) until it is archived. The colours follow the risk of
breaking: hot crimson on day 1, cooling through orange, amber, lime, green,
teal and blue to violet, and a gold foil for Legend. Infinite has a colour
only it uses, an orchid magenta; Succeeded is green and Failed is red. Everything else the app
shows (days, succeeded, best, stats) is worked out from the start dates, so
there are no counters to drift and nothing has to run at midnight.

The **Archive** lists everything that has ended: archived Challenges and
Legends, and Infinite streakments that were stopped. Each card opens with its
pills, every one in the colour of what it says: a Challenge is *Succeeded* or
*Failed*; a Legend shows the highest milestone it reached (*Legend* at 365),
then *Succeeded* or *Failed* (a Legend archived early failed), then *Infinite*
if it went on as one; a stopped Infinite shows *Infinite* and *Stopped*. A
dropdown filters by type, a second one sorts (Newest, Oldest, Longest,
Shortest, and Most failed for Legends), the pills *Succeeded*, *Failed* and
*Infinite* narrow by outcome (tap again to let one go), and a box searches.

It is built to stay quick when it gets long: only a page of 20 cards is drawn
at a time and **Show more** appears only once there are more than that; the
filter, sort and search bar appears only once there are six or more cards; the
list is read once and kept for a minute, so reopening it costs no database
read. The home screen pages the same way (it only ever matters if a pile of
succeeded cards is left unarchived). Every archived Challenge and Legend has **The
journey →**, which opens its journal (and a Legend's failed history) read-only.

## Failed after it has succeeded

A streakment succeeds by the clock, so one I failed but could not open the app to
mark would read as succeeded. So **Failed stays on the card after it has
succeeded**, until it is archived. A succeeded Accept Challenge shows **Finish and
Archive** and **Failed**; a succeeded Become Legend shows **Finish and Archive**,
**Archive and Infinite** and **Failed**, in one column of equal buttons, Failed
last.

- **Days it really lasted (optional).** That Failed asks for a note, for the
  streakment's name and, if I know it, for how many days it really lasted (0 up
  to its goal minus one, 364 for a Legend). Left empty it is recorded on its last
  day, the latest it could have failed on, so it never claims the full goal. It is
  then written exactly as a normal Failed on that day would have been: the Failed, the days reached and the
  archive date all sit inside its run, so **no table changes** and every screen
  reads it like any other Failed. A Challenge goes to the Archive as *Failed: 5 of
  7 days* and counts under Failed, not Succeeded, in Stats, the Archive filters
  and the streak card. A Legend goes back to the beginning, paused until Begin,
  with the fail in its Journey, and its milestones stop at the day it reached
  (never *Legend*). A Legend marked at day 0 isn't counted, like any run under a
  day. (`src/lib/lateFail.ts`, `src/app/api/streaks/[id]/fail/route.ts`, tested in
  `tests/lateFail.test.ts`.)
- **Type the name.** The only place the app asks to type the streakment's name
  back: this **Failed**, on a streakment that has reached its succeeded date.
  Capital letters don't matter, and what a phone keyboard swaps in on its own
  (curly quotes, dashes) is accepted. Finish and Archive, Archive and Infinite, a
  normal Failed, Archive early, Stop and Rename never ask (`src/lib/confirm.ts`,
  guarded by `tests/confirm.test.ts`).
- The daily emails are not recalled: if its succeeded day has passed, the
  succeeded email may already have gone out.

## Journal and the Journey

A place to write what I am going through on an **Accept Challenge** or a **Become
Legend**: what pulls me, what I notice, what I am proud of. It lives in the
**History** button of the card (the Challenge card has one now too), in a sheet
called the Journey.

- **A Legend** gets two tabs, **Journal** and **Failed**, each with its count (a
  zero shows too). **A Challenge** fails once and ends, so it has no failed
  history: its sheet is the journal alone, with no tabs and no failed count.
- **The Journal tab** lists the notes, newest first, each with the date and time
  it was written. The box to write the next one is pinned under the list, so it is
  always in reach however long the journal gets. **The Failed tab** lists every
  time a Legend failed.
- **A note is final.** At most 500 words (counted, and a longer one is refused,
  never cut short). Once saved it can't be edited or deleted: the only routes are
  `GET` and `POST`. What is typed is kept in memory (never in storage) while the
  sheet is open and shut, so a stray tap outside doesn't lose a long note; saving
  clears it.
- **Who can write.** A running, paused or succeeded Challenge or Legend can. An
  archived one is read-only (and shows "Archived. The journal is locked."), and an
  Infinite has no journal.
- **Nothing loads whole.** The sheet opens with the first page of each list and
  its total; **Show more** asks the server for the next 20 and only exists once
  there is more than a page (`src/app/api/streaks/[id]/journey`, `/journal` and
  `/fails`, `src/lib/journal.ts`, tested in `tests/journal.test.ts`).
- **One new table.** `journal` (section 6 of `schema.sql`) changes nothing that
  already exists. Until it is created only the journal says so; the rest of the
  app, and the Failed tab, keep working.

## Streak card

A compact card at the top of **Stats** (below the streakment count, above the
path) that tracks how long I have gone without a **Failed**, with my best
streak and the success rate. It is worked out from the streakments and the
failed history the app already stores, so it needs no schema change
(`src/lib/clean.ts`, tested in `tests/clean.test.ts`; drawn by
`src/components/CleanStreakCard.tsx`). It only uses short words: **Alive** (a
streakment is running, so the days count), **Paused** (nothing is running, so
the count is held), **Not started**, **Last Failed**, **Best streak**,
**Success** and **Failed**.

- **A Failed** is a failed Challenge, a Legend that failed and went back to the
  beginning (a run under a day isn't one), a Legend archived early while it was
  running for a day or more, or an Infinite that was stopped. A Legend archived
  while paused is not a new Failed: its Failed was counted when it happened.
- **The count** runs only while a streakment is really running. Where several
  run together the time counts once. It is whole 24-hour blocks of that running
  time since the last Failed, and a Failed sends it back to 0. With nothing
  running (a new app, a paused Legend, everything archived) the count is
  **held**: not lost, not growing, and it picks up when something runs again.
- **The look.** A heartbeat line beats while alive and goes flat when paused.
  Under it a meter of ten capsules, one per milestone, in the milestone colours
  (hot crimson cooling to the Legend foil), with a white tick at my best streak.
- **The success rate** is shown as percentages only, to a tenth, and the two
  always add up to exactly 100. A success is a Challenge that reached its goal,
  each Legend milestone reached (once for every run that reached it) and each
  Legend that went on as an Infinite. A Failed is any of the four above.

## Emails

Four kinds, all to one address (`NOTIFY_EMAIL` in `src/lib/config.ts`), sent
through Brevo, each with a plain-text copy, in two voices:

- **The promise**, when a streakment **starts**: an Accept Challenge, a Become
  Legend, or an Infinite (made by Archive and Infinite). The only email that
  speaks in the first person: a short promise to myself, the road drawn under
  it (a Challenge's days in the colours it will wear, every Legend milestone,
  an Infinite's ten milestones passed and the ∞ ahead), and a quote.
- Only details and a quote, no greeting and no cheering: each Legend
  **milestone**, a Challenge that has **succeeded**, and an Infinite's
  **yearly mark**. An Infinite emails once for every full year of its count
  (day 730, 1,095, and so on) until it is stopped, on its own card in its own
  colour. Made on day 369 it is already in year 2, so its first yearly email is
  day 730.

Never for Failed or the archive. A global switch and a per-streakment mute are
in the app (an Infinite has no mute of its own: only the global switch silences
it). The daily job (`/api/cron/daily`, 03:00 UTC in `vercel.json`) sends what is
due, one streakment failing never stops the others, and it stops starting new
sends after 45 seconds and leaves the rest for tomorrow. A ledger table makes
sure the same email can never go out twice (an Infinite's yearly mark is logged
as a `milestone` with the marker `y2`, `y3`, ...; the table needs no change).
The quotes live in `src/lib/quotes.ts`.

## Setup

1. **Database.** Create a free [Neon](https://neon.tech) project and copy the
   pooled connection string.
2. **Schema.** In the Neon SQL editor, run `schema.sql` **once, in full**, on
   the new database. It is the whole schema (the app never changes tables
   itself) and is safe to run again. On a database that already exists, run it
   again (or just section 6, the journal) before deploying a version that has it.
3. **Environment variables** (Vercel → Settings → Environment Variables, or
   `.env.local` for local use; see `.env.example`):

   | Name | What |
   |---|---|
   | `DATABASE_URL` | Neon connection string |
   | `BREVO_API_KEY` | Brevo → SMTP & API → API keys |
   | `BREVO_SENDER_EMAIL` | a sender address validated in Brevo |
   | `BREVO_SENDER_NAME` | optional, defaults to "Streakment" |
   | `CRON_SECRET` | any long random string (Vercel Cron sends it) |
   | `PASSCODE_KEY` | any long random string. **Set it once and never change it** after a passcode exists, or that passcode can't be read again |

4. **Deploy.** Import the repo on Vercel and deploy (Hobby is enough; the
   daily cron is already in `vercel.json`). Open the app and set a passcode in
   Settings if you want one.

Locally: `npm ci`, then `npm run dev`.

## Checks

`npm test` (unit tests: rules, view model, sorting, stats, quotes, dates,
colours, emails, the streak card, a late Failed, the name check, the journal), `npm run typecheck`, `npm run lint`, `npm run build`.

## Notes

- **Installable, not offline.** It has a web manifest, so it can be added to
  a home screen, but it needs a connection. The service worker in
  `public/sw.js` keeps no cache and only unregisters itself (older versions
  cached too eagerly).
- Built to run on an **iPhone 7 (Safari, iOS 15)** as well as Windows, Mac and
  Android, so the stack and CSS stay conservative (see `browserslist`).
- Stack: Next.js 15 (App Router), React 19, TypeScript, Tailwind 3, `motion`,
  Postgres (`postgres`), `@simplewebauthn/server`.
- Icons: edit `public/icons/icon.svg`, then `node scripts/make-icons.mjs`.
