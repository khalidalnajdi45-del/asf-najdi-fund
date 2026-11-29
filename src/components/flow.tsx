'use client';
import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import { Check, X } from 'lucide-react';
import { go } from '@/lib/nav';
import { date as fmtDate } from '@/lib/format';
import { Button, Modal } from './ui';

// ------------------------------------------------------------ request tracker (like a parcel)
export type Step = { label: string; at?: string | null };
export type Track = { steps: Step[]; done: number; failed?: string | null };

/** Horizontal stepper: `done` steps are complete, the next one is in progress; `failed` replaces the in-progress step. */
export function RequestTracker({ t, compact }: { t: Track; compact?: boolean }) {
  return (
    <ol className={clsx('flex w-full items-start', compact ? 'gap-1' : 'gap-1.5')} aria-label="مراحل الطلب">
      {t.steps.map((s, i) => {
        const isDone = i < t.done, isCur = i === t.done, failed = isCur && !!t.failed;
        return (
          <li key={i} className="flex min-w-0 flex-1 flex-col items-center text-center">
            <div className="flex w-full items-center">
              <span className={clsx('h-[3px] flex-1 rounded-full', i === 0 ? 'opacity-0' : i <= t.done ? 'bg-gold-500' : 'bg-line')} />
              <span className={clsx('flex shrink-0 items-center justify-center rounded-full', compact ? 'size-5' : 'size-7',
                isDone ? 'bg-gold-500 text-white' : failed ? 'bg-clay text-white' : isCur ? 'bg-surface text-brand-600 ring-2 ring-brand-600' : 'bg-canvas text-muted ring-1 ring-line-strong')}>
                {isDone ? <Check className={compact ? 'size-3' : 'size-4'} /> : failed ? <X className={compact ? 'size-3' : 'size-4'} />
                  : isCur ? <span className="size-2 animate-pulse rounded-full bg-brand-600" /> : <span className="text-[10px] num-cell">{i + 1}</span>}
              </span>
              <span className={clsx('h-[3px] flex-1 rounded-full', i === t.steps.length - 1 ? 'opacity-0' : i < t.done ? 'bg-gold-500' : 'bg-line')} />
            </div>
            <span className={clsx('mt-1.5 px-0.5 leading-tight', compact ? 'text-[10px]' : 'text-[11px] sm:text-xs',
              isDone ? 'text-ink-2' : failed ? 'font-semibold text-neg' : isCur ? 'font-semibold text-brand-700' : 'text-muted')}>
              {failed ? t.failed : s.label}</span>
            {!compact && s.at && isDone && <span className="text-[10px] text-muted num-cell">{fmtDate(s.at)}</span>}
          </li>
        );
      })}
    </ol>
  );
}

export function loanTrack(l: { status: string; request_date?: string | null; decided_at?: string | null; disbursed_on?: string | null }): Track {
  const steps: Step[] = [{ label: 'أُرسل', at: l.request_date }, { label: 'قيد المراجعة' }, { label: 'اعتُمد', at: l.decided_at }, { label: 'صُرف', at: l.disbursed_on }];
  switch (l.status) {
    case 'pending': return { steps, done: 1 };
    case 'approved': return { steps, done: 3 };
    case 'rejected': return { steps, done: 1, failed: 'رُفض' };
    case 'cancelled': return { steps, done: 1, failed: 'أُلغي' };
    default: return { steps, done: 4 };
  }
}
export function depositTrack(d: { status: string; requested_at?: string | null; decided_at?: string | null; deposited_on?: string | null }): Track {
  const steps: Step[] = [{ label: 'أُرسل', at: d.requested_at }, { label: 'تأكيد الاستلام' }, { label: 'أُضيف لرصيدك', at: d.deposited_on ?? d.decided_at }];
  if (d.status === 'requested') return { steps, done: 1 };
  if (d.status === 'rejected') return { steps, done: 1, failed: 'رُفض' };
  if (d.status === 'cancelled') return { steps, done: 1, failed: 'أُلغي' };
  return { steps, done: 3 };
}
export function withdrawalTrack(w: { status: string; requested_at?: string | null; decided_at?: string | null; paid_on?: string | null }): Track {
  const steps: Step[] = [{ label: 'أُرسل', at: w.requested_at }, { label: 'قيد المراجعة' }, { label: 'اعتُمد', at: w.decided_at }, { label: 'صُرف', at: w.paid_on }];
  if (w.status === 'pending') return { steps, done: 1 };
  if (w.status === 'approved') return { steps, done: 3 };
  if (w.status === 'rejected') return { steps, done: 1, failed: 'رُفض' };
  if (w.status === 'cancelled') return { steps, done: 1, failed: 'أُلغي' };
  return { steps, done: 4 };
}
export function rescheduleTrack(r: { status: string; created_at?: string | null; decided_at?: string | null }): Track {
  const steps: Step[] = [{ label: 'أُرسل', at: r.created_at }, { label: 'بانتظار المدير' }, { label: 'اعتُمدت الجدولة', at: r.decided_at }];
  if (r.status === 'pending') return { steps, done: 1 };
  if (r.status === 'rejected') return { steps, done: 1, failed: 'رُفضت' };
  if (r.status === 'cancelled') return { steps, done: 1, failed: 'أُلغيت' };
  return { steps, done: 3 };
}

// ------------------------------------------------------------ confirm summary before sending
export function ConfirmSheet({ open, title, rows, note, confirmLabel = 'تأكيد وإرسال', busy, onConfirm, onClose }: {
  open: boolean; title: string; rows: [ReactNode, ReactNode][]; note?: ReactNode; confirmLabel?: string; busy?: boolean;
  onConfirm: () => void; onClose: () => void;
}) {
  return (
    <Modal open={open} onClose={onClose} title={title}
      footer={<><Button loading={busy} onClick={onConfirm}>{confirmLabel}</Button><Button variant="secondary" onClick={onClose}>تعديل</Button></>}>
      <dl className="divide-y divide-line rounded-xl border border-line">
        {rows.map(([k, v], i) => <div key={i} className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
          <dt className="text-muted">{k}</dt><dd className="text-end font-semibold num-cell">{v}</dd></div>)}
      </dl>
      {note && <p className="text-xs leading-6 text-muted">{note}</p>}
      <p className="text-sm font-medium text-ink-2">متأكد من البيانات؟</p>
    </Modal>
  );
}

// ------------------------------------------------------------ success screen (motion, fund identity)
export function SuccessStage({ title, subtitle, track, primary, secondary }: {
  title: string; subtitle?: ReactNode; track?: Track; primary: { label: string; href: string }; secondary?: { label: string; href: string };
}) {
  const [leaving, setLeaving] = useState(false);
  const leave = (href: string) => { setLeaving(true); setTimeout(() => go(href), 450); };
  const words = title.split(/\s+/);
  return (
    <div role="dialog" aria-modal="true" aria-label={title} className={clsx('mg-stage', leaving && 'mg-out')}>
      <div className="mg-blobs" aria-hidden><div className="mg-blob b1" /><div className="mg-blob b2" /><div className="mg-blob b3" /></div>
      <div className="relative flex w-full max-w-lg flex-col items-center">
        <div className="mg-pop flex size-20 items-center justify-center rounded-full bg-gradient-to-bl from-gold-700 via-gold-500 to-brand-600 text-white shadow-xl" style={{ ['--d' as any]: '150ms' }}>
          <Check className="size-10" strokeWidth={3} /></div>
        <h2 className="mt-6 font-display text-[34px] font-extrabold leading-[1.3] sm:text-[44px]">
          {words.map((w, i) => <span key={i} className="mg-word mg-grad" style={{ ['--i' as any]: i, ['--d' as any]: '450ms' }}>{w}{i < words.length - 1 ? ' ' : ''}</span>)}
        </h2>
        {subtitle && <p className="mg-in mt-3 text-base leading-7 text-brand-800/85" style={{ ['--d' as any]: '800ms' }}>{subtitle}</p>}
        {track && <div className="mg-in mt-7 w-full rounded-2xl border border-white/60 bg-white/70 p-4 shadow-sm backdrop-blur" style={{ ['--d' as any]: '1000ms' }}>
          <RequestTracker t={track} /></div>}
        <div className="mg-in mt-8 flex flex-wrap justify-center gap-3" style={{ ['--d' as any]: '1200ms' }}>
          <button onClick={() => leave(primary.href)} className="min-h-11 rounded-full bg-brand-900 px-6 py-3 font-semibold text-[#F6F1E8] shadow-lg">{primary.label}</button>
          {secondary && <button onClick={() => leave(secondary.href)} className="min-h-11 rounded-full border border-brand-200 bg-white/70 px-6 py-3 font-semibold text-brand-800">{secondary.label}</button>}
        </div>
      </div>
      <div className="mg-band" aria-hidden />
    </div>
  );
}
