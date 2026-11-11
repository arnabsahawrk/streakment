import { blend } from "@/lib/color";
import type { Paint } from "@/lib/tiers";
import type { ReactNode } from "react";

/** A small label that wears the colour of what it names: a hairline border in
 *  the paint's own gradient, a dark tint of it inside, a dot in the gradient and
 *  the solid colour for the words. A milestone, Legend, Infinite, Succeeded
 *  and Failed each look different, because each has its own paint. */
export default function Pill({
  paint,
  children,
  over = "#14110E",
  className = "",
}: {
  paint: Paint;
  children: ReactNode;
  /** The colour behind the pill, so its tint can be worked out as a solid. */
  over?: string;
  className?: string;
}) {
  const fill = blend(paint.solid, 0.14, over);
  return (
    <span
      className={`inline-flex items-center gap-1.5 whitespace-nowrap rounded-full px-2.5 py-0.5 text-[11px] font-semibold leading-snug ${className}`}
      style={{
        color: paint.solid,
        border: "1px solid transparent",
        backgroundImage: `linear-gradient(${fill}, ${fill}), ${paint.css}`,
        backgroundOrigin: "padding-box, border-box",
        backgroundClip: "padding-box, border-box",
      }}
    >
      <span aria-hidden className="h-1.5 w-1.5 shrink-0 rounded-full" style={{ background: paint.css }} />
      {children}
    </span>
  );
}
