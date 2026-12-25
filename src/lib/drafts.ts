/** Notes being written, held only in this page's memory (never in storage, so
 *  nothing about them is left on the device). A note isn't lost to a stray tap on
 *  the backdrop, a swipe down, or a look at the Failed tab; a reload or closing the
 *  tab drops it, and saving clears it. */
const drafts = new Map<string, string>();

export const getDraft = (id: string): string => drafts.get(id) ?? "";

export function setDraft(id: string, text: string): void {
  if (text) drafts.set(id, text);
  else drafts.delete(id);
}

export function clearDraft(id: string): void {
  drafts.delete(id);
}
