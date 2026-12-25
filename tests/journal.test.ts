import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { clearDraft, getDraft, setDraft } from "../src/lib/drafts";
import {
  JOURNEY_PAGE,
  addFirst,
  checkEntry,
  clampWords,
  countWords,
  leftOf,
  mergePage,
  pageParams,
} from "../src/lib/journal";
import { LIMITS } from "../src/lib/limits";
import type { Page } from "../src/lib/types";

const ROOT = join(__dirname, "..");
const words = (n: number) => Array.from({ length: n }, (_, i) => `w${i}`).join(" ");
const item = (id: string) => ({ id });
const page = (ids: string[], total: number): Page<{ id: string }> => ({ items: ids.map(item), total });

test("the limits: 500 words a note, a character backstop that the table mirrors", () => {
  assert.equal(LIMITS.journal, 500);
  assert.equal(LIMITS.journalChars, 6000);
  assert.equal(JOURNEY_PAGE, 20);
  const sql = readFileSync(join(ROOT, "schema.sql"), "utf8");
  assert.ok(sql.includes(`char_length(body) between 1 and ${LIMITS.journalChars}`), "schema.sql mirrors the character cap");
});

test("counting words: spaces, new lines and tabs all separate them", () => {
  assert.equal(countWords(""), 0);
  assert.equal(countWords("   \n\t "), 0);
  assert.equal(countWords("one"), 1);
  assert.equal(countWords("  one   two\nthree\tfour  "), 4);
  assert.equal(countWords("a\u00A0b"), 2, "a non-breaking space separates too");
  assert.equal(countWords(words(500)), 500);
});

test("clamping: within the limit nothing changes, over it the text is cut after the last word that fits", () => {
  assert.equal(clampWords("", 500), "");
  assert.equal(clampWords("  leading and trailing  \n", 500), "  leading and trailing  \n", "spaces and new lines survive");
  assert.equal(clampWords("one two three", 3), "one two three", "exactly the limit");
  assert.equal(clampWords("one two three ", 3), "one two three ", "a trailing space after the last word is fine");
  assert.equal(clampWords("one two three four", 3), "one two three");
  assert.equal(clampWords("one  two\nthree   four five", 3), "one  two\nthree", "inner spacing is kept up to the cut");
  const pasted = clampWords(words(900), LIMITS.journal);
  assert.equal(countWords(pasted), 500);
  assert.equal(pasted, words(500));
  assert.equal(clampWords("anything", 0), "", "a limit of zero keeps nothing");
});

test("checking a note: trimmed, never cut short, refused with a reason", () => {
  for (const bad of [undefined, null, "", "   ", "\n\t\n", 42, {}, [], true]) {
    assert.deepEqual(checkEntry(bad), { ok: false, error: "Write something first." }, JSON.stringify(bad));
  }
  assert.deepEqual(checkEntry("  a note\nwith two lines  "), { ok: true, body: "a note\nwith two lines" });
  assert.deepEqual(checkEntry(words(500)), { ok: true, body: words(500) }, "exactly 500 words is fine");
  assert.deepEqual(checkEntry(words(501)), { ok: false, error: "Keep a note to 500 words." }, "501 is refused, not cut");
  assert.equal(checkEntry("x".repeat(LIMITS.journalChars)).ok, true, "the character cap itself is fine");
  assert.equal(checkEntry("x".repeat(LIMITS.journalChars + 1)).ok, false, "one over is refused even as a single word");
});

test("page requests: defaults, bounds and junk", () => {
  const q = (s: string) => pageParams(new URLSearchParams(s));
  assert.deepEqual(q(""), { offset: 0, limit: 20 });
  assert.deepEqual(q("offset=40&limit=20"), { offset: 40, limit: 20 });
  assert.deepEqual(q("limit=1000"), { offset: 0, limit: 50 }, "at most 50 a page");
  assert.deepEqual(q("limit=0"), { offset: 0, limit: 1 }, "at least 1");
  assert.deepEqual(q("offset=abc&limit=zz"), { offset: 0, limit: 20 });
  assert.deepEqual(q("offset=-5&limit=-1"), { offset: 0, limit: 20 }, "negatives are junk");
  assert.deepEqual(q("offset=1.5"), { offset: 0, limit: 20 });
  assert.deepEqual(q("offset=99999999999"), { offset: 0, limit: 20 }, "absurdly long numbers are junk");
});

test("loading more: appended in order, an id already shown is skipped, the total comes from the server", () => {
  const first = page(["a", "b", "c"], 7);
  const more = mergePage(first, page(["d", "e"], 7));
  assert.deepEqual(more.items.map((i) => i.id), ["a", "b", "c", "d", "e"]);
  assert.equal(more.total, 7);
  assert.equal(leftOf(more), 2);

  // a note added elsewhere meanwhile pushed the list down: the page repeats "c"
  const shifted = mergePage(first, page(["c", "d", "e"], 8));
  assert.deepEqual(shifted.items.map((i) => i.id), ["a", "b", "c", "d", "e"], "no id twice");
  assert.equal(shifted.total, 8);

  assert.deepEqual(mergePage(null, page(["x"], 1)), page(["x"], 1), "the very first page");
});

test("an empty answer ends the list, so 'Show more' can never loop", () => {
  const stuck = mergePage(page(["a", "b"], 5), page([], 5));
  assert.equal(stuck.total, 2);
  assert.equal(leftOf(stuck), 0);
});

test("a saved note goes to the top, once", () => {
  const cur = page(["b", "a"], 2);
  const next = addFirst(cur, item("c"), 3);
  assert.deepEqual(next.items.map((i) => i.id), ["c", "b", "a"]);
  assert.equal(next.total, 3);
  assert.deepEqual(addFirst(next, item("c"), 3).items.map((i) => i.id), ["c", "b", "a"], "the same note never shows twice");
  assert.deepEqual(addFirst(null, item("z"), 1), page(["z"], 1), "the first note of an empty journal");
});

test("'Show more' only exists past one page: nothing left means no button", () => {
  assert.equal(leftOf(page([], 0)), 0, "empty");
  assert.equal(leftOf(page(["a", "b"], 2)), 0, "all shown");
  assert.equal(leftOf(page(Array.from({ length: 20 }, (_, i) => `n${i}`), 20)), 0, "exactly one page: no button");
  assert.equal(leftOf(page(Array.from({ length: 20 }, (_, i) => `n${i}`), 21)), 1, "one more than a page: the button appears");
});

test("drafts live in memory only: kept, replaced, cleared, and an empty text is no draft", () => {
  assert.equal(getDraft("s1"), "");
  setDraft("s1", "half a thought");
  assert.equal(getDraft("s1"), "half a thought");
  assert.equal(getDraft("s2"), "", "one streakment's draft is not another's");
  setDraft("s1", "");
  assert.equal(getDraft("s1"), "", "clearing the box clears the draft");
  setDraft("s1", "again");
  clearDraft("s1");
  assert.equal(getDraft("s1"), "");
  const src = readFileSync(join(ROOT, "src", "lib", "drafts.ts"), "utf8");
  assert.equal(/localStorage|sessionStorage|indexedDB|document\.cookie/.test(src), false, "never written to storage");
});

test("a note is final: the journal route has a GET and a POST, and nothing that edits or deletes", () => {
  const src = readFileSync(join(ROOT, "src", "app", "api", "streaks", "[id]", "journal", "route.ts"), "utf8");
  const verbs = [...src.matchAll(/^export async function (\w+)/gm)].map((m) => m[1]).sort();
  assert.deepEqual(verbs, ["GET", "POST"]);
  assert.equal(/\b(update|delete)\s+(from\s+)?journal\b/i.test(src), false, "no UPDATE or DELETE on the journal table");
});

test("schema.sql: the journal is a new table with its index, safe to run again, and no ALTER", () => {
  const sql = readFileSync(join(ROOT, "schema.sql"), "utf8");
  assert.ok(/create table if not exists journal\b/i.test(sql));
  assert.ok(/create index if not exists journal_streak_idx/i.test(sql));
  assert.ok(/references streaks\(id\) on delete cascade/i.test(sql.slice(sql.indexOf("create table if not exists journal"))));
  assert.equal(/alter\s+table/i.test(sql), false);
});
