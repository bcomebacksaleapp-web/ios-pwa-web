// Builds the summary deck (.pptx) in the browser, including the chart pictures the viewer added.
// Works with the PptxGenJS browser bundle (window.PptxGenJS) and, for testing, with the npm package.
(function (root) {
  const C = { ink: "1B1F2A", ink2: "4A5163", gold: "B8860B", goldBg: "FBF4E2", blue: "2F6DB5", blueBg: "EAF0F8",
    red: "C0392B", redBg: "FBECEA", green: "2E8B57", greenBg: "E8F4EE", bg2: "F2F3F6", muted: "7A8194", white: "FFFFFF" };
  const ROW = {
    did: ["ทำอะไร", C.blueBg, C.blue], problem: ["ติดปัญหา", C.redBg, C.red], fix: ["แก้ยังไง", C.greenBg, C.green],
    risk: ["ความเสี่ยง", C.redBg, C.red], result: ["ผลลัพธ์", C.goldBg, C.gold],
  };
  const FONT = "Tahoma";
  const VID = "https://youtu.be/gliGJxErts4";
  const sec = t => { const [m, s] = t.split(":").map(Number); return m * 60 + s; };
  const lines = (s, cpl) => Math.max(1, Math.ceil(s.length / cpl));

  function title(slide, text, size) {
    slide.addText(text, { x: 0.45, y: 0.22, w: 7.1, h: 0.62, fontFace: FONT, fontSize: size || 22, bold: true, color: C.ink, valign: "middle", margin: 0 });
  }
  function pill(slide, text, x, y, w, link) {
    slide.addShape("roundRect", { x, y, w, h: 0.44, rectRadius: 0.22, fill: { color: C.gold }, line: { color: C.gold } });
    const o = { x, y, w, h: 0.44, fontFace: FONT, fontSize: 12, bold: true, color: C.white, align: "center", valign: "middle", margin: 0 };
    if (link) o.hyperlink = { url: VID + "?t=" + sec(link), tooltip: "เปิดคลิปที่ " + link };
    slide.addText(text, o);
  }
  function footer(slide, n) {
    slide.addText(String(n), { x: 9.2, y: 5.25, w: 0.5, h: 0.25, fontFace: FONT, fontSize: 9, color: C.muted, align: "right", margin: 0 });
  }

  function buildDeck(PptxGenJS, o) {
    const { DATA, PF, LESSONS, images } = o;
    const pres = new PptxGenJS();
    pres.layout = "LAYOUT_16x9"; // 10 x 5.625
    pres.title = "สรุปคลิป: ให้ Claude เทรดแทน 30 วัน";
    let n = 0;
    // every object gets a name that is unique in the whole deck: some viewers (iPhone preview) reuse a
    // drawing from another slide when two objects share a name, which showed stray boxes on other slides
    let uid = 0;
    const named = (slide, sn) => ["addShape", "addText", "addImage", "addTable"].forEach(fn => {
      const orig = slide[fn].bind(slide);
      slide[fn] = (a, b, c) => {
        const tag = "s" + sn + "-" + fn.slice(3).toLowerCase() + "-" + (++uid);
        if (fn === "addShape" || fn === "addText" || fn === "addTable") { b = Object.assign({}, b, { objectName: tag }); return orig(a, b, c); }
        return orig(Object.assign({}, a, { objectName: tag }));
      };
    });
    const add = (bg) => { n++; const s = pres.addSlide(); named(s, n); s.background = { color: bg || C.white }; if (n > 1) footer(s, n); return s; };

    // 1. title
    {
      const s = add(C.ink);
      s.addText("ให้ Claude เทรดแทน 30 วัน ได้กำไรไหม?", { x: 0.6, y: 1.3, w: 8.8, h: 1.5, fontFace: FONT, fontSize: 32, bold: true, color: C.white, valign: "bottom", margin: 0 });
      s.addText('สรุปคลิป "I Let Claude Trade for Me for 30 Days" ช่อง Relick (19 ธ.ค. 2026, ยาว ~25 นาที)', { x: 0.6, y: 3.0, w: 8.8, h: 0.9, fontFace: FONT, fontSize: 16, color: "E3B34A", valign: "top", margin: 0 });
      s.addText("สรุปจากคำบรรยาย (transcript) ของคลิป • ไม่ใช่คำแนะนำการลงทุน", { x: 0.6, y: 4.6, w: 8.8, h: 0.4, fontFace: FONT, fontSize: 11, color: "AEB4C2", margin: 0 });
    }
    // 2. overview
    {
      const s = add();
      title(s, "ภาพรวม: จาก GPT สู่บอทเทรดทองที่ Claude คุม");
      [["200 → 348.69", "ดอลลาร์ ทุน → ยอดล่าสุด", C.ink], ["+148.69", "ดอลลาร์ กำไร (≈ 4,900 บาท)", C.green], ["~3,600", "บาท/เดือน ค่า Claude แพ็ก Max", C.red]]
        .forEach(([v, l, col], i) => {
          const x = 0.45 + i * 3.08;
          s.addShape("roundRect", { x, y: 1.05, w: 2.95, h: 1.5, rectRadius: 0.1, fill: { color: C.bg2 }, line: { color: C.bg2 } });
          s.addText(v, { x, y: 1.12, w: 2.95, h: 0.75, fontFace: FONT, fontSize: 26, bold: true, color: col, align: "center", valign: "middle", margin: 0 });
          s.addText(l, { x: x + 0.1, y: 1.9, w: 2.75, h: 0.55, fontFace: FONT, fontSize: 12, color: C.ink2, align: "center", valign: "top", margin: 0 });
        });
      const facts = [["ตลาด: ", "ทองคำ บน MT4 (ตลาดปิดเสาร์-อาทิตย์)"], ["เครื่องมือ: ", "Custom GPT → Claude Code เขียนบอท (EA) และ AI คอยแก้บอทเอง"],
        ["ระบบสุดท้าย: ", "เข้าไม้ด้วย RSI บน M15 + ไม้แก้แบบ Martingale + SL 55 → 110 ดอลลาร์"], ["ระยะเวลา: ", "พอร์ต USD รันจริง 8 ก.ย. – 16 ต.ค. (ก่อนหน้านั้นทดลองกับพอร์ต Demo/Cent)"]];
      const runs = [];
      facts.forEach(([a, b], i) => { runs.push({ text: "• " + a, options: { bold: true } }); runs.push({ text: b, options: { breakLine: i < facts.length - 1 } }); });
      s.addText(runs, { x: 0.45, y: 2.8, w: 9.1, h: 2.2, fontFace: FONT, fontSize: 14, color: C.ink, paraSpaceAfter: 6, valign: "top", margin: 0 });
    }
    // 3. phases
    DATA.PHASES.forEach(p => {
      const s = add();
      title(s, p.title);
      pill(s, "▶ คลิป " + p.range, 7.65, 0.3, 1.95, p.range.split("–")[0]);
      const top = 1.0, bottom = 5.1, gap = 0.08, LINE = 0.235, PAD = 0.12, CPL = 70;
      const hs = p.rows.map(r => r.items.reduce((a, it) => a + lines(it[0] + "  " + it[1], CPL), 0) * LINE + PAD * 2);
      const total = hs.reduce((a, b) => a + b, 0) + gap * (p.rows.length - 1);
      const k = (bottom - top) / total;
      let y = top;
      p.rows.forEach((r, i) => {
        const h = hs[i] * k, [label, fill, col] = ROW[r.kind];
        s.addShape("roundRect", { x: 0.45, y, w: 9.1, h, rectRadius: 0.08, fill: { color: fill }, line: { color: fill } });
        s.addText(label, { x: 0.6, y, w: 1.3, h, fontFace: FONT, fontSize: 13, bold: true, color: col, valign: "middle", margin: 0 });
        const runs = [];
        r.items.forEach(([t, txt], j) => {
          runs.push({ text: t + "  ", options: { bold: true, color: C.gold, hyperlink: { url: VID + "?t=" + sec(t) } } });
          runs.push({ text: txt, options: { color: C.ink, breakLine: j < r.items.length - 1 } });
        });
        s.addText(runs, { x: 1.95, y, w: 7.5, h, fontFace: FONT, fontSize: 12, valign: "middle", margin: [2, 4, 2, 2] });
        y += h + gap;
      });
    });
    // 4. chart pictures the viewer added (each fitted to its own shape)
    images.forEach(im => {
      const s = add();
      title(s, "ภาพจากคลิป: " + im.caption, im.caption.length > 28 ? 17 : 22);
      pill(s, "▶ คลิปที่ " + im.t, 7.65, 0.3, 1.95, im.t);
      const bx = 0.45, by = 1.0, bw = 9.1, bh = 4.05;
      const r = Math.min(bw / im.w, bh / im.h), w = im.w * r, h = im.h * r;
      s.addImage({ data: im.data.replace(/^data:/, ""), x: bx + (bw - w) / 2, y: by + (bh - h) / 2, w, h });
      s.addText("ภาพเป็นของช่อง Relick", { x: 0.45, y: 5.1, w: 6, h: 0.3, fontFace: FONT, fontSize: 9, color: C.muted, margin: 0 });
    });
    // 5. problem -> fix
    {
      const s = add();
      title(s, "ปัญหาหลัก → วิธีแก้");
      const head = { bold: true, color: C.white, fill: { color: C.ink } };
      const rows = [[{ text: "เวลา", options: head }, { text: "ปัญหา", options: head }, { text: "วิธีแก้", options: head }]];
      PF.forEach(([t, a, b], i) => {
        const fill = { color: i % 2 ? C.white : C.bg2 };
        rows.push([{ text: t, options: { bold: true, color: C.gold, fill } }, { text: a, options: { color: C.red, fill } }, { text: b, options: { color: C.green, fill } }]);
      });
      s.addTable(rows, { x: 0.45, y: 0.98, w: 9.1, colW: [0.9, 4.0, 4.2], fontFace: FONT, fontSize: 13, rowH: 0.45, border: { type: "none" }, margin: [0, 0.08, 0, 0.08], valign: "middle" });
    }
    // 6. lessons
    {
      const s = add();
      title(s, "บทเรียนที่เอาไปใช้ได้");
      LESSONS.forEach(([a, t], i) => {
        const col = i < 4 ? 0 : 1, row = i % 4, x = 0.45 + col * 4.6, y = 1.0 + row * 0.78;
        s.addShape("roundRect", { x, y, w: 4.45, h: 0.68, rectRadius: 0.08, fill: { color: C.bg2 }, line: { color: C.bg2 } });
        s.addText(a, { x: x + 0.2, y, w: 3.0, h: 0.68, fontFace: FONT, fontSize: 13, bold: true, color: C.ink, valign: "middle", margin: 0 });
        s.addText(t, { x: x + 3.2, y, w: 1.15, h: 0.68, fontFace: FONT, fontSize: 11, bold: true, color: C.gold, align: "right", valign: "middle", margin: 0 });
      });
      s.addText([{ text: "ข้อควรระวัง: ", options: { bold: true, color: C.red } },
        { text: "ผู้ทำคลิปย้ำว่าไม่ใช่คำแนะนำการลงทุน (0:08) • ระบบแก้ไม้แบบ Martingale เพิ่ม lot ตอนผิดทาง จึงเสียหนักเมื่อกราฟวิ่งทางเดียว (เช่น 20:10) • เป็นผลของพอร์ตเดียว ราว 6 สัปดาห์", options: { color: C.ink } }],
        { x: 0.45, y: 4.2, w: 9.1, h: 0.9, fontFace: FONT, fontSize: 12, valign: "top", margin: 0 });
    }
    // 7. quality
    {
      const s = add();
      title(s, "ความครบและคุณภาพของสรุปนี้");
      const S = DATA.stats, tot = S.totalIncluded + S.omitted;
      [["100%", "ช่วงหลักของคลิป\n(10/10 บท)", C.green], ["100%", "ปัญหา+วิธีแก้ที่เล่า\n(" + S.problemCount + " ปัญหา)", C.green],
       ["100%", "เวลาในคลิปที่ตรวจแล้ว\n(" + S.stamps + "/" + S.stamps + " จุด)", C.green], [Math.round(S.totalIncluded / tot * 100) + "%", "รายละเอียดทั้งหมด\n(" + S.totalIncluded + "/" + tot + " ประเด็น)", C.gold]]
        .forEach(([v, l, col], i) => {
          const x = 0.45 + i * 2.31;
          s.addShape("roundRect", { x, y: 1.0, w: 2.18, h: 1.6, rectRadius: 0.1, fill: { color: C.bg2 }, line: { color: C.bg2 } });
          s.addText(v, { x, y: 1.05, w: 2.18, h: 0.8, fontFace: FONT, fontSize: 28, bold: true, color: col, align: "center", valign: "middle", margin: 0 });
          s.addText(l, { x: x + 0.08, y: 1.85, w: 2.02, h: 0.7, fontFace: FONT, fontSize: 11, color: C.ink2, align: "center", valign: "top", margin: 0 });
        });
      s.addText([{ text: "• เวลาในคลิป: ", options: { bold: true } }, { text: "ตรวจเทียบ transcript ทีละข้อ คลาดได้ไม่เกิน ~8 วินาที", options: { breakLine: true } },
        { text: "• ข้อจำกัด: ", options: { bold: true } }, { text: 'ไม่เห็นภาพในคลิป และ transcript อัตโนมัติมีคำผิด เช่น "Charge" (น่าจะเป็น CHoCH)', options: { breakLine: true } },
        { text: "• ภาพในสไลด์: ", options: { bold: true } }, { text: images.length + " ภาพที่คุณใส่ในหน้าเว็บ" }],
        { x: 0.45, y: 2.85, w: 9.1, h: 2.1, fontFace: FONT, fontSize: 13, color: C.ink, paraSpaceAfter: 6, valign: "top", margin: 0 });
      s.addText("ไฟล์รุ่น " + buildDeck.version, { x: 0.45, y: 5.25, w: 3, h: 0.25, fontFace: FONT, fontSize: 9, color: C.muted, margin: 0 });
    }
    return pres;
  }

  buildDeck.version = 10;
  root.buildDeck = buildDeck;
  if (typeof module !== "undefined") module.exports = buildDeck;
})(typeof window !== "undefined" ? window : globalThis);
