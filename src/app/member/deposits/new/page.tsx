'use client';
import { go } from '@/lib/nav';
import { useState } from 'react';
import { rpc } from '@/lib/supabase';
import { useAction } from '@/lib/action';
import { Button, Card, ErrorBox, Field, isMoney, MoneyInput, Notice, PageHeader, Select, Textarea } from '@/components/ui';
import { sar } from '@/lib/format';
import { ConfirmSheet, SuccessStage, depositTrack } from '@/components/flow';

export default function DepositRequest() {
  const a = useAction();
  const [f, setF] = useState({ amount: '', method: 'تحويل بنكي', note: '' });
  const [confirm, setConfirm] = useState(false), [done, setDone] = useState(false);
  const submit = async () => {
    const r = await a.run(() => rpc('request_deposit', { p_amount: f.amount, p_method: f.method, p_note: f.note || null }));
    setConfirm(false);
    if (r) setDone(true);
  };
  if (done) return <SuccessStage title="وصل طلب الإيداع" subtitle="أول ما يأكد مدير الصندوق الاستلام، ينضاف المبلغ لرصيدك ويوصلك إشعار."
    track={depositTrack({ status: 'requested' })} primary={{ label: 'ودائعي', href: '/member/deposits/' }} secondary={{ label: 'الرئيسية', href: '/member/' }} />;
  return (
    <>
      <PageHeader title="طلب إيداع اختياري" back={{ href: '/member/deposits/', label: 'ودائعي' }} />
      <Card className="max-w-xl">
        <div className="space-y-4">
          <Notice>حوّل المبلغ لحساب الصندوق ثم أرسل هذا الطلب. لن يُضاف المبلغ لرصيدك إلا بعد تأكيد مدير الصندوق للاستلام. الإيداع منفصل عن اشتراكك الشهري.</Notice>
          <Field label="المبلغ"><MoneyInput value={f.amount} onChange={v => setF({ ...f, amount: v })} /></Field>
          <Field label="طريقة الإيداع"><Select value={f.method} onChange={e => setF({ ...f, method: e.target.value })} options={['تحويل بنكي', 'نقداً', 'شيك'].map(v => ({ value: v, label: v }))} /></Field>
          <Field label="ملاحظة (مثلاً رقم الحوالة)"><Textarea value={f.note} onChange={e => setF({ ...f, note: e.target.value })} /></Field>
          <ErrorBox>{a.error}</ErrorBox>
          <Button onClick={() => setConfirm(true)} disabled={!isMoney(f.amount)}>مراجعة الطلب</Button>
        </div>
      </Card>
      <ConfirmSheet open={confirm} title="ملخص طلب الإيداع" busy={a.busy} onConfirm={submit} onClose={() => setConfirm(false)}
        rows={[['المبلغ', sar(f.amount || 0)], ['طريقة الإيداع', f.method], ...(f.note ? [['ملاحظة', f.note] as [string, string]] : [])]}
        note="تأكد إنك حوّلت المبلغ لحساب الصندوق — ما ينضاف لرصيدك إلا بعد تأكيد مدير الصندوق." />
    </>
  );
}
