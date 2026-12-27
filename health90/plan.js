/* แผนออกกำลังกาย 90 วัน (ใช้ร่วมกันทั้งแอปและสคริปต์ LINE)
   เก็บเฉพาะตารางกิจกรรมทั่วไป ไม่มีค่าสุขภาพส่วนตัว (น้ำหนัก/ผลตรวจ กรอกในแอปและเก็บในเครื่องหรือ Firestore ของเจ้าของ) */
(function (root) {
  // แต่ละวัน: [นาทีเดิน, นาทีเวท, ชนิด]  ชนิด: walk = เดิน, brisk = เดินเร็ว, rest = พัก/ฟื้นตัว, none = ไม่มีในแผน
  const R = [0, 0, 'rest'], N = [0, 0, 'none'];
  const W = (m, s) => [m, s || 0, 'walk'];
  const B = [15, 0, 'brisk'];
  const WEEKS = [
    // ช่องที่ 1..7 ของแต่ละสัปดาห์แผน (นับจากวันเริ่ม)
    { z: 'Z1', bpm: '95–114', lv: 'เบา', ph: 'ปรับตัว', d: [W(10), R, W(10, 5), R, R, R, B] },
    { z: 'Z1', bpm: '95–114', lv: 'เบา', ph: 'ปรับตัว', d: [W(15), W(15, 5), R, W(15, 5), R, R, B] },
    { z: 'Z1–2', bpm: '95–120', lv: 'เบา–กลาง', ph: 'สร้างความสม่ำเสมอ', d: [W(15), W(15, 10), R, W(15, 10), R, W(15), B] },
    { z: 'Z1–2', bpm: '95–120', lv: 'เบา–กลาง', ph: 'สร้างความสม่ำเสมอ', d: [W(20), W(20, 10), R, W(20, 10), R, W(20), B] },
    { z: 'Z1–2', bpm: '105–130', lv: 'ปานกลาง', ph: 'เพิ่มความทนทาน', d: [W(25), W(20, 10), R, W(20, 10), R, W(20), B] },
    { z: 'Z1–2', bpm: '105–130', lv: 'ปานกลาง', ph: 'เพิ่มความทนทาน', d: [W(25), W(25, 10), R, W(25, 10), R, W(25), B] },
    { z: 'Z1–2', bpm: '105–130', lv: 'ปานกลาง', ph: 'เพิ่มความทนทาน', d: [W(30), W(25, 15), R, W(25, 15), R, W(30), B] },
    { z: 'Z1–2', bpm: '105–130', lv: 'ปานกลาง', ph: 'เพิ่มความทนทาน', d: [W(30), W(30, 15), R, W(30, 15), R, W(30), B] },
    { z: 'Z2', bpm: '114–133', lv: 'ปานกลาง', ph: 'เพิ่มเวลาหากพร้อม', d: [W(35), W(35, 15), R, W(35, 15), R, W(35), B] },
    { z: 'Z2', bpm: '114–133', lv: 'ปานกลาง', ph: 'เพิ่มเวลาหากพร้อม', d: [W(30), W(30, 15), R, W(30, 15), W(30), W(30), B] },
    { z: 'Z2', bpm: '114–133', lv: 'ปานกลาง', ph: 'เพิ่มเวลาหากพร้อม', d: [W(30), W(35, 15), R, W(30, 15), W(35), W(35), B] },
    { z: 'Z2', bpm: '114–133', lv: 'ปานกลาง', ph: 'เพิ่มเวลาหากพร้อม', d: [W(35), W(35, 15), R, W(35, 15), W(35), W(35), B] },
    { z: 'Z1–2', bpm: '95–133', lv: 'สรุป', ph: 'ทำต่อเท่าที่เหมาะสม + สรุปผล', d: [W(30), W(30, 15), R, W(30, 15), W(30), W(30), N] },
  ];

  const PLAN = {
    days: 90,
    defaultStart: '2026-12-27', // อาทิตย์ 27 ธ.ค. 2569 → ศุกร์ 26 มี.ค. 2570 (วันที่ 1 ใช้ตารางช่องแรกของสัปดาห์ เปลี่ยนวันเริ่มได้ในแอป)
    weeks: WEEKS,
    milestones: [1, 30, 60, 90],
    strength: [
      { n: 'Bodyweight Squat', t: '12 ครั้ง × 2 เซต' },
      { n: 'Push-up (ดันกำแพงแทนได้)', t: '10 ครั้ง × 2 เซต' },
      { n: 'Reverse Lunge', t: '10/ข้าง × 2 เซต' },
      { n: 'Plank', t: '30 วินาที × 2 เซต' },
      { n: 'Glute Bridge', t: '15 ครั้ง × 2 เซต' },
    ],
    salad: [
      ['อกไก่ย่าง (สุก)', '150 กรัม'],
      ['ผักสลัดหลากชนิด', '150–200 กรัม'],
      ['ซอสซีซาร์', '1 ช้อนโต๊ะ'],
      ['พาร์เมซาน / ครูตอง', 'เล็กน้อย'],
    ],
    /** ข้อมูลของวันที่ i (1..90) */
    day(i) {
      if (i < 1 || i > 90) return null;
      const w = Math.floor((i - 1) / 7), dow = (i - 1) % 7, wk = WEEKS[w], c = wk.d[dow];
      return { i, week: w + 1, dow, walk: c[0], strength: c[1], kind: c[2], zone: wk.z, bpm: wk.bpm, level: wk.lv, phase: wk.ph };
    },
    /** แผนที่ใช้จริงของวันที่ i: ระดับสัปดาห์ที่เลือก (adj: {สัปดาห์: สัปดาห์ต้นแบบ}) แล้วทับด้วยการปรับรายวัน (ov: {วันที่: {walk,strength,kind,why}}) */
    eff(i, adj, ov, ds) {
      const base = this.day(i);
      if (!base) return null;
      let d = base;
      const src = adj && +adj[base.week];
      if (src && src !== base.week && src >= 1 && src <= 13) {
        const wk = WEEKS[src - 1], c = wk.d[base.dow];
        d = Object.assign({}, base, { walk: c[0], strength: c[1], kind: c[2] === 'none' ? 'rest' : c[2], zone: wk.z, bpm: wk.bpm, level: wk.lv, phase: wk.ph, src });
      }
      const o = ov && ds && ov[ds];
      if (o && !o.del) d = Object.assign({}, d, { walk: +o.walk || 0, strength: +o.strength || 0, kind: o.kind || (o.walk ? 'walk' : 'rest'), ov: o.why || 'ปรับเอง' });
      return d;
    },
    /** นาทีเดินตามแผนของสัปดาห์ (รวมเดินเร็ววันอาทิตย์) */
    weekCardio(w) { return WEEKS[w - 1].d.reduce((s, c) => s + c[0], 0); },
    /** ข้อความแผนของวัน */
    label(d) {
      if (!d) return '';
      if (d.kind === 'rest') return 'พัก / ฟื้นตัว';
      if (d.kind === 'none') return 'ไม่มีกิจกรรมในแผน';
      if (d.kind === 'brisk') return 'เดินเร็ว 15 นาที';
      return 'เดิน ' + d.walk + ' นาที' + (d.strength ? ' + เวท ' + d.strength + ' นาที' : '');
    },
    /** น้ำหนักอ้างอิงแบบเส้นตรงจากวัน 1 ถึงวัน 90 ปัดทศนิยม 1 ตำแหน่ง (ตามวิธีในแผน) */
    refWeight(start, end, i) {
      if (!(start > 0) || !(end > 0)) return null;
      return Math.round((start + (end - start) * (i - 1) / 89) * 10) / 10;
    },
  };

  if (typeof module !== 'undefined' && module.exports) module.exports = PLAN;
  else root.PLAN = PLAN;
})(this);
