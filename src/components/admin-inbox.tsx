'use client';
import clsx from 'clsx';
import { useState, type ReactNode } from 'react';
import { ArrowLeft, Banknote, CalendarClock, CircleCheck, FileText, HandCoins, PiggyBank, Send, TriangleAlert } from 'lucide-react';
import { go } from '@/lib/nav';
import { newKey, rpc } from '@/lib/supabase';
import { useData } from '@/lib/hooks';
import { date, sar, today } from '@/lib/format';
import { Button, Field, Input, Modal, useToast } from './ui';

type Inbox = {
  loans: { id: string; loan_no: string; member: string; amount: string; months: number; purpose: string; mode: string; created_at: string }[];
  deposits: { id: string; member: string; amount: string; note: string | null; created_at: string }[];
  withdrawals: { id: string; member: string; amount: string; status: 'pending' | 'approved'; reason: string | null; created_at: string }[];
  reschedules: { id: string; loan_id: string; loan_no: string; member: string; mode: string; start_date: string; installments: number; note: string | null }[];
  notices: { id: string; member_id: string; member: string; amount: string; paid_on: string; note: string | null; created_at: string }[];
  overdue: { contributions: { members: number; amount: string }; installments: { loans: number; amount: string } };
  due_this_week: { count: number; amount: string };
};

/** «What needs you today» — every pending decision in one list, actionable in place. */
export function AdminInbox() {
  const toast = useToast();
  const d = useData<Inbox>(() => rpc<Inbox>('admin_inbox'));
  const [busy, setBusy] = useState<string | null>(null);
  const [ask, setAsk] = useState<{ title: string; run: (note: string) => Promise<unknown> } | null>(null);
  if (!d.data) return null;
  const x = d.data;
  const act = async (key: string, fn: () => Promise<unknown>, ok: string) => {
    setBusy(key);
    try { await fn(); toast.ok(ok); d.reload(); } catch (e: any) { toast.err(e.message); } finally { setBusy(null); }
  };
  const count = x.loans.length + x.deposits.length + x.withdrawals.length + x.reschedules.length + x.notices.length;
  const odC = Number(x.overdue.contributions.amount), odI = Number(x.overdue.installments.amount);

  return (
    <section className="mb-6 overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex items-center justify-between gap-3 border-b border-line px-5 py-4">
        <h2 className="flex items-center gap-2 font-display text-lg font-semibold">اللي يحتاجك اليوم
          {count > 0 && <span className="rounded-full bg-gold-500 px-2 py-0.5 text-xs font-semibold text-white num-cell">{count}</span>}</h2>
        <span className="text-xs text-muted">{date(today())}</span>
      </header>

      {count === 0 && <div className="flex items-center gap-3 px-5 py-5 text-sm text-ink-2"><CircleCheck className="size-5 text-pos" />ما فيه طلبات تنتظرك — كل شي تمام.</div>}

      <ul className="divide-y divide-line">
        {x.notices.map(n => <Row key={'n' + n.id} icon={<Send />} tone="gold" title={<>بلاغ سداد من <b>{n.member}</b></>}
          meta={<>حوّل <b className="num-cell">{sar(n.amount)}</b> · {date(n.paid_on)}{n.note ? ` · ${n.note}` : ''}</>}>
          <Button size="sm" variant="secondary" onClick={() => go(`/admin/members/view/?id=${n.member_id}`)}>سجّل الدفعة</Button>
          <Button size="sm" loading={busy === 'n' + n.id} onClick={() => act('n' + n.id, () => rpc('admin_handle_notice', { p_id: n.id, p_status: 'done' }), 'تمت معالجة البلاغ')}>تم</Button>
          <Button size="sm" variant="ghost" onClick={() => act('n' + n.id, () => rpc('admin_handle_notice', { p_id: n.id, p_status: 'dismissed' }), 'تم تجاهل البلاغ')}>تجاهل</Button>
        </Row>)}

        {x.loans.map(l => <Row key={'l' + l.id} icon={<HandCoins />} title={<>طلب قرض من <b>{l.member}</b></>}
          meta={<><b className="num-cell">{sar(l.amount)}</b> · {l.mode === 'lump' ? 'دفعة كاملة' : `${l.months} شهر`} · {l.purpose}</>}>
          <Button size="sm" onClick={() => go(`/admin/loans/view/?id=${l.id}`)}>مراجعة واعتماد</Button>
          <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `رفض طلب قرض ${l.member}`, run: note => rpc('reject_loan', { p_loan: l.id, p_note: note }) })}>رفض</Button>
        </Row>)}

        {x.deposits.map(r => <Row key={'d' + r.id} icon={<PiggyBank />} title={<>طلب إيداع من <b>{r.member}</b></>}
          meta={<><b className="num-cell">{sar(r.amount)}</b>{r.note ? ` · ${r.note}` : ''} · {date(r.created_at)}</>}>
          <Button size="sm" loading={busy === 'd' + r.id} onClick={() => act('d' + r.id, () => rpc('confirm_deposit', { p_deposit: r.id, p_date: today(), p_reference: null, p_key: newKey() }), 'تم تأكيد الاستلام وإضافته لرصيد العضو')}>تأكيد الاستلام</Button>
          <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `رفض إيداع ${r.member}`, run: note => rpc('reject_deposit', { p_deposit: r.id, p_note: note }) })}>رفض</Button>
        </Row>)}

        {x.withdrawals.map(w => <Row key={'w' + w.id} icon={<Banknote />} title={<>طلب سحب من <b>{w.member}</b>{w.status === 'approved' && <span className="ms-2 text-xs font-normal text-gold-700">معتمد — بانتظار الصرف</span>}</>}
          meta={<><b className="num-cell">{sar(w.amount)}</b>{w.reason ? ` · ${w.reason}` : ''}</>}>
          {w.status === 'pending'
            ? <Button size="sm" loading={busy === 'w' + w.id} onClick={() => act('w' + w.id, () => rpc('approve_withdrawal', { p_id: w.id, p_note: null }), 'تم اعتماد السحب')}>اعتماد</Button>
            : <Button size="sm" loading={busy === 'w' + w.id} onClick={() => act('w' + w.id, () => rpc('pay_withdrawal', { p_id: w.id, p_paid_on: today(), p_reference: null, p_key: newKey() }), 'تم تسجيل الصرف')}>سجّل الصرف</Button>}
          {w.status === 'pending' && <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `رفض سحب ${w.member}`, run: note => rpc('reject_withdrawal', { p_id: w.id, p_note: note }) })}>رفض</Button>}
        </Row>)}

        {x.reschedules.map(r => <Row key={'r' + r.id} icon={<CalendarClock />} title={<>إعادة جدولة <span className="num-cell">{r.loan_no}</span> — <b>{r.member}</b></>}
          meta={<>{r.mode === 'lump' ? `دفعة كاملة ${date(r.start_date)}` : `${r.installments} قسط من ${date(r.start_date)}`}{r.note ? ` · «${r.note}»` : ''}</>}>
          <Button size="sm" loading={busy === 'r' + r.id} onClick={() => act('r' + r.id, () => rpc('decide_loan_reschedule', { p_id: r.id, p_approve: true, p_note: null }), 'تمت إعادة الجدولة')}>موافقة</Button>
          <Button size="sm" variant="ghost" onClick={() => setAsk({ title: `رفض إعادة جدولة ${r.member}`, run: note => rpc('decide_loan_reschedule', { p_id: r.id, p_approve: false, p_note: note }) })}>رفض</Button>
          <Button size="sm" variant="ghost" icon={<FileText className="size-4" />} onClick={() => go(`/admin/loans/view/?id=${r.loan_id}`)}>القرض</Button>
        </Row>)}
      </ul>

      {(odC > 0 || odI > 0 || x.due_this_week.count > 0) && <div className="flex flex-wrap gap-2 border-t border-line bg-canvas/60 px-5 py-3 text-xs">
        {odC > 0 && <a href="/admin/contributions/" className="flex min-h-9 items-center gap-1.5 rounded-full bg-[#f8ece6] px-3 text-[#7f4630]"><TriangleAlert className="size-3.5" />
          اشتراكات متأخرة: <b className="num-cell">{sar(odC)}</b> ({x.overdue.contributions.members} عضو)<ArrowLeft className="size-3" /></a>}
        {odI > 0 && <a href="/admin/loans/" className="flex min-h-9 items-center gap-1.5 rounded-full bg-[#f8ece6] px-3 text-[#7f4630]"><TriangleAlert className="size-3.5" />
          أقساط متأخرة: <b className="num-cell">{sar(odI)}</b> ({x.overdue.installments.loans} قرض)<ArrowLeft className="size-3" /></a>}
        {x.due_this_week.count > 0 && <span className="flex min-h-9 items-center gap-1.5 rounded-full bg-gold-100 px-3 text-gold-700"><CalendarClock className="size-3.5" />
          أقساط تستحق هالأسبوع: <b className="num-cell">{sar(x.due_this_week.amount)}</b> ({x.due_this_week.count})</span>}
      </div>}

      {ask && <RejectModal title={ask.title} onClose={() => setAsk(null)} onSubmit={async note => { await act('ask', () => ask.run(note), 'تم الرفض وإبلاغ العضو'); setAsk(null); }} />}
    </section>
  );
}

function Row({ icon, title, meta, tone, children }: { icon: ReactNode; title: ReactNode; meta: ReactNode; tone?: 'gold'; children: ReactNode }) {
  return (
    <li className="flex flex-wrap items-center gap-3 px-5 py-3.5">
      <span className={clsx('flex size-10 shrink-0 items-center justify-center rounded-xl [&_svg]:size-5', tone === 'gold' ? 'bg-gold-100 text-gold-700' : 'bg-brand-50 text-brand-600')}>{icon}</span>
      <div className="min-w-0 flex-1 text-sm"><div className="truncate">{title}</div><div className="truncate text-xs text-muted">{meta}</div></div>
      <div className="flex flex-wrap gap-2">{children}</div>
    </li>
  );
}

function RejectModal({ title, onClose, onSubmit }: { title: string; onClose: () => void; onSubmit: (note: string) => Promise<void> }) {
  const [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  return <Modal open onClose={onClose} title={title} footer={<Button variant="danger" loading={busy} disabled={note.trim().length < 3}
    onClick={async () => { setBusy(true); try { await onSubmit(note.trim()); } finally { setBusy(false); } }}>رفض الطلب</Button>}>
    <Field label="سبب الرفض (يوصل للعضو)"><Input value={note} onChange={e => setNote(e.target.value)} autoFocus maxLength={300} /></Field>
  </Modal>;
}
