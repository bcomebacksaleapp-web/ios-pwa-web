// scene.js — turns a LibreDWG DwgDatabase (model space) into flat, drawable data.
// Runs inside the parser worker (and in Node tests). No DOM needed.
// Output coordinates are world (drawing) units.

export const ACI = '000000,ff0000,ffff00,00ff00,00ffff,0000ff,ff00ff,ffffff,808080,c0c0c0,ff0000,ff7f7f,a50000,a55252,7f0000,7f3f3f,4c0000,4c2626,260000,261313,ff3f00,ff9f7f,a52900,a56752,7f1f00,7f4f3f,4c1300,4c2f26,260900,261713,ff7f00,ffbf7f,a55200,a57c52,7f3f00,7f5f3f,4c2600,4c3926,261300,261c13,ffbf00,ffdf7f,a57c00,a59152,7f5f00,7f6f3f,4c3900,4c4226,261c00,262113,ffff00,ffff7f,a5a500,a5a552,7f7f00,7f7f3f,4c4c00,4c4c26,262600,262613,bfff00,dfff7f,7ca500,91a552,5f7f00,6f7f3f,394c00,424c26,1c2600,212613,7fff00,bfff7f,52a500,7ca552,3f7f00,5f7f3f,264c00,394c26,132600,1c2613,3fff00,9fff7f,29a500,67a552,1f7f00,4f7f3f,134c00,2f4c26,092600,172613,00ff00,7fff7f,00a500,52a552,007f00,3f7f3f,004c00,264c26,002600,132613,00ff3f,7fff9f,00a529,52a567,007f1f,3f7f4f,004c13,264c2f,002609,135817,00ff7f,7fffbf,00a552,52a57c,007f3f,3f7f5f,004c26,264c39,002613,13581c,00ffbf,7fffdf,00a57c,52a591,007f5f,3f7f6f,004c39,264c42,00261c,135858,00ffff,7fffff,00a5a5,52a5a5,007f7f,3f7f7f,004c4c,264c4c,002626,135858,00bfff,7fdfff,007ca5,5291a5,005f7f,3f6f7f,00394c,26427e,001c26,135858,007fff,7fbfff,0052a5,527ca5,003f7f,3f5f7f,00264c,26397e,001326,131c58,003fff,7f9fff,0029a5,5267a5,001f7f,3f4f7f,00134c,262f7e,000926,131758,0000ff,7f7fff,0000a5,5252a5,00007f,3f3f7f,00004c,26267e,000026,131358,3f00ff,9f7fff,2900a5,6752a5,1f007f,4f3f7f,13004c,2f267e,090026,171358,7f00ff,bf7fff,5200a5,7c52a5,3f007f,5f3f7f,26004c,39267e,130026,1c1358,bf00ff,df7fff,7c00a5,9152a5,5f007f,6f3f7f,39004c,42264c,1c0026,581358,ff00ff,ff7fff,a500a5,a552a5,7f007f,7f3f7f,4c004c,4c264c,260026,581358,ff00bf,ff7fdf,a5007c,a55291,7f005f,7f3f6f,4c0039,4c2642,26001c,581358,ff007f,ff7fbf,a50052,a5527c,7f003f,7f3f5f,4c0026,4c2639,260013,58131c,ff003f,ff7f9f,a50029,a55267,7f001f,7f3f4f,4c0013,4c262f,260009,581317,000000,656565,666666,999999,cccccc,ffffff'.split(',');

const TAU = Math.PI * 2;
const MAX_DEPTH = 12;
const MAX_PRIMS = 4e6; // safety cap on emitted primitives

const ID = [1, 0, 0, 1, 0, 0]; // affine [a,b,c,d,e,f]: x'=a*x+c*y+e, y'=b*x+d*y+f
const mul = (m, n) => [
  m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
  m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
  m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
const tx = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
const det = m => m[0] * m[3] - m[1] * m[2];
// similarity = uniform scale + rotation (+ mirror); arcs stay arcs
const isSim = m => Math.abs(Math.hypot(m[0], m[1]) - Math.hypot(m[2], m[3])) < 1e-9 * (Math.hypot(m[0], m[1]) + 1e-300) && Math.abs(m[0] * m[2] + m[1] * m[3]) < 1e-9 * (m[0] * m[0] + m[1] * m[1] + 1e-300);

const hex6 = n => '#' + (n & 0xffffff).toString(16).padStart(6, '0');
const aciHex = i => '#' + (ACI[i] || 'ffffff');

// --- text helpers --------------------------------------------------------
const uDecode = s => s.replace(/\\U\+([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)))
  .replace(/\\M\+[0-9A-Fa-f]([0-9A-Fa-f]{4})/g, (_, h) => String.fromCharCode(parseInt(h, 16)));
const percent = s => s.replace(/%%[cC]/g, 'Ø').replace(/%%[dD]/g, '°').replace(/%%[pP]/g, '±')
  .replace(/%%[uUoO]/g, '').replace(/%%(\d{3})/g, (_, n) => String.fromCharCode(+n)).replace(/%%%/g, '%');
export function plainText(s) { return percent(uDecode(String(s || ''))); }
export function mtextLines(s) {
  s = uDecode(String(s || ''));
  s = s.replace(/\\S([^;]*?)[\^#\/]([^;]*?);/g, '$1/$2') // stacked fractions
    .replace(/\\P/g, '\n').replace(/\\X/g, '\n')
    .replace(/\\[LOlo]/g, '')
    .replace(/\\[Ff][^;]*;/g, '')
    .replace(/\\[KkCcHhWwTtAaQqp][^;\\]*;/g, '')
    .replace(/\\~/g, '\u00a0').replace(/\\\\/g, '\\').replace(/\\\{/g, '\u0001').replace(/\\\}/g, '\u0002')
    .replace(/[{}]/g, '').replace(/\u0001/g, '{').replace(/\u0002/g, '}');
  return percent(s).split('\n').map(l => l.replace(/\s+$/, ''));
}
// rough advance width in text-height units (Thai combining marks take no width)
const isMark = c => (c === 0x0e31 || (c >= 0x0e34 && c <= 0x0e3a) || (c >= 0x0e47 && c <= 0x0e4e));
export function approxWidth(str) {
  let w = 0;
  for (const ch of str) { const c = ch.codePointAt(0); if (isMark(c)) continue; w += c > 0x2e80 ? 1 : (ch === ' ' ? 0.35 : (/[A-Z0-9]/.test(ch) ? 0.72 : 0.58)); }
  return w * 1.25; // drawn font is 1.38x the cap height (see draw.js)
}
function wrap(lines, maxW) { // maxW in text-height units
  if (!(maxW > 0)) return lines;
  const out = [];
  for (const line of lines) {
    if (approxWidth(line) <= maxW * 1.02) { out.push(line); continue; }
    let cur = '';
    const parts = line.split(/(\s+)/);
    for (const p of parts) {
      const t = cur + p;
      if (approxWidth(t) <= maxW || !cur.trim()) { cur = t; continue; }
      out.push(cur.replace(/\s+$/, '')); cur = p.replace(/^\s+/, '');
    }
    // hard-break very long runs (Thai has no spaces between words)
    while (approxWidth(cur) > maxW * 1.4 && cur.length > 2) {
      let i = 1; while (i < cur.length && approxWidth(cur.slice(0, i + 1)) <= maxW) i++;
      out.push(cur.slice(0, i)); cur = cur.slice(i);
    }
    out.push(cur);
  }
  return out;
}

// --- curve helpers -------------------------------------------------------
function bulgePts(out, x1, y1, x2, y2, b) {
  // appends points (excluding start, including end) of a bulged segment
  if (!b) { out.push(x2, y2); return; }
  const th = 4 * Math.atan(b), dx = x2 - x1, dy = y2 - y1, ch = Math.hypot(dx, dy);
  if (ch < 1e-12) { out.push(x2, y2); return; }
  const r = ch / (2 * Math.sin(th / 2));
  const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
  const h = r * Math.cos(th / 2); // signed distance mid->center
  const nx = -dy / ch, ny = dx / ch;
  const cx = mx + nx * h, cy = my + ny * h;
  const a0 = Math.atan2(y1 - cy, x1 - cx);
  const n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 36)));
  for (let i = 1; i <= n; i++) { const a = a0 + th * i / n; out.push(cx + Math.abs(r) * Math.cos(a), cy + Math.abs(r) * Math.sin(a)); }
}
function deBoor(k, x, t, c, p, w) {
  const d = [], dw = [];
  for (let j = 0; j <= p; j++) { const q = c[j + k - p] || c[c.length - 1]; const ww = w ? (w[j + k - p] ?? 1) : 1; d.push([q.x * ww, q.y * ww]); dw.push(ww); }
  for (let r = 1; r <= p; r++) for (let j = p; j >= r; j--) {
    const den = t[j + 1 + k - r] - t[j + k - p]; const a = den ? (x - t[j + k - p]) / den : 0;
    d[j] = [(1 - a) * d[j - 1][0] + a * d[j][0], (1 - a) * d[j - 1][1] + a * d[j][1]]; dw[j] = (1 - a) * dw[j - 1] + a * dw[j];
  }
  return [d[p][0] / dw[p], d[p][1] / dw[p]];
}
function splinePts(cp, deg, knots, weights, fit) {
  const out = [];
  if (cp && cp.length >= 2 && knots && knots.length === cp.length + deg + 1) {
    const lo = knots[deg], hi = knots[knots.length - 1 - deg];
    const spans = Math.max(1, cp.length - deg), n = Math.min(4000, spans * 16);
    let k = deg;
    for (let i = 0; i <= n; i++) {
      const x = lo + (hi - lo) * i / n;
      while (k < knots.length - deg - 2 && x >= knots[k + 1]) k++;
      const p = deBoor(k, Math.min(x, hi), knots, cp, deg, weights && weights.length === cp.length ? weights : null);
      out.push(p[0], p[1]);
    }
    return out;
  }
  const pts = (fit && fit.length >= 2) ? fit : cp;
  if (!pts || !pts.length) return out;
  if (pts.length === 2 || !fit || !fit.length) { for (const p of pts) out.push(p.x, p.y); return out; }
  // Catmull-Rom through fit points
  for (let i = 0; i < pts.length - 1; i++) {
    const p0 = pts[Math.max(0, i - 1)], p1 = pts[i], p2 = pts[i + 1], p3 = pts[Math.min(pts.length - 1, i + 2)];
    for (let s = (i ? 1 : 0); s <= 24; s++) {
      const t = s / 24, t2 = t * t, t3 = t2 * t;
      out.push(0.5 * (2 * p1.x + (-p0.x + p2.x) * t + (2 * p0.x - 5 * p1.x + 4 * p2.x - p3.x) * t2 + (-p0.x + 3 * p1.x - 3 * p2.x + p3.x) * t3),
        0.5 * (2 * p1.y + (-p0.y + p2.y) * t + (2 * p0.y - 5 * p1.y + 4 * p2.y - p3.y) * t2 + (-p0.y + 3 * p1.y - 3 * p2.y + p3.y) * t3));
    }
  }
  return out;
}
function ellipsePts(cx, cy, mx, my, ratio, a0, a1) {
  let sweep = a1 - a0; while (sweep <= 0) sweep += TAU; if (sweep > TAU) sweep = TAU;
  const n = Math.max(8, Math.ceil(sweep / (Math.PI / 48)));
  const out = [];
  for (let i = 0; i <= n; i++) {
    const t = a0 + sweep * i / n, c = Math.cos(t), s = Math.sin(t) * ratio;
    out.push(cx + mx * c - my * s, cy + my * c + mx * s);
  }
  return out;
}
// OCS with extrusion (0,0,-1) is a mirror in X
const ocsFlip = e => e && e.extrusionDirection && e.extrusionDirection.z < 0;

// --- main builder --------------------------------------------------------
export function buildScene(db) {
  const hdr = db.header || {};
  const layers = new Map();
  for (const l of (db.tables?.LAYER?.entries || [])) {
    const ci = l.colorIndex ?? 7;
    layers.set(l.name, { name: l.name, aci: Math.abs(ci), color: l.rgb != null ? hex6(l.rgb) : aciHex(Math.abs(ci) || 7), off: !!l.off || ci < 0, frozen: !!l.frozen, lt: (l.lineType || '').toUpperCase(), count: 0 });
  }
  const getLayer = n => { if (!layers.has(n)) layers.set(n, { name: n, aci: 7, color: aciHex(7), off: false, frozen: false, lt: '', count: 0 }); return layers.get(n); };
  const blocks = new Map();
  for (const b of (db.tables?.BLOCK_RECORD?.entries || [])) blocks.set(String(b.name).toUpperCase(), b);
  const ltypes = new Map();
  for (const t of (db.tables?.LTYPE?.entries || [])) ltypes.set(String(t.name).toUpperCase(), t);
  const LTSCALE = hdr.LTSCALE > 0 ? hdr.LTSCALE : 1;
  const PDMODE = (hdr.PDMODE | 0) >>> 0, PDSIZE = +hdr.PDSIZE || 0;
  const styles = new Map(); for (const t of (db.tables?.STYLE?.entries || [])) styles.set(String(t.name).toUpperCase(), t);
  // Thai fonts that AutoCAD draws narrow and small (Cordia, Angsana, Browallia and their UPC / SHX versions)
  const THAI_NARROW = /cordia|angsana|browallia|upc\b|upc\.|thaisimp|jasmine|lily|eucrosia|freesia|iris|kodchiang/i;
  const styleFk = n => { const t = styles.get(String(n || '').toUpperCase()); return t && THAI_NARROW.test(String(t.font || '') + ' ' + String(t.name || '')) ? 'th' : ''; };
  // the font a style uses, as a short key: "Cordia New.ttf" -> "cordia new", "romans.shx" -> "romans"
  const fontKey = f => String(f || '').replace(/\.(ttf|ttc|otf|shx)$/i, '').replace(/[_\s]+/g, ' ').trim().toLowerCase();
  const styleSf = n => { const t = styles.get(String(n || '').toUpperCase()); return t ? fontKey(t.font) || 'txt' : 'txt'; };
  const styleWf = n => { const t = styles.get(String(n || '').toUpperCase()); return t && t.widthFactor > 0 ? t.widthFactor : 1; };

  const groups = new Map();   // key -> {layer,color,dash,polys:[], arcs:[]}
  const fills = new Map();    // key -> {layer,color,polys:[]}  (each poly = array of rings)
  const texts = [], hatches = [], snaps = [];
  const counts = {}, skipped = {};
  let prims = 0, capped = false;

  const dashFor = (name, scale) => {
    if (!name || name === 'CONTINUOUS' || name === 'BYLAYER' || name === 'BYBLOCK') return null;
    const t = ltypes.get(name); if (!t || !t.pattern || !t.pattern.length) return null;
    const d = [];
    for (const p of t.pattern) { const L = Math.abs(p.elementLength) * scale; d.push(p.elementLength === 0 ? scale * 0.05 : L); }
    if (d.length % 2) d.push(...d);
    // pattern starts with dash (positive) in AutoCAD; canvas starts with dash too
    return d.every(v => v > 0) ? d : null;
  };
  const grp = (layer, color, dash) => {
    const k = layer + '|' + color + '|' + (dash ? dash.map(v => +v.toPrecision(6)).join(',') : '');
    let g = groups.get(k); if (!g) groups.set(k, g = { layer, color, dash, polys: [], arcs: [] }); return g;
  };
  const fgrp = (layer, color) => { const k = layer + '|' + color; let g = fills.get(k); if (!g) fills.set(k, g = { layer, color, polys: [] }); return g; };
  const snap = (x, y, t) => { if (snaps.length < 6e6) snaps.push(x, y, t); }; // t: 1 end, 2 mid, 3 center, 4 quadrant/node

  function resolve(e, ctx) {
    let layer = e.layer || '0';
    if (layer === '0' && ctx.layer) layer = ctx.layer;
    const L = getLayer(layer);
    let color;
    const ci = e.colorIndex;
    if (typeof e.color === 'number' && e.color >= 0) color = hex6(e.color); // true color
    else if (ci === 0) color = ctx.color || aciHex(7);
    else if (ci > 0 && ci < 256) color = aciHex(ci);
    else color = L.color;
    let lt = String(e.lineType || '').toUpperCase();
    if (!lt || lt === 'BYLAYER') lt = L.lt; else if (lt === 'BYBLOCK') lt = ctx.lt || '';
    return { layer, color, lt, L };
  }

  function addPoly(r, ctx, pts, closed, e, inf) {
    if (pts.length < 4 || capped) return;
    const m = ctx.m;
    const out = new Array(pts.length);
    for (let i = 0; i < pts.length; i += 2) { const p = tx(m, pts[i], pts[i + 1]); out[i] = p[0]; out[i + 1] = p[1]; }
    const scale = Math.sqrt(Math.abs(det(m))) || 1;
    grp(r.layer, r.color, dashFor(r.lt, LTSCALE * (e?.lineTypeScale > 0 ? e.lineTypeScale : 1) * scale)).polys.push({ pts: out, closed, inf: !!inf });
    r.L.count++;
    if (++prims > MAX_PRIMS) capped = true;
  }
  function addArc(r, ctx, cx, cy, rad, a0, a1, e, full) {
    const m = ctx.m;
    if (isSim(m)) {
      const c = tx(m, cx, cy), s = Math.hypot(m[0], m[1]), rot = Math.atan2(m[1], m[0]), mir = det(m) < 0;
      let b0, b1;
      if (full) { b0 = 0; b1 = TAU; }
      else if (!mir) { b0 = a0 + rot; b1 = a1 + rot; }
      else { b0 = rot - a1; b1 = rot - a0; } // mirrored: angles reflect, keep ccw by swapping
      const scale = s || 1;
      grp(r.layer, r.color, dashFor(r.lt, LTSCALE * (e?.lineTypeScale > 0 ? e.lineTypeScale : 1) * scale)).arcs.push([c[0], c[1], rad * s, b0, b1]);
      r.L.count++; prims++;
      snap(c[0], c[1], 3);
      if (full) { for (let q = 0; q < 4; q++) snap(c[0] + rad * s * Math.cos(q * Math.PI / 2), c[1] + rad * s * Math.sin(q * Math.PI / 2), 4); }
      else { snap(c[0] + rad * s * Math.cos(b0), c[1] + rad * s * Math.sin(b0), 1); snap(c[0] + rad * s * Math.cos(b1), c[1] + rad * s * Math.sin(b1), 1); let sw = b1 - b0; while (sw <= 0) sw += TAU; snap(c[0] + rad * s * Math.cos(b0 + sw / 2), c[1] + rad * s * Math.sin(b0 + sw / 2), 2); }
    } else {
      const pts = ellipsePts(cx, cy, rad, 0, 1, full ? 0 : a0, full ? TAU : a1);
      addPoly(r, ctx, pts, !!full, e);
      const c = tx(m, cx, cy); snap(c[0], c[1], 3);
    }
  }
  function snapPts(ctx, pts, closed, mids) {
    const m = ctx.m, n = pts.length / 2;
    if (n > 20000) return;
    for (let i = 0; i < pts.length; i += 2) { const p = tx(m, pts[i], pts[i + 1]); snap(p[0], p[1], 1); }
    if (mids) for (let i = 0; i + 3 < pts.length; i += 2) { const p = tx(m, (pts[i] + pts[i + 2]) / 2, (pts[i + 1] + pts[i + 3]) / 2); snap(p[0], p[1], 2); }
    if (mids && closed && n > 2) { const p = tx(m, (pts[0] + pts[pts.length - 2]) / 2, (pts[1] + pts[pts.length - 1]) / 2); snap(p[0], p[1], 2); }
  }
  function addText(r, ctx, o) {
    // o: {x,y (anchor, entity space), h, rot, lines, ha(0 left 1 center 2 right), va(0 baseline 1 bottom 2 middle 3 top), wf, lh}
    const m = ctx.m;
    const p = tx(m, o.x, o.y);
    const s = Math.sqrt(Math.abs(det(m))) || 1;
    const rot = o.rot + Math.atan2(m[1], m[0]);
    const lines = o.lines.filter((l, i, a) => l.length || i < a.length - 1);
    if (!lines.join('').trim()) return;
    const h = o.h * s;
    if (!(h > 0) || !isFinite(h)) return;
    const fitW = o.fitW > 0 ? o.fitW * s : 0;
    const w = fitW || Math.max(...lines.map(approxWidth)) * h * (o.wf || 1);
    const t = { x: p[0], y: p[1], h, rot, lines, ha: o.ha || 0, va: o.va || 0, wf: o.wf || 1, lh: o.lh || 1.6667, layer: r.layer, color: r.color, w };
    if (fitW) t.fitW = fitW;
    if (o.fk) t.fk = o.fk;
    if (o.sf) t.sf = o.sf;
    if (/[\u0E00-\u0E7F]/.test(lines.join(''))) t.th = 1;
    texts.push(t);
    r.L.count++;
  }

  function emit(e, ctx) {
    if (!e || e.isVisible === false || capped) return;
    const T = e.type;
    counts[T] = (counts[T] || 0) + 1;
    const flip = ocsFlip(e);
    if (flip && T !== 'INSERT' && T !== 'DIMENSION') ctx = { ...ctx, m: mul(ctx.m, [-1, 0, 0, 1, 0, 0]) };
    const r = resolve(e, ctx);
    switch (T) {
      case 'LINE': {
        const p = [e.startPoint.x, e.startPoint.y, e.endPoint.x, e.endPoint.y];
        addPoly(r, ctx, p, false, e); snapPts(ctx, p, false, true); break;
      }
      case 'LWPOLYLINE': case 'POLYLINE2D': case 'POLYLINE3D': {
        const v = e.vertices || []; if (!v.length) break;
        const closed = T === 'LWPOLYLINE' ? !!(e.flag & 0x200 || e.flag & 1) : !!(e.flag & 1);
        if (T !== 'LWPOLYLINE' && (e.flag & 64)) { skipped['POLYFACE'] = (skipped['POLYFACE'] || 0) + 1; break; }
        const verts = v.filter(q => !(q.flag & 16)); // skip spline frame control points
        const pts = [verts[0].x, verts[0].y];
        const n = verts.length;
        for (let i = 1; i < n + (closed ? 1 : 0); i++) { const a = verts[i - 1], b = verts[i % n]; bulgePts(pts, a.x, a.y, b.x, b.y, T === 'POLYLINE3D' ? 0 : (a.bulge || 0)); }
        if (n === 1) { const p = tx(ctx.m, pts[0], pts[1]); snap(p[0], p[1], 1); break; }
        addPoly(r, ctx, pts, false, e);
        snapPts(ctx, verts.flatMap(q => [q.x, q.y]), closed, verts.every(q => !q.bulge));
        break;
      }
      case 'CIRCLE': addArc(r, ctx, e.center.x, e.center.y, e.radius, 0, TAU, e, true); break;
      case 'ARC': addArc(r, ctx, e.center.x, e.center.y, e.radius, e.startAngle, e.endAngle, e, false); break;
      case 'ELLIPSE': {
        const full = Math.abs(Math.abs(e.endAngle - e.startAngle) - TAU) < 1e-9 || Math.abs(e.endAngle - e.startAngle) < 1e-12;
        const pts = ellipsePts(e.center.x, e.center.y, e.majorAxisEndPoint.x, e.majorAxisEndPoint.y, e.axisRatio, full ? 0 : e.startAngle, full ? TAU : e.endAngle);
        addPoly(r, ctx, pts, full, e); const c = tx(ctx.m, e.center.x, e.center.y); snap(c[0], c[1], 3);
        if (!full) snapPts(ctx, [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]], false, false);
        break;
      }
      case 'SPLINE': {
        const pts = splinePts(e.controlPoints, e.degree || 3, e.knots, e.weights, e.fitPoints);
        addPoly(r, ctx, pts, !!(e.flag & 1) && false, e);
        if (pts.length >= 4) snapPts(ctx, [pts[0], pts[1], pts[pts.length - 2], pts[pts.length - 1]], false, false);
        break;
      }
      case 'POINT': {
        // PDMODE: 0 dot, 1 nothing, 2 plus, 3 x, 4 tick; +32 circle, +64 square (AutoCAD draws mode 0 as a 1-pixel dot)
        const x = e.position.x, y = e.position.y, d = ctx.pointSize / 2, base = PDMODE & 7;
        const p = tx(ctx.m, x, y); snap(p[0], p[1], 4);
        if (base === 2) { addPoly(r, ctx, [x - d, y, x + d, y], false, e); addPoly(r, ctx, [x, y - d, x, y + d], false, e); }
        else if (base === 3) { addPoly(r, ctx, [x - d, y - d, x + d, y + d], false, e); addPoly(r, ctx, [x - d, y + d, x + d, y - d], false, e); }
        else if (base === 4) addPoly(r, ctx, [x, y, x, y + d], false, e);
        if (PDMODE & 32) addArc(r, ctx, x, y, d, 0, TAU, e, true);
        if (PDMODE & 64) addPoly(r, ctx, [x - d, y - d, x + d, y - d, x + d, y + d, x - d, y + d], true, e);
        break;
      }
      case 'SOLID': case 'TRACE': case '3DFACE': {
        const c4 = e.corner4 || e.corner3;
        const ring = T === '3DFACE'
          ? [e.corner1.x, e.corner1.y, e.corner2.x, e.corner2.y, e.corner3.x, e.corner3.y, c4.x, c4.y]
          : [e.corner1.x, e.corner1.y, e.corner2.x, e.corner2.y, c4.x, c4.y, e.corner3.x, e.corner3.y];
        if (T === '3DFACE') { addPoly(r, ctx, ring, true, e); break; }
        const m = ctx.m, out = []; for (let i = 0; i < ring.length; i += 2) { const p = tx(m, ring[i], ring[i + 1]); out.push(p[0], p[1]); }
        fgrp(r.layer, r.color).polys.push([out]); r.L.count++; snapPts(ctx, ring, true, false); break;
      }
      case 'XLINE': case 'RAY': {
        const L = ctx.inf; const p = e.firstPoint, u = e.unitDirection;
        const a = T === 'XLINE' ? [p.x - u.x * L, p.y - u.y * L] : [p.x, p.y];
        addPoly(r, ctx, [a[0], a[1], p.x + u.x * L, p.y + u.y * L], false, e, true);
        const q = tx(ctx.m, p.x, p.y); snap(q[0], q[1], 1); break;
      }
      case 'TEXT': case 'ATTRIB': case 'ATTDEF': {
        if (T === 'ATTDEF' && ctx.depth > 0) break; // attribute definitions are hidden inside inserts
        const t = T === 'TEXT' ? e : (e.text && typeof e.text === 'object' ? e.text : e);
        if (T === 'ATTDEF' && !(t.text || e.tag)) break;
        if (e.flags & 1) break; // invisible attribute
        const str = plainText(T === 'ATTDEF' ? (t.text || e.tag) : t.text);
        const ha = t.halign || 0, va = t.valign || 0;
        const useAlign = (ha || va) && t.endPoint && (t.endPoint.x || t.endPoint.y || ha);
        let x = t.startPoint.x, y = t.startPoint.y, h = t.textHeight, rot = t.rotation || 0, wf = t.xScale > 0 ? t.xScale : 1, H = ha;
        if (useAlign) {
          if (ha === 3 || ha === 5) { // aligned / fit between start and end
            const ex = t.endPoint.x, ey = t.endPoint.y; const len = Math.hypot(ex - x, ey - y); rot = Math.atan2(ey - y, ex - x);
            const w0 = approxWidth(str) * h; if (len > 0 && w0 > 0) { if (ha === 3) h = h * len / w0 / wf; else wf = len / w0; }
            H = 0;
          } else { x = t.endPoint.x; y = t.endPoint.y; if (ha === 4) { H = 1; } }
        }
        const V = ha === 4 ? 2 : (useAlign ? va : 0);
        addText(r, ctx, { x, y, h, rot, lines: [str], ha: H === 4 ? 1 : H, va: V, wf, fk: styleFk(t.styleName || e.styleName), sf: styleSf(t.styleName || e.styleName) });
        break;
      }
      case 'MTEXT': {
        const ap = e.attachmentPoint || 1;
        const h = e.textHeight || 1;
        let lines = mtextLines(e.text);
        // Wrap to the box as AutoCAD does: the style's width factor makes letters narrower, and when AutoCAD's own drawn height is one line, it was one line.
        const oneLine = e.extentsHeight > 0 && e.extentsHeight < h * 1.8;
        if (e.rectWidth > 0 && !oneLine) lines = wrap(lines, e.rectWidth / h / Math.min(1, Math.max(0.3, styleWf(e.styleName) || 1)));
        let rot = e.rotation || 0;
        if (e.direction && (e.direction.x || e.direction.y)) rot = Math.atan2(e.direction.y, e.direction.x);
        // AutoCAD stores the drawn width of one-line MTEXT; fitting to it keeps our font as wide as AutoCAD's (dimension text especially)
        const fitW = lines.length === 1 && e.extentsWidth > 0 && e.extentsWidth < h * 400 ? e.extentsWidth : 0;
        addText(r, ctx, { x: e.insertionPoint.x, y: e.insertionPoint.y, h, rot, lines, ha: (ap - 1) % 3, va: [3, 2, 1][Math.floor((ap - 1) / 3)], lh: 1.6667 * (e.lineSpacing > 0 ? e.lineSpacing : 1), mt: 1, wf: fitW ? 1 : styleWf(e.styleName), fitW, fk: /\\f[^|;]*(cordia|angsana|browallia|upc)/i.test(e.text || '') ? 'th' : styleFk(e.styleName), sf: (/\\f([^|;]+)/i.exec(e.text || '') || [])[1] ? fontKey(/\\f([^|;]+)/i.exec(e.text)[1]) : styleSf(e.styleName) });
        break;
      }
      case 'INSERT': {
        if (ctx.depth >= MAX_DEPTH) break;
        const b = blocks.get(String(e.name).toUpperCase());
        if (!b || !b.entities) { skipped['INSERT(no block)'] = (skipped['INSERT(no block)'] || 0) + 1; }
        const bp = b?.basePoint || { x: 0, y: 0 };
        const cols = Math.max(1, e.columnCount || 1), rows = Math.max(1, e.rowCount || 1);
        const sx = e.xScale || 1, sy = e.yScale || 1, ro = e.rotation || 0, c = Math.cos(ro), s = Math.sin(ro);
        let base = mul(ctx.m, flip ? [-1, 0, 0, 1, 0, 0] : ID);
        const sub = { layer: r.layer, color: r.color, lt: r.lt, depth: ctx.depth + 1, inf: ctx.inf, pointSize: ctx.pointSize };
        if (b && b.entities) for (let i = 0; i < rows; i++) for (let j = 0; j < cols; j++) {
          if (capped) break;
          const ox = j * (e.columnSpacing || 0), oy = i * (e.rowSpacing || 0);
          // M = T(ins) * R(rot) * T(ox,oy) * S(sx,sy) * T(-bp)
          let M = mul([1, 0, 0, 1, e.insertionPoint.x, e.insertionPoint.y], [c, s, -s, c, 0, 0]);
          M = mul(M, [1, 0, 0, 1, ox, oy]);
          M = mul(M, [sx, 0, 0, sy, 0, 0]);
          M = mul(M, [1, 0, 0, 1, -bp.x, -bp.y]);
          const mm = mul(base, M);
          for (const ce of b.entities) emit(ce, { ...sub, m: mm });
        }
        if (e.attribs) for (const a of e.attribs) emit(a, { ...ctx, m: base });
        const ip = tx(base, e.insertionPoint.x, e.insertionPoint.y); snap(ip[0], ip[1], 4);
        break;
      }
      case 'DIMENSION': {
        const b = e.name && blocks.get(String(e.name).toUpperCase());
        if (b && b.entities && b.entities.length && ctx.depth < MAX_DEPTH) {
          const sub = { layer: r.layer, color: r.color, lt: r.lt, depth: ctx.depth + 1, inf: ctx.inf, pointSize: ctx.pointSize, m: ctx.m };
          for (const ce of b.entities) emit(ce, sub);
        } else { // fallback: definition points + text
          const p1 = e.subDefinitionPoint1, p2 = e.subDefinitionPoint2, d = e.definitionPoint;
          if (p1 && p2) addPoly(r, ctx, [p1.x, p1.y, p2.x, p2.y], false, e);
          if (e.textPoint) addText(r, ctx, { x: e.textPoint.x, y: e.textPoint.y, h: hdr.DIMTXT || hdr.TEXTSIZE || 2.5, rot: e.textRotation || 0, lines: [String(e.text && e.text !== '<>' ? plainText(e.text) : (+e.measurement || 0).toFixed(2))], ha: 1, va: 2 });
          skipped['DIMENSION(no block)'] = (skipped['DIMENSION(no block)'] || 0) + 1;
        }
        break;
      }
      case 'LEADER': {
        const v = e.vertices || []; if (v.length < 2) break;
        const pts = v.flatMap(q => [q.x, q.y]); addPoly(r, ctx, pts, false, e); snapPts(ctx, pts, false, false);
        if (e.isArrowheadEnabled !== false) arrow(r, ctx, v[1], v[0], (hdr.DIMASZ || 2.5) * (hdr.DIMSCALE || 1), e);
        break;
      }
      case 'MULTILEADER': {
        for (const sec of (e.leaderSections || [])) {
          for (const ln of (sec.leaderLines || [])) {
            const v = [...(ln.vertices || [])]; if (sec.lastLeaderLinePoint) v.push(sec.lastLeaderLinePoint);
            if (v.length >= 2) { addPoly(r, ctx, v.flatMap(q => [q.x, q.y]), false, e); arrow(r, ctx, v[1], v[0], e.arrowheadSize || 2.5, e); }
          }
          if (sec.lastLeaderLinePoint && sec.doglegVector && e.doglegEnabled) { const a = sec.lastLeaderLinePoint, L = sec.doglegLength || e.doglegLength || 0; addPoly(r, ctx, [a.x, a.y, a.x + sec.doglegVector.x * L, a.y + sec.doglegVector.y * L], false, e); }
        }
        if (e.textContent && e.textAnchor) {
          const lines = mtextLines(e.textContent);
          let rot = e.textRotation || 0; if (e.textDirection && (e.textDirection.x || e.textDirection.y)) rot = Math.atan2(e.textDirection.y, e.textDirection.x);
          const ap = e.textAttachmentPoint || 1;
          addText(r, ctx, { x: e.textAnchor.x, y: e.textAnchor.y, h: e.textHeight || 2.5, rot, lines, ha: (ap - 1) % 3, va: [3, 2, 1][Math.floor((ap - 1) / 3)] || 3, lh: 1.6667 });
        }
        break;
      }
      case 'HATCH': {
        const rings = hatchRings(e);
        if (!rings.length) break;
        const m = ctx.m;
        const wr = rings.map(rg => { const o = []; for (let i = 0; i < rg.length; i += 2) { const p = tx(m, rg[i], rg[i + 1]); o.push(p[0], p[1]); } return o; });
        const solid = e.solidFill === 1 || String(e.patternName).toUpperCase() === 'SOLID' || e.gradientFlag === 1;
        if (solid) { fgrp(r.layer, r.color).polys.push(wr); r.L.count++; }
        else {
          const s = Math.sqrt(Math.abs(det(m))) || 1;
          const lines = (e.definitionLines || []).map(d => {
            const b = tx(m, d.base.x, d.base.y);
            const u = [m[0] * Math.cos(d.angle) + m[2] * Math.sin(d.angle), m[1] * Math.cos(d.angle) + m[3] * Math.sin(d.angle)];
            const ul = Math.hypot(u[0], u[1]) || 1;
            const o = [m[0] * d.offset.x + m[2] * d.offset.y, m[1] * d.offset.x + m[3] * d.offset.y];
            return { ux: u[0] / ul, uy: u[1] / ul, bx: b[0], by: b[1], ox: o[0], oy: o[1], dash: (d.dashLengths || []).map(v => v * s) };
          });
          hatches.push({ layer: r.layer, color: r.color, rings: wr, lines, name: e.patternName });
          r.L.count++;
        }
        break;
      }
      case 'WIPEOUT': case 'IMAGE': {
        const p = e.position || e.insertionPoint, u = e.uPixel || e.uVector, v = e.vPixel || e.vVector, sz = e.imageSize;
        if (p && u && v && sz) { const ux = u.x * sz.x, uy = u.y * sz.x, vx = v.x * sz.y, vy = v.y * sz.y; addPoly(r, ctx, [p.x, p.y, p.x + ux, p.y + uy, p.x + ux + vx, p.y + uy + vy, p.x + vx, p.y + vy], true, e); }
        skipped[T] = (skipped[T] || 0) + 1; break;
      }
      case 'TABLE': case 'ACAD_TABLE': {
        const { rowCount, columnCount, rowHeightArr, columnWidthArr, startPoint, cells } = e;
        if (!startPoint || !rowHeightArr || !columnWidthArr) { skipped[T] = (skipped[T] || 0) + 1; break; }
        let y = startPoint.y;
        for (let i = 0; i < rowCount; i++) {
          let x = startPoint.x; const hh = rowHeightArr[i];
          for (let j = 0; j < columnCount; j++) {
            const w = columnWidthArr[j], c = cells?.[i * columnCount + j];
            addPoly(r, ctx, [x, y, x + w, y, x + w, y - hh, x, y - hh], true, e);
            if (c && c.text) addText(r, ctx, { x: x + w / 2, y: y - hh / 2, h: c.textHeight || hh * 0.4, rot: 0, lines: mtextLines(c.text), ha: 1, va: 2 });
            x += w;
          }
          y -= hh;
        }
        break;
      }
      default: skipped[T] = (skipped[T] || 0) + 1;
    }
  }
  function arrow(r, ctx, from, tip, size, e) {
    const dx = tip.x - from.x, dy = tip.y - from.y, L = Math.hypot(dx, dy); if (!L || !(size > 0)) return;
    const ux = dx / L, uy = dy / L, w = size / 6;
    const ring = [tip.x, tip.y, tip.x - ux * size - uy * w, tip.y - uy * size + ux * w, tip.x - ux * size + uy * w, tip.y - uy * size - ux * w];
    const m = ctx.m, out = []; for (let i = 0; i < 6; i += 2) { const p = tx(m, ring[i], ring[i + 1]); out.push(p[0], p[1]); }
    fgrp(r.layer, r.color).polys.push([out]);
  }
  function hatchRings(e) {
    const rings = [];
    for (const bp of (e.boundaryPaths || [])) {
      const o = [];
      if (bp.vertices) {
        const v = bp.vertices; if (!v.length) continue;
        o.push(v[0].x, v[0].y);
        for (let i = 1; i <= v.length; i++) { const a = v[i - 1], b = v[i % v.length]; if (i === v.length && !(bp.isClosed ?? true)) break; bulgePts(o, a.x, a.y, b.x, b.y, bp.hasBulge ? (a.bulge || 0) : 0); }
      } else if (bp.edges) {
        for (const ed of bp.edges) {
          if (ed.type === 1) { if (!o.length) o.push(ed.start.x, ed.start.y); o.push(ed.end.x, ed.end.y); }
          else if (ed.type === 2) {
            let a0 = ed.startAngle, a1 = ed.endAngle; const ccw = ed.isCCW !== false;
            if (!ccw) { a0 = -a0; a1 = -a1; }
            let sw = a1 - a0; while (sw <= 0) sw += TAU; if (sw > TAU) sw = TAU;
            if (!ccw) sw = -sw;
            const n = Math.max(4, Math.ceil(Math.abs(sw) / (Math.PI / 36)));
            for (let i = 0; i <= n; i++) { const a = a0 + sw * i / n; if (!o.length || i) o.push(ed.center.x + ed.radius * Math.cos(a), ed.center.y + ed.radius * Math.sin(a)); }
          } else if (ed.type === 3) {
            let a0 = ed.startAngle, a1 = ed.endAngle; if (ed.isCCW === false) { const t = -a0; a0 = -a1; a1 = t; }
            const pts = ellipsePts(ed.center.x, ed.center.y, ed.end.x, ed.end.y, ed.lengthOfMinorAxis, a0, a1);
            if (ed.isCCW === false) { const rev = []; for (let i = pts.length - 2; i >= 0; i -= 2) rev.push(pts[i], pts[i + 1]); o.push(...rev); } else o.push(...pts);
          } else if (ed.type === 4) {
            o.push(...splinePts(ed.controlPoints, ed.degree, ed.knots, ed.controlPoints?.map(p => p.weight ?? 1), ed.fitDatum));
          }
        }
      }
      if (o.length >= 6) rings.push(o);
    }
    return rings;
  }

  // a first pass over model space to guess sizes for points / infinite lines
  const ms = (db.entities || []).filter(e => !e.isInPaperSpace);
  let ext = [Infinity, Infinity, -Infinity, -Infinity];
  for (const e of ms) { const p = e.startPoint || e.center || e.insertionPoint || e.position || (e.vertices && e.vertices[0]); if (p && isFinite(p.x) && isFinite(p.y)) { ext[0] = Math.min(ext[0], p.x); ext[1] = Math.min(ext[1], p.y); ext[2] = Math.max(ext[2], p.x); ext[3] = Math.max(ext[3], p.y); } }
  const span = isFinite(ext[0]) ? Math.max(ext[2] - ext[0], ext[3] - ext[1], 1) : 1000;
  const root = { m: ID, layer: '', color: '', lt: '', depth: 0, inf: span * 20, pointSize: PDSIZE > 0 ? PDSIZE : PDSIZE < 0 ? span * -PDSIZE / 100 : span / 200 };
  for (const e of ms) emit(e, root);

  return finalize({ groups, fills, texts, hatches, snaps, layers, counts, skipped, capped, hdr });
}

// ---- finalize: spatial chunks with bboxes, typed arrays ----------------
function finalize(S) {
  const all = [];
  const bb = () => [Infinity, Infinity, -Infinity, -Infinity];
  const grow = (b, x, y) => { if (x < b[0]) b[0] = x; if (y < b[1]) b[1] = y; if (x > b[2]) b[2] = x; if (y > b[3]) b[3] = y; };
  const centers = [];
  const full = bb();
  for (const g of S.groups.values()) {
    for (const p of g.polys) { const b = bb(); for (let i = 0; i < p.pts.length; i += 2) grow(b, p.pts[i], p.pts[i + 1]); p.b = b; }
    for (const a of g.arcs) a.b = [a[0] - a[2], a[1] - a[2], a[0] + a[2], a[1] + a[2]];
  }
  for (const g of S.fills.values()) for (const p of g.polys) { const b = bb(); for (const rg of p) for (let i = 0; i < rg.length; i += 2) grow(b, rg[i], rg[i + 1]); p.b = b; }
  for (const h of S.hatches) { const b = bb(); for (const rg of h.rings) for (let i = 0; i < rg.length; i += 2) grow(b, rg[i], rg[i + 1]); h.bbox = b; }
  const addC = b => { if (isFinite(b[0])) { centers.push((b[0] + b[2]) / 2, (b[1] + b[3]) / 2); grow(full, b[0], b[1]); grow(full, b[2], b[3]); } };
  for (const g of S.groups.values()) { for (const p of g.polys) if (!p.inf) addC(p.b); for (const a of g.arcs) addC(a.b); }
  for (const g of S.fills.values()) for (const p of g.polys) addC(p.b);
  for (const t of S.texts) { addC([t.x, t.y, t.x, t.y]); }
  for (const h of S.hatches) addC(h.bbox);
  // robust extents: ignore far-away stray objects when they blow up the drawing size
  let ext = full.slice();
  if (centers.length > 40) {
    const xs = [], ys = []; for (let i = 0; i < centers.length; i += 2) { xs.push(centers[i]); ys.push(centers[i + 1]); }
    xs.sort((a, b) => a - b); ys.sort((a, b) => a - b);
    const q = (arr, f) => arr[Math.min(arr.length - 1, Math.max(0, Math.round(f * (arr.length - 1))))];
    const core = [q(xs, .01), q(ys, .01), q(xs, .99), q(ys, .99)];
    const cw = Math.max(core[2] - core[0], core[3] - core[1], 1e-9), fw = Math.max(full[2] - full[0], full[3] - full[1]);
    if (fw > cw * 30) { const pad = cw * 0.15; ext = [core[0] - pad, core[1] - pad, core[2] + pad, core[3] + pad]; }
  }
  if (!isFinite(ext[0])) ext = [0, 0, 100, 100];
  // xlines/rays are huge; clamp them to a few drawing widths so they don't dominate
  const W = Math.max(ext[2] - ext[0], ext[3] - ext[1], 1);
  const N = 12, cx0 = ext[0] - W * 0.01, cy0 = ext[1] - W * 0.01, cs = (W * 1.02) / N;
  const cellOf = b => { const x = (b[0] + b[2]) / 2, y = (b[1] + b[3]) / 2; const i = Math.min(N - 1, Math.max(0, Math.floor((x - cx0) / cs))), j = Math.min(N - 1, Math.max(0, Math.floor((y - cy0) / cs))); return j * N + i; };
  const chunks = [];
  for (const g of S.groups.values()) {
    const cells = new Map();
    const put = (c, kind, item) => { let x = cells.get(c); if (!x) cells.set(c, x = { ops: [], b: bb(), n: 0 }); if (kind === 1) { x.ops.push(1, item.closed ? 1 : 0, item.pts.length / 2, ...item.pts); } else x.ops.push(2, item[0], item[1], item[2], item[3], item[4]); const b = kind === 1 ? item.b : item.b; grow(x.b, b[0], b[1]); grow(x.b, b[2], b[3]); x.n++; };
    for (const p of g.polys) {
      if (p.pts.length > 60000) { // split huge polylines so the spread operator & culling stay sane
        for (let i = 0; i < p.pts.length - 2; i += 50000) { const part = p.pts.slice(i, Math.min(p.pts.length, i + 50002)); const b = bb(); for (let k = 0; k < part.length; k += 2) grow(b, part[k], part[k + 1]); put(cellOf(b), 1, { pts: part, closed: false, b }); }
        continue;
      }
      put(cellOf(p.b), 1, p);
    }
    for (const a of g.arcs) put(cellOf(a.b), 2, a);
    for (const x of cells.values()) {
      // keep each chunk at a manageable size
      chunks.push({ kind: 0, layer: g.layer, color: g.color, dash: g.dash, bbox: x.b, n: x.n, ops: Float64Array.from(x.ops) });
    }
  }
  for (const g of S.fills.values()) {
    const cells = new Map();
    for (const p of g.polys) { const c = cellOf(p.b); let x = cells.get(c); if (!x) cells.set(c, x = { ops: [], b: bb(), n: 0 }); x.ops.push(3, p.length); for (const rg of p) x.ops.push(rg.length / 2, ...rg); grow(x.b, p.b[0], p.b[1]); grow(x.b, p.b[2], p.b[3]); x.n++; }
    for (const x of cells.values()) chunks.push({ kind: 1, layer: g.layer, color: g.color, dash: null, bbox: x.b, n: x.n, ops: Float64Array.from(x.ops) });
  }
  const layers = [...S.layers.values()].sort((a, b) => a.name.localeCompare(b.name, 'en', { numeric: true }));
  const textCount = S.texts.length;
  return {
    v: 1,
    extents: ext, fullExtents: full,
    units: S.hdr.INSUNITS ?? 0,
    layers, chunks, texts: S.texts, hatches: S.hatches,
    snaps: Float64Array.from(S.snaps),
    counts: S.counts, skipped: S.skipped, capped: S.capped,
    stats: { chunks: chunks.length, texts: textCount, hatches: S.hatches.length },
  };
}
