// Рендер: node render.js [preview t1,t2,...] | node render.js video [fps] [part] [parts]
const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn } = require('child_process');
const { chromium } = require('playwright');

const ROOT = __dirname;
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.mp3': 'audio/mpeg' };

function serve() {
  return new Promise(res => {
    const srv = http.createServer((req, rsp) => {
      const p = path.join(ROOT, decodeURIComponent(req.url.split('?')[0]));
      if (!p.startsWith(ROOT) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { rsp.writeHead(404); return rsp.end(); }
      rsp.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' });
      fs.createReadStream(p).pipe(rsp);
    }).listen(0, () => res(srv));
  });
}

async function openPage(port) {
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage({ viewport: { width: 720, height: 1280 } });
  page.on('console', m => { if (m.type() === 'error') console.error('PAGE:', m.text()); });
  page.on('pageerror', e => console.error('PAGEERR:', e.message));
  await page.goto(`http://localhost:${port}/index.html`);
  await page.waitForFunction(() => window.ready === true, null, { timeout: 60000 });
  await page.evaluate(() => document.fonts.ready);
  return { browser, page };
}

const grab = (page, t) => page.evaluate(t => {
  window.renderFrame(t);
  return document.getElementById('out').toDataURL('image/jpeg', 0.92).split(',')[1];
}, t);

(async () => {
  const mode = process.argv[2] || 'preview';
  const srv = await serve();
  const { browser, page } = await openPage(srv.address().port);
  const total = await page.evaluate(() => window.TOTAL);
  console.log('TOTAL', total.toFixed(2), 'starts', await page.evaluate(() => window.VO.map(s => s.start.toFixed(2)).join(' ')));

  if (mode === 'preview') {
    const ts = (process.argv[3] || '2,10,20').split(',').map(Number);
    fs.mkdirSync(path.join(ROOT, 'preview'), { recursive: true });
    for (const t of ts) {
      const b64 = await grab(page, t);
      fs.writeFileSync(path.join(ROOT, 'preview', `f_${t.toFixed(2)}.jpg`), Buffer.from(b64, 'base64'));
    }
  } else {
    const fps = Number(process.argv[3] || 30), part = Number(process.argv[4] || 0), parts = Number(process.argv[5] || 1);
    const N = Math.ceil(total * fps), a = Math.floor(N * part / parts), b = Math.floor(N * (part + 1) / parts);
    const outFile = path.join(ROOT, 'build', `part${part}.mp4`);
    fs.mkdirSync(path.dirname(outFile), { recursive: true });
    const ff = spawn('ffmpeg', ['-y', '-loglevel', 'error', '-f', 'image2pipe', '-framerate', String(fps), '-c:v', 'mjpeg', '-i', '-',
      '-vf', 'scale=1080:1920:flags=lanczos', '-c:v', 'libx264', '-preset', 'medium', '-crf', '19', '-pix_fmt', 'yuv420p', outFile], { stdio: ['pipe', 'inherit', 'inherit'] });
    const t0 = Date.now();
    for (let f = a; f < b; f++) {
      const buf = Buffer.from(await grab(page, f / fps), 'base64');
      if (!ff.stdin.write(buf)) await new Promise(r => ff.stdin.once('drain', r));
      if ((f - a) % 100 === 0) console.log(`part ${part}: ${f - a}/${b - a}  ${((Date.now() - t0) / 1000).toFixed(0)}s`);
    }
    ff.stdin.end(); await new Promise(r => ff.on('close', r));
    console.log('done', outFile);
  }
  await browser.close(); srv.close();
})();
