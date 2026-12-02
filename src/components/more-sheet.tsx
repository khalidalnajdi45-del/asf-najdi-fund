'use client';
import clsx from 'clsx';
import { useEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, LogOut, Moon, Sun, SunMoon } from 'lucide-react';
import { getTheme, setTheme, type Theme } from '@/lib/theme';
import { loginName } from '@/lib/format';

export type MoreItem = { href: string; label: string; icon: ReactNode; badge?: number };
export type MoreGroup = { title: string; items: MoreItem[] };

const THEME_NEXT: Record<Theme, Theme> = { light: 'dark', dark: 'system', system: 'light' };
const THEME_UI: Record<Theme, { label: string; icon: ReactNode }> = {
  light: { label: 'الوضع الفاتح', icon: <Sun className="size-6" /> },
  dark: { label: 'الوضع الليلي', icon: <Moon className="size-6" /> },
  system: { label: 'حسب الجهاز', icon: <SunMoon className="size-6" /> },
};

/** «المزيد» on phones: a bottom sheet with the member card and the remaining pages as an icon grid. */
export function MoreSheet({ open, onClose, name, email, profileHref, groups, active, onSignOut }: {
  open: boolean; onClose: () => void; name: string; email: string; profileHref: string;
  groups: MoreGroup[]; active: (href: string) => boolean; onSignOut: () => void;
}) {
  const [theme, setT] = useState<Theme>('light');
  const [dy, setDy] = useState(0), [dragging, setDragging] = useState(false), [closing, setClosing] = useState(false);
  const drag = useRef<{ y: number; t: number } | null>(null);
  useEffect(() => { if (open) { setT(getTheme()); setDy(0); setClosing(false); } }, [open]);
  useEffect(() => {
    if (!open) return;
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    addEventListener('keydown', k);
    const b = document.body, prev = b.style.overflow; b.style.overflow = 'hidden';
    return () => { removeEventListener('keydown', k); b.style.overflow = prev; };
  }, [open, onClose]);
  if (!open) return null;

  const down = (e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('a,button')) return;
    drag.current = { y: e.clientY, t: performance.now() }; setDragging(true); (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  };
  const move = (e: React.PointerEvent) => { if (drag.current) setDy(Math.max(0, e.clientY - drag.current.y)); };
  const up = () => {
    if (!drag.current) return;
    const v = dy / Math.max(1, performance.now() - drag.current.t);
    drag.current = null; setDragging(false);
    if (dy > 110 || (dy > 30 && v > 0.6)) { setClosing(true); setDy(window.innerHeight); setTimeout(onClose, 220); } else setDy(0);
  };
  let n = 0;   // stagger index across all tiles
  const tile = (key: string, label: string, icon: ReactNode, on: boolean, badge: number | undefined, props: { href?: string; onClick?: () => void }) => {
    const d = `${120 + n++ * 28}ms`;
    const inner = <>
      <span className={clsx('relative flex size-[52px] items-center justify-center rounded-2xl transition-colors',
        on ? 'bg-brand-900 text-gold-300 shadow-md' : 'bg-brand-50 text-brand-700 group-active:bg-brand-100')}>
        {icon}
        {!!badge && <span className="absolute -top-1 -left-1 min-w-5 rounded-full bg-gold-500 px-1 text-center text-[11px] font-bold leading-5 text-brand-900 num">{badge > 99 ? '99+' : badge}</span>}
      </span>
      <span className={clsx('mt-1.5 line-clamp-2 text-center text-[11.5px] leading-[1.35]', on ? 'font-semibold text-brand-800' : 'text-ink-2')}>{label}</span>
    </>;
    const cls = 'mg-in group flex flex-col items-center rounded-2xl px-1 py-2 active:scale-95 transition-transform';
    return props.href
      ? <a key={key} href={props.href} onClick={onClose} className={cls} style={{ ['--d' as any]: d }}>{inner}</a>
      : <button key={key} onClick={props.onClick} className={cls} style={{ ['--d' as any]: d }}>{inner}</button>;
  };

  return (
    <div className="no-print fixed inset-0 z-50 lg:hidden" role="dialog" aria-modal="true" aria-label="المزيد">
      <div className="sheet-back absolute inset-0" style={{ backgroundColor: `rgb(42 23 51 / ${0.45 * Math.max(0, 1 - dy / 420)})` }} onClick={onClose} />
      <div className="sheet absolute inset-x-0 bottom-0 flex max-h-[88dvh] flex-col rounded-t-[28px] bg-surface shadow-2xl"
        style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 12px)', transform: dy ? `translateY(${dy}px)` : undefined,
          transition: dragging ? 'none' : closing ? 'transform .22s ease-in' : 'transform .45s cubic-bezier(.2,.9,.3,1.25)' }}>
        <div onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} className="touch-none">
          <div className="flex justify-center pt-2.5" aria-hidden><span className="h-1.5 w-10 rounded-full bg-line" /></div>
          {/* member card */}
          <a href={profileHref} onClick={onClose} className="shurfa mx-4 mt-3 flex items-center gap-3 rounded-2xl bg-brand-900 px-4 py-3.5 text-white active:opacity-90">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-gradient-to-bl from-gold-300 to-gold-600 font-display text-xl font-bold text-brand-900">{name.trim().charAt(0)}</span>
            <span className="min-w-0 flex-1"><span className="block truncate font-display text-base font-semibold">{name}</span>
              <span className="block truncate text-xs text-brand-200" dir="ltr">{loginName(email)}</span></span>
            <span className="flex items-center gap-1 text-xs text-gold-300">ملفي<ChevronLeft className="size-4" /></span>
          </a>
        </div>
        <div className="overflow-y-auto overscroll-contain px-3 pb-2 pt-1">
          {groups.map(g => (
            <section key={g.title} className="mt-3">
              <h3 className="px-2 pb-1 text-[12px] font-semibold text-muted">{g.title}</h3>
              <div className="grid grid-cols-4 gap-0.5">
                {g.items.map(i => tile(i.href, i.label, i.icon, active(i.href), i.badge, { href: i.href }))}
              </div>
            </section>
          ))}
          <section className="mt-3">
            <h3 className="px-2 pb-1 text-[12px] font-semibold text-muted">الإعدادات</h3>
            <div className="grid grid-cols-4 gap-0.5">
              {tile('theme', THEME_UI[theme].label, THEME_UI[theme].icon, false, undefined, { onClick: () => { const t = THEME_NEXT[theme]; setTheme(t); setT(t); } })}
              {tile('out', 'تسجيل الخروج', <LogOut className="size-6" />, false, undefined, { onClick: onSignOut })}
            </div>
          </section>
        </div>
      </div>
    </div>
  );
}
