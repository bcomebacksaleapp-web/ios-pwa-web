import { useEffect, useState } from 'react';
import { Download, FileSpreadsheet, Upload } from 'lucide-react';
import { DEMO_SCENARIOS } from '../demo';
import { useApp, type Theme } from '../app/ctx';
import { errorsCsv, exportBackup, importBackup, shareOrDownload, tasksCsv } from '../backup';
import { Btn, Card, Page, Seg, Toggle } from '../ui/kit';

const LAST_BACKUP = 'zg.lastBackup';

export default function Settings() {
  const { real: data, t, lang, setLang, theme, setTheme, toast, go } = useApp();
  const [persisted, setPersisted] = useState<boolean | null>(null);
  const [usage, setUsage] = useState('');
  const [withFiles, setWithFiles] = useState(true);
  const [busy, setBusy] = useState(false);
  const [last, setLast] = useState(() => {
    try {
      return localStorage.getItem(LAST_BACKUP) || '';
    } catch {
      return '';
    }
  });
  useEffect(() => {
    navigator.storage?.persisted?.().then(setPersisted).catch(() => setPersisted(null));
    navigator.storage?.estimate?.().then((e) => setUsage(`${((e.usage || 0) / 1048576).toFixed(1)} MB`)).catch(() => undefined);
  }, []);
  const stamp = () => new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const backup = async () => {
    setBusy(true);
    try {
      const json = await exportBackup(withFiles);
      await shareOrDownload(`zerogap-backup-${stamp()}.json`, json, 'application/json');
      const now = new Date().toLocaleString();
      try {
        localStorage.setItem(LAST_BACKUP, now);
      } catch {
        /* ignore */
      }
      setLast(now);
    } catch (e) {
      toast((e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };
  const restore = async (file: File | undefined) => {
    if (!file) return;
    if (!window.confirm(t('นำข้อมูลจากไฟล์สำรองเข้ามารวม? รายการที่ id ซ้ำจะถูกแทนด้วยข้อมูลในไฟล์ ไม่มีรายการใดถูกลบ', 'Merge this backup? Records with the same id are replaced by the file copy; nothing is deleted.'))) return;
    setBusy(true);
    try {
      const n = await importBackup(await file.text());
      toast(t(`นำเข้า ${n} รายการแล้ว`, `Imported ${n} records`));
      setTimeout(() => location.reload(), 800);
    } catch (e) {
      toast(t('ไฟล์ไม่ถูกต้อง: ', 'Invalid file: ') + (e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };
  return (
    <Page title={t('ตั้งค่า', 'Settings')} back="/">
      <Card title={t('การแสดงผล', 'Display')}>
        <Seg value={lang} onChange={setLang} options={[['th', 'ไทย'], ['en', 'English']]} />
        <Seg<Theme> value={theme} onChange={setTheme} options={[['system', t('ตามเครื่อง', 'System')], ['light', t('สว่าง', 'Light')], ['dark', t('มืด', 'Dark')]]} />
      </Card>

      <Card title={t('ข้อมูลในเครื่อง', 'Data on this device')}>
        <p className="text-[14px]">
          {t('ข้อมูลทั้งหมดเก็บใน IndexedDB บนเครื่องนี้ ใช้ได้แม้ไม่มีอินเทอร์เน็ต ยังไม่มี Cloud Sync (Phase 2) ไม่มีข้อมูลใดถูกส่งออกจากเครื่องเว้นแต่คุณแชร์ไฟล์เอง', 'Everything is in IndexedDB on this device and works offline. No cloud sync yet (Phase 2). Nothing leaves the device unless you share a file.')}
        </p>
        <ul className="text-[13px] text-slate-600 dark:text-slate-300 space-y-1">
          <li>{t('โครงการ', 'Projects')}: {data.projects.length} · {t('บันทึกคำสั่ง', 'Records')}: {data.tasks.length} · {t('รอบทวน', 'Rounds')}: {data.rounds.length} · Error: {data.errors.length}</li>
          <li>{t('พื้นที่ที่ใช้', 'Storage used')}: {usage || '—'}</li>
          <li>{t('ขอให้เบราว์เซอร์เก็บข้อมูลถาวร', 'Persistent storage')}: {persisted === null ? '—' : persisted ? t('ได้รับแล้ว', 'granted') : t('ยังไม่ได้รับ (iOS อาจล้างข้อมูลของเว็บแอปที่ไม่ได้เปิดนาน)', 'not granted (iOS may clear data of web apps left unused)')}</li>
          <li>{t('สำรองล่าสุด', 'Last backup')}: {last || t('ยังไม่เคย', 'never')}</li>
        </ul>
        <p className="text-[12px] text-amber-700 dark:text-amber-400">
          {t('บน iPhone แอปที่เพิ่มลงหน้าจอโฮมเก็บข้อมูลแยกจาก Safari และอาจถูกล้างถ้าลบไอคอน สำรองไฟล์ไว้ใน Files / iCloud Drive เป็นประจำ', 'On iPhone the Home Screen app keeps data apart from Safari, and removing the icon removes it. Save backups to Files / iCloud Drive regularly.')}
        </p>
        <Toggle checked={withFiles} onChange={setWithFiles} label={t('รวมรูปและไฟล์แนบในไฟล์สำรอง', 'Include photos and files')} />
        <Btn variant="primary" disabled={busy} onClick={backup}><Download size={18} />{t('สำรองข้อมูล (JSON)', 'Back up (JSON)')}</Btn>
        <label className="min-h-11 rounded-xl px-4 bg-slate-200/80 dark:bg-white/10 inline-flex items-center justify-center gap-2 font-medium cursor-pointer">
          <Upload size={18} />{t('กู้คืนจากไฟล์สำรอง', 'Restore from backup')}
          <input type="file" accept="application/json,.json" className="sr-only" onChange={(e) => (restore(e.target.files?.[0]), (e.target.value = ''))} />
        </label>
        <div className="grid grid-cols-2 gap-2">
          <Btn onClick={() => shareOrDownload(`zerogap-records-${stamp()}.csv`, tasksCsv(data), 'text/csv')}><FileSpreadsheet size={18} />CSV {t('บันทึก', 'records')}</Btn>
          <Btn onClick={() => shareOrDownload(`zerogap-errors-${stamp()}.csv`, errorsCsv(data), 'text/csv')}><FileSpreadsheet size={18} />CSV Error</Btn>
        </div>
      </Card>

      <Card title={t('ตัวอย่างสถานการณ์', 'Demo scenarios')}>
        <p className="text-[14px]">{t(`ตัวอย่างเรื่องแบบ ${DEMO_SCENARIOS.length} สถานการณ์ อยู่ในโครงการ DEMO แยกจากข้อมูลจริง ไม่ถูกนับใน Dashboard และไม่อยู่ใน CSV`, `${DEMO_SCENARIOS.length} drawing sample situations in a separate DEMO project, left out of dashboards and CSV.`)}</p>
        <Btn onClick={() => go('/demo')}>{t('เปิดหน้าตัวอย่าง', 'Open demo page')}</Btn>
      </Card>

      <Card title={t('ติดตั้งบน iPhone', 'Install on iPhone')}>
        <ol className="list-decimal pl-5 text-[14px] space-y-1">
          <li>{t('เปิดลิงก์นี้ใน Safari', 'Open this link in Safari')}</li>
          <li>{t('กดปุ่มแชร์ → "เพิ่มไปยังหน้าจอโฮม"', 'Tap Share → "Add to Home Screen"')}</li>
          <li>{t('เปิดจากไอคอน ZeroGap ใช้ได้แม้ออฟไลน์หลังเปิดครั้งแรก', 'Open from the ZeroGap icon; works offline after the first visit')}</li>
        </ol>
      </Card>

      <Card title={t('เกี่ยวกับ', 'About')}>
        <p className="text-[14px]">ZeroGap Phase 1 — Communication Control MVP</p>
        <p className="text-[12px] text-slate-500">Build {__APP_VERSION__}</p>
        <p className="text-[12px] text-slate-500">
          {t('การผ่านการตรวจในแอปไม่ใช่การรับรองทางวิศวกรรมหรือการอนุญาตทำงานจริง ไม่แทนแบบที่อนุมัติ ขั้นตอนความปลอดภัย หรือการอนุมัติของผู้มีอำนาจ', 'Passing a check in this app is not an engineering certification or a permit to work. It never replaces approved drawings, safety procedures or authorized approvals.')}
        </p>
      </Card>
    </Page>
  );
}
