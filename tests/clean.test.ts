import test from "node:test";
import assert from "node:assert/strict";
import { DAY_MS } from "../src/lib/streak";
import type { StatStreak } from "../src/lib/stats";
import { buildRecord, cleanStreak, failedEvents, fmtPercent, rateOf, type RecordFail } from "../src/lib/clean";

const NOW = Date.UTC(2026, 10, 20, 12, 0, 0);
const HOUR = 3_600_000;
const iso = (ms: number) => new Date(ms).toISOString();
const ago = (days: number, extraMs = 0) => NOW - days * DAY_MS - extraMs;

let n = 0;
function s(partial: Partial<StatStreak> & Pick<StatStreak, "type">): StatStreak {
  n++;
  return {
    id: `id-${n}`,
    name: `Streakment ${n}`,
    goal_days: null,
    start_date: iso(ago(1)),
    max_streak: 0,
    fail_count: 0,
    archived: false,
    archived_at: null,
    stopped_at: null,
    created_at: iso(ago(1000 - n)),
    ...partial,
  };
}
/** A failed run of a Legend: began at `runStart`, failed at `failedAt`. */
function fail(streak: StatStreak, runStart: number, failedAt: number): RecordFail {
  return {
    streak_id: streak.id,
    streak_reached: Math.floor((failedAt - runStart) / DAY_MS),
    run_start: iso(runStart),
    failed_at: iso(failedAt),
  };
}
const kinds = (streaks: StatStreak[], fails: RecordFail[] = []) => failedEvents(streaks, fails, NOW).map((e) => e.kind);

// ---------- the edge cases of the streak

test("a brand-new app with no streakment: nothing to count, nothing to divide", () => {
  const r = buildRecord([], [], NOW);
  assert.equal(r.clean.state, "empty");
  assert.deepEqual([r.clean.days, r.clean.best, r.clean.intoDayMs], [0, 0, 0]);
  assert.equal(r.clean.since, null);
  assert.equal(r.clean.lastFailedAt, null);
  assert.deepEqual(r.clean.runs, []);
  assert.deepEqual(r.rate, { known: false, success: 0, failed: 0 });
});

test("the first hours: counting, day 0, nothing to weigh yet", () => {
  const first = s({ type: "legend", start_date: iso(NOW - 3 * HOUR) });
  const r = buildRecord([first], [], NOW);
  assert.equal(r.clean.state, "counting");
  assert.equal(r.clean.days, 0);
  assert.equal(r.clean.intoDayMs, 3 * HOUR);
  assert.equal(r.clean.since, NOW - 3 * HOUR, "since the first moment anything ran");
  assert.equal(r.clean.lastFailedAt, null);
  assert.equal(r.clean.isBest, false, "day 0 is not a best");
  assert.deepEqual(r.clean.runs, [{ days: 0, from: NOW - 3 * HOUR, to: null, current: true }]);
  assert.equal(r.rate.known, false);
});

test("no Failed yet: the days since it began, and that is the best", () => {
  const c = s({ type: "challenge", goal_days: 30, start_date: iso(ago(10, 2 * HOUR)) });
  const { clean } = buildRecord([c], [], NOW);
  assert.equal(clean.days, 10);
  assert.equal(clean.intoDayMs, 2 * HOUR);
  assert.equal(clean.best, 10);
  assert.equal(clean.isBest, true);
  assert.equal(clean.lastFailedAt, null);
});

test("a Failed sends the count back to 0 and the old stretch stays as the best", () => {
  const l = s({ type: "legend", start_date: iso(ago(10)), fail_count: 1 });
  const rows = [fail(l, ago(34), ago(10))]; // a 24-day run, then Begin again at once
  const { clean } = buildRecord([l], rows, NOW);
  assert.equal(clean.state, "counting");
  assert.equal(clean.days, 10);
  assert.equal(clean.best, 24);
  assert.equal(clean.isBest, false);
  assert.equal(clean.lastFailedAt, ago(10));
  assert.equal(clean.since, ago(10));
  assert.deepEqual(clean.runs.map((r) => [r.days, r.current]), [[24, false], [10, true]]);
  assert.equal(clean.runs[0].from, ago(34));
  assert.equal(clean.runs[0].to, ago(10));

  // And the moment after the Failed itself it is 0.
  assert.equal(cleanStreak([l], rows, ago(10) + 5 * HOUR).days, 0);
});

test("a Legend waiting for Begin after a Failed: nothing runs, so the count waits at 0", () => {
  const l = s({ type: "legend", start_date: null, fail_count: 1 });
  const rows = [fail(l, ago(26), ago(2))];
  const r = buildRecord([l], rows, NOW);
  assert.equal(r.clean.state, "hold");
  assert.equal(r.clean.days, 0);
  assert.equal(r.clean.best, 24);
  assert.equal(r.clean.since, ago(2));
  // A month of waiting changes nothing: it is not counting, and it is not failing either.
  const later = cleanStreak([l], rows, NOW + 30 * DAY_MS);
  assert.deepEqual([later.state, later.days, later.best], ["hold", 0, 24]);
  assert.deepEqual(r.rate, { known: true, success: 833, failed: 167 }, "5 milestones reached, 1 Failed");
});

test("everything archived after a clean finish: the count is held, never lost, never growing", () => {
  const done = s({ type: "challenge", goal_days: 7, start_date: iso(ago(20)), archived: true, archived_at: iso(ago(12)) });
  const r = buildRecord([done], [], NOW);
  assert.equal(r.clean.state, "hold");
  assert.equal(r.clean.days, 7, "the 7 days it ran, not the 20 since");
  assert.equal(r.clean.best, 7);
  assert.equal(r.clean.isBest, true);
  assert.equal(r.clean.lastFailedAt, null);
  assert.equal(cleanStreak([done], [], NOW + 100 * DAY_MS).days, 7, "100 idle days add nothing");
  assert.deepEqual(r.rate, { known: true, success: 1000, failed: 0 });
});

test("starting something new picks the held count back up", () => {
  const done = s({ type: "challenge", goal_days: 7, start_date: iso(ago(20)), archived: true, archived_at: iso(ago(12)) });
  const next = s({ type: "challenge", goal_days: 30, start_date: iso(ago(1)) });
  const { clean } = buildRecord([done, next], [], NOW);
  assert.equal(clean.state, "counting");
  assert.equal(clean.days, 8, "7 held + 1 new");
  assert.equal(clean.best, 8);
});

test("streakments running side by side count once", () => {
  const a = s({ type: "legend", start_date: iso(ago(10)) });
  const b = s({ type: "challenge", goal_days: 30, start_date: iso(ago(10)) });
  const c = s({ type: "legend", start_date: iso(ago(4)) });
  assert.equal(cleanStreak([a], [], NOW).days, 10);
  assert.equal(cleanStreak([a, b], [], NOW).days, 10, "not 20");
  assert.equal(cleanStreak([a, b, c], [], NOW).days, 10, "not 24");
});

test("a Challenge that reached its goal stops counting there; waiting to be archived adds nothing", () => {
  const won = s({ type: "challenge", goal_days: 7, start_date: iso(ago(30)) });
  const { clean } = buildRecord([won], [], NOW);
  assert.equal(clean.state, "hold", "succeeded: no longer running");
  assert.equal(clean.days, 7);
});

test("a stopped Infinite is a Failed, and the stretch it ran is the best", () => {
  const legend = s({ type: "legend", start_date: iso(ago(400)), archived: true, archived_at: iso(ago(31)), max_streak: 365 });
  const inf = s({ type: "infinite", start_date: iso(ago(400)), stopped_at: iso(ago(5)) });
  assert.deepEqual(kinds([legend, inf]), ["stopped"]);
  const { clean, rate } = buildRecord([legend, inf], [], NOW);
  assert.equal(clean.state, "hold");
  assert.equal(clean.days, 0);
  assert.equal(clean.best, 395, "the Legend and its Infinite are one unbroken stretch");
  assert.equal(clean.lastFailedAt, ago(5));
  assert.deepEqual(rate, { known: true, success: 917, failed: 83 }, "10 milestones + the Infinite, 1 stop");
});

test("a running Infinite keeps the count going", () => {
  const legend = s({ type: "legend", start_date: iso(ago(400)), archived: true, archived_at: iso(ago(31)), max_streak: 365 });
  const inf = s({ type: "infinite", start_date: iso(ago(400)) });
  const { clean } = buildRecord([legend, inf], [], NOW);
  assert.deepEqual([clean.state, clean.days, clean.best], ["counting", 400, 400]);
});

// ---------- what counts as a Failed

test("what counts as a Failed", () => {
  const failedChallenge = s({ type: "challenge", goal_days: 21, start_date: iso(ago(50)), archived: true, archived_at: iso(ago(50) + 8 * DAY_MS + 3 * HOUR) });
  const early = s({ type: "legend", start_date: iso(ago(200)), archived: true, archived_at: iso(ago(80)) });
  const underADay = s({ type: "legend", start_date: iso(ago(50)), archived: true, archived_at: iso(ago(50) + 5 * HOUR) });
  const whilePaused = s({ type: "legend", start_date: null, archived: true, archived_at: iso(ago(30)) });
  const reached365 = s({ type: "legend", start_date: iso(ago(500)), archived: true, archived_at: iso(ago(100)) });
  const finishedChallenge = s({ type: "challenge", goal_days: 3, start_date: iso(ago(40)), archived: true, archived_at: iso(ago(30)) });
  const stopped = s({ type: "infinite", start_date: iso(ago(600)), stopped_at: iso(ago(100)) });
  const running = s({ type: "infinite", start_date: iso(ago(600)) });

  assert.deepEqual(kinds([failedChallenge]), ["challenge"]);
  assert.deepEqual(kinds([early]), ["early"], "a Legend archived while running for a day or more");
  assert.deepEqual(kinds([underADay]), [], "an accidental start is not a Failed");
  assert.deepEqual(kinds([whilePaused]), [], "its Failed was counted when it happened");
  assert.deepEqual(kinds([reached365]), [], "a finish is not a Failed");
  assert.deepEqual(kinds([finishedChallenge]), []);
  assert.deepEqual(kinds([stopped]), ["stopped"]);
  assert.deepEqual(kinds([running]), []);
});

test("a Challenge's one fail is counted once, from the streakment, not twice from the failed history", () => {
  const c = s({ type: "challenge", goal_days: 21, start_date: iso(ago(50)), archived: true, archived_at: iso(ago(50) + 8 * DAY_MS), fail_count: 1 });
  const row = fail(c, ago(50), ago(50) + 8 * DAY_MS);
  assert.deepEqual(kinds([c], [row]), ["challenge"]);
});

test("a Legend's Faileds come from the failed history, oldest first", () => {
  const l = s({ type: "legend", start_date: iso(ago(5)), fail_count: 2 });
  const rows = [fail(l, ago(40), ago(30)), fail(l, ago(29), ago(5))];
  const ev = failedEvents([l], [rows[1], rows[0]], NOW);
  assert.deepEqual(ev.map((e) => e.at), [ago(30), ago(5)]);
  assert.deepEqual(ev.map((e) => e.kind), ["legend", "legend"]);
});

test("an answer without run_start still works: the run is taken as the days it reached", () => {
  const l = s({ type: "legend", start_date: null, fail_count: 1 });
  const row: RecordFail = { streak_id: l.id, streak_reached: 12, failed_at: iso(ago(5)) };
  const { clean } = buildRecord([l], [row], NOW);
  assert.equal(clean.best, 12);
  assert.equal(clean.days, 0);
});

test("the count only ever moves forward between Faileds, in whole days of running time", () => {
  const c = s({ type: "challenge", goal_days: 365, start_date: iso(NOW - 3 * DAY_MS) });
  let last = -1;
  for (let h = 0; h <= 24 * 5; h += 6) {
    const at = NOW + h * HOUR;
    const { days, intoDayMs } = cleanStreak([c], [], at);
    assert.equal(days, Math.floor((at - (NOW - 3 * DAY_MS)) / DAY_MS));
    assert.ok(days >= last);
    assert.ok(intoDayMs >= 0 && intoDayMs < DAY_MS);
    last = days;
  }
});

test("a Failed stamped slightly ahead of this device's clock is held back to now", () => {
  const l = s({ type: "legend", start_date: null, fail_count: 1 });
  const row: RecordFail = { streak_id: l.id, streak_reached: 3, run_start: iso(NOW - 3 * DAY_MS), failed_at: iso(NOW + 10_000) };
  const { clean } = buildRecord([l], [row], NOW);
  assert.ok(clean.days >= 0 && clean.intoDayMs >= 0);
  assert.equal(clean.lastFailedAt, NOW);
});

// ---------- the rate

// Every rule at once.
//  success: a Challenge won (1) + Legend A's first run to day 9 (Begin, Commit, Control = 3)
//           + its second run at day 40 (Begin to Thrive = 6) + Legend B's ten milestones (10)
//           + B going on as an Infinite (1) = 21
//  failed:  a Challenge lost (1) + Legend A failing once (1) + the Infinite stopped (1) = 3
function scenario() {
  const won = s({ type: "challenge", goal_days: 7, start_date: iso(ago(90)), archived: true, archived_at: iso(ago(80)) });
  const lost = s({ type: "challenge", goal_days: 21, start_date: iso(ago(70)), archived: true, archived_at: iso(ago(70) + 8 * DAY_MS) });
  const a = s({ type: "legend", start_date: iso(ago(40)), fail_count: 1 });
  const b = s({ type: "legend", start_date: iso(ago(400)), archived: true, archived_at: iso(ago(31)), max_streak: 365 });
  const inf = s({ type: "infinite", start_date: iso(ago(400)), stopped_at: iso(ago(5)) });
  return { streaks: [won, lost, a, b, inf], fails: [fail(a, ago(100), ago(91))] };
}

test("the rate counts every success and every Failed the way the rules say", () => {
  const { streaks, fails } = scenario();
  const { rate } = buildRecord(streaks, fails, NOW);
  assert.deepEqual(rate, { known: true, success: 875, failed: 125 }, "21 of 24");
  assert.equal(fmtPercent(rate.success), "87.5%");
  assert.equal(fmtPercent(rate.failed), "12.5%");
});

test("the rate and the streak read the very same Faileds", () => {
  const { streaks, fails } = scenario();
  assert.equal(failedEvents(streaks, fails, NOW).length, 3);
  assert.equal(cleanStreak(streaks, fails, NOW).lastFailedAt, ago(5), "the last Failed is the stop");
});

test("a milestone reached after the page opened moves the rate (success is judged at the moment asked)", () => {
  const l = s({ type: "legend", start_date: iso(ago(2)) });
  assert.deepEqual(buildRecord([l], [], NOW).rate, { known: true, success: 1000, failed: 0 }, "Begin reached");
  assert.equal(buildRecord([l], [], NOW + 2 * DAY_MS).rate.success, 1000);
});

test("percentages always add up to exactly 100, and are the true share to the nearest tenth", () => {
  for (let ok = 0; ok <= 60; ok++) {
    for (let bad = 0; bad <= 60; bad++) {
      if (ok + bad === 0) continue;
      const r = rateOf({ success: ok, failed: bad });
      assert.equal(r.success + r.failed, 1000, `${ok}/${bad}`);
      assert.equal(r.success, Math.round((ok * 1000) / (ok + bad)), `${ok}/${bad}`);
      assert.ok(r.success >= 0 && r.failed >= 0);
    }
  }
  assert.deepEqual(rateOf({ success: 0, failed: 0 }), { known: false, success: 0, failed: 0 });
  assert.deepEqual(rateOf({ success: 5, failed: 0 }), { known: true, success: 1000, failed: 0 });
  assert.deepEqual(rateOf({ success: 0, failed: 5 }), { known: true, success: 0, failed: 1000 });
  assert.deepEqual(rateOf({ success: 1, failed: 2 }), { known: true, success: 333, failed: 667 });
  assert.deepEqual(rateOf({ success: 1, failed: 7 }), { known: true, success: 125, failed: 875 });
  assert.deepEqual(rateOf({ success: 1, failed: 15 }), { known: true, success: 63, failed: 937 }, "6.25% rounds half up");
});

test("percent text: no .0, one decimal otherwise", () => {
  assert.equal(fmtPercent(0), "0%");
  assert.equal(fmtPercent(5), "0.5%");
  assert.equal(fmtPercent(333), "33.3%");
  assert.equal(fmtPercent(667), "66.7%");
  assert.equal(fmtPercent(875), "87.5%");
  assert.equal(fmtPercent(990), "99%");
  assert.equal(fmtPercent(1000), "100%");
});
