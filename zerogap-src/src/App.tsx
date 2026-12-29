import { useEffect, useState } from 'react';
import { BarChart3, FolderKanban, Home as HomeIcon, ListChecks, Plus, Zap } from 'lucide-react';
import { parseRoute, useApp } from './app/ctx';
import { cx } from './ui/kit';
import Home from './pages/Home';
import Projects, { ProjectDetail } from './pages/Projects';
import QuickCapture from './pages/QuickCapture';
import Verification from './pages/Verification';
import TaskDetail, { NewTask } from './pages/TaskDetail';
import Analytics from './pages/Analytics';
import Settings from './pages/Settings';
import { ErrorForm, ErrorsList } from './pages/Errors';
import Demo from './pages/Demo';

function Router() {
  const { route } = useApp();
  const { parts, q } = parseRoute(route);
  const [a, b] = parts;
  switch (a) {
    case undefined:
      return <Home />;
    case 'projects':
      return <Projects />;
    case 'project':
      return <ProjectDetail id={b} />;
    case 'capture':
      return <QuickCapture />;
    case 'verify':
      return <Verification filter={q.get('f') || 'all'} />;
    case 'task':
      return b === 'new' ? <NewTask projectId={q.get('project') || ''} /> : <TaskDetail id={b} tab={q.get('tab') || 'overview'} />;
    case 'analytics':
      return <Analytics />;
    case 'errors':
      return <ErrorsList />;
    case 'error':
      return <ErrorForm id={b} taskId={q.get('task')} projectId={q.get('project')} />;
    case 'settings':
      return <Settings />;
    case 'demo':
      return <Demo />;
    default:
      return <Home />;
  }
}

function Nav() {
  const { route, go, t } = useApp();
  const top = parseRoute(route).parts[0] || '';
  const items: { key: string; to: string; label: string; icon: typeof HomeIcon; match: string[] }[] = [
    { key: 'home', to: '/', label: t('หน้าแรก', 'Home'), icon: HomeIcon, match: ['', 'settings', 'demo'] },
    { key: 'projects', to: '/projects', label: t('โครงการ', 'Projects'), icon: FolderKanban, match: ['projects', 'project'] },
    { key: 'capture', to: '/capture', label: t('จดเร็ว', 'Capture'), icon: Zap, match: ['capture'] },
    { key: 'verify', to: '/verify', label: t('ตรวจสอบ', 'Verify'), icon: ListChecks, match: ['verify', 'task', 'errors', 'error'] },
    { key: 'analytics', to: '/analytics', label: t('วิเคราะห์', 'Analytics'), icon: BarChart3, match: ['analytics'] },
  ];
  return (
    <nav className="fixed bottom-0 inset-x-0 z-30 nav-h pb-safe bg-white/90 dark:bg-[#1c1c1e]/90 backdrop-blur border-t border-black/10 dark:border-white/10 no-print">
      <div className="mx-auto max-w-5xl grid grid-cols-5 h-[58px]">
        {items.map((it) => {
          const on = it.match.includes(top);
          const Icon = it.icon;
          const center = it.key === 'capture';
          return (
            <button key={it.key} onClick={() => go(it.to)} aria-current={on ? 'page' : undefined} className={cx('flex flex-col items-center justify-center gap-0.5 text-[11px]', on ? 'text-blue-600 dark:text-blue-400' : 'text-slate-500')}>
              {center ? (
                <span className={cx('h-9 w-9 rounded-full flex items-center justify-center', on ? 'bg-blue-600 text-white' : 'bg-amber-500 text-white')}>
                  <Icon size={20} />
                </span>
              ) : (
                <Icon size={24} />
              )}
              {it.label}
            </button>
          );
        })}
      </div>
    </nav>
  );
}

export default function App() {
  const { toastMsg, ready, route, go, t } = useApp();
  const [update, setUpdate] = useState(false);
  useEffect(() => {
    const fn = () => setUpdate(true);
    window.addEventListener('zg-update', fn);
    return () => window.removeEventListener('zg-update', fn);
  }, []);
  const top = parseRoute(route).parts[0] || '';
  const showFab = !['capture', 'task', 'error'].includes(top);
  return (
    <div className="text-slate-900 dark:text-slate-100">
      {update && (
        <button onClick={() => location.reload()} className="fixed top-0 inset-x-0 z-50 pt-safe bg-blue-600 text-white text-[14px] font-medium no-print">
          <span className="block py-2">{t('มีเวอร์ชันใหม่ แตะเพื่อโหลดใหม่ (ข้อมูลที่บันทึกแล้วไม่หาย)', 'New version available. Tap to reload (saved data stays).')}</span>
        </button>
      )}
      {ready ? <Router /> : <div className="p-8 text-center text-slate-500">{t('กำลังโหลด…', 'Loading…')}</div>}
      {showFab && (
        <button onClick={() => go('/capture')} className="fixed right-4 fab-b z-30 h-14 w-14 rounded-full bg-amber-500 text-white shadow-lg flex items-center justify-center active:scale-95 no-print" aria-label={t('จดคำสั่งเร็ว', 'Quick capture')}>
          <Plus size={28} />
        </button>
      )}
      <Nav />
      {toastMsg && (
        <div key={toastMsg.id} role="status" className={cx('fixed left-1/2 -translate-x-1/2 fab-b z-50 max-w-[90vw] rounded-2xl px-4 py-3 text-[14px] shadow-lg', toastMsg.tone === 'err' ? 'bg-red-600 text-white' : 'bg-slate-900 text-white dark:bg-white dark:text-black')}>
          {toastMsg.msg}
        </div>
      )}
    </div>
  );
}
