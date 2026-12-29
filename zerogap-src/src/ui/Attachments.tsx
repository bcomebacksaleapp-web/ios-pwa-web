import { useEffect, useState } from 'react';
import { Camera, FileText, Paperclip } from 'lucide-react';
import { useApp } from '../app/ctx';
import { addAttachment, attachmentsOf, subscribe } from '../repo';
import type { Attachment } from '../types';
import { Sheet } from './kit';

function Thumb({ a, onOpen }: { a: Attachment; onOpen: () => void }) {
  const [url, setUrl] = useState('');
  useEffect(() => {
    if (!a.type.startsWith('image/')) return;
    const u = URL.createObjectURL(a.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [a]);
  return (
    <button type="button" onClick={onOpen} className="h-20 w-20 shrink-0 rounded-xl overflow-hidden bg-slate-200 dark:bg-white/10 flex items-center justify-center">
      {url ? <img src={url} alt={a.name} className="h-full w-full object-cover" /> : <FileText size={28} className="text-slate-500" />}
    </button>
  );
}

/** Photos / files kept on this device (IndexedDB). */
export function Attachments({ ownerId, taskId, editable = true }: { ownerId: string; taskId: string | null; editable?: boolean }) {
  const { t, toast } = useApp();
  const [items, setItems] = useState<Attachment[]>([]);
  const [open, setOpen] = useState<Attachment | null>(null);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    let alive = true;
    const load = () => attachmentsOf(ownerId).then((x) => alive && setItems(x));
    load();
    const un = subscribe(load);
    return () => {
      alive = false;
      un();
    };
  }, [ownerId]);
  useEffect(() => {
    if (!open) return;
    const u = URL.createObjectURL(open.blob);
    setUrl(u);
    return () => URL.revokeObjectURL(u);
  }, [open]);
  const add = async (files: FileList | null) => {
    if (!files?.length) return;
    setBusy(true);
    try {
      for (const f of Array.from(files)) await addAttachment(f, ownerId, taskId);
      toast(t('แนบไฟล์แล้ว', 'Attached'));
    } catch (e) {
      toast(t('แนบไฟล์ไม่ได้: ', 'Could not attach: ') + (e as Error).message, 'err');
    } finally {
      setBusy(false);
    }
  };
  if (!editable && !items.length) return null;
  return (
    <div>
      <div className="flex gap-2 overflow-x-auto pb-1">
        {items.map((a) => (
          <Thumb key={a.id} a={a} onOpen={() => setOpen(a)} />
        ))}
        {editable && (
          <>
            <label className="h-20 w-20 shrink-0 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/20 flex flex-col items-center justify-center text-[11px] text-slate-500 cursor-pointer">
              <Camera size={22} />
              {busy ? '…' : t('ถ่าย/เลือกรูป', 'Photo')}
              <input type="file" accept="image/*" multiple className="sr-only" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
            </label>
            <label className="h-20 w-20 shrink-0 rounded-xl border-2 border-dashed border-slate-300 dark:border-white/20 flex flex-col items-center justify-center text-[11px] text-slate-500 cursor-pointer">
              <Paperclip size={22} />
              {t('ไฟล์', 'File')}
              <input type="file" className="sr-only" onChange={(e) => (add(e.target.files), (e.target.value = ''))} />
            </label>
          </>
        )}
      </div>
      <Sheet open={!!open} onClose={() => setOpen(null)} title={open?.name || ''}>
        {open && open.type.startsWith('image/') ? (
          <img src={url} alt={open.name} className="w-full rounded-xl" />
        ) : (
          <a href={url} download={open?.name} className="text-blue-600 underline">
            {t('เปิด / บันทึกไฟล์', 'Open / save file')}
          </a>
        )}
        {open && <p className="text-[12px] text-slate-500">{Math.round(open.size / 1024)} KB · {new Date(open.createdAt).toLocaleString()}</p>}
      </Sheet>
    </div>
  );
}
