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

const CHIPS: { label: string; icon: ReactNode; pos: React.CSSProperties; fx: string; fy: string; fr: string }[] = [
  { label: 'رصيدي', icon: <Wallet className="size-5" />, pos: { right: '8%', top: '17%' }, fx: '60px', fy: '-80px', fr: '-14deg' },
  { label: 'قروضي', icon: <HandCoins className="size-5" />, pos: { left: '9%', top: '20%' }, fx: '-70px', fy: '-60px', fr: '12deg' },
  { label: 'ماليتي', icon: <PieChart className="size-5" />, pos: { right: '11%', bottom: '22%' }, fx: '80px', fy: '60px', fr: '10deg' },
  { label: 'نَجْد', icon: <Sparkles className="size-5" />, pos: { left: '12%', bottom: '24%' }, fx: '-80px', fy: '70px', fr: '-12deg' },
  { label: 'تقويمي', icon: <CalendarDays className="size-5" />, pos: { left: '44%', top: '11%' }, fx: '0px', fy: '-90px', fr: '8deg' },
];

/** Najdi mud wall: stepped shurfa merlons over a wall body pierced with triangular vents, edged in gold. */
function NajdiWall({ top }: { top?: boolean }) {
  const id = top ? 'nw-top' : 'nw-bottom';
  return (
    <svg aria-hidden className={clsx('mg-wall', top && 'mg-wall-top')} width="100%" height={top ? 46 : 74} preserveAspectRatio="none">
      <defs>
        <pattern id={id} width="64" height="74" patternUnits="userSpaceOnUse" y={top ? -12 : 0}>
          <path d="M6 42 V34 H14 V26 H22 V18 H42 V26 H50 V34 H58 V42 Z" fill="#4A2A5A" />
          <path d="M28 18 L32 11 L36 18 Z" fill="#B8925A" opacity=".9" />
          <rect x="0" y="42" width="64" height="32" fill="#4A2A5A" />
          <rect x="0" y="42" width="64" height="1.6" fill="#B8925A" />
          <path d="M26 64 L32 52 L38 64 Z" fill="#2A1733" />
          <path d="M27.6 63 L32 54.3 L36.4 63 Z" fill="#B8925A" opacity=".35" />
          <path d="M60 58 L64 50 L68 58 Z M-4 58 L0 50 L4 58 Z" fill="#2A1733" />
          <rect x="0" y="70" width="64" height="4" fill="#3D2249" />
        </pattern>
      </defs>
      <rect width="100%" height="100%" fill={`url(#${id})`} />
    </svg>
  );
}

/** Full-screen motion intro shown once per browser session after signing in. Tap anywhere to skip.
 *  Night-plum stage with the Najdi wall, Shurfa texture and gold — the luxury of the first intro with the new motion. */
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
    const t = setTimeout(() => setLeaving(true), 5600);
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
    <div role="dialog" aria-label="ترحيب" onClick={() => setLeaving(true)} className={clsx('mg-stage mg-night cursor-pointer select-none', leaving && 'mg-out')}>
      <div className="mg-tex" aria-hidden />
      <div className="mg-blobs" aria-hidden><div className="mg-blob b1" /><div className="mg-blob b2" /><div className="mg-blob b3" /></div>
      <div className="mg-halo" aria-hidden />
      <div className="mg-frame" aria-hidden />
      <NajdiWall top />
      {CHIPS.map((c, i) => <div key={c.label} aria-hidden className="mg-chip mg-chip-night hidden size-[84px] sm:flex"
        style={{ ...c.pos, ['--d' as any]: `${1700 + i * 90}ms`, ['--fx' as any]: c.fx, ['--fy' as any]: c.fy, ['--fr' as any]: c.fr }}>
        {c.icon}<span className="mt-1 text-[11px] font-medium text-[#F6F1E8]/85">{c.label}</span></div>)}
      <div className="relative flex flex-col items-center">
        <img src="/brand/mark-gold.svg" alt="" className="mg-pop h-24 w-28 drop-shadow-[0_8px_30px_rgba(184,146,90,.45)] sm:h-28 sm:w-32" style={{ ['--d' as any]: '200ms' }} />
        <div className="mg-orn mt-6" style={{ ['--d' as any]: '650ms' }} aria-hidden><span /><i /><span /></div>
        <div className="mg-in mt-4 font-display text-xl font-semibold text-gold-300 sm:text-2xl" style={{ ['--d' as any]: '800ms' }}>{greeting()}</div>
        <div className="mg-in mt-1 px-4" style={{ ['--d' as any]: '1050ms' }}>
          <div className="mg-gold font-display text-[64px] font-extrabold leading-[1.25] sm:text-[88px]">{name}</div></div>
        <div className="mg-pill mt-5 rounded-full border border-gold-500/45 bg-white/[.06] px-6 py-2.5 text-base font-medium text-[#F6F1E8] backdrop-blur-sm sm:text-lg"
          style={{ ['--d' as any]: '1550ms' }}>{phrase}</div>
      </div>
      <div className="mg-in absolute bottom-24 text-xs text-gold-300/60" style={{ ['--d' as any]: '2600ms' }}>اضغط للمتابعة</div>
      <NajdiWall />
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
