// Drawing Compare: finds lines, arcs and texts that were added or removed between two revisions,
// groups them into numbered change areas, draws them over the drawing and builds a Revision Report.
// Pure geometry here (no DOM in diffScenes) so it can be tested in node.

const TAU = Math.PI * 2;

function prims(scene, tol) {
  // every line segment and arc of the drawing (fills and hatches are left out: they repeat the outlines)
  const out = [];
  let pid = 0;
  const q = v => Math.round(v / tol);
  const qa = v => Math.round(v * 2000); // angles to ~0.0005 rad
  for (const ch of scene.chunks) {
    if (ch.kind !== 0) continue;
    const o = ch.ops; let k = 0;
    while (k < o.length) {
      const t = o[k++];
      if (t === 1) {
        const closed = o[k++], n = o[k++], id = ++pid;
        const seg = (i, j) => {
          const x1 = o[k + 2 * i], y1 = o[k + 2 * i + 1], x2 = o[k + 2 * j], y2 = o[k + 2 * j + 1];
          let a = [q(x1), q(y1)], b = [q(x2), q(y2)];
          if (a[0] === b[0] && a[1] === b[1]) return;
          if (a[0] > b[0] || (a[0] === b[0] && a[1] > b[1])) { const s = a; a = b; b = s; }
          out.push({ k: 'L' + a[0] + ',' + a[1] + ',' + b[0] + ',' + b[1], t: 1, pid: id, g: [x1, y1, x2, y2], layer: ch.layer,
            b: [Math.min(x1, x2), Math.min(y1, y2), Math.max(x1, x2), Math.max(y1, y2)] });
        };
        for (let j = 1; j < n; j++) seg(j - 1, j);
        if (closed && n > 2) seg(n - 1, 0);
        k += 2 * n;
      } else if (t === 2) {
        const cx = o[k], cy = o[k + 1], r = o[k + 2]; let a0 = o[k + 3], a1 = o[k + 4]; k += 5;
        if (!(r > 0)) continue;
        let key;
        if (a1 - a0 >= TAU - 1e-6) { key = 'C' + q(cx) + ',' + q(cy) + ',' + q(r); a0 = 0; a1 = TAU; }
        else { const n0 = ((a0 % TAU) + TAU) % TAU; key = 'A' + q(cx) + ',' + q(cy) + ',' + q(r) + ',' + qa(n0) + ',' + qa(a1 - a0); }
        out.push({ k: key, t: 2, pid: ++pid, g: [cx, cy, r, a0, a1], layer: ch.layer, b: [cx - r, cy - r, cx + r, cy + r] });
      } else break;
    }
  }
  return out;
}

function texts(scene, tol) {
  const q = v => Math.round(v / tol);
  return scene.texts.map(t => {
    const s = t.lines.join('\n').trim();
    // box of the text block, from its anchor (ha: left, centre, right; va: baseline, bottom, middle, top)
    const n = t.lines.length, gap = t.h * (t.lh || 1.6667), w = t.w || t.h * s.length * 0.6;
    const blockH = t.h + (n - 1) * gap, full = blockH + t.h * 0.22;
    const x0 = t.ha === 1 ? -w / 2 : t.ha === 2 ? -w : 0;
    const top = t.va === 3 ? 0 : t.va === 2 ? blockH / 2 : t.va === 1 ? full : t.h;
    const c = Math.cos(t.rot || 0), sn = Math.sin(t.rot || 0);
    const P = [[x0, top], [x0 + w, top], [x0, top - full], [x0 + w, top - full]].map(([u, v]) => [t.x + u * c - v * sn, t.y + u * sn + v * c]);
    const xs = P.map(q => q[0]), ys = P.map(q => q[1]);
    return { k: 'T' + q(t.x) + ',' + q(t.y) + ',' + s, s, x: t.x, y: t.y, h: t.h, layer: t.layer,
      b: [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)] };
  }).filter(t => t.s);
}

// items that only moved by less than a tolerance land in neighbouring buckets; match those in a second pass
function fuzzyPair(A, B, tol) {
  if (!A.length || !B.length) return;
  const cs = tol * 4, cell = it => Math.round(((it.b[0] + it.b[2]) / 2) / cs) + ':' + Math.round(((it.b[1] + it.b[3]) / 2) / cs);
  const grid = new Map();
  for (const a of A) { const c = cell(a); let l = grid.get(c); if (!l) grid.set(c, l = []); l.push(a); }
  const near = (a, b) => a.t === b.t && a.b.every((v, i) => Math.abs(v - b.b[i]) <= tol * 2) && (a.t !== 'T' || a.s === b.s);
  for (const b of B) {
    const cx = Math.round(((b.b[0] + b.b[2]) / 2) / cs), cy = Math.round(((b.b[1] + b.b[3]) / 2) / cs);
    let hit = null;
    for (let i = -1; i <= 1 && !hit; i++) for (let j = -1; j <= 1 && !hit; j++) {
      const l = grid.get((cx + i) + ':' + (cy + j)); if (!l) continue;
      const idx = l.findIndex(a => !a.matched && near(a, b)); if (idx >= 0) hit = l[idx];
    }
    if (hit) { hit.matched = true; b.matched = true; }
  }
}

function multisetDiff(A, B) {
  const m = new Map();
  for (const a of A) { let l = m.get(a.k); if (!l) m.set(a.k, l = []); l.push(a); }
  const added = [];
  let same = 0;
  for (const b of B) { const l = m.get(b.k); if (l && l.length) { l.pop(); same++; } else added.push(b); }
  const removed = []; for (const l of m.values()) removed.push(...l);
  return { added, removed, same };
}

// one polyline, ellipse or spline counts as one line however many segments it was drawn with
const lines = list => new Set(list.map(x => x.pid)).size;

export function diffScenes(A, B) {
  const e = [Math.min(A.extents[0], B.extents[0]), Math.min(A.extents[1], B.extents[1]), Math.max(A.extents[2], B.extents[2]), Math.max(A.extents[3], B.extents[3])];
  const W = Math.max(e[2] - e[0], e[3] - e[1], 1e-6);
  const tol = W * 5e-7;
  // geometry
  let g = multisetDiff(prims(A, tol), prims(B, tol));
  for (const it of [...g.added, ...g.removed]) it.t = it.t === 1 ? 'L' : 'A';
  fuzzyPair(g.removed, g.added, tol);
  const added = g.added.filter(x => !x.matched), removed = g.removed.filter(x => !x.matched);
  const same = g.same + (g.added.length - added.length);
  // texts
  const ta = texts(A, tol), tb = texts(B, tol);
  const td = multisetDiff(ta, tb);
  for (const it of [...td.added, ...td.removed]) it.t = 'T';
  fuzzyPair(td.removed, td.added, tol);
  let tAdd = td.added.filter(x => !x.matched), tRem = td.removed.filter(x => !x.matched);
  // the same spot with other words = an edited text
  const changed = [];
  if (tAdd.length && tRem.length) {
    const used = new Set();
    for (const n of tAdd) {
      const o = tRem.find(r => !used.has(r) && Math.hypot(r.x - n.x, r.y - n.y) <= Math.max(n.h, r.h) * 1.2);
      if (o) { used.add(o); n.was = o.s; n.old = o; changed.push(n); }
    }
    tAdd = tAdd.filter(n => !n.was); tRem = tRem.filter(r => !used.has(r));
  }
  for (const c of changed) c.t = 'X';
  const all = [...added.map(x => (x.op = '+', x)), ...removed.map(x => (x.op = '-', x)), ...tAdd.map(x => (x.op = '+', x)), ...tRem.map(x => (x.op = '-', x)), ...changed.map(x => (x.op = '~', x))];
  // group radius follows the text size of the drawing (about 20 text heights), so one sheet's changes don't merge into one
  const hs = B.texts.map(t => t.h).filter(h => h > 0).sort((p, q) => p - q), mh = hs.length ? hs[hs.length >> 1] : 0;
  const R = Math.min(Math.max(mh * 20 || W * 0.008, W * 0.002), W * 0.02);
  const areas = cluster(all, W, R);
  const total = same + added.length + removed.length;
  return {
    tol, extents: e, areas, items: all,
    counts: { same, added: lines(added), removed: lines(removed), textAdded: tAdd.length, textRemoved: tRem.length, textChanged: changed.length, areas: areas.length },
    common: total ? same / total : 1,
  };
}

function cluster(items, W, R) {
  // nearby changes become one area: occupied grid cells joined with their 8 neighbours
  if (!items.length) return [];
  // items whose boxes (grown by half the radius) share a grid cell join the same area
  const par = items.map((_, i) => i);
  const find = i => { while (par[i] !== i) i = par[i] = par[par[i]]; return i; };
  const cells = new Map(), h = R / 2;
  items.forEach((it, idx) => {
    let i0 = Math.floor((it.b[0] - h) / R), i1 = Math.floor((it.b[2] + h) / R), j0 = Math.floor((it.b[1] - h) / R), j1 = Math.floor((it.b[3] + h) / R);
    if ((i1 - i0 + 1) * (j1 - j0 + 1) > 400) { const ci = Math.floor((it.b[0] + it.b[2]) / 2 / R), cj = Math.floor((it.b[1] + it.b[3]) / 2 / R); i0 = i1 = ci; j0 = j1 = cj; }
    for (let i = i0; i <= i1; i++) for (let j = j0; j <= j1; j++) {
      const k = i + ':' + j, o = cells.get(k);
      if (o === undefined) cells.set(k, idx); else { const a = find(o), b = find(idx); if (a !== b) par[a] = b; }
    }
  });
  const byRoot = new Map();
  items.forEach((it, i) => { const r = find(i); let g = byRoot.get(r); if (!g) byRoot.set(r, g = []); g.push(it); });
  const groups = [...byRoot.values()];
  const areas = groups.map(g => {
    const b = [Infinity, Infinity, -Infinity, -Infinity];
    const c = { added: 0, removed: 0, textAdded: 0, textRemoved: 0, textChanged: 0 };
    const layers = new Map(), words = [], addP = new Set(), remP = new Set();
    for (const it of g) {
      // a single huge line (a grid line moved) should not make the area span the sheet
      b[0] = Math.min(b[0], it.b[0]); b[1] = Math.min(b[1], it.b[1]); b[2] = Math.max(b[2], it.b[2]); b[3] = Math.max(b[3], it.b[3]);
      if (it.t === 'X') { c.textChanged++; if (words.length < 4) words.push({ from: it.was, to: it.s }); }
      else if (it.t === 'T') { it.op === '+' ? c.textAdded++ : c.textRemoved++; if (words.length < 4) words.push(it.op === '+' ? { to: it.s } : { from: it.s }); }
      else (it.op === '+' ? addP : remP).add(it.pid);
      layers.set(it.layer, (layers.get(it.layer) || 0) + 1);
    }
    c.added = addP.size; c.removed = remP.size;
    const pad = Math.max((b[2] - b[0]), (b[3] - b[1]), W * 0.004) * 0.12;
    return { b: [b[0] - pad, b[1] - pad, b[2] + pad, b[3] + pad], c, n: g.length, items: g,
      layers: [...layers].sort((x, y) => y[1] - x[1]).slice(0, 3).map(x => x[0]), words };
  });
  // number them like reading a sheet: top band first, left to right
  const band = R * 4;
  areas.sort((p, q) => Math.round(-p.b[3] / band) - Math.round(-q.b[3] / band) || p.b[0] - q.b[0]);
  areas.forEach((a, i) => a.no = i + 1);
  return areas;
}

export function areaText(a) {
  const c = a.c, p = [];
  if (c.added) p.push('เพิ่ม ' + c.added + ' เส้น');
  if (c.removed) p.push('ลบ ' + c.removed + ' เส้น');
  if (c.textChanged) p.push('แก้ข้อความ ' + c.textChanged);
  if (c.textAdded) p.push('ข้อความใหม่ ' + c.textAdded);
  if (c.textRemoved) p.push('ข้อความหาย ' + c.textRemoved);
  return p.join(' · ');
}

/* ---------------- drawing the changes ---------------- */
export const ADD = '#2fbf71', REM = '#ff4d4f', CLOUD = '#f5a524';

export function drawChanges(ctx, view, res, opt = {}) {
  const { cx, cy, s, W, H, dpr } = view;
  const X = x => (W / 2 + (x - cx) * s), Y = y => (H / 2 - (y - cy) * s);
  ctx.save();
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  // fade the unchanged drawing so the changes stand out
  ctx.fillStyle = opt.light ? 'rgba(255,255,255,.62)' : 'rgba(13,17,23,.6)';
  ctx.fillRect(0, 0, W, H);
  const hw = W / 2 / s, hh = H / 2 / s, vis = b => !(b[2] < cx - hw || b[0] > cx + hw || b[3] < cy - hh || b[1] > cy + hh);
  const show = opt.show || { '+': true, '-': true };
  ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  for (const op of ['-', '+']) {
    if (!show[op]) continue;
    ctx.strokeStyle = op === '+' ? ADD : REM; ctx.lineWidth = (opt.lw || 1.8);
    ctx.beginPath();
    for (const it of res.items) {
      if (it.op !== op || it.t === 'T' || it.t === 'X' || !vis(it.b)) continue;
      const g = it.g;
      if (it.t === 'L') { ctx.moveTo(X(g[0]), Y(g[1])); ctx.lineTo(X(g[2]), Y(g[3])); }
      else { const x0 = X(g[0] + g[2] * Math.cos(g[3])), y0 = Y(g[1] + g[2] * Math.sin(g[3])); ctx.moveTo(x0, y0); ctx.arc(X(g[0]), Y(g[1]), g[2] * s, -g[3], -g[4], true); }
    }
    ctx.stroke();
  }
  // texts: a box round each text that came, went or changed
  ctx.lineWidth = 1.4;
  for (const it of res.items) {
    if ((it.t !== 'T' && it.t !== 'X') || !vis(it.b)) continue;
    const col = it.t === 'X' ? CLOUD : it.op === '+' ? ADD : REM;
    if (it.t === 'T' && !show[it.op]) continue;
    const x = X(it.b[0]), y = Y(it.b[3]), w = (it.b[2] - it.b[0]) * s, h = (it.b[3] - it.b[1]) * s;
    ctx.strokeStyle = col; ctx.fillStyle = col + '26';
    ctx.beginPath(); ctx.rect(x - 2, y - 2, Math.max(w, 3) + 4, Math.max(h, 3) + 4); ctx.fill(); ctx.stroke();
  }
  // revision clouds round each area, with its number
  const hitBoxes = [];
  for (const a of res.areas) {
    if (!vis(a.b)) continue;
    let x0 = X(a.b[0]), y0 = Y(a.b[3]), x1 = X(a.b[2]), y1 = Y(a.b[1]);
    const mn = 26; if (x1 - x0 < mn) { const m = (x0 + x1) / 2; x0 = m - mn / 2; x1 = m + mn / 2; } if (y1 - y0 < mn) { const m = (y0 + y1) / 2; y0 = m - mn / 2; y1 = m + mn / 2; }
    const sel = opt.sel === a.no;
    cloud(ctx, x0, y0, x1, y1, sel ? 3 : 2, sel ? '#ffd166' : CLOUD);
    const r = 12, bx = x0, by = y0;
    ctx.fillStyle = sel ? '#ffd166' : CLOUD; ctx.beginPath(); ctx.arc(bx, by, r, 0, TAU); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = '700 12px ' + (opt.font || 'sans-serif'); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(String(a.no), bx, by + 0.5);
    hitBoxes.push({ no: a.no, x: x0 - r, y: y0 - r, w: x1 - x0 + r * 2, h: y1 - y0 + r * 2 });
  }
  ctx.restore();
  return hitBoxes;
}

function cloud(ctx, x0, y0, x1, y1, lw, col) {
  // a revision cloud: small arcs bulging out along each side of the box
  const per = 2 * ((x1 - x0) + (y1 - y0)), n = Math.max(8, Math.round(per / 22));
  const pts = [];
  for (let i = 0; i < n; i++) {
    let d = (i / n) * per, x, y;
    if (d < x1 - x0) { x = x0 + d; y = y0; } else if ((d -= x1 - x0) < y1 - y0) { x = x1; y = y0 + d; }
    else if ((d -= y1 - y0) < x1 - x0) { x = x1 - d; y = y1; } else { d -= x1 - x0; x = x0; y = y1 - d; }
    pts.push([x, y]);
  }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  ctx.strokeStyle = col; ctx.lineWidth = lw; ctx.beginPath();
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const cxm = (a[0] + b[0]) / 2, cym = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    // control point pushed away from the box centre
    let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; if ((cxm - mx) * nx + (cym - my) * ny < 0) { nx = -nx; ny = -ny; }
    if (i === 0) ctx.moveTo(a[0], a[1]);
    ctx.quadraticCurveTo(cxm + nx * L * 0.55, cym + ny * L * 0.55, b[0], b[1]);
  }
  ctx.stroke();
}

/* ---------------- Revision Report ---------------- */
// pages of A4 (portrait, 1240 x 1754 px), first page = summary + whole sheet, then 6 close-ups a page
export async function buildReport(R, res, meta) {
  const PW = 1240, PH = 1754, M = 60, FONT = meta.font || 'sans-serif';
  const pages = [];
  const page = () => { const c = document.createElement('canvas'); c.width = PW; c.height = PH; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, PW, PH); return [c, x]; };
  const viewFor = (b, w, h, padK = 1.15) => {
    const bw = Math.max(b[2] - b[0], 1e-9), bh = Math.max(b[3] - b[1], 1e-9);
    return { cx: (b[0] + b[2]) / 2, cy: (b[1] + b[3]) / 2, s: Math.min(w / (bw * padK), h / (bh * padK)), W: w, H: h, dpr: 1 };
  };
  const shot = (b, w, h, sel, padK) => {
    const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d');
    const v = viewFor(b, w, h, padK);
    R.draw(x, v, { light: true, hidden: meta.hidden });
    drawChanges(x, v, res, { light: true, sel, font: FONT, lw: 2 });
    return c;
  };
  const footer = (x, n, of) => {
    x.fillStyle = '#6e7781'; x.font = '20px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.fillText('DWG Viewer · Revision Report · ' + meta.date, M, PH - 34);
    x.textAlign = 'right'; x.fillText('หน้า ' + n + '/' + of, PW - M, PH - 34);
  };
  const wrap = (x, t, maxW) => { const out = []; let line = ''; for (const ch of [...t]) { if (x.measureText(line + ch).width > maxW && line) { out.push(line); line = ch; } else line += ch; } if (line) out.push(line); return out; };
  const per = 6, MAXD = 48, shown = res.areas.slice(0, MAXD), nDetail = Math.ceil(shown.length / per), total = 1 + nDetail;

  // page 1
  {
    const [c, x] = page();
    x.fillStyle = '#0b1f33'; x.fillRect(0, 0, PW, 150);
    x.fillStyle = '#f5a524'; x.fillRect(0, 150, PW, 6);
    x.fillStyle = '#fff'; x.textBaseline = 'alphabetic'; x.textAlign = 'left';
    x.font = '700 50px ' + FONT; x.fillText('Revision Report', M, 84);
    x.font = '24px ' + FONT; x.fillStyle = '#c9d4e0'; x.fillText('เปรียบเทียบแบบ ' + meta.date, M, 124);
    let y = 210;
    x.fillStyle = '#57606a'; x.font = '22px ' + FONT;
    const row = (lab, val, col) => { x.fillStyle = '#57606a'; x.font = '22px ' + FONT; x.fillText(lab, M, y); x.fillStyle = col || '#1f2328'; x.font = '600 24px ' + FONT; const ls = wrap(x, val, PW - M * 2 - 220); ls.forEach((l, i) => x.fillText(l, M + 220, y + i * 32)); y += 32 * ls.length + 14; };
    row('แบบเก่า (เดิม)', meta.oldName, REM);
    row('แบบใหม่', meta.newName, '#1a7f37');
    y += 10;
    const k = res.counts;
    const tiles = [['จุดที่เปลี่ยน', k.areas, CLOUD], ['เส้นที่เพิ่ม', k.added, ADD], ['เส้นที่ลบ', k.removed, REM], ['ข้อความที่แก้', k.textChanged + k.textAdded + k.textRemoved, '#57606a']];
    const tw = (PW - M * 2 - 30 * 3) / 4;
    tiles.forEach(([lab, v, col], i) => {
      const tx = M + i * (tw + 30);
      x.fillStyle = '#f6f8fa'; x.beginPath(); x.roundRect ? x.roundRect(tx, y, tw, 130, 16) : x.rect(tx, y, tw, 130); x.fill();
      x.fillStyle = col; x.fillRect(tx, y, 8, 130);
      x.fillStyle = '#1f2328'; x.font = '700 52px ' + FONT; x.fillText(v.toLocaleString('en-US'), tx + 28, y + 70);
      x.fillStyle = '#57606a'; x.font = '22px ' + FONT; x.fillText(lab, tx + 28, y + 108);
    });
    y += 160;
    if (meta.warn) { x.fillStyle = '#9a6700'; x.font = '22px ' + FONT; wrap(x, meta.warn, PW - M * 2).forEach(l => { x.fillText(l, M, y); y += 30; }); y += 6; }
    // whole sheet
    const ih = PH - y - 300;
    const ov = res.areas.reduce((u, ar) => [Math.min(u[0], ar.b[0]), Math.min(u[1], ar.b[1]), Math.max(u[2], ar.b[2]), Math.max(u[3], ar.b[3])], res.extents.slice());
    const img = shot(ov, PW - M * 2, ih, null, 1.08);
    x.drawImage(img, M, y); x.strokeStyle = '#d0d7de'; x.lineWidth = 2; x.strokeRect(M, y, PW - M * 2, ih);
    y += ih + 36;
    // legend
    const leg = [[ADD, 'เส้นที่เพิ่มในแบบใหม่'], [REM, 'เส้นที่ลบออกจากแบบเก่า'], [CLOUD, 'จุดที่เปลี่ยน และข้อความที่แก้']];
    let lx = M; x.font = '22px ' + FONT;
    for (const [col, t] of leg) { x.fillStyle = col; x.fillRect(lx, y - 16, 34, 8); x.fillStyle = '#1f2328'; x.fillText(t, lx + 46, y - 6); lx += 46 + x.measureText(t).width + 40; }
    y += 40;
    x.fillStyle = '#57606a'; x.font = '20px ' + FONT;
    const notes = [...(res.areas.length > MAXD ? ['มีจุดที่เปลี่ยน ' + res.areas.length + ' จุด รายงานนี้แสดงภาพขยาย ' + MAXD + ' จุดแรก ดูจุดที่เหลือในแอป'] : []), 'เทียบเฉพาะเส้น เส้นโค้ง วงกลม และข้อความใน Model space ไม่รวมลายแฮทช์และสีพื้น',
      'ถ้าเส้นเดิมถูกแบ่งเป็นหลายท่อน หรือเปลี่ยนแค่เลเยอร์หรือสี จะไม่นับเป็นการแก้แบบ'];
    for (const n of notes) { wrap(x, '• ' + n, PW - M * 2).forEach(l => { x.fillText(l, M, y); y += 28; }); }
    footer(x, 1, total); pages.push(c);
  }
  // close-ups
  for (let p = 0; p < nDetail; p++) {
    const [c, x] = page();
    x.fillStyle = '#0b1f33'; x.fillRect(0, 0, PW, 90); x.fillStyle = '#f5a524'; x.fillRect(0, 90, PW, 4);
    x.fillStyle = '#fff'; x.font = '700 32px ' + FONT; x.textAlign = 'left'; x.textBaseline = 'alphabetic';
    x.fillText('รายละเอียดจุดที่เปลี่ยน', M, 58);
    const cw = (PW - M * 2 - 40) / 2, chH = 400, capH = 110;
    shown.slice(p * per, p * per + per).forEach((a, i) => {
      const col = i % 2, rowI = Math.floor(i / 2), x0 = M + col * (cw + 40), y0 = 130 + rowI * (chH + capH + 30);
      const img = shot(a.b, Math.round(cw), chH, a.no, 1.6);
      x.drawImage(img, x0, y0); x.strokeStyle = '#d0d7de'; x.lineWidth = 2; x.strokeRect(x0, y0, cw, chH);
      x.fillStyle = CLOUD; x.beginPath(); x.arc(x0 + 30, y0 + chH + 40, 22, 0, TAU); x.fill();
      x.fillStyle = '#111'; x.font = '700 24px ' + FONT; x.textAlign = 'center'; x.textBaseline = 'middle'; x.fillText(String(a.no), x0 + 30, y0 + chH + 41);
      x.textAlign = 'left'; x.textBaseline = 'alphabetic';
      x.fillStyle = '#1f2328'; x.font = '600 22px ' + FONT;
      wrap(x, areaText(a) || 'มีการเปลี่ยน', cw - 70).slice(0, 2).forEach((l, j) => x.fillText(l, x0 + 64, y0 + chH + 36 + j * 28));
      x.fillStyle = '#57606a'; x.font = '19px ' + FONT;
      const extra = a.words.length ? a.words.map(w => w.from && w.to ? '"' + w.from + '" เป็น "' + w.to + '"' : w.to ? 'ใหม่ "' + w.to + '"' : 'หาย "' + w.from + '"').join(', ')
        : 'เลเยอร์ ' + a.layers.join(', ');
      wrap(x, extra.replace(/\n/g, ' '), cw - 70).slice(0, 2).forEach((l, j) => x.fillText(l, x0 + 64, y0 + chH + 92 + j * 24));
    });
    footer(x, p + 2, total); pages.push(c);
  }
  return Promise.all(pages.map(c => new Promise(ok => c.toBlob(ok, 'image/png'))));
}
