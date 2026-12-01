'use client';
import clsx from 'clsx';
import { useMemo, useRef, useState, type ReactNode } from 'react';
import { ArrowDownLeft, ArrowUpRight, Brain, Pencil, ChevronLeft, ChevronRight, ClipboardPaste, Flag, Landmark, Lock, MessageSquareText, Pause, Play, Plus, Repeat, Settings2, Smartphone, Sparkles, Target, Trash2, TrendingDown, TrendingUp, Wallet } from 'lucide-react';
import { CommitmentModal, Commitments, Forecast, SettingsModal, ShortcutModal, ZakatCard, ZakatModal, type Ov2 } from './extras';
import { rpc } from '@/lib/supabase';
import { useData } from '@/lib/hooks';
import { useAuth } from '@/lib/auth';
import { date, num, RIYAL, sar, today } from '@/lib/format';
import { Celebrate } from '@/components/celebrate';
import { merchantKey, parseMany, type ParsedSms } from '@/lib/bank-sms';
import { Button, Card, ErrorBox, Field, Input, Loading, Modal, Spinner, MoneyInput, PageHeader, Select, isMoney, useToast } from '@/components/ui';

type Cat = { id: string; kind: 'income' | 'expense'; name: string; color: string };
type Tx = { id: string; kind: 'income' | 'expense'; amount: string; category_id: string | null; category: string | null; color: string | null; note: string | null; date: string; source: string };
type Ov = {
  month: string; categories: Cat[]; income: string; expense: string;
  by_category: { category_id: string | null; name: string; color: string; spent: string; budget: string | null }[];
  transactions: Tx[]; trend: { month: string; income: string; expense: string }[];
  recurring: { id: string; kind: string; amount: string; category_id: string | null; category: string | null; note: string | null; day: number; active: boolean }[];
  goals: { id: string; title: string; target: string; saved: string; target_date: string | null }[];
  fund_due: { contribution: string; installments: string } | null;
} & Ov2;

const MONTHS = ['يناير', 'فبراير', 'مارس', 'أبريل', 'مايو', 'يونيو', 'يوليو', 'أغسطس', 'سبتمبر', 'أكتوبر', 'نوفمبر', 'ديسمبر'];
const mLabel = (m: string) => `${MONTHS[Number(m.slice(5, 7)) - 1]} ${m.slice(0, 4)}`;
const shiftMonth = (m: string, k: number) => { const d = new Date(Date.UTC(Number(m.slice(0, 4)), Number(m.slice(5, 7)) - 1 + k, Number(m.slice(8, 10)))); return d.toISOString().slice(0, 10); };
const dm = (d: string) => `${Number(d.slice(8, 10))} ${MONTHS[Number(d.slice(5, 7)) - 1]}`;
/** Label a salary cycle by the month it mostly covers. */
const cycleMonth = (start: string) => { const d = new Date(Date.parse(start) + 15 * 86400000).toISOString(); return mLabel(d); };

export default function MyFinance() {
  const { profile, fund } = useAuth();
  const toast = useToast();
  const [month, setMonth] = useState(today());
  const d = useData<Ov>(() => rpc<Ov>('pf_overview', { p_month: month }), [month]);
  const [modal, setModal] = useState<null | 'tx' | 'sms' | 'budget' | 'goal' | 'rec' | 'settings' | 'commit' | 'zakat' | 'shortcut' | 'rules'>(null);
  const [edit, setEdit] = useState<Tx | null>(null);
  const [tab, setTab] = useState<'summary' | 'tx' | 'plans'>('summary');
  const on = (k: typeof tab) => clsx(tab !== k && 'hidden lg:block');
  const [txKind, setTxKind] = useState<'income' | 'expense'>('expense');
  const run = async (fn: () => Promise<unknown>, ok?: string) => {
    try { await fn(); if (ok) toast.ok(ok); d.reload(); } catch (e: any) { toast.err(e.message); }
  };

  if (d.error) return <ErrorBox>{d.error}</ErrorBox>;
  if (!d.data) return <Loading />;
  const o = d.data;
  const inc = num(o.income), exp = num(o.expense), saved = inc - exp;
  const rate = inc > 0 ? Math.round((saved / inc) * 100) : null;
  const cy = o.cycle, isCur = cy.start <= today() && today() <= cy.end;
  const calendar = Number(o.settings?.payday ?? 27) === 1;
  const cycleTitle = calendar ? mLabel(cy.start) : `${cycleMonth(cy.start)} · ${dm(cy.start)} – ${dm(cy.end)}`;
  const fundDue = o.fund_due ? num(o.fund_due.contribution) + num(o.fund_due.installments) : 0;
  const fundCat = o.categories.find(c => c.kind === 'expense' && c.name === 'التزامات الصندوق');

  return (
    <>
      <PageHeader title="ماليتي" subtitle={<span className="flex items-center gap-1.5"><Lock className="size-3.5" /> دخلك ومصاريفك وميزانيتك وأهدافك — خاصة بك وحدك، لا يراها مدير الصندوق</span>}
        actions={<div className="flex flex-wrap gap-2">
          <Button variant="secondary" icon={<Settings2 className="size-4" />} onClick={() => setModal('settings')}>الإعدادات</Button>
          <Button variant="secondary" icon={<ClipboardPaste className="size-4" />} onClick={() => setModal('sms')}>الصق رسالة البنك</Button>
          <Button icon={<Plus className="size-4" />} onClick={() => { setTxKind('expense'); setModal('tx'); }}>إضافة عملية</Button>
        </div>} />

      {/* hero */}
      <div className="shurfa relative mb-5 overflow-hidden rounded-2xl bg-brand-900 p-5 text-white sm:p-6">
        <div className="pointer-events-none absolute -left-20 -top-20 size-56 rounded-full bg-gold-500/15 blur-3xl" />
        <div className="relative flex items-center justify-between">
          <button onClick={() => setMonth(shiftMonth(cy.start, -1))} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="الشهر السابق"><ChevronRight className="size-5" /></button>
          <button onClick={() => setMonth(today())} className="text-center leading-tight"><span className="block text-sm font-medium text-brand-100">{cycleTitle}</span>
            {!calendar && <span className="block text-[10px] text-brand-300">دورة الراتب — يوم {o.settings?.payday}</span>}
            {!isCur && <span className="block text-[11px] text-gold-300">العودة للشهر الحالي</span>}</button>
          <button onClick={() => setMonth(shiftMonth(cy.start, 1))} className="rounded-lg p-1.5 hover:bg-white/10" aria-label="الشهر التالي"><ChevronLeft className="size-5" /></button>
        </div>
        <div className="relative mt-4 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-[1fr_1fr_1fr_1.3fr] sm:gap-5">
          <div><div className="text-xs text-brand-200">الدخل</div><div className="mt-1 text-base font-semibold num-cell sm:text-2xl">{sar(inc)}</div></div>
          <div className="border-s border-white/10 ps-3 sm:ps-5"><div className="text-xs text-brand-200">المصروف</div><div className="mt-1 text-base font-semibold num-cell text-[#f0b59c] sm:text-2xl">{sar(exp)}</div></div>
          <div className="border-s border-white/10 ps-3 sm:ps-5">
            <div className="text-xs text-brand-200">الادخار</div>
            <div className={clsx('mt-1 text-base font-semibold num-cell sm:text-2xl', saved >= 0 ? 'text-gold-300' : 'text-[#f0b59c]')}>{sar(saved)}</div>
            <div className="mt-1 text-[11px] text-brand-200 sm:text-xs">{rate === null ? 'سجّل دخلك لحساب النسبة' : <>نسبة الادخار <b className="num-cell text-white">{rate}%</b></>}</div>
          </div>
          <Trend data={o.trend} cur={cy.start} />
        </div>
      </div>

      {/* phones: three tabs instead of one long page */}
      <div className="sticky top-0 z-10 -mx-4 mb-4 bg-canvas/95 px-4 py-2 backdrop-blur lg:hidden">
        <div className="grid grid-cols-3 gap-1 rounded-xl bg-surface p-1 text-sm shadow-sm ring-1 ring-line">
          {([['summary', 'ملخص'], ['tx', `عملياتي (${o.transactions.length})`], ['plans', 'التزاماتي وأهدافي']] as const).map(([k, l]) =>
            <button key={k} onClick={() => setTab(k)} className={clsx('min-h-10 rounded-lg px-1 font-medium', tab === k ? 'bg-brand-600 text-white' : 'text-muted')}>{l}</button>)}
        </div>
      </div>

      {isCur && <div className={on('summary')}><Forecast o={o} /></div>}

      {o.fund_due && fundDue > 0 && isCur && <div className={clsx(on('summary'), 'mb-5')}><div className="flex w-full flex-wrap items-center justify-between gap-3 rounded-xl border border-gold-300 bg-gold-100/50 px-4 py-3 text-sm">
        <span className="flex items-center gap-2"><Wallet className="size-4 text-gold-700" />التزاماتك للصندوق هذا الشهر
          <b className="num-cell">{sar(fundDue)}</b>
          <span className="text-xs text-muted">(اشتراك {sar(o.fund_due.contribution)} · أقساط {sar(o.fund_due.installments)})</span></span>
        <button className="text-xs font-medium text-brand-700 hover:underline" onClick={() => run(() => rpc('pf_add_tx', { p_kind: 'expense', p_amount: String(fundDue), p_category: fundCat?.id ?? null, p_date: today(), p_note: 'اشتراك وأقساط الصندوق' }), 'سُجلت كمصروف')}>سجّلها كمصروف</button>
      </div></div>}

      <div className="grid gap-4 lg:grid-cols-5">
        <Card className={clsx('lg:col-span-3', on('summary'))} title="المصاريف حسب التصنيف">
          <Spending rows={o.by_category.filter(r => num(r.spent) > 0)} total={exp} onBudget={() => setModal('budget')} />
        </Card>
        <Card className={clsx('lg:col-span-2', on('plans'))} title="أهدافي" actions={<button onClick={() => setModal('goal')} className="flex items-center gap-1 text-xs text-brand-600 hover:underline"><Plus className="size-3.5" />هدف</button>}>
          <Goals goals={o.goals} run={run} />
        </Card>
      </div>

      <div className={clsx('mt-4', on('summary'))}><Budgets o={o} onEdit={() => setModal('budget')} /></div>

      <div className="mt-4 grid gap-4 lg:grid-cols-5">
        <Card className={clsx('lg:col-span-3', on('tx'))} pad={false} title={`عمليات ${calendar ? mLabel(cy.start) : cycleMonth(cy.start)}`} actions={<span className="flex gap-3 text-xs">
          <button onClick={() => { setTxKind('income'); setModal('tx'); }} className="text-brand-600 hover:underline">+ دخل</button>
          <button onClick={() => { setTxKind('expense'); setModal('tx'); }} className="text-brand-600 hover:underline">+ مصروف</button></span>}>
          <TxList rows={o.transactions} onEdit={setEdit} onDelete={id => run(() => rpc('pf_delete_tx', { p_id: id }), 'حُذفت')} />
        </Card>
        <div className={clsx('space-y-4 lg:col-span-2', on('plans'))}>
          <Card title="التزاماتي الشهرية" actions={<button onClick={() => setModal('commit')} className="flex items-center gap-1 text-xs text-brand-600 hover:underline"><Plus className="size-3.5" />التزام</button>}>
            <Commitments o={o} run={run} />
          </Card>
          <ZakatCard o={o} onOpen={() => setModal('zakat')} />
          <Card title="المتكرر شهرياً" actions={<button onClick={() => setModal('rec')} className="flex items-center gap-1 text-xs text-brand-600 hover:underline"><Plus className="size-3.5" />إضافة</button>}>
            <Recurring rows={o.recurring} run={run} />
          </Card>
          {(fund?.ai_members_enabled || profile?.role === 'manager') && <a href="/member/advisor/" className="shurfa relative block overflow-hidden rounded-2xl bg-brand-900 p-4 text-white">
            <div className="flex items-center gap-3"><span className="flex size-10 items-center justify-center rounded-xl bg-white/10 text-gold-300"><Sparkles className="size-5" /></span>
              <span><span className="block text-[10px] font-semibold tracking-[0.2em] text-gold-300">NAJD AI</span><span className="block font-semibold">اسأل نَجْد عن مصاريفك</span></span></div>
            <p className="mt-2 text-xs text-brand-200">«وين أكثر شي صرفت هالشهر؟» · «كم أقدر أوفر شهرياً لهدفي؟»</p>
          </a>}
        </div>
      </div>

      <TxModal open={modal === 'tx'} kind={txKind} setKind={setTxKind} cats={o.categories} onClose={() => setModal(null)} onSaved={() => { setModal(null); d.reload(); }} />
      <SmsModal open={modal === 'sms'} cats={o.categories} onClose={() => setModal(null)} onSaved={() => { setModal(null); d.reload(); }} />
      <BudgetModal open={modal === 'budget'} ov={o} onClose={() => setModal(null)} onSaved={() => d.reload()} />
      <GoalModal open={modal === 'goal'} onClose={() => setModal(null)} onSaved={() => { setModal(null); d.reload(); }} />
      <SettingsModal open={modal === 'settings'} o={o} onClose={() => setModal(null)} onSaved={() => d.reload()} onShortcut={() => setModal('shortcut')} onRules={() => setModal('rules')} />
      <EditTxModal tx={edit} cats={o.categories} onClose={() => setEdit(null)} onSaved={() => { setEdit(null); d.reload(); }} />
      <RulesModal open={modal === 'rules'} onClose={() => setModal(null)} />
      <CommitmentModal open={modal === 'commit'} cats={o.categories} onClose={() => setModal(null)} onSaved={() => { setModal(null); d.reload(); }} />
      <ZakatModal open={modal === 'zakat'} o={o} onClose={() => setModal(null)} onSaved={() => d.reload()} />
      <ShortcutModal open={modal === 'shortcut'} o={o} onClose={() => setModal(null)} onSaved={() => d.reload()} />
      <RecModal open={modal === 'rec'} cats={o.categories} onClose={() => setModal(null)} onSaved={() => { setModal(null); d.reload(); }} />
    </>
  );
}

function Trend({ data, cur }: { data: Ov['trend']; cur: string }) {
  const max = Math.max(1, ...data.flatMap(x => [num(x.income), num(x.expense)]));
  const curIdx = Math.max(0, data.findIndex(x => x.month === cur));
  const [hot, setHot] = useState<number | null>(null);
  const k = hot ?? curIdx, x = data[k];
  // scrub: drag a finger (or the mouse) across the bars and read each month under it
  const pick = (e: React.PointerEvent<HTMLDivElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    const rel = (r.right - e.clientX) / r.width;                 // RTL: first bar on the right
    const i = Math.min(data.length - 1, Math.max(0, Math.floor(rel * data.length)));
    if (i !== hot) { setHot(i); try { navigator.vibrate?.(4); } catch { /* no haptics */ } }
  };
  return (
    <div className="col-span-3 sm:col-span-1 sm:border-s sm:border-white/10 sm:ps-5">
      <div className="flex items-baseline justify-between gap-2 text-xs">
        <span className="text-brand-200">{hot === null ? 'آخر ٦ أشهر' : cycleMonth(x?.month ?? '')}</span>
        {x && <span className="num-cell text-[11px]"><span className="text-gold-300">{sar(x.income, { compact: true })}</span><span className="text-brand-300"> · </span><span className="text-[#f0b59c]">{sar(x.expense, { compact: true })}</span></span>}
      </div>
      <div className="mt-2 flex h-16 touch-none select-none items-end gap-2" onPointerDown={e => { e.currentTarget.setPointerCapture(e.pointerId); pick(e); }}
        onPointerMove={e => (e.buttons || e.pointerType === 'mouse') && pick(e)} onPointerUp={() => setHot(null)} onPointerCancel={() => setHot(null)} onPointerLeave={e => e.pointerType === 'mouse' && setHot(null)}
        role="img" aria-label="الدخل والمصروف لآخر ستة أشهر — مرّر إصبعك لقراءة كل شهر">
        {data.map((m, i) => <div key={m.month} className={clsx('flex flex-1 flex-col items-center gap-1 transition-opacity', hot !== null && i !== k && 'opacity-40')}>
          <div className={clsx('flex h-12 w-full items-end justify-center gap-0.5 rounded-md', i === k && hot !== null && 'bg-white/10')}>
            <span className="w-1/2 max-w-2 rounded-t-sm bg-gold-300" style={{ height: `${(num(m.income) / max) * 100}%` }} />
            <span className="w-1/2 max-w-2 rounded-t-sm bg-[#f0b59c]" style={{ height: `${(num(m.expense) / max) * 100}%` }} />
          </div>
          <span className={clsx('text-[9px]', i === k ? 'text-white' : 'text-brand-300')}>{cycleMonth(m.month).split(' ')[0].slice(0, 3)}</span>
        </div>)}
      </div>
    </div>
  );
}

function Spending({ rows, total, onBudget }: { rows: Ov['by_category']; total: number; onBudget: () => void }) {
  const R = 40, C = 2 * Math.PI * R;
  let off = 0;
  if (!rows.length) return <div className="py-8 text-center text-sm text-muted">لا توجد مصاريف لهذا الشهر بعد.</div>;
  return (
    <div className="grid gap-5 sm:grid-cols-[auto_1fr] sm:items-start">
      <div className="relative mx-auto size-36">
        <svg viewBox="0 0 100 100" className="size-36 -rotate-90">
          <circle cx="50" cy="50" r={R} fill="none" stroke="var(--color-canvas)" strokeWidth="12" />
          {total > 0 && rows.filter(r => num(r.spent) > 0).map((r, i) => { const L = (num(r.spent) / total) * C; const el = <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={r.color} strokeWidth="12" strokeDasharray={`${L} ${C}`} strokeDashoffset={-off} />; off += L; return el; })}
        </svg>
        <span className="absolute inset-0 flex flex-col items-center justify-center"><span className="text-[10px] text-muted">المصروف</span><span className="text-lg font-semibold leading-tight num-cell">{Math.round(total).toLocaleString('en-US')}</span><span className="text-[10px] text-muted">ريال</span></span>
      </div>
      <ul className="min-w-0 space-y-2.5 text-sm">
        {rows.map(r => {
          const s = num(r.spent), b = r.budget ? num(r.budget) : null, pct = b ? Math.min(100, (s / b) * 100) : null, over = b !== null && s > b;
          return <li key={r.name}>
            <div className="flex items-center justify-between gap-2">
              <span className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} /><span className="truncate">{r.name}</span></span>
              <span className="shrink-0 text-xs"><b className={clsx('num-cell', over && 'text-neg')}>{sar(s)}</b>{b !== null && <span className="text-muted"> / <span className="num-cell">{sar(b)}</span></span>}</span>
            </div>
            {pct !== null && <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-canvas"><div className={clsx('h-full rounded-full', over ? 'bg-neg' : pct > 80 ? 'bg-clay' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div>}
          </li>;
        })}
      </ul>
    </div>
  );
}

/** Every expense category with its monthly cap — set a budget for anything, not just what you've spent on. */
function Budgets({ o, onEdit }: { o: Ov; onEdit: () => void }) {
  const cats = o.categories.filter(c => c.kind === 'expense');
  const by = new Map(o.by_category.map(b => [b.category_id, b]));
  const rows = cats.map(c => { const b = by.get(c.id); return { ...c, spent: num(b?.spent ?? 0), budget: b?.budget ? num(b.budget) : null }; })
    .sort((a, b) => Number(b.budget !== null) - Number(a.budget !== null) || b.spent - a.spent);
  const set = rows.filter(r => r.budget !== null), totB = set.reduce((a, r) => a + r.budget!, 0), totS = set.reduce((a, r) => a + r.spent, 0);
  return (
    <section className="overflow-hidden rounded-2xl border border-line bg-surface">
      <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-5 py-4">
        <div><h2 className="flex items-center gap-2 font-display text-lg font-semibold"><Target className="size-5 text-gold-600" />ميزانياتي الشهرية</h2>
          <p className="mt-0.5 text-xs text-muted">حط سقف شهري لأي تصنيف — قهوة، مطاعم، بقالة، تسوق… ونبهك إذا وصلت 80% و100%.</p></div>
        <Button size="sm" icon={<Pencil className="size-4" />} onClick={onEdit}>{set.length ? 'تعديل الميزانيات' : 'حدّد ميزانياتك'}</Button>
      </header>
      {set.length > 0 && <div className="flex flex-wrap items-center gap-x-6 gap-y-1 border-b border-line bg-canvas/50 px-5 py-2.5 text-xs text-muted">
        <span>الإجمالي <b className="num-cell text-ink">{sar(totB)}</b></span>
        <span>صرفت منها <b className="num-cell text-ink">{sar(totS)}</b></span>
        <span>{totB - totS >= 0 ? 'باقي' : 'تجاوزت'} <b className={clsx('num-cell', totB - totS >= 0 ? 'text-pos' : 'text-neg')}>{sar(Math.abs(totB - totS))}</b></span>
      </div>}
      <ul className="grid gap-x-8 sm:grid-cols-2">
        {rows.map(r => {
          const pct = r.budget ? Math.min(100, (r.spent / r.budget) * 100) : 0, over = r.budget !== null && r.spent > r.budget;
          return <li key={r.id} className="border-b border-line/70 px-5 py-3">
            <button onClick={onEdit} className="w-full text-start">
              <div className="flex items-center justify-between gap-2 text-sm">
                <span className="flex min-w-0 items-center gap-2"><span className="size-2.5 shrink-0 rounded-full" style={{ background: r.color }} /><span className="truncate font-medium">{r.name}</span></span>
                {r.budget !== null
                  ? <span className="shrink-0 text-xs"><b className={clsx('num-cell', over && 'text-neg')}>{sar(r.spent)}</b><span className="text-muted"> / <span className="num-cell">{sar(r.budget)}</span></span></span>
                  : <span className="flex shrink-0 items-center gap-1 rounded-full border border-dashed border-brand-300 px-2.5 py-0.5 text-[11px] text-brand-600"><Plus className="size-3" />حدّد سقف</span>}
              </div>
              {r.budget !== null
                ? <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-canvas"><div className={clsx('h-full rounded-full', over ? 'bg-neg' : pct > 80 ? 'bg-clay' : 'bg-brand-500')} style={{ width: `${pct}%` }} /></div>
                : r.spent > 0 && <div className="mt-1 text-[11px] text-muted">صرفت <span className="num-cell">{sar(r.spent)}</span> بدون سقف</div>}
            </button>
          </li>;
        })}
      </ul>
    </section>
  );
}

function Goals({ goals, run }: { goals: Ov['goals']; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  const [add, setAdd] = useState<Record<string, string>>({});
  const [won, setWon] = useState<{ title: string; target: number } | null>(null);
  if (!goals.length) return <div className="py-6 text-center text-sm text-muted"><Target className="mx-auto mb-2 size-7 text-gold-500" />حط لك هدف — سيارة، زواج، سفرة، دفعة بيت…</div>;
  return (
    <ul className="space-y-4">
      {goals.map(g => {
        const t = num(g.target), s = num(g.saved), pct = Math.min(100, (s / t) * 100);
        const months = g.target_date ? Math.max(1, Math.round((new Date(g.target_date).getTime() - Date.now()) / (30.44 * 86400000))) : null;
        const perMonth = months && t > s ? (t - s) / months : null;
        return <li key={g.id} className="group">
          <div className="flex items-center justify-between gap-2 text-sm">
            <span className="flex items-center gap-1.5 font-medium"><Flag className="size-4 text-gold-600" />{g.title}</span>
            <button onClick={() => run(() => rpc('pf_delete_goal', { p_id: g.id }))} className="text-muted opacity-50 hover:text-neg group-hover:opacity-100" aria-label="حذف"><Trash2 className="size-3.5" /></button>
          </div>
          <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-canvas"><div className="h-full rounded-full bg-gradient-to-l from-gold-500 to-gold-300" style={{ width: `${pct}%` }} /></div>
          <div className="mt-1 flex justify-between text-xs text-muted"><span className="num-cell">{sar(s)} من {sar(t)}</span><span className="num-cell">{Math.round(pct)}%</span></div>
          {perMonth && <div className="mt-0.5 text-[11px] text-muted">تحتاج <b className="num-cell text-ink">{sar(perMonth)}</b> شهرياً للوصول بحلول {date(g.target_date)}</div>}
          <div className="mt-2 flex items-center gap-1.5">
            <input value={add[g.id] ?? ''} onChange={e => setAdd({ ...add, [g.id]: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="أضف مبلغ"
              className="h-8 w-24 rounded-lg border border-line bg-surface px-2 text-xs outline-none focus:border-brand-400 num-cell" />
            <button disabled={!isMoney(add[g.id] ?? '')} onClick={() => run(async () => { const amt = num(add[g.id]); await rpc('pf_goal_save', { p_id: g.id, p_amount: add[g.id] }); setAdd({ ...add, [g.id]: '' }); if (s < t && s + amt >= t) setWon({ title: g.title, target: t }); })}
              className="h-8 rounded-lg bg-brand-600 px-2.5 text-xs text-white disabled:opacity-40">ادّخار</button>
            <a href="/member/deposits/new/" className="ms-auto text-[11px] text-brand-600 hover:underline">أودعها في الصندوق ←</a>
          </div>
        </li>;
      })}
      <Celebrate open={!!won} title="حققت هدفك!" subtitle={won && <>«{won.title}» — جمعت {sar(won.target)} كاملة. مبروك، والله يبارك لك فيها</>} action="مبروك 🎉" onClose={() => setWon(null)} />
    </ul>
  );
}

function TxList({ rows, onDelete, onEdit }: { rows: Tx[]; onDelete: (id: string) => void; onEdit: (t: Tx) => void }) {
  const groups = useMemo(() => {
    const m = new Map<string, Tx[]>();
    rows.forEach(r => m.set(r.date, [...(m.get(r.date) ?? []), r]));
    return [...m.entries()];
  }, [rows]);
  if (!rows.length) return <div className="py-10 text-center text-sm text-muted">لا توجد عمليات في هذا الشهر.<br /><span className="text-xs">جرّب «الصق رسالة البنك» — ننسخ رسائل الشراء ونسجلها دفعة وحدة.</span></div>;
  return (
    <div className="divide-y divide-line">
      <p className="px-4 py-2 text-[11px] text-muted sm:hidden">اسحب العملية لليسار للتعديل، ولليمين للحذف</p>
      {groups.map(([day, list]) => <div key={day}>
        <div className="bg-canvas/60 px-4 py-1.5 text-[11px] text-muted num-cell">{date(day)}</div>
        <ul>{list.map(t => <SwipeRow key={t.id} onEdit={() => onEdit(t)} onDelete={() => onDelete(t.id)}><div className="group flex items-center gap-3 bg-surface px-4 py-2.5 text-sm">
          <span className={clsx('flex size-8 shrink-0 items-center justify-center rounded-lg', t.kind === 'income' ? 'bg-brand-50 text-brand-700' : 'bg-canvas')} style={t.kind === 'expense' && t.color ? { color: t.color } : undefined}>
            {t.kind === 'income' ? <ArrowDownLeft className="size-4" /> : <ArrowUpRight className="size-4" />}</span>
          <button type="button" onClick={() => onEdit(t)} className="min-w-0 flex-1 text-start"><span className="block truncate font-medium">{t.note || t.category || (t.kind === 'income' ? 'دخل' : 'مصروف')}</span>
            <span className="flex items-center gap-1.5 text-xs text-muted"><span className={clsx(!t.category && 'text-gold-700 underline decoration-dotted')}>{t.category ?? 'بدون تصنيف — اضغط للتصنيف'}</span><Pencil className="size-3 opacity-50" />
              {t.source === 'sms' && <MessageSquareText className="size-3" aria-label="من رسالة البنك" />}{t.source === 'recurring' && <Repeat className="size-3" aria-label="متكرر" />}</span></button>
          <span className={clsx('font-semibold num-cell', t.kind === 'income' ? 'text-pos' : '')}>{t.kind === 'income' ? '+' : '−'}{sar(t.amount)}</span>
          <button onClick={() => onDelete(t.id)} className="hidden text-muted opacity-40 hover:text-neg group-hover:opacity-100 sm:block" aria-label="حذف"><Trash2 className="size-4" /></button>
        </div></SwipeRow>)}</ul>
      </div>)}
    </div>
  );
}

function Recurring({ rows, run }: { rows: Ov['recurring']; run: (fn: () => Promise<unknown>, ok?: string) => Promise<void> }) {
  if (!rows.length) return <p className="text-sm text-muted">الراتب، الإيجار، الفواتير الثابتة… أضفها مرة وتنسجل تلقائياً كل شهر.</p>;
  return (
    <ul className="space-y-2 text-sm">
      {rows.map(r => <li key={r.id} className={clsx('flex items-center gap-2', !r.active && 'opacity-50')}>
        <span className="flex size-7 shrink-0 items-center justify-center rounded-md bg-canvas text-[11px] font-semibold num-cell">{r.day}</span>
        <span className="min-w-0 flex-1 truncate">{r.note || r.category || (r.kind === 'income' ? 'دخل' : 'مصروف')}</span>
        <span className={clsx('num-cell', r.kind === 'income' && 'text-pos')}>{r.kind === 'income' ? '+' : '−'}{sar(r.amount)}</span>
        <button onClick={() => run(() => rpc('pf_set_recurring_active', { p_id: r.id, p_active: !r.active }))} className="text-muted hover:text-brand-600" aria-label={r.active ? 'إيقاف' : 'تشغيل'}>{r.active ? <Pause className="size-3.5" /> : <Play className="size-3.5" />}</button>
        <button onClick={() => run(() => rpc('pf_delete_recurring', { p_id: r.id }))} className="text-muted hover:text-neg" aria-label="حذف"><Trash2 className="size-3.5" /></button>
      </li>)}
    </ul>
  );
}

// ---------------------------------------------------------------- modals
const catOptions = (cats: Cat[], kind: string) => cats.filter(c => c.kind === kind).map(c => ({ value: c.id, label: c.name }));
function KindToggle({ kind, setKind }: { kind: 'income' | 'expense'; setKind: (k: 'income' | 'expense') => void }) {
  return <div className="grid grid-cols-2 gap-1 rounded-xl bg-canvas p-1 text-sm">
    {(['expense', 'income'] as const).map(k => <button key={k} type="button" onClick={() => setKind(k)} className={clsx('rounded-lg py-2 font-medium', kind === k ? 'bg-surface shadow-sm' : 'text-muted')}>{k === 'expense' ? 'مصروف' : 'دخل'}</button>)}
  </div>;
}

function TxModal({ open, kind, setKind, cats, onClose, onSaved }: { open: boolean; kind: 'income' | 'expense'; setKind: (k: 'income' | 'expense') => void; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(''), [cat, setCat] = useState(''), [day, setDay] = useState(today()), [note, setNote] = useState(''), [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try { await rpc('pf_add_tx', { p_kind: kind, p_amount: amount, p_category: cat || null, p_date: day, p_note: note || null }); setAmount(''); setNote(''); setCat(''); toast.ok('تمت الإضافة'); onSaved(); }
    catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  };
  return <Modal open={open} onClose={onClose} title="إضافة عملية" footer={<Button loading={busy} disabled={!isMoney(amount)} onClick={save}>حفظ</Button>}>
    <KindToggle kind={kind} setKind={k => { setKind(k); setCat(''); }} />
    <Field label="المبلغ"><MoneyInput value={amount} onChange={setAmount} autoFocus /></Field>
    <Field label="التصنيف"><Select value={cat} onChange={e => setCat(e.target.value)} options={catOptions(cats, kind)} placeholder="اختر التصنيف" /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="التاريخ"><Input type="date" value={day} onChange={e => setDay(e.target.value)} /></Field>
      <Field label="ملاحظة"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={160} placeholder="اختياري" /></Field>
    </div>
  </Modal>;
}

function SmsModal({ open, cats, onClose, onSaved }: { open: boolean; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [rows, setRows] = useState<(ParsedSms & { on: boolean; cat: string; first: string })[] | null>(null);
  const [busy, setBusy] = useState(false);
  const rules = useData<Rule[]>(() => open ? rpc<Rule[]>('pf_rules') : Promise.resolve([]), [open]);
  const byName = (n: string | null, kind: string) => cats.find(c => c.kind === kind && c.name === n)?.id ?? '';
  const learned = (m: string | null, kind: string) => { const k = merchantKey(m); return k ? rules.data?.find(r => r.kind === kind && r.merchant === k)?.category_id ?? '' : ''; };
  const read = async () => {
    const p = parseMany(text);
    if (!p.length) { toast.err('ما قدرت أقرأ مبلغ من الرسالة — تأكد إنها رسالة عملية من البنك'); return; }
    // own rules first, then what other members chose for the same merchant
    let sug: (string | null)[] = [];
    try { sug = await rpc<(string | null)[]>('pf_suggest', { p_items: p.slice(0, 50).map(x => ({ kind: x.kind, merchant: x.merchant })) }); } catch { /* fall back to local rules */ }
    setRows(p.map((x, i) => { const c = sug[i] || learned(x.merchant, x.kind) || byName(x.guess, x.kind); return { ...x, on: true, cat: c, first: c }; }));
  };
  const save = async () => {
    setBusy(true);
    try {
      for (const r of rows!.filter(r => r.on)) {
        const id = await rpc<string>('pf_add_tx', { p_kind: r.kind, p_amount: String(r.amount), p_category: r.cat || null, p_date: r.date ?? today(), p_note: r.merchant, p_source: 'sms' });
        // the member corrected the category → remember it for this merchant
        if (r.cat && r.cat !== r.first && merchantKey(r.merchant)) await rpc('pf_learn_from_tx', { p_id: id, p_apply_past: false });
      }
      toast.ok(`سُجلت ${rows!.filter(r => r.on).length} عملية`); setText(''); setRows(null); onSaved();
    } catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  };
  const close = () => { setRows(null); onClose(); };
  return <Modal open={open} onClose={close} wide title="الصق رسالة البنك"
    footer={rows ? <><Button loading={busy} disabled={!rows.some(r => r.on)} onClick={save}>تسجيل {rows.filter(r => r.on).length} عملية</Button><Button variant="secondary" onClick={() => setRows(null)}>رجوع</Button></>
      : <Button disabled={!text.trim()} onClick={read}>قراءة الرسائل</Button>}>
    {!rows ? <>
      <p className="text-sm text-muted">انسخ رسالة أو أكثر من رسائل البنك (شراء، سداد، حوالة، راتب) والصقها هنا — افصل بين الرسائل بسطر فاضي. القراءة تتم على جهازك فقط، والرسالة نفسها ما تنحفظ.</p>
      <textarea value={text} onChange={e => setText(e.target.value)} rows={8} dir="auto" autoFocus
        placeholder={'شراء عبر نقاط البيع\nبطاقة: 1234 ;مدى\nمبلغ: SAR 45.50\nلدى: STARBUCKS\nفي: 2026-11-20 14:22'}
        className="w-full rounded-xl border border-line bg-canvas p-3 text-sm outline-none focus:border-brand-400" />
    </> : <ul className="space-y-2">
      {rows.map((r, i) => <li key={i} className={clsx('rounded-xl border p-3', r.on ? 'border-line bg-surface' : 'border-dashed border-line opacity-50')}>
        <div className="flex items-center gap-3">
          <input type="checkbox" checked={r.on} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, on: e.target.checked } : x))} className="size-4 accent-brand-600" />
          <span className={clsx('font-semibold num-cell', r.kind === 'income' ? 'text-pos' : '')}>{r.kind === 'income' ? '+' : '−'}{sar(r.amount)}</span>
          <span className="min-w-0 flex-1 truncate text-sm">{r.merchant ?? (r.kind === 'income' ? 'دخل' : 'مصروف')}</span>
          <span className="text-xs text-muted num-cell">{date(r.date ?? today())}</span>
        </div>
        <div className="mt-2 flex gap-2">
          <select value={r.kind} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, kind: e.target.value as any, cat: '' } : x))} className="h-8 rounded-lg border border-line bg-surface px-2 text-xs">
            <option value="expense">مصروف</option><option value="income">دخل</option></select>
          <select value={r.cat} onChange={e => setRows(rows.map((x, j) => j === i ? { ...x, cat: e.target.value } : x))} className="h-8 min-w-0 flex-1 rounded-lg border border-line bg-surface px-2 text-xs">
            <option value="">بدون تصنيف</option>{catOptions(cats, r.kind).map(c => <option key={c.value} value={c.value}>{c.label}</option>)}</select>
        </div>
      </li>)}
    </ul>}
  </Modal>;
}

function BudgetModal({ open, ov, onClose, onSaved }: { open: boolean; ov: Ov; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const current = useMemo(() => Object.fromEntries(ov.by_category.filter(b => b.category_id && b.budget).map(b => [b.category_id!, String(num(b.budget))])), [ov]);
  const [vals, setVals] = useState<Record<string, string>>({});
  const [newCat, setNewCat] = useState('');
  const v = (id: string) => vals[id] ?? current[id] ?? '';
  const save = async () => {
    try {
      for (const [id, val] of Object.entries(vals)) if (val !== (current[id] ?? '')) await rpc('pf_set_budget', { p_category: id, p_limit: val || '0' });
      setVals({}); toast.ok('حُفظت الميزانيات'); onSaved(); onClose();
    } catch (e: any) { toast.err(e.message); }
  };
  const total = ov.categories.filter(c => c.kind === 'expense').reduce((a, c) => a + num(v(c.id) || 0), 0);
  return <Modal open={open} onClose={onClose} title="الميزانيات الشهرية" footer={<Button onClick={save}>حفظ الميزانيات</Button>}>
    <p className="text-sm text-muted">اكتب سقف شهري لأي تصنيف تبيه — واترك الباقي فاضي. نبهك إذا وصلت 80% و100% من السقف.</p>
    <div className="flex items-center justify-between rounded-xl bg-brand-50 px-3 py-2 text-sm"><span>إجمالي الميزانية</span><b className="num-cell">{sar(total)}</b></div>
    <ul className="divide-y divide-line rounded-xl border border-line">
      {ov.categories.filter(c => c.kind === 'expense').map(c => { const sp = num(ov.by_category.find(b => b.category_id === c.id)?.spent ?? 0);
        return <li key={c.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
        <span className="size-2.5 shrink-0 rounded-full" style={{ background: c.color }} />
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{c.name}</span>{sp > 0 && <span className="block text-[11px] text-muted">صرفت هالشهر <span className="num-cell">{sar(sp)}</span></span>}</span>
        <span className="relative inline-flex items-center">
          <input value={v(c.id)} onChange={e => setVals({ ...vals, [c.id]: e.target.value.replace(/[^\d.]/g, '') })} inputMode="decimal" placeholder="بدون سقف" aria-label={`ميزانية ${c.name}`}
            className="h-11 w-32 rounded-lg border border-line bg-surface ps-2 pe-9 text-base outline-none focus:border-brand-400 num-cell placeholder:text-xs" />
          <span className="pointer-events-none absolute end-2 text-sm text-muted">{RIYAL}</span></span>
      </li>; })}
    </ul>
    <div className="flex gap-2 border-t border-line pt-3">
      <Input value={newCat} onChange={e => setNewCat(e.target.value)} maxLength={40} placeholder="تصنيف جديد…" />
      <Button variant="secondary" disabled={!newCat.trim()} onClick={async () => { try { await rpc('pf_add_category', { p_kind: 'expense', p_name: newCat }); setNewCat(''); onSaved(); } catch (e: any) { toast.err(e.message); } }}>إضافة</Button>
    </div>
  </Modal>;
}

function GoalModal({ open, onClose, onSaved }: { open: boolean; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [title, setTitle] = useState(''), [target, setTarget] = useState(''), [by, setBy] = useState('');
  const save = async () => {
    try { await rpc('pf_add_goal', { p_title: title, p_target: target, p_date: by || null }); setTitle(''); setTarget(''); setBy(''); onSaved(); }
    catch (e: any) { toast.err(e.message); }
  };
  return <Modal open={open} onClose={onClose} title="هدف ادخاري جديد" footer={<Button disabled={!title.trim() || !isMoney(target)} onClick={save}>إضافة</Button>}>
    <Field label="الهدف"><Input value={title} onChange={e => setTitle(e.target.value)} maxLength={60} placeholder="مثلاً: سيارة جديدة" autoFocus /></Field>
    <div className="grid grid-cols-2 gap-3">
      <Field label="المبلغ المستهدف"><MoneyInput value={target} onChange={setTarget} /></Field>
      <Field label="بحلول" hint="اختياري"><Input type="date" value={by} onChange={e => setBy(e.target.value)} /></Field>
    </div>
  </Modal>;
}

function RecModal({ open, cats, onClose, onSaved }: { open: boolean; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [kind, setKind] = useState<'income' | 'expense'>('expense');
  const [amount, setAmount] = useState(''), [cat, setCat] = useState(''), [day, setDay] = useState('27'), [note, setNote] = useState('');
  const save = async () => {
    try { await rpc('pf_add_recurring', { p_kind: kind, p_amount: amount, p_category: cat || null, p_day: Number(day), p_note: note || null }); setAmount(''); setNote(''); setCat(''); onSaved(); }
    catch (e: any) { toast.err(e.message); }
  };
  return <Modal open={open} onClose={onClose} title="عملية متكررة شهرياً" footer={<Button disabled={!isMoney(amount)} onClick={save}>إضافة</Button>}>
    <KindToggle kind={kind} setKind={k => { setKind(k); setCat(''); }} />
    <div className="grid grid-cols-2 gap-3">
      <Field label="المبلغ"><MoneyInput value={amount} onChange={setAmount} /></Field>
      <Field label="يوم الشهر" hint="من 1 إلى 28"><Input type="number" min={1} max={28} value={day} onChange={e => setDay(e.target.value)} /></Field>
    </div>
    <Field label="التصنيف"><Select value={cat} onChange={e => setCat(e.target.value)} options={catOptions(cats, kind)} placeholder="اختر التصنيف" /></Field>
    <Field label="الوصف"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={120} placeholder={kind === 'income' ? 'الراتب' : 'إيجار الشقة'} /></Field>
  </Modal>;
}

// ---------------------------------------------------------------- edit + learning
type Rule = { kind: 'income' | 'expense'; merchant: string; label: string | null; category_id: string; category: string; hits: number };

function EditTxModal({ tx, cats, onClose, onSaved }: { tx: Tx | null; cats: Cat[]; onClose: () => void; onSaved: () => void }) {
  const toast = useToast();
  const [amount, setAmount] = useState(''), [cat, setCat] = useState(''), [day, setDay] = useState(''), [note, setNote] = useState('');
  const [learn, setLearn] = useState(true), [busy, setBusy] = useState(false);
  const [last, setLast] = useState<string | null>(null);
  if (tx && last !== tx.id) { setLast(tx.id); setAmount(String(num(tx.amount))); setCat(tx.category_id ?? ''); setDay(tx.date); setNote(tx.note ?? ''); setLearn(true); }
  if (!tx && last) setLast(null);
  const changed = !!tx && cat !== (tx.category_id ?? '');
  const canLearn = !!merchantKey(note) && !!cat && tx?.source !== 'recurring';
  const catName = cats.find(c => c.id === cat)?.name;
  const save = async () => {
    if (!tx) return;
    setBusy(true);
    try {
      await rpc('pf_update_tx', { p_id: tx.id, p_amount: amount, p_category: cat || null, p_date: day, p_note: note || null });
      if (canLearn && learn && (changed || tx.source === 'sms')) {
        const n = await rpc<number>('pf_learn_from_tx', { p_id: tx.id, p_apply_past: true });
        toast.ok(`تم — «${note.trim()}» يُصنَّف «${catName}» تلقائياً من الآن${n ? ` · وعُدّلت ${n} عملية سابقة` : ''}`);
      } else toast.ok('حُفظت العملية');
      onSaved();
    } catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  };
  return <Modal open={!!tx} onClose={onClose} title="تعديل العملية" footer={<Button loading={busy} disabled={!isMoney(amount)} onClick={save}>حفظ</Button>}>
    {tx && <>
      <Field label="التصنيف"><Select value={cat} onChange={e => setCat(e.target.value)} options={catOptions(cats, tx.kind)} placeholder="بدون تصنيف" /></Field>
      {tx.source !== 'recurring' && <Field label={tx.kind === 'expense' ? 'المتجر' : 'المصدر'} hint={!merchantKey(note) ? 'اكتب اسم المتجر (مثل: الوادي) عشان نتعلّم تصنيفه للمرات الجاية' : undefined}>
        <Input value={note} onChange={e => setNote(e.target.value)} maxLength={160} placeholder="اسم المتجر" /></Field>}
      {canLearn && <label className={clsx('flex cursor-pointer items-start gap-3 rounded-xl border p-3', learn ? 'border-gold-300 bg-gold-100/40' : 'border-line')}>
        <input type="checkbox" className="mt-1 size-4 accent-brand-600" checked={learn} onChange={e => setLearn(e.target.checked)} />
        <span><span className="flex items-center gap-1.5 text-sm font-medium"><Brain className="size-4 text-gold-700" />تعلّم من هذا التصنيف</span>
          <span className="mt-0.5 block text-xs text-muted">أي عملية جاية من «{note.trim()}» تنحسب «{catName}» تلقائياً، وتتعدل العمليات السابقة من نفس المتجر. ويساعد تصنيفك باقي الأعضاء (اسم المتجر والتصنيف فقط — بدون أي مبالغ أو بيانات عنك).</span></span>
      </label>}
      <Field label="المبلغ"><MoneyInput value={amount} onChange={setAmount} /></Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="التاريخ"><Input type="date" value={day} onChange={e => setDay(e.target.value)} /></Field>
        {tx.source === 'recurring' ? <Field label="ملاحظة"><Input value={note} onChange={e => setNote(e.target.value)} maxLength={160} /></Field> : <div />}
      </div>
    </>}
  </Modal>;
}

function RulesModal({ open, onClose }: { open: boolean; onClose: () => void }) {
  const toast = useToast();
  const d = useData<Rule[]>(() => open ? rpc<Rule[]>('pf_rules') : Promise.resolve([]), [open]);
  const forget = async (r: Rule) => { try { await rpc('pf_forget_rule', { p_kind: r.kind, p_merchant: r.merchant }); d.reload(); toast.ok('حُذفت القاعدة'); } catch (e: any) { toast.err(e.message); } };
  return <Modal open={open} onClose={onClose} title="التصنيفات المتعلَّمة">
    <p className="text-sm text-muted">كل ما عدّلت تصنيف عملية من رسائل البنك، نتذكره للمتجر نفسه. احذف أي قاعدة ما تبيها.</p>
    {!d.data ? <Spinner /> : !d.data.length ? <div className="rounded-xl border border-dashed border-line py-8 text-center text-sm text-muted">ما فيه قواعد بعد — اضغط على أي عملية وغيّر تصنيفها.</div>
      : <ul className="divide-y divide-line rounded-xl border border-line">{d.data.map(r => <li key={r.kind + r.merchant} className="flex items-center gap-3 px-3 py-2.5 text-sm">
        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{r.label || r.merchant}</span>
          <span className="text-xs text-muted">← {r.category}{r.hits ? ` · طُبّقت ${r.hits} مرة` : ''}</span></span>
        <button onClick={() => forget(r)} className="text-muted hover:text-neg" aria-label="حذف"><Trash2 className="size-4" /></button>
      </li>)}</ul>}
  </Modal>;
}

/** Touch: swipe left → edit, swipe right → reveal delete. */
function SwipeRow({ children, onEdit, onDelete }: { children: ReactNode; onEdit: () => void; onDelete: () => void }) {
  const [dx, setDx] = useState(0), [drag, setDrag] = useState(false), [armed, setArmed] = useState(false);
  const st = useRef<{ x: number; y: number; lock: boolean | null } | null>(null);
  const start = (e: React.TouchEvent) => { st.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, lock: null }; setDrag(true); };
  const move = (e: React.TouchEvent) => {
    const s0 = st.current; if (!s0) return;
    const d = e.touches[0].clientX - s0.x, dy = e.touches[0].clientY - s0.y;
    if (s0.lock === null) { if (Math.abs(d) > 8 && Math.abs(d) > Math.abs(dy)) s0.lock = true; else if (Math.abs(dy) > 8) s0.lock = false; }
    if (s0.lock) setDx(Math.max(-110, Math.min(110, (armed ? 88 : 0) + d)));
  };
  const end = () => {
    setDrag(false); st.current = null;
    if (dx < -70) { setDx(0); setArmed(false); onEdit(); }
    else if (dx > 60) { setDx(88); setArmed(true); }
    else { setDx(0); setArmed(false); }
  };
  return (
    <li className="relative overflow-hidden">
      <div className="absolute inset-0 flex items-stretch justify-between" aria-hidden={!armed}>
        <span className="flex items-center bg-brand-600 px-5 text-xs font-medium text-white" style={{ opacity: dx < -10 ? 1 : 0 }}>تعديل</span>
        <button onClick={() => { setDx(0); setArmed(false); onDelete(); }} className="flex w-[88px] items-center justify-center gap-1 bg-neg text-xs font-medium text-white"
          style={{ opacity: dx > 10 ? 1 : 0 }} tabIndex={armed ? 0 : -1}><Trash2 className="size-4" />حذف</button>
      </div>
      <div onTouchStart={start} onTouchMove={move} onTouchEnd={end} onClickCapture={e => { if (armed) { e.stopPropagation(); e.preventDefault(); setDx(0); setArmed(false); } }}
        className={clsx('relative', !drag && 'transition-transform duration-200')} style={{ transform: `translateX(${dx}px)` }}>{children}</div>
    </li>
  );
}
