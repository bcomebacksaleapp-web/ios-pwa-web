// worker.js — งานหนักทั้งหมดทำในเธรดแยก หน้าจอจะไม่ค้างตอนปรับรีทัช
import * as Q from './pipe.js';

let st = null;
self.onmessage = (e) => {
  const m = e.data;
  try {
    if (m.type === 'prepare') {
      st = Q.prepare(m.rgba, m.seg, m.lm, m.w, m.h);
      self.postMessage({ type: 'prepared', auto: st.auto, geo: st.geo, w: st.w, h: st.h });
    } else if (m.type === 'render') {
      if (!st) return;
      const r = Q.retouch(st, m.p);
      const out = new Uint8ClampedArray(st.n * 4);
      Q.light(st, r, m.p, out);
      self.postMessage({ type: 'image', id: m.id, buf: out.buffer, top: r.top }, [out.buffer]);
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err && err.message || err) });
  }
};
