/** Two screens keep their last answer for a minute, so opening them twice is
 *  instant and costs no database read: Stats, and the Archive (the one list
 *  that only ever grows). Any change to a streakment drops both, so what you
 *  see is never stale on this device. */
export const statsCache: { at: number; data: unknown } = { at: 0, data: null };
export const archiveCache: { at: number; data: unknown } = { at: 0, data: null };

/** How long either answer is trusted. */
export const CACHE_MS = 60_000;

export function dropCaches() {
  statsCache.at = 0;
  statsCache.data = null;
  archiveCache.at = 0;
  archiveCache.data = null;
}
