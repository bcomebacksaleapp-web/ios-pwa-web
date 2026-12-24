// draw.js — draws a scene (from scene.js) onto a 2D canvas. Used by the app and by Node tests.
export const FONT = '"Helvetica Neue", Arial, Thonburi, "Noto Sans Thai", Tahoma, sans-serif';
// Thai narrow fonts (Cordia New and the like): the user's own font if they added one on this device,
// else Sarabun (free, shipped with the app) drawn narrower to match Cordia's width
export const THAI_FONT = '"DWG User Thai", "Sarabun DWG", Thonburi, Tahoma, sans-serif';
// fonts the user added on this device, by the drawing's font key: { 'cordia new': '"DWGU-ab12"' }
export const FONTS = { map: {}, thai: '' }; // thai: one font for every text that has Thai letters, whatever its style says
// AutoCAD text height is the capital-letter height; the font size that gives that height depends on the font
const capCache = new Map();
export function capK(family) {
  let k = capCache.get(family); if (k) return k;
  k = 1.38;
  try {
    const c = (globalThis.OffscreenCanvas ? new OffscreenCanvas(8, 8) : globalThis.document?.createElement('canvas'));
    const x = c && c.getContext('2d');
    if (x) { x.font = '100px ' + family; const m = x.measureText('H'); if (m.actualBoundingBoxAscent > 20) k = 100 / m.actualBoundingBoxAscent; }
  } catch (e) {}
  capCache.set(family, k); return k;
}
export function fontsChanged() { capCache.clear(); }

function lum(hex) { const n = parseInt(hex.slice(1), 16); const r = (n >> 16) & 255, g = (n >> 8) & 255, b = n & 255; return (0.2126 * r + 0.7152 * g + 0.0722 * b) / 255; }
function mix(hex, to, f) { const n = parseInt(hex.slice(1), 16), m = parseInt(to.slice(1), 16); const c = s => Math.round(((n >> s) & 255) * (1 - f) + ((m >> s) & 255) * f); return '#' + ((c(16) << 16) | (c(8) << 8) | c(0)).toString(16).padStart(6, '0'); }
// make colours readable on the chosen background (AutoCAD does the same with colour 7)
export function adapt(hex, light) {
  const L = lum(hex);
  if (light) return L > 0.88 ? '#000000' : L > 0.62 ? mix(hex, '#000000', 0.45) : hex;
  return L < 0.05 && !/^#0000ff$/i.test(hex) ? mix(hex, '#ffffff', 0.55) : hex;
}

export class Renderer {
  constructor(scene, P2D = globalThis.Path2D) {
    this.s = scene; this.P2D = P2D;
    const e = scene.extents; this.O = [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2];
    this.paths = new Array(scene.chunks.length);
    this.hpaths = new Array(scene.hatches.length);
    this.colorCache = new Map();
    this.lastMs = 0;
  }
  col(hex, light) { const k = hex + light; let c = this.colorCache.get(k); if (!c) this.colorCache.set(k, c = adapt(hex, light)); return c; }
  path(i) {
    let p = this.paths[i]; if (p) return p;
    const ch = this.s.chunks[i], o = ch.ops, ox = this.O[0], oy = this.O[1];
    p = new this.P2D();
    let k = 0;
    while (k < o.length) {
      const t = o[k++];
      if (t === 1) {
        const closed = o[k++], n = o[k++];
        p.moveTo(o[k] - ox, o[k + 1] - oy);
        for (let j = 1; j < n; j++) p.lineTo(o[k + 2 * j] - ox, o[k + 2 * j + 1] - oy);
        if (closed) p.closePath();
        k += 2 * n;
      } else if (t === 2) {
        const cx = o[k] - ox, cy = o[k + 1] - oy, r = o[k + 2], a0 = o[k + 3], a1 = o[k + 4]; k += 5;
        p.moveTo(cx + r * Math.cos(a0), cy + r * Math.sin(a0));
        p.arc(cx, cy, r, a0, a1, false);
      } else if (t === 3) {
        const nr = o[k++];
        for (let q = 0; q < nr; q++) {
          const n = o[k++];
          p.moveTo(o[k] - ox, o[k + 1] - oy);
          for (let j = 1; j < n; j++) p.lineTo(o[k + 2 * j] - ox, o[k + 2 * j + 1] - oy);
          p.closePath(); k += 2 * n;
        }
      } else break;
    }
    return (this.paths[i] = p);
  }
  hpath(i) {
    let p = this.hpaths[i]; if (p) return p;
    const h = this.s.hatches[i], ox = this.O[0], oy = this.O[1];
    p = new this.P2D();
    for (const rg of h.rings) { p.moveTo(rg[0] - ox, rg[1] - oy); for (let j = 2; j < rg.length; j += 2) p.lineTo(rg[j] - ox, rg[j + 1] - oy); p.closePath(); }
    return (this.hpaths[i] = p);
  }
  // view: {cx, cy, s (px per unit), W, H (css px), dpr}
  draw(ctx, view, opt = {}) {
    const t0 = (globalThis.performance || Date).now();
    const { cx, cy, s, W, H, dpr } = view, light = !!opt.light, hidden = opt.hidden || new Set(), fast = !!opt.fast;
    const sc = this.s, O = this.O;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = light ? '#ffffff' : '#0d1117';
    ctx.fillRect(0, 0, W * dpr, H * dpr);
    // visible world rect
    const hw = W / 2 / s, hh = H / 2 / s;
    const vx0 = cx - hw, vx1 = cx + hw, vy0 = cy - hh, vy1 = cy + hh;
    const vis = b => !(b[2] < vx0 || b[0] > vx1 || b[3] < vy0 || b[1] > vy1);
    const tiny = b => (b[2] - b[0]) * s < 0.6 && (b[3] - b[1]) * s < 0.6;
    const setW = () => ctx.setTransform(dpr * s, 0, 0, -dpr * s, dpr * (W / 2 - (cx - O[0]) * s), dpr * (H / 2 + (cy - O[1]) * s));
    setW();
    ctx.lineJoin = 'round'; ctx.lineCap = 'butt';
    const lw = (opt.lineWidth || 1) / s;
    let drawn = 0;
    // fills
    for (let i = 0; i < sc.chunks.length; i++) {
      const ch = sc.chunks[i]; if (ch.kind !== 1 || hidden.has(ch.layer) || !vis(ch.bbox)) continue;
      ctx.fillStyle = this.col(ch.color, light); ctx.fill(this.path(i), 'evenodd'); drawn++;
    }
    // hatch patterns
    for (let i = 0; i < sc.hatches.length; i++) {
      const h = sc.hatches[i]; if (hidden.has(h.layer) || !vis(h.bbox)) continue;
      const c = this.col(h.color, light), p = this.hpath(i);
      if (fast || !h.lines.length) { ctx.globalAlpha = 0.18; ctx.fillStyle = c; ctx.fill(p, 'evenodd'); ctx.globalAlpha = 1; continue; }
      ctx.save(); ctx.clip(p, 'evenodd');
      ctx.strokeStyle = c; ctx.lineWidth = lw;
      const b = h.bbox;
      const cb = [Math.max(b[0], vx0) - O[0], Math.max(b[1], vy0) - O[1], Math.min(b[2], vx1) - O[0], Math.min(b[3], vy1) - O[1]];
      let tinted = false;
      for (const L of h.lines) {
        const nx = -L.uy, ny = L.ux, on = L.ox * nx + L.oy * ny, ou = L.ox * L.ux + L.oy * L.uy;
        if (Math.abs(on) * s < 2.5) { if (!tinted) { ctx.globalAlpha = 0.18; ctx.fillStyle = c; ctx.fill(p, 'evenodd'); ctx.globalAlpha = 1; tinted = true; } continue; }
        const bx = L.bx - O[0], by = L.by - O[1];
        let dmin = Infinity, dmax = -Infinity, tmin = Infinity, tmax = -Infinity;
        for (const [x, y] of [[cb[0], cb[1]], [cb[2], cb[1]], [cb[0], cb[3]], [cb[2], cb[3]]]) {
          const d = (x - bx) * nx + (y - by) * ny, t = (x - bx) * L.ux + (y - by) * L.uy;
          dmin = Math.min(dmin, d); dmax = Math.max(dmax, d); tmin = Math.min(tmin, t); tmax = Math.max(tmax, t);
        }
        let k0 = Math.ceil(dmin / on), k1 = Math.floor(dmax / on); if (k0 > k1) [k0, k1] = [k1, k0];
        if (k1 - k0 > 3000) { if (!tinted) { ctx.globalAlpha = 0.18; ctx.fillStyle = c; ctx.fill(p, 'evenodd'); ctx.globalAlpha = 1; tinted = true; } continue; }
        const dash = L.dash && L.dash.length ? L.dash.map(v => Math.max(Math.abs(v), 1 / s)) : null;
        const T = dash ? dash.reduce((a, v) => a + v, 0) : 0;
        if (dash && T * s < 3) { ctx.setLineDash([]); } else ctx.setLineDash(dash ? (dash.length % 2 ? [...dash, ...dash] : dash) : []);
        ctx.beginPath();
        for (let k = k0; k <= k1; k++) {
          const px = bx + k * L.ox, py = by + k * L.oy;
          let a = tmin - k * ou, z = tmax - k * ou;
          if (dash && T > 0) a = Math.floor(a / T) * T;
          ctx.moveTo(px + L.ux * a, py + L.uy * a); ctx.lineTo(px + L.ux * z, py + L.uy * z);
        }
        ctx.stroke();
      }
      ctx.setLineDash([]); ctx.restore(); setW();
    }
    // strokes
    ctx.lineWidth = lw;
    let lastDash = null;
    for (let i = 0; i < sc.chunks.length; i++) {
      const ch = sc.chunks[i]; if (ch.kind !== 0 || hidden.has(ch.layer) || !vis(ch.bbox)) continue;
      if (fast && tiny(ch.bbox) && ch.n < 3) continue;
      ctx.strokeStyle = this.col(ch.color, light);
      let dash = null;
      if (ch.dash && !fast) { const T = ch.dash.reduce((a, v) => a + v, 0); if (T * s > 4) dash = ch.dash; }
      if (dash !== lastDash) { ctx.setLineDash(dash || []); lastDash = dash; }
      ctx.stroke(this.path(i)); drawn++;
    }
    ctx.setLineDash([]);
    // texts (screen space, so they stay crisp)
    // AutoCAD text height is the capital-letter height, so the font size is a little larger than it
    const capL = capK(FONT), capT = capK(THAI_FONT), userK = new Map();
    const minPx = fast ? 3 : 0.45;
    ctx.textBaseline = 'alphabetic';
    for (const t of sc.texts) {
      if (hidden.has(t.layer)) continue;
      const px = t.h * s; if (px < minPx || px > 4000) continue;
      const rad = (Math.max(t.w, t.h * t.lines.length * t.lh) + t.h) ;
      if (t.x + rad < vx0 || t.x - rad > vx1 || t.y + rad < vy0 || t.y - rad > vy1) continue;
      const sx = W / 2 + (t.x - cx) * s, sy = H / 2 - (t.y - cy) * s;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.translate(sx, sy); if (t.rot) ctx.rotate(-t.rot); if (t.wf !== 1) ctx.scale(t.wf, 1);
      ctx.fillStyle = this.col(t.color, light);
      if (px < (fast ? 4 : 1.6)) { // too small for letters: draw a bar of the text's size, like AutoCAD's blur
        const w = t.w / t.wf * s, n = t.lines.length;
        ctx.globalAlpha = 0.6; const x0 = t.ha === 1 ? -w / 2 : t.ha === 2 ? -w : 0; const bh = Math.max(0.6, px * (1 + (n - 1) * t.lh) * 0.8); ctx.fillRect(x0, t.va === 3 ? 0 : t.va === 2 ? -bh / 2 : -bh, w, bh); ctx.globalAlpha = 1; continue;
      }
      const uf = (t.th && FONTS.thai) || (t.sf && FONTS.map[t.sf]), th = t.fk === 'th' || t.th;
      let fam = FONT, CAP = capL;
      if (uf) { fam = uf + ', ' + (th ? THAI_FONT : FONT); CAP = userK.get(uf) || (userK.set(uf, capK(fam)), userK.get(uf)); }
      else if (th) { fam = THAI_FONT; CAP = capT; if (!t.fitW) ctx.scale(0.84, 1); } // Sarabun is wider than Cordia: draw it narrower
      ctx.font = (px * CAP).toFixed(2) + 'px ' + fam;
      ctx.textAlign = t.ha === 1 ? 'center' : t.ha === 2 ? 'right' : 'left';
      const n = t.lines.length, step = px * t.lh, blockH = px + (n - 1) * step;
      let top = t.va === 3 ? 0 : t.va === 2 ? -blockH / 2 : t.va === 1 ? -blockH - px * 0.22 : -px;
      if (t.fitW && n === 1) { const mw = ctx.measureText(t.lines[0]).width; if (mw > 0) { const k = t.fitW * s / mw; if (k > 0.2 && k < 5) ctx.scale(k / (t.wf || 1), 1); } }
      for (let i = 0; i < n; i++) if (t.lines[i]) ctx.fillText(t.lines[i], 0, top + px + i * step);
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    this.lastMs = (globalThis.performance || Date).now() - t0;
    return drawn;
  }
}

// nearest snap point within r (world units); prefers ends/centres over mids
export class SnapIndex {
  constructor(snaps, ext) {
    this.p = snaps; const W = Math.max(ext[2] - ext[0], ext[3] - ext[1], 1e-9);
    this.N = 192; this.x0 = ext[0] - W * 0.05; this.y0 = ext[1] - W * 0.05; this.cs = W * 1.1 / this.N;
    const N = this.N, cnt = new Uint32Array(N * N + 1), n = snaps.length / 3;
    const cell = i => { const gx = Math.floor((snaps[3 * i] - this.x0) / this.cs), gy = Math.floor((snaps[3 * i + 1] - this.y0) / this.cs); return (gx < 0 || gy < 0 || gx >= N || gy >= N) ? N * N : gy * N + gx; };
    for (let i = 0; i < n; i++) cnt[cell(i)]++;
    const start = new Uint32Array(N * N + 2); for (let i = 0; i <= N * N; i++) start[i + 1] = start[i] + cnt[i];
    const fill = start.slice(), idx = new Uint32Array(n);
    for (let i = 0; i < n; i++) idx[fill[cell(i)]++] = i;
    this.start = start; this.idx = idx;
  }
  near(x, y, r) {
    const { N, x0, y0, cs, p, start, idx } = this;
    let best = null, bd = Infinity;
    const g = v => Math.floor(v / cs);
    const ix0 = Math.max(0, g(x - r - x0)), ix1 = Math.min(N - 1, g(x + r - x0)), iy0 = Math.max(0, g(y - r - y0)), iy1 = Math.min(N - 1, g(y + r - y0));
    const visit = c => { for (let k = start[c]; k < start[c + 1]; k++) { const i = idx[k]; const dx = p[3 * i] - x, dy = p[3 * i + 1] - y; let d = dx * dx + dy * dy; if (d > r * r) continue; const t = p[3 * i + 2]; d *= (t === 1 || t === 3) ? 1 : 1.8; if (d < bd) { bd = d; best = { x: p[3 * i], y: p[3 * i + 1], t }; } } };
    if (ix0 <= ix1 && iy0 <= iy1 && (ix1 - ix0 + 1) * (iy1 - iy0 + 1) < 4000) for (let j = iy0; j <= iy1; j++) for (let i = ix0; i <= ix1; i++) visit(j * N + i);
    visit(N * N);
    return best;
  }
}
