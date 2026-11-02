"use client";

import { useDisplay } from "@/lib/clock";
import {
  OUTCOME_LABELS,
  TYPE_OPTIONS,
  badgeOf,
  countByType,
  filterArchive,
  normalizePrefs,
  outcomeOptionsFor,
  sortArchive,
  sortOptionsFor,
  DEFAULT_PREFS,
  type ArchivePrefs,
} from "@/lib/archive";
import { dayWord, fmtNum, typeLabel } from "@/lib/format";
import { resultOf } from "@/lib/progress";
import { get } from "@/lib/request";
import { kindOf } from "@/lib/streak";
import type { Streak } from "@/lib/types";
import { Search, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import HistorySheet from "./HistorySheet";
import Loading from "./Loading";
import Modal from "./Modal";
import SelectBox from "./SelectBox";

const DT = "text-[10px] uppercase tracking-wide text-paper-dim";
const TONE = { succeeded: "#FFC233", failed: "#F0877F", archived: "#F2ECE3" } as const;

/** Everything that has ended: archived Challenges and Legends, and Infinite
 *  streakments that were stopped for good. Every card opens with one
 *  highlight (Succeeded or Failed; the milestone a Legend reached, or
 *  Infinite; Stopped), and the list can be filtered by type, narrowed by
 *  outcome, searched and sorted. The sort choices change with the filter. It
 *  always opens on All, newest first. The numbers are the capped ones (never
 *  past the goal, never past 365). */
export default function ArchiveSheet({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<Streak[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [prefs, setPrefsState] = useState<ArchivePrefs>(DEFAULT_PREFS);
  const [query, setQuery] = useState("");
  const d = useDisplay();

  useEffect(() => {
    let off = false;
    get<Streak[]>("/api/streaks?archived=true").then((r) => {
      if (off) return;
      if (r.ok) setItems(Array.isArray(r.data) ? r.data : []);
      else setFailed(true);
    });
    return () => {
      off = true;
    };
  }, [attempt]);

  function setPrefs(next: Partial<ArchivePrefs>) {
    setPrefsState((p) => normalizePrefs({ ...p, ...next }));
  }

  const counts = useMemo(() => countByType(items ?? []), [items]);
  const shown = useMemo(
    () => sortArchive(filterArchive(items ?? [], { type: prefs.type, outcome: prefs.outcome, query }), prefs.sort),
    [items, prefs, query],
  );
  const outcomes = outcomeOptionsFor(prefs.type);
  const dirty =
    prefs.type !== DEFAULT_PREFS.type ||
    prefs.sort !== DEFAULT_PREFS.sort ||
    prefs.outcome !== DEFAULT_PREFS.outcome ||
    query.trim() !== "";

  function clearFilters() {
    setQuery("");
    setPrefs(DEFAULT_PREFS);
  }

  let body;
  if (failed) {
    body = (
      <div className="pb-4 text-center">
        <p className="mb-4 text-sm text-paper-dim">Couldn&apos;t load the archive.</p>
        <button
          onClick={() => {
            setFailed(false);
            setAttempt((a) => a + 1);
          }}
          className="press rounded-full border border-ember-line px-5 py-2 text-sm hover:border-flame"
        >
          Try again
        </button>
      </div>
    );
  } else if (items === null) {
    body = <Loading label="Loading" />;
  } else if (items.length === 0) {
    body = (
      <p className="pb-4 text-sm text-paper-dim">Nothing archived yet. Finished streakments land here, whole story attached.</p>
    );
  } else {
    body = (
      <>
        <div className="mb-3 grid grid-cols-1 gap-2 min-[440px]:grid-cols-2">
          <SelectBox
            label="Filter"
            value={prefs.type}
            options={TYPE_OPTIONS.map((t) => ({ key: t.key, label: `${t.label} (${counts[t.key]})` }))}
            onChange={(type) => setPrefs({ type })}
          />
          <SelectBox label="Sort" value={prefs.sort} options={sortOptionsFor(prefs.type)} onChange={(sort) => setPrefs({ sort })} />
        </div>

        <div className="relative mb-3">
          <Search size={14} aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-paper-dim" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Search name, why or note"
            aria-label="Search the archive"
            className="w-full rounded-lg border border-ember-line bg-ash py-2 pl-9 pr-9 text-sm focus:border-flame focus:outline-none"
          />
          {query && (
            <button
              onClick={() => setQuery("")}
              aria-label="Clear the search"
              className="press absolute right-1 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center text-paper-dim hover:text-paper"
            >
              <X size={14} />
            </button>
          )}
        </div>

        {outcomes.length > 1 && (
          <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Outcome">
            {outcomes.map((o) => (
              <button
                key={o}
                aria-pressed={prefs.outcome === o}
                onClick={() => setPrefs({ outcome: o })}
                className={`press rounded-full border px-3 py-1 text-[11px] transition-colors ${
                  prefs.outcome === o ? "border-flame bg-flame/10 text-paper" : "border-ember-line text-paper-dim hover:text-paper"
                }`}
              >
                {OUTCOME_LABELS[o]}
              </button>
            ))}
          </div>
        )}

        <p className="mb-3 flex items-center justify-between text-[11px] text-paper-dim" aria-live="polite">
          <span>
            {shown.length} of {items.length}
          </span>
          {dirty && (
            <button onClick={clearFilters} className="press text-flame hover:text-paper">
              Clear filters
            </button>
          )}
        </p>

        {shown.length === 0 ? (
          <p className="pb-4 text-sm text-paper-dim">Nothing matches. Try another filter, or clear the search.</p>
        ) : (
          <ul key={`${prefs.type}-${prefs.sort}-${prefs.outcome}`} className="flex flex-col gap-5 pb-1">
            {shown.map((s, idx) => {
              const kind = kindOf(s);
              const badge = badgeOf(s);
              const result = resultOf(s);
              const startedAt = kind === "infinite" ? (s.start_date ?? s.created_at) : s.created_at;
              const endedAt = s.archived_at ?? s.stopped_at;
              return (
                <li
                  key={s.id}
                  className="sm-rise rounded-xl border bg-ash p-4"
                  style={{ borderColor: `${badge.paint.solid}3A`, animationDelay: `${Math.min(idx, 8) * 55}ms` }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words font-semibold">{s.name}</h3>
                    <span className="shrink-0 rounded-full border border-ember-line px-2 py-0.5 font-mono text-[10px] uppercase tracking-wide text-paper-dim">
                      {typeLabel(kind)}
                    </span>
                  </div>

                  <span
                    className="mt-2.5 inline-flex items-center rounded-full border px-3 py-0.5 text-[11px] font-semibold"
                    style={{ color: badge.paint.solid, borderColor: `${badge.paint.solid}77`, background: badge.paint.glow }}
                  >
                    {badge.label}
                  </span>

                  <p className="prose-text mt-2 text-xs text-paper-dim">{s.why_note}</p>

                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                    <div>
                      <dt className={DT}>Started</dt>
                      <dd>{d.date(startedAt)}</dd>
                    </div>
                    <div>
                      <dt className={DT}>{kind === "infinite" ? "Stopped" : "Archived"}</dt>
                      <dd>{endedAt ? d.date(endedAt) : "—"}</dd>
                    </div>
                    <div className="col-span-2">
                      <dt className={DT}>Result</dt>
                      <dd style={{ color: TONE[result.tone] }}>{result.text}</dd>
                    </div>
                    {kind === "legend" && (
                      <>
                        <div>
                          <dt className={DT}>Failed</dt>
                          <dd>{s.fail_count}</dd>
                        </div>
                        <div>
                          <dt className={DT}>Best</dt>
                          <dd>{s.max_streak > 0 ? `${fmtNum(s.max_streak)} ${dayWord(s.max_streak)}` : "—"}</dd>
                        </div>
                      </>
                    )}
                  </dl>

                  {s.archive_reason && (
                    <div className="mt-3 border-t border-ember-line pt-3">
                      <p className={DT}>Closing note</p>
                      <p className="prose-text mt-1 text-xs text-paper">{s.archive_reason}</p>
                    </div>
                  )}

                  {kind === "legend" && (
                    <button onClick={() => setOpenId(s.id)} className="press mt-3 text-[11px] text-flame hover:text-paper">
                      The journey →
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}
      </>
    );
  }

  return (
    <>
      <Modal title="Archive" onClose={onClose} wide>
        {body}
      </Modal>
      <AnimatePresence>
        {openId && <HistorySheet key={openId} streakId={openId} onClose={() => setOpenId(null)} />}
      </AnimatePresence>
    </>
  );
}
