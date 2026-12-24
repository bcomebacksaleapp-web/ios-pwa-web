// Picking one entity of the drawing under a tap, and the facts shown for it in Properties.
// The scene keeps no entity list, so a "line" here is one polyline run or one arc as the reader drew it.

const TAU = Math.PI * 2;

function segDist(px, py, x1, y1, x2, y2) {
  const dx = x2 - x1, dy = y2 - y1, L = dx * dx + dy * dy;
  let t = L ? ((px - x1) * dx + (py - y1) * dy) / L : 0; t = Math.max(0, Math.min(1, t));
  return Math.hypot(px - (x1 + t * dx), py - (y1 + t * dy));
}
function inArc(a, a0, a1) { // is angle a on the arc from a0 counter-clockwise to a1
  if (a1 - a0 >= TAU - 1e-9) return true;
  let d = (a - a0) % TAU; if (d < 0) d += TAU;
  return d <= (a1 - a0) + 1e-9;
}
export function textBox(t) {
  const n = t.lines.length, gap = t.h * (t.lh || 1.6667), w = t.w || t.h * 4;
  const blockH = t.h + (n - 1) * gap, full = blockH + t.h * 0.22;
  const x0 = t.ha === 1 ? -w / 2 : t.ha === 2 ? -w : 0;
  const top = t.va === 3 ? 0 : t.va === 2 ? blockH / 2 : t.va === 1 ? full : t.h;
  const c = Math.cos(t.rot || 0), s = Math.sin(t.rot || 0);
  return [[x0, top], [x0 + w, top], [x0 + w, top - full], [x0, top - full]].map(([u, v]) => [t.x + u * c - v * s, t.y + u * s + v * c]);
}
function inPoly(px, py, P) {
  let inside = false;
  for (let i = 0, j = P.length - 1; i < P.length; j = i++) {
    const [xi, yi] = P[i], [xj, yj] = P[j];
    if ((yi > py) !== (yj > py) && px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

export function pickEntity(scene, hidden, x, y, R) {
  let best = null, bd = R;
  const x0 = x - R, x1 = x + R, y0 = y - R, y1 = y + R;
  for (let ci = 0; ci < scene.chunks.length; ci++) {
    const ch = scene.chunks[ci];
    if (ch.kind !== 0 || hidden.has(ch.layer)) continue;
    const b = ch.bbox; if (b[0] > x1 || b[2] < x0 || b[1] > y1 || b[3] < y0) continue;
    const o = ch.ops; let k = 0;
    while (k < o.length) {
      const t = o[k++];
      if (t === 1) {
        const closed = o[k++], n = o[k++], at = k;
        let d = Infinity;
        for (let j = 1; j < n; j++) d = Math.min(d, segDist(x, y, o[k + 2 * j - 2], o[k + 2 * j - 1], o[k + 2 * j], o[k + 2 * j + 1]));
        if (closed && n > 2) d = Math.min(d, segDist(x, y, o[k + 2 * n - 2], o[k + 2 * n - 1], o[k], o[k + 1]));
        if (d < bd) { bd = d; best = { kind: n === 2 && !closed ? 'line' : 'pline', ci, at, n, closed: !!closed, layer: ch.layer, color: ch.color }; }
        k += 2 * n;
      } else if (t === 2) {
        const cx = o[k], cy = o[k + 1], r = o[k + 2], a0 = o[k + 3], a1 = o[k + 4]; k += 5;
        const d = Math.abs(Math.hypot(x - cx, y - cy) - r);
        if (d < bd && inArc(Math.atan2(y - cy, x - cx), a0, a1)) { bd = d; best = { kind: a1 - a0 >= TAU - 1e-6 ? 'circle' : 'arc', ci, cx, cy, r, a0, a1, layer: ch.layer, color: ch.color }; }
      } else break;
    }
  }
  if (best && best.at != null) {
    const o = scene.chunks[best.ci].ops, pts = [];
    for (let j = 0; j < best.n; j++) pts.push({ x: o[best.at + 2 * j], y: o[best.at + 2 * j + 1] });
    best.pts = pts;
  }
  // a tap inside a text box picks the text, unless a line runs right under the finger
  if (!best || bd > R * 0.35) {
    for (const t of scene.texts) {
      if (hidden.has(t.layer)) continue;
      if (Math.abs(t.x - x) > t.w + t.h * 4 + R || Math.abs(t.y - y) > t.h * (t.lines.length * 2 + 2) + R) continue;
      const P = textBox(t);
      if (inPoly(x, y, P)) return { kind: 'text', t, layer: t.layer, color: t.color, box: P };
    }
  }
  return best;
}

export function entityBox(e) {
  if (e.pts) { const xs = e.pts.map(p => p.x), ys = e.pts.map(p => p.y); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  if (e.box) { const xs = e.box.map(p => p[0]), ys = e.box.map(p => p[1]); return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)]; }
  return [e.cx - e.r, e.cy - e.r, e.cx + e.r, e.cy + e.r];
}

export const KIND = { line: 'เส้นตรง (Line)', pline: 'เส้นต่อเนื่อง (Polyline)', arc: 'เส้นโค้ง (Arc)', circle: 'วงกลม (Circle)', text: 'ข้อความ (Text)' };

// facts for Properties; dist(d) and area(a) format lengths and areas with the drawing's unit and scale
export function entityProps(e, F) {
  const rows = [['ชนิด', KIND[e.kind]], ['เลเยอร์', e.layer || '0']];
  const deg = a => F.n(((a * 180 / Math.PI) % 360 + 360) % 360, 2) + '°';
  const xy = p => 'X ' + F.n(p.x, 1) + ' · Y ' + F.n(p.y, 1);
  if (e.kind === 'line') {
    const [a, b] = e.pts, L = Math.hypot(b.x - a.x, b.y - a.y);
    rows.push(['ความยาว', F.dist(L), 1], ['มุม', deg(Math.atan2(b.y - a.y, b.x - a.x))], ['Δx', F.dist(Math.abs(b.x - a.x))], ['Δy', F.dist(Math.abs(b.y - a.y))], ['จุดเริ่ม', xy(a)], ['จุดปลาย', xy(b)]);
  } else if (e.kind === 'pline') {
    let L = 0; for (let i = 1; i < e.pts.length; i++) L += Math.hypot(e.pts[i].x - e.pts[i - 1].x, e.pts[i].y - e.pts[i - 1].y);
    if (e.closed) { const a = e.pts[0], z = e.pts[e.pts.length - 1]; L += Math.hypot(a.x - z.x, a.y - z.y); }
    rows.push([e.closed ? 'เส้นรอบรูป' : 'ความยาวรวม', F.dist(L), 1]);
    if (e.closed) { let A = 0; for (let i = 0, j = e.pts.length - 1; i < e.pts.length; j = i++) A += e.pts[j].x * e.pts[i].y - e.pts[i].x * e.pts[j].y; rows.push(['พื้นที่', F.area(Math.abs(A) / 2), 1]); }
    rows.push(['จำนวนจุด', String(e.pts.length)], ['ปิดรูป', e.closed ? 'ใช่' : 'ไม่'], ['จุดเริ่ม', xy(e.pts[0])]);
  } else if (e.kind === 'arc') {
    rows.push(['รัศมี', F.dist(e.r), 1], ['ความยาวโค้ง', F.dist(e.r * (e.a1 - e.a0))], ['มุมกวาด', deg(e.a1 - e.a0)], ['จุดศูนย์กลาง', xy({ x: e.cx, y: e.cy })]);
  } else if (e.kind === 'circle') {
    rows.push(['รัศมี', F.dist(e.r), 1], ['เส้นผ่านศูนย์กลาง', F.dist(e.r * 2), 1], ['เส้นรอบวง', F.dist(TAU * e.r)], ['พื้นที่', F.area(Math.PI * e.r * e.r)], ['จุดศูนย์กลาง', xy({ x: e.cx, y: e.cy })]);
  } else if (e.kind === 'text') {
    rows.push(['ข้อความ', e.t.lines.join('\n'), 1], ['ความสูงตัวอักษร', F.dist(e.t.h)], ['มุม', deg(e.t.rot || 0)], ['ตำแหน่ง', xy(e.t)]);
  }
  return rows;
}

export function drawEntity(ctx, e, w2s, light) {
  const col = light ? '#0969da' : '#38bdf8';
  ctx.save(); ctx.strokeStyle = col; ctx.lineWidth = 3.2; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
  ctx.shadowColor = col; ctx.shadowBlur = 6;
  ctx.beginPath();
  const grips = [];
  if (e.pts) { e.pts.forEach((p, i) => { const q = w2s(p.x, p.y); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); if (e.closed) ctx.closePath(); e.pts.slice(0, 300).forEach(p => grips.push(w2s(p.x, p.y))); }
  else if (e.box) { e.box.forEach((p, i) => { const q = w2s(p[0], p[1]); i ? ctx.lineTo(q.x, q.y) : ctx.moveTo(q.x, q.y); }); ctx.closePath(); }
  else {
    const c = w2s(e.cx, e.cy), r = Math.abs(w2s(e.cx + e.r, e.cy).x - c.x);
    ctx.moveTo(c.x + r * Math.cos(e.a0), c.y - r * Math.sin(e.a0)); ctx.arc(c.x, c.y, r, -e.a0, -e.a1, true);
    grips.push(c); if (e.kind === 'arc') { grips.push(w2s(e.cx + e.r * Math.cos(e.a0), e.cy + e.r * Math.sin(e.a0)), w2s(e.cx + e.r * Math.cos(e.a1), e.cy + e.r * Math.sin(e.a1))); }
  }
  ctx.stroke(); ctx.shadowBlur = 0;
  ctx.fillStyle = col;
  for (const g of grips) ctx.fillRect(g.x - 4, g.y - 4, 8, 8);
  ctx.restore();
}
