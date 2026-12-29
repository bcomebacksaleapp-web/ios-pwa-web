// JSON backup / restore and CSV export. Everything stays on the device unless the user shares the file.
import { getAll, write } from './db';
import { incomingRounds, relayState, summarize } from './logic/status';
import type { AllData, Attachment, StoreName } from './types';
import { STORES } from './types';

const blobToDataUrl = (b: Blob) =>
  new Promise<string>((res, rej) => {
    const r = new FileReader();
    r.onload = () => res(r.result as string);
    r.onerror = () => rej(r.error);
    r.readAsDataURL(b);
  });

async function dataUrlToBlob(u: string): Promise<Blob> {
  const [head, b64] = u.split(',');
  const type = /data:([^;]+)/.exec(head)?.[1] || 'application/octet-stream';
  const bin = atob(b64);
  const arr = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) arr[i] = bin.charCodeAt(i);
  return new Blob([arr], { type });
}

export async function exportBackup(includeFiles = true): Promise<string> {
  const out: Record<string, unknown> = { app: 'zerogap', format: 1, exportedAt: new Date().toISOString() };
  for (const s of STORES) {
    if (s === 'drafts') continue;
    const rows = await getAll<Record<string, unknown>>(s);
    if (s === 'attachments') {
      out[s] = includeFiles
        ? await Promise.all((rows as unknown as Attachment[]).map(async (a) => ({ ...a, blob: await blobToDataUrl(a.blob) })))
        : [];
    } else out[s] = rows;
  }
  return JSON.stringify(out);
}

/** Merges a backup into the device: records with the same id are replaced by the backup's copy, nothing is deleted. */
export async function importBackup(json: string): Promise<number> {
  const data = JSON.parse(json);
  if (data?.app !== 'zerogap') throw new Error('Not a ZeroGap backup file');
  const ops: { store: StoreName; put: object }[] = [];
  for (const s of STORES) {
    if (s === 'drafts' || !Array.isArray(data[s])) continue;
    for (const row of data[s]) {
      if (!row || typeof row.id !== 'string') continue;
      if (s === 'attachments' && typeof row.blob === 'string') ops.push({ store: s, put: { ...row, blob: await dataUrlToBlob(row.blob) } });
      else ops.push({ store: s, put: row });
    }
  }
  await write(ops);
  return ops.length;
}

const esc = (v: unknown) => {
  const s = v == null ? '' : String(v);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export function tasksCsv(d: AllData): string {
  const head = [
    'Record ID', 'Project Code', 'Project', 'Title', 'Category', 'Risk', 'Priority', 'Instruction Date', 'Required Date',
    'Source', 'Channel', 'Location', 'Drawing', 'Rev', 'Original (verbatim)', 'Translation', 'What I Heard', 'What I Understood',
    'Incoming Rounds', 'Incoming First Pass', 'Incoming Latest', 'Confirmed Version', 'Recipients', 'Outgoing Status',
    'Execution Status', 'Next Action', 'Created',
  ];
  const rows = d.tasks
    .slice()
    .sort((a, b) => a.createdAt - b.createdAt)
    .map((t) => {
      const p = d.projects.find((x) => x.id === t.projectId);
      const inc = summarize(incomingRounds(d, t.id));
      const v = d.versions.filter((x) => x.taskId === t.id && !x.supersededBy)[0];
      const rel = d.relays.filter((r) => r.taskId === t.id).map((r) => relayState(d, r));
      const ex = d.executions.filter((e) => e.taskId === t.id).sort((a, b) => a.createdAt - b.createdAt).pop();
      return [
        t.recordNo, p?.code, p?.name, t.title, t.category, t.risk, t.priority, t.instructionDate, t.requiredDate, t.sourceName,
        t.channel, [t.building, t.floor, t.area, t.grid].filter(Boolean).join(' / '), t.drawingNo, t.drawingRev, t.original.text,
        t.original.translation, t.received.heard, t.received.understood, inc.count, inc.first ?? '', inc.effective,
        v ? `v${v.no}` : '', rel.map((r) => `${r.relay.name}:${r.status}`).join('; '), rel.length ? rel.map((r) => r.status).join('/') : '',
        ex?.status ?? '', t.nextAction, new Date(t.createdAt).toISOString(),
      ];
    });
  return '\uFEFF' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

export function errorsCsv(d: AllData): string {
  const head = ['Detected', 'Project', 'Record', 'Category', 'Stage', 'Kind', 'Origin', 'Timing', 'Expected', 'Actual', 'Suspected Cause', 'Confirmed Root Cause', 'Evidence', 'Corrective', 'Preventive', 'Owner', 'Due', 'Status', 'Estimated Cost', 'Verified Actual Cost', 'Potential Avoided', 'Delay h'];
  const rows = d.errors.map((e) => [
    e.detectedAt, d.projects.find((p) => p.id === e.projectId)?.code, d.tasks.find((t) => t.id === e.taskId)?.recordNo, e.category, e.stage, e.kind, e.origin, e.timing,
    e.expected, e.actual, e.suspectedCause, e.rootCause, e.rootCauseEvidence, e.corrective, e.preventive, e.owner, e.due, e.resolution,
    e.costEstimated, e.costActual, e.costAvoided, e.delayHours,
  ]);
  return '\uFEFF' + [head, ...rows].map((r) => r.map(esc).join(',')).join('\r\n');
}

export function download(name: string, text: string, type: string) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}

/** iOS: share sheet lets the user save the file to Files or send it; falls back to a download. */
export async function shareOrDownload(name: string, text: string, type: string) {
  const file = new File([text], name, { type });
  const nav = navigator as Navigator & { canShare?: (d: unknown) => boolean };
  if (nav.canShare && nav.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title: name });
      return;
    } catch (e) {
      if ((e as Error).name === 'AbortError') return;
    }
  }
  download(name, text, type);
}
