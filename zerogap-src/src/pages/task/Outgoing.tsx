import { useMemo, useState } from 'react';
import { Copy, Plus, UserPlus } from 'lucide-react';
import { useApp } from '../../app/ctx';
import { blankRelay, saveRelay } from '../../repo';
import { currentVersion, relayState, taskVersions } from '../../logic/status';
import { relayMessage } from '../../logic/messages';
import { ROLE_L } from '../../labels';
import type { Relay, Task } from '../../types';
import { Badge, Btn, Card, copyText, Empty, Field, Input, Select, Sheet } from '../../ui/kit';
import { VersionView } from './Incoming';
import { RoundSheet, RoundTimeline } from './shared';

function RelayForm({ value, onChange, others }: { value: Relay; onChange: (r: Relay) => void; others: Relay[] }) {
  const { t, L, data } = useApp();
  const task = data.tasks.find((x) => x.id === value.taskId);
  const people = data.stakeholders.filter((s) => s.projectId === task?.projectId || !s.projectId);
  return (
    <div className="space-y-3">
      {people.length > 0 && (
        <Field label={t('เลือกจากรายชื่อ', 'Pick from stakeholders')}>
          <select
            className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 px-3 min-h-11"
            value=""
            onChange={(e) => {
              const s = people.find((p) => p.id === e.target.value);
              if (s) onChange({ ...value, name: s.name, company: s.company, role: s.role });
            }}
          >
            <option value="">—</option>
            {people.map((s) => (
              <option key={s.id} value={s.id}>{s.name}{s.company && ` (${s.company})`}</option>
            ))}
          </select>
        </Field>
      )}
      <Field label={t('ผู้รับคำสั่ง *', 'Recipient *')}><Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} /></Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('บริษัท / ทีมงาน', 'Company / team')}><Input value={value.company} onChange={(e) => onChange({ ...value, company: e.target.value })} /></Field>
        <Field label={t('บทบาท', 'Role')}><Select value={value.role} onChange={(v) => onChange({ ...value, role: v })} options={ROLE_L} L={L} /></Field>
      </div>
      <Field label={t('ได้รับคำสั่งต่อจาก', 'Receives the instruction from')} hint={t('ใช้สร้างห่วงโซ่ เช่น ลูกค้า → วิศวกร → โฟร์แมน → ผู้รับเหมาช่วง', 'Builds the chain, e.g. Client → Engineer → Foreman → Subcontractor')}>
        <Select
          value={value.upstreamId || ''}
          onChange={(v) => onChange({ ...value, upstreamId: v || null })}
          options={[['', t('วิศวกร (ผม)', 'Engineer (me)')] as [string, string], ...others.filter((o) => o.id !== value.id).map((o) => [o.id, o.name] as [string, string])]}
          L={L}
        />
      </Field>
      <Field label="Remark"><Input value={value.note} onChange={(e) => onChange({ ...value, note: e.target.value })} /></Field>
    </div>
  );
}

export default function OutgoingTab({ task }: { task: Task }) {
  const { data, t, toast } = useApp();
  const relays = useMemo(() => data.relays.filter((r) => r.taskId === task.id).sort((a, b) => a.createdAt - b.createdAt), [data, task.id]);
  const states = useMemo(() => relays.map((r) => relayState(data, r)), [data, relays]);
  const cur = currentVersion(data, task.id);
  const versions = taskVersions(data, task.id);
  const vno = (id: string | null) => (id ? `v${versions.find((v) => v.id === id)?.no ?? '?'}` : '');
  const pts = data.points.filter((p) => p.taskId === task.id);
  const [edit, setEdit] = useState<Relay | null>(null);
  const [roundFor, setRoundFor] = useState<Relay | null>(null);
  const copy = async (r: Relay, l: 'th' | 'en') => {
    const ok = await copyText(relayMessage(l, r.name, task, cur, pts));
    toast(ok ? t('คัดลอกแล้ว ตรวจก่อนส่ง', 'Copied. Review before sending.') : t('คัดลอกไม่ได้', 'Copy failed'), ok ? 'ok' : 'err');
  };
  return (
    <>
      <Card title={t('คำสั่งล่าสุดที่ลูกค้ายืนยัน', 'Latest client-confirmed instruction')}>
        {cur ? <VersionView v={cur} /> : <p className="text-[14px] text-amber-700 dark:text-amber-400">{t('ยังไม่มีคำสั่งที่ลูกค้ายืนยัน ส่งต่อได้ แต่ระบบจะเตือนว่าส่งก่อนยืนยัน', 'No client-confirmed instruction yet. You can relay, but it will be flagged.')}</p>}
      </Card>
      {states.length === 0 && (
        <Card><Empty>{t('ยังไม่มีผู้รับคำสั่ง เพิ่มโฟร์แมน ผู้รับเหมาช่วง Supplier หรือช่างที่ต้องรับคำสั่งนี้', 'No recipients yet. Add the foreman, subcontractor, supplier or technician who receives this instruction.')}</Empty></Card>
      )}
      {states.map((s) => (
        <Card
          key={s.relay.id}
          title={
            <span className="normal-case text-[15px] text-slate-900 dark:text-slate-100">
              {s.relay.name}
              <span className="text-slate-500 text-[13px] font-normal"> {s.relay.company && `· ${s.relay.company}`} · {t('รับต่อจาก', 'from')} {s.relay.upstreamId ? relays.find((r) => r.id === s.relay.upstreamId)?.name : t('วิศวกร', 'Engineer')}</span>
            </span>
          }
          right={<button className="text-blue-600 text-[14px] h-9 px-2" onClick={() => setEdit(s.relay)}>{t('แก้ไข', 'Edit')}</button>}
        >
          <div className="flex flex-wrap items-center gap-2">
            <Badge status={s.status} />
            <span className="text-[12px] text-slate-500">{s.summary.count} {t('รอบ', 'rounds')}{s.summary.first && ` · ${t('รอบแรก', 'first')}: `}</span>
            {s.summary.first && <Badge status={s.summary.first} />}
          </div>
          {s.stale && (
            <p className="rounded-xl bg-amber-100 dark:bg-amber-900/40 px-3 py-2 text-[13px]">
              {t(`ผู้รับยืนยันฉบับเก่า แต่คำสั่งปัจจุบันเป็น v${cur?.no} ต้องแจ้งและให้ทวนใหม่`, `Recipient confirmed an older version; current is v${cur?.no}. Relay again and get a new read-back.`)}
            </p>
          )}
          <RoundTimeline rounds={s.rounds} direction="out" versionNo={vno} />
          <div className="grid grid-cols-3 gap-2">
            <Btn variant="primary" className="col-span-3" onClick={() => setRoundFor(s.relay)}><Plus size={18} />{t('เพิ่มรอบการทวน', 'Add verification round')}</Btn>
            <Btn onClick={() => copy(s.relay, 'th')}><Copy size={16} />TH</Btn>
            <Btn onClick={() => copy(s.relay, 'en')}><Copy size={16} />EN</Btn>
          </div>
        </Card>
      ))}
      <Btn className="w-full" onClick={() => setEdit(blankRelay(task.id))}><UserPlus size={18} />{t('เพิ่มผู้รับคำสั่ง', 'Add recipient')}</Btn>
      <Sheet
        open={!!edit}
        onClose={() => setEdit(null)}
        title={t('ผู้รับคำสั่ง', 'Recipient')}
        footer={<Btn variant="primary" className="flex-1" onClick={async () => { if (!edit?.name.trim()) return toast(t('ใส่ชื่อผู้รับ', 'Enter a name'), 'err'); await saveRelay(edit); setEdit(null); }}>{t('บันทึก', 'Save')}</Btn>}
      >
        {edit && <RelayForm value={edit} onChange={setEdit} others={relays} />}
      </Sheet>
      {roundFor && (
        <RoundSheet open onClose={() => setRoundFor(null)} taskId={task.id} direction="out" relayId={roundFor.id} defaultPerson={roundFor.name} nextNo={states.find((s) => s.relay.id === roundFor.id)!.summary.count + 1} title={`${roundFor.name} · ${t('รอบที่', 'round')} ${states.find((s) => s.relay.id === roundFor.id)!.summary.count + 1}`} />
      )}
    </>
  );
}
