"use client";

import { clearDraft, getDraft, setDraft } from "@/lib/drafts";
import { clampWords, countWords } from "@/lib/journal";
import { LIMITS } from "@/lib/limits";
import { send } from "@/lib/request";
import type { JournalEntry } from "@/lib/types";
import { useState, type KeyboardEvent } from "react";
import { ErrorLine, FIELD } from "./DialogParts";

/** The box under the journal: write a note, save it. A saved note is final (no way
 *  to edit or delete it) and carries its own date and time. What is typed is kept
 *  in memory while the Journey is open and shut, so a stray tap outside never costs
 *  a long note; saving clears it. */
export default function JournalComposer({
  streakId,
  onSaved,
}: {
  streakId: string;
  /** The saved note, and how many notes there are now. */
  onSaved: (item: JournalEntry, total: number) => void;
}) {
  const [text, setText] = useState(() => getDraft(streakId));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const words = countWords(text);
  const near = words > LIMITS.journal * 0.9;
  const canSave = words > 0 && !busy;

  function change(value: string) {
    const next = clampWords(value, LIMITS.journal);
    setText(next);
    setDraft(streakId, next);
    if (err) setErr(null);
  }

  async function save() {
    if (!canSave) return;
    setBusy(true);
    setErr(null);
    const r = await send<{ item: JournalEntry; total: number }>(`/api/streaks/${streakId}/journal`, "POST", { body: text });
    setBusy(false);
    if (!r.ok) {
      setErr(r.error);
      return;
    }
    clearDraft(streakId);
    setText("");
    onSaved(r.data.item, r.data.total);
  }

  function onKey(e: KeyboardEvent<HTMLTextAreaElement>) {
    if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) {
      e.preventDefault();
      void save();
    }
  }

  return (
    <div>
      <textarea
        value={text}
        onChange={(e) => change(e.target.value)}
        onKeyDown={onKey}
        readOnly={busy}
        rows={3}
        placeholder="What am I going through? What pulled me? What am I proud of?"
        aria-label="New note"
        className={`${FIELD} resize-none`}
      />
      <div className="mt-2 flex items-center justify-between gap-3">
        <span className={`font-mono text-[11px] tabular-nums ${near ? "text-flame" : "text-paper-dim"}`}>
          {words}/{LIMITS.journal} words
        </span>
        <button
          type="button"
          onClick={save}
          disabled={!canSave}
          className="press shrink-0 rounded-lg bg-flame px-5 py-2 text-sm font-semibold text-ash disabled:opacity-40"
        >
          {busy ? "Saving…" : "Save note"}
        </button>
      </div>
      <p className="mt-1.5 text-[11px] text-paper-dim">Saved with its date and time. It can&apos;t be edited.</p>
      <ErrorLine text={err} />
    </div>
  );
}
