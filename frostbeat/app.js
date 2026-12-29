// Frost Beat · ตัวเกม: เวลา ตรวจจังหวะ แถบโน้ต เมนู
import { Audio } from './audio.js?b=4';
import { Stage } from './scene.js?b=4';
import { SONGS, DIFFS, LANE_OF, BARS, chart, backing } from './songs.js?b=4';

const $ = id => document.getElementById(id);
const audio = new Audio();
let stage;
try { stage = new Stage($('stage')); }
catch (err) {
  // no WebGL: keep the game playable with the note lane only
  console.warn('3D off', err);
  stage = { resize() {}, setTargets() {}, hit() {}, pick() { return null; }, render() {}, off: true };
  document.addEventListener('DOMContentLoaded', () => {});
  setTimeout(() => { const w = $('stageWrap'); w.style.background = 'radial-gradient(90% 70% at 50% 30%,#22357a,#070b22)'; const m = document.createElement('div'); m.style.cssText = 'position:absolute;left:0;right:0;top:45%;text-align:center;color:#9aa8cc;font-size:14px;padding:0 20px'; m.textContent = 'เครื่องนี้เปิดภาพ 3D ไม่ได้ ตีจากแถวโน้ตด้านล่างได้เลย'; w.appendChild(m); });
}

const WIN = { perfect: 0.045, great: 0.09, good: 0.135 };
const JUDGE = {
  perfect: { label: 'เป๊ะ!', color: '#6ff0ff', w: 1, pts: 300 },
  great: { label: 'ดีมาก', color: '#8dff9e', w: 0.75, pts: 200 },
  good: { label: 'ดี', color: '#ffd36b', w: 0.45, pts: 100 },
  miss: { label: 'พลาด', color: '#ff5d6c', w: 0, pts: 0 },
};
const LANE_DEFAULT = ['hh', 'sn', 'bd'];
const LANE_NAMES = ['ฉาบ', 'สแนร์/ทอม', 'กระเดื่อง'];

// ---------- settings & storage ----------
const store = (() => { try { return JSON.parse(localStorage.getItem('frostbeat') || '{}'); } catch (e) { return {}; } })();
const opt = Object.assign({ song: 'jingle', diff: 'normal', speed: 1, offset: 0, guide: false, music: true, best: {} }, store);
const save = () => { try { localStorage.setItem('frostbeat', JSON.stringify(opt)); } catch (e) {} };

// ---------- game state ----------
let G = null; // current run
let mode = 'menu';

function newRun(free) {
  const song = SONGS.find(s => s.id === opt.song) || SONGS[0];
  const spb = 60 / song.bpm;
  const notes = free ? [] : chart(song, opt.diff);
  notes.forEach(n => { n.time = n.beat * spb; });
  return {
    free, song, spb, notes, events: free ? [] : backing(song),
    t0: 0, evI: 0, guideI: 0, countI: -4,
    score: 0, combo: 0, maxCombo: 0, counts: { perfect: 0, great: 0, good: 0, miss: 0 }, errs: [], wsum: 0, judged: 0,
    missI: 0, ended: false,
  };
}

function start(free) {
  audio.unlock();
  G = newRun(free);
  const c = audio.ctx;
  audio.musicBus.gain.value = opt.music ? 0.55 : 0;
  audio.guideBus.gain.value = 0.32;
  // beat 0 = after one bar of count-in
  G.t0 = c.currentTime + 0.35 + (free ? 0 : 4 * G.spb);
  mode = free ? 'free' : 'play';
  show('game');
  sizeAll();
  $('hudTitle').textContent = free ? 'ตีเล่นอิสระ' : G.song.title;
  $('count').textContent = '';
  updateHUD();
  requestWake();
}

function quitToMenu() {
  if (audio.ctx) {
    // cut anything already scheduled
    [audio.musicBus, audio.guideBus].forEach(b => { b.gain.cancelScheduledValues(0); b.gain.value = 0; });
    if (audio.ctx.state === 'suspended') audio.ctx.resume();
  }
  G = null; mode = 'menu';
  show('menu'); renderMenu(); releaseWake();
}

function pause() {
  if (mode !== 'play' || !audio.ctx) return;
  audio.ctx.suspend(); mode = 'pause';
  $('pauseSub').textContent = `${G.song.title} · ห้อง ${curBar()} จาก ${BARS}`;
  $('pause').classList.remove('hide');
}
function resume() {
  $('pause').classList.add('hide');
  audio.ctx.resume(); mode = 'play';
}

// song position (beats) that is being heard right now
function heardBeat(perfMs) { return (audio.heardTime(perfMs) - G.t0) / G.spb; }
function curBar() { return Math.max(1, Math.min(BARS, Math.floor(heardBeat() / 4) + 1)); }

// ---------- scheduler ----------
function schedule() {
  if (!G || mode !== 'play' || !audio.ctx) return;
  const c = audio.ctx, ahead = c.currentTime + 0.15, at = b => G.t0 + b * G.spb;
  while (G.countI < 0 && at(G.countI) < ahead) { const t = at(G.countI); audio.drum('hh', t, true, 1.4); audio.click(t, G.countI === -4); G.countI++; }
  const ev = G.events;
  while (G.evI < ev.length && at(ev[G.evI].beat) < ahead) {
    const e = ev[G.evI++], t = Math.max(c.currentTime, at(e.beat));
    if (e.kind === 'lead') audio.lead(t, e.midi, e.dur * G.spb * 0.92);
    else if (e.kind === 'bass') audio.bass(t, e.midi, e.dur * G.spb);
    else if (e.kind === 'pad') audio.pad(t, e.midis, e.dur * G.spb);
    else if (e.kind === 'jingle') audio.jingle(t, e.accent ? 0.075 : 0.045);
    else if (e.kind === 'bell') audio.bell(t, e.midi);
  }
  if (opt.guide) {
    const n = G.notes;
    while (G.guideI < n.length && at(n[G.guideI].beat) < ahead) { const x = n[G.guideI++]; audio.drum(x.piece, Math.max(c.currentTime, at(x.beat)), true); }
  }
}
setInterval(schedule, 25);

// ---------- hits ----------
function hit(piece, lane, perfMs) {
  if (!G || (mode !== 'play' && mode !== 'free')) return;
  const nowMs = performance.now();
  if (!(perfMs > nowMs - 500 && perfMs <= nowMs + 5)) perfMs = nowMs;
  audio.unlock();
  let color = '#ffffff', note = null, j = null;
  if (mode === 'play') {
    const tap = heardBeat(perfMs) * G.spb - opt.offset / 1000;
    let best = null, bd = 1;
    for (let i = G.missI; i < G.notes.length; i++) {
      const n = G.notes[i];
      if (n.time - tap > WIN.good) break;
      if (n.state || n.lane !== lane) continue;
      const d = Math.abs(n.time - tap);
      if (d <= WIN.good && d < bd) { bd = d; best = n; }
    }
    if (best) {
      note = best;
      const err = tap - best.time;
      j = bd <= WIN.perfect ? 'perfect' : bd <= WIN.great ? 'great' : 'good';
      judge(best, j, err);
      color = JUDGE[j].color;
    }
  }
  const p = piece || (note ? note.piece : LANE_DEFAULT[lane]);
  audio.drum(p, audio.ctx.currentTime, false);
  stage.hit(p, color);
  laneFlash[lane] = { t: performance.now(), color };
}

function judge(n, j, err) {
  n.state = j === 'miss' ? 2 : 1; n.judge = j;
  const J = JUDGE[j];
  G.counts[j]++; G.judged++; G.wsum += J.w;
  if (j === 'miss') G.combo = 0;
  else {
    G.combo++; G.maxCombo = Math.max(G.maxCombo, G.combo);
    G.score += Math.round(J.pts * (1 + Math.min(G.combo, 50) / 50));
    G.errs.push(err);
  }
  const el = $('judge');
  el.textContent = J.label; el.style.color = J.color;
  el.classList.remove('pop'); void el.offsetWidth; el.classList.add('pop');
  updateHUD();
}

function updateHUD() {
  if (!G) return;
  $('scoreVal').textContent = G.score.toLocaleString();
  $('accVal').textContent = G.free ? '' : `ความแม่น ${G.judged ? Math.round(G.wsum / G.judged * 100) : 100}%`;
  $('combo').textContent = G.combo >= 3 ? `คอมโบ ${G.combo}` : '';
}

// ---------- input ----------
const stageEl = $('stage'), laneEl = $('lane');
stageEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const p = stage.pick(e.clientX, e.clientY);
  if (p) hit(p, LANE_OF[p], e.timeStamp);
});
laneEl.addEventListener('pointerdown', e => {
  e.preventDefault();
  const r = laneEl.getBoundingClientRect(), y = e.clientY - r.top;
  const top = LANE_TOP, rowH = (r.height - top - 6) / 3;
  const lane = Math.max(0, Math.min(2, Math.floor((y - top) / rowH)));
  hit(null, lane, e.timeStamp);
});
const KEYS = { d: 'hh', k: 'hh', e: 'cr', i: 'cr', o: 'rd', f: 'sn', j: 'sn', g: 't1', h: 't2', l: 'ft', ' ': 'bd', b: 'bd' };
window.addEventListener('keydown', e => {
  if (e.repeat) return;
  if (e.key === 'Escape') { mode === 'play' ? pause() : mode === 'pause' ? resume() : null; return; }
  const p = KEYS[e.key.toLowerCase()];
  if (p && (mode === 'play' || mode === 'free')) { e.preventDefault(); hit(p, LANE_OF[p], e.timeStamp); }
});
document.addEventListener('visibilitychange', () => { if (document.hidden) pause(); });
document.addEventListener('gesturestart', e => e.preventDefault());

$('btnBack').onclick = () => quitToMenu();
$('btnPause').onclick = () => mode === 'play' ? pause() : null;
$('btnResume').onclick = resume;
$('btnRestart').onclick = () => { $('pause').classList.add('hide'); const f = G.free; quitSilently(); start(f); };
$('btnQuit').onclick = () => { $('pause').classList.add('hide'); quitToMenu(); };
$('btnAgain').onclick = () => { $('result').classList.add('hide'); quitSilently(); start(false); };
$('btnMenu').onclick = () => { $('result').classList.add('hide'); quitToMenu(); };
$('btnStart').onclick = () => start(false);
$('btnFree').onclick = () => start(true);
function quitSilently() {
  if (audio.ctx) { [audio.musicBus, audio.guideBus].forEach(b => { b.gain.cancelScheduledValues(0); b.gain.value = 0; }); if (audio.ctx.state === 'suspended') audio.ctx.resume(); }
}

// ---------- results ----------
function finish() {
  G.ended = true; mode = 'result';
  const total = G.notes.length, acc = total ? G.wsum / total * 100 : 0;
  const grade = acc >= 95 ? 'S' : acc >= 88 ? 'A' : acc >= 75 ? 'B' : acc >= 60 ? 'C' : 'D';
  const key = G.song.id + ':' + opt.diff, prev = opt.best[key];
  const isBest = !prev || G.score > prev.score;
  if (isBest) { opt.best[key] = { score: G.score, grade, acc: Math.round(acc) }; save(); }
  $('resTitle').textContent = G.song.title;
  $('resSub').textContent = `ระดับ${DIFFS.find(d => d.id === opt.diff).label} · ${G.song.bpm} BPM`;
  $('resGrade').textContent = grade;
  $('resScore').textContent = G.score.toLocaleString();
  $('resBest').classList.toggle('hide', !isBest || !prev);
  $('rP').textContent = G.counts.perfect; $('rG').textContent = G.counts.great; $('rO').textContent = G.counts.good; $('rM').textContent = G.counts.miss;
  $('resMore').textContent = `ความแม่น ${acc.toFixed(1)}% · คอมโบสูงสุด ${G.maxCombo} จาก ${total} โน้ต`;
  const tip = $('resTip');
  if (G.errs.length >= 10) {
    const mean = Math.round(G.errs.reduce((a, b) => a + b, 0) / G.errs.length * 1000);
    if (Math.abs(mean) >= 15) {
      tip.innerHTML = `โดยเฉลี่ยคุณตี${mean > 0 ? 'ช้า' : 'เร็ว'}กว่าจังหวะ ${Math.abs(mean)} ms ถ้ารู้สึกว่าตีตรงกับเสียงแล้ว ให้ปรับชดเชยเวลาตามนี้<br><button id="btnAuto">ปรับชดเชยเป็น ${clampOff(opt.offset + mean)} ms</button>`;
      tip.classList.remove('hide');
      $('btnAuto').onclick = () => { opt.offset = clampOff(opt.offset + mean); save(); tip.innerHTML = `ตั้งชดเชยเวลาเป็น ${opt.offset} ms แล้ว`; };
    } else tip.classList.add('hide');
  } else tip.classList.add('hide');
  $('result').classList.remove('hide');
  releaseWake();
}
const clampOff = v => Math.max(-150, Math.min(150, Math.round(v / 5) * 5));

// ---------- lane drawing ----------
const lctx = laneEl.getContext('2d');
const LANE_TOP = 30;
const laneFlash = [null, null, null];
let LW = 0, LH = 0, DPR = 1;

function sizeAll() {
  const sw = $('stageWrap');
  stage.resize(sw.clientWidth, sw.clientHeight);
  DPR = Math.min(window.devicePixelRatio || 1, 2);
  LW = laneEl.clientWidth; LH = laneEl.clientHeight;
  laneEl.width = LW * DPR; laneEl.height = LH * DPR;
}
window.addEventListener('resize', sizeAll);

function iconCym(x, y, piece, col) {
  const big = piece === 'cr' || piece === 'rd', w = big ? 15 : 12;
  lctx.strokeStyle = col; lctx.lineWidth = 1.5;
  lctx.beginPath(); lctx.moveTo(x, y - 9); lctx.lineTo(x, y - 2); lctx.stroke();
  lctx.fillStyle = col;
  lctx.beginPath(); lctx.ellipse(x, y, w, 4, piece === 'cr' ? -0.18 : piece === 'rd' ? 0.18 : 0, 0, Math.PI * 2); lctx.fill();
  lctx.fillStyle = 'rgba(255,255,255,.55)';
  lctx.beginPath(); lctx.ellipse(x - w * 0.25, y - 1.2, w * 0.45, 1.2, 0, 0, Math.PI * 2); lctx.fill();
  if (piece === 'oh') { lctx.strokeStyle = '#fff'; lctx.lineWidth = 1.5; lctx.beginPath(); lctx.arc(x, y - 15, 4, 0, Math.PI * 2); lctx.stroke(); }
  if (piece === 'cr') { lctx.fillStyle = '#fff'; lctx.font = '700 9px system-ui'; lctx.textAlign = 'center'; lctx.fillText('C', x, y - 12); }
  if (piece === 'rd') { lctx.fillStyle = '#fff'; lctx.font = '700 9px system-ui'; lctx.textAlign = 'center'; lctx.fillText('R', x, y - 12); }
}
function iconDrum(x, y, piece, col, shell) {
  const w = piece === 'ft' ? 16 : 14, h = 9;
  lctx.fillStyle = shell; lctx.fillRect(x - w, y - 2, w * 2, h);
  lctx.fillStyle = 'rgba(255,255,255,.25)';
  for (let i = -w + 4; i < w; i += 6) lctx.fillRect(x + i, y, 1.4, h - 2);
  lctx.fillStyle = col; lctx.beginPath(); lctx.ellipse(x, y - 2, w, 4.5, 0, 0, Math.PI * 2); lctx.fill();
  if (piece !== 'sn') { lctx.fillStyle = '#fff'; lctx.font = '700 9px system-ui'; lctx.textAlign = 'center'; lctx.fillText(piece === 't1' ? '1' : piece === 't2' ? '2' : 'F', x, y + 16); }
}
function iconKick(x, y, col) {
  lctx.fillStyle = col; lctx.beginPath(); lctx.arc(x, y, 12, 0, Math.PI * 2); lctx.fill();
  lctx.strokeStyle = 'rgba(10,16,48,.6)'; lctx.lineWidth = 2; lctx.beginPath(); lctx.arc(x, y, 9, 0, Math.PI * 2); lctx.stroke();
  lctx.fillStyle = '#ff9a5c'; lctx.beginPath(); lctx.arc(x, y + 1, 3.2, 0, Math.PI * 2); lctx.fill();
}

function drawLane(beat) {
  const W = LW, H = LH, c = lctx;
  c.setTransform(DPR, 0, 0, DPR, 0, 0);
  c.clearRect(0, 0, W, H);
  const rowH = (H - LANE_TOP - 6) / 3, rowY = l => LANE_TOP + rowH * (l + 0.5);
  const playX = Math.round(W * 0.2), ppb = (W - playX) / 3.3 * opt.speed;
  const xOf = b => playX + (b - beat) * ppb;
  // rows
  for (let l = 0; l < 3; l++) {
    c.fillStyle = l % 2 ? 'rgba(255,255,255,.035)' : 'rgba(255,255,255,.015)';
    c.fillRect(0, LANE_TOP + rowH * l, W, rowH);
    const f = laneFlash[l];
    if (f) {
      const a = 1 - (performance.now() - f.t) / 260;
      if (a > 0) { const g = c.createLinearGradient(0, 0, W * 0.6, 0); g.addColorStop(0, hexA(f.color, 0.3 * a)); g.addColorStop(1, hexA(f.color, 0)); c.fillStyle = g; c.fillRect(0, LANE_TOP + rowH * l, W, rowH); }
      else laneFlash[l] = null;
    }
    c.fillStyle = 'rgba(255,255,255,.22)'; c.font = '600 10.5px system-ui'; c.textAlign = 'left';
    c.fillText(LANE_NAMES[l], 6, LANE_TOP + rowH * l + 13);
  }
  if (!G || G.free) {
    c.fillStyle = 'rgba(255,255,255,.45)'; c.font = '600 14px system-ui'; c.textAlign = 'center';
    c.fillText('แตะชิ้นกลองหรือแตะแถวเพื่อตีได้เลย', W / 2, LANE_TOP + rowH * 1.5 + 5);
    drawPlayhead(playX, H); return;
  }
  // beat numbers & bar lines
  const b0 = Math.floor((beat - playX / ppb) * 2) / 2, b1 = beat + (W - playX) / ppb + 1;
  c.textAlign = 'center';
  for (let b = b0; b <= b1; b += 0.5) {
    const x = xOf(b);
    const whole = b % 1 === 0, inBar = ((b % 4) + 4) % 4;
    c.fillStyle = whole ? 'rgba(255,255,255,.85)' : 'rgba(255,255,255,.35)';
    c.font = whole ? '700 15px system-ui' : '500 13px system-ui';
    c.fillText(whole ? String(inBar + 1) : '&', x, 20);
    if (whole && inBar === 0 && b >= 0 && b <= BARS * 4) {
      c.fillStyle = 'rgba(255,255,255,.22)'; c.fillRect(Math.round(x), LANE_TOP, 1, H - LANE_TOP - 6);
    } else if (whole) { c.fillStyle = 'rgba(255,255,255,.06)'; c.fillRect(Math.round(x), LANE_TOP, 1, H - LANE_TOP - 6); }
  }
  // notes (+ stems linking notes played together)
  const notes = G.notes, vis = [];
  for (let i = Math.max(0, G.missI - 40); i < notes.length; i++) {
    const n = notes[i], x = xOf(n.beat);
    if (x < -30) continue; if (x > W + 30) break;
    vis.push([n, x]);
  }
  c.strokeStyle = 'rgba(255,255,255,.35)'; c.lineWidth = 1;
  for (let i = 0; i < vis.length; i++) {
    const [n, x] = vis[i];
    let j = i + 1, low = n.lane;
    while (j < vis.length && vis[j][0].beat === n.beat) { low = vis[j][0].lane; j++; }
    if (low !== n.lane && vis[i - 1]?.[0].beat !== n.beat) { c.beginPath(); c.moveTo(x, rowY(n.lane)); c.lineTo(x, rowY(low)); c.stroke(); }
  }
  for (const [n, x] of vis) {
    const y = rowY(n.lane) + (n.lane === 1 ? 2 : 0);
    const near = n.state === 0 && Math.abs(n.beat - beat) < 0.25;
    const col = n.state === 1 ? JUDGE[n.judge].color : n.state === 2 ? 'rgba(160,170,200,.35)' : near ? '#ffffff' : n.lane === 0 ? '#ffd27f' : '#eaf1ff';
    c.globalAlpha = n.state === 2 ? 0.6 : 1;
    if (n.lane === 0) iconCym(x, y, n.piece, col);
    else if (n.lane === 1) iconDrum(x, y, n.piece, col, n.state === 1 ? hexA(JUDGE[n.judge].color, 0.5) : n.piece === 'sn' ? '#5b6b8f' : '#2f6d99');
    else iconKick(x, y, col);
    c.globalAlpha = 1;
    if (n.state === 2) { // miss X
      c.strokeStyle = '#ff5d6c'; c.lineWidth = 3; c.lineCap = 'round';
      c.beginPath(); c.moveTo(x - 7, y - 7); c.lineTo(x + 7, y + 7); c.moveTo(x + 7, y - 7); c.lineTo(x - 7, y + 7); c.stroke();
      c.lineCap = 'butt';
    }
  }
  drawPlayhead(playX, H);
}
function drawPlayhead(x, H) {
  const c = lctx, g = c.createLinearGradient(x - 10, 0, x + 10, 0);
  g.addColorStop(0, 'rgba(111,240,255,0)'); g.addColorStop(0.5, 'rgba(111,240,255,.35)'); g.addColorStop(1, 'rgba(111,240,255,0)');
  c.fillStyle = g; c.fillRect(x - 10, LANE_TOP, 20, H - LANE_TOP - 6);
  c.fillStyle = '#bff8ff'; c.fillRect(x - 1, LANE_TOP - 2, 2, H - LANE_TOP - 4);
}
function hexA(hex, a) {
  if (hex.startsWith('rgba')) return hex;
  const n = parseInt(hex.slice(1), 16); return `rgba(${n >> 16},${(n >> 8) & 255},${n & 255},${a})`;
}

// ---------- frame loop ----------
let lastT = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - lastT) / 1000); lastT = now;
  let beat = 0, phase;
  if (G && audio.ctx && (mode === 'play' || mode === 'pause' || mode === 'result')) {
    beat = heardBeat(now);
    phase = ((beat % 1) + 1) % 1;
    if (mode === 'play') {
      const songT = beat * G.spb - opt.offset / 1000;
      // auto-miss notes that passed
      while (G.missI < G.notes.length) {
        const n = G.notes[G.missI];
        if (n.state) { G.missI++; continue; }
        if (songT - n.time > WIN.good) { judge(n, 'miss', 0); G.missI++; continue; }
        break;
      }
      // glowing targets: next note of each piece within one beat
      const lv = {};
      for (let i = G.missI; i < G.notes.length; i++) {
        const n = G.notes[i]; const ahead = n.beat - beat;
        if (ahead > 1) break;
        if (n.state) continue;
        const v = Math.max(0, Math.min(1, 1 - ahead));
        lv[n.piece] = Math.max(lv[n.piece] || 0, v);
      }
      stage.setTargets(lv, G.song.color);
      // HUD
      const cnt = $('count');
      if (beat < 0) { const k = Math.floor(beat) + 5; cnt.textContent = k >= 1 && k <= 4 ? k : ''; }
      else if (beat < 1) cnt.textContent = beat < 0.6 ? 'ตี!' : '';
      else if (cnt.textContent) cnt.textContent = '';
      $('hudSub').textContent = `${G.song.by} · ${G.song.bpm} BPM · ห้อง ${curBar()} จาก ${BARS}`;
      $('prog').style.width = Math.max(0, Math.min(100, beat / (BARS * 4) * 100)) + '%';
      if (beat > BARS * 4 + 3 && !G.ended) finish();
    }
  } else if (mode === 'free') {
    stage.setTargets({});
    $('hudSub').textContent = 'แตะชิ้นกลองได้ทุกชิ้น';
    $('prog').style.width = '0';
  } else {
    stage.setTargets({});
  }
  if (mode !== 'menu') { stage.render(dt, phase); drawLane(beat); }
  requestAnimationFrame(frame);
}

// ---------- menu ----------
function show(which) {
  $('menu').classList.toggle('hide', which !== 'menu');
}
function renderMenu() {
  const icons = { jingle: '🔔', deck: '🎄', frost: '🏮' };
  $('songList').innerHTML = SONGS.map(s => {
    const b = opt.best[s.id + ':' + opt.diff];
    return `<button class="song${s.id === opt.song ? ' sel' : ''}" data-id="${s.id}">
      <div class="dot" style="background:${s.color}33">${icons[s.id]}</div>
      <div class="t"><b>${s.title}</b><span>${s.by} · ${s.bpm} BPM</span></div>
      <div class="best">${b ? `${b.grade} · ${b.score.toLocaleString()}` : ''}</div></button>`;
  }).join('');
  $('songList').querySelectorAll('.song').forEach(el => el.onclick = () => { opt.song = el.dataset.id; save(); renderMenu(); });
  $('diffSeg').innerHTML = DIFFS.map(d => `<button data-id="${d.id}" class="${d.id === opt.diff ? 'on' : ''}">${d.label}</button>`).join('');
  $('diffSeg').querySelectorAll('button').forEach(el => el.onclick = () => { opt.diff = el.dataset.id; save(); renderMenu(); });
  $('optSpeed').value = opt.speed; $('optSpeedV').textContent = '×' + (+opt.speed).toFixed(2);
  $('optOffset').value = opt.offset; $('optOffsetV').textContent = opt.offset + ' ms';
  $('optGuide').checked = opt.guide; $('optMusic').checked = opt.music;
}
$('optSpeed').oninput = e => { opt.speed = +e.target.value; $('optSpeedV').textContent = '×' + opt.speed.toFixed(2); save(); };
$('optOffset').oninput = e => { opt.offset = +e.target.value; $('optOffsetV').textContent = opt.offset + ' ms'; save(); };
$('optGuide').onchange = e => { opt.guide = e.target.checked; save(); };
$('optMusic').onchange = e => { opt.music = e.target.checked; save(); };

// ---------- wake lock ----------
let wake = null;
async function requestWake() { try { if (navigator.wakeLock) wake = await navigator.wakeLock.request('screen'); } catch (e) {} }
function releaseWake() { try { wake && wake.release(); } catch (e) {} wake = null; }

renderMenu();
sizeAll();
requestAnimationFrame(frame);
// for quick checks in the console
window.__fb = { get G() { return G; }, stage, audio };
