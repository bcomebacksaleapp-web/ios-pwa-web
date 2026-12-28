// pipe.js — ลำดับขั้นการประมวลผล ใช้ร่วมกันทั้งในแอปและในการทดสอบ
import * as P from './proc.js';

// ขั้นที่ 1: หลังได้ผลจากโมเดล (ทำครั้งเดียวต่อรูป)
// rgba: Uint8ClampedArray ของภาพ, seg: [6 Float32Array] (0 พื้นหลัง 1 ผม 2 ผิวกาย 3 ผิวหน้า 4 เสื้อผ้า 5 อื่น ๆ), lm: [[x,y]] พิกเซล
export function prepare(rgba, seg, lm, w, h) {
  const n = w * h;
  const RGB = P.splitRGB(rgba, n, 4);
  const L = P.luma(...RGB);
  const geo = P.faceGeom(lm);
  const scale = Math.max(w, h) / 1400;
  const conf = new Float32Array(n);
  for (let i = 0; i < n; i++) conf[i] = 1 - seg[0][i];
  const alpha0 = P.personAlpha(conf, L, w, h, geo.nose, scale);
  const masks = P.skinMasks(seg, w, h, geo, lm);
  const meas = P.measure(RGB, seg, w, h, geo);
  return { w, h, n, RGB, L, geo, scale, seg, lm, alpha0, masks, meas, auto: P.autoLight(meas) };
}

// ขั้นที่ 2: รีทัช (ทำใหม่เมื่อปล่อยสไลเดอร์รีทัช) → ได้ตัวคนพร้อม alpha แบบ float
export function retouch(st, p) {
  const { w, h, geo, seg, masks, scale } = st;
  const key = [p.hair, p.shirt, p.spots, p.skin, p.texture].join('|');
  if (st._rkey === key) return st._r;
  const alpha = P.chokeEdge(P.tameHair(st.alpha0, seg[1], w, h, geo, p.hair), w, h, scale);
  let RGB = st.RGB;
  RGB = P.ironShirt(RGB, seg[4], w, h, geo, p.shirt);
  const healed = P.healSpots(RGB, masks, w, h, geo, p.spots);
  RGB = healed.RGB;
  RGB = P.smoothSkin(RGB, masks, w, h, geo, p.skin);
  RGB = P.smoothHair(RGB, seg[1], w, h, geo, p.hair);
  if (p.texture) {
    if (!st._tz) { // โซนที่รีทัชแตะ: ผิว เสื้อผ้า ผม
      const z = new Float32Array(st.n);
      for (let i = 0; i < st.n; i++) z[i] = Math.min(1, Math.max(masks.skin[i], seg[4][i], seg[1][i]));
      st._tz = P.gauss(z, w, h, geo.faceW * 0.01);
    }
    RGB = P.restoreTexture(RGB, st.RGB, st._tz, healed.spots, w, h, geo, p.texture);
  }
  RGB = P.decontaminate(...RGB, alpha, w, h, scale);
  const top = P.headTop(alpha, w, h, geo);
  st._rkey = key; st._r = { alpha, RGB, top };
  return st._r;
}

// ขั้นที่ 3: แสง/สี → RGBA 8 บิต (เร็ว ทำทุกครั้งที่ลากสไลเดอร์)
export function light(st, r, p, out) {
  const lp = {
    exposure: (st.auto.exposure) * p.autoLight + p.bright * 0.5,
    warmth: st.auto.warmth * p.autoLight + p.warm,
    tint: st.auto.tint * p.autoLight * 0.6,
    even: st.auto.even * p.autoLight + p.even,
    contrast: p.contrast, saturation: p.sat, faceLight: p.faceLight,
  };
  return P.applyLight(r.RGB, r.alpha, st.w, st.h, st.geo, st.masks.faceSoft, lp, out);
}

// ขั้นที่ 4: คำนวณกรอบครอป (พิกัดในภาพต้นทาง)
// size: {w,h} ซม., f: {head (สัดส่วนความสูงศีรษะ), top (ระยะเหนือหัว), zoom, dx, dy}
export function frame(st, r, size, f) {
  const g = st.geo;
  const headH = Math.max(10, g.chin[1] - r.top);
  const ratio = f.head * (1 + f.zoom);
  const ch = headH / ratio, cw = ch * size.w / size.h;
  const cy = r.top - f.top * ch + ch / 2 + f.dy * ch;
  const cx = g.cx + f.dx * cw;
  return { cx, cy, cw, ch, angle: f.straight ? g.angle : 0, lacksBody: cy + ch / 2 > st.h + 2 };
}
