// Синтвейв-подложка и звуковые эффекты, синтезированные кодом. Пишет build/music.wav и build/sfx.wav
const fs = require('fs');
const path = require('path');
global.window = {};
require('./data.js');
const VO = window.VO, TOTAL = window.TOTAL, S = VO.map(s => s.start);

const SR = 44100, N = Math.ceil(TOTAL * SR);
const mus = new Float32Array(N), sfx = new Float32Array(N);
const midi = m => 440 * Math.pow(2, (m - 69) / 12);
let seed = 1; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647 * 2 - 1;

// --- музыка: 100 BPM, Am – F – C – G ---
const BPM = 100, beat = 60 / BPM, bar = beat * 4;
const chords = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
function addTone(buf, t0, dur, f, amp, shape, att = 0.005, rel = 0.1, cutoff = 1) {
  const i0 = Math.floor(t0 * SR), n = Math.floor((dur + rel) * SR); let ph = 0, lp = 0;
  for (let i = 0; i < n && i0 + i < N; i++) {
    const t = i / SR; ph += f / SR; ph -= Math.floor(ph);
    let v = shape === 'saw' ? 2 * ph - 1 : shape === 'sq' ? (ph < 0.5 ? 1 : -1) : Math.sin(2 * Math.PI * ph);
    lp += cutoff * (v - lp); v = lp;
    const env = Math.min(1, t / att) * (t < dur ? 1 : Math.max(0, 1 - (t - dur) / rel));
    buf[i0 + i] += v * amp * env;
  }
}
for (let b = 0; b * bar < TOTAL; b++) {
  const ch = chords[b % 4], t0 = b * bar;
  // пэд
  for (const n of ch) for (const d of [-0.08, 0.08]) addTone(mus, t0, bar, midi(n) * Math.pow(2, d / 12), 0.035, 'saw', 0.4, 0.5, 0.06);
  // бас восьмыми
  for (let k = 0; k < 8; k++) addTone(mus, t0 + k * beat / 2, beat / 2 * 0.8, midi(ch[0] - 24), 0.16, 'saw', 0.005, 0.03, 0.12);
  // арпеджио шестнадцатыми
  for (let k = 0; k < 16; k++) {
    const n = ch[[0, 1, 2, 1][k % 4]] + 12 * (k % 8 < 4 ? 1 : 2) - 12;
    addTone(mus, t0 + k * beat / 4, beat / 4 * 0.5, midi(n), 0.05, 'sq', 0.002, 0.08, 0.25);
  }
  // ударные: бочка 1 и 3, малый 2 и 4
  for (let k = 0; k < 4; k++) {
    const tt = t0 + k * beat, i0 = Math.floor(tt * SR);
    if (k % 2 === 0) { let ph = 0; for (let i = 0; i < SR * 0.3 && i0 + i < N; i++) { const t = i / SR; ph += (50 + 120 * Math.exp(-t * 30)) / SR; mus[i0 + i] += Math.sin(2 * Math.PI * ph) * Math.exp(-t * 9) * 0.35; } }
    else { for (let i = 0; i < SR * 0.25 && i0 + i < N; i++) { const t = i / SR; mus[i0 + i] += rnd() * Math.exp(-t * 18) * 0.12 + Math.sin(2 * Math.PI * 190 * t) * Math.exp(-t * 25) * 0.1; } }
    // хэт
    for (const h of [0, 0.5]) { const j0 = Math.floor((tt + h * beat) * SR); let prev = 0; for (let i = 0; i < SR * 0.05 && j0 + i < N; i++) { const r = rnd(); mus[j0 + i] += (r - prev) * Math.exp(-i / SR * 70) * 0.04; prev = r; } }
  }
}

// --- эффекты ---
function whoosh(tEnd, dur = 0.9, amp = 0.5) {
  const i0 = Math.floor((tEnd - dur) * SR); let lp = 0;
  for (let i = 0; i < dur * SR; i++) { const k = i / (dur * SR); if (i0 + i < 0 || i0 + i >= N) continue;
    lp += (0.02 + 0.5 * k * k) * (rnd() - lp); sfx[i0 + i] += lp * amp * k * k * 2.2; }
}
function impact(t0, amp = 0.7) {
  const i0 = Math.floor(t0 * SR); let ph = 0;
  for (let i = 0; i < SR * 1.2 && i0 + i < N; i++) { const t = i / SR; ph += (35 + 90 * Math.exp(-t * 6)) / SR;
    sfx[i0 + i] += (Math.sin(2 * Math.PI * ph) * 0.9 + rnd() * 0.25 * Math.exp(-t * 12)) * Math.exp(-t * 3) * amp; }
}
function zap(t0, amp = 0.25) { // VHS-«щелчок» на карточках правил
  const i0 = Math.floor(t0 * SR);
  for (let i = 0; i < SR * 0.35 && i0 + i < N; i++) { const t = i / SR;
    sfx[i0 + i] += (Math.sign(Math.sin(2 * Math.PI * (900 - 1800 * t) * t)) * 0.4 + rnd() * 0.6) * Math.exp(-t * 10) * amp; }
}
function buzz(t0, dur) { // вибрация телефона
  const i0 = Math.floor(t0 * SR);
  for (let i = 0; i < dur * SR && i0 + i < N; i++) { const t = i / SR; const on = (t % 0.7) < 0.4 ? 1 : 0;
    sfx[i0 + i] += Math.sin(2 * Math.PI * 160 * t) * (0.6 + 0.4 * Math.sin(2 * Math.PI * 23 * t)) * on * 0.18; }
}
function click(t0) { const i0 = Math.floor(t0 * SR); for (let i = 0; i < SR * 0.06 && i0 + i < N; i++) sfx[i0 + i] += Math.sin(2 * Math.PI * 1800 * i / SR) * Math.exp(-i / SR * 80) * 0.3; }

impact(0.02);                                // старт ролика (продолжение финальной вспышки)
whoosh(S[1]); impact(S[1]);                  // метро → 1986
whoosh(S[6]); impact(S[6]);                  // 1986 → метро
whoosh(TOTAL, 0.9, 0.6);                     // финал → в начало
for (const k of [2, 3, 4]) zap(S[k] + 0.02);
buzz(S[5], 2.2); click(S[5] + 5.45);

function writeWav(file, data, gain) {
  const b = Buffer.alloc(44 + data.length * 2);
  b.write('RIFF', 0); b.writeUInt32LE(36 + data.length * 2, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16);
  b.writeUInt16LE(1, 20); b.writeUInt16LE(1, 22); b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 2, 28); b.writeUInt16LE(2, 32); b.writeUInt16LE(16, 34);
  b.write('data', 36); b.writeUInt32LE(data.length * 2, 40);
  for (let i = 0; i < data.length; i++) b.writeInt16LE(Math.round(Math.max(-1, Math.min(1, data[i] * gain)) * 32767), 44 + i * 2);
  fs.writeFileSync(file, b);
}
fs.mkdirSync(path.join(__dirname, 'build'), { recursive: true });
writeWav(path.join(__dirname, 'build/music.wav'), mus, 0.9);
writeWav(path.join(__dirname, 'build/sfx.wav'), sfx, 0.9);
console.log('TOTAL', TOTAL.toFixed(3), 'starts', S.map(x => x.toFixed(3)).join(' '));
