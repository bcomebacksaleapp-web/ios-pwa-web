// Frost Beat · เพลงและโน้ตกลอง
// เพลงสาธารณะ (public domain): Jingle Bells (J. L. Pierpont, 1857), Deck the Halls (เพลงพื้นบ้านเวลส์)
// เพลง "โคมน้ำแข็ง" (Frost Lantern) แต่งใหม่สำหรับแอปนี้
// จังหวะกลองทุกเพลงสร้างขึ้นเองด้วยกฎด้านล่าง

const N = { G4: 67, A4: 69, B4: 71, C5: 72, 'C#5': 73, D5: 74, E5: 76, F5: 77, 'F#4': 66, 'F#5': 78, G5: 79, A5: 81, B5: 83, C6: 84 };
const m = s => s.trim().split(/\s+/).map(tok => { const [n, d] = tok.split(':'); return [n === 'r' ? null : N[n], parseFloat(d)]; });

const JINGLE = [
  'B4:1 B4:1 B4:2', 'B4:1 B4:1 B4:2', 'B4:1 D5:1 G4:1.5 A4:0.5', 'B4:4',
  'C5:1 C5:1 C5:1.5 C5:0.5', 'C5:1 B4:1 B4:1 B4:0.5 B4:0.5', 'B4:1 A4:1 A4:1 B4:1', 'A4:2 D5:2',
  'B4:1 B4:1 B4:2', 'B4:1 B4:1 B4:2', 'B4:1 D5:1 G4:1.5 A4:0.5', 'B4:4',
  'C5:1 C5:1 C5:1.5 C5:0.5', 'C5:1 B4:1 B4:1 B4:0.5 B4:0.5', 'D5:1 D5:1 C5:1 A4:1', 'G4:4'];
const JINGLE_CH = ['G', 'G', 'G', 'G', 'C', 'G', 'A7', 'D7', 'G', 'G', 'G', 'G', 'C', 'G', ['D7', 'D7'], 'G'];

const DECK_A = ['D5:1.5 C5:0.5 B4:1 A4:1', 'G4:1 A4:1 B4:1 G4:1', 'A4:0.5 B4:0.5 C5:0.5 A4:0.5 B4:1.5 A4:0.5', 'G4:1 F#4:1 G4:2'];
const DECK = [...DECK_A, ...DECK_A,
  'A4:1.5 B4:0.5 C5:1 A4:1', 'B4:1.5 C5:0.5 D5:1 A4:1', 'B4:0.5 C#5:0.5 D5:1 E5:0.5 F#5:0.5 G5:1', 'F#5:1 E5:1 D5:2',
  'D5:1.5 C5:0.5 B4:1 A4:1', 'G4:1 A4:1 B4:1 G4:1', 'E5:0.5 E5:0.5 E5:0.5 E5:0.5 D5:1.5 C5:0.5', 'B4:1 A4:1 G4:2'];
const DECK_CH_A = ['G', 'G', ['D7', 'G'], ['D7', 'G']];
const DECK_CH = [...DECK_CH_A, ...DECK_CH_A, 'D7', ['G', 'D'], ['A', 'D'], 'D', 'G', ['C', 'G'], ['C', 'D7'], ['D7', 'G']];

const FL1 = 'E5:0.5 G5:0.5 A5:1 G5:1 E5:1', FL2 = 'D5:1 G4:0.5 B4:0.5 D5:2', FL3 = 'C5:0.5 D5:0.5 E5:1 A5:1 G5:1';
const FROST = [FL1, FL2, FL3, 'F5:1 E5:0.5 D5:0.5 C5:2', FL1, FL2, FL3, 'F5:1 E5:0.5 F5:0.5 G5:2',
  'A5:1.5 G5:0.5 E5:1 C5:1', 'F5:1.5 E5:0.5 C5:1 A4:1', 'G4:0.5 C5:0.5 E5:0.5 G5:0.5 C6:2', 'B5:1 A5:1 G5:1 D5:1',
  FL1, FL2, FL3, 'F5:0.5 E5:0.5 D5:0.5 E5:0.5 C5:2'];
const FROST_CH = ['C', 'G', 'Am', 'F', 'C', 'G', 'Am', 'F', 'Am', 'F', 'C', 'G', 'C', 'G', 'Am', ['F', 'C']];

export const SONGS = [
  { id: 'jingle', title: 'Jingle Bells', by: 'J. L. Pierpont · เพลงสาธารณะ', bpm: 118, style: 'pop', melody: JINGLE, chords: JINGLE_CH, shaker: 0.5, color: '#7fd7ff' },
  { id: 'deck', title: 'Deck the Halls', by: 'เพลงพื้นบ้านเวลส์ · เพลงสาธารณะ', bpm: 108, style: 'march', melody: DECK, chords: DECK_CH, shaker: 1, color: '#ffc46b' },
  { id: 'frost', title: 'โคมน้ำแข็ง', by: 'Frost Beat · แต่งใหม่', bpm: 126, style: 'disco', melody: FROST, chords: FROST_CH, shaker: 0.5, color: '#b99bff' },
];

export const DIFFS = [
  { id: 'easy', label: 'ง่าย' },
  { id: 'normal', label: 'ปกติ' },
  { id: 'hard', label: 'ยาก' },
];

export const LANE_OF = { hh: 0, oh: 0, cr: 0, rd: 0, sn: 1, t1: 1, t2: 1, ft: 1, bd: 2 };
export const BARS = 16;

const ROOT = { C: 48, D: 50, E: 52, F: 53, G: 43, A: 45 };
export function chordNotes(name) {
  const minor = name.includes('m'), sev = name.includes('7');
  const r = ROOT[name[0]];
  const iv = [0, minor ? 3 : 4, 7].concat(sev ? [10] : []);
  const pad = iv.map(i => { let n = r + 12 + i; while (n < 55) n += 12; while (n > 68) n -= 12; return n; });
  return { bass: r, pad };
}

// Backing events: { beat, kind, ... }  beat 0 = bar 1 beat 1
export function backing(song) {
  const ev = [];
  let b = 0;
  song.melody.forEach(bar => { m(bar).forEach(([n, d]) => { if (n) ev.push({ beat: b, kind: 'lead', midi: n, dur: d }); b += d; }); });
  song.chords.forEach((c, i) => {
    const halves = Array.isArray(c) ? c : [c, c];
    halves.forEach((name, h) => {
      const at = i * 4 + h * 2, { bass, pad } = chordNotes(name);
      ev.push({ beat: at, kind: 'pad', midis: pad, dur: 2 });
      if (song.style === 'disco') {
        [0, 0.5, 1, 1.5].forEach((o, k) => ev.push({ beat: at + o, kind: 'bass', midi: bass + (k % 2 ? 12 : 0), dur: 0.45 }));
      } else if (song.style === 'march') {
        ev.push({ beat: at, kind: 'bass', midi: bass, dur: 0.9 });
        ev.push({ beat: at + 1, kind: 'bass', midi: bass + 7, dur: 0.9 });
      } else {
        ev.push({ beat: at, kind: 'bass', midi: bass, dur: 0.9 });
        ev.push({ beat: at + 1, kind: 'bass', midi: bass + 7 - (bass + 7 > 55 ? 12 : 0), dur: 0.9 });
      }
    });
  });
  const total = BARS * 4;
  for (let t = 0; t < total; t += song.shaker) ev.push({ beat: t, kind: 'jingle', accent: t % 1 === 0 });
  [0, 16, 32, 48].forEach(s => [0, 0.25, 0.5, 0.75].forEach((o, k) => ev.push({ beat: s + o, kind: 'bell', midi: [84, 88, 91, 96][k] })));
  ev.push({ beat: total, kind: 'pad', midis: chordNotes([].concat(song.chords[BARS - 1]).at(-1)).pad, dur: 3 });
  ev.push({ beat: total, kind: 'bell', midi: 84 });
  return ev.sort((a, b) => a.beat - b.beat);
}

// ---- drum chart ----
export function chart(song, diff) {
  const notes = [];
  const add = (beat, piece) => notes.push({ beat, piece, lane: LANE_OF[piece] });
  const st = song.style;
  for (let bar = 1; bar <= BARS; bar++) {
    const o = (bar - 1) * 4, sec = Math.floor((bar - 1) / 4), start = (bar - 1) % 4 === 0;
    const fill = bar % 4 === 0 && bar < BARS, last = bar === BARS;
    if (last) { add(o, 'cr'); add(o, 'bd'); if (diff !== 'easy') { add(o + 2, 'sn'); add(o + 2, 'cr'); add(o + 2, 'bd'); } continue; }
    const grooveEnd = fill ? 2 : 4;
    // cymbal row
    const B = sec === 2;
    for (let t = 0; t < grooveEnd; t += diff === 'easy' ? 1 : 0.5) {
      let p = 'hh';
      if (B && st === 'march' && diff !== 'easy') p = 'rd';
      if (B && st === 'disco' && diff !== 'easy') p = t % 1 ? 'oh' : null;
      if (diff === 'hard' && t === 3.5 && bar % 2 === 0 && !B) p = 'oh';
      if (t === 0 && start) p = 'cr';
      if (p) add(o + t, p);
    }
    if (fill && diff === 'easy') add(o, 'hh');
    // snare
    add(o + 1, 'sn');
    if (!fill) add(o + 3, 'sn');
    if (diff === 'hard' && !fill && bar % 2 === 1) add(o + 3.75, 'sn');
    // kick
    let k;
    if (diff === 'easy') k = [0, 2];
    else if (st === 'disco' && B) k = diff === 'hard' ? [0, 1, 2, 3, 3.5] : [0, 1, 2, 3];
    else if (st === 'march') k = diff === 'hard' ? [0, 0.5, 2, 2.75] : [0, 1.5, 2];
    else k = diff === 'hard' ? [0, 1.75, 2, 2.5] : [0, 2, 2.5];
    k.filter(t => t < grooveEnd).forEach(t => add(o + t, 'bd'));
    // fills
    if (fill) {
      if (diff === 'easy') { add(o + 2, 't1'); add(o + 3, 'ft'); }
      else if (diff === 'normal') { add(o + 2, 'sn'); add(o + 2.5, 'sn'); add(o + 3, 't1'); add(o + 3.5, 'ft'); add(o + 2, 'bd'); }
      else { ['sn', 'sn', 't1', 't1', 't2', 't2', 'ft', 'ft'].forEach((p, i) => add(o + 2 + i * 0.25, p)); add(o + 2, 'bd'); add(o + 3, 'bd'); }
    }
  }
  // one note per lane per moment
  const seen = new Set();
  const out = notes.sort((a, b) => a.beat - b.beat || a.lane - b.lane).filter(n => {
    const key = n.lane + '@' + n.beat; if (seen.has(key)) return false; seen.add(key); return true;
  });
  out.forEach((n, i) => { n.id = i; n.state = 0; n.judge = null; });
  return out;
}
