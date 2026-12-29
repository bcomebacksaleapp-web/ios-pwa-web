import { useEffect, useMemo, useState } from 'react';
import { Plus, Trash2, UserPlus } from 'lucide-react';
import { useApp } from '../app/ctx';
import { withSummaries } from '../app/buckets';
import { blankProject, blankStakeholder, deleteStakeholder, saveProject, saveStakeholder } from '../repo';
import { LANG_L, ROLE_L } from '../labels';
import type { Project, Stakeholder } from '../types';
import { Btn, Card, Empty, Field, Input, Page, RowLink, Select, Sheet, Toggle } from '../ui/kit';
import { TaskRow } from './Verification';

export function ProjectForm({ value, onChange }: { value: Project; onChange: (p: Project) => void }) {
  const { t } = useApp();
  const set = (k: keyof Project, v: string | boolean) => onChange({ ...value, [k]: v });
  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('รหัสโครงการ', 'Project code')}>
          <Input value={value.code} onChange={(e) => set('code', e.target.value)} placeholder="P-2401" />
        </Field>
        <div className="col-span-2">
          <Field label={t('ชื่อโครงการ *', 'Project name *')}>
            <Input value={value.name} onChange={(e) => set('name', e.target.value)} />
          </Field>
        </div>
      </div>
      <Field label={t('ลูกค้า / โรงงาน', 'Client / Factory')}>
        <Input value={value.client} onChange={(e) => set('client', e.target.value)} />
      </Field>
      <div className="grid grid-cols-3 gap-2">
        <Field label={t('อาคาร', 'Building')}>
          <Input value={value.building} onChange={(e) => set('building', e.target.value)} />
        </Field>
        <Field label={t('ชั้น', 'Floor')}>
          <Input value={value.floor} onChange={(e) => set('floor', e.target.value)} />
        </Field>
        <Field label={t('พื้นที่', 'Area')}>
          <Input value={value.area} onChange={(e) => set('area', e.target.value)} />
        </Field>
      </div>
      <Field label={t('หมายเหตุ', 'Note')}>
        <Input value={value.note} onChange={(e) => set('note', e.target.value)} />
      </Field>
    </div>
  );
}

export default function Projects() {
  const { data, t, go, toast, route } = useApp();
  const [edit, setEdit] = useState<Project | null>(null);
  const [showArchived, setShowArchived] = useState(false);
  useEffect(() => {
    if (route.includes('new=1')) setEdit(blankProject());
  }, [route]);
  const list = data.projects.filter((p) => showArchived || !p.archived).sort((a, b) => b.updatedAt - a.updatedAt);
  const save = async () => {
    if (!edit) return;
    if (!edit.name.trim()) return toast(t('ใส่ชื่อโครงการก่อน', 'Enter a project name'), 'err');
    const p = await saveProject(edit);
    setEdit(null);
    toast(t('บันทึกโครงการแล้ว', 'Project saved'));
    go(`/project/${p.id}`);
  };
  return (
    <Page
      title={t('โครงการ', 'Projects')}
      right={
        <Btn variant="ghost" className="px-2" onClick={() => setEdit(blankProject())}>
          <Plus size={20} /> {t('ใหม่', 'New')}
        </Btn>
      }
    >
      <Card>
        {list.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {list.map((p) => {
              const n = data.tasks.filter((x) => x.projectId === p.id && !x.closed).length;
              return (
                <RowLink key={p.id} onClick={() => go(`/project/${p.id}`)} right={<span className="text-[13px] text-slate-500">{n}</span>}>
                  <div className="font-medium text-[15px] truncate">
                    {p.code && <span className="text-slate-500 mr-1">{p.code}</span>}
                    {p.name}
                    {p.archived && <span className="ml-2 text-[12px] text-slate-400">({t('เก็บแล้ว', 'archived')})</span>}
                    {p.demo && <span className="ml-2 text-[12px] text-blue-600">DEMO</span>}
                  </div>
                  <div className="text-[12px] text-slate-500 truncate">{[p.client, p.building, p.area].filter(Boolean).join(' · ')}</div>
                </RowLink>
              );
            })}
          </div>
        ) : (
          <Empty>{t('ยังไม่มีโครงการ', 'No projects yet.')}</Empty>
        )}
      </Card>
      <Toggle checked={showArchived} onChange={setShowArchived} label={t('แสดงโครงการที่เก็บแล้ว', 'Show archived')} />
      <Sheet open={!!edit} onClose={() => setEdit(null)} title={t('โครงการใหม่', 'New project')} footer={<Btn variant="primary" className="flex-1" onClick={save}>{t('บันทึก', 'Save')}</Btn>}>
        {edit && <ProjectForm value={edit} onChange={setEdit} />}
      </Sheet>
    </Page>
  );
}

function StakeholderForm({ value, onChange }: { value: Stakeholder; onChange: (s: Stakeholder) => void }) {
  const { t, L } = useApp();
  return (
    <div className="space-y-3">
      <Field label={t('ชื่อ *', 'Name *')}>
        <Input value={value.name} onChange={(e) => onChange({ ...value, name: e.target.value })} />
      </Field>
      <div className="grid grid-cols-2 gap-2">
        <Field label={t('บทบาท', 'Role')}>
          <Select value={value.role} onChange={(v) => onChange({ ...value, role: v })} options={ROLE_L} L={L} />
        </Field>
        <Field label={t('ภาษาที่ใช้', 'Language')}>
          <Select value={value.lang} onChange={(v) => onChange({ ...value, lang: v })} options={LANG_L} L={L} />
        </Field>
      </div>
      <Field label={t('บริษัท / ทีม', 'Company / Team')}>
        <Input value={value.company} onChange={(e) => onChange({ ...value, company: e.target.value })} />
      </Field>
      <Field label={t('โทรศัพท์', 'Phone')}>
        <Input type="tel" value={value.phone} onChange={(e) => onChange({ ...value, phone: e.target.value })} />
      </Field>
    </div>
  );
}

export function ProjectDetail({ id }: { id: string }) {
  const { data, t, L, go, toast } = useApp();
  const p = data.projects.find((x) => x.id === id);
  const [form, setForm] = useState<Project | null>(null);
  const [sh, setSh] = useState<Stakeholder | null>(null);
  const rows = useMemo(() => withSummaries(data).filter((r) => r.t.projectId === id), [data, id]);
  if (!p) return <Page title={t('ไม่พบโครงการ', 'Project not found')} back="/projects"><Empty>—</Empty></Page>;
  const people = data.stakeholders.filter((s) => s.projectId === id);
  return (
    <Page title={p.code ? `${p.code} ${p.name}` : p.name} back="/projects" right={<Btn variant="ghost" className="px-2" onClick={() => setForm(p)}>{t('แก้ไข', 'Edit')}</Btn>}>
      <Card title={t('ข้อมูลโครงการ', 'Project master')}>
        <dl className="grid grid-cols-2 gap-x-3 gap-y-1 text-[14px]">
          <dt className="text-slate-500">{t('ลูกค้า/โรงงาน', 'Client')}</dt>
          <dd>{p.client || '—'}</dd>
          <dt className="text-slate-500">{t('อาคาร/ชั้น/พื้นที่', 'Bldg/Floor/Area')}</dt>
          <dd>{[p.building, p.floor, p.area].filter(Boolean).join(' / ') || '—'}</dd>
        </dl>
        <div className="flex gap-2">
          <Btn variant="primary" className="flex-1" onClick={() => go(`/task/new?project=${p.id}`)}>
            <Plus size={18} /> {t('บันทึกคำสั่งใหม่', 'New instruction')}
          </Btn>
          <Btn onClick={() => go('/capture?project=' + p.id)}>{t('จดเร็ว', 'Quick')}</Btn>
        </div>
      </Card>

      <Card title={t('ผู้เกี่ยวข้อง', 'Stakeholders')} right={<button className="h-9 px-2 text-blue-600 inline-flex items-center gap-1 text-[14px]" onClick={() => setSh(blankStakeholder(p.id))}><UserPlus size={18} />{t('เพิ่ม', 'Add')}</button>}>
        {people.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {people.map((s) => (
              <RowLink key={s.id} onClick={() => setSh(s)}>
                <div className="text-[15px]">{s.name}</div>
                <div className="text-[12px] text-slate-500">{L(ROLE_L[s.role] || ROLE_L.other)} {s.company && `· ${s.company}`} · {L(LANG_L[s.lang])}</div>
              </RowLink>
            ))}
          </div>
        ) : (
          <Empty>{t('ยังไม่มีรายชื่อ เพิ่มลูกค้า โฟร์แมน ผู้รับเหมา Supplier เพื่อเลือกได้เร็วตอนจดคำสั่ง', 'Add the client, foreman, subcontractors and suppliers to pick them fast later.')}</Empty>
        )}
      </Card>

      <Card title={t('บันทึกคำสั่งในโครงการ', 'Instructions in this project')}>
        {rows.length ? (
          <div className="divide-y divide-black/5 dark:divide-white/10">
            {rows.map((r) => (
              <TaskRow key={r.t.id} t={r.t} s={r.s} />
            ))}
          </div>
        ) : (
          <Empty>{t('ยังไม่มีบันทึก', 'No records yet.')}</Empty>
        )}
      </Card>

      <Btn
        className="w-full"
        onClick={async () => {
          await saveProject({ ...p, archived: !p.archived });
          toast(p.archived ? t('นำกลับมาใช้แล้ว', 'Restored') : t('เก็บโครงการแล้ว (ข้อมูลไม่ถูกลบ)', 'Archived (nothing deleted)'));
        }}
      >
        {p.archived ? t('นำโครงการกลับมาใช้', 'Restore project') : t('เก็บโครงการ (Archive)', 'Archive project')}
      </Btn>

      <Sheet open={!!form} onClose={() => setForm(null)} title={t('แก้ไขโครงการ', 'Edit project')} footer={<Btn variant="primary" className="flex-1" onClick={async () => { if (!form?.name.trim()) return toast(t('ใส่ชื่อโครงการก่อน', 'Enter a project name'), 'err'); await saveProject(form); setForm(null); toast(t('บันทึกแล้ว', 'Saved')); }}>{t('บันทึก', 'Save')}</Btn>}>
        {form && <ProjectForm value={form} onChange={setForm} />}
      </Sheet>
      <Sheet
        open={!!sh}
        onClose={() => setSh(null)}
        title={t('ผู้เกี่ยวข้อง', 'Stakeholder')}
        footer={
          <>
            {sh && data.stakeholders.some((x) => x.id === sh.id) && (
              <Btn variant="danger" onClick={async () => { await deleteStakeholder(sh); setSh(null); }} aria-label={t('ลบ', 'Delete')}>
                <Trash2 size={18} />
              </Btn>
            )}
            <Btn variant="primary" className="flex-1" onClick={async () => { if (!sh?.name.trim()) return toast(t('ใส่ชื่อก่อน', 'Enter a name'), 'err'); await saveStakeholder(sh); setSh(null); toast(t('บันทึกแล้ว', 'Saved')); }}>{t('บันทึก', 'Save')}</Btn>
          </>
        }
      >
        {sh && <StakeholderForm value={sh} onChange={setSh} />}
      </Sheet>
    </Page>
  );
}
