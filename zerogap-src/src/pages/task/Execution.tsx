import { useMemo, useState } from 'react';
import { Plus } from 'lucide-react';
import { useApp } from '../../app/ctx';
import { blankExecution, saveExecution } from '../../repo';
import { executionBlock, sameValue } from '../../logic/checks';
import { currentVersion, taskVersions } from '../../logic/status';
import { EXEC_L } from '../../labels';
import type { Execution, Task, VStatus } from '../../types';
import { Attachments } from '../../ui/Attachments';
import { Badge, Btn, Card, cx, Empty, Field, Input, RowLink, Sheet, StatusPicker, TextArea } from '../../ui/kit';
import { guardMsg } from './shared';

function ExecSheet({ e, task, onClose }: { e: Execution; task: Task; onClose: () => void }) {
  const { data, t, L, lang, toast } = useApp();
  const [f, setF] = useState(e);
  const set = <K extends keyof Execution>(k: K, v: Execution[K]) => setF({ ...f, [k]: v });
  const block = executionBlock(data, task, f.status);
  const save = async () => {
    try {
      await saveExecution(f);
      toast(t('บันทึกแล้ว', 'Saved'));
      onClose();
    } catch (err) {
      toast(guardMsg(err, lang), 'err');
    }
  };
  const fields: [keyof Execution, string, string][] = [
    ['method', 'วิธีทำงานจริง', 'Actual work method'], ['material', 'วัสดุจริง', 'Actual material'], ['quantity', 'จำนวนจริง', 'Actual quantity'],
    ['dimension', 'ขนาดจริง', 'Actual dimension'], ['location', 'ตำแหน่งจริง', 'Actual location'], ['equipment', 'เครื่องจักร/อุปกรณ์จริง', 'Actual equipment'],
    ['period', 'ช่วงเวลาทำงานจริง', 'Actual working period'],
  ];
  return (
    <Sheet open onClose={onClose} title={t('บันทึกงานจริง', 'Execution record')} footer={<Btn variant="primary" className="flex-1" disabled={!!block} onClick={save}>{t('บันทึก', 'Save')}</Btn>}>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('วันที่', 'Date')}><Input type="date" value={f.date} onChange={(ev) => set('date', ev.target.value)} /></Field>
        <Field label={t('ผู้รับผิดชอบ', 'Responsible')}><Input value={f.responsible} onChange={(ev) => set('responsible', ev.target.value)} /></Field>
      </div>
      {fields.map(([k, th, en]) => (
        <Field key={k} label={L([th, en])}><Input value={f[k] as string} onChange={(ev) => set(k, ev.target.value as never)} /></Field>
      ))}
      <Field label={t('ผลงานจริง', 'Actual result')}><TextArea value={f.result} onChange={(v) => set('result', v)} rows={2} /></Field>
      <Field label={t('หลักฐานการวัด', 'Measurement evidence')}><Input value={f.measurement} onChange={(ev) => set('measurement', ev.target.value)} /></Field>
      <Field label="Remark"><TextArea value={f.remark} onChange={(v) => set('remark', v)} rows={1} /></Field>
      <Field label={t('รูปหน้างาน', 'Site photos')}><Attachments ownerId={f.id} taskId={task.id} /></Field>
      <div>
        <span className="block text-[13px] font-medium text-slate-600 dark:text-slate-300 mb-1">{t('ผลการตรวจงานจริง', 'Execution status')}</span>
        <StatusPicker<VStatus> value={f.status} onChange={(v) => set('status', v)} options={['matched', 'mismatch', 'partial', 'pending']} labels={EXEC_L} />
      </div>
      {block && <p className="rounded-xl bg-red-100 dark:bg-red-900/40 text-red-800 dark:text-red-300 px-3 py-2 text-[13px]">{L([block.th, block.en])}</p>}
    </Sheet>
  );
}

export default function ExecutionTab({ task }: { task: Task }) {
  const { data, t, go } = useApp();
  const list = useMemo(() => data.executions.filter((e) => e.taskId === task.id).sort((a, b) => b.createdAt - a.createdAt), [data, task.id]);
  const cur = currentVersion(data, task.id);
  const versions = taskVersions(data, task.id);
  const latest = list[0];
  const pts = data.points.filter((p) => p.taskId === task.id && p.status !== 'na').sort((a, b) => a.order - b.order);
  const [open, setOpen] = useState<Execution | null>(null);
  const pairs: [string, string, string][] = cur && latest
    ? [
        [t('ขอบเขต / ผลงาน', 'Scope / result'), cur.scope, latest.result],
        ['Spec / ' + t('วัสดุ', 'material'), cur.spec, latest.material],
        [t('จำนวน', 'Quantity'), cur.quantity, latest.quantity],
        [t('ตำแหน่ง', 'Location'), cur.location, latest.location],
        [t('กำหนดเวลา / ช่วงที่ทำจริง', 'Schedule / actual period'), cur.schedule, latest.period],
        [t('ข้อจำกัด / วิธีทำจริง', 'Constraints / actual method'), cur.constraints, latest.method],
      ]
    : [];
  return (
    <>
      <Card title={t('เทียบ คำสั่งที่ยืนยัน กับ ผลงานจริง', 'Confirmed requirement vs actual result')}>
        {!cur ? (
          <Empty>{t('ยังไม่มีคำสั่งที่ยืนยัน', 'No confirmed requirement yet.')}</Empty>
        ) : !latest ? (
          <Empty>{t('ยังไม่มีบันทึกงานจริง', 'No execution record yet.')}</Empty>
        ) : (
          <div className="-mx-4 overflow-x-auto">
            <table className="w-full min-w-[480px] text-[13px]">
              <thead className="text-left text-slate-500"><tr><th className="px-4 py-1 w-1/4"></th><th className="py-1">{t(`ยืนยัน v${cur.no}`, `Confirmed v${cur.no}`)}</th><th className="py-1 pr-4">{t('จริง', 'Actual')}</th></tr></thead>
              <tbody>
                {pairs.filter(([, a, b]) => a || b).map(([k, a, b]) => (
                  <tr key={k} className="border-t border-black/5 dark:border-white/10 align-top">
                    <td className="px-4 py-2 text-slate-500">{k}</td><td className="py-2 whitespace-pre-wrap">{a || '—'}</td><td className="py-2 pr-4 whitespace-pre-wrap">{b || '—'}</td>
                  </tr>
                ))}
                {pts.map((p) => (
                  <tr key={p.id} className="border-t border-black/5 dark:border-white/10 align-top">
                    <td className="px-4 py-2 text-slate-500">{p.name}</td>
                    <td className="py-2">{p.confirmed || '—'}</td>
                    <td className={cx('py-2 pr-4', p.actual && p.confirmed && !sameValue(p.actual, p.confirmed) && 'text-red-600 font-semibold')}>{p.actual || '—'}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        {pts.length > 0 && <Btn onClick={() => go(`/task/${task.id}?tab=points`)}>{t('ใส่ค่าจริงใน Critical Points', 'Enter actual values in Critical Points')}</Btn>}
      </Card>
      <Card title={t('บันทึกงานจริง', 'Execution records')}>
        {list.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {list.map((e) => (
              <RowLink key={e.id} onClick={() => setOpen(e)} right={<Badge status={e.status} labels={EXEC_L} />}>
                <div className="text-[15px]">{e.date} {e.responsible && `· ${e.responsible}`}</div>
                <div className="text-[12px] text-slate-500 truncate">{e.result || e.method || '—'} {e.versionId && `· v${versions.find((v) => v.id === e.versionId)?.no ?? '?'}`}</div>
              </RowLink>
            ))}
          </div>
        ) : (
          <Empty>{t('ยังไม่มี', 'None yet.')}</Empty>
        )}
        <Btn variant="primary" onClick={() => setOpen(blankExecution(task.id, cur?.id ?? null))}><Plus size={18} />{t('บันทึกงานจริง', 'Record execution')}</Btn>
      </Card>
      {open && <ExecSheet e={open} task={task} onClose={() => setOpen(null)} />}
    </>
  );
}
