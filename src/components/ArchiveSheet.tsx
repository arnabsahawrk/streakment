"use client";

import {
  ARCHIVE_PAGE,
  CONTROLS_FROM,
  DEFAULT_PREFS,
  LAYER_PAINTS,
  OUTCOME_LABELS,
  OUTCOME_PAINTS,
  TYPE_OPTIONS,
  badgesOf,
  countByType,
  filterArchive,
  normalizePrefs,
  outcomeOptionsFor,
  sortArchive,
  sortOptionsFor,
  type ArchivePrefs,
} from "@/lib/archive";
import { archiveCache, CACHE_MS } from "@/lib/cache";
import { useDisplay } from "@/lib/clock";
import { dayWord, fmtNum, typeLabel } from "@/lib/format";
import { resultOf } from "@/lib/progress";
import { get } from "@/lib/request";
import { kindOf } from "@/lib/streak";
import { FAILED_PAINT, SUCCEEDED_PAINT } from "@/lib/tiers";
import type { Streak } from "@/lib/types";
import { Search, X } from "lucide-react";
import { AnimatePresence } from "motion/react";
import { useEffect, useMemo, useState } from "react";
import HistorySheet from "./HistorySheet";
import Loading from "./Loading";
import Modal from "./Modal";
import Pill from "./Pill";
import SelectBox from "./SelectBox";

const DT = "text-[10px] uppercase tracking-wide text-paper-dim";
const TONE = { succeeded: SUCCEEDED_PAINT.solid, failed: FAILED_PAINT.solid, archived: "#F2ECE3" } as const;

/** One read, kept for 60 seconds in memory and dropped on any change (see
 *  dropCaches). Reopening the archive costs no database read. */
const cached = (): Streak[] | null =>
  archiveCache.data && Date.now() - archiveCache.at < CACHE_MS ? (archiveCache.data as Streak[]) : null;

/** Everything that has ended: archived Challenges and Legends, and Infinite
 *  streakments that were stopped for good. Every card opens with its pills,
 *  each in the colour of what it says (the milestone a Legend reached, Legend,
 *  Succeeded or Failed, Infinite), and the list can be filtered by type,
 *  narrowed by outcome, searched and sorted. The sort and outcome choices
 *  change with the filter. It always opens on All, newest first.
 *
 *  Built to keep working when the archive gets long: only a page of cards is
 *  drawn at a time ("Show more" appears only once there are more than a page),
 *  and the filter, sort and search bar only appears once there is enough to
 *  need it. The numbers are the capped ones (never past the goal, never past 365). */
export default function ArchiveSheet({ onClose }: { onClose: () => void }) {
  const [items, setItems] = useState<Streak[] | null>(cached);
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [openId, setOpenId] = useState<string | null>(null);
  const [prefs, setPrefsState] = useState<ArchivePrefs>(DEFAULT_PREFS);
  const [query, setQueryState] = useState("");
  const [page, setPage] = useState(ARCHIVE_PAGE);
  const d = useDisplay();

  useEffect(() => {
    if (items) return;
    let off = false;
    get<Streak[]>("/api/streaks?archived=true").then((r) => {
      if (off) return;
      if (r.ok) {
        const rows = Array.isArray(r.data) ? r.data : [];
        archiveCache.at = Date.now();
        archiveCache.data = rows;
        setItems(rows);
      } else setFailed(true);
    });
    return () => {
      off = true;
    };
  }, [items, attempt]);

  // Any change to what is shown starts again from the first page.
  function setPrefs(next: Partial<ArchivePrefs>) {
    setPrefsState((p) => normalizePrefs({ ...p, ...next }));
    setPage(ARCHIVE_PAGE);
  }
  function setQuery(q: string) {
    setQueryState(q);
    setPage(ARCHIVE_PAGE);
  }

  const counts = useMemo(() => countByType(items ?? []), [items]);
  const results = useMemo(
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
    const showControls = items.length >= CONTROLS_FROM;
    const visible = results.slice(0, page);
    const left = results.length - visible.length;
    body = (
      <>
        {showControls && (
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

            {outcomes.length > 0 && (
              <div className="mb-3 flex flex-wrap gap-1.5" role="group" aria-label="Outcome">
                {outcomes.map((o) => {
                  const on = prefs.outcome === o;
                  const paint = OUTCOME_PAINTS[o];
                  return (
                    <button
                      key={o}
                      aria-pressed={on}
                      // Tapping the picked pill again lets it go.
                      onClick={() => setPrefs({ outcome: on ? null : o })}
                      className={`press rounded-full border px-3 py-1 text-[11px] transition-colors ${
                        on ? "font-semibold" : "border-ember-line text-paper-dim hover:text-paper"
                      }`}
                      style={on ? { color: paint.solid, borderColor: paint.solid, background: paint.glow } : undefined}
                    >
                      {OUTCOME_LABELS[o]}
                    </button>
                  );
                })}
              </div>
            )}

            <p className="mb-3 flex items-center justify-between text-[11px] text-paper-dim" aria-live="polite">
              <span>
                {results.length} of {items.length}
              </span>
              {dirty && (
                <button onClick={clearFilters} className="press text-flame hover:text-paper">
                  Clear filters
                </button>
              )}
            </p>
          </>
        )}

        {results.length === 0 ? (
          <p className="pb-4 text-sm text-paper-dim">Nothing matches. Try another filter, or clear the search.</p>
        ) : (
          <ul key={`${prefs.type}-${prefs.sort}-${prefs.outcome}`} className="flex flex-col gap-5 pb-1">
            {visible.map((s, idx) => {
              const kind = kindOf(s);
              const badges = badgesOf(s);
              const result = resultOf(s);
              const startedAt = kind === "infinite" ? (s.start_date ?? s.created_at) : s.created_at;
              const endedAt = s.archived_at ?? s.stopped_at;
              return (
                <li
                  key={s.id}
                  className="sm-rise rounded-xl border bg-ash p-4"
                  style={{ borderColor: `${badges[0].paint.solid}3A`, animationDelay: `${Math.min(idx % ARCHIVE_PAGE, 8) * 55}ms` }}
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <h3 className="min-w-0 break-words font-semibold">{s.name}</h3>
                    <span
                      className="shrink-0 font-mono text-[10px] uppercase tracking-wide"
                      style={{ color: LAYER_PAINTS[kind].solid }}
                    >
                      {typeLabel(kind)}
                    </span>
                  </div>

                  <div className="mt-2.5 flex flex-wrap gap-1.5">
                    {badges.map((b) => (
                      <Pill key={b.label} paint={b.paint}>
                        {b.label}
                      </Pill>
                    ))}
                  </div>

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

                  {kind !== "infinite" && (
                    <button onClick={() => setOpenId(s.id)} className="press mt-3 text-[11px] text-flame hover:text-paper">
                      The journey →
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        )}

        {left > 0 && (
          <button
            onClick={() => setPage((n) => n + ARCHIVE_PAGE)}
            className="press mx-auto mb-1 mt-5 block rounded-full border border-ember-line px-5 py-2 text-xs text-paper-dim hover:border-flame hover:text-paper"
          >
            Show {Math.min(ARCHIVE_PAGE, left)} more · {left} left
          </button>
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
