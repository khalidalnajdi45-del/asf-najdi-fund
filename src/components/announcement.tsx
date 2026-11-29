'use client';
import clsx from 'clsx';
import { useEffect, useState, type ReactNode } from 'react';
import { BellRing, Megaphone, Moon, PartyPopper, Star } from 'lucide-react';
import { rpc } from '@/lib/supabase';
import { useAuth } from '@/lib/auth';
import { welcomeState } from './welcome';

export type Announcement = {
  id?: string; style: Style; badge?: string | null; title: string; body?: string | null; highlight?: string | null;
  cta_label?: string | null; cta_link?: string | null; repeat_each_login?: boolean;
  status?: string; starts_at?: string; ends_at?: string | null; created_at?: string; live?: boolean; views?: number;
};
export type Style = 'news' | 'celebration' | 'important' | 'eid' | 'ramadan';

export const STYLES: Record<Style, { label: string; badge: string; icon: ReactNode; confetti?: boolean; tint: string }> = {
  news: { label: 'خبر / إعلان', badge: 'إعلان من الصندوق', icon: <Megaphone className="size-9" />, tint: 'from-brand-900 via-brand-600 to-gold-700' },
  celebration: { label: 'خبر سعيد / إنجاز', badge: 'خبر يفرح', icon: <PartyPopper className="size-9" />, confetti: true, tint: 'from-gold-700 via-gold-500 to-brand-600' },
  important: { label: 'تنبيه مهم', badge: 'تنبيه مهم', icon: <BellRing className="size-9" />, tint: 'from-[#7a3b2a] via-[#A8654A] to-brand-900' },
  eid: { label: 'تهنئة عيد', badge: 'عيدكم مبارك', icon: <Star className="size-9" />, confetti: true, tint: 'from-brand-900 via-brand-600 to-gold-500' },
  ramadan: { label: 'رمضان', badge: 'رمضان كريم', icon: <Moon className="size-9" />, tint: 'from-brand-900 via-[#3d2249] to-gold-700' },
};

const CONFETTI = Array.from({ length: 18 }, (_, i) => ({
  left: `${(i * 53) % 100}%`, delay: `${(i * 0.37) % 3}s`, dur: `${4 + ((i * 7) % 5) * 0.6}s`,
  color: ['#B8925A', '#4A2A5A', '#D6BC8C', '#C9A6DC'][i % 4], size: 6 + (i % 3) * 3, rot: (i * 47) % 360,
}));

/** The full-screen motion card. Used by members (live) and by the manager (preview). */
export function AnnouncementView({ a, onClose, preview }: { a: Announcement; onClose: () => void; preview?: boolean }) {
  const [leaving, setLeaving] = useState(false);
  const st = STYLES[a.style] ?? STYLES.news;
  const close = () => { setLeaving(true); setTimeout(onClose, 550); };
  const words = a.title.trim().split(/\s+/);
  const external = !!a.cta_link && /^https:\/\//.test(a.cta_link);
  let t = 300;
  const dBadge = t; t += 350;
  const dIcon = t; t += 350;
  const dTitle = t; t += words.length * 110 + 250;
  const dHigh = t; if (a.highlight) t += 450;
  const dBody = t; t += 300;
  const dCta = t;
  return (
    <div role="dialog" aria-modal="true" aria-label={a.title} className={clsx('mg-stage', leaving && 'mg-out')}>
      <div className="mg-blobs" aria-hidden><div className="mg-blob b1" /><div className="mg-blob b2" /><div className="mg-blob b3" /></div>
      {st.confetti && <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        {CONFETTI.map((c, i) => <span key={i} className="mg-confetti" style={{ left: c.left, width: c.size, height: c.size * 1.6, background: c.color,
          animationDelay: c.delay, animationDuration: c.dur, ['--r' as any]: `${c.rot}deg` }} />)}</div>}
      {preview && <div className="absolute top-4 rounded-full bg-brand-900/85 px-3 py-1 text-xs text-white" style={{ top: 'max(16px, env(safe-area-inset-top))' }}>معاينة — هكذا يظهر للأعضاء</div>}

      <div className="relative flex w-full max-w-2xl flex-col items-center">
        <div className="mg-pill rounded-full border border-gold-300 bg-white/70 px-4 py-1.5 text-sm font-semibold text-gold-700 backdrop-blur" style={{ ['--d' as any]: `${dBadge}ms` }}>
          {a.badge || st.badge}</div>
        <div className={clsx('mg-pop mt-6 flex size-20 items-center justify-center rounded-[26px] bg-gradient-to-bl text-[#F6F1E8] shadow-xl', st.tint)} style={{ ['--d' as any]: `${dIcon}ms` }}>{st.icon}</div>
        <h2 className="mt-6 px-2 font-display text-[38px] font-extrabold leading-[1.3] sm:text-[56px]">
          {words.map((w, i) => <span key={i} className="mg-word mg-grad" style={{ ['--i' as any]: i, ['--d' as any]: `${dTitle}ms` }}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}
        </h2>
        {a.highlight && <div className="mg-pop mg-grad mt-2 font-display text-[64px] font-extrabold leading-none sm:text-[96px]" style={{ ['--d' as any]: `${dHigh}ms` }}>{a.highlight}</div>}
        {a.body && <p className="mg-in mt-5 max-w-xl whitespace-pre-line text-base leading-8 text-brand-800/85 sm:text-lg" style={{ ['--d' as any]: `${dBody}ms` }}>{a.body}</p>}
        <div className="mg-in mt-8 flex flex-wrap items-center justify-center gap-3" style={{ ['--d' as any]: `${dCta}ms` }}>
          {a.cta_label && a.cta_link && <a href={a.cta_link} onClick={() => { if (!external) close(); }} target={external ? '_blank' : undefined} rel={external ? 'noopener noreferrer' : undefined}
            className={clsx('rounded-full bg-gradient-to-l px-6 py-3 font-semibold text-[#F6F1E8] shadow-lg', st.tint)}>{a.cta_label}</a>}
          <button onClick={close} className={clsx('rounded-full px-6 py-3 font-semibold', a.cta_label && a.cta_link ? 'border border-brand-200 bg-white/70 text-brand-800' : 'bg-brand-900 text-[#F6F1E8] shadow-lg')}>
            {preview ? 'إغلاق المعاينة' : 'تم'}</button>
        </div>
      </div>
      <div className="mg-band" aria-hidden />
    </div>
  );
}

/** Shows the newest live announcement once (after the welcome intro), then records that this user saw it. */
export function AnnouncementGate() {
  const { profile } = useAuth();
  const [a, setA] = useState<Announcement | null>(null);
  useEffect(() => {
    if (!profile) return;
    let alive = true;
    (async () => {
      let x: Announcement | null = null;
      try { x = await rpc<Announcement | null>('current_announcement'); } catch { return; }
      if (!alive || !x?.id) return;
      // a repeat-each-login announcement still shows only once per browser session
      const key = 'asf-ann-' + x.id;
      try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, '1'); } catch {}
      const show = () => alive && setA(x);
      if (welcomeState.active) window.addEventListener('asf-welcome-done', show, { once: true });
      else setTimeout(show, 400);
    })();
    return () => { alive = false; };
  }, [profile?.id]); // eslint-disable-line
  if (!a) return null;
  return <AnnouncementView a={a} onClose={() => { if (a.id) rpc('mark_announcement_seen', { p_id: a.id }).catch(() => {}); setA(null); }} />;
}
