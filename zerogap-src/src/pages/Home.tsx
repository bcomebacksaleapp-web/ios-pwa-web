import { useMemo } from 'react';
import { AlertOctagon, ChevronRight, Settings as Gear } from 'lucide-react';
import { DEMO_SCENARIOS } from '../demo';
import { useApp } from '../app/ctx';
import { BUCKETS, withSummaries } from '../app/buckets';
import { computeKPIs } from '../logic/kpi';
import { ERRCAT_L } from '../labels';
import { Btn, Card, cx, Empty, Page, RowLink, TONE } from '../ui/kit';
import { TaskRow } from './Verification';

export default function Home() {
  const { data: all, real: data, t, L, go } = useApp();
  const hasDemo = all.projects.some((p) => p.demo);
  const rows = useMemo(() => withSummaries(data), [data]);
  const counts = useMemo(() => BUCKETS.filter((b) => b.key !== 'closed').map((b) => ({ b, n: rows.filter((r) => b.test(r.t, r.s)).length })), [rows]);
  const k = useMemo(() => computeKPIs(data), [data]);
  const openErrors = data.errors.filter((e) => e.resolution !== 'closed').sort((a, b) => b.createdAt - a.createdAt);
  const recent = rows.filter((r) => !r.t.closed).slice(0, 5);
  const tone = (key: string, n: number) => (n === 0 ? 'gray' : key === 'mismatch' ? 'red' : key === 'today' ? 'blue' : 'amber');

  return (
    <Page
      title="ZeroGap"
      right={
        <button onClick={() => go('/settings')} className="h-11 w-11 flex items-center justify-center text-slate-600 dark:text-slate-300" aria-label={t('ตั้งค่า', 'Settings')}>
          <Gear size={22} />
        </button>
      }
    >
      <p className="text-[13px] text-slate-500 -mt-1">Receive accurately · Communicate precisely · Verify objectively</p>

      {!data.projects.length && (
        <Card>
          <p className="text-[15px]">{t('เริ่มจากสร้างโครงการแรก (Project Master) เพื่อไม่ต้องกรอกข้อมูลโครงการซ้ำทุกครั้ง หรือกดจดคำสั่งเร็วได้เลย', 'Start by creating a project (Project Master) so you never re-type project data, or jump straight into Quick Capture.')}</p>
          <div className="flex gap-2">
            <Btn variant="primary" onClick={() => go('/projects?new=1')}>{t('สร้างโครงการ', 'New project')}</Btn>
            <Btn onClick={() => go('/capture')}>{t('จดคำสั่งเร็ว', 'Quick capture')}</Btn>
          </div>
        </Card>
      )}

      <button onClick={() => go('/demo')} className="w-full text-left rounded-2xl bg-blue-600 text-white shadow-sm p-4 active:scale-[0.99]">
        <span className="block font-semibold text-[16px]">{t('ตัวอย่างสถานการณ์: การเคลียร์แบบ Shop Drawing / Drawing', 'Demo: clearing shop drawings and drawings')}</span>
        <span className="block text-[13px] opacity-90">{hasDemo ? t(`เปิดดูตัวอย่าง ${DEMO_SCENARIOS.length} สถานการณ์ (แยกจากข้อมูลจริง)`, `Open the ${DEMO_SCENARIOS.length} sample situations (kept apart from your data)`) : t('ดูว่าแต่ละสถานการณ์ การสั่งและทวนคำสั่งเป็นอย่างไร', 'See how each instruction situation plays out')}</span>
      </button>

      <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
        {counts.map(({ b, n }) => (
          <button key={b.key} onClick={() => go(`/verify?f=${b.key}`)} className="text-left rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm p-3 min-h-20 active:scale-[0.98]">
            <span className={cx('inline-flex min-w-9 justify-center rounded-full px-2 py-0.5 text-[20px] font-bold', TONE[tone(b.key, n)])}>{n}</span>
            <span className="block mt-1 text-[13px] leading-tight text-slate-600 dark:text-slate-300">{L(b.label)}</span>
          </button>
        ))}
        <button onClick={() => go('/errors')} className="text-left rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm p-3 min-h-20 active:scale-[0.98]">
          <span className={cx('inline-flex min-w-9 justify-center rounded-full px-2 py-0.5 text-[20px] font-bold', TONE[openErrors.length ? 'red' : 'gray'])}>{openErrors.length}</span>
          <span className="block mt-1 text-[13px] leading-tight text-slate-600 dark:text-slate-300">{t('Error / Near Miss ที่ยังเปิด', 'Open errors / near misses')}</span>
        </button>
      </div>

      <Card title={t('ความคืบหน้าการแก้ไขป้องกัน', 'Improvement progress')}>
        {k.correctiveCompletion.den ? (
          <div>
            <div className="flex justify-between text-[14px]">
              <span>{t('Corrective Action ที่ปิดแล้ว', 'Corrective actions closed')}</span>
              <b>{k.correctiveCompletion.num} / {k.correctiveCompletion.den}</b>
            </div>
            <div className="mt-2 h-2.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden">
              <div className="h-full bg-green-500" style={{ width: `${k.correctiveCompletion.pct ?? 0}%` }} />
            </div>
          </div>
        ) : (
          <Empty>{t('ยังไม่มี Corrective Action ที่บันทึกไว้', 'No corrective actions recorded yet.')}</Empty>
        )}
      </Card>

      <Card title={t('Error ล่าสุด', 'Recent errors')} right={<button className="text-blue-600 text-[14px]" onClick={() => go('/errors')}>{t('ทั้งหมด', 'All')}</button>}>
        {openErrors.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {openErrors.slice(0, 3).map((e) => (
              <RowLink key={e.id} onClick={() => go(`/error/${e.id}`)}>
                <div className="flex items-center gap-2 text-[15px]">
                  <AlertOctagon size={16} className={e.kind === 'actual' ? 'text-red-600' : 'text-amber-500'} />
                  <span className="truncate">{L(ERRCAT_L[e.category])}</span>
                </div>
                <div className="text-[12px] text-slate-500 truncate">{e.detectedAt} · {e.description || e.actual}</div>
              </RowLink>
            ))}
          </div>
        ) : (
          <Empty>{t('ไม่มี Error ที่ยังเปิดอยู่', 'No open errors.')}</Empty>
        )}
      </Card>

      <Card title={t('งานที่แก้ไขล่าสุด', 'Recently updated')} right={<button className="text-blue-600 text-[14px] inline-flex items-center" onClick={() => go('/verify')}>{t('ทั้งหมด', 'All')}<ChevronRight size={16} /></button>}>
        {recent.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {recent.map((r) => (
              <TaskRow key={r.t.id} t={r.t} s={r.s} />
            ))}
          </div>
        ) : (
          <Empty>{t('ยังไม่มีบันทึก กดปุ่ม + เพื่อจดคำสั่งแรก', 'No records yet. Tap + to capture the first instruction.')}</Empty>
        )}
      </Card>
      <p className="text-[12px] text-slate-500 text-center pb-2">
        {t('ข้อมูลเก็บในเครื่องนี้เท่านั้น ควรสำรองข้อมูลเป็นประจำที่หน้า ตั้งค่า', 'Data is stored on this device only. Back it up regularly from Settings.')}
      </p>
    </Page>
  );
}
