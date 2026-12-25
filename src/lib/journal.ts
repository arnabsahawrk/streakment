import { LIMITS } from "./limits";
import type { Page } from "./types";

/** Notes and fails are read a page at a time, so a long journal never loads whole. */
export const JOURNEY_PAGE = 20;

/** Words in a text: runs of anything that isn't a space or a line break. */
export function countWords(text: string): number {
  const t = text.trim();
  return t === "" ? 0 : t.split(/\s+/).length;
}

/** Cuts `text` right after its `max`-th word. Anything within the limit comes back
 *  unchanged (spaces and new lines included), so typing and pasting both stay
 *  natural while the limit still holds. */
export function clampWords(text: string, max: number): string {
  const word = /\S+/g;
  let seen = 0;
  let end = 0;
  let m: RegExpExecArray | null;
  while ((m = word.exec(text)) !== null) {
    seen++;
    if (seen > max) return text.slice(0, end);
    end = m.index + m[0].length;
  }
  return text;
}

export type EntryCheck = { ok: true; body: string } | { ok: false; error: string };

/** The one check for a note. The API runs it (and the screen mirrors it), so a note
 *  that is too long is refused rather than quietly cut short. */
export function checkEntry(raw: unknown): EntryCheck {
  const body = typeof raw === "string" ? raw.trim() : "";
  if (!body) return { ok: false, error: "Write something first." };
  if (body.length > LIMITS.journalChars || countWords(body) > LIMITS.journal) {
    return { ok: false, error: `Keep a note to ${LIMITS.journal} words.` };
  }
  return { ok: true, body };
}

/** `?offset=` and `?limit=` of a page request, kept inside sane bounds. */
export function pageParams(params: URLSearchParams): { offset: number; limit: number } {
  const whole = (value: string | null, fallback: number) =>
    value !== null && /^\d{1,9}$/.test(value) ? Number(value) : fallback;
  return {
    offset: whole(params.get("offset"), 0),
    limit: Math.min(50, Math.max(1, whole(params.get("limit"), JOURNEY_PAGE))),
  };
}

/** Adds the next page to what is already shown. A note added in the meantime (here
 *  or on another device) pushes the list down by one, so an id that is already
 *  shown is skipped instead of showing twice. Nothing is ever deleted, so nothing
 *  can be skipped over either. An empty answer ends the list. */
export function mergePage<T extends { id: string }>(current: Page<T> | null, next: Page<T>): Page<T> {
  const items = current?.items ?? [];
  const have = new Set(items.map((i) => i.id));
  const fresh = next.items.filter((i) => !have.has(i.id));
  return { items: [...items, ...fresh], total: next.items.length === 0 ? items.length : next.total };
}

/** A note just saved goes to the top of the list. */
export function addFirst<T extends { id: string }>(current: Page<T> | null, item: T, total: number): Page<T> {
  const items = current?.items ?? [];
  return { items: items.some((i) => i.id === item.id) ? items : [item, ...items], total };
}

/** How many are still to load. Zero hides the "Show more" button. */
export function leftOf(page: Page<unknown>): number {
  return Math.max(0, page.total - page.items.length);
}
