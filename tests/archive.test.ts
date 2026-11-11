import test from "node:test";
import assert from "node:assert/strict";
import {
  ARCHIVE_PAGE,
  CONTROLS_FROM,
  DEFAULT_PREFS,
  LAYER_PAINTS,
  OUTCOME_LABELS,
  SORT_LABELS,
  badgesOf,
  countByType,
  filterArchive,
  normalizePrefs,
  outcomeOptionsFor,
  sortArchive,
  sortOptionsFor,
  type ArchiveOutcome,
  type ArchiveType,
} from "../src/lib/archive";
import { DAY_MS } from "../src/lib/streak";
import { FAILED_PAINT, FOIL_PAINT, INFINITE_PAINT, NEUTRAL_PAINT, SUCCEEDED_PAINT, TIERS, getTier } from "../src/lib/tiers";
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
const kept = row({ name: "Kept", type: "legend", ...ended(380), max_streak: 365, created_at: iso(T0 + 8 * DAY_MS) });
const paused = row({ name: "Paused", type: "legend", start_date: null, ...ended(30), max_streak: 70, fail_count: 5, created_at: iso(T0 + 4 * DAY_MS) });
const zero = row({ name: "Zero", type: "legend", start_date: null, ...ended(2), created_at: iso(T0 + 6 * DAY_MS) });
const stopped = row({ name: "Stopped", type: "infinite", archived: false, archived_at: null, archive_reason: null, stopped_at: iso(T0 + 640 * DAY_MS), created_at: iso(T0 + 7 * DAY_MS) });
const all = [won, lost, early, grown, kept, paused, zero, stopped];
const names = (rows: Streak[]) => rows.map((r) => r.name).join(",");
const labels = (r: Streak) => badgesOf(r).map((b) => b.label);

test("the pills on each card, in order", () => {
  assert.deepEqual(labels(won), ["Succeeded"]);
  assert.deepEqual(labels(lost), ["Failed"]);
  assert.deepEqual(labels(early), ["Dedicated", "Failed"], "a Legend archived at 120 days: the milestone it reached, then Failed");
  assert.deepEqual(labels(paused), ["Strong", "Failed"], "the highest milestone it reached, even if it was paused when archived");
  assert.deepEqual(labels(zero), ["Day Zero", "Failed"]);
  assert.deepEqual(labels(kept), ["Legend", "Succeeded"]);
  assert.deepEqual(labels(grown), ["Legend", "Succeeded", "Infinite"], "a Legend that went on shows Legend first, then Infinite");
  assert.deepEqual(labels(stopped), ["Infinite", "Stopped"]);
  assert.deepEqual(labels(row({ type: "legend", ...ended(3), max_streak: 3 })), ["Commit", "Failed"]);
  assert.deepEqual(labels(row({ type: "legend", ...ended(400), max_streak: 365 })), ["Legend", "Succeeded"], "never past Legend");
  assert.equal(labels(early).includes("Infinite"), false, "only a Legend that went on is Infinite");
});

test("every pill wears the colour of what it names", () => {
  const paint = (r: Streak, label: string) => badgesOf(r).find((b) => b.label === label)?.paint;
  assert.equal(paint(grown, "Legend")?.css, FOIL_PAINT.css, "Legend is the gold foil");
  assert.equal(paint(grown, "Legend")?.foil, true);
  assert.equal(paint(grown, "Infinite"), INFINITE_PAINT, "Infinite has its own colour");
  assert.equal(paint(grown, "Succeeded"), SUCCEEDED_PAINT);
  assert.equal(paint(early, "Failed"), FAILED_PAINT);
  assert.equal(paint(early, "Dedicated"), getTier(120), "a milestone keeps its milestone colour");
  assert.equal(paint(paused, "Strong"), getTier(70));
  assert.equal(paint(stopped, "Stopped"), NEUTRAL_PAINT);
  // The words that share a card never share a colour.
  for (const r of [grown, early, kept, stopped]) {
    const solids = badgesOf(r).map((b) => b.paint.solid);
    assert.equal(new Set(solids).size, solids.length, `${r.name}: distinct colours`);
  }
  // And a milestone is never mistaken for an outcome or for Infinite.
  const reserved = [SUCCEEDED_PAINT.solid, FAILED_PAINT.solid, INFINITE_PAINT.solid];
  assert.equal(TIERS.some((t) => reserved.includes(t.solid) && t.name !== "Thrive"), false);
  assert.ok(LAYER_PAINTS.legend.foil && !LAYER_PAINTS.infinite.foil && !LAYER_PAINTS.challenge.foil);
});

test("counts per type for the dropdown", () => {
  assert.deepEqual(countByType(all), { all: 8, challenge: 2, legend: 5, infinite: 1 });
  assert.deepEqual(countByType([]), { all: 0, challenge: 0, legend: 0, infinite: 0 });
});

test("filter by type", () => {
  const f = (type: ArchiveType) => names(filterArchive(all, { type, outcome: null, query: "" }));
  assert.equal(f("all"), names(all));
  assert.equal(f("challenge"), "Won,Lost");
  assert.equal(f("legend"), "Early,Grown,Kept,Paused,Zero");
  assert.equal(f("infinite"), "Stopped");
});

test("filter by outcome: Succeeded, Failed, Infinite, and nothing picked means everything", () => {
  const f = (outcome: ArchiveOutcome | null, type: ArchiveType = "all") => names(filterArchive(all, { type, outcome, query: "" }));
  assert.equal(f(null), names(all));
  assert.equal(f("succeeded"), "Won,Grown,Kept", "challenges and Legends that reached their goal / 365");
  assert.equal(f("failed"), "Lost,Early,Paused,Zero", "every failed Challenge and every Legend archived before 365");
  assert.equal(f("infinite"), "Grown", "only the Legend that went on as Infinite, never the stopped card");
  assert.equal(f("succeeded", "legend"), "Grown,Kept");
  assert.equal(f("failed", "legend"), "Early,Paused,Zero");
  assert.equal(f("infinite", "legend"), "Grown");
  assert.equal(f("succeeded", "challenge"), "Won");
  assert.equal(f("failed", "challenge"), "Lost");
  assert.equal(f("infinite", "challenge"), "");
});

test("search looks in the name, the why and the closing note, ignoring case", () => {
  const rows = [row({ name: "Cold Shower", why_note: "Wake the body", archive_reason: "Done" }), row({ name: "Other", why_note: "Plain", archive_reason: "Ended with REGRET" })];
  const q = (query: string) => names(filterArchive(rows, { type: "all", outcome: null, query }));
  assert.equal(q("shower"), "Cold Shower");
  assert.equal(q("WAKE"), "Cold Shower");
  assert.equal(q("regret"), "Other");
  assert.equal(q("   "), "Cold Shower,Other");
  assert.equal(q("nothing like it"), "");
});

test("every sort", () => {
  const s = (sort: Parameters<typeof sortArchive>[1], rows = all) => names(sortArchive(rows, sort));
  assert.equal(s("recent"), "Stopped,Kept,Grown,Early,Paused,Won,Lost,Zero", "the one that ended last first");
  assert.equal(s("oldest"), "Zero,Lost,Won,Paused,Early,Grown,Kept,Stopped");
  assert.equal(s("longest"), "Stopped,Kept,Grown,Early,Paused,Lost,Won,Zero", "a Legend counts its best run");
  assert.equal(s("shortest"), "Zero,Won,Lost,Paused,Early,Kept,Grown,Stopped");
  const lg = [early, grown, paused, zero];
  assert.equal(s("mostFailed", lg), "Paused,Early,Grown,Zero");
  const input = [...all];
  sortArchive(input, "longest");
  assert.equal(names(input), names(all), "sorting never changes the list it was given");
});

test("the sort labels are short, and there is no Name A to Z", () => {
  assert.deepEqual(
    sortOptionsFor("all").map((o) => o.label),
    ["Newest", "Oldest", "Longest", "Shortest"],
  );
  assert.deepEqual(Object.keys(SORT_LABELS).sort(), ["longest", "mostFailed", "oldest", "recent", "shortest"]);
  for (const t of ["all", "challenge", "legend", "infinite"] as const) {
    assert.equal(sortOptionsFor(t).some((o) => /name|a to z/i.test(o.label) || o.key === ("name" as string)), false);
    assert.ok(sortOptionsFor(t).every((o) => o.label.length <= 11), `${t}: short labels`);
  }
});

test("the sort and outcome choices change with the filter", () => {
  const keys = (t: ArchiveType) => sortOptionsFor(t).map((o) => o.key);
  assert.deepEqual(keys("challenge"), ["recent", "oldest", "longest", "shortest"]);
  assert.deepEqual(keys("legend"), ["recent", "oldest", "longest", "shortest", "mostFailed"]);
  assert.equal(keys("infinite").includes("mostFailed"), false);
  assert.deepEqual(outcomeOptionsFor("all"), ["succeeded", "failed", "infinite"]);
  assert.deepEqual(outcomeOptionsFor("legend"), ["succeeded", "failed", "infinite"]);
  assert.deepEqual(outcomeOptionsFor("challenge"), ["succeeded", "failed"]);
  assert.deepEqual(outcomeOptionsFor("infinite"), [], "a stopped Infinite has no outcome to pick");
});

test("the outcome pills: no 'Any outcome', no 'Archive early', no 'Continued as Infinite'", () => {
  assert.deepEqual(OUTCOME_LABELS, { succeeded: "Succeeded", failed: "Failed", infinite: "Infinite" });
  for (const t of ["all", "challenge", "legend", "infinite"] as const) {
    assert.equal(outcomeOptionsFor(t).some((o) => (o as string) === "any" || (o as string) === "early"), false);
  }
});

test("a choice that doesn't exist in the new view falls back to the default", () => {
  assert.deepEqual(normalizePrefs({ type: "infinite", sort: "mostFailed", outcome: "failed" }), { type: "infinite", sort: "recent", outcome: null });
  assert.deepEqual(normalizePrefs({ type: "legend", sort: "mostFailed", outcome: "infinite" }), { type: "legend", sort: "mostFailed", outcome: "infinite" });
  assert.deepEqual(normalizePrefs({ type: "challenge", sort: "mostFailed", outcome: "infinite" }), { type: "challenge", sort: "recent", outcome: null });
  assert.deepEqual(DEFAULT_PREFS, { type: "all", sort: "recent", outcome: null });
});

test("long archives: a page at a time, and the controls wait until they are needed", () => {
  assert.equal(ARCHIVE_PAGE, 20);
  assert.ok(CONTROLS_FROM > 1 && CONTROLS_FROM <= ARCHIVE_PAGE);
});
