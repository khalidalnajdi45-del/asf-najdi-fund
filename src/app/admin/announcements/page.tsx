'use client';
import clsx from 'clsx';
import { useState } from 'react';
import { Eye, Megaphone, Pencil, Square, Trash2 } from 'lucide-react';
import { rpc } from '@/lib/supabase';
import { useData } from '@/lib/hooks';
import { dateTime } from '@/lib/format';
import { Button, Card, Empty, ErrorBox, Field, Input, Loading, Modal, PageHeader, Select, Tag, Textarea, useToast } from '@/components/ui';
import { AnnouncementView, STYLES, type Announcement, type Style } from '@/components/announcement';

type Draft = { style: Style; badge: string; title: string; body: string; highlight: string; cta_label: string; cta_link: string;
  repeat_each_login: boolean; ends_at: string; notify: boolean; reshow: boolean };
const blank = (): Draft => ({ style: 'news', badge: '', title: '', body: '', highlight: '', cta_label: '', cta_link: '', repeat_each_login: false, ends_at: '', notify: true, reshow: false });
const toDraft = (a: Announcement): Draft => ({ style: a.style, badge: a.badge ?? '', title: a.title, body: a.body ?? '', highlight: a.highlight ?? '', cta_label: a.cta_label ?? '',
  cta_link: a.cta_link ?? '', repeat_each_login: !!a.repeat_each_login, ends_at: a.ends_at ? a.ends_at.slice(0, 10) : '', notify: false, reshow: false });

const LINKS = [
  { value: '', label: 'بدون زر' }, { value: '/member/', label: 'الرئيسية' }, { value: '/member/events/', label: 'المناسبات' },
  { value: '/member/investments/', label: 'استثمارات الصندوق' }, { value: '/member/reports/', label: 'تقاريري الشهرية' },
  { value: '/member/loans/new/', label: 'طلب قرض' }, { value: '/member/finance/', label: 'ماليتي' }, { value: '/member/advisor/', label: 'نَجْد' },
];

export default function AnnouncementsAdmin() {
  const toast = useToast();
  const list = useData<Announcement[]>(() => rpc<Announcement[]>('admin_list_announcements'));
  const [edit, setEdit] = useState<{ id?: string; d: Draft } | null>(null);
  const [preview, setPreview] = useState<Announcement | null>(null);
  const run = async (fn: () => Promise<unknown>, ok: string) => { try { await fn(); toast.ok(ok); list.reload(); } catch (e: any) { toast.err(e.message); } };

  return (
    <>
      <PageHeader title="الإعلانات الاستثنائية" subtitle="إعلان بحركة موشن على هوية الصندوق يظهر لكل عضو أول ما يفتح التطبيق"
        actions={<Button icon={<Megaphone className="size-4" />} onClick={() => setEdit({ d: blank() })}>إعلان جديد</Button>} />
      <ErrorBox>{list.error}</ErrorBox>
      {!list.data ? <Loading /> : !list.data.length ? <Card><Empty>ما فيه إعلانات — أنشئ أول إعلان وشف معاينته قبل النشر</Empty></Card> : (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          {list.data.map(a => <Card key={a.id}>
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <div className="flex items-center gap-2 text-xs text-muted">{STYLES[a.style]?.label}{a.live ? <Tag tone="green">معروض الآن</Tag> : <Tag>منتهي</Tag>}</div>
                <h3 className="mt-1 truncate font-display text-lg font-semibold">{a.title}</h3>
                {a.body && <p className="mt-1 line-clamp-2 text-sm text-muted">{a.body}</p>}
              </div>
              {a.highlight && <span className="mg-grad shrink-0 font-display text-2xl font-extrabold">{a.highlight}</span>}
            </div>
            <div className="mt-3 text-xs text-muted">نُشر {dateTime(a.created_at!)} · شاهده <b className="num-cell">{a.views}</b> {a.repeat_each_login ? '· يظهر كل دخول' : '· يظهر مرة لكل عضو'}</div>
            <div className="mt-3 flex flex-wrap gap-2">
              <Button size="sm" variant="secondary" icon={<Eye className="size-4" />} onClick={() => setPreview(a)}>معاينة</Button>
              <Button size="sm" variant="secondary" icon={<Pencil className="size-4" />} onClick={() => setEdit({ id: a.id, d: toDraft(a) })}>تعديل</Button>
              {a.live && <Button size="sm" variant="secondary" icon={<Square className="size-4" />} onClick={() => run(() => rpc('admin_end_announcement', { p_id: a.id }), 'أُنهي الإعلان')}>إنهاء</Button>}
              <Button size="sm" variant="ghost" icon={<Trash2 className="size-4" />} onClick={() => run(() => rpc('admin_delete_announcement', { p_id: a.id }), 'حُذف الإعلان')}>حذف</Button>
            </div>
          </Card>)}
        </div>
      )}
      {edit && <Editor init={edit} onPreview={setPreview} onClose={saved => { setEdit(null); if (saved) list.reload(); }} />}
      {preview && <AnnouncementView a={preview} preview onClose={() => setPreview(null)} />}
    </>
  );
}

function Editor({ init, onClose, onPreview }: { init: { id?: string; d: Draft }; onClose: (saved: boolean) => void; onPreview: (a: Announcement) => void }) {
  const toast = useToast();
  const [d, setD] = useState<Draft>(init.d);
  const [busy, setBusy] = useState(false);
  const set = (k: keyof Draft, v: any) => setD({ ...d, [k]: v });
  const asAnn = (): Announcement => ({ ...d, badge: d.badge || null, body: d.body || null, highlight: d.highlight || null, cta_label: d.cta_label || null, cta_link: d.cta_link || null });
  const save = async () => {
    setBusy(true);
    try {
      await rpc('admin_save_announcement', { p: { ...d, ends_at: d.ends_at ? `${d.ends_at}T23:59:59+03:00` : '' }, p_id: init.id ?? null });
      toast.ok(init.id ? 'حُفظ الإعلان' : 'نُشر الإعلان — بيظهر للأعضاء أول ما يفتحون التطبيق'); onClose(true);
    } catch (e: any) { toast.err(e.message); } finally { setBusy(false); }
  };
  return <Modal open onClose={() => onClose(false)} wide title={init.id ? 'تعديل الإعلان' : 'إعلان استثنائي جديد'}
    footer={<><Button loading={busy} disabled={d.title.trim().length < 2} onClick={save}>{init.id ? 'حفظ' : 'نشر'}</Button>
      <Button variant="secondary" icon={<Eye className="size-4" />} disabled={d.title.trim().length < 2} onClick={() => onPreview(asAnn())}>معاينة</Button></>}>
    <Field label="نوع الإعلان">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
        {(Object.keys(STYLES) as Style[]).map(k => <button key={k} type="button" onClick={() => set('style', k)}
          className={clsx('flex flex-col items-center gap-1 rounded-xl border p-2.5 text-xs', d.style === k ? 'border-brand-600 bg-brand-50 font-semibold text-brand-800' : 'border-line text-muted')}>
          <span className="[&_svg]:size-5">{STYLES[k].icon}</span>{STYLES[k].label}</button>)}
      </div>
    </Field>
    <div className="grid gap-3 sm:grid-cols-[1fr_12rem]">
      <Field label="العنوان" hint="يظهر كلمة كلمة بحركة"><Input value={d.title} onChange={e => set('title', e.target.value)} maxLength={80} placeholder="مثال: أرباح الصندوق لهذا العام" /></Field>
      <Field label="رقم أو كلمة بارزة (اختياري)" hint="مثل +12% أو 100 ألف"><Input value={d.highlight} onChange={e => set('highlight', e.target.value)} maxLength={40} /></Field>
    </div>
    <Field label="النص"><Textarea rows={4} value={d.body} onChange={e => set('body', e.target.value)} maxLength={600} placeholder="تفاصيل الإعلان…" /></Field>
    <div className="grid gap-3 sm:grid-cols-3">
      <Field label="الشارة فوق العنوان (اختياري)"><Input value={d.badge} onChange={e => set('badge', e.target.value)} maxLength={40} placeholder={STYLES[d.style].badge} /></Field>
      <Field label="زر يودّي إلى"><Select value={LINKS.some(l => l.value === d.cta_link) ? d.cta_link : '__custom'} onChange={e => set('cta_link', e.target.value === '__custom' ? 'https://' : e.target.value)}
        options={[...LINKS, { value: '__custom', label: 'رابط خارجي…' }]} /></Field>
      <Field label="نص الزر"><Input value={d.cta_label} onChange={e => set('cta_label', e.target.value)} maxLength={30} disabled={!d.cta_link} placeholder="مثال: شوف التفاصيل" /></Field>
    </div>
    {d.cta_link && !LINKS.some(l => l.value === d.cta_link) && <Field label="الرابط الخارجي"><Input dir="ltr" value={d.cta_link} onChange={e => set('cta_link', e.target.value)} maxLength={300} /></Field>}
    <div className="grid gap-3 sm:grid-cols-2">
      <Field label="ينتهي عرضه بتاريخ (اختياري)"><Input type="date" value={d.ends_at} onChange={e => set('ends_at', e.target.value)} /></Field>
      <div className="space-y-2 pt-1 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-600" checked={d.repeat_each_login} onChange={e => set('repeat_each_login', e.target.checked)} />يظهر كل مرة يدخل العضو (بدل مرة واحدة)</label>
        {!init.id ? <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-600" checked={d.notify} onChange={e => set('notify', e.target.checked)} />أرسل إشعاراً للأعضاء أيضاً</label>
          : <label className="flex items-center gap-2"><input type="checkbox" className="size-4 accent-brand-600" checked={d.reshow} onChange={e => set('reshow', e.target.checked)} />اعرضه من جديد للي شافوه</label>}
      </div>
    </div>
  </Modal>;
}
