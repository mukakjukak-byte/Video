// 3D-ролик «Три правила 1986». Всё строится кодом (Three.js), кадр рисуется по времени t.
import * as THREE from 'three';

const W = 720, H = 1280;
const VO = window.VO;
const S = VO.map(s => s.start); // начало каждой сцены

// ---------- рендер ----------
const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
renderer.setPixelRatio(1);
renderer.setSize(W, H, false);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.0;

const out = document.getElementById('out');
const ctx = out.getContext('2d');

const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(50, W / H, 0.05, 200);

// ---------- утилиты ----------
const clamp = (x, a = 0, b = 1) => Math.min(b, Math.max(a, x));
const lerp = (a, b, k) => a + (b - a) * k;
const ease = k => k * k * (3 - 2 * k);
const seg = (t, a, b) => clamp((t - a) / (b - a));
function rng(seed) { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; }

const matCache = {};
function mat(color, o = {}) {
  const key = color + JSON.stringify(o);
  if (!o.unique && matCache[key]) return matCache[key];
  const m = new THREE.MeshStandardMaterial({ color, roughness: 0.8, metalness: 0.0, flatShading: true, ...o });
  delete m.unique;
  if (!o.unique) matCache[key] = m;
  return m;
}
function box(w, h, d, m, x = 0, y = 0, z = 0, parent) {
  const me = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof m === 'object' ? m : mat(m));
  me.position.set(x, y, z); me.castShadow = true; me.receiveShadow = true;
  if (parent) parent.add(me);
  return me;
}
function cyl(rt, rb, h, m, seg = 10, parent) {
  const me = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), typeof m === 'object' ? m : mat(m));
  me.castShadow = true; me.receiveShadow = true;
  if (parent) parent.add(me);
  return me;
}
function sph(r, m, ws = 10, hs = 8, parent) {
  const me = new THREE.Mesh(new THREE.SphereGeometry(r, ws, hs), typeof m === 'object' ? m : mat(m));
  me.castShadow = true;
  if (parent) parent.add(me);
  return me;
}
function canvasTex(w, h, draw) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  const g = c.getContext('2d'); draw(g, w, h);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  t.userData = { canvas: c, g };
  return t;
}

// ---------- персонаж ----------
function Person(o) {
  const p = {
    skin: '#e8b996', shirt: '#ff6a1a', pants: '#2b3a5c', shoes: '#eeeeee', hair: '#3b2314',
    scale: 1, longHair: false, grayHair: false, tie: false, shoeGlow: null, jacket: null, ...o,
  };
  const root = new THREE.Group();
  const pelvis = new THREE.Group(); pelvis.position.y = 0.92; root.add(pelvis);
  const shirtM = mat(p.shirt, { unique: true });
  const hip = box(0.4, 0.16, 0.24, p.pants, 0, 0, 0, pelvis);
  const torso = box(0.44, 0.6, 0.26, shirtM, 0, 0.36, 0, pelvis);
  if (p.jacket) { // распахнутая куртка поверх
    box(0.14, 0.62, 0.28, p.jacket, -0.16, 0.36, 0, pelvis);
    box(0.14, 0.62, 0.28, p.jacket, 0.16, 0.36, 0, pelvis);
    box(0.46, 0.2, 0.28, p.jacket, 0, 0.58, -0.005, pelvis);
  }
  if (p.tie) { // красный галстук
    const tie = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.2, 3), mat('#d0121b'));
    tie.position.set(0, 0.52, 0.135); tie.rotation.z = Math.PI; pelvis.add(tie);
  }
  const head = new THREE.Group(); head.position.y = 0.72; pelvis.add(head);
  box(0.1, 0.08, 0.1, p.skin, 0, 0.0, 0, head);
  const skull = sph(0.155, p.skin, 12, 10, head); skull.position.y = 0.16; skull.scale.set(1, 1.12, 1);
  const eyeM = mat('#141414');
  const eyeL = box(0.035, 0.04, 0.02, eyeM, -0.055, 0.18, 0.145, head);
  const eyeR = box(0.035, 0.04, 0.02, eyeM, 0.055, 0.18, 0.145, head);
  box(0.06, 0.012, 0.01, '#6b3b2a', 0, 0.09, 0.152, head); // рот
  const hairM = mat(p.grayHair ? '#c9c6c2' : p.hair);
  const cap = sph(0.168, hairM, 12, 8, head); cap.position.set(0, 0.2, -0.02); cap.scale.set(1.02, 0.85, 1.02);
  if (p.longHair) { box(0.34, 0.42, 0.1, hairM, 0, 0.04, -0.12, head); }
  if (p.grayHair) { const bun = sph(0.08, hairM, 8, 6, head); bun.position.set(0, 0.3, -0.13); }
  function limb(x, y, len1, len2, m1, m2, thick, end, endM) {
    const a = new THREE.Group(); a.position.set(x, y, 0); pelvis.add(a);
    box(thick, len1, thick, m1, 0, -len1 / 2, 0, a);
    const b = new THREE.Group(); b.position.y = -len1; a.add(b);
    box(thick * 0.92, len2, thick * 0.92, m2, 0, -len2 / 2, 0, b);
    const e = end(b, len2, endM); return { a, b, e };
  }
  const handEnd = (b, l) => { const h = sph(0.055, p.skin, 8, 6, b); h.position.y = -l - 0.03; return h; };
  const shoeM = p.shoeGlow ? mat(p.shoes, { emissive: p.shoeGlow, emissiveIntensity: 0, unique: true }) : mat(p.shoes);
  const footEnd = (b, l) => {
    const f = box(0.15, 0.09, 0.28, shoeM, 0, -l - 0.02, 0.05, b);
    if (p.shoeGlow) box(0.16, 0.03, 0.3, shoeM, 0, -l - 0.07, 0.05, b);
    return f;
  };
  const sleeve = p.jacket || shirtM;
  const armL = limb(-0.29, 0.6, 0.3, 0.28, sleeve, sleeve, 0.12, handEnd);
  const armR = limb(0.29, 0.6, 0.3, 0.28, sleeve, sleeve, 0.12, handEnd);
  const legL = limb(-0.11, 0.0, 0.45, 0.45, p.pants, p.pants, 0.16, footEnd);
  const legR = limb(0.11, 0.0, 0.45, 0.45, p.pants, p.pants, 0.16, footEnd);
  root.scale.setScalar(p.scale);
  root.traverse(m => { if (m.isMesh) m.castShadow = true; });

  const P = { root, pelvis, head, armL, armR, legL, legR, shirtM, shoeM, eyeL, eyeR, torso };
  P.reset = () => {
    pelvis.position.set(0, 0.92, 0); pelvis.rotation.set(0, 0, 0); head.rotation.set(0, 0, 0);
    for (const l of [armL, armR, legL, legR]) { l.a.rotation.set(0, 0, 0); l.b.rotation.set(0, 0, 0); }
    armL.a.rotation.z = -0.08; armR.a.rotation.z = 0.08; eyeL.scale.y = eyeR.scale.y = 1;
  };
  P.stand = t => { P.reset(); pelvis.position.y = 0.92 + Math.sin(t * 2) * 0.005; armL.b.rotation.x = -0.15; armR.b.rotation.x = -0.15; };
  P.walk = (t, speed = 7) => {
    P.reset(); const s = Math.sin(t * speed);
    legL.a.rotation.x = s * 0.5; legR.a.rotation.x = -s * 0.5;
    legL.b.rotation.x = Math.max(0, -s) * 0.6; legR.b.rotation.x = Math.max(0, s) * 0.6;
    armL.a.rotation.x = -s * 0.45; armR.a.rotation.x = s * 0.45; armL.b.rotation.x = armR.b.rotation.x = -0.3;
    pelvis.position.y = 0.92 + Math.abs(Math.cos(t * speed)) * 0.03;
  };
  P.sit = (t, seat = 0.47) => {
    P.reset(); pelvis.position.y = seat + 0.05; pelvis.position.z = 0;
    legL.a.rotation.x = legR.a.rotation.x = -Math.PI / 2; legL.b.rotation.x = legR.b.rotation.x = Math.PI / 2;
    armL.a.rotation.x = armR.a.rotation.x = -0.5; armL.b.rotation.x = armR.b.rotation.x = -0.9;
    pelvis.position.y += Math.sin(t * 1.8) * 0.004;
  };
  P.blink = t => { const k = (t % 3.7) < 0.12 ? 0.1 : 1; eyeL.scale.y = eyeR.scale.y = k; };
  return P;
}
const MAX = { shirt: '#ff5a1f', pants: '#1f2a44', shoes: '#f4f4f4', hair: '#2a1a10', shoeGlow: '#00f0ff' };

// ---------- сцена: вагон метро ----------
function buildMetro() {
  const g = new THREE.Group();
  const L = 18;
  box(3.0, 0.1, L, '#5b5f66', 0, -0.05, 0, g);                         // пол
  box(3.0, 0.1, L, '#e9ecef', 0, 2.45, 0, g);                          // потолок
  for (const sx of [-1, 1]) {
    box(0.08, 0.9, L, '#d5d9de', sx * 1.52, 0.45, 0, g);               // низ стены
    box(0.08, 0.55, L, '#d5d9de', sx * 1.52, 2.15, 0, g);              // верх стены
    for (let z = -L / 2 + 1; z < L / 2; z += 3) {                       // простенки между окнами
      box(0.1, 1.0, 0.5, '#d5d9de', sx * 1.52, 1.4, z, g);
    }
    box(0.5, 0.1, L - 1, '#2453a8', sx * 1.22, 0.45, 0, g);            // сиденье
    box(0.1, 0.45, L - 1, '#1d4590', sx * 1.45, 0.72, 0, g);           // спинка
    box(0.45, 0.4, L - 1, '#7c8189', sx * 1.22, 0.2, 0, g);            // основание
    for (let z = -L / 2 + 2; z < L / 2; z += 3) {
      const pole = cyl(0.025, 0.025, 2.4, mat('#d9c24a', { metalness: 0.7, roughness: 0.3 }), 8, g);
      pole.position.set(sx * 0.62, 1.2, z);
    }
    const rail = cyl(0.02, 0.02, L, mat('#c9ced6', { metalness: 0.7, roughness: 0.3 }), 8, g);
    rail.rotation.x = Math.PI / 2; rail.position.set(sx * 0.62, 2.0, 0);
  }
  // окна: тёмное стекло за стенами
  const glassM = mat('#0b0f17', { roughness: 0.15, metalness: 0.3 });
  for (const sx of [-1, 1]) box(0.02, 1.0, L, glassM, sx * 1.62, 1.4, 0, g);
  // огни тоннеля
  const tunnelLights = [];
  const tlM = mat('#ffd9a0', { emissive: '#ffcf80', emissiveIntensity: 3 });
  for (const sx of [-1, 1]) for (let i = 0; i < 6; i++) {
    const m = box(0.05, 0.08, 1.2, tlM, sx * 2.2, 1.55 + (i % 2) * 0.3, 0, g); m.castShadow = false;
    tunnelLights.push({ m, off: i * 4.3 + (sx > 0 ? 2 : 0) });
  }
  // лампы-полосы
  const stripM = mat('#ffffff', { emissive: '#e8f3ff', emissiveIntensity: 2.2, unique: true });
  for (const sx of [-0.55, 0.55]) { const s = box(0.18, 0.04, L - 1, stripM, sx, 2.39, 0, g); s.castShadow = false; }
  // рекламные экраны
  const adTex = canvasTex(512, 160, (c, w, h) => {
    const gr = c.createLinearGradient(0, 0, w, 0); gr.addColorStop(0, '#2b0f66'); gr.addColorStop(1, '#0d6cff');
    c.fillStyle = gr; c.fillRect(0, 0, w, h);
    c.fillStyle = '#fff'; c.font = '900 56px Inter'; c.fillText('НЕЙРО·ТАКСИ', 24, 80);
    c.font = '700 32px Inter'; c.fillText('приедет раньше, чем вы подумали', 24, 130);
  });
  for (const sx of [-1, 1]) for (const z of [-4, 2]) {
    const ad = new THREE.Mesh(new THREE.PlaneGeometry(1.1, 0.34), new THREE.MeshBasicMaterial({ map: adTex, toneMapped: false }));
    ad.position.set(sx * 1.47, 2.12, z); ad.rotation.y = -sx * Math.PI / 2; g.add(ad);
  }
  const amb = new THREE.HemisphereLight('#f2f6ff', '#55585e', 1.3); g.add(amb);
  const lights = [];
  for (const z of [-5, 0, 5]) { const l = new THREE.PointLight('#eef5ff', 7, 9, 1.6); l.position.set(0, 2.2, z); g.add(l); lights.push(l); }

  const max = Person(MAX); max.root.position.set(-1.05, 0, 0); max.root.rotation.y = Math.PI / 2; g.add(max.root);
  const lena = Person({ shirt: '#e8e1d4', pants: '#3c3a44', shoes: '#4a3424', grayHair: true, longHair: false, jacket: '#4f79b8', skin: '#e3b392' });
  lena.root.position.set(1.05, 0, 0.1); lena.root.rotation.y = -Math.PI / 2; g.add(lena.root);
  // другие пассажиры
  const pass = [];
  const pcol = [['#2e2e2e', '#555'], ['#7a2b45', '#222'], ['#2f6b4f', '#333'], ['#c4a35a', '#2a2a40']];
  [[-1.05, 3], [1.05, -3.2], [-1.05, -4.6], [1.05, 4.4]].forEach(([x, z], i) => {
    const p = Person({ shirt: pcol[i][0], pants: pcol[i][1], shoes: '#222', hair: i % 2 ? '#1a1a1a' : '#6b4a2a', longHair: i === 1 });
    p.root.position.set(x, 0, z); p.root.rotation.y = x < 0 ? Math.PI / 2 : -Math.PI / 2; g.add(p.root); pass.push(p);
  });
  // телефон в руках у Макса
  const phone = box(0.08, 0.15, 0.012, mat('#111', { emissive: '#3a6bff', emissiveIntensity: 0.8 }));
  phone.castShadow = false; max.armR.b.add(phone); phone.position.set(-0.06, -0.32, 0.05); phone.rotation.x = -0.6;

  return {
    g, max, lena, pass, phone,
    update(t, lt, which) {
      for (const p of pass) { p.sit(t + p.root.position.z); p.blink(t + p.root.position.z * 3); p.head.rotation.x = 0.3; }
      max.sit(t); max.blink(t);
      lena.sit(t); lena.blink(t + 1);
      lena.root.visible = which === 7;
      if (which === 1) { max.head.rotation.x = 0.35; max.armR.a.rotation.x = -0.9; phone.visible = true; }
      else { phone.visible = false; max.head.rotation.x = lt < 3 ? -0.05 : 0; max.head.rotation.y = lt > 3 ? 0.05 : 0; }
      if (which === 7) { // Лена слегка наклоняет голову и улыбается
        lena.head.rotation.z = 0.12 * ease(seg(lt, 6.4, 7.4));
        lena.armL.a.rotation.x = lena.armR.a.rotation.x = -0.6;
      }
      for (const L of tunnelLights) { const z = ((L.off - t * 14) % 26 + 26) % 26 - 13; L.m.position.z = z; }
      // мигание света
      let k = 1;
      const fl = which === 1 ? seg(lt, 7.6, 8.7) : which === 7 ? seg(lt, 10.0, 12.3) : 0;
      if (fl > 0) k = (Math.sin(lt * 61) > 0.1 || Math.sin(lt * 23) > 0.6) ? 1 : 0.08;
      stripM.emissiveIntensity = 2.2 * k; amb.intensity = 1.3 * (0.25 + 0.75 * k); for (const l of lights) l.intensity = 7 * k;
    },
  };
}

// ---------- сцена: советский двор ----------
function buildYard() {
  const g = new THREE.Group();
  const rnd = rng(7);
  const ground = new THREE.Mesh(new THREE.PlaneGeometry(80, 80), mat('#4a4b4f', { flatShading: false }));
  ground.rotation.x = -Math.PI / 2; ground.receiveShadow = true; g.add(ground);
  // трещины/разметка асфальта
  for (let i = 0; i < 30; i++) {
    const c = box(rnd() * 1.4 + 0.3, 0.005, 0.04, '#3a3b3e', (rnd() - 0.5) * 20, 0.004, (rnd() - 0.5) * 14, g);
    c.rotation.y = rnd() * 3; c.castShadow = false;
  }
  // газоны и бордюры
  for (const [x, z, w, d] of [[-9, -5.5, 8, 4], [9.5, -5.5, 7, 4], [-11, 4, 6, 6]]) {
    box(w, 0.12, d, '#4f7a35', x, 0.06, z, g);
    box(w + 0.2, 0.18, 0.15, '#a8a49a', x, 0.09, z + d / 2, g);
  }
  // хрущёвка
  const facade = (lit) => canvasTex(1024, 640, (c, w, h) => {
    const r = rng(lit ? 3 : 3);
    c.fillStyle = lit ? '#000' : '#cfc6b3'; c.fillRect(0, 0, w, h);
    if (!lit) { c.strokeStyle = '#b3aa96'; c.lineWidth = 3;
      for (let x = 0; x <= w; x += 64) { c.beginPath(); c.moveTo(x, 0); c.lineTo(x, h); c.stroke(); }
      for (let y = 0; y <= h; y += 128) { c.beginPath(); c.moveTo(0, y); c.lineTo(w, y); c.stroke(); } }
    for (let f = 0; f < 5; f++) for (let i = 0; i < 16; i++) {
      const x = i * 64 + 14, y = f * 128 + 34, ww = 36, hh = 56; const on = r() < 0.45;
      if (lit) { if (on) { c.fillStyle = r() < 0.5 ? '#ffcf73' : '#ffb04a'; c.fillRect(x, y, ww, hh); } else r(); continue; }
      r(); c.fillStyle = '#2d3a48'; c.fillRect(x, y, ww, hh);
      c.fillStyle = '#e8e6df'; c.fillRect(x + ww / 2 - 1, y, 3, hh); c.fillRect(x, y + 18, ww, 3);
      if (r() < 0.4) { c.fillStyle = ['#c97a8f', '#e0d4a8', '#8fb3c9'][Math.floor(r() * 3)]; c.fillRect(x + 2, y + 2, 12, hh - 4); }
    }
  });
  const facDay = facade(false), facLit = facade(true);
  const bMat = new THREE.MeshStandardMaterial({ map: facDay, emissiveMap: facLit, emissive: '#ffffff', emissiveIntensity: 0, roughness: 0.9 });
  const bld = new THREE.Mesh(new THREE.BoxGeometry(32, 15, 10), [mat('#c4bba7'), mat('#c4bba7'), mat('#6d6a66'), mat('#c4bba7'), bMat, mat('#c4bba7')]);
  bld.position.set(0, 7.5, -13); bld.castShadow = true; bld.receiveShadow = true; g.add(bld);
  // подъезды с козырьками
  for (const x of [-8, 0, 8]) {
    box(1.4, 2.2, 0.1, '#5b3b28', x, 1.1, -7.95, g);
    box(2.0, 0.12, 1.2, '#9a958a', x, 2.5, -7.4, g);
  }
  // балконы + бельё
  const cloth = [];
  for (const [x, y] of [[5.5, 6.2], [-6, 9.2], [10, 3.2]]) {
    box(2.4, 0.1, 1.0, '#a9a294', x, y, -7.5, g);
    box(2.4, 0.9, 0.06, '#8c8574', x, y + 0.45, -7.02, g);
    if (x === 5.5) {
      const line = cyl(0.008, 0.008, 2.4, '#333', 4, g); line.rotation.z = Math.PI / 2; line.position.set(x, y + 1.6, -7.1);
      ['#e8e8f0', '#d44a4a', '#4a7ad4', '#f1d24a', '#e8e8f0'].forEach((col, i) => {
        const c = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.5), mat(col, { side: THREE.DoubleSide }));
        c.position.set(x - 0.95 + i * 0.47, y + 1.33, -7.1); c.castShadow = true; g.add(c); cloth.push(c);
      });
    }
  }
  // плакат «Слава труду! 1986»
  const posterTex = canvasTex(600, 400, (c, w, h) => {
    c.fillStyle = '#c4161c'; c.fillRect(0, 0, w, h);
    c.strokeStyle = '#f5d142'; c.lineWidth = 12; c.strokeRect(14, 14, w - 28, h - 28);
    c.fillStyle = '#f5d142'; c.textAlign = 'center';
    c.font = '900 74px Inter'; c.fillText('СЛАВА', w / 2, 120); c.fillText('ТРУДУ!', w / 2, 200);
    c.font = '900 120px Inter'; c.fillText('1986', w / 2, 340);
  });
  const poster = new THREE.Mesh(new THREE.PlaneGeometry(3, 2), new THREE.MeshStandardMaterial({ map: posterTex, roughness: 0.9 }));
  poster.position.set(-3.6, 3.6, -7.97); g.add(poster);
  // «Жигули»
  const car = new THREE.Group(); g.add(car);
  const paint = mat('#e6e1d3', { roughness: 0.4, metalness: 0.2 });
  box(1.62, 0.55, 4.1, paint, 0, 0.55, 0, car);
  box(1.42, 0.5, 2.0, paint, 0, 1.06, -0.2, car);
  const glass = mat('#1c2a38', { roughness: 0.1, metalness: 0.5 });
  box(1.44, 0.4, 1.7, glass, 0, 1.06, -0.2, car);
  box(1.64, 0.12, 0.1, '#bfc3c7', 0, 0.42, 2.08, car); box(1.64, 0.12, 0.1, '#bfc3c7', 0, 0.42, -2.08, car);
  box(0.9, 0.16, 0.04, '#9da2a6', 0, 0.62, 2.06, car); // решётка
  for (const sx of [-0.55, 0.55]) {
    const hl = cyl(0.11, 0.11, 0.05, mat('#fff7d6', { emissive: '#fff2c0', emissiveIntensity: 0.4 }), 12, car);
    hl.rotation.x = Math.PI / 2; hl.position.set(sx, 0.62, 2.07);
    const tl = box(0.3, 0.12, 0.04, mat('#b31818', { emissive: '#600', emissiveIntensity: 0.5 }), sx, 0.62, -2.07, car);
  }
  for (const [x, z] of [[-0.78, 1.3], [0.78, 1.3], [-0.78, -1.3], [0.78, -1.3]]) {
    const w = cyl(0.3, 0.3, 0.2, '#1a1a1a', 14, car); w.rotation.z = Math.PI / 2; w.position.set(x, 0.3, z);
    const hub = cyl(0.14, 0.14, 0.21, '#c8c8c8', 10, car); hub.rotation.z = Math.PI / 2; hub.position.set(x, 0.3, z);
  }
  car.position.set(4.2, 0, -3.2); car.rotation.y = -0.35;
  // деревья
  for (const [x, z, s] of [[-8, -4.5, 1.2], [9, -5, 1.1], [-11, 3, 1.3], [12, 1, 1], [-5.5, -6.3, 0.8]]) {
    const tr = cyl(0.12 * s, 0.18 * s, 2.4 * s, '#5a3f2b', 7, g); tr.position.set(x, 1.2 * s, z);
    for (let i = 0; i < 3; i++) {
      const cr = new THREE.Mesh(new THREE.IcosahedronGeometry(1.1 * s - i * 0.15, 0), mat(['#3f7a2e', '#4d8c36', '#5a9a3c'][i]));
      cr.position.set(x + (i - 1) * 0.5 * s, (2.6 + i * 0.6) * s, z + (i % 2) * 0.4); cr.castShadow = true; g.add(cr);
    }
  }
  // лавочка, фонарь, турник
  const bench = new THREE.Group(); g.add(bench); bench.position.set(-4, 0, -5);
  box(2.2, 0.08, 0.5, '#7a4b2a', 0, 0.47, 0, bench); box(2.2, 0.4, 0.06, '#7a4b2a', 0, 0.75, -0.25, bench);
  for (const sx of [-0.9, 0.9]) box(0.08, 0.47, 0.45, '#333', sx, 0.235, 0, bench);
  const pole = cyl(0.06, 0.08, 4.2, '#4b4f55', 8, g); pole.position.set(-6.2, 2.1, -5.6);
  box(0.9, 0.08, 0.12, '#4b4f55', -5.8, 4.15, -5.6, g);
  const lampM = mat('#fff1c2', { emissive: '#ffc56b', emissiveIntensity: 0, unique: true });
  const lampHead = box(0.4, 0.14, 0.3, lampM, -5.4, 4.05, -5.6, g);
  const lampLight = new THREE.PointLight('#ffb35a', 0, 14, 1.4); lampLight.position.set(-4.4, 3.8, -4.6); g.add(lampLight);
  for (const sx of [7, 9]) { const p = cyl(0.05, 0.05, 2.2, '#3e5f8a', 6, g); p.position.set(sx, 1.1, 3); }
  const bar = cyl(0.04, 0.04, 2.1, '#3e5f8a', 6, g); bar.rotation.z = Math.PI / 2; bar.position.set(8, 2.15, 3);

  // свет
  const hemi = new THREE.HemisphereLight('#bcd6ff', '#5d564a', 1.1); g.add(hemi);
  const sun = new THREE.DirectionalLight('#fff1d6', 2.6);
  sun.position.set(10, 16, 9); sun.castShadow = true; sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -16, right: 16, top: 16, bottom: -16, near: 1, far: 50 });
  sun.shadow.bias = -0.0008; g.add(sun);

  // персонажи
  const max = Person(MAX); g.add(max.root);
  const kids = [
    Person({ scale: 0.72, shirt: '#ffffff', pants: '#22305a', shoes: '#2b2b2b', hair: '#8a5a2b', tie: true }),
    Person({ scale: 0.68, shirt: '#ffffff', pants: '#22305a', shoes: '#2b2b2b', hair: '#d8b25a', tie: true }),
  ];
  kids.forEach(k => g.add(k.root));
  const lena = Person({ shirt: '#f2efe7', pants: '#2f4f86', shoes: '#f0f0f0', hair: '#8a5a33', longHair: true, jacket: '#4f79b8', skin: '#f0c4a2' });
  g.add(lena.root);
  const teen1 = Person({ shirt: '#2b2b2b', pants: '#30477a', shoes: '#ddd', hair: '#1c1c1c' });
  const teen2 = Person({ shirt: '#6b8f3a', pants: '#333', shoes: '#ddd', hair: '#6b4220' });
  g.add(teen1.root, teen2.root);
  const guitar = new THREE.Group(); teen1.pelvis.add(guitar);
  const gb = sph(0.2, '#a5602b', 10, 8, guitar); gb.scale.set(1, 1.3, 0.35);
  box(0.06, 0.6, 0.04, '#4a2c16', 0, 0.45, 0, guitar);
  guitar.position.set(0.05, 0.3, 0.42); guitar.rotation.z = -1.1;
  const pie = sph(0.07, '#c48a3a', 8, 6, g); pie.scale.set(1.5, 0.8, 1);
  const key = new THREE.Group(); g.add(key);
  const keyM = mat('#ffd44a', { metalness: 0.9, roughness: 0.25, emissive: '#6b5200', emissiveIntensity: 0.3 });
  const kr = new THREE.Mesh(new THREE.TorusGeometry(0.035, 0.012, 6, 12), keyM); key.add(kr);
  box(0.016, 0.1, 0.01, keyM, 0, -0.08, 0, key);
  const phone = box(0.08, 0.15, 0.012, mat('#111', { emissive: '#3a6bff', emissiveIntensity: 0.8 }));
  max.armR.b.add(phone); phone.position.set(0, -0.32, 0.06);

  const sky = new THREE.Color();
  const wp = new THREE.Vector3(), wp2 = new THREE.Vector3();
  return {
    g,
    maxHead(y, x) { max.head.rotation.y = y; max.head.rotation.x = x; },
    update(t, lt, which) {
      for (const [i, c] of cloth.entries()) c.rotation.x = Math.sin(t * 2.3 + i) * 0.25;
      const evening = which === 4;
      sky.set(evening ? '#f08a4b' : '#9fc7ef');
      scene.background = sky; scene.fog = new THREE.Fog(sky, 25, 70);
      hemi.color.set(evening ? '#ff9e6a' : '#bcd6ff'); hemi.intensity = evening ? 0.55 : 1.1;
      sun.color.set(evening ? '#ff7a3a' : '#fff1d6'); sun.intensity = evening ? 1.0 : 2.6;
      sun.position.set(evening ? -14 : 10, evening ? 5 : 16, 9);
      bMat.emissiveIntensity = evening ? 0.9 : 0; lampM.emissiveIntensity = evening ? 3 : 0; lampLight.intensity = evening ? 18 : 0;
      kids.forEach(k => k.root.visible = which === 3);
      lena.root.visible = teen1.root.visible = teen2.root.visible = which === 4;
      pie.visible = key.visible = false; phone.visible = false;
      max.root.rotation.set(0, 0, 0); max.root.position.set(0, 0, 0); max.shirtM.color.set(MAX.shirt);
      max.shoeM.emissiveIntensity = 0.6;

      if (which === 2) {
        // лежит → поднимается → оглядывается
        const up = ease(seg(lt, 0.9, 2.6));
        max.stand(t); max.blink(t);
        if (up < 1) {
          max.root.rotation.x = -Math.PI / 2 * (1 - up); max.root.position.y = 0.14 * (1 - up);
          max.legL.b.rotation.x = max.legR.b.rotation.x = Math.sin(up * Math.PI) * 1.2;
          max.legL.a.rotation.x = max.legR.a.rotation.x = -Math.sin(up * Math.PI) * 1.0;
          max.armL.a.rotation.z = -0.5 * (1 - up); max.armR.a.rotation.z = 0.5 * (1 - up);
        }
        max.head.rotation.y = lt > 2.8 && lt < 6 ? -0.5 * ease(seg(lt, 2.8, 3.4)) : 0;
        if (lt > 6.1 && lt < 7.6) { max.armL.a.rotation.x = max.armR.a.rotation.x = -2.6; max.armL.b.rotation.x = max.armR.b.rotation.x = -1.6; max.head.rotation.x = 0.15; }
        if (lt > 7.6) { phone.visible = true; max.armR.a.rotation.x = -0.9; max.armR.b.rotation.x = -1.0; max.head.rotation.x = 0.4; }
      }
      if (which === 3) {
        max.stand(t); max.blink(t);
        max.shoeM.emissiveIntensity = 1.2 + Math.sin(t * 8) * 0.6;
        kids.forEach((k, i) => {
          const a = ease(seg(lt, 2.6 + i * 0.2, 4.3));
          const from = new THREE.Vector3(5 + i, 0, 4 - i), to = new THREE.Vector3(1.0 + i * 0.45, 0, 1.1 - i * 0.9);
          k.root.position.lerpVectors(from, to, a);
          k.root.rotation.y = Math.atan2(-k.root.position.x, -k.root.position.z);
          if (a < 1) k.walk(t + i); else { k.stand(t); k.head.rotation.x = 0.25; }
          if (i === 0 && lt > 3.2 && lt < 5.2) { k.armR.a.rotation.x = -1.3; } // показывает на кроссовки
          k.blink(t + i);
        });
        max.root.rotation.y = 0.7;
        if (lt > 5.2 && lt < 6.6) { max.armL.a.rotation.z = -0.8; max.armR.a.rotation.z = 0.8; max.armL.b.rotation.x = max.armR.b.rotation.x = -1.2; } // пожимает плечами
        if (lt < 7.4) { phone.visible = true; max.armR.a.rotation.x = -0.7; max.armR.b.rotation.x = -0.8; }
        else if (lt < 7.9) { phone.visible = true; max.armR.a.rotation.x = -0.7 * (1 - seg(lt, 7.4, 7.9)); max.armR.b.rotation.x = -0.8 * (1 - seg(lt, 7.4, 7.9)); }
        const flip = seg(lt, 8.0, 9.3);
        if (flip > 0 && flip < 1) max.root.rotation.y = 0.7 + ease(flip) * Math.PI * 2;
        if (flip > 0.5) max.shirtM.color.set('#8d9096');
        if (flip > 0 && flip < 1) { max.armL.a.rotation.x = max.armR.a.rotation.x = -2.8 * Math.sin(flip * Math.PI); }
      }
      if (which === 4) {
        max.shirtM.color.set('#8d9096');
        teen1.sit(t); teen2.sit(t + 1); teen1.blink(t); teen2.blink(t + 2);
        teen1.root.position.set(-4.5, 0, -5.05); teen2.root.position.set(-3.6, 0, -5.05);
        teen1.armR.a.rotation.x = -0.9; teen1.armR.b.rotation.x = -0.6 + Math.sin(t * 9) * 0.15; teen1.head.rotation.x = 0.25;
        teen2.head.rotation.y = 0.4;
        const walkA = ease(seg(lt, 0, 4.2));
        max.root.position.set(lerp(3, -1.7, walkA), 0, lerp(0.5, -3.3, walkA));
        max.root.rotation.y = walkA < 1 ? Math.atan2(-4.7, -3.8) : -1.9;
        if (walkA < 1) max.walk(t); else max.stand(t);
        max.blink(t);
        lena.root.position.set(-2.9, 0, -3.8);
        lena.root.rotation.y = 1.2; lena.stand(t); lena.blink(t + 0.7);
        if (lt < 5.2) { lena.root.rotation.y = 2.6; lena.head.rotation.y = lt > 3.5 ? -0.8 : 0; }
        // передача пирожка и ключа
        const give = seg(lt, 6.8, 7.8), give2 = seg(lt, 8.0, 9.0);
        if (lt > 6.6) { lena.armR.a.rotation.x = -1.3; lena.armR.b.rotation.x = -0.2; }
        if (lt > 7.2) { max.armL.a.rotation.x = -1.2; max.armL.b.rotation.x = -0.3; }
        g.updateMatrixWorld(true);
        lena.armR.e.getWorldPosition(wp); max.armL.e.getWorldPosition(wp2);
        if (lt > 6.8 && lt < 8.0) { pie.visible = true; pie.position.lerpVectors(wp, wp2, ease(give)); pie.position.y += 0.04; }
        if (lt > 8.0) { key.visible = true; key.position.lerpVectors(wp, wp2, ease(give2)); key.rotation.z = t * 2; key.rotation.y = t * 1.3; keyM.emissiveIntensity = 0.3 + 0.7 * Math.max(0, Math.sin(t * 6)); }
      }
    },
  };
}

// ---------- сцена: гараж ----------
function buildGarage() {
  const g = new THREE.Group();
  const corr = canvasTex(256, 256, (c, w, h) => {
    for (let x = 0; x < w; x += 16) { const gr = c.createLinearGradient(x, 0, x + 16, 0);
      gr.addColorStop(0, '#5d6a6f'); gr.addColorStop(0.5, '#87959a'); gr.addColorStop(1, '#5d6a6f'); c.fillStyle = gr; c.fillRect(x, 0, 16, h); }
    c.fillStyle = 'rgba(120,70,30,0.25)'; for (let i = 0; i < 30; i++) c.fillRect(Math.random() * w, Math.random() * h, 8, 30);
  });
  corr.wrapS = corr.wrapT = THREE.RepeatWrapping; corr.repeat.set(3, 1);
  const wallM = new THREE.MeshStandardMaterial({ map: corr, roughness: 0.7, metalness: 0.3 });
  box(5, 0.1, 6, '#3d3a36', 0, -0.05, 0, g);
  box(0.1, 3, 6, wallM, -2.5, 1.5, 0, g); box(0.1, 3, 6, wallM, 2.5, 1.5, 0, g); box(5, 3, 0.1, wallM, 0, 1.5, -3, g);
  box(5, 0.1, 6, '#2f3336', 0, 3, 0, g);
  const door = box(5, 3, 0.1, '#4c5a46', 0, 1.5, 3, g);
  const gap = box(5, 0.06, 0.05, mat('#fff3d0', { emissive: '#ffe6a8', emissiveIntensity: 0, unique: true }), 0, 0.03, 2.94, g);
  // верстак, табурет, полки, канистры
  box(2.2, 0.08, 0.8, '#7a5634', -0.6, 0.9, -2.4, g);
  for (const sx of [-1.6, 0.4]) box(0.08, 0.9, 0.7, '#5a3d24', sx, 0.45, -2.4, g);
  box(0.4, 0.06, 0.4, '#6b4a2a', -0.6, 0.55, -1.6, g); for (const [x, z] of [[-0.75, -1.75], [-0.45, -1.75], [-0.75, -1.45], [-0.45, -1.45]]) box(0.04, 0.55, 0.04, '#333', x, 0.27, z, g);
  box(1.6, 0.05, 0.4, '#5a3d24', 1.4, 1.8, -2.75, g); box(1.6, 0.05, 0.4, '#5a3d24', 1.4, 2.3, -2.75, g);
  for (let i = 0; i < 4; i++) box(0.22, 0.3, 0.14, ['#c0392b', '#2e7d32', '#c0392b', '#7f8c8d'][i], 0.85 + i * 0.38, 2.0, -2.75, g);
  box(0.35, 0.5, 0.2, '#b23a2a', 2.1, 0.25, -1.5, g);
  // колесо и полка с банками
  const tyre = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.12, 8, 16), mat('#151515')); tyre.position.set(2.2, 0.42, 0.6); tyre.rotation.y = Math.PI / 2; g.add(tyre);
  // лампочка
  const bulbM = mat('#fff3c4', { emissive: '#ffcc66', emissiveIntensity: 4, unique: true });
  const wire = cyl(0.006, 0.006, 0.8, '#111', 4, g);
  const bulb = sph(0.06, bulbM, 8, 6, g); bulb.castShadow = false;
  const bulbLight = new THREE.PointLight('#ffb760', 9, 9, 1.5); bulbLight.castShadow = true; bulbLight.shadow.mapSize.set(512, 512); g.add(bulbLight);
  const amb = new THREE.HemisphereLight('#6d7c99', '#2a2420', 0.35); g.add(amb);
  const morning = new THREE.DirectionalLight('#ffe2b0', 0); morning.position.set(0, 1.0, 8); morning.target.position.set(0, 0.5, -2); g.add(morning, morning.target);

  // газета
  const paperTex = canvasTex(512, 680, (c, w, h) => {
    c.fillStyle = '#ece4cf'; c.fillRect(0, 0, w, h); c.fillStyle = '#1e1e1e';
    c.font = '900 50px Inter'; c.textAlign = 'center'; c.fillText('ВЕЧЕРНИЙ ГОРОД', w / 2, 66);
    c.fillRect(20, 84, w - 40, 4); c.font = '600 20px Inter'; c.fillText('11 декабря 1986 года · Цена 3 коп.', w / 2, 112);
    c.fillStyle = '#9b9584'; c.fillRect(40, 140, w - 80, 270);
    c.fillStyle = '#5b574d'; c.fillRect(110, 240, 290, 150); // школа
    c.fillStyle = '#d8d0b8'; for (let r = 0; r < 3; r++) for (let i = 0; i < 7; i++) c.fillRect(124 + i * 40, 252 + r * 44, 22, 28);
    c.fillStyle = '#3f3c35'; c.beginPath(); c.moveTo(100, 240); c.lineTo(255, 190); c.lineTo(410, 240); c.fill();
    c.fillStyle = '#1e1e1e'; c.font = '800 26px Inter'; c.fillText('Школа № 7 встречает новый год', w / 2, 446);
    c.fillStyle = '#6d6a62'; for (let i = 0; i < 9; i++) { c.fillRect(40, 480 + i * 20, 200, 6); c.fillRect(272, 480 + i * 20, 200, 6); }
  });
  const paper = new THREE.Mesh(new THREE.PlaneGeometry(0.5, 0.66), new THREE.MeshStandardMaterial({ map: paperTex, side: THREE.DoubleSide, roughness: 1 }));
  g.add(paper);
  // записка
  const NOTE = 'Не садись в тот автобус…';
  const noteTex = canvasTex(512, 300, (c, w, h) => { c.fillStyle = '#f7f3e8'; c.fillRect(0, 0, w, h); });
  const note = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.2), new THREE.MeshStandardMaterial({ map: noteTex, roughness: 1 }));
  note.rotation.x = -Math.PI / 2; note.position.set(-0.55, 0.945, -2.25); g.add(note);
  let lastChars = -1;
  const crumple = new THREE.Mesh(new THREE.IcosahedronGeometry(0.07, 1), mat('#efe9da')); g.add(crumple);
  const pen = cyl(0.008, 0.008, 0.16, '#1f4fa0', 6, g);
  // телефон на верстаке
  const phone = box(0.08, 0.012, 0.16, mat('#111', { emissive: '#6aa0ff', emissiveIntensity: 0, unique: true }), -0.2, 0.95, -2.3, g);

  const max = Person(MAX); g.add(max.root); max.shirtM.color.set('#8d9096');
  return {
    g,
    update(t, lt, which) {
      scene.background = new THREE.Color('#0b0a0a'); scene.fog = null;
      const sw = Math.sin(t * 1.3) * 0.08;
      wire.position.set(-0.4 + Math.sin(sw) * 0.4, 2.6, -2.0); wire.rotation.z = -sw;
      bulb.position.set(-0.4 + Math.sin(sw) * 0.8, 2.2, -2.0); bulbLight.position.copy(bulb.position);
      max.root.position.set(-0.6, 0, -1.55); max.root.rotation.y = Math.PI; max.sit(t, 0.58); max.blink(t);
      note.visible = crumple.visible = pen.visible = false; paper.visible = true;
      if (which === 5) {
        bulbLight.intensity = 9; bulbM.emissiveIntensity = 4; amb.intensity = 0.35; morning.intensity = 0; gap.material.emissiveIntensity = 0; phone.material.emissiveIntensity = 0.0;
        // держит газету
        max.armL.a.rotation.x = max.armR.a.rotation.x = -1.2; max.armL.b.rotation.x = max.armR.b.rotation.x = -0.5;
        max.head.rotation.x = 0.35;
        const freeze = lt > 4.6 && lt < 6.4 ? 1 : 0;
        paper.position.set(-0.6, 1.25, -2.05); paper.rotation.set(-0.45, Math.PI + 0, 0);
        paper.rotation.set(-0.45 + 0.02 * Math.sin(t * 3) * (1 - freeze), 0, 0);
        if (lt > 6.4) { // кладёт газету, пишет записку
          paper.position.set(0.2, 0.945, -2.45); paper.rotation.set(-Math.PI / 2, 0, 0.3);
          max.armL.a.rotation.x = -0.9; max.armR.a.rotation.x = -1.0; max.armR.b.rotation.x = -0.7; max.head.rotation.x = 0.55;
          note.visible = lt < 8.4;
          const chars = Math.floor(NOTE.length * seg(lt, 6.6, 7.9));
          if (chars !== lastChars) {
            lastChars = chars; const c = noteTex.userData.g;
            c.fillStyle = '#f7f3e8'; c.fillRect(0, 0, 512, 300);
            c.strokeStyle = '#c7d3e6'; c.lineWidth = 2; for (let y = 60; y < 300; y += 50) { c.beginPath(); c.moveTo(0, y); c.lineTo(512, y); c.stroke(); }
            c.fillStyle = '#1f3f8f'; c.font = 'italic 600 44px "DejaVu Serif"';
            const s = NOTE.slice(0, chars), a = s.slice(0, 13), b = s.slice(13);
            c.fillText(a, 24, 100); c.fillText(b, 24, 200); noteTex.needsUpdate = true;
          }
          pen.visible = lt < 8.0; pen.position.set(-0.68 + 0.25 * seg(lt, 6.6, 7.9) + Math.sin(t * 30) * 0.01, 1.0, -2.24); pen.rotation.set(0.5, 0, -0.6);
          if (lt > 8.0) { // комкает
            const k = seg(lt, 8.0, 8.5); note.scale.setScalar(1 - k);
            crumple.visible = lt > 8.3; crumple.position.set(-0.55, 1.0 + 0.05 * Math.sin(t * 10) * (lt < 9 ? 1 : 0), -2.2);
            if (lt > 9.0) { const fall = seg(lt, 9.0, 9.6); crumple.position.set(-0.55 + fall * 0.8, 1.0 - fall * 0.93 + Math.sin(fall * Math.PI) * 0.4, -2.2 + fall * 0.6); }
            max.armL.a.rotation.x = max.armR.a.rotation.x = -1.3; max.armL.b.rotation.x = max.armR.b.rotation.x = -0.6;
          } else note.scale.setScalar(1);
        }
        if (lt > 10.2) { max.head.rotation.x = 0.1; max.armL.a.rotation.x = max.armR.a.rotation.x = -0.4; }
      }
      if (which === 6) { // утро, телефон оживает
        bulbLight.intensity = 2; bulbM.emissiveIntensity = 1; amb.intensity = 0.7; morning.intensity = 2.2; gap.material.emissiveIntensity = 5;
        paper.position.set(0.2, 0.945, -2.45); paper.rotation.set(-Math.PI / 2, 0, 0.3);
        const vib = lt < 2.2 ? Math.sin(t * 90) * 0.006 : 0;
        phone.position.set(-0.2 + vib, 0.95, -2.3); phone.material.emissiveIntensity = 1.8;
        max.head.rotation.x = 0.45; max.armR.a.rotation.x = -0.9 - 0.3 * seg(lt, 4.8, 5.5); max.armR.b.rotation.x = -0.4;
        max.armL.a.rotation.x = -0.5;
      }
    },
  };
}

const metro = buildMetro(), yard = buildYard(), garage = buildGarage();
scene.add(metro.g, yard.g, garage.g);

// ---------- камера: ключевые кадры по сценам ----------
const V = (x, y, z) => new THREE.Vector3(x, y, z);
const CAMS = {
  1: [[0, V(1.25, 1.45, 2.3), V(-1.05, 0.95, 0)], [5.5, V(0.75, 1.3, 1.0), V(-1.05, 1.05, 0)], [8.7, V(0.35, 1.25, 0.45), V(-1.05, 1.2, 0)]],
  2: [[0, V(0.4, 4.2, 1.6), V(0, 0.2, 0)], [1.6, V(0.8, 2.6, 3.6), V(0, 0.7, 0)], [2.6, V(1.6, 1.8, 5.2), V(2.6, 1.0, -2.6)],
      [3.6, V(-1.6, 2.6, 0.5), V(-3.6, 3.4, -8)], [5.6, V(-2.8, 3.3, -3.2), V(-3.6, 3.6, -8)], [6.1, V(0.25, 1.75, 1.6), V(0, 1.6, 0)],
      [7.6, V(0.15, 1.7, 1.2), V(0, 1.55, 0)], [10.9, V(0.1, 1.68, 1.05), V(0, 1.45, 0)], [11.2, V(2.5, 3.5, 7.5), V(0, 1.2, -2)], [13.9, V(4.5, 8.0, 14), V(0, 3.0, -6)]],
  3: [[0, V(0.5, 1.9, 4.2), V(0, 1.2, 0)], [3.0, V(2.6, 1.6, 4.5), V(0.6, 0.9, 0.4)], [4.1, V(0.5, 0.45, 1.3), V(0, 0.1, 0)], [5.1, V(0.5, 0.5, 1.4), V(0.0, 0.2, 0)],
      [5.3, V(1.0, 1.55, 3.0), V(0.4, 1.1, 0)], [6.7, V(1.2, 1.5, 2.8), V(0.4, 1.1, 0)], [7.0, V(0.6, 1.5, 2.6), V(0, 1.05, 0)], [9.4, V(0.2, 1.7, 3.6), V(0, 1.2, 0)], [11.1, V(0.1, 1.75, 2.4), V(0, 1.55, 0)]],
  4: [[0, V(4.5, 2.2, 3.5), V(-1.5, 1.0, -3.8)], [3.0, V(2.2, 1.9, 1.6), V(-2.0, 1.0, -4.2)], [5.6, V(0.4, 1.75, -1.3), V(-2.6, 1.3, -3.8)],
      [6.6, V(-4.0, 1.6, 0.4), V(-2.3, 1.15, -3.55)], [8.0, V(-3.7, 1.5, -0.4), V(-2.3, 1.15, -3.55)], [9.4, V(-3.5, 1.45, -0.9), V(-2.3, 1.15, -3.55)]],
  5: [[0, V(1.6, 2.2, 1.4), V(-0.6, 1.0, -1.8)], [3.2, V(0.6, 1.8, 0.4), V(-0.6, 1.1, -1.8)], [4.6, V(-0.22, 1.66, -1.55), V(-0.6, 1.22, -2.05)],
      [6.3, V(-0.25, 1.6, -1.65), V(-0.6, 1.22, -2.05)], [6.5, V(-0.5, 1.42, -1.86), V(-0.55, 0.94, -2.3)], [9.6, V(-0.45, 1.4, -1.86), V(-0.4, 0.9, -2.25)],
      [10.2, V(-0.2, 1.5, -2.5), V(-0.6, 1.3, -1.55)], [11.8, V(-0.38, 1.47, -2.42), V(-0.6, 1.36, -1.55)]],
  6: [[0, V(0.3, 1.5, -1.4), V(-0.2, 0.95, -2.3)], [3.0, V(-0.05, 1.3, -1.9), V(-0.2, 0.95, -2.3)], [6.4, V(-0.15, 1.15, -2.1), V(-0.2, 0.95, -2.3)]],
  7: [[0, V(0.5, 1.3, 1.4), V(-1.05, 1.1, 0)], [3.2, V(0.1, 1.35, -0.9), V(-1.05, 1.15, 0)], [3.4, V(-0.6, 1.45, -0.55), V(1.05, 1.05, 0.1)],
      [6.3, V(-0.2, 1.3, -0.25), V(1.05, 1.15, 0.1)], [9.0, V(0.2, 1.25, 0.05), V(1.05, 1.25, 0.1)], [9.8, V(-0.3, 1.4, 1.6), V(0, 1.2, 0)], [12.3, V(0, 1.35, 2.4), V(0, 1.2, 0)]],
};
const _p = new THREE.Vector3(), _t = new THREE.Vector3();
function camAt(keys, lt) {
  if (lt <= keys[0][0]) return [keys[0][1], keys[0][2]];
  for (let i = 0; i < keys.length - 1; i++) {
    const [ta, pa, qa] = keys[i], [tb, pb, qb] = keys[i + 1];
    if (lt <= tb) { const k = ease((lt - ta) / (tb - ta)); return [_p.lerpVectors(pa, pb, k), _t.lerpVectors(qa, qb, k)]; }
  }
  const l = keys[keys.length - 1]; return [l[1], l[2]];
}

// ---------- 2D-оверлей ----------
function words(i) { return VO[i].words; }
function chunks(ws) { // фразы по 1–3 слова для субтитров
  const out = []; let cur = [];
  for (const w of ws) {
    if (w[0] === '—') continue;
    cur.push(w);
    if (cur.length >= 3 || /[.,:!?…»]$/.test(w[0])) { out.push(cur); cur = []; }
  }
  if (cur.length) out.push(cur); return out;
}
const CHUNKS = VO.map(s => chunks(s.words));

function drawSubs(si, lt) {
  const cs = CHUNKS[si]; let cur = null;
  for (const c of cs) if (lt >= c[0][1] - 0.05 && lt <= c[c.length - 1][2] + 0.35) cur = c;
  if (!cur) return;
  ctx.save(); ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.font = '900 64px Inter';
  const parts = cur.map(w => w[0].toUpperCase());
  const widths = parts.map(p => ctx.measureText(p + ' ').width);
  let total = widths.reduce((a, b) => a + b, 0);
  let scale = Math.min(1, 660 / total);
  ctx.font = `900 ${Math.floor(64 * scale)}px Inter`;
  const ws = parts.map(p => ctx.measureText(p + ' ').width); total = ws.reduce((a, b) => a + b, 0);
  let x = W / 2 - total / 2; const y = 905;
  const pop = 1 + 0.12 * (1 - seg(lt, cur[0][1], cur[0][1] + 0.12));
  ctx.translate(W / 2, y); ctx.scale(pop, pop); ctx.translate(-W / 2, -y);
  parts.forEach((p, i) => {
    const w = cur[i]; const active = lt >= w[1] - 0.03 && lt <= w[2] + 0.05;
    const cx = x + ws[i] / 2 - ctx.measureText(' ').width / 2;
    ctx.lineWidth = 12; ctx.lineJoin = 'round'; ctx.strokeStyle = '#000'; ctx.strokeText(p, cx, y);
    ctx.fillStyle = active ? '#ffe02e' : '#ffffff'; ctx.fillText(p, cx, y);
    x += ws[i];
  });
  ctx.restore();
}

function neonText(txt, x, y, size, color, glow) {
  ctx.font = `900 ${size}px Inter`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.shadowColor = glow; ctx.shadowBlur = 30; ctx.fillStyle = color;
  ctx.fillText(txt, x, y); ctx.shadowBlur = 12; ctx.fillText(txt, x, y); ctx.shadowBlur = 0;
}
function drawRuleCard(n, title, lt, t1, t2) {
  const a = seg(lt, t1, t1 + 0.25) * (1 - seg(lt, t2 - 0.3, t2)); if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a;
  ctx.fillStyle = 'rgba(10,0,25,0.72)'; ctx.fillRect(0, 170, W, 270);
  const jitter = Math.sin(lt * 50) > 0.9 ? 6 : 0;
  ctx.font = '900 80px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillStyle = '#00e5ff'; ctx.fillText(`ПРАВИЛО №${n}`, W / 2 + 4 + jitter, 252);
  ctx.fillStyle = '#ff2d95'; ctx.fillText(`ПРАВИЛО №${n}`, W / 2 - 4, 248);
  neonText(`ПРАВИЛО №${n}`, W / 2, 250, 80, '#ffffff', '#ff2d95');
  neonText(title, W / 2, 360, 52, '#fff4fb', '#ff2d95');
  ctx.restore();
}
function drawPhoneUI(mode, lt) {
  // крупный телефон с экраном
  const a = mode === 'nonet' ? seg(lt, 7.8, 8.1) * (1 - seg(lt, 10.8, 11.1)) : seg(lt, 1.7, 2.0);
  if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a;
  const pw = 420, ph = 680, px = (W - pw) / 2, py = 230 + (1 - a) * 60;
  ctx.fillStyle = '#0c0c0e'; roundRect(px, py, pw, ph, 46); ctx.fill();
  const sx = px + 14, sy = py + 14, sw = pw - 28, sh = ph - 28;
  const gr = ctx.createLinearGradient(sx, sy, sx + sw, sy + sh); gr.addColorStop(0, '#24135a'); gr.addColorStop(1, '#0a3f8f');
  ctx.fillStyle = gr; roundRect(sx, sy, sw, sh, 36); ctx.fill();
  ctx.fillStyle = '#000'; roundRect(px + pw / 2 - 50, sy + 10, 100, 26, 13); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.font = '700 22px Inter'; ctx.textAlign = 'left'; ctx.fillText('9:41', sx + 24, sy + 30);
  // сеть
  const bars = mode === 'nonet' ? 0 : 1;
  for (let i = 0; i < 4; i++) { ctx.fillStyle = i < bars ? '#fff' : 'rgba(255,255,255,0.25)'; ctx.fillRect(sx + sw - 120 + i * 9, sy + 32 - (i + 1) * 5, 6, (i + 1) * 5); }
  // батарея
  const lvl = mode === 'nonet' ? 0.14 : 0.01;
  ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.strokeRect(sx + sw - 70, sy + 14, 40, 18);
  ctx.fillStyle = '#ff3b30'; ctx.fillRect(sx + sw - 68, sy + 16, 36 * lvl + 2, 14);
  ctx.textAlign = 'center';
  if (mode === 'nonet') {
    ctx.fillStyle = '#fff'; ctx.font = '900 46px Inter'; ctx.fillText('Нет сети', W / 2, sy + 230);
    ctx.font = '600 24px Inter'; ctx.fillStyle = 'rgba(255,255,255,0.8)'; ctx.fillText('Поиск…', W / 2, sy + 272);
    ctx.fillStyle = '#ff3b30'; ctx.font = '900 92px Inter'; const pulse = 1 + 0.06 * Math.sin(lt * 9);
    ctx.save(); ctx.translate(W / 2, sy + 410); ctx.scale(pulse, pulse); ctx.fillText('14%', 0, 0); ctx.restore();
  } else {
    ctx.fillStyle = 'rgba(255,255,255,0.95)'; roundRect(sx + 18, sy + 180, sw - 36, 170, 26); ctx.fill();
    ctx.fillStyle = '#111'; ctx.font = '800 22px Inter'; ctx.fillText('Сеть найдена · 1986 → 2026', W / 2, sy + 228);
    const press = seg(lt, 5.4, 5.7);
    ctx.fillStyle = press > 0 ? '#1fbf5a' : '#2f6bff'; roundRect(sx + 40, sy + 260, sw - 80, 64, 32); ctx.fill();
    ctx.fillStyle = '#fff'; ctx.font = '900 21px Inter'; ctx.fillText('Нажмите, чтобы вернуться', W / 2, sy + 300);
    if (press > 0) { ctx.strokeStyle = `rgba(255,255,255,${1 - press})`; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(W / 2, sy + 292, 20 + press * 90, 0, 7); ctx.stroke(); }
    ctx.fillStyle = '#ff3b30'; ctx.font = '900 40px Inter'; ctx.fillText('1%', W / 2, sy + 470);
  }
  ctx.restore();
}
function roundRect(x, y, w, h, r) { ctx.beginPath(); ctx.roundRect(x, y, w, h, r); }

function drawStamp(txt, lt, t1) {
  const a = seg(lt, t1, t1 + 0.12); if (a <= 0) return;
  ctx.save(); ctx.translate(W / 2, 520); ctx.rotate(-0.12); const s = 1.8 - 0.8 * a; ctx.scale(s, s); ctx.globalAlpha = a;
  ctx.font = '900 96px Inter'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.lineWidth = 10; ctx.strokeStyle = '#000'; ctx.strokeText(txt, 0, 0); ctx.fillStyle = '#fff'; ctx.fillText(txt, 0, 0);
  ctx.strokeStyle = '#ff2a2a'; ctx.lineWidth = 16; ctx.beginPath(); ctx.moveTo(-230, 40); ctx.lineTo(230, -40); ctx.stroke();
  ctx.font = '900 34px Inter'; ctx.fillStyle = '#ff2a2a'; ctx.fillText('ЗАПРЕЩЕНО', 0, 90);
  ctx.restore();
}

const grain = (() => { const c = document.createElement('canvas'); c.width = 256; c.height = 256; const g = c.getContext('2d');
  const d = g.createImageData(256, 256); for (let i = 0; i < d.data.length; i += 4) { const v = Math.random() * 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = 22; }
  g.putImageData(d, 0, 0); return c; })();

function vhs(t, label) {
  ctx.save();
  ctx.fillStyle = 'rgba(0,0,0,0.12)'; for (let y = 0; y < H; y += 4) ctx.fillRect(0, y, W, 2);
  const ox = Math.floor((t * 937) % 256), oy = Math.floor((t * 571) % 256);
  ctx.translate(-ox, -oy); for (let x = 0; x < W + 256; x += 256) for (let y = 0; y < H + 256; y += 256) ctx.drawImage(grain, x, y);
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // полоса помех
  const by = ((t * 210) % (H + 200)) - 100; ctx.fillStyle = 'rgba(255,255,255,0.05)'; ctx.fillRect(0, by, W, 26);
  ctx.font = '700 30px "DejaVu Sans Mono"'; ctx.fillStyle = '#ffffff'; ctx.shadowColor = '#000'; ctx.shadowBlur = 6; ctx.textAlign = 'left';
  if (Math.floor(t * 1.5) % 2 === 0) ctx.fillText('▶ PLAY', 40, 1180);
  ctx.textAlign = 'right'; ctx.fillText(label, W - 40, 1180);
  ctx.restore();
}
function vignette(strength) {
  const gr = ctx.createRadialGradient(W / 2, H / 2, H * 0.25, W / 2, H / 2, H * 0.7);
  gr.addColorStop(0, 'rgba(0,0,0,0)'); gr.addColorStop(1, `rgba(0,0,0,${strength})`);
  ctx.fillStyle = gr; ctx.fillRect(0, 0, W, H);
}
function flash(a, color = '255,255,255') { if (a > 0) { ctx.fillStyle = `rgba(${color},${clamp(a)})`; ctx.fillRect(0, 0, W, H); } }

function drawHook(t) { // заголовок-крючок сверху в начале
  const a = 1 - seg(t, 5.2, 5.8); if (a <= 0) return;
  ctx.save(); ctx.globalAlpha = a; ctx.textAlign = 'center';
  ctx.fillStyle = '#ffe02e'; roundRect(70, 150, W - 140, 170, 22); ctx.fill();
  ctx.fillStyle = '#111'; ctx.font = '900 50px Inter';
  ctx.fillText('ПОПАЛ ИЗ 2026', W / 2, 220); ctx.fillText('В 1986 ГОД', W / 2, 285);
  ctx.restore();
}

// ---------- главный кадр ----------
function sceneIndex(t) { let i = 0; for (let k = 0; k < S.length; k++) if (t >= S[k] - 0.25) i = k; return i; }

window.renderFrame = (t) => {
  const si = sceneIndex(t); const which = si + 1; const lt = t - S[si];
  metro.g.visible = which === 1 || which === 7;
  yard.g.visible = which >= 2 && which <= 4;
  garage.g.visible = which === 5 || which === 6;
  if (metro.g.visible) { scene.background = new THREE.Color('#05070b'); scene.fog = null; metro.update(t, lt, which); }
  if (yard.g.visible) yard.update(t, lt, which);
  if (garage.g.visible) garage.update(t, lt, which);
  const [cp, ct] = camAt(CAMS[which], lt);
  camera.position.copy(cp);
  // лёгкое «ручное» покачивание камеры
  camera.position.x += Math.sin(t * 0.9) * 0.015; camera.position.y += Math.sin(t * 1.3) * 0.01;
  camera.lookAt(ct);
  camera.fov = which === 2 && lt > 3.6 && lt < 6.0 ? 40 : 50; camera.updateProjectionMatrix();
  renderer.render(scene, camera);

  ctx.setTransform(1, 0, 0, 1, 0, 0);
  // лёгкая хроматическая аберрация в 80-х
  const retro = which >= 2 && which <= 6;
  ctx.drawImage(renderer.domElement, 0, 0);
  if (retro) {
    ctx.globalAlpha = 0.18; ctx.globalCompositeOperation = 'screen';
    ctx.drawImage(renderer.domElement, 3, 0); ctx.globalCompositeOperation = 'source-over'; ctx.globalAlpha = 1;
    ctx.fillStyle = 'rgba(255,170,90,0.06)'; ctx.fillRect(0, 0, W, H);
  }
  vignette(which === 5 ? 0.75 : 0.45);
  if (retro) vhs(t, which === 4 ? 'ВЕЧЕР  1986' : which === 6 ? 'УТРО  1986' : 'ДЕК 11 1986');
  else { ctx.font = '700 28px "DejaVu Sans Mono"'; ctx.textAlign = 'right'; ctx.fillStyle = 'rgba(255,255,255,0.85)'; ctx.fillText('2026', W - 40, 1180); }

  if (which === 1) drawHook(lt + 0.5);
  if (which === 2) { drawPhoneUI('nonet', lt); if (lt > 11.2) { const a = seg(lt, 11.2, 11.6); ctx.save(); ctx.globalAlpha = a;
    ctx.fillStyle = 'rgba(10,0,25,0.72)'; ctx.fillRect(0, 220, W, 250); neonText('3 ПРАВИЛА', W / 2, 300, 96, '#fff', '#ff2d95'); neonText('ВЫЖИВАНИЯ', W / 2, 400, 78, '#bff8ff', '#00e5ff'); ctx.restore(); } }
  if (which === 3) { drawRuleCard(1, 'НЕ СВЕТИ БУДУЩИМ', lt, 0, 3.0); drawStamp('«КРИНЖ»', lt, 10.25); }
  if (which === 4) drawRuleCard(2, 'НАЙДИ СВОИХ', lt, 0, 2.9);
  if (which === 5) drawRuleCard(3, 'НИЧЕГО НЕ МЕНЯЙ', lt, 0.1, 3.0);
  if (which === 6) drawPhoneUI('back', lt);

  drawSubs(si, lt);

  // вспышки-переходы (конец = начало → бесшовный повтор)
  const T = window.TOTAL;
  flash(1 - seg(t, 0, 0.45));                                   // старт из белого
  flash(seg(t, S[1] - 0.45, S[1] - 0.05) * (1 - seg(t, S[1] + 0.05, S[1] + 0.6)));
  flash(seg(t, S[6] - 0.8, S[6] - 0.05) * (1 - seg(t, S[6] + 0.05, S[6] + 0.7)));
  flash(seg(t, T - 0.75, T));                                    // финал уходит в белый
  // короткие склейки между сценами 80-х
  for (const k of [2, 3, 4, 5]) flash(0.85 * (1 - seg(t, S[k] - 0.25, S[k] + 0.2)) * seg(t, S[k] - 0.3, S[k] - 0.25), '0,0,0');
};

window.ready = true;

// ---------- аватарка (квадрат) ----------
window.renderAvatar = (o = {}) => {
  const SZ = 1080;
  const cp = o.cam || [0.8, 1.5, 1.4], ct = o.target || [-0.6, 1.75, -1];
  metro.g.visible = false; garage.g.visible = false; yard.g.visible = true;
  yard.update(o.t ?? 3.0, o.lt ?? 2.7, o.which ?? 2);
  renderer.setSize(SZ, SZ, false);
  camera.aspect = 1; camera.fov = o.fov || 45; camera.position.set(...cp); camera.lookAt(...ct); camera.updateProjectionMatrix();
  const fill = new THREE.PointLight('#ffe2c8', 4, 6, 1.2); fill.position.set(cp[0], cp[1] + 0.3, cp[2]); scene.add(fill);
  if (o.headY !== undefined) yard.maxHead(o.headY, o.headX || 0);
  renderer.render(scene, camera); scene.remove(fill);
  const c = document.createElement('canvas'); c.width = c.height = SZ; const g = c.getContext('2d');
  g.drawImage(renderer.domElement, 0, 0);
  // лёгкий тёплый тон и сканлайны
  g.fillStyle = 'rgba(255,140,80,0.08)'; g.fillRect(0, 0, SZ, SZ);
  g.fillStyle = 'rgba(0,0,0,0.10)'; for (let y = 0; y < SZ; y += 6) g.fillRect(0, y, SZ, 3);
  const vg = g.createRadialGradient(SZ / 2, SZ / 2, SZ * 0.3, SZ / 2, SZ / 2, SZ * 0.62);
  vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, 'rgba(10,0,25,0.75)'); g.fillStyle = vg; g.fillRect(0, 0, SZ, SZ);
  // неоновая надпись «1986» внизу — внутри круга
  const txt = o.text ?? '1986', y = o.textY || 830;
  g.font = `900 ${o.textSize || 230}px Inter`; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#00e5ff'; g.fillText(txt, SZ / 2 + 8, y + 6);
  g.fillStyle = '#ff2d95'; g.fillText(txt, SZ / 2 - 8, y - 6);
  g.shadowColor = '#ff2d95'; g.shadowBlur = 40; g.fillStyle = '#fff'; g.fillText(txt, SZ / 2, y);
  g.shadowBlur = 0; g.lineWidth = 6; g.strokeStyle = 'rgba(40,0,40,0.6)'; g.strokeText(txt, SZ / 2, y); g.fillText(txt, SZ / 2, y);
  renderer.setSize(W, H, false); camera.aspect = W / H; camera.updateProjectionMatrix();
  return c.toDataURL('image/png').split(',')[1];
};
