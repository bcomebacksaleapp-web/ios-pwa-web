// Frost Beat · เสียงทั้งหมดสังเคราะห์ด้วย Web Audio (ไม่มีไฟล์เสียง)
export class Audio {
  constructor() {
    this.ctx = null;
    this.noiseBuf = null;
  }

  unlock() {
    if (!this.ctx) {
      try { if (navigator.audioSession) navigator.audioSession.type = 'playback'; } catch (e) {}
      const AC = window.AudioContext || window.webkitAudioContext;
      this.ctx = new AC({ latencyHint: 'interactive' });
      const c = this.ctx;
      this.master = c.createDynamicsCompressor();
      this.master.threshold.value = -10; this.master.ratio.value = 4;
      this.master.connect(c.destination);
      this.drumBus = c.createGain(); this.drumBus.gain.value = 0.9; this.drumBus.connect(this.master);
      this.musicBus = c.createGain(); this.musicBus.gain.value = 0.55; this.musicBus.connect(this.master);
      this.guideBus = c.createGain(); this.guideBus.gain.value = 0.32; this.guideBus.connect(this.master);
      // short reverb for the music, made from decaying noise
      this.verb = c.createConvolver();
      this.verb.buffer = this.makeImpulse(1.8);
      const vg = c.createGain(); vg.gain.value = 0.28;
      this.verb.connect(vg); vg.connect(this.master);
      const len = c.sampleRate * 1.5;
      this.noiseBuf = c.createBuffer(1, len, c.sampleRate);
      const d = this.noiseBuf.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state !== 'running') this.ctx.resume();
    // iOS: a silent buffer started inside the tap opens the audio path
    const b = this.ctx.createBuffer(1, 1, 22050), s = this.ctx.createBufferSource();
    s.buffer = b; s.connect(this.ctx.destination); s.start(0);
  }

  makeImpulse(sec) {
    const c = this.ctx, len = Math.floor(c.sampleRate * sec), buf = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) {
      const d = buf.getChannelData(ch);
      for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
    }
    return buf;
  }

  // Time on the AudioContext clock that is coming out of the speaker right now (or at perfMs).
  heardTime(perfMs) {
    const c = this.ctx; if (!c) return 0;
    const p = perfMs ?? performance.now();
    const lat = (c.outputLatency || 0) + (c.baseLatency || 0);
    if (c.state !== 'running') return c.currentTime - lat; // paused: time stands still
    const fallback = c.currentTime - lat - (performance.now() - p) / 1000;
    if (c.getOutputTimestamp) {
      const ts = c.getOutputTimestamp();
      if (ts && ts.contextTime > 0 && ts.performanceTime > 0) {
        const v = ts.contextTime + (p - ts.performanceTime) / 1000;
        if (Math.abs(v - fallback) < 0.15) return v; // ignore stale stamps (e.g. right after resume)
      }
    }
    return fallback;
  }

  noise(t, dur, gainVal, filterType, freq, q, out, decay) {
    const c = this.ctx, s = c.createBufferSource();
    s.buffer = this.noiseBuf;
    const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; if (q) f.Q.value = q;
    const g = c.createGain();
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + (decay || dur));
    s.connect(f); f.connect(g); g.connect(out);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.05);
  }

  tone(t, type, f0, f1, dur, gainVal, out) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type;
    o.frequency.setValueAtTime(f0, t);
    if (f1) o.frequency.exponentialRampToValueAtTime(f1, t + dur * 0.6);
    g.gain.setValueAtTime(gainVal, t);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(g); g.connect(out);
    o.start(t); o.stop(t + dur + 0.05);
  }

  // piece: hh, oh, cr, rd, sn, t1, t2, ft, bd
  drum(piece, t, guide, vel = 1) {
    if (!this.ctx) return;
    const out = guide ? this.guideBus : this.drumBus;
    t = t ?? this.ctx.currentTime;
    const v = vel;
    switch (piece) {
      case 'bd':
        this.tone(t, 'sine', 150, 42, 0.42, 1.0 * v, out);
        this.tone(t, 'triangle', 90, 40, 0.12, 0.5 * v, out);
        this.noise(t, 0.02, 0.25 * v, 'lowpass', 3000, 0, out);
        break;
      case 'sn':
        this.tone(t, 'triangle', 240, 170, 0.12, 0.5 * v, out);
        this.noise(t, 0.22, 0.6 * v, 'highpass', 1200, 0, out, 0.2);
        this.noise(t, 0.1, 0.35 * v, 'bandpass', 3500, 1, out);
        break;
      case 't1': this.tone(t, 'sine', 260, 170, 0.4, 0.85 * v, out); this.noise(t, 0.04, 0.12 * v, 'bandpass', 1800, 1, out); break;
      case 't2': this.tone(t, 'sine', 200, 130, 0.45, 0.85 * v, out); this.noise(t, 0.04, 0.12 * v, 'bandpass', 1500, 1, out); break;
      case 'ft': this.tone(t, 'sine', 140, 85, 0.6, 0.9 * v, out); this.noise(t, 0.04, 0.12 * v, 'bandpass', 1000, 1, out); break;
      case 'hh': this.noise(t, 0.06, 0.32 * v, 'highpass', 7500, 0, out, 0.05); break;
      case 'oh': this.noise(t, 0.35, 0.28 * v, 'highpass', 7000, 0, out, 0.32); break;
      case 'cr':
        this.noise(t, 1.6, 0.42 * v, 'highpass', 4500, 0, out, 1.5);
        this.noise(t, 0.8, 0.2 * v, 'bandpass', 2500, 0.8, out, 0.7);
        break;
      case 'rd':
        this.noise(t, 0.7, 0.18 * v, 'bandpass', 6000, 2, out, 0.6);
        this.tone(t, 'square', 3200, 0, 0.3, 0.025 * v, out);
        break;
    }
  }

  // ---- music ----
  midiHz(m) { return 440 * Math.pow(2, (m - 69) / 12); }

  lead(t, midi, dur, vol = 0.22) {
    const c = this.ctx, f = this.midiHz(midi);
    const g = c.createGain();
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(vol, t + 0.015);
    g.gain.exponentialRampToValueAtTime(vol * 0.45, t + 0.18);
    g.gain.setValueAtTime(vol * 0.45, t + Math.max(0.2, dur - 0.06));
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur + 0.25);
    const o1 = c.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = c.createOscillator(); o2.type = 'sine'; o2.frequency.value = f * 2; // bell-ish overtone
    const g2 = c.createGain(); g2.gain.value = 0.25;
    o1.connect(g); o2.connect(g2); g2.connect(g);
    g.connect(this.musicBus); g.connect(this.verb);
    o1.start(t); o2.start(t); o1.stop(t + dur + 0.3); o2.stop(t + dur + 0.3);
  }

  bell(t, midi, vol = 0.08) {
    const c = this.ctx, f = this.midiHz(midi), g = c.createGain();
    g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.0006, t + 1.2);
    [1, 2.76, 5.4].forEach((k, i) => {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.value = f * k;
      const gg = c.createGain(); gg.gain.value = [1, 0.4, 0.15][i];
      o.connect(gg); gg.connect(g); o.start(t); o.stop(t + 1.3);
    });
    g.connect(this.musicBus); g.connect(this.verb);
  }

  bass(t, midi, dur, vol = 0.32) {
    const c = this.ctx, o = c.createOscillator(), g = c.createGain(), lp = c.createBiquadFilter();
    o.type = 'sawtooth'; o.frequency.value = this.midiHz(midi);
    lp.type = 'lowpass'; lp.frequency.value = 520;
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.01);
    g.gain.exponentialRampToValueAtTime(vol * 0.5, t + 0.2);
    g.gain.exponentialRampToValueAtTime(0.0008, t + dur);
    o.connect(lp); lp.connect(g); g.connect(this.musicBus);
    o.start(t); o.stop(t + dur + 0.05);
  }

  pad(t, midis, dur, vol = 0.05) {
    const c = this.ctx, g = c.createGain();
    g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + 0.12);
    g.gain.setValueAtTime(vol, t + dur - 0.1); g.gain.linearRampToValueAtTime(0, t + dur + 0.15);
    midis.forEach(m => {
      const o = c.createOscillator(); o.type = 'triangle'; o.frequency.value = this.midiHz(m);
      o.detune.value = (Math.random() - 0.5) * 8;
      o.connect(g); o.start(t); o.stop(t + dur + 0.2);
    });
    g.connect(this.musicBus); g.connect(this.verb);
  }

  jingle(t, vol = 0.07) { // sleigh-bell shaker
    this.noise(t, 0.09, vol, 'bandpass', 9000, 3, this.musicBus, 0.08);
    this.noise(t + 0.012, 0.07, vol * 0.6, 'bandpass', 11000, 4, this.musicBus, 0.06);
  }

  click(t, accent) {
    this.tone(t, 'square', accent ? 1760 : 1320, 0, 0.04, 0.08, this.musicBus);
  }
}
