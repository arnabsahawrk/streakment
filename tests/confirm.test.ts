import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { sameName } from "../src/lib/confirm";

test("the name check: the name as it looks always matches", () => {
  assert.equal(sameName("No mindless scrolling", "No mindless scrolling"), true);
  assert.equal(sameName("no mindless scrolling", "No mindless scrolling"), true, "capital letters don't matter");
  assert.equal(sameName("  No   mindless  scrolling  ", "No mindless scrolling"), true, "extra spaces don't matter");
  assert.equal(sameName("No mindless scrolling", "  No mindless   scrolling "), true);
});

test("the name check: what a phone keyboard swaps in on its own still matches", () => {
  assert.equal(sameName("Don\u2019t scroll", "Don't scroll"), true, "curly apostrophe");
  assert.equal(sameName("Don't scroll", "Don\u2019t scroll"), true);
  assert.equal(sameName("\u201CRead\u201D daily", '"Read" daily'), true, "curly quotes");
  assert.equal(sameName("Wait\u2026", "Wait..."), true, "ellipsis");
  assert.equal(sameName("Plan \u2014 do", "Plan -- do"), true, "em dash for two hyphens");
  assert.equal(sameName("Plan \u2013 do", "Plan - do"), true, "en dash");
  assert.equal(sameName("Read\u00A0daily", "Read daily"), true, "non-breaking space");
  assert.equal(sameName("Caf\u00E9", "Cafe\u0301"), true, "composed and decomposed accents");
});

test("the name check: anything else does not match", () => {
  assert.equal(sameName("", "No mindless scrolling"), false);
  assert.equal(sameName("   ", "No mindless scrolling"), false);
  assert.equal(sameName("No mindless", "No mindless scrolling"), false, "only part of it");
  assert.equal(sameName("No mindless scrolling!", "No mindless scrolling"), false, "something extra");
  assert.equal(sameName("No mindlessscrolling", "No mindless scrolling"), false, "a space missing");
  assert.equal(sameName("Read daily", "Read dailies"), false);
  assert.equal(sameName("", ""), false, "an empty name never matches, even an empty answer");
});

// The one rule of this feature: the name is asked at exactly one moment, when a
// streakment that has reached its succeeded date is marked Failed (the late Failed).
test("only the late-Failed dialog asks for the name", () => {
  const src = readFileSync(join(__dirname, "..", "src", "components", "Dialogs.tsx"), "utf8");
  const parts = src.split(/^export function /m).slice(1);
  const asking = parts
    .filter((part) => part.includes("<ConfirmName"))
    .map((part) => part.slice(0, part.indexOf("(")))
    .sort();
  assert.deepEqual(asking, ["FailSucceededDialog"]);
  const all = parts.map((part) => part.slice(0, part.indexOf("(")));
  for (const never of [
    "FinishDialog",
    "ArchiveInfiniteDialog",
    "FailLegendDialog",
    "FailChallengeDialog",
    "ArchiveEarlyDialog",
    "StopDialog",
    "RenameDialog",
  ]) {
    assert.ok(all.includes(never), `${never} still exists`);
    assert.equal(asking.includes(never), false, `${never} must never ask for the name`);
  }
});

test("only the late Failed is handed the name, and a running card never opens it", () => {
  const card = readFileSync(join(__dirname, "..", "src", "components", "StreakCard.tsx"), "utf8");
  const window = (dialog: string) => {
    const at = card.indexOf(`<${dialog}`);
    assert.ok(at > -1, `${dialog} is rendered`);
    return card.slice(at, card.indexOf("/>", at)); // just this dialog's own props
  };
  assert.ok(window("FailSucceededDialog").includes("name={streak.name}"), "the late Failed gets the name");
  for (const dialog of ["FinishDialog", "ArchiveInfiniteDialog", "FailChallengeDialog", "FailLegendDialog", "ArchiveEarlyDialog"]) {
    assert.equal(window(dialog).includes("name={streak.name}"), false, `${dialog} must not get the name`);
  }
  assert.ok(card.includes('open(v.isSucceeded ? "failLate" : "fail")'), "the late Failed opens only from a succeeded card");
});

test("the days it really lasted is optional: leaving it empty sends no days", () => {
  const card = readFileSync(join(__dirname, "..", "src", "components", "StreakCard.tsx"), "utf8");
  assert.ok(card.includes("{ note, late: true }"), "a late Failed with no days is sent without the days");
  const dialogs = readFileSync(join(__dirname, "..", "src", "components", "Dialogs.tsx"), "utf8");
  assert.ok(dialogs.includes("known ? n : undefined"), "an empty field gives undefined");
});
