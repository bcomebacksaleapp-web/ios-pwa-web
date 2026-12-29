import { useMemo, useState } from 'react';
import { Plus, Search } from 'lucide-react';
import { useApp } from '../app/ctx';
import { BUCKETS, withSummaries, type BucketKey } from '../app/buckets';
import type { TaskSummary } from '../logic/status';
import { EXEC_L, RISK_L } from '../labels';
import type { Task } from '../types';
import { Badge, Btn, Card, Chip, cx, Empty, Input, Page, RowLink } from '../ui/kit';

export function TaskRow({ t, s }: { t: Task; s: TaskSummary }) {
  const { go, data, t: tr, L } = useApp();
  const p = data.projects.find((x) => x.id === t.projectId);
  return (
    <RowLink onClick={() => go(`/task/${t.id}`)}>
      <div className="flex items-center gap-2">
        <span className="font-medium text-[15px] truncate">{t.title || tr('(ไม่มีชื่องาน)', '(untitled)')}</span>
        {(t.risk === 'high' || t.risk === 'critical') && <Chip tone="red">{L(RISK_L[t.risk])}</Chip>}
        {t.mode === 'quick' && <Chip tone="gray">Quick</Chip>}
      </div>
      <div className="text-[12px] text-slate-500 truncate">
        {t.recordNo} · {p?.code || p?.name || '—'} {t.sourceName && `· ${t.sourceName}`}
      </div>
      <div className="mt-1 flex flex-wrap gap-1 text-[11px]">
        <span className="text-slate-500">{tr('รับ', 'In')}</span>
        <Badge status={s.incoming} />
        {s.outgoing !== 'none' && (
          <>
            <span className="text-slate-500 ml-1">{tr('ส่งต่อ', 'Out')}</span>
            <Badge status={s.outgoing} />
          </>
        )}
        {s.execution !== 'none' && (
          <>
            <span className="text-slate-500 ml-1">{tr('งานจริง', 'Exec')}</span>
            <Badge status={s.execution} labels={EXEC_L} />
          </>
        )}
      </div>
    </RowLink>
  );
}

export default function Verification({ filter }: { filter: string }) {
  const { data: all, real, t, L, go } = useApp();
  const [q, setQ] = useState('');
  const [proj, setProj] = useState('');
  const data = all.projects.find((p) => p.id === proj)?.demo ? all : real;
  const f = (BUCKETS.some((b) => b.key === filter) ? filter : 'all') as BucketKey;
  const rows = useMemo(() => withSummaries(data), [data]);
  const list = useMemo(() => {
    const b = BUCKETS.find((x) => x.key === f);
    const qq = q.trim().toLowerCase();
    return rows.filter(
      (r) =>
        (f === 'all' ? !r.t.closed : b!.test(r.t, r.s)) &&
        (!proj || r.t.projectId === proj) &&
        (!qq ||
          [r.t.title, r.t.recordNo, r.t.sourceName, r.t.original.text, r.t.received.understood, r.t.area, r.t.drawingNo]
            .join(' ')
            .toLowerCase()
            .includes(qq)),
    );
  }, [rows, f, q, proj]);

  return (
    <Page
      title={t('ตรวจสอบการสื่อสาร', 'Verification')}
      right={
        <Btn variant="ghost" onClick={() => go(`/task/new${proj ? '?project=' + proj : ''}`)} className="px-2">
          <Plus size={20} /> {t('บันทึกเต็ม', 'Full record')}
        </Btn>
      }
    >
      <div className="flex gap-2 overflow-x-auto -mx-4 px-4 pb-1 no-scrollbar">
        {[{ key: 'all' as BucketKey, label: ['ทั้งหมดที่เปิดอยู่', 'All open'] as [string, string] }, ...BUCKETS].map((b) => (
          <button
            key={b.key}
            onClick={() => go(`/verify?f=${b.key}`)}
            className={cx('shrink-0 min-h-9 rounded-full px-3 text-[13px] font-medium', f === b.key ? 'bg-blue-600 text-white' : 'bg-white dark:bg-[#1c1c1e] text-slate-700 dark:text-slate-200')}
          >
            {L(b.label)}
          </button>
        ))}
      </div>
      <div className="flex gap-2">
        <div className="relative flex-1">
          <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('ค้นหา เลขที่ ชื่องาน ผู้สั่ง ข้อความ…', 'Search no., title, giver, text…')} className="pl-9" />
        </div>
        <select value={proj} onChange={(e) => setProj(e.target.value)} className="w-32 rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 px-2 min-h-11">
          <option value="">{t('ทุกโครงการ', 'All projects')}</option>
          {all.projects.map((p) => (
            <option key={p.id} value={p.id}>
              {p.demo ? 'DEMO' : p.code || p.name}
            </option>
          ))}
        </select>
      </div>
      <Card>
        {list.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {list.map((r) => (
              <TaskRow key={r.t.id} t={r.t} s={r.s} />
            ))}
          </div>
        ) : (
          <Empty>{t('ไม่มีรายการในกลุ่มนี้', 'Nothing in this group.')}</Empty>
        )}
      </Card>
      <Btn className="w-full" onClick={() => go('/errors')}>
        {t('ดู Error Log / Near Miss', 'Open Error Log / Near Miss')}
      </Btn>
    </Page>
  );
}
