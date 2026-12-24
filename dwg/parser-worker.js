// parser-worker.js — reads DWG/DXF bytes and builds the drawable scene.
// Engine 1: LibreDWG compiled to WebAssembly (GPL-3.0), from jsDelivr at a pinned version.
// Engine 2: acad-ts, a pure JavaScript reader (MIT), used when the WebAssembly engine cannot load
//           (the Claude page blocks downloading .wasm) or when it cannot read a file.
import { buildScene } from './scene.js';
import { fromAcad } from './acad.js';

const here = new URL(self.location.href), q = here.searchParams;
// ?lib= / ?acad= are only for local testing and must point at this same site
const local = (v, fallback) => { if (!v) return fallback; const u = new URL(v, here); return u.origin === here.origin ? u.href : fallback; };
const LIB = local(q.get('lib'), 'https://cdn.jsdelivr.net/npm/@mlightcad/libredwg-web@0.9.10/').replace(/\/?$/, '/');
const ACAD = local(q.get('acad'), 'https://cdn.jsdelivr.net/npm/@node-projects/acad-ts@3.10.0/dist/index-min.js');
let wasmOk = q.get('engine') !== 'acad';
let libP = null, acadP = null, M = null;
const say = (id, stage) => self.postMessage({ id, stage });

async function libre() {
  libP ||= import(LIB + 'dist/libredwg-web.js').then(m => { M = m; return m.LibreDwg.create(LIB + 'wasm'); });
  try { return await libP; } catch (e) { libP = null; throw e; }
}
function viaLibre(lib, buf, isDwg) {
  const ptr = lib.dwg_read_data(buf, isDwg ? M.Dwg_File_Type.DWG : M.Dwg_File_Type.DXF);
  if (!ptr) throw new Error('read-failed');
  const db = lib.convert(ptr);
  try { lib.dwg_free(ptr); } catch (e) {}
  return db;
}
async function viaAcad(buf, isDwg) {
  acadP ||= import(ACAD);
  let A; try { A = await acadP; } catch (e) { acadP = null; throw e; }
  const doc = isDwg ? A.DwgReader.readFromStream(buf, () => {}) : A.DxfReader.readFromStream(new Uint8Array(buf), () => {});
  return fromAcad(doc);
}

self.onmessage = async ev => {
  const { id, name, buf } = ev.data;
  try {
    const head = new TextDecoder('latin1').decode(new Uint8Array(buf, 0, Math.min(32, buf.byteLength)));
    const isDwg = /^AC10\d\d/.test(head);
    const isDxf = !isDwg && (/\.dxf$/i.test(name) || /^\s*0\s*\r?\n\s*SECTION/.test(head) || head.startsWith('AutoCAD Binary DXF'));
    if (!isDwg && !isDxf) throw new Error('not-cad:' + head.slice(0, 6));
    say(id, 'engine');
    const t0 = performance.now();
    let db = null, engine = '', firstErr = null;
    if (wasmOk) {
      let lib = null;
      try { lib = await libre(); } catch (e) { wasmOk = false; firstErr = e; }
      if (lib) {
        say(id, 'parse');
        try { db = viaLibre(lib, buf.slice(0), isDwg); engine = 'LibreDWG'; } catch (e) { firstErr = e; }
      }
    }
    if (!db) {
      say(id, wasmOk ? 'retry' : 'parse');
      try { db = await viaAcad(buf, isDwg); engine = 'acad-ts'; }
      catch (e) { throw (firstErr && /read-failed/.test(firstErr.message) ? firstErr : e); }
    }
    const tParse = performance.now() - t0;
    say(id, 'scene');
    const scene = buildScene(db);
    scene.version = isDwg ? head.slice(0, 6) : 'DXF';
    scene.engine = engine;
    scene.ms = { parse: Math.round(tParse), scene: Math.round(performance.now() - t0 - tParse) };
    const transfer = [scene.snaps.buffer, ...scene.chunks.map(c => c.ops.buffer)];
    self.postMessage({ id, ok: true, scene }, transfer);
  } catch (e) {
    self.postMessage({ id, ok: false, error: String(e && (e.message || e)) });
  }
};
