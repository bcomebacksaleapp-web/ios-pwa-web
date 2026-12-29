// Acceptance tests from the spec (section 26) that apply to Phase 1, run against the real IndexedDB code (fake-indexeddb).
import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { clearAll, closeDB } from '../src/db';
import {
  addPoints, addRound, addVersion, blankError, blankExecution, blankPoint, blankProject, blankRelay, blankTask, GuardError,
  loadAll, saveError, saveExecution, savePoint, saveProject, saveRelay, saveTask, type RoundInput,
} from '../src/repo';
import { chain, relayState, taskSummary } from '../src/logic/status';
import { computeKPIs } from '../src/logic/kpi';
import { compareTranslation, extractQuantities, riskWarnings } from '../src/logic/rules';
import { cpStatusBlock } from '../src/logic/checks';

const R = (status: RoundInput['status'], said = '', reply = '', extra: Partial<RoundInput> = {}): RoundInput => ({
  person: 'Client', said, reply, corrections: '', remark: '', status,
  mismatch: status === 'mismatch' ? { misunderstood: '', missing: '', deviated: '', corrected: '', reReadBack: '' } : null, ...extra,
});

async function setup(title = 'Order rebar') {
  const p = await saveProject({ ...blankProject(), code: 'P-01', name: 'Factory A' });
  const t = await saveTask({ ...blankTask(p.id), title, sourceName: 'Tanaka-san' });
  return { p, t };
}

beforeEach(async () => {
  await clearAll();
});

describe('TC1 DB16 10 m understood as 12 m', () => {
  it('records the mismatch at read-back and the correction in a later round', async () => {
    const { t } = await setup();
    await addRound(t.id, 'in', null, {
      ...R('mismatch', 'DB16 ยาว 12 เมตร', 'ไม่ใช่ ยาว 10 เมตร'),
      mismatch: { misunderstood: 'ความยาว', missing: '', deviated: '12 m vs 10 m', corrected: 'DB16 ยาว 10 เมตร', reReadBack: 'ความยาว' },
    });
    await addRound(t.id, 'in', null, R('matched', 'DB16 ยาว 10 เมตร', 'ถูกต้อง'));
    const d = await loadAll();
    const rounds = d.rounds.filter((r) => r.taskId === t.id);
    expect(rounds).toHaveLength(2);
    expect(rounds.find((r) => r.no === 1)!.mismatch!.corrected).toBe('DB16 ยาว 10 เมตร');
    const s = taskSummary(d, d.tasks[0]);
    expect(s.incoming).toBe('matched');
  });
});

describe('TC2 crane 25 t received right, supplier offers another size', () => {
  it('keeps incoming passed and outgoing mismatch apart, and re-opens confirmation', async () => {
    const { t } = await setup('Crane rental');
    await addRound(t.id, 'in', null, R('matched', 'เครน 25 ตัน', 'ถูกต้อง'));
    await addVersion(t.id, { scope: 'Crane 25 t', spec: '25 t', quantity: '1', location: 'Bldg B', schedule: '', constraints: '', confirmedBy: 'Tanaka', evidence: 'LINE', changeNote: '' });
    const sup = { ...blankRelay(t.id), name: 'ABC Crane', role: 'rental' };
    await saveRelay(sup);
    await addRound(t.id, 'out', sup.id, R('mismatch', 'ขอเครน 25 ตัน', 'จะส่ง 35 ตันแทน'));
    let d = await loadAll();
    let s = taskSummary(d, d.tasks[0]);
    expect(s.incoming).toBe('matched');
    expect(s.outgoing).toBe('mismatch');
    const ch = chain(d, d.tasks[0]);
    expect(ch.firstBreak?.to).toBe('ABC Crane');
    expect(ch.links[0].status).toBe('matched');
    // Re-confirm: a new round, the old one stays.
    await addRound(t.id, 'out', sup.id, R('matched', 'ยืนยัน 25 ตันเท่านั้น', 'รับทราบ 25 ตัน'));
    d = await loadAll();
    s = taskSummary(d, d.tasks[0]);
    expect(s.outgoing).toBe('matched');
    expect(d.rounds.filter((r) => r.relayId === sup.id)).toHaveLength(2);
  });
});

describe('TC3 Rev.03 required, subcontractor used Rev.02', () => {
  it('shows a revision mismatch and refuses Passed until corrected or dispositioned', async () => {
    const { t } = await setup('Wall opening');
    await addRound(t.id, 'in', null, R('matched'));
    await addVersion(t.id, { scope: 'Opening', spec: '', quantity: '', location: '', schedule: '', constraints: '', confirmedBy: 'Client', evidence: 'Email', changeNote: '' });
    const cp = { ...blankPoint(t.id, 'Drawing Revision', 0), confirmed: 'Rev.03', relayed: 'Rev.03', actual: 'Rev.02' };
    await addPoints([cp]);
    await expect(savePoint({ ...cp, status: 'matched' })).rejects.toBeInstanceOf(GuardError);
    const ex = { ...blankExecution(t.id, null), status: 'matched' as const };
    await savePoint({ ...cp, status: 'mismatch' });
    await expect(saveExecution(ex)).rejects.toBeInstanceOf(GuardError);
    // Approved disposition lets it pass.
    const disp = { ...cp, status: 'matched' as const, disposition: { note: 'Rev.02 detail identical at this grid', approvedBy: 'Consultant', at: Date.now() } };
    await savePoint(disp);
    await saveExecution(ex);
    const d = await loadAll();
    expect(d.executions[0].status).toBe('matched');
  });
  it('"rev 03" and "Rev.03" count as the same value', () => {
    const cp = { ...blankPoint('x', 'Rev', 0), confirmed: 'Rev.03', relayed: 'rev 03', actual: 'REV-03', evidence: 'photo' };
    expect(cpStatusBlock(cp, 'matched', { risk: 'medium' })).toBeNull();
  });
});

describe('TC4 client changes scope after start', () => {
  it('creates a new version, supersedes the old, flags recipients, and does not log an engineer error', async () => {
    const { t } = await setup('Partition');
    await addRound(t.id, 'in', null, R('matched'));
    const v1 = await addVersion(t.id, { scope: '10 m wall', spec: '', quantity: '', location: '', schedule: '', constraints: '', confirmedBy: 'Client', evidence: '', changeNote: '' });
    const fm = { ...blankRelay(t.id), name: 'Foreman Somchai' };
    await saveRelay(fm);
    await addRound(t.id, 'out', fm.id, R('matched'));
    const v2 = await addVersion(t.id, { scope: '14 m wall', spec: '', quantity: '', location: '', schedule: '', constraints: '', confirmedBy: 'Client', evidence: 'Meeting', changeNote: 'Extend', reason: 'client_change' });
    const d = await loadAll();
    const old = d.versions.find((v) => v.id === v1.id)!;
    expect(old.supersededBy).toBe(v2.id);
    expect(old.scope).toBe('10 m wall');
    expect(v2.reason).toBe('client_change');
    expect(relayState(d, d.relays[0]).status).toBe('stale');
    expect(d.errors).toHaveLength(0);
    expect(riskWarnings(d, d.tasks[0]).some((w) => w.code === 'changed_not_relayed')).toBe(true);
  });
  it('client-change records are kept out of engineer error KPIs', async () => {
    const { p, t } = await setup();
    await saveError({ ...blankError(p.id, t.id), origin: 'client_change', kind: 'actual', costActual: 5000 });
    await saveError({ ...blankError(p.id, t.id), origin: 'engineer_process', kind: 'actual', costActual: 1000 });
    const k = computeKPIs(await loadAll());
    expect(k.clientChanges).toBe(1);
    expect(k.errorsActual).toBe(1);
    expect(k.verifiedCOPQ).toBe(1000);
  });
});

describe('TC5 three read-back rounds', () => {
  it('keeps all rounds and separates first-pass from final accuracy', async () => {
    const { t } = await setup();
    await addRound(t.id, 'in', null, R('mismatch', 'a'));
    await addRound(t.id, 'in', null, R('partial', 'b'));
    await addRound(t.id, 'in', null, R('matched', 'c'));
    const d = await loadAll();
    expect(d.rounds.map((r) => r.said).sort()).toEqual(['a', 'b', 'c']);
    const k = computeKPIs(d);
    expect(k.incomingFirstPass.num).toBe(0);
    expect(k.incomingFinal.num).toBe(1);
    expect(k.incomingFinal.den).toBe(1);
    expect(k.avgRounds).toBe(3);
  });
  it('locks the original after the first round; changing it is refused', async () => {
    const { t } = await setup();
    await saveTask({ ...t, original: { ...t.original, text: 'DB16 x 10 m 50 bars' } });
    await addRound(t.id, 'in', null, R('pending'));
    const d = await loadAll();
    const task = d.tasks[0];
    expect(task.original.locked).toBe(true);
    await expect(saveTask({ ...task, original: { ...task.original, text: 'changed' } })).rejects.toBeInstanceOf(GuardError);
  });
});

describe('original captured later', () => {
  it('an empty original can be filled once after the first read-back, then it is locked', async () => {
    const { t } = await setup();
    await addRound(t.id, 'in', null, R('matched'));
    let task = (await loadAll()).tasks[0];
    expect(task.original.locked).toBe(true);
    await saveTask({ ...task, original: { ...task.original, text: 'LINE: DB16 10 m x 50', isVerbal: false, sourceType: 'line' } });
    task = (await loadAll()).tasks[0];
    expect(task.original.text).toBe('LINE: DB16 10 m x 50');
    await expect(saveTask({ ...task, original: { ...task.original, text: 'edited' } })).rejects.toBeInstanceOf(GuardError);
    // The translation is not the original and stays editable.
    await saveTask({ ...task, original: { ...task.original, translation: 'DB16 10 เมตร 50 เส้น' } });
  });
});

describe('TC6 subcontractor executes wrong although instructed right', () => {
  it('shows communication passed and execution mismatch without a root cause', async () => {
    const { p, t } = await setup();
    await addRound(t.id, 'in', null, R('matched'));
    await addVersion(t.id, { scope: 'x', spec: '', quantity: '', location: '', schedule: '', constraints: '', confirmedBy: 'C', evidence: '', changeNote: '' });
    const sub = { ...blankRelay(t.id), name: 'Sub Co' };
    await saveRelay(sub);
    await addRound(t.id, 'out', sub.id, R('matched'));
    await saveExecution({ ...blankExecution(t.id, null), status: 'mismatch', result: 'Wrong location' });
    let d = await loadAll();
    const s = taskSummary(d, d.tasks[0]);
    expect(s.incoming).toBe('matched');
    expect(s.outgoing).toBe('matched');
    expect(s.execution).toBe('mismatch');
    // A confirmed root cause without evidence is refused.
    await expect(saveError({ ...blankError(p.id, t.id), rootCause: 'Foreman ignored drawing' })).rejects.toBeInstanceOf(GuardError);
    await saveError({ ...blankError(p.id, t.id), suspectedCause: 'Maybe old drawing on site', stage: 'execution' });
    d = await loadAll();
    expect(d.errors[0].rootCause).toBe('');
  });
});

describe('TC7 concrete ordered without a strength unit', () => {
  it('raises a missing critical parameter', async () => {
    const { t } = await setup('Concrete pour');
    await saveTask({ ...t, original: { ...t.original, text: 'สั่งคอนกรีต 240 จำนวน 12 คิว เทพรุ่งนี้' } });
    const d = await loadAll();
    const codes = riskWarnings(d, d.tasks[0]).map((w) => w.code);
    expect(codes).toContain('concrete_strength_without_unit');
    expect(codes).not.toContain('concrete_without_strength');
  });
  it('is quiet once the unit is given', async () => {
    const { t } = await setup('Concrete pour');
    await saveTask({ ...t, original: { ...t.original, text: 'คอนกรีต 240 ksc cylinder 12 คิว 08:00 น.' } });
    const d = await loadAll();
    const codes = riskWarnings(d, d.tasks[0]).map((w) => w.code);
    expect(codes).not.toContain('concrete_strength_without_unit');
  });
});

describe('TC9 offline persistence', () => {
  it('records survive closing and reopening the database', async () => {
    const { t } = await setup('Offline record');
    await addRound(t.id, 'in', null, R('pending', 'heard on site'));
    await closeDB();
    const d = await loadAll();
    expect(d.tasks.map((x) => x.title)).toContain('Offline record');
    expect(d.rounds).toHaveLength(1);
  });
});

describe('TC10 pending is never counted as passed', () => {
  it('excludes pending from the denominator and reports it separately', async () => {
    const { t } = await setup('A');
    const t2 = await saveTask({ ...blankTask(t.projectId), title: 'B' });
    const t3 = await saveTask({ ...blankTask(t.projectId), title: 'C' });
    await addRound(t.id, 'in', null, R('matched'));
    await addRound(t2.id, 'in', null, R('pending'));
    void t3;
    const k = computeKPIs(await loadAll());
    expect(k.totalInstructions).toBe(3);
    expect(k.incomingFinal).toMatchObject({ num: 1, den: 1, pending: 2, insufficient: true });
  });
});

describe('TC11 mismatch caught before ordering material', () => {
  it('is a near miss, separate from actual rework', async () => {
    const { p, t } = await setup();
    await saveError({ ...blankError(p.id, t.id), kind: 'near_miss', timing: 'before', costAvoided: 12000, category: 'wrong_quantity', origin: 'engineer_process' });
    await saveError({ ...blankError(p.id, t.id), kind: 'actual', timing: 'after', costActual: 3000, category: 'wrong_location', origin: 'engineer_process' });
    const k = computeKPIs(await loadAll());
    expect(k.nearMisses).toBe(1);
    expect(k.errorsActual).toBe(1);
    expect(k.verifiedCOPQ).toBe(3000);
    expect(k.potentialAvoided).toBe(12000);
    expect(k.detectedBeforeExecution).toMatchObject({ num: 1, den: 2 });
  });
});

describe('TC12 25 mm in the original, 25 cm in the translation', () => {
  it('flags the unit difference', async () => {
    expect(compareTranslation('Core drill 25 mm at grid C3', 'เจาะรู 25 ซม. ที่กริด C3').length).toBeGreaterThan(0);
    expect(compareTranslation('Core drill 25 mm', 'เจาะรู 25 มม.')).toEqual([]);
    const { t } = await setup();
    await saveTask({ ...t, original: { ...t.original, text: 'Core drill 25 mm', translation: 'เจาะรู 25 ซม.', lang: 'en', translationLang: 'th' } });
    const d = await loadAll();
    expect(riskWarnings(d, d.tasks[0]).some((w) => w.code === 'translation_number_mismatch')).toBe(true);
  });
});

describe('quantity parsing', () => {
  it('reads units and skips codes, dates and times', () => {
    const q = extractQuantities('DB16 ยาว 10 เมตร 50 เส้น ส่ง 12/01/2027 08:30 น. แบบ A-101 Rev.03 2.5 m 1,000 kg 3 m3');
    expect(q.map((x) => `${x.num}${x.unit}`)).toEqual(['10m', '50bar', '2.5m', '1000kg', '3m3']);
    expect(extractQuantities('ขุด 3 จุด').filter((x) => !x.unit).map((x) => x.num)).toEqual([3]);
  });
});
