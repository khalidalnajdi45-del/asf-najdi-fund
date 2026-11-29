'use client';
import { useEffect, useRef, useState, type ReactNode } from 'react';

const reduced = () => { try { return window.matchMedia('(prefers-reduced-motion: reduce)').matches; } catch { return true; } };

/** Counts up to `value` once, when it first appears (not on every re-render or refresh). */
export function CountUp({ value, format, ms = 750 }: { value: number; format: (n: number) => ReactNode; ms?: number }) {
  const [v, setV] = useState(() => (typeof window === 'undefined' || reduced() ? value : 0));
  const started = useRef(false);
  useEffect(() => {
    if (started.current || reduced()) { setV(value); return; }
    started.current = true;
    let raf = 0; const t0 = performance.now();
    const tick = (t: number) => {
      const p = Math.min(1, (t - t0) / ms), e = 1 - Math.pow(1 - p, 3);
      setV(p < 1 ? value * e : value);
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [value]); // eslint-disable-line
  return <>{format(v)}</>;
}

/** For values already formatted as text (e.g. «12,500.00 ر.س»): animate the number inside, keep the rest. */
export function CountUpText({ text }: { text: string }) {
  const m = text.match(/-?[\d,]+(?:\.\d+)?/);
  if (!m) return <>{text}</>;
  const raw = m[0], n = Number(raw.replace(/,/g, '')), dec = (raw.split('.')[1] ?? '').length;
  if (!isFinite(n) || n === 0) return <>{text}</>;
  const [pre, post] = [text.slice(0, m.index), text.slice((m.index ?? 0) + raw.length)];
  const fmt = (x: number) => <>{pre}{x.toLocaleString('en-US', { minimumFractionDigits: dec, maximumFractionDigits: dec })}{post}</>;
  return <CountUp value={n} format={fmt} />;
}
