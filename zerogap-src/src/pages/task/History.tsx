import { useEffect, useState } from 'react';
import { useApp } from '../../app/ctx';
import { auditOf } from '../../repo';
import type { AuditLog, Task } from '../../types';
import { Card, Empty, fmtDateTime } from '../../ui/kit';

/** Audit trail: every create, change, append and supersede for this record, newest first. */
export default function HistoryTab({ task }: { task: Task }) {
  const { data, t, lang } = useApp();
  const [rows, setRows] = useState<AuditLog[] | null>(null);
  useEffect(() => {
    auditOf(task.id).then(setRows);
  }, [task.id, data]);
  return (
    <Card title={t('ประวัติการเปลี่ยนแปลง (Audit Trail)', 'Audit trail')}>
      {!rows ? (
        <Empty>…</Empty>
      ) : rows.length ? (
        <ol className="space-y-2">
          {rows.map((r) => (
            <li key={r.id} className="text-[13px] border-l-2 border-slate-200 dark:border-white/10 pl-3">
              <div className="text-slate-500 text-[12px]">{fmtDateTime(r.at, lang)} · {r.entity} · {r.action}</div>
              <div>{r.summary}</div>
            </li>
          ))}
        </ol>
      ) : (
        <Empty>{t('ยังไม่มีประวัติ', 'No history yet.')}</Empty>
      )}
      <p className="text-[11px] text-slate-500">{t('รอบการทวนและ Requirement Version เก็บแบบเพิ่มต่อท้ายเท่านั้น ไม่มีการเขียนทับ', 'Read-back rounds and requirement versions are append-only; nothing is overwritten.')}</p>
    </Card>
  );
}
