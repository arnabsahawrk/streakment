import { esc } from "./email";
import { blend } from "./color";
import { fmtNum } from "./format";
import { INFINITE_PAINT, TIERS, type Paint } from "./tiers";

/** The pieces every streakment email is built from. Nested tables with inline
 *  styles (no <style> block, no media queries), so one email looks the same in
 *  Gmail, Apple Mail and Outlook, on a phone and on a desktop. The rule that
 *  makes that possible: nothing is ever side by side except cells that are
 *  sized in percent, so nothing has to reflow.
 *
 *  Gradients appear only on shapes (the top band, the strips, the bars, the
 *  dots), each with a solid colour behind it for the mail apps that ignore
 *  gradients. Text is always a plain solid colour: gradient text
 *  (`color: transparent`) would vanish where it isn't supported. */

export const PAGE = "#14110E";
export const CARD = "#1C1815";
export const LINE = "#2E2620";
export const INK = "#F2ECE3";
export const DIM = "#A79C8C";
export const FAINT = "#7A6F62";
export const FLAME = "#FF6B35";
export const FONT = "-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,'Helvetica Neue',Arial,sans-serif";
export const MONO = "'SF Mono',SFMono-Regular,ui-monospace,Menlo,Consolas,'Roboto Mono','Courier New',monospace";
export const SERIF = "Georgia,'Times New Roman',serif";

/** Long names, long unbroken links and multi-line text wrap inside the card. */
export const WRAP = "word-break:break-word;overflow-wrap:anywhere;word-wrap:break-word;";

export { blend };

/** A gradient along `angle`, with the solid colour behind it as the fallback. */
export function shape(paint: Paint, angle: number): string {
  const stops = paint.stops.map((s) => `${s.color} ${s.at}%`).join(",");
  return `background-color:${paint.solid};background-image:linear-gradient(${angle}deg,${stops});`;
}

export const paragraphs = (text: string) => esc(text).replace(/\r?\n/g, "<br>");

/** One detail: its label, then its value, as two full-width rows. */
export function detail(label: string, valueHtml: string, last: boolean): string {
  return `<tr><td data-k="label" style="padding:14px 24px 0;font-family:${MONO};font-size:10px;line-height:1.4;letter-spacing:1.5px;text-transform:uppercase;color:${FAINT}">${esc(label)}</td></tr>
<tr><td data-k="value" style="padding:4px 24px 14px;${last ? "" : `border-bottom:1px solid ${LINE};`}font-family:${FONT};font-size:14px;line-height:1.55;color:${INK};${WRAP}">${valueHtml}</td></tr>`;
}

/** A small caption above a graphic, in the same voice as a detail's label. */
export function caption(text: string): string {
  return `<p style="margin:0 0 10px;font-family:${MONO};font-size:10px;line-height:1.4;letter-spacing:1.5px;text-transform:uppercase;color:${FAINT}">${esc(text)}</p>`;
}

/** Ten cells, one per milestone. Every one reached is in its own gradient;
 *  what is still ahead is dark. The day each begins on sits underneath. */
export function stepStrip(reachedDay: number, heroBg: string): string {
  const cells = TIERS.map((t, i) => {
    const reached = reachedDay >= t.min;
    const fill = reached ? shape(t, 90) : `background-color:${LINE};`;
    return `<td width="10%" height="8" style="width:10%;height:8px;line-height:8px;font-size:0;${i > 0 ? `border-left:3px solid ${heroBg};` : ""}${fill}">&nbsp;</td>`;
  }).join("");
  const labels = TIERS.map((t) => {
    const reached = reachedDay >= t.min;
    return `<td width="10%" align="center" style="width:10%;padding-top:6px;font-family:${MONO};font-size:9px;line-height:1.2;color:${reached ? t.solid : FAINT}">${t.min}</td>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:20px"><tr>${cells}</tr><tr>${labels}</tr></table>`;
}

/** A challenge has no ladder: a plain progress bar, and how far it has got. */
export function progressBar(done: number, goal: number, paint: Paint): string {
  const pct = goal > 0 ? Math.max(0, Math.min(100, Math.round((done / goal) * 100))) : 0;
  const fill = pct > 0 ? `<td width="${pct}%" height="8" style="width:${pct}%;height:8px;line-height:8px;font-size:0;${shape(paint, 90)}">&nbsp;</td>` : "";
  const rest = pct < 100 ? `<td height="8" style="height:8px;line-height:8px;font-size:0;background-color:${LINE}">&nbsp;</td>` : "";
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:20px"><tr>${fill}${rest}</tr>
<tr><td colspan="2" style="padding-top:6px;font-family:${MONO};font-size:10px;color:${DIM}">${fmtNum(done)} / ${fmtNum(goal)}</td></tr></table>`;
}

/** The ten milestones as a list: a dot in its own gradient, its name, and the
 *  day it begins on. One column, so it reads the same on any screen. */
export function roadmap(): string {
  const rows = TIERS.map(
    (t) => `<tr>
<td width="22" valign="middle" style="width:22px;padding:5px 0"><table role="presentation" cellpadding="0" cellspacing="0"><tr><td width="10" height="10" style="width:10px;height:10px;line-height:10px;font-size:0;border-radius:5px;${shape(t, 135)}">&nbsp;</td></tr></table></td>
<td valign="middle" style="padding:5px 0;font-family:${FONT};font-size:14px;line-height:1.3;color:${INK}">${esc(t.name)}</td>
<td align="right" valign="middle" style="padding:5px 0;font-family:${MONO};font-size:12px;line-height:1.3;color:${DIM}">day ${t.min}</td></tr>`,
  ).join("\n");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0">${rows}</table>`;
}

export interface DaySpan {
  tier: (typeof TIERS)[number];
  from: number;
  to: number;
}

/** The milestone colours a Challenge of `goal` days wears on its way: day 1 and
 *  2 in Begin's, 3 to 6 in Commit's, and so on, cut off at the goal. */
export function daySpans(goal: number): DaySpan[] {
  const spans: DaySpan[] = [];
  TIERS.forEach((t, i) => {
    if (t.min > goal) return;
    const next = TIERS[i + 1];
    spans.push({ tier: t, from: t.min, to: Math.min(goal, next ? next.min - 1 : goal) });
  });
  return spans;
}

/** Whole-percent widths for `daySpans` that add up to exactly 100, each at
 *  least 1 so even the single last day of a year-long Challenge shows. The one
 *  percent each is guaranteed comes first; the rest is shared out by days, the
 *  leftover units going to the biggest remainders. */
export function spanWidths(spans: DaySpan[]): number[] {
  const days = spans.map((sp) => sp.to - sp.from + 1);
  const total = days.reduce((a, b) => a + b, 0);
  const spare = 100 - spans.length;
  const exact = days.map((d) => (d / total) * spare);
  const widths = exact.map((x) => Math.floor(x));
  let left = spare - widths.reduce((a, b) => a + b, 0);
  const byRemainder = exact.map((x, i) => [x - Math.floor(x), i] as const).sort((a, b) => b[0] - a[0]);
  for (const [, i] of byRemainder) {
    if (left <= 0) break;
    widths[i]++;
    left--;
  }
  return widths.map((w) => w + 1);
}

/** A Challenge's days as one bar, each stretch in the colour of its own
 *  milestone, with the first and last day underneath. */
export function dayBar(goal: number, heroBg: string): string {
  const spans = daySpans(goal);
  const widths = spanWidths(spans);
  const cells = spans
    .map(
      (sp, i) =>
        `<td width="${widths[i]}%" height="8" style="width:${widths[i]}%;height:8px;line-height:8px;font-size:0;${i > 0 ? `border-left:3px solid ${heroBg};` : ""}${shape(sp.tier, 90)}">&nbsp;</td>`,
    )
    .join("");
  const names = spans
    .map((sp) => `<span style="color:${sp.tier.solid}">${esc(sp.tier.name)}</span>`)
    .join(`<span style="color:${FAINT}"> &rarr; </span>`);
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:20px"><tr>${cells}</tr></table>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="margin-top:6px"><tr>
<td style="font-family:${MONO};font-size:10px;color:${DIM}">day 1</td>
<td align="right" style="font-family:${MONO};font-size:10px;color:${DIM}">day ${fmtNum(goal)}</td></tr></table>
<p style="margin:12px 0 0;font-family:${FONT};font-size:13px;line-height:1.7;${WRAP}">${names}</p>`;
}

/** An Infinite's journey so far: ten milestones all lit, then one wider cell
 *  in Infinite's own colour. */
export function journeyStrip(heroBg: string): string {
  const lit = TIERS.map(
    (t, i) =>
      `<td width="8%" height="8" style="width:8%;height:8px;line-height:8px;font-size:0;${i > 0 ? `border-left:3px solid ${heroBg};` : ""}${shape(t, 90)}">&nbsp;</td>`,
  ).join("");
  const end = `<td width="20%" height="8" style="width:20%;height:8px;line-height:8px;font-size:0;border-left:3px solid ${heroBg};${shape(INFINITE_PAINT, 90)}">&nbsp;</td>`;
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:20px"><tr>${lit}${end}</tr>
<tr><td colspan="10" style="padding-top:6px;font-family:${MONO};font-size:9px;color:${DIM}">day 1</td><td align="right" style="padding-top:6px;font-family:${MONO};font-size:12px;line-height:1;color:${INFINITE_PAINT.solid}">&infin;</td></tr></table>`;
}

/** An Infinite's years, one cell for each of the first ten: every year it has
 *  run is lit in Infinite's colour, with the year number underneath. */
export function yearStrip(years: number, heroBg: string): string {
  const cells = Array.from({ length: 10 }, (_, i) => {
    const on = years >= i + 1;
    const fill = on ? shape(INFINITE_PAINT, 90) : `background-color:${LINE};`;
    return `<td width="10%" height="8" style="width:10%;height:8px;line-height:8px;font-size:0;${i > 0 ? `border-left:3px solid ${heroBg};` : ""}${fill}">&nbsp;</td>`;
  }).join("");
  const labels = Array.from({ length: 10 }, (_, i) => {
    const on = years >= i + 1;
    return `<td width="10%" align="center" style="width:10%;padding-top:6px;font-family:${MONO};font-size:9px;line-height:1.2;color:${on ? INFINITE_PAINT.solid : FAINT}">${i + 1}</td>`;
  }).join("");
  return `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;margin-top:20px"><tr>${cells}</tr><tr>${labels}</tr></table>`;
}

export function quoteBlock(quote: { text: string; by: string }, accent: Paint): string {
  return `<tr><td style="padding:22px 24px 8px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed"><tr>
<td width="4" style="width:4px;font-size:0;line-height:0;${shape(accent, 180)}">&nbsp;</td>
<td style="padding:0 0 0 16px;${WRAP}">
<p style="margin:0;font-family:${SERIF};font-size:16px;line-height:1.55;font-style:italic;color:${INK}">&ldquo;${esc(quote.text)}&rdquo;</p>
<p style="margin:8px 0 0;font-family:${MONO};font-size:11px;line-height:1.5;color:${DIM}">&mdash; ${esc(quote.by)}</p>
</td></tr></table></td></tr>`;
}

/** The whole document: page, card, top band, wordmark, then `rows`. */
export function frame(opts: { subject: string; preheader: string; accent: Paint; link: string; rows: string }): string {
  const { subject, preheader, accent, link, rows } = opts;
  // A long run of invisible characters stops the first words of the card
  // from being pulled into the inbox preview after the preheader.
  const hidden = "&#8199;&#847; ".repeat(40);
  return `<!doctype html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="dark"><meta name="supported-color-schemes" content="dark"><title>${esc(subject)}</title></head>
<body style="margin:0;padding:0;background-color:${PAGE}">
<div style="display:none;max-height:0;overflow:hidden;opacity:0;font-size:1px;line-height:1px;color:${PAGE}">${esc(preheader)}${hidden}</div>
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;background-color:${PAGE}"><tr><td align="center" style="padding:24px 12px">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="table-layout:fixed;max-width:540px;background-color:${CARD};border-radius:20px;overflow:hidden">
<tr><td height="6" style="height:6px;line-height:6px;font-size:0;${shape(accent, 90)}">&nbsp;</td></tr>
<tr><td style="padding:18px 24px 16px;font-family:${MONO};font-size:12px;font-weight:700;letter-spacing:2px;color:${FLAME}">STREAKMENT</td></tr>
${rows}
<tr><td style="padding:12px 24px 24px;font-family:${MONO};font-size:12px"><a href="${link}" style="color:${accent.solid};text-decoration:none">Open Streakment</a></td></tr>
</table></td></tr></table></body></html>`;
}
