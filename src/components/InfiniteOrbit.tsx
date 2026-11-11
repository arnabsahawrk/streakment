import { INFINITE_PAINT } from "@/lib/tiers";
import { useId } from "react";

/** The loop (the ∞ drawn as one closed curve) and its length, measured once.
 *  The running lights below are cut to half of it so there are always two,
 *  half a loop apart, and slide by exactly that much to go round for ever. */
const LOOP =
  "M100 50 C100 50 82 14 52 14 C28 14 12 30 12 50 C12 70 28 86 52 86 C82 86 100 50 100 50 " +
  "C100 50 118 14 148 14 C172 14 188 30 188 50 C188 70 172 86 148 86 C118 86 100 50 100 50 Z";
const HALF = 246.09;
const LIGHT = 18;

/** An Infinite has no goal, so it has no ring to fill. Instead its mark is a
 *  large ∞ in its own colour with two lights circling it without end. The
 *  motion stops for anyone who has Reduce Motion on (see globals.css). */
export default function InfiniteOrbit({ width = 220, className = "" }: { width?: number; className?: string }) {
  const uid = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const gradient = `orbit-g-${uid}`;
  const blur = `orbit-b-${uid}`;
  const dash = `${LIGHT} ${HALF - LIGHT}`;
  return (
    <svg viewBox="0 0 200 100" width={width} height={width / 2} fill="none" aria-hidden className={className}>
      <defs>
        <linearGradient id={gradient} x1="0" y1="0" x2="1" y2="0">
          {INFINITE_PAINT.stops.map((s) => (
            <stop key={s.at} offset={`${s.at}%`} stopColor={s.color} />
          ))}
        </linearGradient>
        <filter id={blur} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="3.5" />
        </filter>
      </defs>
      <path d={LOOP} stroke={`url(#${gradient})`} strokeWidth="9" opacity=".28" filter={`url(#${blur})`} strokeLinejoin="round" />
      <path d={LOOP} stroke={`url(#${gradient})`} strokeWidth="3.5" strokeLinecap="round" strokeLinejoin="round" />
      <path
        d={LOOP}
        className="sm-orbit"
        stroke="#FFFFFF"
        strokeWidth="9"
        opacity=".5"
        filter={`url(#${blur})`}
        strokeLinecap="round"
        strokeDasharray={dash}
      />
      <path d={LOOP} className="sm-orbit" stroke="#FFFFFF" strokeWidth="4.5" opacity=".95" strokeLinecap="round" strokeDasharray={dash} />
    </svg>
  );
}
