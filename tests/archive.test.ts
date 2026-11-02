import test from "node:test";
import assert from "node:assert/strict";
import {
  badgeOf,
  countByType,
  filterArchive,
  normalizePrefs,
  outcomeOptionsFor,
  sortArchive,
  sortOptionsFor,
} from "../src/lib/archive";
import { DAY_MS } from "../src/lib/streak";
import type { Streak } from "../src/lib/types";

const T0 = Date.UTC(2026, 0, 1, 12, 0, 0);
const iso = (ms: number) => new Date(ms).toISOString();
let n = 0;

function row(extra: Partial<Streak>): Streak {
  n++;
  return {
    id: `id-${n}`,
    name: `Item ${n}`,
    why_note: "A reason.",
    type: "legend",
    goal_days: null,
    start_date: iso(T0),
    paused_at: null,
    max_streak: 0,
    fail_count: 0,
    renamed: false,
    archived: true,
    archived_at: iso(T0 + 10 * DAY_MS),
    archive_reason: "Closing words.",
    stopped_at: null,
    infinite_from: null,
    email_enabled: true,
    created_at: iso(T0),
    ...extra,
  };
}

// An archived row counts to its archive moment: `ran` days after start.
const ended = (ran: number) => ({ archived_at: iso(T0 + ran * DAY_MS + 3_600_000) });

const won = row({ name: "Won", type: "challenge", goal_days: 7, ...ended(9), created_at: iso(T0 + 5 * DAY_MS) });
const lost = row({ name: "Lost", type: "challenge", goal_days: 21, ...ended(8), max_streak: 8, fail_count: 1, created_at: iso(T0 + 2 * DAY_MS) });
const early = row({ name: "Early", type: "legend", ...ended(120), max_streak: 120, fail_count: 2, created_at: iso(T0 + 1 * DAY_MS) });
const grown = row({ name: "Grown", type: "legend", ...ended(369), max_streak: 365, continued_as_infinite: true, created_at: iso(T0 + 3 * DAY_MS) });
const paused = row({ name: "Paused", type: "legend", start_date: null, ...ended(30), max_streak: 70, fail_count: 5, created_at: iso(T0 + 4 * DAY_MS) });
const zero = row({ name: "Zero", type: "legend", start_date: null, ...ended(2), created_at: iso(T0 + 6 * DAY_MS) });
const stopped = row({ name: "Stopped", type: "infinite", archived: false, archived_at: null, archive_reason: null, stopped_at: iso(T0 + 640 * DAY_MS), created_at: iso(T0 + 7 * DAY_MS) });
const all = [won, lost, early, grown, paused, zero, stopped];
const names = (rows: Streak[]) => rows.map((r) => r.name).join(",");

test("the highlight on each card", () => {
  assert.deepEqual([badgeOf(won).label, badgeOf(lost).label], ["Succeeded", "Failed"]);
  assert.equal(badgeOf(early).label, "Dedicated", "a Legend archived at 120 days reached Dedicated");
  assert.equal(badgeOf(grown).label, "Infinite", "a Legend that went on as Infinite says so instead of its milestone");
  assert.equal(badgeOf(paused).label, "Strong", "the highest milestone it reached, even if it was paused when archived");
  assert.equal(badgeOf(zero).label, "Day Zero");
  assert.equal(badgeOf(stopped).label, "Stopped");
  assert.equal(badgeOf(row({ type: "legend", ...ended(365), max_streak: 365 })).label, "Legend");
  assert.equal(badgeOf(row({ type: "legend", ...ended(3), max_streak: 3 })).label, "Commit");
  assert.equal(badgeOf(row({ type: "legend", ...ended(400), max_streak: 365 })).label, "Legend", "never past Legend");
});

test("counts per type for the dropdown", () => {
  assert.deepEqual(countByType(all), { all: 7, challenge: 2, legend: 4, infinite: 1 });
  assert.deepEqual(countByType([]), { all: 0, challenge: 0, legend: 0, infinite: 0 });
});

test("filter by type", () => {
  const f = (type: "all" | "challenge" | "legend" | "infinite") => names(filterArchive(all, { type, outcome: "any", query: "" }));
  assert.equal(f("all"), names(all));
  assert.equal(f("challenge"), "Won,Lost");
  assert.equal(f("legend"), "Early,Grown,Paused,Zero");
  assert.equal(f("infinite"), "Stopped");
});

test("filter by outcome", () => {
  const f = (outcome: "any" | "succeeded" | "failed" | "early" | "infinite", type: "all" | "challenge" | "legend" = "all") =>
    names(filterArchive(all, { type, outcome, query: "" }));
  assert.equal(f("succeeded"), "Won,Grown", "challenges and Legends that reached their goal / 365");
  assert.equal(f("failed"), "Lost");
  assert.equal(f("early"), "Early,Paused,Zero", "Legends archived before 365");
  assert.equal(f("infinite"), "Grown");
  assert.equal(f("succeeded", "challenge"), "Won");
  assert.equal(f("early", "challenge"), "");
});

test("search looks in the name, the why and the closing note, ignoring case", () => {
  const rows = [row({ name: "Cold Shower", why_note: "Wake the body", archive_reason: "Done" }), row({ name: "Other", why_note: "Plain", archive_reason: "Ended with REGRET" })];
  const q = (query: string) => names(filterArchive(rows, { type: "all", outcome: "any", query }));
  assert.equal(q("shower"), "Cold Shower");
  assert.equal(q("WAKE"), "Cold Shower");
  assert.equal(q("regret"), "Other");
  assert.equal(q("   "), "Cold Shower,Other");
  assert.equal(q("nothing like it"), "");
});

test("every sort", () => {
  const s = (sort: Parameters<typeof sortArchive>[1], rows = all) => names(sortArchive(rows, sort));
  assert.equal(s("recent"), "Stopped,Grown,Early,Paused,Won,Lost,Zero", "the one that ended last first");
  assert.equal(s("oldest"), "Zero,Lost,Won,Paused,Early,Grown,Stopped");
  assert.equal(s("longest"), "Stopped,Grown,Early,Paused,Lost,Won,Zero", "a Legend counts its best run");
  assert.equal(s("shortest"), "Zero,Won,Lost,Paused,Early,Grown,Stopped");
  assert.equal(s("name"), "Early,Grown,Lost,Paused,Stopped,Won,Zero");
  const ch = [won, lost];
  assert.equal(s("succeededFirst", ch), "Won,Lost");
  assert.equal(s("failedFirst", ch), "Lost,Won");
  assert.equal(s("goalLong", ch), "Lost,Won");
  assert.equal(s("goalShort", ch), "Won,Lost");
  const lg = [early, grown, paused, zero];
  assert.equal(s("milestone", lg), "Grown,Early,Paused,Zero");
  assert.equal(s("mostFailed", lg), "Paused,Early,Grown,Zero");
  const input = [...all];
  sortArchive(input, "name");
  assert.equal(names(input), names(all), "sorting never changes the list it was given");
});

test("the sort and outcome choices change with the filter", () => {
  const keys = (t: Parameters<typeof sortOptionsFor>[0]) => sortOptionsFor(t).map((o) => o.key);
  assert.deepEqual(keys("all"), ["recent", "oldest", "longest", "shortest", "name"]);
  assert.ok(keys("challenge").includes("succeededFirst") && keys("challenge").includes("goalLong"));
  assert.ok(keys("legend").includes("milestone") && keys("legend").includes("mostFailed"));
  assert.equal(keys("infinite").includes("mostFailed"), false);
  assert.deepEqual(outcomeOptionsFor("challenge"), ["any", "succeeded", "failed"]);
  assert.deepEqual(outcomeOptionsFor("legend"), ["any", "succeeded", "early", "infinite"]);
  assert.deepEqual(outcomeOptionsFor("infinite"), ["any"]);
  assert.ok(sortOptionsFor("challenge").every((o) => o.label.length > 3));
});

test("a choice that doesn't exist in the new view falls back to the default", () => {
  assert.deepEqual(normalizePrefs({ type: "infinite", sort: "mostFailed", outcome: "failed" }), { type: "infinite", sort: "recent", outcome: "any" });
  assert.deepEqual(normalizePrefs({ type: "legend", sort: "milestone", outcome: "early" }), { type: "legend", sort: "milestone", outcome: "early" });
  assert.deepEqual(normalizePrefs({ type: "challenge", sort: "milestone", outcome: "early" }), { type: "challenge", sort: "recent", outcome: "any" });
});
