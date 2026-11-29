'use client';
import clsx from 'clsx';
import { useState } from 'react';
import { CalendarClock, CircleCheck, Send, TriangleAlert } from 'lucide-react';
import { rpc } from '@/lib/supabase';
import { useData } from '@/lib/hooks';
import { date, sar, today } from '@/lib/format';
import { Button, Field, Input, MoneyInput, Modal, isMoney, useToast } from './ui';
import { CountUp } from './count-up';

type Due = {
  month_end: string; today: string; total: string; overdue: string; next_due: string | null;
  items: { kind: 'contribution' | 'installment'; label: string; amount: string; due_date: string; overdue: boolean; loan_id: string | null }[];
  notice: { id: string; amount: string; paid_on: string; created_at: string } | null;
};
const daysTo = (d: string, t: string) => Math.round((Date.parse(d) - Date.parse(t)) / 86400000);

/** «What do I owe this month?» — the first thing on the member home. */
export function DuesCard() {
  const d = useData<Due | null>(() => rpc<Due | null>('member_month_due'));
  const [open, setOpen] = useState(false);
  if (!d.data) return null;
  const x = d.data, total = Number(x.total), overdue = Number(x.overdue);
  const nd = x.next_due ? daysTo(x.next_due, x.today) : null;
  const clear = total <= 0;
  return (
    <section className={clsx('mb-4 overflow-hidden rounded-2xl border', overdue > 0 ? 'border-clay/40 bg-[#fbf1ec]' : clear ? 'border-pos/30 bg-[#eef6f0]' : 'dues-lav')}>
      <div className="flex flex-wrap items-center justify-between gap-4 p-4 sm:p-5">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-sm font-medium text-ink-2">
            {overdue > 0 ? <TriangleAlert className="size-4 text-neg" /> : clear ? <CircleCheck className="size-4 text-pos" /> : <span className="flex size-7 items-center justify-center rounded-lg bg-brand-600 text-gold-300"><CalendarClock className="size-4" /></span>}
            {clear ? 'ما عليك شي هالشهر' : 'المستحق عليك حتى نهاية الشهر'}</div>
          {!clear && <div className={clsx('mt-1 font-display text-[32px] font-semibold leading-tight num-cell', overdue > 0 ? 'text-neg' : 'text-brand-700')}>
            <CountUp value={total} format={sar} /></div>}
          <div className="mt-1 text-xs text-muted">
            {clear ? 'كل اشتراكاتك وأقساطك مسددة — الله يبارك لك.'
              : overdue > 0 ? <>منها <b className="text-neg num-cell">{sar(overdue)}</b> متأخرة — سددها بأقرب وقت</>
              : x.next_due ? <>يستحق {date(x.next_due)} · {nd === 0 ? 'اليوم' : nd === 1 ? 'بكرة' : `بعد ${nd} أيام`}</> : null}
          </div>
        </div>
        {!clear && (x.notice
          ? <div className="rounded-xl bg-white/70 px-3 py-2 text-xs text-ink-2"><span className="font-semibold">بلّغت المدير</span> بتحويل <span className="num-cell">{sar(x.notice.amount)}</span><br /><span className="text-muted">بانتظار التسجيل</span></div>
          : <Button icon={<Send className="size-4" />} onClick={() => setOpen(true)}>سدّدت؟ بلّغ المدير</Button>)}
      </div>
      {!clear && <ul className={clsx('divide-y border-t text-sm', overdue > 0 ? 'divide-black/5 border-black/5 bg-white/40' : 'dues-lav-list')}>
        {x.items.map((i, k) => <li key={k} className="flex items-center justify-between gap-3 px-4 py-2.5 sm:px-5">
          <span className="min-w-0 truncate">{i.loan_id ? <a href={`/member/loans/view/?id=${i.loan_id}`} className="hover:text-brand-600">{i.label}</a> : i.label}</span>
          <span className="flex shrink-0 items-center gap-3"><span className={clsx('text-xs num-cell', i.overdue ? 'text-neg' : 'text-muted')}>{i.overdue ? 'متأخر · ' : ''}{date(i.due_date)}</span>
            <span className="font-semibold num-cell">{sar(i.amount)}</span></span>
        </li>)}
      </ul>}
      <ReportModal open={open} total={total} onClose={() => setOpen(false)} onSaved={() => { setOpen(false); d.reload(); }} />
    </section>
  );
}

function ReportModal({ open, total, onClose, onSaved }: { open: boolean; total: number; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(''), [day, setDay] = useState(today()), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const [last, setLast] = useState(false);
  if (open && !last) { setLast(true); setAmount(total.toFixed(2)); setDay(today()); setNote(''); }
  if (!open && last) setLast(false);
  const save = async () => {
    setBusy(true);
    try { await rpc('member_report_payment', { p_amount: amount, p_paid_on: day, p_note: note || null }); toast.ok('وصل البلاغ لمدير الصندوق — بيسجّل الدفعة ويوصلك إشعار'); onSaved(); }
    catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  };
  return <Modal open={open} onClose={onClose} title="بلّغ مدير الصندوق بالسداد" footer={<Button loading={busy} disabled={!isMoney(amount)} onClick={save}>إرسال البلاغ</Button>}>
    <p className="text-sm text-muted">حوّلت لحساب الصندوق؟ أرسل البلاغ وبيوصل للمدير يسجّل الدفعة. المبلغ ما يُخصم من شي هنا — هو تنبيه فقط.</p>
    <Field label="المبلغ المحوّل"><MoneyInput value={amount} onChange={setAmount} /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="تاريخ التحويل"><Input type="date" value={day} max={today()} onChange={e => setDay(e.target.value)} /></Field>
      <Field label="ملاحظة (اختياري)"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={300} placeholder="مثلاً رقم الحوالة" /></Field>
    </div>
  </Modal>;
}
