/** A solid stand-in for "this colour at `amount` over `over`": for the places
 *  that cannot use transparency (a gradient hairline needs an opaque fill
 *  inside it, and many mail apps ignore alpha). */
export function blend(hex: string, amount: number, over = "#1C1815"): string {
  const mix = (i: number) => {
    const a = parseInt(hex.slice(i, i + 2), 16);
    const b = parseInt(over.slice(i, i + 2), 16);
    return Math.round(b + (a - b) * amount).toString(16).padStart(2, "0");
  };
  return `#${mix(1)}${mix(3)}${mix(5)}`;
}
