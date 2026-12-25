"use client";

import { fmtNum } from "@/lib/format";
import { motion } from "motion/react";
import { useId } from "react";

/** The number beside a tab or a heading. A zero is shown too. */
export function CountBadge({ count, active = false }: { count: number; active?: boolean }) {
  return (
    <span
      className={`relative min-w-[1.25rem] rounded-full px-1.5 py-0.5 text-center font-mono text-[10px] font-semibold leading-none tabular-nums ${
        active ? "bg-ash/25 text-ash" : "bg-ember-line text-paper-dim"
      }`}
    >
      {fmtNum(count)}
    </span>
  );
}

/** A row of tabs, each with its count, in the same pill as the other choosers: the
 *  highlight glides to the one that is picked. Arrow keys move between them. The
 *  panel under them carries `${idBase}-panel-${key}` as its id. */
export default function Tabs<T extends string>({
  idBase,
  label,
  value,
  tabs,
  onChange,
}: {
  idBase: string;
  label: string;
  value: T;
  tabs: readonly { key: T; label: string; count: number }[];
  onChange: (key: T) => void;
}) {
  const uid = useId();

  function move(from: number, step: number) {
    const next = tabs[(from + step + tabs.length) % tabs.length];
    onChange(next.key);
    requestAnimationFrame(() => document.getElementById(`${idBase}-tab-${next.key}`)?.focus());
  }

  return (
    <div role="tablist" aria-label={label} className="flex rounded-full border border-ember-line bg-ash-raised p-0.5">
      {tabs.map((t, i) => {
        const active = t.key === value;
        return (
          <button
            key={t.key}
            id={`${idBase}-tab-${t.key}`}
            role="tab"
            type="button"
            aria-selected={active}
            aria-controls={`${idBase}-panel-${t.key}`}
            tabIndex={active ? 0 : -1}
            onClick={() => onChange(t.key)}
            onKeyDown={(e) => {
              if (e.key === "ArrowRight") {
                e.preventDefault();
                move(i, 1);
              } else if (e.key === "ArrowLeft") {
                e.preventDefault();
                move(i, -1);
              }
            }}
            className={`press relative flex flex-1 items-center justify-center gap-2 whitespace-nowrap rounded-full px-3 py-2 text-xs font-medium ${
              active ? "text-ash" : "text-paper-dim hover:text-paper"
            }`}
          >
            {active && (
              <motion.span
                layoutId={`tabs-${uid}`}
                className="absolute inset-0 rounded-full bg-flame"
                transition={{ type: "spring", damping: 30, stiffness: 420 }}
              />
            )}
            <span className="relative">{t.label}</span>
            <CountBadge count={t.count} active={active} />
          </button>
        );
      })}
    </div>
  );
}
