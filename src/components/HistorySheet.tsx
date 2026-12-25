"use client";

import { now, useDisplay } from "@/lib/clock";
import { dayWord, fmtNum, typeLabel } from "@/lib/format";
import { JOURNEY_PAGE, addFirst, mergePage } from "@/lib/journal";
import { resultOf, viewOf } from "@/lib/progress";
import { get } from "@/lib/request";
import { FAILED_PAINT, SUCCEEDED_PAINT } from "@/lib/tiers";
import type { FailEntry, JournalEntry, JourneyData, Page } from "@/lib/types";
import { useEffect, useId, useRef, useState, type Dispatch, type SetStateAction } from "react";
import JournalComposer from "./JournalComposer";
import { FailList, JournalList } from "./JourneyLists";
import Loading from "./Loading";
import Modal from "./Modal";
import Tabs, { CountBadge } from "./Tabs";

const DT = "text-[11px] uppercase tracking-wide text-paper-dim";
const TONE = { succeeded: SUCCEEDED_PAINT.solid, failed: FAILED_PAINT.solid, archived: "#F2ECE3" } as const;

type TabKey = "journal" | "fails";

/** The journey of one streakment, running or archived.
 *
 *  - Become Legend: two tabs, Journal and Failed, each with its count (a zero shows
 *    too). The Journal tab lists the notes, newest first, with a box pinned under
 *    it to write the next one; the Failed tab lists every time it failed.
 *  - Accept Challenge: it fails once and ends, so there is no failed history: the
 *    same sheet with the journal alone, no tabs and no failed count.
 *  - Archived (either): the story is read-only, so the box is gone.
 *
 *  Nothing loads whole. The sheet opens with the first page of each list and its
 *  total; "Show more" asks for the next page, and only exists once there is more
 *  than a page. */
export default function HistorySheet({ streakId, onClose }: { streakId: string; onClose: () => void }) {
  const [data, setData] = useState<JourneyData | null>(null);
  const [loadError, setLoadError] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [tab, setTab] = useState<TabKey>("journal");
  const [journal, setJournal] = useState<Page<JournalEntry> | null>(null);
  const [fails, setFails] = useState<Page<FailEntry> | null>(null);
  const [loadingMore, setLoadingMore] = useState<TabKey | null>(null);
  const [moreError, setMoreError] = useState<string | null>(null);
  const idBase = useId();
  const top = useRef<HTMLDivElement>(null);
  const d = useDisplay();

  useEffect(() => {
    let off = false;
    get<JourneyData>(`/api/streaks/${streakId}/journey`).then((r) => {
      if (off) return;
      if (!r.ok) {
        setLoadError(true);
        return;
      }
      setData(r.data);
      setJournal(r.data.journal);
      setFails(r.data.fails);
    });
    return () => {
      off = true;
    };
  }, [streakId, attempt]);

  /** The next page of a list. The offset is how many are already shown, which stays
   *  right even after notes were added here: they sit at the top of the list on the
   *  server too. */
  async function loadMore<T extends { id: string }>(
    which: TabKey,
    page: Page<T> | null,
    setPage: Dispatch<SetStateAction<Page<T> | null>>,
  ) {
    if (!page || loadingMore) return;
    setLoadingMore(which);
    setMoreError(null);
    const path = which === "journal" ? "journal" : "fails";
    const r = await get<Page<T>>(`/api/streaks/${streakId}/${path}?offset=${page.items.length}&limit=${JOURNEY_PAGE}`);
    setLoadingMore(null);
    if (!r.ok) {
      setMoreError(r.error);
      return;
    }
    setPage((cur) => mergePage(cur, r.data));
  }

  /** A note was just saved: it goes to the top, and the list scrolls up to show it. */
  function saved(item: JournalEntry, total: number) {
    setJournal((cur) => addFirst(cur, item, total));
    requestAnimationFrame(() => top.current?.scrollIntoView({ block: "nearest" }));
  }

  if (!data) {
    return (
      <Modal title="Journey" onClose={onClose} wide>
        {loadError ? (
          <div className="pb-4 text-center">
            <p className="mb-4 text-sm text-paper-dim">Couldn&apos;t load the journey.</p>
            <button
              onClick={() => {
                setLoadError(false);
                setAttempt((a) => a + 1);
              }}
              className="press rounded-full border border-ember-line px-5 py-2 text-sm hover:border-flame"
            >
              Try again
            </button>
          </div>
        ) : (
          <Loading label="Loading" />
        )}
      </Modal>
    );
  }

  const s = data.streak;
  const v = viewOf(s, now());
  const result = s.archived ? resultOf(s) : null;
  const legend = v.kind === "legend";
  const journalReady = journal !== null && !data.journal_missing;
  const showComposer = tab === "journal" && !s.archived && journalReady;

  const journalPanel =
    journalReady && journal ? (
      <JournalList
        page={journal}
        locked={s.archived}
        loading={loadingMore === "journal"}
        error={tab === "journal" ? moreError : null}
        onMore={() => loadMore("journal", journal, setJournal)}
      />
    ) : (
      <p className="rounded-xl border border-dashed border-ember-line px-4 py-5 text-sm text-paper-dim">
        The journal isn&apos;t set up yet. Run section 6 of schema.sql in Neon, then open this again.
      </p>
    );

  return (
    <Modal
      title={s.name}
      onClose={onClose}
      wide
      footer={showComposer ? <JournalComposer streakId={streakId} onSaved={saved} /> : undefined}
    >
      <div className="sm-fade">
        <dl className="mb-5 grid grid-cols-2 gap-x-4 gap-y-3 text-sm">
          <div>
            <dt className={DT}>Type</dt>
            <dd>
              {typeLabel(v.kind)}
              {v.goalDays ? ` · ${fmtNum(v.goalDays)} ${dayWord(v.goalDays)}` : ""}
            </dd>
          </div>
          <div>
            <dt className={DT}>Started</dt>
            <dd>{d.date(s.created_at)}</dd>
          </div>

          {result ? (
            <div className="col-span-2">
              <dt className={DT}>Result</dt>
              <dd style={{ color: TONE[result.tone] }}>{result.text}</dd>
            </div>
          ) : v.kind === "challenge" ? (
            <div className="col-span-2">
              <dt className={DT}>Reached</dt>
              <dd>
                {fmtNum(v.days)} of {fmtNum(v.goalDays ?? 0)} {dayWord(v.goalDays ?? 0)}
              </dd>
            </div>
          ) : (
            <div>
              <dt className={DT}>{v.isPaused ? "Status" : "Since"}</dt>
              <dd>{v.isPaused || !s.start_date ? "Paused" : d.date(s.start_date)}</dd>
            </div>
          )}

          {legend && v.best !== null && (
            <div>
              <dt className={DT}>Best</dt>
              <dd>
                {fmtNum(v.best)} {dayWord(v.best)}
              </dd>
            </div>
          )}
          {s.archived && s.archived_at && (
            <div>
              <dt className={DT}>Archived</dt>
              <dd>{d.date(s.archived_at)}</dd>
            </div>
          )}
        </dl>

        {s.archive_reason && (
          <div className="mb-5 border-t border-ember-line pt-4">
            <p className={DT}>Closing note</p>
            <p className="prose-text mt-1 text-sm text-paper">{s.archive_reason}</p>
          </div>
        )}

        {legend ? (
          <>
            <div className="sticky top-0 z-10 bg-ash-raised pb-3 pt-1">
              <Tabs
                idBase={idBase}
                label="Journey"
                value={tab}
                onChange={(key) => {
                  setTab(key);
                  setMoreError(null);
                }}
                tabs={[
                  { key: "journal", label: "Journal", count: journal?.total ?? 0 },
                  { key: "fails", label: "Failed", count: fails?.total ?? 0 },
                ]}
              />
            </div>
            <div role="tabpanel" id={`${idBase}-panel-${tab}`} aria-labelledby={`${idBase}-tab-${tab}`}>
              <div ref={top} className="scroll-mt-16" />
              {tab === "journal"
                ? journalPanel
                : fails && (
                    <FailList
                      page={fails}
                      loading={loadingMore === "fails"}
                      error={moreError}
                      onMore={() => loadMore("fails", fails, setFails)}
                    />
                  )}
            </div>
          </>
        ) : (
          <div>
            <div className="mb-3 flex items-center gap-2">
              <span aria-hidden className="h-3 w-0.5 rounded-full bg-flame" />
              <p className="text-xs font-semibold uppercase tracking-wide text-paper-dim">Journal</p>
              <CountBadge count={journal?.total ?? 0} />
            </div>
            <div ref={top} className="scroll-mt-4" />
            {journalPanel}
          </div>
        )}
      </div>
    </Modal>
  );
}
