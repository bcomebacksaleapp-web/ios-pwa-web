import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowUpRight, Copy, Plus, RotateCcw, Save } from 'lucide-react';
import { parseRoute, useApp } from '../app/ctx';
import { addRound, blankProject, blankTask, clearDraft, getDraft, saveDraft, saveProject, saveTask } from '../repo';
import { confirmationMessage } from '../logic/messages';
import { incomingRounds } from '../logic/status';
import { VSTATUS_L } from '../labels';
import type { QuickDraft, Task, VStatus } from '../types';
import { Badge, Btn, Card, copyText, Field, fmtDateTime, Input, Page, StatusPicker, TextArea } from '../ui/kit';

const LAST_PROJECT = 'zg.lastProject';

function emptyDraft(projectId: string): QuickDraft {
  return { id: 'quick', updatedAt: Date.now(), projectId, title: '', sourceName: '', heard: '', understood: '', said: '', reply: '', status: 'pending', deviated: '', remark: '', nextAction: '', taskId: null };
}

export default function QuickCapture() {
  const { data, t, lang, toast, go, route } = useApp();
  const qProject = parseRoute(route).q.get('project');
  const [d, setD] = useState<QuickDraft | null>(null);
  const [newProj, setNewProj] = useState('');
  const [busy, setBusy] = useState(false);
  const loaded = useRef(false);

  useEffect(() => {
    getDraft().then((x) => {
      let last = '';
      try {
        last = localStorage.getItem(LAST_PROJECT) || '';
      } catch {
        /* ignore */
      }
      const fallback = qProject || (data.projects.some((p) => p.id === last) ? last : data.projects.find((p) => !p.archived)?.id || '');
      setD(x ? { ...emptyDraft(fallback), ...x, projectId: qProject && !x.taskId ? qProject : x.projectId || fallback } : emptyDraft(fallback));
      loaded.current = true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Auto-save the draft on this device while typing.
  useEffect(() => {
    if (!d || !loaded.current) return;
    const h = window.setTimeout(() => saveDraft(d).catch(() => undefined), 400);
    return () => window.clearTimeout(h);
  }, [d]);

  const task = d?.taskId ? data.tasks.find((x) => x.id === d.taskId) : undefined;
  const rounds = useMemo(() => (task ? incomingRounds(data, task.id) : []), [data, task]);
  const givers = useMemo(() => data.stakeholders.filter((s) => !d?.projectId || s.projectId === d.projectId || !s.projectId), [data.stakeholders, d?.projectId]);

  if (!d) return <Page title={t('จดคำสั่งเร็ว', 'Quick Capture')}><p className="text-slate-500">…</p></Page>;
  const set = <K extends keyof QuickDraft>(k: K, v: QuickDraft[K]) => setD({ ...d, [k]: v });

  async function ensureProject(): Promise<string | null> {
    if (d!.projectId && d!.projectId !== '__new') return d!.projectId;
    const name = newProj.trim();
    if (!name) {
      toast(t('เลือกหรือใส่ชื่อโครงการก่อน', 'Pick or name a project first'), 'err');
      return null;
    }
    const p = await saveProject({ ...blankProject(), name });
    setNewProj('');
    return p.id;
  }

  async function ensureTask(extra: Partial<Task> = {}): Promise<Task | null> {
    if (!d!.title.trim()) {
      toast(t('ใส่ชื่องานก่อน', 'Enter a work title first'), 'err');
      return null;
    }
    const projectId = await ensureProject();
    if (!projectId) return null;
    try {
      localStorage.setItem(LAST_PROJECT, projectId);
    } catch {
      /* ignore */
    }
    const base = task ?? blankTask(projectId, data.projects.find((p) => p.id === projectId));
    const saved = await saveTask({
      ...base,
      projectId,
      title: d!.title.trim(),
      sourceName: d!.sourceName.trim(),
      received: { ...base.received, heard: d!.heard, understood: d!.understood },
      nextAction: d!.nextAction,
      ...extra,
    });
    setD((cur) => (cur ? { ...cur, taskId: saved.id, projectId } : cur));
    return saved;
  }

  const hasRound = () => !!(d.said.trim() || d.reply.trim());

  async function commitRound(tk: Task) {
    await addRound(tk.id, 'in', null, {
      person: d!.sourceName,
      said: d!.said,
      reply: d!.reply,
      corrections: '',
      remark: d!.remark,
      status: d!.status,
      mismatch: d!.status === 'mismatch' ? { misunderstood: '', missing: '', deviated: d!.deviated, corrected: '', reReadBack: '' } : null,
    });
  }

  const run = async (fn: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    try {
      await fn();
    } catch (e) {
      const err = e as Error & { th?: string };
      toast(err.th && lang === 'th' ? err.th : err.message, 'err');
    } finally {
      setBusy(false);
    }
  };

  const onSave = () =>
    run(async () => {
      const tk = await ensureTask();
      if (tk) toast(t(`บันทึกแล้ว ${tk.recordNo}`, `Saved ${tk.recordNo}`));
    });

  const onAddRound = () =>
    run(async () => {
      if (!hasRound()) return toast(t('ใส่ "สิ่งที่ผมพูดทวน" หรือ "สิ่งที่แจ้งกลับมา" ก่อน', 'Fill in what you read back or the reply first'), 'err');
      const tk = await ensureTask();
      if (!tk) return;
      await commitRound(tk);
      setD((cur) => (cur ? { ...cur, taskId: tk.id, said: '', reply: '', status: 'pending', deviated: '', remark: '' } : cur));
      toast(t('บันทึกรอบการทวนแล้ว เพิ่มรอบถัดไปได้', 'Read-back round saved. Add the next one if needed.'));
    });

  const onCopy = (l: 'th' | 'en') =>
    run(async () => {
      const proj = data.projects.find((p) => p.id === d.projectId);
      const pseudo = { ...(task ?? blankTask(d.projectId)), title: d.title, received: { heard: d.heard, understood: d.understood, interpretation: '', unclear: '', clarification: '' } };
      const ok = await copyText(confirmationMessage(l, pseudo, proj, null));
      toast(ok ? t('คัดลอกข้อความยืนยันแล้ว ตรวจก่อนส่งทุกครั้ง', 'Copied. Review it before sending.') : t('คัดลอกไม่ได้', 'Copy failed'), ok ? 'ok' : 'err');
    });

  const onConvert = () =>
    run(async () => {
      const tk = await ensureTask({ mode: 'pro' });
      if (!tk) return;
      if (hasRound()) await commitRound(tk);
      await clearDraft();
      go(`/task/${tk.id}?tab=incoming`);
    });

  const onNew = () =>
    run(async () => {
      const dirty = d.title || d.heard || d.understood || d.said || d.reply;
      if (dirty && !d.taskId && !window.confirm(t('ร่างนี้ยังไม่ได้บันทึกเป็นรายการ ล้างทิ้งหรือไม่?', 'This draft is not saved as a record. Discard it?'))) return;
      if (d.taskId && hasRound() && !window.confirm(t('รอบที่กรอกค้างไว้ยังไม่ได้บันทึก ล้างทิ้งหรือไม่?', 'The round you are typing is not saved. Discard it?'))) return;
      await clearDraft();
      setD(emptyDraft(d.projectId));
    });

  return (
    <Page title={t('จดคำสั่งเร็ว', 'Quick Capture')} right={<Btn variant="ghost" className="px-2" onClick={onNew}><RotateCcw size={18} />{t('เริ่มใหม่', 'New')}</Btn>}>
      {task && (
        <p className="text-[13px] text-slate-500 -mt-1">
          {t('กำลังเพิ่มข้อมูลให้', 'Adding to')} <b>{task.recordNo}</b>
        </p>
      )}
      <Card>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <Field label={t('โครงการ', 'Project')}>
            <select
              value={d.projectId || (data.projects.length ? '' : '__new')}
              onChange={(e) => set('projectId', e.target.value)}
              disabled={!!task}
              className="w-full rounded-xl border border-slate-300 dark:border-white/15 bg-white dark:bg-black/40 px-3 min-h-11 disabled:opacity-70"
            >
              {!d.projectId && <option value="">{t('— เลือกโครงการ —', '— Pick a project —')}</option>}
              {data.projects.filter((p) => !p.archived || p.id === d.projectId).map((p) => (
                <option key={p.id} value={p.id}>
                  {p.code ? `${p.code} ` : ''}
                  {p.name}
                </option>
              ))}
              <option value="__new">{t('+ โครงการใหม่', '+ New project')}</option>
            </select>
          </Field>
          {(d.projectId === '__new' || (!data.projects.length && !d.projectId)) && (
            <Field label={t('ชื่อโครงการใหม่', 'New project name')}>
              <Input value={newProj} onChange={(e) => setNewProj(e.target.value)} />
            </Field>
          )}
          <Field label={t('ชื่องาน *', 'Work title *')}>
            <Input value={d.title} onChange={(e) => set('title', e.target.value)} placeholder={t('เช่น สั่งเหล็ก DB16 อาคาร B', 'e.g. Order DB16 rebar, Bldg B')} />
          </Field>
          <Field label={t('ผู้ให้คำสั่ง', 'Instruction giver')}>
            <Input value={d.sourceName} onChange={(e) => set('sourceName', e.target.value)} list="zg-givers" />
            <datalist id="zg-givers">
              {givers.map((s) => (
                <option key={s.id} value={s.name} />
              ))}
            </datalist>
          </Field>
        </div>
        <Field label={t('สิ่งที่ผมได้ยิน', 'What I heard')}>
          <TextArea value={d.heard} onChange={(v) => set('heard', v)} rows={2} />
        </Field>
        <Field label={t('สิ่งที่ผมเข้าใจ', 'What I understood')}>
          <TextArea value={d.understood} onChange={(v) => set('understood', v)} rows={2} />
        </Field>
      </Card>

      <Card title={t(`ทวนคำสั่ง รอบที่ ${rounds.length + 1}`, `Read back round ${rounds.length + 1}`)}>
        <Field label={t('สิ่งที่ผมพูดทวน', 'What I read back')}>
          <TextArea value={d.said} onChange={(v) => set('said', v)} rows={2} />
        </Field>
        <Field label={t('สิ่งที่แจ้งกลับมา', 'What they replied')}>
          <TextArea value={d.reply} onChange={(v) => set('reply', v)} rows={2} />
        </Field>
        <StatusPicker<VStatus> value={d.status} onChange={(v) => set('status', v)} options={['matched', 'mismatch', 'partial', 'pending']} labels={VSTATUS_L} />
        {d.status === 'mismatch' && (
          <Field label={t('รายละเอียดที่คลาดเคลื่อน', 'What was off')}>
            <TextArea value={d.deviated} onChange={(v) => set('deviated', v)} rows={2} />
          </Field>
        )}
        <Field label={t('Remark เพิ่มเติม', 'Remark')}>
          <TextArea value={d.remark} onChange={(v) => set('remark', v)} rows={1} />
        </Field>
        <Btn variant="primary" className="w-full" disabled={busy} onClick={onAddRound}>
          <Plus size={18} /> {t('บันทึกรอบนี้ (Add Read Back Round)', 'Save this round (Add Read Back Round)')}
        </Btn>
        {rounds.length > 0 && (
          <ol className="space-y-1 text-[13px]">
            {rounds.map((r) => (
              <li key={r.id} className="flex items-center gap-2">
                <span className="text-slate-500 w-14 shrink-0">#{r.no}</span>
                <Badge status={r.status} />
                <span className="truncate text-slate-600 dark:text-slate-300">{r.said || r.reply}</span>
                <span className="ml-auto text-[11px] text-slate-400 shrink-0">{fmtDateTime(r.at, lang)}</span>
              </li>
            ))}
          </ol>
        )}
      </Card>

      <Card>
        <Field label={t('Next Action', 'Next action')}>
          <TextArea value={d.nextAction} onChange={(v) => set('nextAction', v)} rows={1} />
        </Field>
        <div className="grid grid-cols-2 gap-2">
          <Btn disabled={busy} onClick={onSave}>
            <Save size={18} /> {t('บันทึก (Save Draft)', 'Save Draft')}
          </Btn>
          <Btn disabled={busy} onClick={onConvert} variant="green">
            <ArrowUpRight size={18} /> {t('เป็นบันทึกเต็ม', 'Professional')}
          </Btn>
          <Btn disabled={busy} onClick={() => onCopy('th')}>
            <Copy size={18} /> {t('คัดลอกข้อความยืนยัน TH', 'Copy confirmation TH')}
          </Btn>
          <Btn disabled={busy} onClick={() => onCopy('en')}>
            <Copy size={18} /> {t('คัดลอกข้อความยืนยัน EN', 'Copy confirmation EN')}
          </Btn>
        </div>
        <p className="text-[12px] text-slate-500">
          {t(
            'ร่างจะถูกเก็บในเครื่องอัตโนมัติระหว่างพิมพ์ ปุ่มไมค์ใช้ได้ตามที่ Safari รองรับ ตรวจข้อความที่ถอดจากเสียงก่อนบันทึกทุกครั้ง',
            'The draft auto-saves on this device as you type. Voice input works where Safari supports it; check the transcript before saving.',
          )}
        </p>
      </Card>
    </Page>
  );
}
