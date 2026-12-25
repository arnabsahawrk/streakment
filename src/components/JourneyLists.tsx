"use client";

import { useDisplay } from "@/lib/clock";
import { dayWord, fmtNum } from "@/lib/format";
import { JOURNEY_PAGE, leftOf } from "@/lib/journal";
import type { FailEntry, JournalEntry, Page } from "@/lib/types";

/** "Show 20 more · 25 left". It only exists once there is more than what is shown,
 *  so a short list never has one. */
function ShowMore({
  left,
  loading,
  error,
  onClick,
}: {
  left: number;
  loading: boolean;
  error: string | null;
  onClick: () => void;
}) {
  if (left <= 0) return null;
  return (
    <div className="pb-2 pt-1 text-center">
      <button
        onClick={onClick}
        disabled={loading}
        className="press mx-auto rounded-full border border-ember-line px-5 py-2 text-xs text-paper-dim hover:border-flame hover:text-paper disabled:opacity-40"
      >
        {loading ? "Loading…" : `Show ${Math.min(JOURNEY_PAGE, left)} more · ${left} left`}
      </button>
      {error && (
        <p role="alert" className="mt-2 text-xs text-red-400">
          {error}
        </p>
      )}
    </div>
  );
}

/** The notes, newest first, each with the date and time it was written. They are
 *  final: nothing here edits or deletes one. */
export function JournalList({
  page,
  locked,
  loading,
  error,
  onMore,
}: {
  page: Page<JournalEntry>;
  /** The streakment is archived: no more notes can be added. */
  locked: boolean;
  loading: boolean;
  error: string | null;
  onMore: () => void;
}) {
  const d = useDisplay();
  return (
    <div>
      {page.items.length === 0 ? (
        <p className="pb-3 text-sm text-paper-dim">
          {locked ? "No notes were kept." : "No notes yet. Write what I'm going through, what pulls me, what I'm proud of."}
        </p>
      ) : (
        <ul className="flex flex-col gap-3 pb-3">
          {page.items.map((e, i) => (
            <li
              key={e.id}
              className="sm-rise rounded-xl border border-ember-line bg-ash p-3.5"
              style={{ animationDelay: `${Math.min(i, 6) * 40}ms` }}
            >
              <p className="font-mono text-[11px] text-paper-dim">{d.dateTime(e.created_at)}</p>
              <p className="prose-text mt-1.5 whitespace-pre-wrap text-sm text-paper">{e.body}</p>
            </li>
          ))}
        </ul>
      )}
      <ShowMore left={leftOf(page)} loading={loading} error={error} onClick={onMore} />
      {locked && page.items.length > 0 && (
        <p className="pb-1 text-center text-[11px] text-paper-dim">Archived. The journal is locked.</p>
      )}
    </div>
  );
}

/** Every time a Legend failed, newest first: the days it reached, when the run began
 *  and ended, and what happened. */
export function FailList({
  page,
  loading,
  error,
  onMore,
}: {
  page: Page<FailEntry>;
  loading: boolean;
  error: string | null;
  onMore: () => void;
}) {
  const d = useDisplay();
  return (
    <div>
      {page.items.length === 0 ? (
        <p className="pb-2 text-sm text-paper-dim">Never failed.</p>
      ) : (
        <ul className="flex flex-col gap-3 pb-2">
          {page.items.map((f, i) => (
            <li
              key={f.id}
              className="sm-rise border-b border-ember-line pb-3 last:border-0"
              style={{ animationDelay: `${Math.min(i, 8) * 45}ms` }}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <span className="font-mono text-sm">
                  {fmtNum(f.streak_reached)} {dayWord(f.streak_reached)}
                </span>
                <span className="text-[11px] text-paper-dim">
                  {d.date(f.run_start)} → {d.dateTime(f.failed_at)}
                </span>
              </div>
              {f.note && <p className="prose-text mt-1 text-xs text-paper-dim">{f.note}</p>}
            </li>
          ))}
        </ul>
      )}
      <ShowMore left={leftOf(page)} loading={loading} error={error} onClick={onMore} />
    </div>
  );
}
