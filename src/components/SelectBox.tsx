"use client";

import { ChevronDown } from "lucide-react";
import { useId } from "react";

/** A labelled dropdown. It is the phone's own picker underneath, so it is
 *  easy to use on an iPhone and fully accessible; only its look is ours. */
export default function SelectBox<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { key: T; label: string }[];
  onChange: (next: T) => void;
}) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1 block text-[10px] uppercase tracking-wide text-paper-dim">
        {label}
      </label>
      <div className="relative">
        <select
          id={id}
          value={value}
          onChange={(e) => onChange(e.target.value as T)}
          className="w-full appearance-none truncate rounded-lg border border-ember-line bg-ash py-2 pl-3 pr-8 text-sm text-paper focus:border-flame focus:outline-none"
        >
          {options.map((o) => (
            <option key={o.key} value={o.key} className="bg-ash text-paper">
              {o.label}
            </option>
          ))}
        </select>
        <ChevronDown
          size={14}
          aria-hidden
          className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-paper-dim"
        />
      </div>
    </div>
  );
}
