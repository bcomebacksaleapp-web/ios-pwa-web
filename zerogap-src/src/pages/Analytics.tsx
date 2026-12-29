import { useMemo, useState } from 'react';
import { useApp } from '../app/ctx';
import { computeKPIs, countBy, filterErrors, filterTasks, MIN_SAMPLE, weeklyFirstPass, type Filter, type Ratio } from '../logic/kpi';
import { incomingRounds, summarize } from '../logic/status';
import { CATEGORY_L, ERRCAT_L, RISK_L, STAGE_L } from '../labels';
import type { Category, Risk } from '../types';
import { Card, cx, Empty, fmtMoney, Page, Select } from '../ui/kit';

function Tile({ label, r }: { label: string; r: Ratio }) {
  const { t } = useApp();
  return (
    <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm p-3">
      <div className="text-[12px] text-slate-500 leading-tight min-h-8">{label}</div>
      <div className={cx('text-[24px] font-bold', r.pct === null && 'text-slate-400')}>{r.pct === null ? '—' : `${Math.round(r.pct)}%`}</div>
      <div className="text-[11px] text-slate-500">
        {r.num}/{r.den} {r.pending ? `· ${t('รอ', 'pending')} ${r.pending}` : ''}
      </div>
      {r.insufficient && <div className="text-[11px] text-amber-600">{t(`ข้อมูลไม่พอ (ต้องมี ≥${MIN_SAMPLE})`, `Insufficient data (need ≥${MIN_SAMPLE})`)}</div>}
    </div>
  );
}

function Bars({ rows, max, suffix = '', tone = 'bg-blue-500' }: { rows: { label: string; value: number; note?: string }[]; max?: number; suffix?: string; tone?: string }) {
  const m = max ?? Math.max(1, ...rows.map((r) => r.value));
  return (
    <div className="space-y-1.5">
      {rows.map((r, i) => (
        <div key={i} className="text-[12px]">
          <div className="flex justify-between gap-2"><span className="truncate">{r.label}</span><span className="text-slate-500 shrink-0">{r.note ?? `${Math.round(r.value)}${suffix}`}</span></div>
          <div className="h-2.5 rounded-full bg-slate-200 dark:bg-white/10 overflow-hidden"><div className={cx('h-full rounded-full', tone)} style={{ width: `${(r.value / m) * 100}%` }} /></div>
        </div>
      ))}
    </div>
  );
}

const RANGES: [string, string, string, number][] = [
  ['30', '30 วัน', '30 days', 30], ['90', '90 วัน', '90 days', 90], ['365', '1 ปี', '1 year', 365], ['all', 'ทั้งหมด', 'All', 0],
];

export default function Analytics() {
  const { data: all, real, t, L, lang } = useApp();
  const [projectId, setProject] = useState('');
  const data = all.projects.find((p) => p.id === projectId)?.demo ? all : real;
  const [category, setCategory] = useState<Category | ''>('');
  const [risk, setRisk] = useState<Risk | ''>('');
  const [range, setRange] = useState('90');
  const days = RANGES.find((r) => r[0] === range)?.[3] ?? 0;
  const f: Filter = useMemo(() => ({ projectId, category, risk, from: days ? Date.now() - days * 86400000 : undefined }), [projectId, category, risk, days]);
  const k = useMemo(() => computeKPIs(data, f), [data, f]);
  const tasks = useMemo(() => filterTasks(data, f), [data, f]);
  const errors = useMemo(() => filterErrors(data, f, tasks).filter((e) => e.origin !== 'client_change'), [data, f, tasks]);
  const weekly = useMemo(() => weeklyFirstPass(data, f), [data, f]);
  const pareto = useMemo(() => countBy(errors, (e) => e.category), [errors]);
  const stages = useMemo(() => countBy(errors, (e) => e.stage), [errors]);
  const byRounds = useMemo(() => {
    const g: Record<string, { n: number; ok: number }> = { '1': { n: 0, ok: 0 }, '2': { n: 0, ok: 0 }, '3+': { n: 0, ok: 0 } };
    for (const tk of tasks) {
      const s = summarize(incomingRounds(data, tk.id));
      if (!s.decided) continue;
      const key = s.count >= 3 ? '3+' : String(s.count);
      g[key].n++;
      if (s.finalDecided === 'matched') g[key].ok++;
    }
    return g;
  }, [data, tasks]);
  let cum = 0;
  const total = pareto.reduce((s, x) => s + x.n, 0);

  return (
    <Page title={t('วิเคราะห์เพื่อพัฒนา', 'Improvement analytics')}>
      <p className="text-[12px] text-slate-500 -mt-1">{t('ใช้พัฒนาวิธีทำงาน ไม่ใช่ประเมินหรือลงโทษบุคคล คำนวณจากรายการที่ตรวจสอบแล้วเท่านั้น รายการที่รอยืนยันแสดงแยก ข้อมูลตัวอย่างไม่ถูกนับ เว้นแต่เลือกโครงการ DEMO', 'For improving how you work, not for judging people. Only verified records count; pending is shown apart. Demo data is left out unless you pick the DEMO project.')}</p>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <select value={projectId} onChange={(e) => setProject(e.target.value)} className="rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 px-2 min-h-11">
          <option value="">{t('ทุกโครงการ', 'All projects')}</option>
          {all.projects.map((p) => <option key={p.id} value={p.id}>{p.demo ? t('DEMO (ตัวอย่าง)', 'DEMO (sample)') : p.code || p.name}</option>)}
        </select>
        <Select value={category} onChange={setCategory} options={CATEGORY_L} L={L} empty={t('ทุกหมวดงาน', 'All categories')} />
        <Select value={risk} onChange={setRisk} options={RISK_L} L={L} empty={t('ทุกระดับเสี่ยง', 'All risk levels')} />
        <Select value={range} onChange={setRange} options={RANGES.map(([k2, th, en]) => [k2, lang === 'th' ? th : en] as [string, string])} L={L} />
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm p-3">
          <div className="text-[12px] text-slate-500 min-h-8">{t('คำสั่งทั้งหมด', 'Total instructions')}</div>
          <div className="text-[24px] font-bold">{k.totalInstructions}</div>
        </div>
        <Tile label={t('รับคำสั่งถูกตั้งแต่รอบแรก', 'Incoming first-pass accuracy')} r={k.incomingFirstPass} />
        <Tile label={t('รับคำสั่งตรงกันในรอบสุดท้าย', 'Incoming final confirmation')} r={k.incomingFinal} />
        <div className="rounded-2xl bg-white dark:bg-[#1c1c1e] shadow-sm p-3">
          <div className="text-[12px] text-slate-500 min-h-8">{t('จำนวนรอบทวนเฉลี่ย', 'Avg read-back rounds')}</div>
          <div className="text-[24px] font-bold">{k.avgRounds === null ? '—' : k.avgRounds.toFixed(1)}</div>
          <div className="text-[11px] text-slate-500">n={k.avgRoundsSample}</div>
        </div>
        <Tile label={t('ส่งต่อถูกตั้งแต่รอบแรก', 'Outgoing first-pass accuracy')} r={k.outgoingFirstPass} />
        <Tile label={t('ส่งต่อตรงกันล่าสุด', 'Outgoing final accuracy')} r={k.outgoingFinal} />
        <Tile label={t('งานจริงตรงคำสั่ง', 'Execution accuracy')} r={k.execution} />
        <Tile label={t('ตรวจพบก่อนลงมือทำ', 'Errors caught before execution')} r={k.detectedBeforeExecution} />
        <Tile label={t('Error ซ้ำหมวดเดิม', 'Repeated error rate')} r={k.repeatedErrorRate} />
        <Tile label={t('ปิด Corrective Action แล้ว', 'Corrective actions completed')} r={k.correctiveCompletion} />
      </div>

      <Card title={t('ต้นทุนคุณภาพต่ำ (บาท)', 'Cost of poor quality (THB)')}>
        <dl className="grid grid-cols-[1fr_auto] gap-y-1 text-[14px]">
          <dt>{t('ต้นทุนจริงที่ตรวจสอบแล้ว (Verified COPQ)', 'Verified actual cost (COPQ)')}</dt><dd className="font-bold text-right">{fmtMoney(k.verifiedCOPQ)}</dd>
          <dt className="text-slate-500">{t('ผลกระทบที่ประเมินไว้', 'Estimated impact')}</dt><dd className="text-right text-slate-500">{fmtMoney(k.estimatedImpact)}</dd>
          <dt className="text-slate-500">{t('ที่อาจหลีกเลี่ยงได้จาก Near Miss (ไม่ใช่เงินที่ประหยัดจริง)', 'Potential avoided by near misses (not real savings)')}</dt><dd className="text-right text-slate-500">{fmtMoney(k.potentialAvoided)}</dd>
        </dl>
        <p className="text-[12px] text-slate-500">{t(`เกิดจริง ${k.errorsActual} · Near Miss ${k.nearMisses} · ลูกค้าเปลี่ยนคำสั่ง ${k.clientChanges} (ไม่นับเป็นความผิดพลาดของวิศวกร)`, `Actual ${k.errorsActual} · near miss ${k.nearMisses} · client changes ${k.clientChanges} (not engineer errors)`)}</p>
      </Card>

      <Card title={t('แนวโน้มความถูกต้องรอบแรก (รายสัปดาห์)', 'First-pass accuracy trend (weekly)')}>
        {weekly.some((w) => w.r.den) ? (
          <div className="flex items-end gap-1.5 h-36">
            {weekly.map((w) => (
              <div key={w.start} className="flex-1 flex flex-col items-center justify-end h-full">
                <span className="text-[10px] text-slate-500">{w.r.pct === null ? '' : Math.round(w.r.pct) + '%'}</span>
                <div className={cx('w-full rounded-t-md', w.r.pct === null ? 'bg-slate-200 dark:bg-white/10' : 'bg-green-500')} style={{ height: `${w.r.pct === null ? 4 : Math.max(4, w.r.pct)}%` }} />
                <span className="text-[9px] text-slate-500 mt-0.5">{new Date(w.start).getDate()}/{new Date(w.start).getMonth() + 1}</span>
                <span className="text-[9px] text-slate-400">n{w.r.den}</span>
              </div>
            ))}
          </div>
        ) : (
          <Empty>{t('ข้อมูลไม่พอ', 'Insufficient data')}</Empty>
        )}
      </Card>

      <Card title={t('รับคำสั่ง vs ส่งต่อคำสั่ง (ตรงกันล่าสุด)', 'Incoming vs outgoing (final)')}>
        {k.incomingFinal.den || k.outgoingFinal.den ? (
          <Bars max={100} suffix="%" rows={[
            { label: t('รับคำสั่ง', 'Incoming'), value: k.incomingFinal.pct ?? 0, note: k.incomingFinal.pct === null ? '—' : `${Math.round(k.incomingFinal.pct)}% (n=${k.incomingFinal.den})` },
            { label: t('ส่งต่อคำสั่ง', 'Outgoing'), value: k.outgoingFinal.pct ?? 0, note: k.outgoingFinal.pct === null ? '—' : `${Math.round(k.outgoingFinal.pct)}% (n=${k.outgoingFinal.den})` },
          ]} />
        ) : <Empty>{t('ข้อมูลไม่พอ', 'Insufficient data')}</Empty>}
      </Card>

      <Card title={t('Pareto ประเภท Error', 'Error Pareto')}>
        {pareto.length ? (
          <Bars tone="bg-red-500" rows={pareto.map((p) => { cum += p.n; return { label: L(ERRCAT_L[p.key as keyof typeof ERRCAT_L]), value: p.n, note: `${p.n} · ${t('สะสม', 'cum.')} ${Math.round((cum / total) * 100)}%` }; })} />
        ) : <Empty>{t('ยังไม่มี Error', 'No errors logged')}</Empty>}
      </Card>

      <Card title={t('ขั้นตอนที่เกิด Error', 'Error stage distribution')}>
        {stages.length ? <Bars tone="bg-amber-500" rows={stages.map((s) => ({ label: L(STAGE_L[s.key as keyof typeof STAGE_L]), value: s.n }))} /> : <Empty>{t('ยังไม่มี Error', 'No errors logged')}</Empty>}
      </Card>

      <Card title={t('จำนวนรอบทวน vs ความถูกต้องสุดท้าย', 'Read-back rounds vs final accuracy')}>
        {Object.values(byRounds).some((g) => g.n) ? (
          <Bars max={100} suffix="%" tone="bg-blue-500" rows={Object.entries(byRounds).map(([key, g]) => ({ label: t(`${key} รอบ`, `${key} round(s)`), value: g.n ? (g.ok / g.n) * 100 : 0, note: g.n ? `${Math.round((g.ok / g.n) * 100)}% (n=${g.n})` : '—' }))} />
        ) : <Empty>{t('ข้อมูลไม่พอ', 'Insufficient data')}</Empty>}
      </Card>
      <p className="text-[11px] text-slate-500 text-center">{t('Phase 3 จะเพิ่ม Error Pattern, Before/After และ PDCA', 'Phase 3 adds error patterns, before/after and PDCA.')}</p>
    </Page>
  );
}
