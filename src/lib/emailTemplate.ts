import { SITE_URL } from "./config";
import { esc } from "./email";
import {
  CARD,
  DIM,
  INK,
  MONO,
  FONT,
  WRAP,
  blend,
  caption as graphicCaption,
  dayBar,
  daySpans,
  detail,
  frame,
  journeyStrip,
  paragraphs,
  progressBar,
  quoteBlock,
  roadmap,
  stepStrip,
  yearStrip,
} from "./emailKit";
import { dayWord, elapsedLabel, fmtNum, typeLabel } from "./format";
import { YEAR_DAYS } from "./milestones";
import { pickQuote, quoteKindFor, type EmailKind } from "./quotes";
import { DAY_MS, kindOf, type Kind } from "./streak";
import { INFINITE_PAINT, TIERS, getTier, nextTier, type Paint } from "./tiers";
import { fmtDateTime, isValidZone, zoneLabel } from "./zone";

export type { EmailKind };

export interface EmailStreak {
  id: string;
  name: string;
  why_note: string;
  type: string;
  goal_days: number | null;
  start_date: string | Date;
  max_streak: number;
  fail_count: number;
}

export interface BuiltEmail {
  subject: string;
  html: string;
  /** A plain-text copy for mail apps that can't show the card. */
  text: string;
  /** The preview line shown beside the subject in an inbox. */
  preheader: string;
}

/**
 * The four streakment emails, in two voices:
 *
 *  - created: a promise. The first email of every layer (Accept Challenge,
 *    Become Legend, Infinite) is me telling myself what I am starting, with the
 *    road ahead drawn under it and one quote. Short, and the only one that
 *    speaks in the first person.
 *  - milestone, challenge_complete, infinite_year: only the details and a
 *    quote. A Legend's milestone and a Challenge succeeding wear the colour of
 *    their milestone; an Infinite's yearly mark has its own card, in its own
 *    colour, with its years laid out instead of milestones.
 *
 * All built from the pieces in emailKit.ts. Every detail is TWO rows, the
 * label and then its value underneath, each the full width of the card.
 */

interface Ctx {
  kind: EmailKind;
  s: EmailStreak;
  day: number;
  tz: string;
  layer: Kind;
  goal: number;
  startMs: number;
  when: (ms: number) => string;
}

function context(kind: EmailKind, s: EmailStreak, day: number, zone: string): Ctx {
  const tz = isValidZone(zone) ? zone : "UTC";
  return {
    kind,
    s,
    day,
    tz,
    layer: kindOf(s),
    goal: s.goal_days ?? 0,
    startMs: new Date(s.start_date).getTime(),
    when: (ms: number) => `${fmtDateTime(ms, tz, true)} · ${zoneLabel(tz)}`,
  };
}

type Row = [label: string, html: string, text: string];

const years = (n: number) => `${fmtNum(n)} ${n === 1 ? "year" : "years"}`;

/** The first email: a promise, and the road. */
function promiseEmail(c: Ctx): BuiltEmail {
  const { s, layer, goal, startMs, when, day } = c;
  const infinite = layer === "infinite";
  const accent: Paint = infinite ? INFINITE_PAINT : TIERS[0];
  const heroBg = blend(accent.solid, 0.14);

  const tag =
    layer === "challenge"
      ? `MY PROMISE · ${goal} ${dayWord(goal).toUpperCase()}`
      : layer === "legend"
        ? "MY PROMISE · 365 DAYS"
        : "MY PROMISE · INFINITE";

  const promise =
    layer === "challenge"
      ? `Today I accept this challenge. I promise myself I will keep it alive for ${goal} ${dayWord(goal)} and succeed.`
      : layer === "legend"
        ? "Today I begin. I promise myself I will keep this streakment alive for 365 days and become a Legend."
        : "I became a Legend, and I am not stopping. There is no finish line now. I promise myself I will keep this streakment alive, year after year.";

  const subject =
    layer === "challenge"
      ? `${s.name} · challenge started`
      : layer === "legend"
        ? `${s.name} · started`
        : `${s.name} · infinite started`;

  const preheader =
    layer === "challenge"
      ? `My promise · ${typeLabel("challenge")} · ${goal} ${dayWord(goal)}`
      : layer === "legend"
        ? `My promise · ${typeLabel("legend")} · 365 days`
        : `My promise · ${typeLabel("infinite")} · day ${fmtNum(day)}`;

  // The road ahead, drawn the way that layer works.
  let road: string;
  let roadTitle: string;
  let roadText: string;
  if (layer === "challenge") {
    roadTitle = `The road · ${goal} ${dayWord(goal)}`;
    road = dayBar(goal, CARD);
    roadText = `Day 1 to day ${goal}: ${daySpans(goal).map((sp) => sp.tier.name).join(" → ")}`;
  } else if (layer === "legend") {
    roadTitle = "The road · 10 milestones";
    road = roadmap();
    roadText = TIERS.map((t) => `${t.name} · day ${t.min}`).join("\n");
  } else {
    roadTitle = "The road so far";
    road = `${journeyStrip(CARD)}
<p style="margin:12px 0 0;font-family:${FONT};font-size:13px;line-height:1.6;color:${DIM}">Ten milestones passed, day 1 to day 365. Now day ${fmtNum(day)}, with no end.</p>`;
    roadText = `Ten milestones passed, day 1 to day 365. Now day ${fmtNum(day)}, with no end.`;
  }

  const rows: Row[] = [["Why", paragraphs(s.why_note), s.why_note]];
  if (layer === "challenge") {
    rows.push(["Goal", `${fmtNum(goal)} ${dayWord(goal)}`, `${fmtNum(goal)} ${dayWord(goal)}`]);
    rows.push(["Started", esc(when(startMs)), when(startMs)]);
    rows.push(["Ends", esc(when(startMs + goal * DAY_MS)), when(startMs + goal * DAY_MS)]);
  } else if (layer === "legend") {
    rows.push(["Started", esc(when(startMs)), when(startMs)]);
    rows.push(["Legend on", esc(when(startMs + 365 * DAY_MS)), when(startMs + 365 * DAY_MS)]);
  } else {
    const nextYears = Math.floor(day / YEAR_DAYS) + 1;
    const nextAt = when(startMs + nextYears * YEAR_DAYS * DAY_MS);
    const elapsed = elapsedLabel(day);
    rows.push(["Started", esc(when(startMs)), when(startMs)]);
    rows.push(["Day", `${fmtNum(day)}${elapsed ? ` · ${esc(elapsed)}` : ""}`, `${fmtNum(day)}${elapsed ? ` · ${elapsed}` : ""}`]);
    rows.push([
      "Next",
      `${esc(years(nextYears))} · day ${fmtNum(nextYears * YEAR_DAYS)}<br><span style="color:${DIM}">${esc(nextAt)}</span>`,
      `${years(nextYears)} · day ${fmtNum(nextYears * YEAR_DAYS)}\n${nextAt}`,
    ]);
  }

  const quote = pickQuote(quoteKindFor("created", day, infinite), `${s.id}:${day}`);

  const hero = `<tr><td style="padding:24px 24px 22px;background-color:${heroBg}">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;line-height:1.4;letter-spacing:2px;color:${accent.solid};${WRAP}">${esc(tag)}</p>
<p style="margin:0;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:700;color:${INK};${WRAP}">${esc(s.name)}</p>
<p style="margin:16px 0 0;font-family:${FONT};font-size:16px;line-height:1.6;color:${INK};${WRAP}">${esc(promise)}</p>
</td></tr>
<tr><td style="padding:22px 24px 6px">
${graphicCaption(roadTitle)}
${road}
</td></tr>`;

  const detailRows = rows.map(([label, html], i) => detail(label, html, i === rows.length - 1)).join("\n");
  const html = frame({
    subject,
    preheader,
    accent,
    link: SITE_URL,
    rows: `${hero}\n${detailRows}\n${quoteBlock(quote, accent)}`,
  });

  const text = [
    "STREAKMENT",
    tag,
    s.name,
    `\n${promise}`,
    `\n${roadTitle.toUpperCase()}\n${roadText}`,
    ...rows.map(([label, , plain]) => `\n${label}\n${plain}`),
    `\n"${quote.text}"\n— ${quote.by}`,
    `\nOpen Streakment: ${SITE_URL}`,
  ].join("\n");

  return { subject, html, text, preheader };
}

/** An Infinite's yearly mark: its own card, in its own colour. */
function yearEmail(c: Ctx): BuiltEmail {
  const { s, day, startMs, when } = c;
  const accent: Paint = INFINITE_PAINT;
  const heroBg = blend(accent.solid, 0.14);
  const n = Math.max(1, Math.round(day / YEAR_DAYS));
  const nextYears = n + 1;
  const nextAt = when(startMs + nextYears * YEAR_DAYS * DAY_MS);

  const subject = `${s.name} · ${years(n)} · day ${fmtNum(day)}`;
  const tag = `∞ INFINITE · ${n} ${n === 1 ? "YEAR" : "YEARS"}`;
  const preheader = `Infinite · ${years(n)} · day ${fmtNum(day)}`;
  const rows: Row[] = [
    ["Why", paragraphs(s.why_note), s.why_note],
    ["Type", esc(typeLabel("infinite")), typeLabel("infinite")],
    ["Started", esc(when(startMs)), when(startMs)],
    ["Reached", esc(when(startMs + day * DAY_MS)), when(startMs + day * DAY_MS)],
    ["Years", String(n), String(n)],
    [
      "Next",
      `${esc(years(nextYears))} · day ${fmtNum(nextYears * YEAR_DAYS)}<br><span style="color:${DIM}">${esc(nextAt)}</span>`,
      `${years(nextYears)} · day ${fmtNum(nextYears * YEAR_DAYS)}\n${nextAt}`,
    ],
  ];

  const quote = pickQuote(quoteKindFor("infinite_year", day), `${s.id}:${day}`);

  const hero = `<tr><td style="padding:24px 24px 22px;background-color:${heroBg}">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;line-height:1.4;letter-spacing:2px;color:${accent.solid};${WRAP}">${esc(tag)}</p>
<p style="margin:0;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:700;color:${INK};${WRAP}">${esc(s.name)}</p>
<p style="margin:18px 0 0;font-family:${MONO};font-size:64px;line-height:1;font-weight:700;color:${accent.solid}">${fmtNum(day)}</p>
<p style="margin:8px 0 0;font-family:${MONO};font-size:10px;letter-spacing:2px;color:${DIM}">DAYS</p>
${yearStrip(n, heroBg)}
</td></tr>`;

  const detailRows = rows.map(([label, html], i) => detail(label, html, i === rows.length - 1)).join("\n");
  const html = frame({
    subject,
    preheader,
    accent,
    link: SITE_URL,
    rows: `${hero}\n${detailRows}\n${quoteBlock(quote, accent)}`,
  });

  const text = [
    "STREAKMENT",
    tag,
    s.name,
    `${fmtNum(day)} days`,
    ...rows.map(([label, , plain]) => `\n${label}\n${plain}`),
    `\n"${quote.text}"\n— ${quote.by}`,
    `\nOpen Streakment: ${SITE_URL}`,
  ].join("\n");

  return { subject, html, text, preheader };
}

/** A Legend's milestone, or a Challenge succeeding: the details and a quote. */
function progressEmail(c: Ctx): BuiltEmail {
  const { kind, s, day, layer, goal, startMs, when } = c;
  const isChallenge = layer === "challenge";

  // Where the streakment is, in this email.
  const shownDay = kind === "challenge_complete" ? goal : day;
  const tier = kind === "challenge_complete" ? getTier(goal) : getTier(day);
  const accent: Paint = tier;
  const tierIndex = Math.max(0, TIERS.findIndex((t) => t.name === tier.name));
  const best = Math.max(s.max_streak, shownDay);
  const failed = s.fail_count;

  const subject =
    kind === "challenge_complete" ? `${s.name} · challenge succeeded` : `${s.name} · ${tier.name} · day ${day}`;
  const tag = kind === "challenge_complete" ? "CHALLENGE SUCCEEDED" : `${tier.name.toUpperCase()} · DAY ${day}`;
  const caption = isChallenge ? `OF ${fmtNum(goal)} ${dayWord(goal).toUpperCase()}` : dayWord(shownDay).toUpperCase();
  const preheader =
    kind === "challenge_complete"
      ? `${goal} of ${goal} ${dayWord(goal)} · ${failed} failed`
      : `${tier.name} · day ${day} · ${failed} failed · best ${best} ${dayWord(best)}`;

  // The details, in order. Label first, value under it.
  const rows: Row[] = [];
  const add = (label: string, html: string, text = html) => rows.push([label, html, text]);

  add("Why", paragraphs(s.why_note), s.why_note);
  add("Type", esc(typeLabel(isChallenge ? "challenge" : "legend")), typeLabel(isChallenge ? "challenge" : "legend"));
  if (isChallenge) {
    add("Goal", `${fmtNum(goal)} ${dayWord(goal)}`);
  } else {
    add("Level", `${tier.name} · ${tierIndex + 1} of ${TIERS.length}`);
  }
  add("Started", esc(when(startMs)), when(startMs));
  if (kind === "milestone") add("Reached", esc(when(startMs + day * DAY_MS)), when(startMs + day * DAY_MS));
  if (kind === "challenge_complete") add("Succeeded", esc(when(startMs + goal * DAY_MS)), when(startMs + goal * DAY_MS));
  if (!isChallenge && best > 0) add("Best", `${fmtNum(best)} ${dayWord(best)}`);
  if (!isChallenge) add("Failed", String(failed));

  if (kind === "challenge_complete") {
    add("Status", "Succeeded");
  } else {
    const next = nextTier(shownDay);
    if (next) {
      const at = when(startMs + next.min * DAY_MS);
      add("Next", `${esc(next.name)} · day ${next.min}<br><span style="color:${DIM}">${esc(at)}</span>`, `${next.name} · day ${next.min}\n${at}`);
    } else {
      add("Status", "Succeeded");
    }
  }

  const quote = pickQuote(quoteKindFor(kind, day), `${s.id}:${day}`);
  const heroBg = blend(accent.solid, 0.14);
  const hero = `<tr><td style="padding:24px 24px 22px;background-color:${heroBg}">
<p style="margin:0 0 10px;font-family:${MONO};font-size:11px;line-height:1.4;letter-spacing:2px;color:${accent.solid};${WRAP}">${esc(tag)}</p>
<p style="margin:0;font-family:${FONT};font-size:22px;line-height:1.3;font-weight:700;color:${INK};${WRAP}">${esc(s.name)}</p>
<p style="margin:18px 0 0;font-family:${MONO};font-size:64px;line-height:1;font-weight:700;color:${accent.solid}">${fmtNum(shownDay)}</p>
<p style="margin:8px 0 0;font-family:${MONO};font-size:10px;letter-spacing:2px;color:${DIM}">${esc(caption)}</p>
${isChallenge ? progressBar(shownDay, goal, accent) : stepStrip(day, heroBg)}
</td></tr>`;

  const detailRows = rows.map(([label, html], i) => detail(label, html, i === rows.length - 1)).join("\n");
  const html = frame({
    subject,
    preheader,
    accent,
    link: SITE_URL,
    rows: `${hero}\n${detailRows}\n${quoteBlock(quote, accent)}`,
  });

  const text = [
    `STREAKMENT`,
    tag,
    s.name,
    `${fmtNum(shownDay)} ${caption.toLowerCase()}`,
    ...rows.map(([label, , plain]) => `\n${label}\n${plain}`),
    `\n"${quote.text}"\n— ${quote.by}`,
    `\nOpen Streakment: ${SITE_URL}`,
  ].join("\n");

  return { subject, html, text, preheader };
}

/** `day` is the milestone's first day, the challenge length, an Infinite's
 *  year mark, or (for the first email of an Infinite) the day it was made on. */
export function buildStreakEmail(kind: EmailKind, s: EmailStreak, day: number, zone: string): BuiltEmail {
  const c = context(kind, s, day, zone);
  if (kind === "created") return promiseEmail(c);
  if (kind === "infinite_year") return yearEmail(c);
  return progressEmail(c);
}

