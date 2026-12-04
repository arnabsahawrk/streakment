import test from "node:test";
import assert from "node:assert/strict";
import { badgesOf, endedAtMs, filterArchive } from "../src/lib/archive";
import { buildRecord, cleanStreak, failedEvents, type RecordFail } from "../src/lib/clean";
import { lastDayOf, lateFailDays } from "../src/lib/lateFail";
import { resultOf, viewOf } from "../src/lib/progress";
import { buildRuns, buildStats, longestRun, overview, tierShelf } from "../src/lib/stats";
import { DAY_MS, isSucceeded, reachedCap } from "../src/lib/streak";
import type { Streak } from "../src/lib/types";

// A Failed tapped after a Challenge or Legend has reached its goal / 365 is written
// as a Failed on a day inside its run. These rows are exactly what the fail route
// writes, so the tests show how every screen reads them.

const NOW = Date.UTC(2026, 11, 2, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (days: number) => NOW - days * DAY_MS;
let n = 0;

function row(extra: Partial<Streak>): Streak {
  n++;
  return {
    id: `id-${n}`,
    name: `Item ${n}`,
    why_note: "A reason.",
    type: "challenge",
    goal_days: 7,
    start_date: iso(ago(10)),
    paused_at: null,
    max_streak: 0,
    fail_count: 0,
    renamed: false,
    archived: false,
    archived_at: null,
    archive_reason: null,
    stopped_at: null,
    infinite_from: null,
    email_enabled: true,
    created_at: iso(ago(10)),
    ...extra,
  };
}

/** A succeeded Challenge marked Failed after `days` days, as the route writes it. */
function failedLateChallenge(goal: number, days: number, startedAgo = goal + 3) {
  const start = ago(startedAgo);
  const at = start + days * DAY_MS;
  const s = row({
    type: "challenge",
    goal_days: goal,
    start_date: iso(start),
    created_at: iso(start),
    archived: true,
    archived_at: iso(at),
    archive_reason: "Slipped before the end.",
    fail_count: 1,
    max_streak: days,
  });
  const fail: RecordFail = { streak_id: s.id, streak_reached: days, run_start: iso(start), failed_at: iso(at) };
  return { s, fail, start, at };
}

/** A succeeded Legend marked Failed after `days` days: paused, one fail logged. */
function failedLateLegend(days: number, startedAgo = 368) {
  const start = ago(startedAgo);
  const at = start + days * DAY_MS;
  const s = row({
    type: "legend",
    goal_days: null,
    start_date: null,
    created_at: iso(start),
    paused_at: iso(NOW - DAY_MS),
    fail_count: days >= 1 ? 1 : 0,
    max_streak: days,
  });
  const fails: RecordFail[] =
    days >= 1 ? [{ streak_id: s.id, streak_reached: days, run_start: iso(start), failed_at: iso(at) }] : [];
  return { s, fails, start, at };
}

test("the last day a late Failed can be placed on is the cap minus one", () => {
  assert.equal(lastDayOf(7), 6);
  assert.equal(lastDayOf(365), 364);
  assert.equal(lastDayOf(1), 0);
  assert.equal(lastDayOf(0), 0, "never negative");
});

test("the days it really lasted: none given means the last day; anything outside 0 to the last day is refused", () => {
  for (const none of [undefined, null, ""]) assert.deepEqual(lateFailDays(7, none), { ok: true, days: 6 });
  assert.deepEqual(lateFailDays(365, undefined), { ok: true, days: 364 });
  assert.deepEqual(lateFailDays(1, undefined), { ok: true, days: 0 });
  assert.deepEqual(lateFailDays(7, 0), { ok: true, days: 0 });
  assert.deepEqual(lateFailDays(7, 5), { ok: true, days: 5 });
  assert.deepEqual(lateFailDays(7, 6), { ok: true, days: 6 });
  assert.deepEqual(lateFailDays(7, "4"), { ok: true, days: 4 }, "a number typed as text is fine");
  assert.deepEqual(lateFailDays(7, " 4 "), { ok: true, days: 4 });
  for (const bad of [7, 8, 365, -1, 1.5, NaN, Infinity, "abc", "4.5", "-1", "0x4", "1e1", true, {}, [3]]) {
    const r = lateFailDays(7, bad);
    assert.equal(r.ok, false, `${JSON.stringify(bad)} must be refused`);
    if (!r.ok) assert.equal(r.error, "Days must be a whole number from 0 to 6.");
  }
  assert.equal(lateFailDays(365, 365).ok, false, "365 would be a success, so it is refused for a Legend");
});

test("the case this exists for: the card reads succeeded and Failed is still there to tap", () => {
  const waiting = row({ type: "challenge", goal_days: 7, start_date: iso(ago(10)) });
  assert.equal(isSucceeded(waiting, NOW), true, "7 days passed on the clock");
  const v = viewOf(waiting, NOW);
  assert.equal(v.canFail, true);
  assert.equal(v.canFinish, true);
  const legend = row({ type: "legend", goal_days: null, start_date: iso(ago(368)) });
  const lv = viewOf(legend, NOW);
  assert.deepEqual([lv.canFail, lv.canFinish, lv.canArchiveInfinite], [true, true, true]);
});

test("a Challenge marked Failed after its goal reads as a failed Challenge on every screen", () => {
  const { s, fail, start, at } = failedLateChallenge(7, 5);
  assert.equal(reachedCap(s, NOW), false, "it did not get as far as its goal");
  assert.equal(isSucceeded(s, NOW), false);

  // The card's own view (Journey) and the Archive.
  const v = viewOf(s, NOW);
  assert.equal(v.isSucceeded, false);
  assert.equal(v.isArchived, true);
  assert.equal(v.days, 5);
  assert.deepEqual([v.canFail, v.canFinish, v.canRename], [false, false, false]);
  assert.deepEqual(resultOf(s), { tone: "failed", text: "Failed: 5 of 7 days" });
  assert.deepEqual(badgesOf(s).map((b) => b.label), ["Failed"]);
  assert.equal(filterArchive([s], { type: "all", outcome: "failed", query: "" }).length, 1);
  assert.equal(filterArchive([s], { type: "all", outcome: "succeeded", query: "" }).length, 0);
  assert.equal(filterArchive([s], { type: "challenge", outcome: null, query: "slipped" }).length, 1, "the closing note is searchable");
  assert.equal(endedAtMs(s), at, "it sorts at the day it failed on, inside its run");

  // Stats.
  const o = overview([s], NOW);
  assert.deepEqual(
    [o.started, o.alive, o.paused, o.failed, o.succeeded, o.archived, o.fails, o.challengesFailed, o.challengesSucceeded],
    [1, 0, 0, 1, 0, 1, 1, 1, 0],
  );
  assert.deepEqual(longestRun([s], NOW), { days: 5, name: s.name, badge: "Challenge" });
  assert.equal(buildStats([s], [fail], NOW, "UTC").mostFailed.length, 0, "a Challenge is never in the most-failed list");

  // The streak card.
  const failed = failedEvents([s], [fail], NOW);
  assert.deepEqual(failed.map((e) => [e.kind, e.at]), [["challenge", at]], "one Failed, counted once, not twice");
  const { clean, rate } = buildRecord([s], [fail], NOW);
  assert.equal(clean.lastFailedAt, at);
  assert.equal(clean.best, 5);
  assert.equal(clean.state, "hold");
  assert.deepEqual(rate, { known: true, success: 0, failed: 1000 });
  assert.equal(clean.runs[0].from, start);
});

test("a Legend marked Failed after 365 is an ordinary Failed Legend: paused, one fail, no Legend milestone", () => {
  const { s, fails, start, at } = failedLateLegend(120);
  const v = viewOf(s, NOW);
  assert.deepEqual([v.isPaused, v.isSucceeded, v.canBegin, v.canFail, v.canArchiveEarly, v.canJourney], [true, false, true, false, true, true]);
  assert.equal(v.best, 120);
  assert.equal(v.detail, "Best: 120 days");

  const o = overview([s], NOW);
  assert.deepEqual([o.started, o.alive, o.paused, o.failed, o.succeeded, o.archived, o.fails, o.legendsSucceeded], [1, 0, 1, 0, 0, 0, 1, 0]);
  assert.deepEqual(buildStats([s], fails, NOW, "UTC").mostFailed, [{ name: s.name, count: 1 }]);
  assert.deepEqual(longestRun([s], NOW), { days: 120, name: s.name, badge: "Dedicated" });
  assert.deepEqual(tierShelf(buildRuns([s], fails, NOW)), [1, 1, 1, 1, 1, 1, 1, 1, 0, 0], "Begin to Dedicated, not Master, not Legend");

  const { clean } = buildRecord([s], fails, NOW);
  assert.equal(clean.lastFailedAt, at);
  assert.equal(clean.best, 120);
  assert.equal(clean.days, 0);
  assert.equal(clean.state, "hold");
  assert.equal(clean.runs[0].from, start);
  assert.equal(failedEvents([s], fails, NOW).length, 1);
});

test("day 0: a Legend isn't counted (same as any run under a day); a Challenge still is", () => {
  const legend = failedLateLegend(0);
  assert.equal(overview([legend.s], NOW).fails, 0);
  assert.equal(failedEvents([legend.s], legend.fails, NOW).length, 0);
  assert.equal(buildRecord([legend.s], legend.fails, NOW).clean.best, 0);

  const one = failedLateChallenge(1, 0);
  assert.deepEqual(resultOf(one.s), { tone: "failed", text: "Failed: 0 of 1 day" });
  assert.equal(overview([one.s], NOW).failed, 1);
  assert.equal(failedEvents([one.s], [one.fail], NOW).length, 1);
});

test("the last day is the default: 6 of 7, 364 of 365", () => {
  const c = failedLateChallenge(7, lateFailDays(7, undefined).ok ? 6 : -1);
  assert.deepEqual(resultOf(c.s), { tone: "failed", text: "Failed: 6 of 7 days" });
  const g = failedLateLegend(364, 366);
  assert.equal(viewOf(g.s, NOW).best, 364);
  assert.equal(tierShelf(buildRuns([g.s], g.fails, NOW)).at(-1), 0, "364 days never reaches Legend");
});

test("whichever day is chosen, a late Failed never reads as a success", () => {
  for (const goal of [1, 3, 7, 21, 30, 365]) {
    for (let day = 0; day <= lastDayOf(goal); day++) {
      const { s, fail } = failedLateChallenge(goal, day);
      assert.equal(reachedCap(s, NOW), false, `goal ${goal}, day ${day}`);
      assert.equal(resultOf(s).tone, "failed", `goal ${goal}, day ${day}`);
      const o = overview([s], NOW);
      assert.deepEqual([o.failed, o.succeeded, o.challengesFailed, o.challengesSucceeded], [1, 0, 1, 0], `goal ${goal}, day ${day}`);
      assert.equal(buildRecord([s], [fail], NOW).rate.success, 0, `goal ${goal}, day ${day}`);
    }
  }
  for (let day = 1; day <= lastDayOf(365); day++) {
    const { s, fails } = failedLateLegend(day);
    assert.equal(tierShelf(buildRuns([s], fails, NOW)).at(-1), 0, `Legend day ${day}: no Legend milestone`);
    assert.equal(overview([s], NOW).legendsSucceeded, 0, `Legend day ${day}`);
    assert.equal(cleanStreak([s], fails, NOW).best, day, `Legend day ${day}: the best is the day it failed on`);
  }
});

test("a late Failed and an earlier one together: nothing is counted twice", () => {
  const first = failedLateLegend(40, 400);
  const second = failedLateChallenge(7, 5);
  const o = overview([first.s, second.s], NOW);
  assert.deepEqual([o.started, o.paused, o.failed, o.fails], [2, 1, 1, 2]);
  const events = failedEvents([first.s, second.s], [...first.fails, second.fail], NOW);
  assert.equal(events.length, 2);
  // 6 milestones reached by the Legend's 40 days, against 2 Faileds: 6 of 8.
  assert.deepEqual(buildRecord([first.s, second.s], [...first.fails, second.fail], NOW).rate, { known: true, success: 750, failed: 250 });
});
