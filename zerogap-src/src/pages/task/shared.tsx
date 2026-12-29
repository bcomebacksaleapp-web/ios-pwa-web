import { useState } from 'react';
import { useApp } from '../../app/ctx';
import { addRound, uid } from '../../repo';
import { VSTATUS_L } from '../../labels';
import type { MismatchDetail, Round, VStatus } from '../../types';
import { Attachments } from '../../ui/Attachments';
import { Badge, Btn, cx, Field, fmtDateTime, Input, Sheet, StatusPicker, TextArea } from '../../ui/kit';

export function guardMsg(e: unknown, lang: 'th' | 'en') {
  const err = e as Error & { th?: string };
  return err.th && lang === 'th' ? err.th : err.message;
}

/** Append-only timeline of read-back rounds. Rounds are never edited after saving. */
export function RoundTimeline({ rounds, direction, versionNo }: { rounds: Round[]; direction: 'in' | 'out'; versionNo?: (id: string | null) => string }) {
  const { t, lang } = useApp();
  if (!rounds.length) return <p className="text-[14px] text-slate-500">{t('ยังไม่มีการทวนคำสั่ง', 'No read-back yet.')}</p>;
  const saidL = direction === 'in' ? t('สิ่งที่ผมพูดทวนกลับไป', 'What I read back') : t('สิ่งที่ผมแจ้งออกไปจริง', 'What I actually told them');
  const replyL = direction === 'in' ? t('สิ่งที่ผู้สั่งแจ้งกลับมา', 'What the giver replied') : t('สิ่งที่ผู้รับคำสั่งพูดทวนกลับมา', 'What the recipient read back');
  return (
    <ol className="relative border-l-2 border-slate-200 dark:border-white/10 ml-2 space-y-4">
      {rounds.map((r) => (
        <li key={r.id} className="ml-4">
          <span className={cx('absolute -left-[7px] mt-1.5 h-3 w-3 rounded-full', r.status === 'matched' ? 'bg-green-500' : r.status === 'mismatch' ? 'bg-red-500' : 'bg-amber-500')} />
          <div className="flex flex-wrap items-center gap-2">
            <b className="text-[14px]">{t('รอบที่', 'Round')} {r.no}</b>
            <Badge status={r.status} />
            {versionNo && r.versionId && <span className="text-[12px] text-slate-500">{t('ส่งฉบับ', 'relayed')} {versionNo(r.versionId)}</span>}
            <span className="text-[12px] text-slate-500">{fmtDateTime(r.at, lang)}{r.person && ` · ${r.person}`}</span>
          </div>
          <dl className="mt-1 text-[14px] space-y-1">
            {r.said && (<><dt className="text-[12px] text-slate-500">{saidL}</dt><dd className="whitespace-pre-wrap">{r.said}</dd></>)}
            {r.reply && (<><dt className="text-[12px] text-slate-500">{replyL}</dt><dd className="whitespace-pre-wrap">{r.reply}</dd></>)}
            {r.corrections && (<><dt className="text-[12px] text-slate-500">{t('รายละเอียดที่แก้ไขเพิ่มเติม', 'Corrections')}</dt><dd className="whitespace-pre-wrap">{r.corrections}</dd></>)}
            {r.mismatch && Object.values(r.mismatch).some(Boolean) && (
              <div className="rounded-lg bg-red-50 dark:bg-red-900/20 p-2 text-[13px] space-y-0.5">
                {r.mismatch.misunderstood && <div><b>{t('เข้าใจผิด:', 'Misunderstood:')}</b> {r.mismatch.misunderstood}</div>}
                {r.mismatch.missing && <div><b>{t('ข้อมูลตกหล่น:', 'Missing:')}</b> {r.mismatch.missing}</div>}
                {r.mismatch.deviated && <div><b>{t('คลาดเคลื่อน:', 'Deviated:')}</b> {r.mismatch.deviated}</div>}
                {r.mismatch.corrected && <div><b>{t('คำสั่งที่แก้ไขแล้ว:', 'Corrected:')}</b> {r.mismatch.corrected}</div>}
                {r.mismatch.reReadBack && <div><b>{t('ต้องทวนใหม่:', 'Re-read back:')}</b> {r.mismatch.reReadBack}</div>}
              </div>
            )}
            {r.remark && <dd className="text-[13px] text-slate-500">Remark: {r.remark}</dd>}
          </dl>
          <div className="mt-1">
            <Attachments ownerId={r.id} taskId={r.taskId} editable={false} />
          </div>
        </li>
      ))}
    </ol>
  );
}

const EMPTY_MM: MismatchDetail = { misunderstood: '', missing: '', deviated: '', corrected: '', reReadBack: '' };

export function RoundSheet({ open, onClose, taskId, direction, relayId, defaultPerson, nextNo, title }: { open: boolean; onClose: () => void; taskId: string; direction: 'in' | 'out'; relayId: string | null; defaultPerson: string; nextNo: number; title?: string }) {
  const { t, lang, toast } = useApp();
  const [id] = useState(uid);
  const [f, setF] = useState({ person: defaultPerson, said: '', reply: '', corrections: '', remark: '', status: 'pending' as VStatus, mm: EMPTY_MM });
  const [busy, setBusy] = useState(false);
  const save = async () => {
    if (!f.said.trim() && !f.reply.trim()) return toast(t('กรอกอย่างน้อย 1 ช่อง: สิ่งที่พูด/แจ้ง หรือสิ่งที่ได้รับกลับมา', 'Fill in what was said or what came back'), 'err');
    setBusy(true);
    try {
      await addRound(taskId, direction, relayId, { id, person: f.person, said: f.said, reply: f.reply, corrections: f.corrections, remark: f.remark, status: f.status, mismatch: f.status === 'mismatch' ? f.mm : null });
      toast(t('บันทึกรอบแล้ว', 'Round saved'));
      onClose();
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    } finally {
      setBusy(false);
    }
  };
  const mm = (k: keyof MismatchDetail, v: string) => setF({ ...f, mm: { ...f.mm, [k]: v } });
  return (
    <Sheet open={open} onClose={onClose} title={title || `${t('ทวนคำสั่ง รอบที่', 'Verification round')} ${nextNo}`} footer={<Btn variant="primary" className="flex-1" disabled={busy} onClick={save}>{t('บันทึกรอบนี้', 'Save round')}</Btn>}>
      <Field label={direction === 'in' ? t('ผู้ให้คำสั่ง / ผู้ยืนยัน', 'Instruction giver') : t('ผู้รับคำสั่ง', 'Recipient')}>
        <Input value={f.person} onChange={(e) => setF({ ...f, person: e.target.value })} />
      </Field>
      <Field label={direction === 'in' ? t('สิ่งที่ผมพูดทวนกลับไป', 'What I read back') : t('สิ่งที่ผมแจ้งออกไปจริง', 'What I actually told them')}>
        <TextArea value={f.said} onChange={(v) => setF({ ...f, said: v })} />
      </Field>
      <Field label={direction === 'in' ? t('สิ่งที่ผู้สั่งแจ้งกลับมา', 'What the giver replied') : t('สิ่งที่ผู้รับคำสั่งพูดทวนกลับมา', 'What the recipient read back')}>
        <TextArea value={f.reply} onChange={(v) => setF({ ...f, reply: v })} />
      </Field>
      <Field label={direction === 'in' ? t('รายละเอียดที่แก้ไขเพิ่มเติม', 'Corrections / additions') : t('สิ่งที่ผมแจ้งแก้ไขเพิ่มเติม', 'Corrections I gave')}>
        <TextArea value={f.corrections} onChange={(v) => setF({ ...f, corrections: v })} rows={2} />
      </Field>
      <div>
        <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-1">{t('ผลการตรวจสอบ', 'Verification status')}</span>
        <StatusPicker<VStatus> value={f.status} onChange={(v) => setF({ ...f, status: v })} options={['matched', 'mismatch', 'partial', 'pending']} labels={VSTATUS_L} />
      </div>
      {f.status === 'mismatch' && (
        <div className="rounded-2xl bg-red-50 dark:bg-red-900/20 p-3 space-y-3">
          <Field label={t('สิ่งที่เข้าใจผิด', 'What was misunderstood')}><TextArea value={f.mm.misunderstood} onChange={(v) => mm('misunderstood', v)} rows={1} /></Field>
          <Field label={t('ข้อมูลที่ตกหล่น', 'Missing information')}><TextArea value={f.mm.missing} onChange={(v) => mm('missing', v)} rows={1} /></Field>
          <Field label={t('รายละเอียดที่คลาดเคลื่อน', 'Deviated details')}><TextArea value={f.mm.deviated} onChange={(v) => mm('deviated', v)} rows={1} /></Field>
          <Field label={t('คำสั่งที่แก้ไขแล้ว', 'Corrected instruction')}><TextArea value={f.mm.corrected} onChange={(v) => mm('corrected', v)} rows={1} /></Field>
          <Field label={t('สิ่งที่ต้องทวนใหม่', 'To read back again')}><TextArea value={f.mm.reReadBack} onChange={(v) => mm('reReadBack', v)} rows={1} /></Field>
        </div>
      )}
      <Field label="Remark">
        <TextArea value={f.remark} onChange={(v) => setF({ ...f, remark: v })} rows={1} />
      </Field>
      <Field label={t('หลักฐาน / ไฟล์แนบ', 'Evidence / attachments')}>
        <Attachments ownerId={id} taskId={taskId} />
      </Field>
      <p className="text-[12px] text-slate-500">{t('บันทึกแล้วแก้ไขไม่ได้ ถ้าต้องแก้ ให้เพิ่มรอบใหม่ ประวัติเดิมจะอยู่ครบ', 'Saved rounds cannot be edited. Add a new round instead; history stays complete.')}</p>
    </Sheet>
  );
}
