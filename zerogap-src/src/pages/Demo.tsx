import { useMemo, useState } from 'react';
import { ChevronRight, Play, Trash2 } from 'lucide-react';
import { useApp } from '../app/ctx';
import { DEMO_PREFIX, DEMO_SCENARIOS, loadDemo, removeDemo } from '../demo';
import { taskSummary } from '../logic/status';
import { EXEC_L } from '../labels';
import { Badge, Btn, Card, Chip, Page } from '../ui/kit';

export default function Demo() {
  const { data, t, L, go, toast } = useApp();
  const [busy, setBusy] = useState(false);
  const demoProject = data.projects.find((p) => p.demo);
  const byKey = useMemo(() => {
    const out: Record<string, string> = {};
    if (!demoProject) return out;
    const tasks = data.tasks.filter((x) => x.projectId === demoProject.id);
    for (const [k, pre] of Object.entries(DEMO_PREFIX)) {
      const tk = tasks.find((x) => x.title.startsWith(pre));
      if (tk) out[k] = tk.id;
    }
    return out;
  }, [data, demoProject]);

  const run = async (fn: () => Promise<void>) => {
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Page title={t('ตัวอย่าง: การเคลียร์แบบ', 'Demo: clearing drawings')} back="/">
      <Card>
        <p className="text-[14px]">
          {t(
            `ตัวอย่าง ${DEMO_SCENARIOS.length} สถานการณ์ของการรับ Comment แบบ ทวนกลับ ยืนยัน และส่งต่อให้โรงงานผลิตหรือผู้รับเหมา ข้อมูลอยู่ในโครงการ DEMO แยกจากงานจริง ไม่ถูกนับใน Dashboard และลบออกได้ในแตะเดียว`,
            `${DEMO_SCENARIOS.length} sample situations of taking shop-drawing comments, reading back, confirming and relaying to fabricators or subcontractors. They live in a separate DEMO project, stay out of dashboards and can be removed in one tap.`,
          )}
        </p>
        <div className="grid grid-cols-2 gap-2">
          <Btn variant="primary" disabled={busy} onClick={() => run(async () => { await loadDemo(); toast(t('โหลดตัวอย่างแล้ว', 'Demo loaded')); })}>
            <Play size={18} />{demoProject ? t('โหลดใหม่', 'Reload') : t('โหลดตัวอย่าง', 'Load demo')}
          </Btn>
          <Btn variant="danger" disabled={busy || !demoProject} onClick={() => run(async () => { if (!window.confirm(t('ลบข้อมูลตัวอย่างทั้งหมด? ข้อมูลจริงไม่ถูกแตะ', 'Remove all demo data? Your real records are not touched.'))) return; await removeDemo(); toast(t('ลบตัวอย่างแล้ว', 'Demo removed')); })}>
            <Trash2 size={18} />{t('ลบตัวอย่าง', 'Remove demo')}
          </Btn>
        </div>
        {demoProject && (
          <Btn onClick={() => go(`/analytics`)}>{t('ดู Analytics ของตัวอย่าง (เลือกโครงการ DEMO)', 'Demo analytics (pick the DEMO project)')}</Btn>
        )}
      </Card>

      {DEMO_SCENARIOS.map((s, i) => {
        const id = byKey[s.key];
        const task = id ? data.tasks.find((x) => x.id === id) : undefined;
        const sum = task ? taskSummary(data, task) : null;
        return (
          <Card key={s.key} title={<span className="normal-case">{i + 1}. {s.tc}</span>}>
            <h3 className="font-semibold text-[16px] leading-snug">{L(s.title)}</h3>
            <p className="text-[14px] text-slate-600 dark:text-slate-300">{L(s.situation)}</p>
            <p className="text-[13px] rounded-xl bg-blue-50 dark:bg-blue-900/30 px-3 py-2"><b>{t('ดูอะไร: ', 'Look for: ')}</b>{L(s.look)}</p>
            {sum && (
              <div className="flex flex-wrap items-center gap-1 text-[12px]">
                <span className="text-slate-500">{t('รับ', 'In')}</span><Badge status={sum.incoming} />
                {sum.outgoing !== 'none' && (<><span className="text-slate-500 ml-1">{t('ส่งต่อ', 'Out')}</span><Badge status={sum.outgoing} /></>)}
                {sum.execution !== 'none' && (<><span className="text-slate-500 ml-1">{t('งานจริง', 'Exec')}</span><Badge status={sum.execution} labels={EXEC_L} /></>)}
                {sum.openErrors > 0 && <Chip tone="red">Error {sum.openErrors}</Chip>}
              </div>
            )}
            {id ? (
              <Btn variant="primary" onClick={() => go(`/task/${id}?tab=${s.tab}`)}>{t('เปิดดูสถานการณ์นี้', 'Open this situation')}<ChevronRight size={18} /></Btn>
            ) : (
              <p className="text-[13px] text-slate-500">{demoProject ? t('สถานการณ์ใหม่ กด "โหลดใหม่" ด้านบนเพื่อเพิ่ม', 'New situation: tap "Reload" above to add it.') : t('กด "โหลดตัวอย่าง" ด้านบนก่อน', 'Tap "Load demo" above first.')}</p>
            )}
          </Card>
        );
      })}

      <Card title="TC8 · Phase 2">
        <p className="text-[14px] text-slate-600 dark:text-slate-300">
          {t('กรณีงานวิกฤตที่ยังไม่มี Work Permit ต้องใช้ Quality Gate ซึ่งอยู่ใน Phase 2 จึงยังไม่มีตัวอย่าง', 'Critical work without a work permit needs Quality Gates (Phase 2), so there is no demo for it yet.')}
        </p>
      </Card>
    </Page>
  );
}
