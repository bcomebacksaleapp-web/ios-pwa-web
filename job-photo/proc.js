// proc.js — งานประมวลผลรูปทั้งหมด ทำในเครื่อง ไม่ส่งรูปออกไปที่ไหน
// ฟังก์ชันในไฟล์นี้ทำงานกับ Float32Array ล้วน ๆ จึงใช้ได้ทั้งในเบราว์เซอร์และใน node (ไว้ทดสอบ)

export const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
const smooth = (e0, e1, x) => { const t = clamp01((x - e0) / (e1 - e0)); return t * t * (3 - 2 * t); };

// ---------- เบลอ ----------
// box blur แยกแกน ขอบภาพใช้ค่าขอบ (clamp)
function boxH(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let y = 0; y < h; y++) {
    const o = y * w;
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[o + Math.min(w - 1, Math.max(0, i))];
    for (let x = 0; x < w; x++) {
      dst[o + x] = s * inv;
      const add = Math.min(w - 1, x + r + 1), sub = Math.max(0, x - r);
      s += src[o + add] - src[o + sub];
    }
  }
}
function boxV(src, dst, w, h, r) {
  const inv = 1 / (2 * r + 1);
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let i = -r; i <= r; i++) s += src[Math.min(h - 1, Math.max(0, i)) * w + x];
    for (let y = 0; y < h; y++) {
      dst[y * w + x] = s * inv;
      const add = Math.min(h - 1, y + r + 1), sub = Math.max(0, y - r);
      s += src[add * w + x] - src[sub * w + x];
    }
  }
}
export function boxBlur(src, w, h, r) {
  r = Math.max(0, Math.round(r));
  const out = new Float32Array(src.length);
  if (r === 0) { out.set(src); return out; }
  const tmp = new Float32Array(src.length);
  boxH(src, tmp, w, h, r); boxV(tmp, out, w, h, r);
  return out;
}
// เกาส์เซียนโดยประมาณ (box 3 รอบ)
export function gauss(src, w, h, sigma) {
  if (sigma < 0.5) return Float32Array.from(src);
  const r = Math.max(1, Math.round((Math.sqrt(4 * sigma * sigma / 3 + 1) - 1) / 2));
  const a = new Float32Array(src.length), b = new Float32Array(src.length);
  boxH(src, a, w, h, r); boxV(a, b, w, h, r);
  boxH(b, a, w, h, r); boxV(a, b, w, h, r);
  boxH(b, a, w, h, r); boxV(a, b, w, h, r);
  return b;
}
// เบลอเฉพาะในพื้นที่ mask (ไม่ให้สีนอกพื้นที่ไหลเข้ามา)
export function normGauss(v, m, w, h, sigma) {
  const n = v.length, vm = new Float32Array(n);
  for (let i = 0; i < n; i++) vm[i] = v[i] * m[i];
  const a = gauss(vm, w, h, sigma), b = gauss(m, w, h, sigma);
  for (let i = 0; i < n; i++) a[i] = b[i] > 1e-4 ? a[i] / b[i] : v[i];
  return a;
}
// guided filter (He et al.) ทำให้ขอบ mask เกาะตามขอบจริงของภาพ
export function guided(I, p, w, h, r, eps) {
  const n = I.length;
  const Ip = new Float32Array(n), II = new Float32Array(n);
  for (let i = 0; i < n; i++) { Ip[i] = I[i] * p[i]; II[i] = I[i] * I[i]; }
  const mI = boxBlur(I, w, h, r), mP = boxBlur(p, w, h, r), mIp = boxBlur(Ip, w, h, r), mII = boxBlur(II, w, h, r);
  const A = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const v = mII[i] - mI[i] * mI[i], c = mIp[i] - mI[i] * mP[i];
    A[i] = c / (v + eps); B[i] = mP[i] - A[i] * mI[i];
  }
  const mA = boxBlur(A, w, h, r), mB = boxBlur(B, w, h, r);
  const q = new Float32Array(n);
  for (let i = 0; i < n; i++) q[i] = mA[i] * I[i] + mB[i];
  return q;
}

// ---------- ช่วยเรื่องภาพ ----------
export function splitRGB(u8, n, stride = 4) {
  const R = new Float32Array(n), G = new Float32Array(n), B = new Float32Array(n);
  for (let i = 0, j = 0; i < n; i++, j += stride) { R[i] = u8[j] / 255; G[i] = u8[j + 1] / 255; B[i] = u8[j + 2] / 255; }
  return [R, G, B];
}
export const luma = (R, G, B) => { const L = new Float32Array(R.length); for (let i = 0; i < L.length; i++) L[i] = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i]; return L; };

// เติมรูปหลายเหลี่ยมลง mask (ค่า v)
export function fillPoly(mask, w, h, pts, v = 1) {
  let x0 = Infinity, x1 = -Infinity, y0 = Infinity, y1 = -Infinity;
  for (const [x, y] of pts) { x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y); }
  x0 = Math.max(0, Math.floor(x0)); x1 = Math.min(w - 1, Math.ceil(x1)); y0 = Math.max(0, Math.floor(y0)); y1 = Math.min(h - 1, Math.ceil(y1));
  for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
    let inside = false;
    for (let i = 0, j = pts.length - 1; i < pts.length; j = i++) {
      const [xi, yi] = pts[i], [xj, yj] = pts[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    if (inside) mask[y * w + x] = Math.max(mask[y * w + x], v);
  }
}
export function fillDisc(mask, w, h, cx, cy, r, v = 1) {
  for (let y = Math.max(0, Math.floor(cy - r)); y <= Math.min(h - 1, Math.ceil(cy + r)); y++)
    for (let x = Math.max(0, Math.floor(cx - r)); x <= Math.min(w - 1, Math.ceil(cx + r)); x++)
      if ((x - cx) ** 2 + (y - cy) ** 2 <= r * r) mask[y * w + x] = Math.max(mask[y * w + x], v);
}

// ---------- จุดอ้างอิงใบหน้า (MediaPipe Face Landmarker 478 จุด) ----------
export const LM = {
  eyeR: [33, 7, 163, 144, 145, 153, 154, 155, 133, 173, 157, 158, 159, 160, 161, 246],
  eyeL: [362, 382, 381, 380, 374, 373, 390, 249, 263, 466, 388, 387, 386, 385, 384, 398],
  lips: [61, 146, 91, 181, 84, 17, 314, 405, 321, 375, 291, 409, 270, 269, 267, 0, 37, 39, 40, 185],
  browR: [70, 63, 105, 66, 107, 55, 65, 52, 53, 46],
  browL: [336, 296, 334, 293, 300, 276, 283, 282, 295, 285],
  nostril: [98, 327, 64, 294, 240, 460, 2, 97, 326],
};

// สรุปตำแหน่งหน้า
export function faceGeom(lm) {
  const P = (i) => lm[i];
  const eyeR = avg(LM.eyeR.map(P)), eyeL = avg(LM.eyeL.map(P));
  const left = P(234), right = P(454);
  const faceW = Math.hypot(right[0] - left[0], right[1] - left[1]);
  const angle = Math.atan2(eyeL[1] - eyeR[1], eyeL[0] - eyeR[0]); // เอียงกี่เรเดียน
  return {
    eyeR, eyeL, faceW, angle,
    cx: (left[0] + right[0]) / 2, nose: P(1), chin: P(152), brow: P(10),
    left, right, mouthL: P(61), mouthR: P(291), noseBase: P(2), lipLow: P(17),
  };
}
function avg(pts) { let x = 0, y = 0; for (const p of pts) { x += p[0]; y += p[1]; } return [x / pts.length, y / pts.length]; }

// ---------- 1) mask คน ----------
// conf = ความน่าจะเป็นที่เป็นคน (1 - พื้นหลัง) จากโมเดล, เก็บเฉพาะก้อนที่ติดกับหน้า แล้วเกลาขอบตามภาพจริง
export function personAlpha(conf, L, w, h, seed, scale) {
  const n = w * h;
  // flood fill จากหน้า เก็บเฉพาะก้อนหลัก (ตัด "เงา" ที่โมเดลหลงเห็นเป็นคนตามมุมภาพ)
  const keep = new Uint8Array(n), q = new Int32Array(n);
  let qh = 0, qt = 0;
  const s0 = Math.round(seed[1]) * w + Math.round(seed[0]);
  if (conf[s0] > 0.35) { keep[s0] = 1; q[qt++] = s0; }
  while (qh < qt) {
    const i = q[qh++], x = i % w, y = (i / w) | 0;
    const nb = [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1];
    for (const j of nb) if (j >= 0 && !keep[j] && conf[j] > 0.35) { keep[j] = 1; q[qt++] = j; }
  }
  const kf = new Float32Array(n); for (let i = 0; i < n; i++) kf[i] = keep[i];
  const kd = gauss(kf, w, h, 4 * scale);
  const p = new Float32Array(n);
  for (let i = 0; i < n; i++) p[i] = conf[i] * (kd[i] > 0.02 ? 1 : 0);
  // เกลาขอบด้วย guided filter แล้วบีบช่วงให้คม
  const g = guided(L, p, w, h, Math.max(2, Math.round(5 * scale)), 2e-4);
  const a = new Float32Array(n);
  for (let i = 0; i < n; i++) a[i] = smooth(0.3, 0.88, 0.55 * g[i] + 0.45 * p[i]);
  return a;
}

// ---------- 2) จัดผมไม่ให้ฟู ----------
// ตัดเส้นผมชี้/ผมฟูรอบนอกโดยทำให้ขอบผมเรียบขึ้น เฉพาะโซนผม ไม่แตะหน้าและลำตัว
export function tameHair(alpha, hair, w, h, geo, s) {
  if (s <= 0.001) return alpha;
  const n = w * h, fw = geo.faceW;
  const hz = gauss(hair, w, h, fw * 0.04);
  const zone = new Float32Array(n);
  const yStop = geo.eyeR[1] + (geo.chin[1] - geo.eyeR[1]) * 0.3; // ใต้ระดับนี้ไม่ยุ่ง (ใบหู คาง คอ)
  for (let i = 0; i < n; i++) {
    const y = (i / w) | 0;
    zone[i] = clamp01(hz[i] * 2.2) * (1 - smooth(yStop - fw * 0.1, yStop + fw * 0.05, y));
  }
  const sm = gauss(alpha, w, h, fw * (0.012 + 0.05 * s));
  const t = 0.5 + 0.14 * s, bw = 0.1;
  const out = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const a2 = smooth(t - bw, t + bw, sm[i]);
    const z = zone[i];
    out[i] = alpha[i] * (1 - z) + Math.min(alpha[i], a2) * z;
  }
  return out;
}

// หดขอบเข้ามาเล็กน้อย กันขอบขาวของพื้นหลังเดิมติดรอบตัว
export function chokeEdge(a, w, h, scale) {
  const g = gauss(a, w, h, 1.3 * scale), o = new Float32Array(a.length);
  for (let i = 0; i < a.length; i++) o[i] = Math.min(a[i], smooth(0.4, 0.98, g[i]));
  return o;
}

// ---------- 3) ลบพื้นหลังเดิมที่ติดขอบ (decontaminate) ----------
export function decontaminate(R, G, B, a, w, h, scale) {
  const n = w * h, bgw = new Float32Array(n);
  for (let i = 0; i < n; i++) bgw[i] = (1 - a[i]) ** 2;
  const sig = 10 * scale;
  const out = [];
  for (const C of [R, G, B]) {
    const bc = normGauss(C, bgw, w, h, sig), F = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const ai = a[i];
      if (ai > 0.97 || ai < 0.01) { F[i] = C[i]; continue; }
      const f = (C[i] - (1 - ai) * bc[i]) / Math.max(ai, 0.08);
      F[i] = clamp01(f * 0.85 + C[i] * 0.15);
    }
    out.push(F);
  }
  return out;
}

// ---------- 4) รีดเสื้อ (ลดรอยยับ) ----------
// แยกความถี่: รอยยับเป็นแสงเงาขนาดกลาง ความต่างไม่มาก → ลดลง
// ส่วนตะเข็บ ซิป กระเป๋า ตัวอักษรบนเสื้อ ที่ความต่างสูงจะถูกเก็บไว้
export function ironShirt(RGB, cloth, w, h, geo, s) {
  if (s <= 0.001) return RGB;
  const n = w * h, fw = geo.faceW;
  const [R, G, B] = RGB, L = luma(R, G, B);
  const m = new Float32Array(n); for (let i = 0; i < n; i++) m[i] = smooth(0.45, 0.85, cloth[i]);
  const b1 = normGauss(L, m, w, h, fw * 0.006);
  const b2 = normGauss(L, m, w, h, fw * 0.16);
  const mz = gauss(m, w, h, fw * 0.02);
  const t1 = 0.05 + 0.05 * s, t2 = t1 + 0.1;
  const oR = new Float32Array(n), oG = new Float32Array(n), oB = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const W = b1[i] - b2[i], aw = Math.abs(W);
    const keep = 1 - smooth(t1, t2, aw); // ความต่างสูง = ตะเข็บ/ตัวหนังสือ เก็บไว้
    const z = Math.min(mz[i], m[i]);
    const Ln = L[i] - s * 0.8 * W * keep * z;
    const k = L[i] > 1e-3 ? Math.max(0.5, Math.min(1.8, Ln / L[i])) : 1;
    oR[i] = clamp01(R[i] * k); oG[i] = clamp01(G[i] * k); oB[i] = clamp01(B[i] * k);
  }
  return [oR, oG, oB];
}

// ---------- 5) ผิวหน้า: ลบรอยสิว + เนียนผิว ----------
export function skinMasks(seg, w, h, geo, lm) {
  const n = w * h, fw = geo.faceW;
  const ex = new Float32Array(n); // ส่วนที่ห้ามแตะ: ตา คิ้ว ปาก รูจมูก หนวด
  fillPoly(ex, w, h, LM.eyeR.map((i) => lm[i]));
  fillPoly(ex, w, h, LM.eyeL.map((i) => lm[i]));
  fillPoly(ex, w, h, LM.lips.map((i) => lm[i]));
  for (const i of [...LM.browR, ...LM.browL]) fillDisc(ex, w, h, lm[i][0], lm[i][1], fw * 0.04);
  for (const i of LM.nostril) fillDisc(ex, w, h, lm[i][0], lm[i][1], fw * 0.035);
  for (const i of [...LM.eyeR, ...LM.eyeL]) fillDisc(ex, w, h, lm[i][0], lm[i][1], fw * 0.025);
  // กรอบหนวด/เคราใต้จมูกถึงคาง ไม่ทำลบจุด (กันหนวดเครากลายเป็น "สิว")
  const mx0 = geo.mouthL[0] - fw * 0.1, mx1 = geo.mouthR[0] + fw * 0.1;
  const beard = [[mx0, geo.noseBase[1]], [mx1, geo.noseBase[1]], [mx1 + fw * 0.05, geo.chin[1]], [mx0 - fw * 0.05, geo.chin[1]]];
  const beardM = new Float32Array(n); fillPoly(beardM, w, h, beard);
  const exS = gauss(ex, w, h, fw * 0.015), beS = gauss(beardM, w, h, fw * 0.02);
  const skin = new Float32Array(n), spotZone = new Float32Array(n);
  const [faceSkin, bodySkin] = [seg[3], seg[2]];
  for (let i = 0; i < n; i++) {
    const sk = smooth(0.4, 0.8, faceSkin[i] + bodySkin[i] * 0.6) * (1 - clamp01(exS[i] * 1.6));
    skin[i] = sk;
    spotZone[i] = sk * (1 - clamp01(beS[i] * 1.3));
  }
  const faceOnly = new Float32Array(n);
  for (let i = 0; i < n; i++) faceOnly[i] = smooth(0.3, 0.7, faceSkin[i]);
  return { skin, spotZone, faceSoft: gauss(faceOnly, w, h, fw * 0.06) };
}

export function healSpots(RGB, masks, w, h, geo, s) {
  if (s <= 0.001) return { RGB, spots: null };
  const n = w * h, fw = geo.faceW;
  const [R, G, B] = RGB, L = luma(R, G, B);
  const red = new Float32Array(n);
  for (let i = 0; i < n; i++) red[i] = (R[i] - G[i]) / (R[i] + G[i] + 0.02);
  const zone = masks.spotZone;
  const Lb = normGauss(L, zone, w, h, fw * 0.022), Ls = gauss(L, w, h, Math.max(0.6, fw * 0.002));
  const Rb = normGauss(red, zone, w, h, fw * 0.022), Rs = gauss(red, w, h, Math.max(0.6, fw * 0.003));
  const spot = new Float32Array(n);
  const tD = 0.045 - 0.02 * s, tR = 0.06 - 0.025 * s;
  for (let i = 0; i < n; i++) {
    if (zone[i] < 0.05) continue;
    const dark = (Lb[i] - Ls[i]) / Math.max(0.15, Lb[i]); // มืดกว่ารอบ ๆ แบบสัมพัทธ์
    const rd = Rs[i] - Rb[i];
    const v = Math.max(smooth(tD, tD * 2.2, dark), smooth(tR, tR * 2.2, rd));
    spot[i] = v * zone[i];
  }
  const grow = gauss(spot, w, h, fw * 0.006);
  const sm = new Float32Array(n);
  for (let i = 0; i < n; i++) sm[i] = clamp01(grow[i] * 2.5);
  const good = new Float32Array(n);
  for (let i = 0; i < n; i++) good[i] = zone[i] * (1 - sm[i]) + 1e-3;
  const out = [];
  for (const C of [R, G, B]) {
    const fill = normGauss(C, good, w, h, fw * 0.02);
    const fine = gauss(C, w, h, Math.max(0.6, fw * 0.002));
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = sm[i] * Math.min(1, 0.6 + 0.6 * s);
      // เติมด้วยสีผิวรอบ ๆ + คืนเม็ดผิวละเอียดบางส่วนให้ไม่ดูแบน
      const tex = (C[i] - fine[i]) * 0.5;
      o[i] = clamp01(C[i] * (1 - k) + (fill[i] + tex) * k);
    }
    out.push(o);
  }
  return { RGB: out, spots: sm };
}

export function smoothSkin(RGB, masks, w, h, geo, s) {
  if (s <= 0.001) return RGB;
  const n = w * h, fw = geo.faceW;
  const L = luma(...RGB);
  const r = Math.max(2, Math.round(fw * 0.012));
  return RGB.map((C) => {
    const q = guided(L, C, w, h, r, 0.0015);
    const fine = gauss(C, w, h, Math.max(0.6, fw * 0.0018));
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const k = masks.skin[i] * s * 0.6;
      const tex = (C[i] - fine[i]) * 0.6; // เก็บเม็ดผิว ไม่ให้หน้าเป็นพลาสติก
      o[i] = clamp01(C[i] * (1 - k) + (q[i] + tex) * k);
    }
    return o;
  });
}

// ผมเนียนขึ้นเล็กน้อย (ลดเส้นฟูในเนื้อผม)
export function smoothHair(RGB, hair, w, h, geo, s) {
  if (s <= 0.001) return RGB;
  const n = w * h;
  const L = luma(...RGB);
  const hm = gauss(hair, w, h, geo.faceW * 0.01);
  return RGB.map((C) => {
    const q = guided(L, C, w, h, Math.max(2, Math.round(geo.faceW * 0.008)), 0.004);
    const o = new Float32Array(n);
    for (let i = 0; i < n; i++) { const k = clamp01(hm[i] * 1.5) * s * 0.6; o[i] = C[i] * (1 - k) + q[i] * k; }
    return o;
  });
}

// ---------- 6) แสงและสี ----------
// วัดค่าจากผิวหน้า: ความสว่าง สมดุลสี และแสงซ้าย-ขวาไม่เท่ากัน
export function measure(RGB, seg, w, h, geo) {
  const [R, G, B] = RGB, face = seg[3];
  let sr = 0, sg = 0, sb = 0, c = 0, lL = 0, cL = 0, lR = 0, cR = 0;
  for (let i = 0; i < R.length; i++) {
    if (face[i] < 0.6) continue;
    sr += R[i]; sg += G[i]; sb += B[i]; c++;
    const l = 0.299 * R[i] + 0.587 * G[i] + 0.114 * B[i];
    if (i % w < geo.cx) { lL += l; cL++; } else { lR += l; cR++; }
  }
  if (!c) return null;
  const r = sr / c, g = sg / c, b = sb / c;
  return { r, g, b, L: 0.299 * r + 0.587 * g + 0.114 * b, left: cL ? lL / cL : 0, right: cR ? lR / cR : 0 };
}

// ค่าแนะนำอัตโนมัติ (ใช้เป็นจุดตั้งต้นของสไลเดอร์)
export function autoLight(m) {
  if (!m) return { exposure: 0, warmth: 0, tint: 0, even: 0 };
  // ผิวที่สมดุลดีโดยประมาณ G/R≈0.78, B/R≈0.66
  const warm = (m.b / m.r) - 0.64, mag = (m.g / m.r) - 0.76;
  const exposure = Math.max(-0.4, Math.min(0.45, Math.log2(0.5 / Math.max(0.05, m.L))));
  const even = Math.max(-1, Math.min(1, (m.left - m.right) / Math.max(0.05, (m.left + m.right) / 2) * 1.5));
  return {
    exposure: +exposure.toFixed(2),
    warmth: +Math.max(-1, Math.min(1, warm * 5)).toFixed(2), // ติดลบ = รูปอุ่นเกิน → ลดความอุ่น
    tint: +Math.max(-1, Math.min(1, mag * 5)).toFixed(2),
    even: +even.toFixed(2),
  };
}

// ทาแสง/สีกับภาพตัวคน แล้วออกเป็น RGBA (ใส่ alpha)
// p: {exposure (สต็อป), contrast (-1..1), warmth (-1..1, + = อุ่นขึ้น), tint, saturation, even (-1..1), faceLight (0..1)}
export function applyLight(RGB, alpha, w, h, geo, faceSoft, p, outU8) {
  const [R, G, B] = RGB, n = w * h;
  const ex = Math.pow(2, p.exposure || 0);
  const wr = 1 + 0.12 * (p.warmth || 0), wb = 1 - 0.14 * (p.warmth || 0), wg = 1 - 0.06 * (p.tint || 0);
  const con = 1 + 0.5 * (p.contrast || 0), sat = 1 + (p.saturation || 0);
  const ev = p.even || 0, fl = p.faceLight || 0;
  const span = geo.faceW * 1.2;
  for (let i = 0, j = 0; i < n; i++, j += 4) {
    const x = i % w;
    const ramp = 1 + ev * 0.18 * Math.max(-1, Math.min(1, (x - geo.cx) / span)); // เกลี่ยแสงซ้าย-ขวา
    const fboost = 1 + fl * 0.22 * faceSoft[i];
    let r = R[i] * wr * ex * ramp * fboost, g = G[i] * wg * ex * ramp * fboost, b = B[i] * wb * ex * ramp * fboost;
    // ไฮไลต์ไม่ให้ขาวโพลน (soft clip)
    r = r > 0.85 ? 0.85 + (1 - Math.exp(-(r - 0.85) / 0.15)) * 0.15 : r;
    g = g > 0.85 ? 0.85 + (1 - Math.exp(-(g - 0.85) / 0.15)) * 0.15 : g;
    b = b > 0.85 ? 0.85 + (1 - Math.exp(-(b - 0.85) / 0.15)) * 0.15 : b;
    r = (r - 0.5) * con + 0.5; g = (g - 0.5) * con + 0.5; b = (b - 0.5) * con + 0.5;
    const l = 0.299 * r + 0.587 * g + 0.114 * b;
    r = l + (r - l) * sat; g = l + (g - l) * sat; b = l + (b - l) * sat;
    outU8[j] = clamp01(r) * 255 + 0.5; outU8[j + 1] = clamp01(g) * 255 + 0.5; outU8[j + 2] = clamp01(b) * 255 + 0.5;
    outU8[j + 3] = alpha[i] * 255 + 0.5;
  }
  return outU8;
}

// แก้ภาพเป็นวุ้น: คืนรายละเอียดเล็ก ๆ (เม็ดผิว เนื้อผ้า เส้นผม) จากรูปจริงกลับมา
// หลังรีทัช แล้วใส่เกรนบาง ๆ ให้ดูเป็นรูปถ่าย ไม่เรียบเหมือนพลาสติก
// ไม่คืนรายละเอียดตรงจุดที่ลบสิวไปแล้ว
export function restoreTexture(RGB, ORIG, zone, spots, w, h, geo, s) {
  if (s <= 0.001) return RGB;
  const n = w * h, sig = Math.max(0.8, geo.faceW * 0.0045);
  return RGB.map((C, ci) => {
    const O = ORIG[ci], bo = gauss(O, w, h, sig), bc = gauss(C, w, h, sig), out = new Float32Array(n);
    for (let i = 0; i < n; i++) {
      const z = zone[i] * s * (spots ? 1 - spots[i] : 1);
      // เกรนคงที่ (สุ่มจากตำแหน่ง) ให้ทุกครั้งออกมาเหมือนเดิม
      let hsh = (i * 2654435761 + ci * 40503) >>> 0; hsh ^= hsh >>> 15; hsh = Math.imul(hsh, 2246822519) >>> 0; hsh ^= hsh >>> 13;
      const grain = ((hsh & 1023) / 1023 - 0.5) * 0.012 * zone[i] * s;
      out[i] = clamp01(C[i] + z * ((O[i] - bo[i]) - (C[i] - bc[i])) + grain);
    }
    return out;
  });
}

// หาขอบบนของศีรษะ (ปลายผม) จาก alpha
export function headTop(alpha, w, h, geo) {
  const x0 = Math.max(0, Math.round(geo.cx - geo.faceW * 0.35)), x1 = Math.min(w - 1, Math.round(geo.cx + geo.faceW * 0.35));
  for (let y = 0; y < h; y++) {
    let c = 0;
    for (let x = x0; x <= x1; x++) if (alpha[y * w + x] > 0.5) c++;
    if (c > (x1 - x0) * 0.08) return y;
  }
  return Math.max(0, geo.brow[1] - (geo.chin[1] - geo.brow[1]) * 0.45);
}

// ---------- จัดเรียงรูปลงกระดาษ (shelf packing) ----------
// items: [{w,h,count}] หน่วย ซม. → คืน [{x,y,w,h,idx}]
export function packSheet(pageW, pageH, items, margin = 0.3, gap = 0.2) {
  const list = [];
  items.forEach((it, idx) => { for (let k = 0; k < it.count; k++) list.push({ w: it.w, h: it.h, idx }); });
  list.sort((a, b) => b.h - a.h);
  const placed = [];
  let y = margin, rowH = 0, x = margin;
  for (const it of list) {
    if (x + it.w > pageW - margin + 1e-6) { y += rowH + gap; x = margin; rowH = 0; }
    if (y + it.h > pageH - margin + 1e-6) continue;
    if (x + it.w > pageW - margin + 1e-6) continue;
    placed.push({ x, y, w: it.w, h: it.h, idx: it.idx });
    x += it.w + gap; rowH = Math.max(rowH, it.h);
  }
  return placed;
}
// จำนวนสูงสุดของขนาดเดียวบนแผ่น
export function maxFit(pageW, pageH, w, h, margin = 0.3, gap = 0.2) {
  const c = Math.floor((pageW - 2 * margin + gap) / (w + gap)), r = Math.floor((pageH - 2 * margin + gap) / (h + gap));
  return Math.max(0, c) * Math.max(0, r);
}

// ---------- ใส่ค่า DPI ลง JPEG (ให้ร้านพิมพ์รู้ขนาดจริง) ----------
export function setJpegDpi(bytes, dpi) {
  const u = new Uint8Array(bytes);
  if (u[0] !== 0xff || u[1] !== 0xd8) return u;
  if (u[2] === 0xff && u[3] === 0xe0 && u[6] === 0x4a && u[7] === 0x46 && u[8] === 0x49 && u[9] === 0x46) {
    u[13] = 1; u[14] = dpi >> 8; u[15] = dpi & 255; u[16] = dpi >> 8; u[17] = dpi & 255;
    return u;
  }
  const app0 = new Uint8Array([0xff, 0xe0, 0, 16, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 1, dpi >> 8, dpi & 255, dpi >> 8, dpi & 255, 0, 0]);
  const out = new Uint8Array(u.length + app0.length);
  out.set(u.subarray(0, 2), 0); out.set(app0, 2); out.set(u.subarray(2), 2 + app0.length);
  return out;
}
