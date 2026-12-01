'use client';
import clsx from 'clsx';
import { useEffect, useState, type ReactNode } from 'react';

/** A short haptic tap where the device supports it (Android; iOS Safari ignores it quietly). */
export function buzz(pattern: number | number[] = [12, 40, 18]) {
  try { if (!matchMedia('(prefers-reduced-motion: reduce)').matches) navigator.vibrate?.(pattern); } catch { /* not supported */ }
}

/** A check mark that draws itself inside a gold circle, with a ring that pulses out once. */
export function DrawCheck({ size = 88, delay = 150 }: { size?: number; delay?: number }) {
  return (
    <div className="relative" style={{ width: size, height: size, ['--d' as any]: `${delay}ms` }}>
      <span className="mg-ring" aria-hidden />
      <svg className="mg-check relative" viewBox="0 0 88 88" width={size} height={size} aria-hidden>
        <defs><linearGradient id="mgck" x1="1" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#8E6B3B" /><stop offset=".5" stopColor="#B8925A" /><stop offset="1" stopColor="#4A2A5A" /></linearGradient></defs>
        <circle className="mg-check-fill" cx="44" cy="44" r="40" fill="url(#mgck)" />
        <circle className="mg-check-ring" cx="44" cy="44" r="40" fill="none" stroke="#D6BC8C" strokeWidth="3" />
        <path className="mg-check-mark" d="M26 45.5 L39 58 L62 32" fill="none" stroke="#fff" strokeWidth="7" strokeLinecap="round" strokeLinejoin="round" />
      </svg>
    </div>
  );
}

const BITS = Array.from({ length: 26 }, (_, i) => {
  const a = (i / 26) * Math.PI * 2 + (i % 3) * 0.2, r = 120 + ((i * 37) % 110);
  return { x: Math.cos(a) * r, y: Math.sin(a) * r * 0.8 + 90 + ((i * 13) % 60), rot: (i * 67) % 540 - 270,
    color: ['#B8925A', '#D6BC8C', '#4A2A5A', '#C9A6DC'][i % 4], w: 6 + (i % 3) * 3, round: i % 5 === 0, delay: (i % 6) * 18 };
});
/** One-shot gold confetti burst from the middle of its parent. */
export function Burst({ delay = 350 }: { delay?: number }) {
  return <div className="mg-burst" aria-hidden>
    {BITS.map((b, i) => <span key={i} style={{ ['--x' as any]: `${b.x}px`, ['--y' as any]: `${b.y}px`, ['--r' as any]: `${b.rot}deg`,
      background: b.color, width: b.w, height: b.round ? b.w : b.w * 1.7, borderRadius: b.round ? 999 : 2, animationDelay: `${delay + b.delay}ms` }} />)}
  </div>;
}

/** Full-screen moment for a finished goal / a fully repaid loan. */
export function Celebrate({ open, title, subtitle, action = 'الحمد لله', onClose }: {
  open: boolean; title: string; subtitle?: ReactNode; action?: string; onClose: () => void;
}) {
  const [leaving, setLeaving] = useState(false);
  useEffect(() => { if (open) { setLeaving(false); const t = setTimeout(() => buzz(), 500); return () => clearTimeout(t); } }, [open]);
  if (!open) return null;
  const close = () => { setLeaving(true); setTimeout(onClose, 450); };
  const words = title.split(/\s+/);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className={clsx('mg-stage', leaving && 'mg-out')} onClick={close}>
      <div className="mg-blobs" aria-hidden><div className="mg-blob b1" /><div className="mg-blob b2" /><div className="mg-blob b3" /></div>
      <div className="relative flex w-full max-w-lg flex-col items-center">
        <Burst />
        <DrawCheck />
        <h2 className="mt-6 font-display text-[34px] font-extrabold leading-[1.3] sm:text-[44px]">
          {words.map((w, i) => <span key={i} className="mg-word mg-grad" style={{ ['--i' as any]: i, ['--d' as any]: '650ms' }}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}
        </h2>
        {subtitle && <p className="mg-in mt-3 text-base leading-7 text-brand-800/85" style={{ ['--d' as any]: '950ms' }}>{subtitle}</p>}
        <button onClick={close} className="mg-in mt-8 min-h-11 rounded-full bg-brand-900 px-7 py-3 font-semibold text-[#F6F1E8] shadow-lg" style={{ ['--d' as any]: '1200ms' }}>{action}</button>
      </div>
      <div className="mg-band" aria-hidden />
    </div>
  );
}
