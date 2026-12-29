// Derived verification state. Nothing here is stored; it is always computed from the append-only history.
import type { AllData, Relay, ReqVersion, Round, Task, VStatus } from '../types';
import { cpIssues } from './checks';

export type RelayStatus = VStatus | 'stale';

export interface RoundSummary {
  count: number;
  decided: number;
  /** Status of the first round that was not Pending. null = nothing decided yet. */
  first: VStatus | null;
  /** Status of the latest round that was not Pending. */
  finalDecided: VStatus | null;
  /** Status of the very latest round ('pending' when there is none). */
  latest: VStatus;
  /** What the record stands at: a later Pending round does not clear an earlier Mismatch or Partial. */
  effective: VStatus;
  latestRound: Round | null;
  /** The round behind `effective`, used as evidence. */
  effectiveRound: Round | null;
}

export function byNo(a: Round, b: Round) {
  return a.no - b.no || a.at - b.at;
}

export function summarize(rounds: Round[]): RoundSummary {
  const rs = [...rounds].sort(byNo);
  const dec = rs.filter((r) => r.status !== 'pending');
  const last = rs[rs.length - 1] || null;
  return {
    count: rs.length,
    decided: dec.length,
    first: dec[0]?.status ?? null,
    finalDecided: dec[dec.length - 1]?.status ?? null,
    latest: last ? last.status : 'pending',
    effective:
      last && last.status === 'pending' && dec.length && dec[dec.length - 1].status !== 'matched'
        ? dec[dec.length - 1].status
        : last
          ? last.status
          : 'pending',
    latestRound: last,
    effectiveRound: last && last.status === 'pending' && dec.length && dec[dec.length - 1].status !== 'matched' ? dec[dec.length - 1] : last,
  };
}

export function incomingRounds(d: Pick<AllData, 'rounds'>, taskId: string): Round[] {
  return d.rounds.filter((r) => r.taskId === taskId && r.direction === 'in').sort(byNo);
}

export function relayRounds(d: Pick<AllData, 'rounds'>, relayId: string): Round[] {
  return d.rounds.filter((r) => r.relayId === relayId && r.direction === 'out').sort(byNo);
}

export function currentVersion(d: Pick<AllData, 'versions'>, taskId: string): ReqVersion | null {
  return d.versions.find((v) => v.taskId === taskId && !v.supersededBy) ?? null;
}

export function taskVersions(d: Pick<AllData, 'versions'>, taskId: string): ReqVersion[] {
  return d.versions.filter((v) => v.taskId === taskId).sort((a, b) => a.no - b.no);
}

export interface RelayState {
  relay: Relay;
  rounds: Round[];
  summary: RoundSummary;
  /** Latest decided round relayed an older requirement version: the recipient must confirm again. */
  stale: boolean;
  status: RelayStatus;
}

export function relayState(d: Pick<AllData, 'rounds' | 'versions'>, relay: Relay): RelayState {
  const rounds = relayRounds(d, relay.id);
  const summary = summarize(rounds);
  const cur = currentVersion(d, relay.taskId);
  const lastDecided = [...rounds].reverse().find((r) => r.status !== 'pending');
  const stale = !!(cur && lastDecided && lastDecided.versionId && lastDecided.versionId !== cur.id);
  return { relay, rounds, summary, stale, status: stale ? 'stale' : summary.effective };
}

const RANK: Record<RelayStatus, number> = { mismatch: 4, stale: 3, partial: 2, pending: 1, matched: 0 };

export function worst(statuses: RelayStatus[]): RelayStatus | 'none' {
  if (!statuses.length) return 'none';
  return statuses.reduce((a, b) => (RANK[b] > RANK[a] ? b : a));
}

export interface TaskSummary {
  incoming: VStatus;
  incomingRounds: number;
  confirmed: ReqVersion | null;
  outgoing: RelayStatus | 'none';
  relays: RelayState[];
  execution: VStatus | 'none';
  cpIssueCount: number;
  openErrors: number;
  /** Something is a Mismatch and has not been resolved by a later Matched round. */
  unresolvedMismatch: boolean;
}

export function taskSummary(d: AllData, task: Task): TaskSummary {
  const inc = summarize(incomingRounds(d, task.id));
  const relays = d.relays.filter((r) => r.taskId === task.id).map((r) => relayState(d, r));
  const ex = d.executions.filter((e) => e.taskId === task.id).sort((a, b) => a.createdAt - b.createdAt);
  const pts = d.points.filter((p) => p.taskId === task.id);
  const cpIssueCount = pts.filter((p) => p.status !== 'na' && cpIssues(p, task).length > 0).length;
  const execution = ex.length ? ex[ex.length - 1].status : 'none';
  const outgoing = worst(relays.map((r) => r.status));
  return {
    incoming: inc.effective,
    incomingRounds: inc.count,
    confirmed: currentVersion(d, task.id),
    outgoing,
    relays,
    execution,
    cpIssueCount,
    openErrors: d.errors.filter((e) => e.taskId === task.id && e.resolution !== 'closed').length,
    unresolvedMismatch:
      inc.effective === 'mismatch' || relays.some((r) => r.status === 'mismatch') || execution === 'mismatch' ||
      pts.some((p) => p.status === 'mismatch' && !p.disposition),
  };
}

export interface ChainLink {
  from: string;
  to: string;
  status: RelayStatus;
  /** Round that shows the status, as evidence. */
  evidence: Round | null;
  relayId: string | null;
}

/** The communication chain: Client → Engineer → recipients (→ their recipients). */
export function chain(d: AllData, task: Task, engineerLabel = 'Engineer'): { links: ChainLink[]; firstBreak: ChainLink | null } {
  const inc = summarize(incomingRounds(d, task.id));
  const links: ChainLink[] = [
    {
      from: task.sourceName || 'Client',
      to: engineerLabel,
      status: inc.effective,
      evidence: inc.effectiveRound,
      relayId: null,
    },
  ];
  const relays = d.relays.filter((r) => r.taskId === task.id).sort((a, b) => a.createdAt - b.createdAt);
  const name = (id: string | null) => (id ? relays.find((r) => r.id === id)?.name || '?' : engineerLabel);
  // Walk breadth-first from the engineer so the order follows the chain.
  const queue: (string | null)[] = [null];
  const seen = new Set<string>();
  while (queue.length) {
    const up = queue.shift()!;
    for (const r of relays.filter((x) => x.upstreamId === up)) {
      if (seen.has(r.id)) continue;
      seen.add(r.id);
      const st = relayState(d, r);
      links.push({ from: name(up), to: r.name, status: st.status, evidence: st.summary.effectiveRound, relayId: r.id });
      queue.push(r.id);
    }
  }
  // Recipients whose upstream was removed still show, hanging off the engineer.
  for (const r of relays.filter((x) => !seen.has(x.id))) {
    const st = relayState(d, r);
    links.push({ from: engineerLabel, to: r.name, status: st.status, evidence: st.summary.effectiveRound, relayId: r.id });
  }
  const firstBreak = links.find((l) => l.status === 'mismatch' || l.status === 'partial' || l.status === 'stale') ?? null;
  return { links, firstBreak };
}
