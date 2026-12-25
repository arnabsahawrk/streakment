/** The name check, asked at exactly one moment: marking Failed a streakment that
 *  has already reached its succeeded date. It never appears on a normal Failed,
 *  Finish and Archive, Archive and Infinite, an early archive, Stop or Rename.
 *
 *  It is forgiving only about what a phone keyboard does on its own: capital
 *  letters, curly quotes and dashes, an ellipsis, odd spaces. So typing the name
 *  as it looks always works, while typing anything else never does. */
const plain = (text: string): string =>
  text
    .normalize("NFC")
    .replace(/[\u2018\u2019\u201B\u2032]/g, "'")
    .replace(/[\u201C\u201D\u201F\u2033]/g, '"')
    .replace(/\u2026/g, "...")
    .replace(/[\u2010-\u2015\u2212]/g, "-")
    .replace(/-+/g, "-")
    .replace(/[\u00A0\u2000-\u200B\u202F\u205F\u3000]/g, " ")
    .replace(/\s+/g, " ")
    .trim()
    .toLowerCase();

/** Does what was typed match the streakment's name? */
export function sameName(typed: string, name: string): boolean {
  const want = plain(name);
  return want.length > 0 && plain(typed) === want;
}
