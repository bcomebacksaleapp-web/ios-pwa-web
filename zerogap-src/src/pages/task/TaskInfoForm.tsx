import { useApp } from '../../app/ctx';
import { CATEGORY_L, CHANNEL_L, LANG_L, PRIORITY_L, RISK_L, ROLE_L } from '../../labels';
import type { Task } from '../../types';
import { Field, Input, Select, TextArea, Toggle } from '../../ui/kit';
import { compareTranslation } from '../../logic/rules';

/** Section 5 fields. The original requirement block is read-only once locked. */
export function TaskInfoForm({ value, onChange, showOriginal = true }: { value: Task; onChange: (t: Task) => void; showOriginal?: boolean }) {
  const { t, L, data } = useApp();
  const set = <K extends keyof Task>(k: K, v: Task[K]) => onChange({ ...value, [k]: v });
  const o = value.original;
  const stored = data.tasks.find((x) => x.id === value.id);
  const locked = !!stored?.original.locked && !!stored.original.text.trim();
  const setO = <K extends keyof Task['original']>(k: K, v: Task['original'][K]) => onChange({ ...value, original: { ...o, [k]: v } });
  const people = data.stakeholders.filter((s) => s.projectId === value.projectId || !s.projectId);
  const tdiff = compareTranslation(o.text, o.translation);
  return (
    <div className="space-y-3">
      <Field label={t('โครงการ', 'Project')}>
        <Select value={value.projectId} onChange={(v) => set('projectId', v)} options={data.projects.map((p) => [p.id, `${p.code ? p.code + ' ' : ''}${p.name}`] as [string, string])} L={L} empty={t('— เลือก —', '— pick —')} />
      </Field>
      <Field label={t('ชื่องาน *', 'Work title *')}>
        <Input value={value.title} onChange={(e) => set('title', e.target.value)} />
      </Field>
      <Field label={t('รายละเอียดงาน', 'Work description')}>
        <TextArea value={value.description} onChange={(v) => set('description', v)} rows={2} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('หมวดงาน', 'Category')}>
          <Select value={value.category} onChange={(v) => set('category', v)} options={CATEGORY_L} L={L} />
        </Field>
        <Field label={t('ช่องทาง', 'Channel')}>
          <Select value={value.channel} onChange={(v) => set('channel', v)} options={CHANNEL_L} L={L} />
        </Field>
        <Field label={t('ระดับความเสี่ยง', 'Risk level')}>
          <Select value={value.risk} onChange={(v) => set('risk', v)} options={RISK_L} L={L} />
        </Field>
        <Field label={t('ความสำคัญ', 'Priority')}>
          <Select value={value.priority} onChange={(v) => set('priority', v)} options={PRIORITY_L} L={L} />
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('ผู้ให้คำสั่ง (Instruction Source)', 'Instruction source')}>
          <Input value={value.sourceName} onChange={(e) => set('sourceName', e.target.value)} list="zg-people" />
        </Field>
        <Field label={t('บทบาทผู้สั่ง', 'Source role')}>
          <Select value={value.sourceRole} onChange={(v) => set('sourceRole', v)} options={ROLE_L} L={L} />
        </Field>
        <Field label={t('ผู้รับผิดชอบ', 'Responsible person')}>
          <Input value={value.responsible} onChange={(e) => set('responsible', e.target.value)} list="zg-people" />
        </Field>
        <Field label={t('วันที่รับคำสั่ง', 'Instruction date')}>
          <Input type="date" value={value.instructionDate} onChange={(e) => set('instructionDate', e.target.value)} />
        </Field>
        <Field label={t('กำหนดเสร็จ', 'Required completion')}>
          <Input type="date" value={value.requiredDate} onChange={(e) => set('requiredDate', e.target.value)} />
        </Field>
      </div>
      <datalist id="zg-people">
        {people.map((s) => (
          <option key={s.id} value={s.name} />
        ))}
      </datalist>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <Field label={t('อาคาร', 'Building')}><Input value={value.building} onChange={(e) => set('building', e.target.value)} /></Field>
        <Field label={t('ชั้น', 'Floor')}><Input value={value.floor} onChange={(e) => set('floor', e.target.value)} /></Field>
        <Field label={t('พื้นที่ทำงาน', 'Working area')}><Input value={value.area} onChange={(e) => set('area', e.target.value)} /></Field>
        <Field label={t('Grid / ตำแหน่ง', 'Grid / location')}><Input value={value.grid} onChange={(e) => set('grid', e.target.value)} /></Field>
      </div>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('เลขที่แบบ', 'Related drawing')}><Input value={value.drawingNo} onChange={(e) => set('drawingNo', e.target.value)} /></Field>
        <Field label="Revision"><Input value={value.drawingRev} onChange={(e) => set('drawingRev', e.target.value)} placeholder="Rev.03" /></Field>
        <Field label={t('รายการ BOQ', 'BOQ item')}><Input value={value.boqItem} onChange={(e) => set('boqItem', e.target.value)} /></Field>
        <Field label={t('ใบเสนอราคา', 'Quotation')}><Input value={value.quotation} onChange={(e) => set('quotation', e.target.value)} /></Field>
        <Field label="PO / WO"><Input value={value.poWo} onChange={(e) => set('poWo', e.target.value)} /></Field>
      </div>
      {showOriginal && (
        <div className="rounded-2xl border border-slate-200 dark:border-white/10 p-3 space-y-3">
          <h3 className="font-semibold text-[15px]">{t('ความต้องการต้นฉบับ (Original Requirement)', 'Original requirement')}</h3>
          {locked ? (
            <p className="text-[13px] text-amber-700 dark:text-amber-400">{t('ล็อกแล้วหลังทวนคำสั่งรอบแรก ถ้าคำสั่งเปลี่ยนให้สร้าง Requirement Version ใหม่', 'Locked after the first read-back. Record changes as a new requirement version.')}</p>
          ) : (
            <p className="text-[12px] text-slate-500">{t('คัดลอกข้อความจริงจาก LINE / Email / ที่ประชุม ห้ามแต่งขึ้นเอง ถ้าเป็นคำสั่งด้วยวาจาและไม่มีหลักฐาน ให้เปิด "คำสั่งด้วยวาจา"', 'Paste the real text from LINE / email / minutes; never write it yourself. For a verbal instruction with no record, switch on "Verbal".')}</p>
          )}
          <div className="grid grid-cols-2 gap-2">
            <Field label={t('แหล่งที่มา', 'Source type')}>
              <Select value={o.sourceType} disabled={locked} onChange={(v) => onChange({ ...value, original: { ...o, sourceType: v, isVerbal: v === 'verbal' || v === 'phone' ? o.isVerbal : false } })} options={CHANNEL_L} L={L} />
            </Field>
            <Field label={t('ภาษาต้นฉบับ', 'Original language')}>
              <Select value={o.lang} disabled={locked} onChange={(v) => setO('lang', v)} options={LANG_L} L={L} />
            </Field>
          </div>
          {!locked && <Toggle checked={o.isVerbal} onChange={(v) => setO('isVerbal', v)} label={t('คำสั่งด้วยวาจา ไม่มีหลักฐานต้นฉบับ (Verbal Instruction)', 'Verbal instruction, no original evidence')} />}
          {locked && o.isVerbal && <p className="text-[13px] font-medium">{t('คำสั่งด้วยวาจา (ไม่มีหลักฐานต้นฉบับ)', 'Verbal instruction (no original evidence)')}</p>}
          <Field label={o.isVerbal ? t('สิ่งที่ผู้สั่งพูด (ตามที่จดได้)', 'What the giver said (as noted)') : t('ข้อความต้นฉบับ', 'Original text')}>
            <TextArea value={o.text} disabled={locked} onChange={(v) => setO('text', v)} mic={false} />
          </Field>
          <div className="grid grid-cols-3 gap-2">
            <div className="col-span-2">
              <Field label={t('ข้อความแปล (แยกจากต้นฉบับ)', 'Translation (kept separate)')}>
                <TextArea value={o.translation} onChange={(v) => setO('translation', v)} rows={2} mic={false} />
              </Field>
            </div>
            <Field label={t('ภาษาที่แปล', 'Translated to')}>
              <Select value={o.translationLang} onChange={(v) => setO('translationLang', v)} options={LANG_L} L={L} />
            </Field>
          </div>
          {tdiff.length > 0 && (
            <p className="rounded-xl bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 px-3 py-2 text-[13px]">
              {t('ตัวเลขหรือหน่วยในข้อความแปลต่างจากต้นฉบับ: ', 'Numbers/units differ between original and translation: ')}
              {tdiff.join('; ')}
            </p>
          )}
        </div>
      )}
    </div>
  );
}
