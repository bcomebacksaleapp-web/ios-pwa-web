// Frost Beat · ฉาก 3D: ชุดกลองบนลานทะเลสาบน้ำแข็ง คริสตัล โคมลอย หิมะตก
import * as THREE from './three.module.min.js?b=170';

const PIECES = {
  //       position              radius  height  tilt(x)  kind
  bd: { p: [0, 0.36, -0.78], r: 0.36, h: 0.46, kind: 'bass' },
  sn: { p: [-0.33, 0.66, -0.36], r: 0.18, h: 0.14, tilt: 0.18, kind: 'drum' },
  t1: { p: [-0.18, 0.93, -0.74], r: 0.15, h: 0.18, tilt: 0.55, kind: 'drum' },
  t2: { p: [0.19, 0.93, -0.74], r: 0.16, h: 0.19, tilt: 0.55, kind: 'drum' },
  ft: { p: [0.5, 0.56, -0.4], r: 0.21, h: 0.4, tilt: 0.06, kind: 'drum' },
  hh: { p: [-0.6, 0.88, -0.48], r: 0.18, tilt: 0.08, kind: 'cym' },
  cr: { p: [-0.44, 1.28, -1.0], r: 0.27, tilt: 0.42, rz: 0.2, kind: 'cym' },
  rd: { p: [0.6, 1.12, -0.9], r: 0.29, tilt: 0.38, rz: -0.25, kind: 'cym' },
};
PIECES.oh = PIECES.hh;

function glowTex(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)') {
  const c = document.createElement('canvas'); c.width = c.height = 128;
  const g = c.getContext('2d'), gr = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  gr.addColorStop(0, inner); gr.addColorStop(0.35, 'rgba(255,255,255,.45)'); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, 128, 128);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function starTex() {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'); g.translate(32, 32);
  const gr = g.createRadialGradient(0, 0, 0, 0, 0, 30); gr.addColorStop(0, '#fff'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr;
  for (let i = 0; i < 2; i++) { g.save(); g.rotate(i * Math.PI / 4); g.beginPath(); g.moveTo(0, -30); g.lineTo(4, 0); g.lineTo(0, 30); g.lineTo(-4, 0); g.closePath(); g.fill(); g.beginPath(); g.moveTo(-30, 0); g.lineTo(0, 4); g.lineTo(30, 0); g.lineTo(0, -4); g.fill(); g.restore(); }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
function iceTex() {
  const c = document.createElement('canvas'); c.width = c.height = 512;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(256, 256, 20, 256, 256, 256);
  gr.addColorStop(0, '#bfe3fb'); gr.addColorStop(1, '#7fb2db');
  g.fillStyle = gr; g.fillRect(0, 0, 512, 512);
  g.strokeStyle = 'rgba(255,255,255,.35)'; g.lineWidth = 1.2;
  for (let i = 0; i < 26; i++) {
    let x = Math.random() * 512, y = Math.random() * 512, a = Math.random() * 6.28;
    g.beginPath(); g.moveTo(x, y);
    for (let k = 0; k < 6; k++) { a += (Math.random() - 0.5) * 1.2; x += Math.cos(a) * 30; y += Math.sin(a) * 30; g.lineTo(x, y); }
    g.stroke();
  }
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}

export class Stage {
  constructor(canvas) {
    this.canvas = canvas;
    const r = this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.SRGBColorSpace;
    r.toneMapping = THREE.ACESFilmicToneMapping; r.toneMappingExposure = 1.05;
    const s = this.scene = new THREE.Scene();
    s.background = new THREE.Color('#0a1030');
    s.fog = new THREE.Fog('#1a2552', 18, 75);
    this.camera = new THREE.PerspectiveCamera(55, 1, 0.05, 200);
    this.camBase = new THREE.Vector3(0, 1.62, 0.95);
    this.camLook = new THREE.Vector3(0, 0.78, -0.75);
    this.shake = 0;
    this.glow = glowTex();
    this.star = starTex();

    s.add(new THREE.HemisphereLight('#9cc2ff', '#1c2448', 1.15));
    const moon = new THREE.DirectionalLight('#d6e6ff', 1.5); moon.position.set(-4, 7, -3); s.add(moon);
    const warm = new THREE.PointLight('#ffb170', 3.5, 9, 1.6); warm.position.set(1.6, 2.2, 0.8); s.add(warm);
    const cool = new THREE.PointLight('#62d4ff', 2.5, 8, 1.6); cool.position.set(-2, 1.6, -1.5); s.add(cool);

    this.buildWorld();
    this.buildKit();
    this.buildHands();
    this.buildSnow();
    this.bursts = [];
    this.clock = 0;
  }

  buildWorld() {
    const s = this.scene;
    // sky dome with gradient
    const sky = new THREE.Mesh(new THREE.SphereGeometry(120, 32, 16), new THREE.ShaderMaterial({
      side: THREE.BackSide, depthWrite: false, fog: false,
      uniforms: { top: { value: new THREE.Color('#050a26') }, mid: { value: new THREE.Color('#1b2a66') }, low: { value: new THREE.Color('#3b4f8f') } },
      vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.0); }',
      fragmentShader: 'uniform vec3 top; uniform vec3 mid; uniform vec3 low; varying vec3 vP; void main(){ float h = vP.y; vec3 c = h>0.15 ? mix(mid, top, smoothstep(0.15,0.7,h)) : mix(low, mid, smoothstep(-0.05,0.15,h)); gl_FragColor = vec4(c,1.0); }',
    }));
    s.add(sky);
    // stars
    const sg = new THREE.BufferGeometry(), sp = [];
    for (let i = 0; i < 600; i++) { const a = Math.random() * 6.283, y = 0.12 + Math.random() * 0.88, rr = Math.sqrt(1 - y * y); sp.push(Math.cos(a) * rr * 100, y * 100, Math.sin(a) * rr * 100); }
    sg.setAttribute('position', new THREE.Float32BufferAttribute(sp, 3));
    s.add(new THREE.Points(sg, new THREE.PointsMaterial({ color: '#ffffff', size: 0.55, map: this.glow, transparent: true, depthWrite: false, fog: false })));
    // moon
    const moon = new THREE.Mesh(new THREE.SphereGeometry(3.2, 24, 16), new THREE.MeshBasicMaterial({ color: '#fff4d6', fog: false }));
    moon.position.set(22, 30, -70); s.add(moon);
    const mh = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: '#ffe9b8', transparent: true, opacity: 0.55, depthWrite: false, fog: false }));
    mh.position.copy(moon.position); mh.scale.set(22, 22, 1); s.add(mh);
    // mountains
    const mm = new THREE.MeshStandardMaterial({ color: '#2a3b6b', flatShading: true, roughness: 1 });
    const cap = new THREE.MeshStandardMaterial({ color: '#e8f0ff', flatShading: true, roughness: 0.9 });
    for (let i = 0; i < 16; i++) {
      const a = -Math.PI * 0.95 + (i / 15) * Math.PI * 0.9 + (Math.random() - 0.5) * 0.1;
      const R = 50 + Math.random() * 15, h = 9 + Math.random() * 12, rad = 7 + Math.random() * 6;
      const g = new THREE.Group();
      const c1 = new THREE.Mesh(new THREE.ConeGeometry(rad, h, 5), mm); g.add(c1);
      const c2 = new THREE.Mesh(new THREE.ConeGeometry(rad * 0.38, h * 0.38, 5), cap); c2.position.y = h * 0.31 + 0.05; g.add(c2);
      g.position.set(Math.cos(a) * R, h / 2 - 0.5, Math.sin(a) * R); g.rotation.y = Math.random() * 3; s.add(g);
    }
    // snow field + frozen lake + rug
    const snow = new THREE.Mesh(new THREE.CircleGeometry(90, 48), new THREE.MeshStandardMaterial({ color: '#dde8fa', roughness: 0.95 }));
    snow.rotation.x = -Math.PI / 2; s.add(snow);
    const lake = new THREE.Mesh(new THREE.CircleGeometry(9, 64), new THREE.MeshStandardMaterial({ map: iceTex(), roughness: 0.18, metalness: 0.15 }));
    lake.rotation.x = -Math.PI / 2; lake.position.y = 0.01; s.add(lake);
    const rim = new THREE.Mesh(new THREE.TorusGeometry(9.1, 0.35, 8, 64), new THREE.MeshStandardMaterial({ color: '#f4f8ff', roughness: 1 }));
    rim.rotation.x = -Math.PI / 2; rim.scale.z = 0.4; s.add(rim);
    const rug = new THREE.Mesh(new THREE.CircleGeometry(1.35, 48), new THREE.MeshStandardMaterial({ color: '#6a2a4f', roughness: 0.9 }));
    rug.rotation.x = -Math.PI / 2; rug.position.set(0, 0.02, -0.45); s.add(rug);
    const rugEdge = new THREE.Mesh(new THREE.RingGeometry(1.25, 1.33, 64), new THREE.MeshStandardMaterial({ color: '#f3c46b', roughness: 0.6 }));
    rugEdge.rotation.x = -Math.PI / 2; rugEdge.position.set(0, 0.025, -0.45); s.add(rugEdge);
    // ice crystals
    this.crystals = [];
    const cm = new THREE.MeshStandardMaterial({ color: '#9fe6ff', emissive: '#2fb8ff', emissiveIntensity: 0.55, roughness: 0.1, metalness: 0.2, transparent: true, opacity: 0.88, flatShading: true });
    for (let i = 0; i < 22; i++) {
      const a = Math.random() * Math.PI * 2, R = 5 + Math.random() * 9;
      if (Math.sin(a) > 0.2 && R < 9) continue; // keep behind the player clear
      const h = 0.8 + Math.random() * 2.6;
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.5, 0), cm);
      c.scale.set(0.35 + Math.random() * 0.3, h, 0.35 + Math.random() * 0.3);
      c.position.set(Math.cos(a) * R, h * 0.42, Math.sin(a) * R); c.rotation.set((Math.random() - 0.5) * 0.4, Math.random() * 3, (Math.random() - 0.5) * 0.4);
      s.add(c); this.crystals.push(c);
    }
    // floating sky lanterns
    this.lanterns = [];
    const lm = new THREE.MeshStandardMaterial({ color: '#ffb35c', emissive: '#ff8a2a', emissiveIntensity: 1.6, roughness: 0.6 });
    for (let i = 0; i < 9; i++) {
      const g = new THREE.Group();
      const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.12, 0.34, 10, 1, true), lm); g.add(body);
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: '#ffae5e', transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.set(1.3, 1.3, 1); g.add(halo);
      const a = -Math.PI * 0.9 + Math.random() * Math.PI * 0.8, R = 4 + Math.random() * 10;
      g.position.set(Math.cos(a) * R, 2 + Math.random() * 4, Math.sin(a) * R);
      g.userData = { y: g.position.y, ph: Math.random() * 6 };
      this.scene.add(g); this.lanterns.push(g);
    }
  }

  buildKit() {
    const s = this.scene;
    this.kit = {};
    const shellM = new THREE.MeshStandardMaterial({ color: '#1d4f7a', metalness: 0.55, roughness: 0.28 });
    const chrome = new THREE.MeshStandardMaterial({ color: '#dfe6ee', metalness: 0.95, roughness: 0.22 });
    const standM = new THREE.MeshStandardMaterial({ color: '#b9c3cf', metalness: 0.9, roughness: 0.3 });
    const stick = (a, b, rr = 0.012) => {
      const v = new THREE.Vector3().subVectors(b, a), len = v.length();
      const m = new THREE.Mesh(new THREE.CylinderGeometry(rr, rr, len, 8), standM);
      m.position.copy(a).addScaledVector(v, 0.5); m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), v.normalize());
      s.add(m);
    };
    for (const [id, d] of Object.entries(PIECES)) {
      if (id === 'oh') continue;
      const g = new THREE.Group(); g.position.set(...d.p);
      const headM = new THREE.MeshStandardMaterial({ color: d.kind === 'cym' ? '#e3c98f' : '#eef2f6', metalness: d.kind === 'cym' ? 0.45 : 0.0, roughness: d.kind === 'cym' ? 0.32 : 0.55, emissive: '#000000', side: THREE.DoubleSide });
      let hitObj, topY;
      if (d.kind === 'bass') {
        g.rotation.x = Math.PI / 2;
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, d.h, 32, 1, true), shellM); g.add(shell);
        const head = new THREE.Mesh(new THREE.CircleGeometry(d.r * 0.98, 32), headM); head.rotation.x = -Math.PI / 2; head.position.y = -d.h / 2 - 0.001; g.add(head);
        const head2 = head.clone(); head2.rotation.x = Math.PI / 2; head2.position.y = d.h / 2; g.add(head2);
        [-1, 1].forEach(k => { const hoop = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.018, 8, 32), chrome); hoop.rotation.x = Math.PI / 2; hoop.position.y = k * d.h / 2; g.add(hoop); });
        // snowflake badge on the front head
        const badge = new THREE.Mesh(new THREE.CircleGeometry(d.r * 0.42, 6), new THREE.MeshStandardMaterial({ color: '#7fd7ff', emissive: '#1a6c9c', emissiveIntensity: 0.6, side: THREE.DoubleSide }));
        badge.rotation.x = Math.PI / 2; badge.position.y = d.h / 2 + 0.002; g.add(badge);
        hitObj = head2; topY = 0;
        this.kit[id] = { g, mat: headM, d, hitLocal: new THREE.Vector3(0, d.h / 2, -d.r * 0.55) };
      } else if (d.kind === 'drum') {
        g.rotation.x = d.tilt || 0;
        const shell = new THREE.Mesh(new THREE.CylinderGeometry(d.r, d.r, d.h, 32, 1, true), shellM); shell.position.y = -d.h / 2; g.add(shell);
        const head = new THREE.Mesh(new THREE.CircleGeometry(d.r * 0.97, 32), headM); head.rotation.x = -Math.PI / 2; head.position.y = 0.002; g.add(head);
        const hoop = new THREE.Mesh(new THREE.TorusGeometry(d.r, 0.014, 8, 32), chrome); hoop.rotation.x = Math.PI / 2; g.add(hoop);
        const hoop2 = hoop.clone(); hoop2.position.y = -d.h; g.add(hoop2);
        for (let i = 0; i < 8; i++) { const lug = new THREE.Mesh(new THREE.BoxGeometry(0.018, d.h * 0.5, 0.02), chrome); const a = i / 8 * 6.283; lug.position.set(Math.cos(a) * (d.r + 0.01), -d.h / 2, Math.sin(a) * (d.r + 0.01)); g.add(lug); }
        this.kit[id] = { g, mat: headM, d, hitLocal: new THREE.Vector3(0, 0.01, d.r * 0.15) };
        if (id === 'ft') [0, 2.1, 4.2].forEach(a => stick(new THREE.Vector3(d.p[0] + Math.cos(a) * (d.r + 0.02), d.p[1] - d.h * 0.5, d.p[2] + Math.sin(a) * (d.r + 0.02)), new THREE.Vector3(d.p[0] + Math.cos(a) * (d.r + 0.07), 0.02, d.p[2] + Math.sin(a) * (d.r + 0.07))));
        if (id === 'sn') [0.4, 2.5, 4.6].forEach(a => stick(new THREE.Vector3(d.p[0], d.p[1] - d.h - 0.05, d.p[2]), new THREE.Vector3(d.p[0] + Math.cos(a) * 0.22, 0.02, d.p[2] + Math.sin(a) * 0.22)));
        if (id === 't1' || id === 't2') stick(new THREE.Vector3(d.p[0], d.p[1] - 0.1, d.p[2] - 0.05), new THREE.Vector3(d.p[0] * 0.4, 0.7, -0.78));
      } else {
        g.rotation.x = d.tilt || 0; g.rotation.z = d.rz || 0;
        const prof = []; const n = 18;
        for (let i = 0; i <= n; i++) { const t = i / n; prof.push(new THREE.Vector2(t * d.r, (1 - Math.pow(t, 0.6)) * 0.035 + (t < 0.18 ? 0.025 * (1 - t / 0.18) : 0))); }
        const cymGeo = new THREE.LatheGeometry(prof, 40);
        const cym = new THREE.Mesh(cymGeo, headM); g.add(cym);
        const under = new THREE.Mesh(cymGeo, headM); under.scale.y = -0.25; g.add(under);
        if (id === 'hh') { const bottom = new THREE.Mesh(cymGeo, headM); bottom.position.y = -0.035; bottom.scale.y = -1; g.add(bottom); }
        // fine lathe rings for a shimmering look
        const rings = new THREE.Mesh(new THREE.RingGeometry(d.r * 0.25, d.r * 0.26, 40), new THREE.MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, side: THREE.DoubleSide }));
        rings.rotation.x = -Math.PI / 2; rings.position.y = 0.03; g.add(rings);
        const nut = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.018, 0.05, 8), chrome); nut.position.y = 0.05; g.add(nut);
        this.kit[id] = { g, mat: headM, d, hitLocal: new THREE.Vector3(id === 'hh' ? 0.05 : 0, 0.03, d.r * 0.55) };
        const base = new THREE.Vector3(d.p[0] * 1.05, 0.02, d.p[2] - 0.05);
        stick(base, new THREE.Vector3(d.p[0], d.p[1] - 0.03, d.p[2]));
        [0, 2.1, 4.2].forEach(a => stick(new THREE.Vector3(base.x, 0.35, base.z), new THREE.Vector3(base.x + Math.cos(a) * 0.2, 0.02, base.z + Math.sin(a) * 0.2)));
      }
      // halo used to show "hit me next"
      const halo = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.glow, color: '#7fe3ff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      halo.scale.setScalar(d.r * 3.2);
      s.add(g); s.add(halo);
      const k = this.kit[id];
      k.halo = halo; k.flash = 0; k.flashColor = new THREE.Color('#ffffff'); k.target = 0; k.wob = 0;
      k.world = new THREE.Vector3();
    }
    this.kit.oh = this.kit.hh;
    this.scene.updateMatrixWorld(true);
    for (const [id, k] of Object.entries(this.kit)) { k.world.copy(k.hitLocal); k.g.localToWorld(k.world); k.halo.position.copy(k.world); }
    // throne in front of camera, mostly out of view
    const seat = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.2, 0.08, 24), new THREE.MeshStandardMaterial({ color: '#2a1e2f', roughness: 0.8 }));
    seat.position.set(0, 0.55, 0.45); seat.visible = false; s.add(seat);
  }

  buildHands() {
    const s = this.scene;
    this.hands = [];
    const wood = new THREE.MeshStandardMaterial({ color: '#d9a760', roughness: 0.55 });
    const tipM = new THREE.MeshStandardMaterial({ color: '#e8fbff', emissive: '#59d6ff', emissiveIntensity: 0.9, roughness: 0.3 });
    const mitt = new THREE.MeshStandardMaterial({ color: '#2fae8f', roughness: 0.95 });
    const knit = new THREE.MeshStandardMaterial({ color: '#f4efe4', roughness: 1 });
    const sleeveM = new THREE.MeshStandardMaterial({ color: '#f2a03d', roughness: 0.9 });
    [-1, 1].forEach(side => {
      const hand = new THREE.Group();
      const palm = new THREE.Mesh(new THREE.SphereGeometry(0.065, 16, 12), mitt); palm.scale.set(1, 0.8, 1.25); hand.add(palm);
      const thumb = new THREE.Mesh(new THREE.SphereGeometry(0.03, 10, 8), mitt); thumb.position.set(-side * 0.05, 0.03, 0.02); hand.add(thumb);
      // white stripes on the mitten
      [-0.02, 0.025].forEach(z => { const b = new THREE.Mesh(new THREE.TorusGeometry(0.06, 0.008, 6, 20), knit); b.position.z = z; b.scale.set(1, 0.8, 1); hand.add(b); });
      const cuff = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.065, 0.06, 16), knit); cuff.rotation.x = Math.PI / 2; cuff.position.z = -0.09; hand.add(cuff);
      // sleeve runs from the wrist back to a shoulder point below the camera (updated every frame)
      const sleeve = new THREE.Mesh(new THREE.CylinderGeometry(0.068, 0.05, 1, 14), sleeveM); s.add(sleeve);
      const st = new THREE.Group();
      const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.008, 0.013, 0.44, 10), wood); shaft.rotation.x = Math.PI / 2; shaft.position.z = 0.2; st.add(shaft);
      const tip = new THREE.Mesh(new THREE.SphereGeometry(0.014, 10, 8), tipM); tip.position.z = 0.42; st.add(tip);
      st.position.z = -0.03; hand.add(st);
      s.add(hand);
      const rest = new THREE.Vector3(side * 0.25, 1.06, 0.14);
      hand.position.copy(rest);
      this.hands.push({ side, hand, sleeve, rest, shoulder: new THREE.Vector3(side * 0.34, 0.75, 1.15), aim: new THREE.Vector3(side * 0.3, 0.98, -0.75), target: null, t: 1, last: -1 });
    });
  }

  buildSnow() {
    const n = 700, g = new THREE.BufferGeometry(), p = new Float32Array(n * 3);
    this.snowV = new Float32Array(n);
    for (let i = 0; i < n; i++) { p[i * 3] = (Math.random() - 0.5) * 16; p[i * 3 + 1] = Math.random() * 8; p[i * 3 + 2] = -Math.random() * 14 + 2; this.snowV[i] = 0.4 + Math.random() * 0.6; }
    g.setAttribute('position', new THREE.BufferAttribute(p, 3));
    this.snow = new THREE.Points(g, new THREE.PointsMaterial({ color: '#ffffff', size: 0.06, map: this.glow, transparent: true, depthWrite: false, opacity: 0.95 }));
    this.scene.add(this.snow);
    // burst sparkle pool
    this.sparks = [];
    for (let i = 0; i < 60; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: this.star, color: '#ffffff', transparent: true, opacity: 0, depthWrite: false, blending: THREE.AdditiveBlending }));
      sp.scale.setScalar(0.08); this.scene.add(sp);
      this.sparks.push({ sp, v: new THREE.Vector3(), life: 0 });
    }
    this.sparkI = 0;
  }

  resize(w, h) {
    this.renderer.setSize(w, h, false);
    const a = w / h; this.camera.aspect = a;
    const hfov = 58 * Math.PI / 180; // keep the whole kit in view on a narrow phone
    let v = 2 * Math.atan(Math.tan(hfov / 2) / a) * 180 / Math.PI;
    this.camera.fov = Math.max(46, Math.min(80, v));
    this.camera.updateProjectionMatrix();
  }

  // levels: { piece: 0..1 } how strongly each piece should glow as "next"
  setTargets(levels, color) {
    for (const id of ['bd', 'sn', 't1', 't2', 'ft', 'hh', 'cr', 'rd']) {
      const k = this.kit[id]; k.target = levels[id] || 0;
      if (id === 'hh') k.target = Math.max(k.target, levels.oh || 0);
    }
    if (color) this.targetColor = color;
  }

  hit(piece, color) {
    const k = this.kit[piece]; if (!k) return;
    k.flash = 1; k.flashColor.set(color || '#ffffff'); k.wob = 1;
    if (piece === 'bd') { this.shake = 0.012; }
    else {
      const now = this.clock;
      let pref = k.world.x < 0 ? 0 : 1;
      if (piece === 'hh' || piece === 'oh') pref = 0;
      if (now - this.hands[pref].last < 0.07) pref = 1 - pref;
      const h = this.hands[pref];
      h.target = k.world.clone(); h.t = 0; h.last = now;
    }
    // sparkles
    const c = new THREE.Color(color || '#ffffff');
    for (let i = 0; i < 9; i++) {
      const s = this.sparks[this.sparkI++ % this.sparks.length];
      s.sp.position.copy(k.world); s.sp.material.color.copy(c);
      s.v.set((Math.random() - 0.5) * 1.4, 0.6 + Math.random() * 1.2, (Math.random() - 0.5) * 1.4);
      s.life = 1; s.sp.scale.setScalar(0.05 + Math.random() * 0.07);
    }
  }

  pick(x, y) { // client coords relative to canvas
    const rect = this.canvas.getBoundingClientRect();
    const px = x - rect.left, py = y - rect.top;
    const v = new THREE.Vector3(), e = new THREE.Vector3(), right = new THREE.Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    let best = null, bestD = 1e9;
    for (const id of ['bd', 'sn', 't1', 't2', 'ft', 'hh', 'cr', 'rd']) {
      const k = this.kit[id];
      const c = id === 'bd' ? new THREE.Vector3(0, 0.36, -0.55) : k.world;
      v.copy(c).project(this.camera);
      e.copy(c).addScaledVector(right, k.d.r).project(this.camera);
      const sx = (v.x + 1) / 2 * rect.width, sy = (1 - v.y) / 2 * rect.height;
      const rpx = Math.max(34, Math.abs(e.x - v.x) / 2 * rect.width * 1.15);
      const d = Math.hypot(px - sx, (py - sy) * (k.d.kind === 'cym' ? 1.6 : 1.2)) / rpx;
      if (d < bestD) { bestD = d; best = id; }
    }
    return bestD < 1.35 ? best : null;
  }

  render(dt, beatPhase) {
    this.clock += dt;
    const t = this.clock;
    // camera with a slight breathing sway + kick shake
    const cam = this.camera;
    cam.position.copy(this.camBase);
    cam.position.x += Math.sin(t * 0.4) * 0.015;
    cam.position.y += Math.sin(t * 0.55) * 0.01;
    if (this.shake > 0) { cam.position.y -= this.shake * Math.sin(t * 90); this.shake *= Math.pow(0.0001, dt); if (this.shake < 0.0005) this.shake = 0; }
    cam.lookAt(this.camLook);

    const tc = new THREE.Color(this.targetColor || '#7fe3ff');
    for (const id of ['bd', 'sn', 't1', 't2', 'ft', 'hh', 'cr', 'rd']) {
      const k = this.kit[id];
      const pulse = k.target > 0 ? k.target * (0.65 + 0.35 * Math.sin(t * 9)) : 0;
      const f = k.flash;
      k.mat.emissive.copy(tc).multiplyScalar(pulse * 0.5).lerp(k.flashColor, f * 0.6);
      k.mat.emissiveIntensity = 1;
      k.halo.material.opacity = Math.max(pulse * 0.5, f * 0.55);
      k.halo.material.color.copy(f > 0.05 ? k.flashColor : tc);
      k.halo.scale.setScalar(k.d.r * (3 + f * 1.5));
      k.flash = Math.max(0, f - dt * 3.2);
      if (k.d.kind === 'cym') { k.wob *= Math.pow(0.02, dt); k.g.rotation.x = (k.d.tilt || 0) + Math.sin(t * 22) * 0.12 * k.wob; }
    }
    // hands
    for (const h of this.hands) {
      h.t = Math.min(1, h.t + dt / 0.22);
      let pos, look;
      if (h.target && h.t < 1) {
        const e = h.t < 0.25 ? 1 : 1 - (h.t - 0.25) / 0.75;
        const ease = e * e * (3 - 2 * e);
        const strike = h.target.clone().add(new THREE.Vector3(0, 0.08, 0.38));
        pos = h.rest.clone().lerp(strike, ease * 0.9);
        look = h.aim.clone().lerp(h.target, ease);
      } else {
        pos = h.rest.clone(); pos.y += Math.sin(t * 2.2 + h.side) * 0.008 + (beatPhase !== undefined ? Math.pow(1 - beatPhase, 6) * 0.015 : 0);
        look = h.aim;
      }
      h.hand.position.copy(pos);
      h.hand.lookAt(look);
      const wrist = new THREE.Vector3(0, 0, -0.1).applyQuaternion(h.hand.quaternion).add(pos);
      const dir = new THREE.Vector3().subVectors(h.shoulder, wrist), len = dir.length();
      h.sleeve.position.copy(wrist).addScaledVector(dir, 0.5);
      h.sleeve.scale.set(1, len, 1);
      h.sleeve.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir.normalize());
    }
    // snow
    const p = this.snow.geometry.attributes.position.array;
    for (let i = 0; i < this.snowV.length; i++) {
      p[i * 3 + 1] -= this.snowV[i] * dt * 0.6;
      p[i * 3] += Math.sin(t + i) * dt * 0.08;
      if (p[i * 3 + 1] < 0) { p[i * 3 + 1] = 8; p[i * 3] = (Math.random() - 0.5) * 16; }
    }
    this.snow.geometry.attributes.position.needsUpdate = true;
    for (const s of this.sparks) {
      if (s.life <= 0) continue;
      s.life -= dt * 1.6; s.v.y -= dt * 2.2; s.sp.position.addScaledVector(s.v, dt);
      s.sp.material.opacity = Math.max(0, s.life); s.sp.material.rotation += dt * 3;
    }
    for (const l of this.lanterns) { l.position.y = l.userData.y + Math.sin(t * 0.5 + l.userData.ph) * 0.25; }
    for (let i = 0; i < this.crystals.length; i++) this.crystals[i].material.emissiveIntensity = 0.45 + 0.2 * Math.sin(t * 0.8);
    this.renderer.render(this.scene, cam);
  }
}
