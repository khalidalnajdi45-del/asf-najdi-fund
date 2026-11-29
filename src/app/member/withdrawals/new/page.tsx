'use client';
import { go } from '@/lib/nav';
import { useState } from 'react';
import { rpc, supabase } from '@/lib/supabase';
import { q, useData } from '@/lib/hooks';
import { useAction } from '@/lib/action';
import { useAuth } from '@/lib/auth';
import { sar } from '@/lib/format';
import { Button, Card, ErrorBox, Field, isMoney, MoneyInput, Notice, PageHeader, Textarea } from '@/components/ui';
import { ConfirmSheet, SuccessStage, withdrawalTrack } from '@/components/flow';

export default function WithdrawalRequest() {
  const { memberId } = useAuth();
  const a = useAction();
  const bal = useData<any>(() => q(supabase().from('v_member_balances').select('*').eq('member_id', memberId!).single()), [memberId]);
  const [f, setF] = useState({ amount: '', reason: '' });
  const avail = Number(bal.data?.available_to_withdraw ?? 0);
  const [confirm, setConfirm] = useState(false), [done, setDone] = useState(false);
  const submit = async () => {
    const r = await a.run(() => rpc('request_withdrawal', { p_amount: f.amount, p_reason: f.reason || null }));
    setConfirm(false);
    if (r) setDone(true);
  };
  if (done) return <SuccessStage title="وصل طلب السحب" subtitle="بيراجعه مدير الصندوق ثم يحوّل لك المبلغ، ويوصلك إشعار في كل خطوة."
    track={withdrawalTrack({ status: 'pending' })} primary={{ label: 'ودائعي', href: '/member/deposits/' }} secondary={{ label: 'الرئيسية', href: '/member/' }} />;
  return (
    <>
      <PageHeader title="طلب سحب من الودائع" back={{ href: '/member/deposits/', label: 'ودائعي' }} />
      <Card className="max-w-xl">
        <div className="space-y-4">
          <Notice>المتاح للسحب: <span className="num font-semibold">{sar(avail)}</span>. يبقى رصيدك كما هو حتى يعتمد مدير الصندوق الطلب ويصرف المبلغ فعلياً. الاشتراكات الشهرية لا تُسحب من هنا.</Notice>
          <Field label="المبلغ"><MoneyInput value={f.amount} onChange={v => setF({ ...f, amount: v })} /></Field>
          <div className="flex gap-2"><Button size="sm" variant="secondary" onClick={() => setF({ ...f, amount: String(avail) })} disabled={avail <= 0}>كامل المتاح</Button></div>
          <Field label="سبب السحب (اختياري)"><Textarea value={f.reason} onChange={e => setF({ ...f, reason: e.target.value })} /></Field>
          <ErrorBox>{a.error}</ErrorBox>
          <Button onClick={() => setConfirm(true)} disabled={!isMoney(f.amount) || Number(f.amount) > avail}>مراجعة الطلب</Button>
        </div>
      </Card>
      <ConfirmSheet open={confirm} title="ملخص طلب السحب" busy={a.busy} onConfirm={submit} onClose={() => setConfirm(false)}
        rows={[['المبلغ', sar(f.amount || 0)], ['المتاح بعد السحب', sar(avail - Number(f.amount || 0))], ...(f.reason ? [['السبب', f.reason] as [string, string]] : [])]}
        note="يبقى رصيدك كما هو حتى يعتمد مدير الصندوق الطلب ويصرف المبلغ." />
    </>
  );
}
