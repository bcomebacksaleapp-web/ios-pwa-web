// Markup drawn on the drawing: pen ink (width follows Apple Pencil pressure), revision clouds, arrows and text.
// Sizes are kept in drawing units, so a markup grows and shrinks with the drawing like red pen on paper.

export const MK_KINDS = { ink: 'เส้นปากกา', cl: 'วง Cloud', ar: 'ลูกศร', tx: 'ข้อความ' };
export const isMarkup = m => m && (m.k === 'ink' || m.k === 'cl' || m.k === 'ar' || m.k === 'tx');

export function cloudPath(ctx, x0, y0, x1, y1, bump) {
  // arcs bulging out along each side of the box, about `bump` px apart
  if (x1 < x0) [x0, x1] = [x1, x0]; if (y1 < y0) [y0, y1] = [y1, y0];
  const per = 2 * ((x1 - x0) + (y1 - y0)), n = Math.max(8, Math.min(600, Math.round(per / Math.max(bump, 2))));
  const pts = [];
  for (let i = 0; i < n; i++) {
    let d = (i / n) * per, x, y;
    if (d < x1 - x0) { x = x0 + d; y = y0; } else if ((d -= x1 - x0) < y1 - y0) { x = x1; y = y0 + d; }
    else if ((d -= y1 - y0) < x1 - x0) { x = x1 - d; y = y1; } else { d -= x1 - x0; x = x0; y = y1 - d; }
    pts.push([x, y]);
  }
  const mx = (x0 + x1) / 2, my = (y0 + y1) / 2;
  ctx.moveTo(pts[0][0], pts[0][1]);
  for (let i = 0; i < n; i++) {
    const a = pts[i], b = pts[(i + 1) % n];
    const cx = (a[0] + b[0]) / 2, cy = (a[1] + b[1]) / 2, L = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / L, ny = (b[0] - a[0]) / L; if ((cx - mx) * nx + (cy - my) * ny < 0) { nx = -nx; ny = -ny; }
    ctx.quadraticCurveTo(cx + nx * L * 0.55, cy + ny * L * 0.55, b[0], b[1]);
  }
}

// draws one markup; returns its screen box for tapping
export function drawMarkup(ctx, m, w2s, s, opt = {}) {
  const col = m.col || '#ff3b30', sel = !!opt.sel, light = !!opt.light;
  const px = Math.max(1.2, (m.lw || 3 / s) * s);
  ctx.save(); ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = col; ctx.fillStyle = col;
  const P = m.pts.map(p => w2s(p.x, p.y));
  let box;
  if (sel) { ctx.shadowColor = light ? 'rgba(9,105,218,.9)' : 'rgba(56,189,248,.95)'; ctx.shadowBlur = 8; }
  if (m.k === 'ink') {
    if (P.length === 1) { ctx.beginPath(); ctx.arc(P[0].x, P[0].y, px * (0.4 + (m.pts[0].p ?? 0.5)) / 2, 0, Math.PI * 2); ctx.fill(); }
    for (let i = 1; i < P.length; i++) {
      const w = px * (0.4 + 1.2 * (((m.pts[i - 1].p ?? 0.5) + (m.pts[i].p ?? 0.5)) / 2));
      ctx.lineWidth = w; ctx.beginPath(); ctx.moveTo(P[i - 1].x, P[i - 1].y); ctx.lineTo(P[i].x, P[i].y); ctx.stroke();
    }
  } else if (m.k === 'cl') {
    const [a, b] = P; ctx.lineWidth = px; ctx.beginPath(); cloudPath(ctx, a.x, a.y, b.x, b.y, Math.max(6, (m.bz || 16 / s) * s)); ctx.stroke();
  } else if (m.k === 'ar') {
    const [a, b] = P, L = Math.hypot(b.x - a.x, b.y - a.y) || 1, ux = (b.x - a.x) / L, uy = (b.y - a.y) / L, h = Math.max(10, px * 4.5);
    ctx.lineWidth = px; ctx.beginPath(); ctx.moveTo(a.x, a.y); ctx.lineTo(b.x - ux * h * 0.6, b.y - uy * h * 0.6); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(b.x, b.y); ctx.lineTo(b.x - ux * h - uy * h * 0.5, b.y - uy * h + ux * h * 0.5); ctx.lineTo(b.x - ux * h + uy * h * 0.5, b.y - uy * h - ux * h * 0.5); ctx.closePath(); ctx.fill();
  } else if (m.k === 'tx') {
    const fs = (m.th || 16 / s) * s, p = P[0], lines = String(m.text || '').split('\n');
    if (fs < 3) { ctx.globalAlpha = 0.7; ctx.fillRect(p.x, p.y - 2, Math.max(6, fs * 6), Math.max(2, fs)); box = { x: p.x, y: p.y - 4, w: Math.max(12, fs * 6), h: 8 }; }
    else {
      ctx.font = '600 ' + fs.toFixed(1) + 'px ' + (opt.font || 'sans-serif'); ctx.textBaseline = 'top'; ctx.textAlign = 'left';
      const w = Math.max(...lines.map(l => ctx.measureText(l).width), 4), lh = fs * 1.25;
      ctx.shadowBlur = sel ? 8 : 0;
      ctx.lineWidth = Math.max(2, fs * 0.18); ctx.strokeStyle = light ? 'rgba(255,255,255,.95)' : 'rgba(13,17,23,.9)';
      lines.forEach((l, i) => ctx.strokeText(l, p.x, p.y + i * lh));
      lines.forEach((l, i) => ctx.fillText(l, p.x, p.y + i * lh));
      box = { x: p.x - 4, y: p.y - 4, w: w + 8, h: lh * lines.length + 8 };
    }
  }
  ctx.restore();
  if (!box) {
    const xs = P.map(p => p.x), ys = P.map(p => p.y), pad = Math.max(8, px);
    box = { x: Math.min(...xs) - pad, y: Math.min(...ys) - pad, w: Math.max(...xs) - Math.min(...xs) + pad * 2, h: Math.max(...ys) - Math.min(...ys) + pad * 2 };
  }
  if (sel) { ctx.save(); ctx.strokeStyle = light ? '#0969da' : '#38bdf8'; ctx.lineWidth = 1; ctx.setLineDash([4, 4]); ctx.strokeRect(box.x, box.y, box.w, box.h); ctx.restore(); }
  return box;
}

// does a tap at (x,y) hit the markup's lines (not just its box): ink and arrows need the finger near the stroke
export function hitMarkup(m, box, x, y, w2s, tol = 14) {
  if (x < box.x - tol || x > box.x + box.w + tol || y < box.y - tol || y > box.y + box.h + tol) return false;
  if (m.k === 'tx') return true;
  const P = m.pts.map(p => w2s(p.x, p.y));
  const seg = (a, b) => { const dx = b.x - a.x, dy = b.y - a.y, L = dx * dx + dy * dy; let t = L ? ((x - a.x) * dx + (y - a.y) * dy) / L : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - (a.x + t * dx), y - (a.y + t * dy)); };
  if (m.k === 'cl') { const [a, b] = P, c = [{ x: a.x, y: a.y }, { x: b.x, y: a.y }, { x: b.x, y: b.y }, { x: a.x, y: b.y }]; return c.some((p, i) => seg(p, c[(i + 1) % 4]) < tol + 6); }
  for (let i = 1; i < P.length; i++) if (seg(P[i - 1], P[i]) < tol) return true;
  return P.length === 1 && Math.hypot(P[0].x - x, P[0].y - y) < tol;
}
