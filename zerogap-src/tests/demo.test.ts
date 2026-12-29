// Demo scenarios: each shop-drawing situation shows the statuses it is meant to show, and demo data stays apart from real data.
import 'fake-indexeddb/auto';
import { beforeAll, describe, expect, it } from 'vitest';
import { clearAll } from '../src/db';
import { blankProject, blankTask, GuardError, loadAll, savePoint, saveProject, saveTask } from '../src/repo';
import { DEMO_SCENARIOS, loadDemo, removeDemo, withoutDemo } from '../src/demo';
import { chain, incomingRounds, relayState, taskSummary } from '../src/logic/status';
import { riskWarnings } from '../src/logic/rules';
import { computeKPIs } from '../src/logic/kpi';
import type { AllData } from '../src/types';

let ids: Record<string, string>;
let d: AllData;
const task = (k: string) => d.tasks.find((t) => t.id === ids[k])!;

beforeAll(async () => {
  await clearAll();
  const p = await saveProject({ ...blankProject(), name: 'Real project' });
  await saveTask({ ...blankTask(p.id), title: 'Real record' });
  ids = await loadDemo();
  d = await loadAll();
});

describe('demo scenarios', () => {
  it('builds one record per scenario', () => {
    expect(Object.keys(ids).sort()).toEqual(DEMO_SCENARIOS.map((s) => s.key).sort());
  });
  it('comment: first pass mismatch, final matched, relayed to fabricator', () => {
    const s = taskSummary(d, task('comment'));
    expect(incomingRounds(d, ids.comment).map((r) => r.status)).toEqual(['mismatch', 'matched']);
    expect(s.incoming).toBe('matched');
    expect(s.outgoing).toBe('matched');
  });
  it('partial: three rounds mismatch → partial → matched', () => {
    expect(incomingRounds(d, ids.partial).map((r) => r.status)).toEqual(['mismatch', 'partial', 'matched']);
  });
  it('fabricator: incoming matched, chain breaks at the fabricator while re-confirmation is pending', () => {
    const ch = chain(d, task('fabricator'));
    expect(ch.links[0].status).toBe('matched');
    expect(ch.firstBreak?.to).toBe('โรงงานเหล็กตัวอย่าง');
    expect(ch.firstBreak?.status).toBe('mismatch');
    expect(ch.firstBreak?.evidence?.no).toBe(1);
    expect(task('fabricator').recordNo).toMatch(/^DEMO-/);
  });
  it('superseded: revision point cannot be set to matched, execution mismatch, no root cause', async () => {
    const t = task('superseded');
    const cp = d.points.find((p) => p.taskId === t.id && p.name === 'Revision แบบ')!;
    await expect(savePoint({ ...cp, status: 'matched' })).rejects.toBeInstanceOf(GuardError);
    expect(taskSummary(d, t).execution).toBe('mismatch');
    const e = d.errors.find((x) => x.taskId === t.id)!;
    expect(e.rootCause).toBe('');
    expect(chain(d, t).links.map((l) => l.to)).toEqual(['Engineer', 'โฟร์แมนตัวอย่าง', 'ทีมติดตั้งตัวอย่าง']);
  });
  it('change: v1 superseded by a client-change v2, recipient stale', () => {
    const vs = d.versions.filter((v) => v.taskId === ids.change).sort((a, b) => a.no - b.no);
    expect(vs.map((v) => v.reason)).toEqual(['initial', 'client_change']);
    expect(vs[0].supersededBy).toBe(vs[1].id);
    expect(relayState(d, d.relays.find((r) => r.taskId === ids.change)!).status).toBe('stale');
  });
  it('unclear: flags number without unit and drawing without revision, still pending', () => {
    const codes = riskWarnings(d, task('unclear')).map((w) => w.code);
    expect(codes).toContain('number_without_unit');
    expect(codes).toContain('drawing_without_revision');
    expect(taskSummary(d, task('unclear')).incoming).toBe('pending');
  });
  it('clash: near miss caught before execution', () => {
    const e = d.errors.find((x) => x.taskId === ids.clash)!;
    expect(e.kind).toBe('near_miss');
    expect(e.timing).toBe('before');
  });
  it('fabwrong: communication matched, execution mismatch', () => {
    const s = taskSummary(d, task('fabwrong'));
    expect([s.incoming, s.outgoing, s.execution]).toEqual(['matched', 'matched', 'mismatch']);
  });
  it('translation: 25 mm vs 25 cm flagged', () => {
    expect(riskWarnings(d, task('translation')).some((w) => w.code === 'translation_number_mismatch')).toBe(true);
  });
});

describe('demo stays apart from real data', () => {
  it('real view and KPIs leave demo out', () => {
    const real = withoutDemo(d);
    expect(real.tasks.map((t) => t.title)).toEqual(['Real record']);
    expect(real.errors).toHaveLength(0);
    expect(computeKPIs(real).totalInstructions).toBe(1);
    expect(computeKPIs(d).clientChanges).toBe(1);
  });
  it('reloading does not duplicate, removing keeps real records', async () => {
    await loadDemo();
    let all = await loadAll();
    expect(all.projects.filter((p) => p.demo)).toHaveLength(1);
    expect(all.tasks).toHaveLength(DEMO_SCENARIOS.length + 1);
    await removeDemo();
    all = await loadAll();
    expect(all.tasks.map((t) => t.title)).toEqual(['Real record']);
    expect(all.rounds).toHaveLength(0);
    expect(all.errors).toHaveLength(0);
    expect(all.projects.map((p) => p.name)).toEqual(['Real project']);
  });
});
