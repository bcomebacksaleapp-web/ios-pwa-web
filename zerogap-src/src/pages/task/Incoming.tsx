import { Fragment, useMemo, useState } from 'react';
import { Lock, Plus } from 'lucide-react';
import { useApp } from '../../app/ctx';
import { addVersion, saveTask } from '../../repo';
import { incomingRounds, summarize, taskVersions } from '../../logic/status';
import { CHANNEL_L, LANG_L, REASON_L } from '../../labels';
import type { ReceivedInfo, ReqVersion, Task, VersionReason } from '../../types';
import { Badge, Btn, Card, Chip, cx, Field, fmtDateTime, Input, Select, Sheet, TextArea } from '../../ui/kit';
import { TaskInfoForm } from './TaskInfoForm';
import { guardMsg, RoundSheet, RoundTimeline } from './shared';

const RECEIVED: [keyof ReceivedInfo, [string, string]][] = [
  ['heard', ['สิ่งที่ผมได้ยิน', 'What I heard']],
  ['understood', ['สิ่งที่ผมเข้าใจ', 'What I understood']],
  ['interpretation', ['สิ่งที่ผมตีความเพิ่มเติม', 'My interpretation']],
  ['unclear', ['สิ่งที่ยังไม่แน่ใจ', 'Unclear information']],
  ['clarification', ['สิ่งที่ต้องสอบถามเพิ่มเติม', 'Clarification required']],
];

export function VersionView({ v }: { v: ReqVersion }) {
  const { t, L, lang } = useApp();
  const rows: [string, string][] = [
    [t('ขอบเขตงาน', 'Scope'), v.scope], ['Specification', v.spec], [t('จำนวน', 'Quantity'), v.quantity], [t('ตำแหน่ง', 'Location'), v.location],
    [t('กำหนดเวลา', 'Schedule'), v.schedule], [t('ข้อจำกัด', 'Constraints'), v.constraints],
  ];
  return (
    <div className={cx('rounded-xl p-3 space-y-1', v.supersededBy ? 'bg-slate-100 dark:bg-white/5 opacity-75' : 'bg-green-50 dark:bg-green-900/20')}>
      <div className="flex flex-wrap items-center gap-2">
        <b>v{v.no}</b>
        {v.supersededBy ? <Chip tone="gray">Superseded</Chip> : <Chip tone="green">{t('ฉบับปัจจุบัน', 'Current')}</Chip>}
        <Chip tone={v.reason === 'client_change' ? 'blue' : 'gray'}>{L(REASON_L[v.reason])}</Chip>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-3 text-[14px]">
        {rows.filter(([, x]) => x).map(([k, x]) => (
          <Fragment key={k}><dt className="text-slate-500">{k}</dt><dd className="whitespace-pre-wrap">{x}</dd></Fragment>
        ))}
      </dl>
      <p className="text-[12px] text-slate-500">
        {t('ยืนยันโดย', 'Confirmed by')} {v.confirmedBy || '—'} · {fmtDateTime(v.confirmedAt, lang)}
        {v.evidence && ` · ${t('หลักฐาน', 'Evidence')}: ${v.evidence}`}
      </p>
      {v.changeNote && <p className="text-[13px]">{t('เหตุผลการเปลี่ยน: ', 'Reason for change: ')}{v.changeNote}</p>}
    </div>
  );
}

function VersionSheet({ task, current, onClose }: { task: Task; current: ReqVersion | null; onClose: () => void }) {
  const { data, t, L, lang, toast } = useApp();
  const rounds = incomingRounds(data, task.id);
  const lastMatched = [...rounds].reverse().find((r) => r.status === 'matched' || r.status === 'partial');
  const [f, setF] = useState({
    scope: current?.scope || lastMatched?.said || task.received.understood || task.received.heard || '', spec: current?.spec || '', quantity: current?.quantity || '',
    location: current?.location || [task.building, task.floor, task.area, task.grid].filter(Boolean).join(' / '),
    schedule: current?.schedule || task.requiredDate || '', constraints: current?.constraints || '', confirmedBy: current?.confirmedBy || task.sourceName,
    evidence: '', changeNote: '', reason: (current ? 'client_change' : 'initial') as VersionReason,
  });
  const set = (k: keyof typeof f, v: string) => setF({ ...f, [k]: v });
  const save = async () => {
    if (!f.scope.trim()) return toast(t('ใส่ขอบเขตงานที่ยืนยันแล้ว', 'Enter the confirmed scope'), 'err');
    if (current && !f.changeNote.trim()) return toast(t('ใส่เหตุผลของการเปลี่ยน', 'Enter the reason for the change'), 'err');
    try {
      await addVersion(task.id, { ...f, roundId: lastMatched?.id ?? null });
      toast(current ? t('สร้าง Version ใหม่แล้ว ผู้รับคำสั่งเดิมต้องยืนยันใหม่', 'New version saved. Recipients must re-confirm.') : t('บันทึกคำสั่งที่ยืนยันแล้ว', 'Confirmed requirement saved'));
      onClose();
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    }
  };
  return (
    <Sheet open onClose={onClose} title={current ? t(`สร้าง Requirement v${current.no + 1}`, `New requirement v${current.no + 1}`) : t('ยืนยันคำสั่ง (Confirmed Requirement)', 'Confirm requirement')} footer={<Btn variant="primary" className="flex-1" onClick={save}>{t('บันทึก Version', 'Save version')}</Btn>}>
      {!lastMatched && (
        <p className="rounded-xl bg-amber-100 dark:bg-amber-900/40 px-3 py-2 text-[13px]">{t('ยังไม่มีรอบทวนที่ "ตรงกัน" หรือ "ยืนยันบางส่วน" ควรทวนคำสั่งให้ตรงก่อนยืนยัน', 'No Matched or Partially Confirmed round yet. Read back until it matches before confirming.')}</p>
      )}
      {current && (
        <Field label={t('ประเภทการเปลี่ยน', 'Type of change')} hint={f.reason === 'client_change' ? t('ลูกค้าเปลี่ยนคำสั่ง ไม่นับเป็นความผิดพลาดของวิศวกร', 'A client change is not counted as an engineer error.') : undefined}>
          <Select value={f.reason} onChange={(v) => set('reason', v)} options={(['client_change', 'clarification', 'correction'] as VersionReason[]).map((k) => [k, L(REASON_L[k])] as [VersionReason, string])} L={L} />
        </Field>
      )}
      {current && <Field label={t('เหตุผลของการเปลี่ยน *', 'Reason for change *')}><TextArea value={f.changeNote} onChange={(v) => set('changeNote', v)} rows={2} /></Field>}
      <Field label={t('ขอบเขตงานที่ยืนยัน *', 'Confirmed scope *')}><TextArea value={f.scope} onChange={(v) => set('scope', v)} /></Field>
      <Field label="Confirmed Specification"><TextArea value={f.spec} onChange={(v) => set('spec', v)} rows={2} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('จำนวน + หน่วย', 'Quantity + unit')}><Input value={f.quantity} onChange={(e) => set('quantity', e.target.value)} /></Field>
        <Field label={t('ตำแหน่ง', 'Location')}><Input value={f.location} onChange={(e) => set('location', e.target.value)} /></Field>
        <Field label={t('กำหนดเวลา', 'Schedule')}><Input value={f.schedule} onChange={(e) => set('schedule', e.target.value)} /></Field>
        <Field label={t('ยืนยันโดย', 'Confirmed by')}><Input value={f.confirmedBy} onChange={(e) => set('confirmedBy', e.target.value)} /></Field>
      </div>
      <Field label={t('ข้อจำกัด (เวลาทำงาน, การผลิต, ความปลอดภัย)', 'Constraints (hours, production, safety)')}><TextArea value={f.constraints} onChange={(v) => set('constraints', v)} rows={2} /></Field>
      <Field label={t('หลักฐานการยืนยัน', 'Confirmation evidence')} hint={t('เช่น ข้อความ LINE 10:42 น., อีเมล, บันทึกประชุม', 'e.g. LINE message 10:42, email, minutes')}><Input value={f.evidence} onChange={(e) => set('evidence', e.target.value)} /></Field>
      <p className="text-[12px] text-slate-500">{t('Version เดิมจะถูกทำเครื่องหมาย Superseded แต่ไม่ถูกลบหรือแก้ไข', 'The previous version is marked Superseded, never deleted or edited.')}</p>
    </Sheet>
  );
}

export default function IncomingTab({ task }: { task: Task }) {
  const { data, t, L, lang, toast } = useApp();
  const rounds = useMemo(() => incomingRounds(data, task.id), [data, task.id]);
  const sum = summarize(rounds);
  const versions = taskVersions(data, task.id);
  const current = versions.find((v) => !v.supersededBy) || null;
  const [rec, setRec] = useState<ReceivedInfo>(task.received);
  const [roundOpen, setRoundOpen] = useState(false);
  const [verOpen, setVerOpen] = useState(false);
  const [origEdit, setOrigEdit] = useState<Task | null>(null);
  const dirty = JSON.stringify(rec) !== JSON.stringify(task.received);
  const o = task.original;
  return (
    <>
      <Card title={t('A. ความต้องการต้นฉบับ', 'A. Original requirement')} right={<button className="text-blue-600 text-[14px] h-9 px-2" onClick={() => setOrigEdit(task)}>{o.locked && o.text.trim() ? t('แก้คำแปล', 'Edit translation') : t('แก้ไข', 'Edit')}</button>}>
        <div className="flex flex-wrap gap-2 items-center text-[13px]">
          <Chip tone="blue">{L(CHANNEL_L[o.sourceType])}</Chip>
          {o.isVerbal && <Chip tone="amber">Verbal Instruction</Chip>}
          <span className="text-slate-500">{L(LANG_L[o.lang])}</span>
          {o.locked && o.text.trim() && <span className="inline-flex items-center gap-1 text-slate-500"><Lock size={14} />{t('ล็อกแล้ว', 'Locked')}</span>}
        </div>
        {o.text ? <p className="whitespace-pre-wrap text-[15px] rounded-xl bg-slate-50 dark:bg-white/5 p-3">{o.text}</p> : <p className="text-[14px] text-slate-500">{t('ยังไม่มีข้อความต้นฉบับ', 'No original text recorded.')}</p>}
        {o.translation && (
          <div>
            <p className="text-[12px] text-slate-500">{t('ข้อความแปล', 'Translation')} ({L(LANG_L[o.translationLang])})</p>
            <p className="whitespace-pre-wrap text-[14px]">{o.translation}</p>
          </div>
        )}
      </Card>

      <Card title={t('B. ข้อมูลที่รับมา', 'B. Received information')}>
        {RECEIVED.map(([k, label]) => (
          <Field key={k} label={L(label)}>
            <TextArea value={rec[k]} onChange={(v) => setRec({ ...rec, [k]: v })} rows={1} />
          </Field>
        ))}
        <Btn variant="primary" disabled={!dirty} onClick={async () => { await saveTask({ ...task, received: rec }); toast(t('บันทึกแล้ว', 'Saved')); }}>
          {t('บันทึกข้อมูลที่รับมา', 'Save received information')}
        </Btn>
      </Card>

      <Card title={t('C. ทวนคำสั่ง & Feedback', 'C. Read back & feedback')} right={<Btn variant="ghost" className="px-2 min-h-9" onClick={() => setRoundOpen(true)}><Plus size={18} />{t('เพิ่มรอบ', 'Add round')}</Btn>}>
        <div className="grid grid-cols-3 gap-2 text-center text-[12px]">
          <div className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">{t('จำนวนรอบ', 'Rounds')}<div className="text-[18px] font-bold">{sum.count}</div></div>
          <div className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">{t('รอบแรก', 'First pass')}<div className="mt-1">{sum.first ? <Badge status={sum.first} /> : '—'}</div></div>
          <div className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">{t('ล่าสุด', 'Latest')}<div className="mt-1"><Badge status={sum.effective} /></div></div>
        </div>
        <RoundTimeline rounds={rounds} direction="in" />
        <Btn variant="primary" className="w-full" onClick={() => setRoundOpen(true)}><Plus size={18} />{t('+ Add Verification Round', '+ Add Verification Round')}</Btn>
      </Card>

      {task.mode === 'pro' || versions.length ? (
        <Card title={t('D. คำสั่งที่ได้รับการยืนยัน', 'D. Confirmed requirement')}>
          {current ? <VersionView v={current} /> : <p className="text-[14px] text-amber-700 dark:text-amber-400">{t('ยังไม่มีคำสั่งที่ยืนยัน', 'No confirmed requirement yet.')}</p>}
          <Btn variant={current ? 'secondary' : 'green'} className="w-full" onClick={() => setVerOpen(true)}>
            {current ? t('คำสั่งเปลี่ยน → สร้าง Version ใหม่', 'Requirement changed → new version') : t('ยืนยันคำสั่ง (Confirm Requirement)', 'Confirm requirement')}
          </Btn>
          {versions.filter((v) => v.supersededBy).length > 0 && (
            <details>
              <summary className="text-[14px] text-blue-600 cursor-pointer min-h-9 flex items-center">{t('Version ก่อนหน้า', 'Previous versions')} ({versions.length - 1})</summary>
              <div className="space-y-2 mt-2">
                {versions.filter((v) => v.supersededBy).reverse().map((v) => <VersionView key={v.id} v={v} />)}
              </div>
            </details>
          )}
        </Card>
      ) : null}
      {roundOpen && <RoundSheet open onClose={() => setRoundOpen(false)} taskId={task.id} direction="in" relayId={null} defaultPerson={task.sourceName} nextNo={rounds.length + 1} />}
      {verOpen && <VersionSheet task={task} current={current} onClose={() => setVerOpen(false)} />}
      <Sheet open={!!origEdit} onClose={() => setOrigEdit(null)} title={t('ความต้องการต้นฉบับ', 'Original requirement')} footer={<Btn variant="primary" className="flex-1" onClick={async () => { try { await saveTask(origEdit!); setOrigEdit(null); toast(t('บันทึกแล้ว', 'Saved')); } catch (e) { toast(guardMsg(e, lang), 'err'); } }}>{t('บันทึก', 'Save')}</Btn>}>
        {origEdit && <TaskInfoForm value={origEdit} onChange={setOrigEdit} />}
      </Sheet>
    </>
  );
}
