import { useEffect, useState, type ReactNode } from "react";
import { useCountUp } from "@/components/home-hero/useCountUp";

const SIZE = 100;

/**
 * Circular progress that fills clockwise from the top on load and again whenever
 * the value changes. `value` is a 0–1 share; null draws only the neutral track,
 * so an unknown figure is never shown as zero. Colour comes from the text colour.
 */
export function ProgressRing({
  value,
  stroke = 9,
  delay = 0,
  className = "",
  children,
}: {
  value: number | null;
  stroke?: number;
  delay?: number;
  className?: string;
  children?: ReactNode;
}) {
  const [drawn, setDrawn] = useState(false);
  useEffect(() => {
    const id = requestAnimationFrame(() => setDrawn(true));
    return () => cancelAnimationFrame(id);
  }, []);
  const r = (SIZE - stroke) / 2;
  const length = 2 * Math.PI * r;
  const share = value == null ? 0 : Math.min(1, Math.max(0, value));
  return (
    <span className={`relative block aspect-square ${className}`}>
      <svg viewBox={`0 0 ${SIZE} ${SIZE}`} className="h-full w-full -rotate-90" aria-hidden>
        <circle cx={SIZE / 2} cy={SIZE / 2} r={r} fill="none" strokeWidth={stroke} className="stroke-ring-track" />
        {/* Always mounted, so a figure that arrives after the first paint still sweeps in from empty. */}
        <circle
          data-ring-progress
          cx={SIZE / 2}
          cy={SIZE / 2}
          r={r}
          fill="none"
          stroke="currentColor"
          strokeWidth={stroke}
          strokeLinecap="round"
          strokeDasharray={length}
          strokeDashoffset={drawn && value != null ? length * (1 - share) : length}
          strokeOpacity={value == null || share === 0 ? 0 : 1}
          style={{ transitionDelay: `${delay}ms` }}
          className="transition-[stroke-dashoffset] duration-[1200ms] ease-out motion-reduce:transition-none"
        />
      </svg>
      <span className="absolute inset-0 grid place-items-center">{children}</span>
    </span>
  );
}

/** Counts from zero up to the real figure alongside the ring (instant with reduced motion). */
export function RingNumber({ value, suffix = "" }: { value: number; suffix?: string }) {
  const [started, setStarted] = useState(false);
  useEffect(() => setStarted(true), []);
  const shown = useCountUp(started ? value : 0, 1200);
  return (
    <>
      {Math.round(shown)}
      {suffix}
    </>
  );
}
