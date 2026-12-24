// Export sheets to A3 paper: a title-block frame (a rectangle-like polyline) fitted and centred on the page, as JPEG pages in a PDF.

export const A3 = { w: 420, h: 297 }; // mm, landscape

// The frame a polyline outlines: its bounding box, when every point sits on that box's edges (open or closed, 4 or 5 points).
export function frameBox(pts) {
  if (!pts || pts.length < 4 || pts.length > 6) return null;
  const xs = pts.map(p => p.x), ys = pts.map(p => p.y);
  const b = [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], w = b[2] - b[0], h = b[3] - b[1];
  if (!(w > 0 && h > 0)) return null;
  const tol = Math.max(w, h) * 0.01;
  for (const p of pts) if (Math.min(Math.abs(p.x - b[0]), Math.abs(p.x - b[2])) > tol && Math.min(Math.abs(p.y - b[1]), Math.abs(p.y - b[3])) > tol) return null;
  return b;
}

// Sheet frames found in the drawing: rectangles shaped like ISO paper (1 : 1.414), large, the outer one of each nested pair.
export function findSheets(scene, hidden) {
  const ext = scene.extents, EW = Math.max(ext[2] - ext[0], ext[3] - ext[1]) || 1, found = [];
  for (const ch of scene.chunks) {
    if (ch.kind !== 0 || (hidden && hidden.has(ch.layer))) continue;
    const o = ch.ops; let k = 0;
    while (k < o.length) {
      const t = o[k++];
      if (t === 1) {
        k++; const n = o[k++], at = k; k += 2 * n; // closed flag, point count, points
        if (n < 4 || n > 6) continue;
        const pts = []; for (let j = 0; j < n; j++) pts.push({ x: o[at + 2 * j], y: o[at + 2 * j + 1] });
        const b = frameBox(pts); if (!b) continue;
        const w = b[2] - b[0], h = b[3] - b[1], r = Math.max(w, h) / Math.min(w, h);
        if (r < 1.37 || r > 1.46 || Math.max(w, h) < EW * 0.004) continue;
        found.push(b);
      } else if (t === 2) k += 5; else break;
    }
  }
  found.sort((a, b) => (b[2] - b[0]) * (b[3] - b[1]) - (a[2] - a[0]) * (a[3] - a[1]));
  const keep = [];
  for (const b of found) {
    const cx = (b[0] + b[2]) / 2, cy = (b[1] + b[3]) / 2;
    if (keep.some(k => cx > k[0] && cx < k[2] && cy > k[1] && cy < k[3])) continue; // inside a sheet already kept: its inner border
    keep.push(b);
  }
  if (!keep.length) return [];
  // Smaller title blocks count too (they are scaled up to fill A3). A real sheet holds a drawing: at least a few texts inside it.
  const sheets = keep.filter(b => {
    let n = 0;
    for (const t of scene.texts) if (t.x > b[0] && t.x < b[2] && t.y > b[1] && t.y < b[3] && ++n >= 6) break;
    return n >= 6;
  });
  // reading order: rows from the top, left to right in each row
  const rowH = Math.min(...sheets.map(b => b[3] - b[1])) * 0.5;
  sheets.sort((a, b) => Math.abs(b[3] - a[3]) > rowH ? b[3] - a[3] : a[0] - b[0]);
  return sheets;
}

// One sheet as a page: the frame fitted inside the paper with a margin, centred, at dpi.
export function renderSheet(R, box, opt) {
  const { dpi = 200, light = true, hidden, margin = 5, marks = [], drawMark, font } = opt;
  const bw = box[2] - box[0], bh = box[3] - box[1], land = bw >= bh;
  const pw = land ? A3.w : A3.h, ph = land ? A3.h : A3.w, k = dpi / 25.4;
  const W = Math.round(pw * k), H = Math.round(ph * k), m = margin * k;
  const s = Math.min((W - 2 * m) / bw, (H - 2 * m) / bh), cx = (box[0] + box[2]) / 2, cy = (box[1] + box[3]) / 2;
  const c = document.createElement('canvas'); c.width = W; c.height = H;
  const x = c.getContext('2d');
  R.draw(x, { cx, cy, s, W, H, dpr: 1 }, { light, hidden });
  if (drawMark && marks.length) {
    x.setTransform(1, 0, 0, 1, 0, 0); x.lineCap = 'round'; x.lineJoin = 'round';
    const w2s = (wx, wy) => ({ x: W / 2 + (wx - cx) * s, y: H / 2 - (wy - cy) * s });
    for (const mk of marks) drawMark(x, mk, w2s, s, { light, font });
  }
  return { canvas: c, wmm: pw, hmm: ph, scaleText: '1:' + Math.round(k / s) };
}

const enc = new TextEncoder();
// A plain PDF with one full-page JPEG per page.
export async function makePdf(pages) {
  const parts = [], offs = []; let len = 0;
  const put = d => { const b = typeof d === 'string' ? enc.encode(d) : d; parts.push(b); len += b.length; };
  const obj = (id, body) => { offs[id] = len; put(`${id} 0 obj\n`); for (const p of [].concat(body)) put(p); put('\nendobj\n'); };
  put('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n');
  const n = pages.length, kids = [];
  for (let i = 0; i < n; i++) kids.push(`${3 + i * 3} 0 R`);
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, `<< /Type /Pages /Kids [${kids.join(' ')}] /Count ${n} >>`);
  for (let i = 0; i < n; i++) {
    const p = pages[i], id = 3 + i * 3, wpt = (p.wmm / 25.4 * 72).toFixed(2), hpt = (p.hmm / 25.4 * 72).toFixed(2);
    const jpg = new Uint8Array(await (p.jpeg || await new Promise(ok => p.canvas.toBlob(ok, 'image/jpeg', 0.9))).arrayBuffer());
    const iw = p.cw || p.canvas.width, ih = p.ch || p.canvas.height;
    const cs = `q ${wpt} 0 0 ${hpt} 0 0 cm /Im0 Do Q`;
    obj(id, `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${wpt} ${hpt}] /Resources << /XObject << /Im0 ${id + 2} 0 R >> >> /Contents ${id + 1} 0 R >>`);
    obj(id + 1, [`<< /Length ${cs.length} >>\nstream\n`, cs, '\nendstream']);
    obj(id + 2, [`<< /Type /XObject /Subtype /Image /Width ${iw} /Height ${ih} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${jpg.length} >>\nstream\n`, jpg, '\nendstream']);
  }
  const xref = len, total = 3 + n * 3;
  put(`xref\n0 ${total}\n0000000000 65535 f \n`);
  for (let i = 1; i < total; i++) put(String(offs[i]).padStart(10, '0') + ' 00000 n \n');
  put(`trailer\n<< /Size ${total} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`);
  return new Blob(parts, { type: 'application/pdf' });
}
