import { useMemo, useState } from 'react';
import { AlertOctagon, Plus, ShieldCheck } from 'lucide-react';
import { useApp } from '../app/ctx';
import { blankError, saveError } from '../repo';
import { ERRCAT_L, ORIGIN_L, STAGE_L, TIMING_L } from '../labels';
import type { ErrorRec, Task } from '../types';
import { Btn, Card, Chip, Empty, Field, fmtMoney, Input, Page, RowLink, Select, Seg, TextArea } from '../ui/kit';
import { guardMsg } from './task/shared';

function ErrorRow({ e }: { e: ErrorRec }) {
  const { go, L, data, t } = useApp();
  const task = data.tasks.find((x) => x.id === e.taskId);
  return (
    <RowLink onClick={() => go(`/error/${e.id}`)}>
      <div className="flex items-center gap-2">
        {e.kind === 'actual' ? <AlertOctagon size={16} className="text-red-600 shrink-0" /> : <ShieldCheck size={16} className="text-amber-500 shrink-0" />}
        <span className="text-[15px] truncate">{L(ERRCAT_L[e.category])}</span>
        <Chip tone={e.kind === 'actual' ? 'red' : 'amber'}>{e.kind === 'actual' ? t('เกิดจริง', 'Actual') : 'Near Miss'}</Chip>
        {e.origin === 'client_change' && <Chip tone="blue">{t('ลูกค้าเปลี่ยน', 'Client change')}</Chip>}
      </div>
      <div className="text-[12px] text-slate-500 truncate">
        {e.detectedAt} · {L(STAGE_L[e.stage])} · {e.resolution} {task && `· ${task.recordNo}`}
      </div>
    </RowLink>
  );
}

export function TaskErrors({ task }: { task: Task }) {
  const { data, t, go } = useApp();
  const list = data.errors.filter((e) => e.taskId === task.id).sort((a, b) => b.createdAt - a.createdAt);
  return (
    <Card title={t('Error / Near Miss ของงานนี้', 'Errors / near misses for this record')}>
      {list.length ? <div className="divide-y divide-black/5 dark:divide-white/10">{list.map((e) => <ErrorRow key={e.id} e={e} />)}</div> : <Empty>{t('ยังไม่มี', 'None.')}</Empty>}
      <Btn variant="primary" onClick={() => go(`/error/new?task=${task.id}&project=${task.projectId}`)}><Plus size={18} />{t('บันทึก Error / Near Miss', 'Log error / near miss')}</Btn>
    </Card>
  );
}

export function ErrorsList() {
  const { real: data, t, go } = useApp();
  const [f, setF] = useState<'open' | 'all' | 'near' | 'actual'>('open');
  const list = useMemo(
    () =>
      data.errors
        .filter((e) => (f === 'open' ? e.resolution !== 'closed' : f === 'near' ? e.kind === 'near_miss' : f === 'actual' ? e.kind === 'actual' : true))
        .sort((a, b) => b.createdAt - a.createdAt),
    [data.errors, f],
  );
  return (
    <Page title="Error Log" back="" right={<Btn variant="ghost" className="px-2" onClick={() => go('/error/new')}><Plus size={20} />{t('ใหม่', 'New')}</Btn>}>
      <Seg value={f} onChange={setF} options={[['open', t('ยังเปิด', 'Open')], ['actual', t('เกิดจริง', 'Actual')], ['near', 'Near Miss'], ['all', t('ทั้งหมด', 'All')]]} />
      <Card>{list.length ? <div className="divide-y divide-black/5 dark:divide-white/10">{list.map((e) => <ErrorRow key={e.id} e={e} />)}</div> : <Empty>{t('ไม่มีรายการ', 'Nothing here.')}</Empty>}</Card>
    </Page>
  );
}

export function ErrorForm({ id, taskId, projectId }: { id: string; taskId: string | null; projectId: string | null }) {
  const { data, t, L, lang, toast } = useApp();
  const existing = data.errors.find((e) => e.id === id);
  const [f, setF] = useState<ErrorRec>(() => existing || { ...blankError(projectId || data.projects[0]?.id || '', taskId) });
  const set = <K extends keyof ErrorRec>(k: K, v: ErrorRec[K]) => setF({ ...f, [k]: v });
  const projTasks = data.tasks.filter((x) => x.projectId === f.projectId);
  const save = async () => {
    if (!f.projectId) return toast(t('เลือกโครงการก่อน', 'Pick a project first'), 'err');
    try {
      await saveError(f);
      toast(t('บันทึกแล้ว', 'Saved'));
      history.back();
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    }
  };
  const num = (v: string) => (v === '' ? 0 : Math.max(0, Number(v) || 0));
  return (
    <Page title={existing ? L(ERRCAT_L[f.category]) : t('บันทึก Error / Near Miss', 'Log error / near miss')} back="">
      <Card>
        <p className="text-[13px] rounded-xl bg-blue-50 dark:bg-blue-900/30 px-3 py-2">
          {t('บันทึกเพื่อแก้ที่กระบวนการ ห้ามระบุว่าบุคคลใดเป็นต้นเหตุโดยไม่มีหลักฐาน', 'This log fixes processes. Never name a person as the cause without evidence.')}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('โครงการ', 'Project')}>
            <Select value={f.projectId} onChange={(v) => setF({ ...f, projectId: v, taskId: null })} options={data.projects.map((p) => [p.id, p.code || p.name] as [string, string])} L={L} empty="—" />
          </Field>
          <Field label={t('บันทึกงาน', 'Related record')}>
            <Select value={f.taskId || ''} onChange={(v) => set('taskId', v || null)} options={projTasks.map((x) => [x.id, `${x.recordNo} ${x.title}`] as [string, string])} L={L} empty="—" />
          </Field>
          <Field label={t('ประเภท', 'Category')}><Select value={f.category} onChange={(v) => set('category', v)} options={ERRCAT_L} L={L} /></Field>
          <Field label={t('ขั้นตอนที่เกิด', 'Error stage')}><Select value={f.stage} onChange={(v) => set('stage', v)} options={STAGE_L} L={L} /></Field>
          <Field label={t('ตรวจพบเมื่อ', 'Detected')}><Select value={f.timing} onChange={(v) => setF({ ...f, timing: v, kind: v === 'before' ? f.kind : 'actual' })} options={TIMING_L} L={L} /></Field>
          <Field label={t('ผลที่เกิด', 'Outcome')}>
            <Select value={f.kind} onChange={(v) => set('kind', v)} options={[['near_miss', t('ป้องกันได้ทัน / Near Miss', 'Prevented / near miss')], ['actual', t('เกิดจริง / Rework', 'Actual / rework')]]} L={L} />
          </Field>
          <Field label={t('ตรวจพบโดย', 'Detected by')}><Input value={f.detectedBy} onChange={(e) => set('detectedBy', e.target.value)} /></Field>
          <Field label={t('วันที่ตรวจพบ', 'Detection date')}><Input type="date" value={f.detectedAt} onChange={(e) => set('detectedAt', e.target.value)} /></Field>
        </div>
        <Field label={t('ที่มา', 'Origin')} hint={f.origin === 'client_change' ? t('ไม่นับรวมใน KPI ความผิดพลาดของวิศวกร', 'Kept out of engineer error KPIs.') : undefined}>
          <Select value={f.origin} onChange={(v) => set('origin', v)} options={ORIGIN_L} L={L} />
        </Field>
        <Field label={t('สิ่งที่ควรเป็น (Expected)', 'Expected requirement')}><TextArea value={f.expected} onChange={(v) => set('expected', v)} rows={1} /></Field>
        <Field label={t('สิ่งที่เกิดจริง (Actual)', 'Actual result')}><TextArea value={f.actual} onChange={(v) => set('actual', v)} rows={1} /></Field>
        <Field label={t('รายละเอียด', 'Description')}><TextArea value={f.description} onChange={(v) => set('description', v)} rows={2} /></Field>
      </Card>

      <Card title={t('วิเคราะห์สาเหตุ', 'Root cause analysis')}>
        <Field label={t('กระบวนการที่เกี่ยวข้อง', 'Responsible process')} hint={t('เช่น การทวนคำสั่งทางโทรศัพท์, การส่งแบบให้ผู้รับเหมา', 'e.g. phone read-back, drawing distribution')}>
          <Input value={f.responsibleProcess} onChange={(e) => set('responsibleProcess', e.target.value)} />
        </Field>
        <Field label={t('สาเหตุที่สงสัย (ยังไม่ยืนยัน)', 'Suspected cause (unconfirmed)')}><TextArea value={f.suspectedCause} onChange={(v) => set('suspectedCause', v)} rows={1} /></Field>
        <div className="space-y-2">
          <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300">5 Whys</span>
          {f.whys.map((w, i) => (
            <Input key={i} value={w} placeholder={`Why ${i + 1}?`} onChange={(e) => set('whys', f.whys.map((x, j) => (j === i ? e.target.value : x)))} />
          ))}
        </div>
        <Field label={t('Root Cause ที่ยืนยันแล้ว', 'Confirmed root cause')}><TextArea value={f.rootCause} onChange={(v) => set('rootCause', v)} rows={1} /></Field>
        <Field label={t('หลักฐานยืนยัน Root Cause', 'Root cause evidence')} error={f.rootCause.trim() && !f.rootCauseEvidence.trim() ? t('ต้องมีหลักฐานก่อนบันทึก Root Cause', 'Evidence required for a confirmed root cause') : null}>
          <TextArea value={f.rootCauseEvidence} onChange={(v) => set('rootCauseEvidence', v)} rows={1} />
        </Field>
      </Card>

      <Card title={t('แก้ไขและป้องกัน (CAPA)', 'Corrective & preventive action')}>
        <Field label="Corrective Action"><TextArea value={f.corrective} onChange={(v) => set('corrective', v)} rows={1} /></Field>
        <Field label="Preventive Action"><TextArea value={f.preventive} onChange={(v) => set('preventive', v)} rows={1} /></Field>
        <Field label="Lesson Learned"><TextArea value={f.lesson} onChange={(v) => set('lesson', v)} rows={1} /></Field>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('ผู้รับผิดชอบ Action', 'Action owner')}><Input value={f.owner} onChange={(e) => set('owner', e.target.value)} /></Field>
          <Field label={t('กำหนดเสร็จ', 'Due date')}><Input type="date" value={f.due} onChange={(e) => set('due', e.target.value)} /></Field>
        </div>
        <Seg value={f.resolution} onChange={(v) => set('resolution', v)} options={[['open', t('เปิด', 'Open')], ['in_progress', t('กำลังทำ', 'In progress')], ['closed', t('ปิดแล้ว', 'Closed')]]} />
      </Card>

      <Card title={t('ผลกระทบ (บาท / ชั่วโมง)', 'Impact (THB / hours)')}>
        <div className="grid grid-cols-2 gap-2">
          <Field label={t('ประเมิน (Estimated)', 'Estimated impact')}><Input inputMode="decimal" value={f.costEstimated || ''} onChange={(e) => set('costEstimated', num(e.target.value))} /></Field>
          <Field label={t('จริงที่ตรวจสอบแล้ว', 'Actual verified')}><Input inputMode="decimal" value={f.costActual || ''} onChange={(e) => set('costActual', num(e.target.value))} /></Field>
          <Field label={t('ที่อาจหลีกเลี่ยงได้', 'Potential avoided')}><Input inputMode="decimal" value={f.costAvoided || ''} onChange={(e) => set('costAvoided', num(e.target.value))} /></Field>
          <Field label={t('ล่าช้า (ชม.)', 'Delay (h)')}><Input inputMode="decimal" value={f.delayHours || ''} onChange={(e) => set('delayHours', num(e.target.value))} /></Field>
        </div>
        <p className="text-[12px] text-slate-500">{t(`"ที่อาจหลีกเลี่ยงได้" ไม่นับเป็นเงินที่ประหยัดได้จริง แสดงแยกเสมอ (${fmtMoney(f.costAvoided)} บาท)`, `"Potential avoided" is never counted as real savings; it is always shown apart (${fmtMoney(f.costAvoided)} THB).`)}</p>
      </Card>
      <Btn variant="primary" className="w-full" onClick={save}>{t('บันทึก', 'Save')}</Btn>
    </Page>
  );
}
