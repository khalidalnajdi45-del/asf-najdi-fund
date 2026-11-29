'use client';
import { useEffect, useState, type ReactNode } from 'react';
import clsx from 'clsx';
import { CalendarDays, HandCoins, PieChart, Sparkles, Wallet } from 'lucide-react';
import { useAuth } from '@/lib/auth';

/** Family phrases shown under the greeting — edit freely. */
export const FAMILY_PHRASES = [
  'ما يجمعنا أكبر من أي رصيد',
  'سنشد عضدك بأخيك',
  'صندوقنا أمان العائلة اليوم وبكرة',
  'يد الله مع الجماعة',
  'كل ريال ندخره اليوم سند لأهلنا بكرة',
  'التكافل عادة أهلنا… ونكملها',
  'قليلٌ دائم خيرٌ من كثيرٍ منقطع',
  'بيت النجدي عامر بأهله',
];

function riyadhHour() {
  return Number(new Intl.DateTimeFormat('en-US', { hour: 'numeric', hourCycle: 'h23', timeZone: 'Asia/Riyadh' }).format(new Date()));
}
export function greeting() {
  return riyadhHour() < 12 ? 'صباح الخير' : 'مساء الخير';
}
export function firstName(full?: string | null) {
  const n = (full ?? '').replace(/\(.*?\)/g, '').trim().split(/\s+/)[0];
  return n || '';
}

/** Cycles through the phrases; returns the current one and a key that changes with it (for re-animation). */
export function usePhrases() {
  const { fund } = useAuth();
  const list = fund?.welcome_phrases?.filter(Boolean);
  return list && list.length ? list : FAMILY_PHRASES;
}
export function usePhrase(intervalMs: number, random = false) {
  const list = usePhrases();
  const [i, setI] = useState(() => (random ? Math.floor(Math.random() * 1000) : 0));
  useEffect(() => {
    if (list.length < 2) return;
    const t = setInterval(() => setI(x => x + 1), intervalMs);
    return () => clearInterval(t);
  }, [intervalMs, list.length]);
  const k = i % list.length;
  return { phrase: list[k], key: k };
}

const SEEN_KEY = 'asf-welcome-seen';

/** Lets the announcement overlay wait until the welcome intro has finished. */
export const welcomeState = { active: false };
const welcomeDone = () => { welcomeState.active = false; try { window.dispatchEvent(new Event('asf-welcome-done')); } catch {} };

const CHIPS: { label: string; icon: ReactNode; cls: string; pos: React.CSSProperties; fx: string; fy: string; fr: string }[] = [
  { label: 'رصيدي', icon: <Wallet className="size-5" />, cls: 'bg-brand-900 text-gold-300', pos: { right: '8%', top: '14%' }, fx: '60px', fy: '-80px', fr: '-14deg' },
  { label: 'قروضي', icon: <HandCoins className="size-5" />, cls: 'bg-white text-brand-800', pos: { left: '9%', top: '18%' }, fx: '-70px', fy: '-60px', fr: '12deg' },
  { label: 'ماليتي', icon: <PieChart className="size-5" />, cls: 'bg-[#D6BC8C] text-brand-900', pos: { right: '11%', bottom: '20%' }, fx: '80px', fy: '60px', fr: '10deg' },
  { label: 'نَجْد', icon: <Sparkles className="size-5" />, cls: 'bg-brand-600 text-gold-300', pos: { left: '12%', bottom: '22%' }, fx: '-80px', fy: '70px', fr: '-12deg' },
  { label: 'تقويمي', icon: <CalendarDays className="size-5" />, cls: 'bg-white text-brand-800', pos: { left: '43%', top: '7%' }, fx: '0px', fy: '-90px', fr: '8deg' },
];

/** Full-screen motion intro shown once per browser session after signing in. Tap anywhere to skip. */
export function WelcomeSplash() {
  const { profile } = useAuth();
  const [show, setShow] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const { phrase } = usePhrase(60000, true);

  useEffect(() => {
    let seen = false;
    try { seen = sessionStorage.getItem(SEEN_KEY) === '1'; sessionStorage.setItem(SEEN_KEY, '1'); } catch {}
    if (!seen) { welcomeState.active = true; setShow(true); }
  }, []);
  useEffect(() => {
    if (!show) return;
    const t = setTimeout(() => setLeaving(true), 5200);
    return () => clearTimeout(t);
  }, [show]);
  useEffect(() => {
    if (!leaving) return;
    const t = setTimeout(() => { setShow(false); welcomeDone(); }, 600);
    return () => clearTimeout(t);
  }, [leaving]);

  if (!show || !profile) return null;
  const name = firstName(profile.full_name);
  return (
    <div role="dialog" aria-label="ترحيب" onClick={() => setLeaving(true)} className={clsx('mg-stage cursor-pointer select-none', leaving && 'mg-out')}>
      <div className="mg-blobs" aria-hidden><div className="mg-blob b1" /><div className="mg-blob b2" /><div className="mg-blob b3" /></div>
      {CHIPS.map((c, i) => <div key={c.label} aria-hidden className={clsx('mg-chip hidden size-[86px] sm:flex', c.cls)}
        style={{ ...c.pos, ['--d' as any]: `${1500 + i * 90}ms`, ['--fx' as any]: c.fx, ['--fy' as any]: c.fy, ['--fr' as any]: c.fr }}>
        {c.icon}<span className="mt-1 text-[11px] font-medium">{c.label}</span></div>)}
      <div className="relative flex flex-col items-center">
        <img src="/brand/mark-gold.svg" alt="" className="mg-pop h-20 w-24 sm:h-24 sm:w-28" style={{ ['--d' as any]: '150ms' }} />
        <div className="mg-in mt-6 font-display text-xl font-semibold text-gold-700 sm:text-2xl" style={{ ['--d' as any]: '600ms' }}>{greeting()}</div>
        <div className="mg-in mg-grad mt-1 px-4 font-display text-[64px] font-extrabold leading-[1.25] sm:text-[88px]" style={{ ['--d' as any]: '850ms' }}>{name}</div>
        <div className="mg-pill mt-5 rounded-full bg-gradient-to-l from-brand-900 via-brand-600 to-gold-700 px-6 py-2.5 text-base font-medium text-[#F6F1E8] shadow-lg sm:text-lg"
          style={{ ['--d' as any]: '1350ms' }}>{phrase}</div>
      </div>
      <div className="mg-in absolute bottom-14 text-xs text-brand-700/60" style={{ ['--d' as any]: '2400ms' }}>اضغط للمتابعة</div>
      <div className="mg-band" aria-hidden />
    </div>
  );
}

/** Greeting band at the top of each dashboard, with phrases that rotate every few seconds. */
export function GreetingBand({ subtitle }: { subtitle?: React.ReactNode }) {
  const { profile } = useAuth();
  const { phrase, key } = usePhrase(6000);
  return (
    <section className="shurfa relative mb-6 overflow-hidden rounded-2xl bg-brand-900 px-6 py-6 text-white sm:px-8">
      <img src="/brand/mark-plum.svg" alt="" aria-hidden className="pointer-events-none absolute -bottom-10 -left-8 w-56 opacity-60" />
      <div className="relative">
        <div className="font-display text-sm text-gold-300">{greeting()}</div>
        <h1 className="font-display text-[28px] font-semibold leading-tight sm:text-[32px]">{firstName(profile?.full_name)}</h1>
        <div className="mt-2 h-7 overflow-hidden">
          <p key={key} className="asf-phrase text-[15px] text-brand-100">{phrase}</p>
        </div>
        {subtitle && <div className="mt-3 text-xs text-brand-200">{subtitle}</div>}
      </div>
    </section>
  );
}

/** Brand boot screen shown while a saved session is being restored — so a signed-in user never sees the login form. */
export function BootScreen() {
  return (
    <div className="shurfa fixed inset-0 z-[90] flex items-center justify-center bg-brand-900">
      <img src="/brand/mark-gold.svg" alt="" className="h-20 w-24 animate-pulse opacity-90" />
    </div>
  );
}
