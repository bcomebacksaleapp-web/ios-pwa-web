// KPI from verified records only. Pending is never counted as passed; numerator, denominator and pending are kept apart.
import type { AllData, Category, ErrorRec, Risk, Task } from '../types';
import { incomingRounds, relayState, summarize } from './status';

export const MIN_SAMPLE = 5;

export interface Ratio {
  num: number;
  den: number;
  pending: number;
  /** null when den is 0 */
  pct: number | null;
  insufficient: boolean;
}

export function ratio(num: number, den: number, pending = 0): Ratio {
  return { num, den, pending, pct: den ? (num / den) * 100 : null, insufficient: den < MIN_SAMPLE };
}

export interface Filter {
  projectId?: string;
  category?: Category | '';
  risk?: Risk | '';
  from?: number;
  to?: number;
}

export function filterTasks(d: AllData, f: Filter): Task[] {
  return d.tasks.filter(
    (t) =>
      (!f.projectId || t.projectId === f.projectId) &&
      (!f.category || t.category === f.category) &&
      (!f.risk || t.risk === f.risk) &&
      (!f.from || t.createdAt >= f.from) &&
      (!f.to || t.createdAt <= f.to),
  );
}

export function filterErrors(d: AllData, f: Filter, tasks: Task[]): ErrorRec[] {
  const ids = new Set(tasks.map((t) => t.id));
  const needTask = !!(f.category || f.risk);
  return d.errors.filter((e) => {
    if (f.projectId && e.projectId !== f.projectId) return false;
    if (needTask && !(e.taskId && ids.has(e.taskId))) return false;
    if (f.from && e.createdAt < f.from) return false;
    if (f.to && e.createdAt > f.to) return false;
    return true;
  });
}

export interface KPIs {
  totalInstructions: number;
  incomingFirstPass: Ratio;
  incomingFinal: Ratio;
  outgoingFirstPass: Ratio;
  outgoingFinal: Ratio;
  avgRounds: number | null;
  avgRoundsSample: number;
  execution: Ratio;
  errorsActual: number;
  nearMisses: number;
  clientChanges: number;
  detectedBeforeExecution: Ratio;
  repeatedErrorRate: Ratio;
  verifiedCOPQ: number;
  estimatedImpact: number;
  potentialAvoided: number;
  correctiveCompletion: Ratio;
}

export function computeKPIs(d: AllData, f: Filter = {}): KPIs {
  const tasks = filterTasks(d, f);
  let inDecided = 0, inFirst = 0, inFinal = 0, inPending = 0, roundsSum = 0;
  let outDecided = 0, outFirst = 0, outFinal = 0, outPending = 0;
  let exDecided = 0, exMatched = 0, exPending = 0;

  for (const t of tasks) {
    const s = summarize(incomingRounds(d, t.id));
    if (s.decided === 0) inPending++;
    else {
      inDecided++;
      roundsSum += s.count;
      if (s.first === 'matched') inFirst++;
      if (s.finalDecided === 'matched') inFinal++;
    }
    for (const r of d.relays.filter((x) => x.taskId === t.id)) {
      const st = relayState(d, r);
      if (st.summary.decided === 0) outPending++;
      else {
        outDecided++;
        if (st.summary.first === 'matched') outFirst++;
        // A recipient who confirmed an older version is not counted as matched now.
        if (st.summary.finalDecided === 'matched' && !st.stale) outFinal++;
      }
    }
    const ex = d.executions.filter((e) => e.taskId === t.id).sort((a, b) => a.createdAt - b.createdAt);
    const last = ex[ex.length - 1];
    if (!last || last.status === 'pending') {
      if (last) exPending++;
    } else {
      exDecided++;
      if (last.status === 'matched') exMatched++;
    }
  }

  const errors = filterErrors(d, f, tasks);
  // Client changes are not engineer errors; they are counted on their own.
  const eng = errors.filter((e) => e.origin !== 'client_change');
  const actual = eng.filter((e) => e.kind === 'actual');
  const near = eng.filter((e) => e.kind === 'near_miss');
  const before = eng.filter((e) => e.timing === 'before').length;
  const sorted = [...eng].sort((a, b) => a.createdAt - b.createdAt);
  const seen = new Set<string>();
  let repeated = 0;
  for (const e of sorted) {
    if (seen.has(e.category)) repeated++;
    seen.add(e.category);
  }
  const withAction = eng.filter((e) => e.corrective.trim());
  const closed = withAction.filter((e) => e.resolution === 'closed').length;

  return {
    totalInstructions: tasks.length,
    incomingFirstPass: ratio(inFirst, inDecided, inPending),
    incomingFinal: ratio(inFinal, inDecided, inPending),
    outgoingFirstPass: ratio(outFirst, outDecided, outPending),
    outgoingFinal: ratio(outFinal, outDecided, outPending),
    avgRounds: inDecided ? roundsSum / inDecided : null,
    avgRoundsSample: inDecided,
    execution: ratio(exMatched, exDecided, exPending),
    errorsActual: actual.length,
    nearMisses: near.length,
    clientChanges: errors.length - eng.length,
    detectedBeforeExecution: ratio(before, eng.length),
    repeatedErrorRate: ratio(repeated, eng.length),
    verifiedCOPQ: actual.reduce((s, e) => s + (e.costActual || 0), 0),
    estimatedImpact: eng.reduce((s, e) => s + (e.costEstimated || 0), 0),
    potentialAvoided: near.reduce((s, e) => s + (e.costAvoided || 0), 0),
    correctiveCompletion: ratio(closed, withAction.length, withAction.length - closed),
  };
}

export function countBy<T>(items: T[], key: (t: T) => string): { key: string; n: number }[] {
  const m = new Map<string, number>();
  for (const i of items) m.set(key(i), (m.get(key(i)) || 0) + 1);
  return [...m.entries()].map(([k, n]) => ({ key: k, n })).sort((a, b) => b.n - a.n);
}

/** Incoming first-pass accuracy per week (Monday start) for the last `weeks` weeks. */
export function weeklyFirstPass(d: AllData, f: Filter, weeks = 8, nowMs = Date.now()) {
  const tasks = filterTasks(d, f);
  const day = 86400000;
  const nowD = new Date(nowMs);
  const monday = new Date(nowD.getFullYear(), nowD.getMonth(), nowD.getDate() - ((nowD.getDay() + 6) % 7)).getTime();
  const out: { start: number; r: Ratio }[] = [];
  for (let i = weeks - 1; i >= 0; i--) {
    const start = monday - i * 7 * day;
    const end = start + 7 * day;
    let num = 0, den = 0, pending = 0;
    for (const t of tasks.filter((x) => x.createdAt >= start && x.createdAt < end)) {
      const s = summarize(incomingRounds(d, t.id));
      if (!s.decided) pending++;
      else {
        den++;
        if (s.first === 'matched') num++;
      }
    }
    out.push({ start, r: ratio(num, den, pending) });
  }
  return out;
}
