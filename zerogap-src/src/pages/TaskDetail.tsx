import { useMemo, useState } from 'react';
import { ArrowRight, ArrowUpRight, Copy, Pencil, Printer } from 'lucide-react';
import { useApp } from '../app/ctx';
import { blankTask, saveTask } from '../repo';
import { chain, currentVersion, taskSummary } from '../logic/status';
import { riskWarnings } from '../logic/rules';
import { confirmationMessage } from '../logic/messages';
import { CATEGORY_L, CHANNEL_L, EXEC_L, PRIORITY_L, RISK_L } from '../labels';
import type { Task } from '../types';
import { Attachments } from '../ui/Attachments';
import { Badge, Btn, Card, Chip, copyText, cx, Empty, Page, Seg, Sheet, Warnings } from '../ui/kit';
import { TaskInfoForm } from './task/TaskInfoForm';
import { guardMsg } from './task/shared';
import IncomingTab from './task/Incoming';
import OutgoingTab from './task/Outgoing';
import PointsTab from './task/Points';
import ExecutionTab from './task/Execution';
import HistoryTab from './task/History';
import { TaskErrors } from './Errors';

export function NewTask({ projectId }: { projectId: string }) {
  const { data, t, toast, go, lang } = useApp();
  const proj = data.projects.find((p) => p.id === projectId) || data.projects.find((p) => !p.archived);
  const [task, setTask] = useState<Task>(() => ({ ...blankTask(proj?.id || '', proj), mode: 'pro' }));
  const save = async () => {
    if (!task.projectId) return toast(t('เลือกโครงการก่อน', 'Pick a project first'), 'err');
    if (!task.title.trim()) return toast(t('ใส่ชื่องานก่อน', 'Enter a work title'), 'err');
    try {
      const saved = await saveTask(task);
      toast(t(`สร้าง ${saved.recordNo} แล้ว`, `Created ${saved.recordNo}`));
      go(`/task/${saved.id}?tab=incoming`);
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    }
  };
  return (
    <Page title={t('บันทึกคำสั่งใหม่', 'New instruction record')} back="">
      {!data.projects.length && <Card><p>{t('ต้องมีโครงการก่อน', 'Create a project first.')}</p><Btn variant="primary" onClick={() => go('/projects?new=1')}>{t('สร้างโครงการ', 'New project')}</Btn></Card>}
      <Card>
        <TaskInfoForm value={task} onChange={setTask} />
      </Card>
      <Btn variant="primary" className="w-full" onClick={save}>{t('สร้างบันทึก', 'Create record')}</Btn>
    </Page>
  );
}

const TABS = ['overview', 'incoming', 'outgoing', 'points', 'execution', 'errors', 'history'] as const;
type Tab = (typeof TABS)[number];

export default function TaskDetail({ id, tab }: { id: string; tab: string }) {
  const { data, t, L, go, toast, lang } = useApp();
  const task = data.tasks.find((x) => x.id === id);
  const [edit, setEdit] = useState<Task | null>(null);
  if (!task) return <Page title={t('ไม่พบบันทึก', 'Record not found')} back="/verify"><Empty>—</Empty></Page>;
  const quick = task.mode === 'quick';
  const allowed: Tab[] = quick ? ['overview', 'incoming', 'errors', 'history'] : [...TABS];
  const cur = (allowed.includes(tab as Tab) ? tab : 'overview') as Tab;
  const labels: Record<Tab, string> = {
    overview: t('ภาพรวม', 'Overview'),
    incoming: t('รับคำสั่ง', 'Incoming'),
    outgoing: t('ส่งต่อ', 'Outgoing'),
    points: 'Critical',
    execution: t('งานจริง', 'Execution'),
    errors: 'Error',
    history: t('ประวัติ', 'History'),
  };
  const saveEdit = async () => {
    if (!edit) return;
    if (!edit.title.trim()) return toast(t('ใส่ชื่องานก่อน', 'Enter a work title'), 'err');
    try {
      await saveTask(edit);
      setEdit(null);
      toast(t('บันทึกแล้ว', 'Saved'));
    } catch (e) {
      toast(guardMsg(e, lang), 'err');
    }
  };
  return (
    <Page
      title={`${task.recordNo}`}
      back=""
      right={
        <>
          <button className="h-11 w-11 flex items-center justify-center text-blue-600" onClick={() => window.print()} aria-label={t('พิมพ์', 'Print')}><Printer size={20} /></button>
          <button className="h-11 w-11 flex items-center justify-center text-blue-600" onClick={() => setEdit(task)} aria-label={t('แก้ไขข้อมูลงาน', 'Edit task info')}><Pencil size={20} /></button>
        </>
      }
      sub={
        <div className="mx-auto max-w-5xl px-4 pb-2">
          <Seg<Tab> value={cur} onChange={(v) => go(`/task/${id}?tab=${v}`)} options={allowed.map((k) => [k, labels[k]])} />
        </div>
      }
    >
      <div>
        <h2 className="text-[20px] font-bold leading-tight">{task.title}</h2>
        <p className="text-[13px] text-slate-500">
          {data.projects.find((p) => p.id === task.projectId)?.name} · {L(CATEGORY_L[task.category])} · {L(CHANNEL_L[task.channel])}
          {task.closed && <Chip tone="gray">{t(' ปิดแล้ว', ' Closed')}</Chip>}
        </p>
      </div>
      {data.projects.find((p) => p.id === task.projectId)?.demo && (
        <button onClick={() => go('/demo')} className="w-full text-left rounded-2xl bg-blue-50 dark:bg-blue-900/30 px-4 py-2 text-[13px] text-blue-800 dark:text-blue-200">
          {t('ข้อมูลตัวอย่าง (DEMO) ไม่ใช่งานจริง แก้ไขลองได้ตามสบาย · กลับหน้าตัวอย่าง', 'Demo data, not a real record. Try anything · back to demo list')}
        </button>
      )}
      {quick && (
        <Card>
          <p className="text-[14px]">{t('บันทึกนี้อยู่ในโหมด Quick แปลงเป็นบันทึกเต็มเพื่อใช้ ส่งต่อคำสั่ง, Critical Points และตรวจงานจริง ข้อมูลเดิมอยู่ครบ', 'This is a Quick record. Convert it to use relays, critical points and execution checks. Nothing is lost.')}</p>
          <Btn variant="green" onClick={() => saveTask({ ...task, mode: 'pro' })}><ArrowUpRight size={18} />{t('แปลงเป็น Professional Record', 'Convert to Professional Record')}</Btn>
        </Card>
      )}
      {cur === 'overview' && <Overview task={task} />}
      {cur === 'incoming' && <IncomingTab task={task} />}
      {cur === 'outgoing' && <OutgoingTab task={task} />}
      {cur === 'points' && <PointsTab task={task} />}
      {cur === 'execution' && <ExecutionTab task={task} />}
      {cur === 'errors' && <TaskErrors task={task} />}
      {cur === 'history' && <HistoryTab task={task} />}
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('ข้อมูลงาน', 'Task information')} footer={<Btn variant="primary" className="flex-1" onClick={saveEdit}>{t('บันทึก', 'Save')}</Btn>}>
        {edit && <TaskInfoForm value={edit} onChange={setEdit} />}
      </Sheet>
    </Page>
  );
}

function Overview({ task }: { task: Task }) {
  const { data, t, L, toast, go } = useApp();
  const s = useMemo(() => taskSummary(data, task), [data, task]);
  const ch = useMemo(() => chain(data, task, t('วิศวกร (ผม)', 'Engineer (me)')), [data, task, t]);
  const warns = useMemo(() => riskWarnings(data, task), [data, task]);
  const v = currentVersion(data, task.id);
  const pts = data.points.filter((p) => p.taskId === task.id).sort((a, b) => a.order - b.order);
  const copy = async (l: 'th' | 'en') => {
    const ok = await copyText(confirmationMessage(l, task, data.projects.find((p) => p.id === task.projectId), v, pts));
    toast(ok ? t('คัดลอกแล้ว ตรวจข้อความก่อนส่งทุกครั้ง', 'Copied. Review before sending.') : t('คัดลอกไม่ได้', 'Copy failed'), ok ? 'ok' : 'err');
  };
  return (
    <>
      <Card title={t('สถานะการตรวจสอบ', 'Verification status')}>
        <div className="grid grid-cols-3 gap-2 text-center">
          <button onClick={() => go(`/task/${task.id}?tab=incoming`)} className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">
            <div className="text-[12px] text-slate-500">{t('รับคำสั่ง', 'Incoming')}</div>
            <Badge status={s.incoming} />
            <div className="text-[11px] text-slate-500 mt-1">{s.incomingRounds} {t('รอบ', 'rounds')}</div>
          </button>
          <button onClick={() => task.mode === 'pro' && go(`/task/${task.id}?tab=outgoing`)} className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">
            <div className="text-[12px] text-slate-500">{t('ส่งต่อ', 'Outgoing')}</div>
            <Badge status={s.outgoing} />
            <div className="text-[11px] text-slate-500 mt-1">{s.relays.length} {t('ผู้รับ', 'recipients')}</div>
          </button>
          <button onClick={() => task.mode === 'pro' && go(`/task/${task.id}?tab=execution`)} className="rounded-xl bg-slate-100 dark:bg-white/5 p-2">
            <div className="text-[12px] text-slate-500">{t('งานจริง', 'Execution')}</div>
            <Badge status={s.execution} labels={{ ...EXEC_L, none: ['ยังไม่ตรวจ', 'Not checked'] }} />
          </button>
        </div>
        <p className="text-[13px]">
          {t('คำสั่งที่ยืนยันแล้ว: ', 'Confirmed requirement: ')}
          {s.confirmed ? <b>v{s.confirmed.no}</b> : <span className="text-amber-600">{t('ยังไม่มี', 'none yet')}</span>}
        </p>
      </Card>

      <Card title={t('ห่วงโซ่การสื่อสาร', 'Communication chain')}>
        <ol className="space-y-2">
          {ch.links.map((l, i) => (
            <li key={i} className={cx('flex items-center gap-2 rounded-xl px-3 py-2 text-[14px]', ch.firstBreak === l ? 'ring-2 ring-red-500' : 'bg-slate-50 dark:bg-white/5')}>
              <span className="truncate max-w-[30%]">{l.from}</span>
              <ArrowRight size={16} className="shrink-0 text-slate-400" />
              <span className="truncate flex-1 font-medium">{l.to}</span>
              <Badge status={l.status} />
            </li>
          ))}
        </ol>
        {ch.firstBreak ? (
          <p className="text-[13px] text-red-700 dark:text-red-400">
            {t('ข้อมูลเริ่มคลาดเคลื่อนที่: ', 'Information first breaks at: ')}
            <b>{ch.firstBreak.from} → {ch.firstBreak.to}</b>
            {ch.firstBreak.evidence && t(` (หลักฐาน: รอบที่ ${ch.firstBreak.evidence.no})`, ` (evidence: round ${ch.firstBreak.evidence.no})`)}
          </p>
        ) : (
          <p className="text-[13px] text-slate-500">{t('ยังไม่พบจุดที่คลาดเคลื่อนจากหลักฐานที่บันทึก', 'No break found in the recorded evidence.')}</p>
        )}
        {s.execution === 'mismatch' && !ch.firstBreak && (
          <p className="text-[13px] text-red-700 dark:text-red-400">{t('การสื่อสารผ่าน แต่ผลงานจริงไม่ตรง ยังไม่สรุปสาเหตุจนกว่าจะมีหลักฐาน', 'Communication passed but execution does not match. No root cause until there is evidence.')}</p>
        )}
      </Card>

      <Card title={t('จุดเสี่ยงที่ควร Clarify', 'Points to clarify')}>
        {warns.length ? <Warnings items={warns} /> : <Empty>{t('ไม่พบจุดเสี่ยงจากกฎพื้นฐาน', 'No basic-rule warnings.')}</Empty>}
        <p className="text-[11px] text-slate-500">{t('ตรวจด้วยกฎพื้นฐาน ระบบไม่แก้คำสั่งหรืออนุมัติงานแทนวิศวกร', 'Basic rule checks. The app never edits requirements or approves work for you.')}</p>
      </Card>

      <Card title={t('ข้อมูลงาน', 'Task information')}>
        <dl className="grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-[14px]">
          <dt className="text-slate-500">{t('ผู้สั่ง', 'Source')}</dt><dd>{task.sourceName || '—'}</dd>
          <dt className="text-slate-500">{t('ผู้รับผิดชอบ', 'Responsible')}</dt><dd>{task.responsible || '—'}</dd>
          <dt className="text-slate-500">{t('ตำแหน่ง', 'Location')}</dt><dd>{[task.building, task.floor, task.area, task.grid].filter(Boolean).join(' / ') || '—'}</dd>
          <dt className="text-slate-500">{t('วันที่', 'Dates')}</dt><dd>{task.instructionDate || '—'} → {task.requiredDate || '—'}</dd>
          <dt className="text-slate-500">{t('ความเสี่ยง', 'Risk')}</dt><dd>{L(RISK_L[task.risk])} · {L(PRIORITY_L[task.priority])}</dd>
          <dt className="text-slate-500">{t('แบบ', 'Drawing')}</dt><dd>{task.drawingNo ? `${task.drawingNo} ${task.drawingRev}` : '—'}</dd>
          <dt className="text-slate-500">BOQ / QT / PO</dt><dd>{[task.boqItem, task.quotation, task.poWo].filter(Boolean).join(' · ') || '—'}</dd>
          <dt className="text-slate-500">Next</dt><dd className="whitespace-pre-wrap">{task.nextAction || '—'}</dd>
        </dl>
        <Attachments ownerId={task.id} taskId={task.id} />
      </Card>

      <Card title={t('ข้อความยืนยันคำสั่ง', 'Confirmation message')}>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => copy('th')}><Copy size={18} />{t('คัดลอก ไทย', 'Copy Thai')}</Btn>
          <Btn onClick={() => copy('en')}><Copy size={18} />{t('คัดลอก อังกฤษ', 'Copy English')}</Btn>
        </div>
        <p className="text-[12px] text-slate-500">{t('แอปไม่ส่งข้อความเอง คัดลอกไปวางใน LINE/Email แล้วตรวจก่อนส่ง', 'The app sends nothing. Paste into LINE/email and review before sending.')}</p>
      </Card>

      <div className="grid grid-cols-2 gap-2">
        <Btn onClick={() => go(`/error/new?task=${task.id}&project=${task.projectId}`)}>{t('บันทึก Error / Near Miss', 'Log error / near miss')}</Btn>
        <Btn onClick={() => saveTask({ ...task, closed: !task.closed }).then(() => toast(task.closed ? t('เปิดงานอีกครั้ง', 'Reopened') : t('ปิดงานแล้ว', 'Closed')))}>
          {task.closed ? t('เปิดงานอีกครั้ง', 'Reopen') : t('ปิดงาน', 'Close task')}
        </Btn>
      </div>
    </>
  );
}
