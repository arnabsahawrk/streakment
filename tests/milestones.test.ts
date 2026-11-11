import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS } from "../src/lib/streak";
import { MILESTONE_DAYS, YEAR_DAYS, highestMilestone, ledgerKind, nextYearMs, pendingEmail } from "../src/lib/milestones";

const NOW = Date.UTC(2026, 9, 20, 12, 0, 0);
const started = (days: number, extraMs = 0) => new Date(NOW - days * DAY_MS - extraMs);

const legend = (days: number | null, extra = {}) => ({
  type: "legend",
  goal_days: null,
  start_date: days === null ? null : started(days),
  archived: false,
  email_enabled: true,
  fail_count: 0,
  ...extra,
});
const challenge = (goal: number, days: number, extra = {}) => ({
  type: "challenge",
  goal_days: goal,
  start_date: started(days),
  archived: false,
  email_enabled: true,
  fail_count: 0,
  ...extra,
});

test("the ten milestone days are unchanged", () => {
  assert.deepEqual([...MILESTONE_DAYS], [1, 3, 7, 15, 21, 30, 60, 90, 180, 365]);
});

test("highest milestone reached", () => {
  assert.equal(highestMilestone(0), null);
  assert.equal(highestMilestone(1)?.name, "Begin");
  assert.equal(highestMilestone(2)?.name, "Begin");
  assert.equal(highestMilestone(3)?.name, "Commit");
  assert.equal(highestMilestone(14)?.name, "Control");
  assert.equal(highestMilestone(15)?.name, "Discipline");
  assert.equal(highestMilestone(364)?.name, "Master");
  assert.equal(highestMilestone(365)?.name, "Legend");
  assert.equal(highestMilestone(5000)?.name, "Legend");
});

test("legend: the milestone reached, 'has reached' not 'is exactly on'", () => {
  assert.equal(pendingEmail(legend(0), NOW), null, "nothing under a day");
  assert.deepEqual(pendingEmail(legend(1), NOW), { kind: "milestone", day: 1, marker: "1" });
  assert.deepEqual(pendingEmail(legend(5), NOW), { kind: "milestone", day: 3, marker: "3" });
  // The cron missed days 7 to 20: it still sends the highest one reached.
  assert.deepEqual(pendingEmail(legend(20), NOW), { kind: "milestone", day: 15, marker: "15" });
  assert.deepEqual(pendingEmail(legend(365), NOW), { kind: "milestone", day: 365, marker: "365" });
});

test("legend: capped at 365, so a succeeded Legend stays on the Legend email", () => {
  assert.deepEqual(pendingEmail(legend(900), NOW), { kind: "milestone", day: 365, marker: "365" });
});

test("legend that failed and began again gets its milestones again (new marker per run)", () => {
  assert.deepEqual(pendingEmail(legend(7, { fail_count: 2 }), NOW), { kind: "milestone", day: 7, marker: "7-r2" });
  assert.deepEqual(pendingEmail(legend(1, { fail_count: 1 }), NOW), { kind: "milestone", day: 1, marker: "1-r1" });
});

test("challenge: silent until the goal, then one challenge_complete", () => {
  assert.equal(pendingEmail(challenge(21, 20), NOW), null);
  assert.deepEqual(pendingEmail(challenge(21, 21), NOW), { kind: "challenge_complete", day: 21, marker: "21" });
  assert.deepEqual(pendingEmail(challenge(21, 60), NOW), { kind: "challenge_complete", day: 21, marker: "21" }, "a missed day can't lose it");
  assert.equal(pendingEmail(challenge(21, 3), NOW), null, "no milestone emails on a challenge");
});

// An Infinite made from a Legend: it starts on the Legend's own start date, and is
// made `madeAfter` days into that count (369 when the Legend was archived on day 369).
const infinite = (days: number, madeAfter = 369, extra = {}) => ({
  type: "infinite",
  goal_days: null,
  start_date: started(days),
  created_at: new Date(started(days).getTime() + madeAfter * DAY_MS),
  archived: false,
  stopped_at: null,
  email_enabled: false, // the table keeps an Infinite's flag off: it has no per-card mute
  fail_count: 0,
  ...extra,
});

test("infinite: one email for each full year of its count, from the next one after it was made", () => {
  // Made on day 369 (it already had year 1): silent until day 730.
  assert.equal(pendingEmail(infinite(369), NOW), null, "the day it was made is the first email's, not a yearly one");
  assert.equal(pendingEmail(infinite(500), NOW), null);
  assert.equal(pendingEmail(infinite(729), NOW), null, "one day short of 2 years");
  assert.deepEqual(pendingEmail(infinite(730), NOW), { kind: "infinite_year", day: 730, marker: "y2" });
  assert.deepEqual(pendingEmail(infinite(1094), NOW), { kind: "infinite_year", day: 730, marker: "y2" }, "has reached: a missed day loses nothing");
  assert.deepEqual(pendingEmail(infinite(1095), NOW), { kind: "infinite_year", day: 1095, marker: "y3" });
  assert.deepEqual(pendingEmail(infinite(3650), NOW), { kind: "infinite_year", day: 3650, marker: "y10" }, "it never stops until it is stopped");
});

test("infinite: made later than a year mark, only the next year mark counts", () => {
  // Archived and made Infinite on day 800: year 2 (day 730) was already behind it.
  assert.equal(pendingEmail(infinite(800, 800), NOW), null);
  assert.equal(pendingEmail(infinite(1000, 800), NOW), null);
  assert.deepEqual(pendingEmail(infinite(1095, 800), NOW), { kind: "infinite_year", day: 1095, marker: "y3" });
  // Made exactly on a mark: that mark is covered by the first email.
  assert.equal(pendingEmail(infinite(730, 730), NOW), null);
  assert.equal(pendingEmail(infinite(1094, 730), NOW), null);
  assert.deepEqual(pendingEmail(infinite(1095, 730), NOW), { kind: "infinite_year", day: 1095, marker: "y3" });
});

test("infinite: nothing once it is stopped, and nothing without its made-at moment", () => {
  assert.equal(pendingEmail(infinite(800, 369, { stopped_at: new Date(NOW) }), NOW), null);
  const { created_at: _gone, ...noMadeAt } = infinite(800);
  void _gone;
  assert.equal(pendingEmail(noMadeAt, NOW), null, "never guesses");
  assert.equal(pendingEmail(infinite(800, 369, { start_date: null }), NOW), null);
  assert.equal(pendingEmail(infinite(800, 369, { archived: true }), NOW), null);
});

test("the ledger: a yearly mark is logged as a milestone, with its own marker", () => {
  assert.equal(ledgerKind("infinite_year"), "milestone");
  assert.equal(ledgerKind("milestone"), "milestone");
  assert.equal(ledgerKind("challenge_complete"), "challenge_complete");
  assert.equal(YEAR_DAYS, 365);
});

test("an Infinite's next year mark", () => {
  const start = NOW - 369 * DAY_MS;
  assert.equal(nextYearMs(start, 369), start + 730 * DAY_MS);
  assert.equal(nextYearMs(start, 730), start + 1095 * DAY_MS, "on a mark, the next one is a year on");
  assert.equal(nextYearMs(start, 364), start + 365 * DAY_MS);
});

test("never: paused, archived, or muted", () => {
  assert.equal(pendingEmail(legend(null), NOW), null);
  assert.equal(pendingEmail(legend(40, { archived: true }), NOW), null);
  assert.equal(pendingEmail(challenge(7, 9, { archived: true }), NOW), null);
  assert.equal(pendingEmail(legend(40, { email_enabled: false }), NOW), null);
  assert.equal(pendingEmail(challenge(7, 9, { email_enabled: false }), NOW), null);
});
