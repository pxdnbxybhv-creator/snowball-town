// 截图与自动化检查。用法：
//   node tools/shot.mjs 输出.png "start=ffa&auto&skip=20&seed=3" [宽x高=960x600] [等待帧数=4]
//   node tools/shot.mjs --batch 列表.json     // [{out,q,size,frames,wait,eval,touch,scale}]
// q 里的参数：start=ffa|team  auto(AI 代打)  skip=秒(快进)  seed  freeze(停住模拟)  ui=0(隐藏界面)
//   cam=x,y,z,tx,ty,tz(固定机位)  q=high|medium|low(画质)  diff=easy|normal|hard  stay(结束不跳结算)
// eval 是在页面里执行的异步函数体，返回值会打印；window.__game 可访问全部模块。
// 自带并发锁（最多 2 个浏览器），多个负责人可同时调用，会自动排队。
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.mjs': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.glb': 'model/gltf-binary', '.bin': 'application/octet-stream', '.webmanifest': 'application/manifest+json' };
export function serve(port = 0) {
  const s = http.createServer((req, res) => {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname); if (p.endsWith('/')) p += 'index.html';
    const f = path.join(ROOT, p);
    if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': MIME[path.extname(f)] || 'application/octet-stream', 'cache-control': 'no-store' }); fs.createReadStream(f).pipe(res);
  });
  return new Promise((r) => s.listen(port, '127.0.0.1', () => r(s)));
}
async function lock(n = 2) {
  for (;;) {
    for (let i = 0; i < n; i++) {
      const f = path.join(os.tmpdir(), `snowtown-shot-${i}.lock`);
      try { fs.writeFileSync(f, String(process.pid), { flag: 'wx' }); process.on('exit', () => { try { fs.unlinkSync(f); } catch {} }); return; } catch {
        try { const pid = +fs.readFileSync(f, 'utf8'); try { process.kill(pid, 0); } catch { fs.unlinkSync(f); } } catch {}
      }
    }
    await new Promise((r) => setTimeout(r, 500));
  }
}
async function main() {
  const a = process.argv.slice(2); if (!a.length) { console.log('用法见文件头'); return; }
  const jobs = a[0] === '--batch' ? JSON.parse(fs.readFileSync(a[1], 'utf8')) : [{ out: a[0], q: a[1] || '', size: a[2], frames: +(a[3] || 4) }];
  await lock(); for (const s of ['SIGINT', 'SIGTERM']) process.on(s, () => process.exit(1));
  const { chromium } = createRequire(import.meta.url)('playwright');
  const srv = await serve(), port = srv.address().port;
  const br = await chromium.launch({ args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist', '--mute-audio'] });
  let bad = 0;
  for (const j of jobs) {
    const [w, h] = (j.size || '960x600').split('x').map(Number);
    const ctx = await br.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: j.scale || 1, hasTouch: !!j.touch, isMobile: !!j.touch });
    const pg = await ctx.newPage(), t0 = Date.now();
    pg.on('console', (m) => { if (['error', 'warning'].includes(m.type()) && !/GPU stall|swiftshader|Automatic fallback/i.test(m.text())) { console.log(`[${m.type()}]`, m.text().slice(0, 600)); if (m.type() === 'error') bad++; } });
    pg.on('pageerror', (e) => { console.log('[pageerror]', e.stack || e.message); bad++; });
    pg.on('response', (r) => { if (r.status() >= 400 && !/favicon/.test(r.url())) { console.log('[http]', r.status(), r.url()); bad++; } });
    try {
      await pg.goto(`http://127.0.0.1:${port}/${j.page || 'index.html'}?dbg=1&${j.q || ''}`);
      await pg.waitForFunction(() => window.__ready || document.querySelector('.fatal'), null, { timeout: 180000 });
      const f0 = await pg.evaluate(() => window.__game?.frames || 0);
      await pg.waitForFunction((n) => !window.__game || (window.__game.frames || 0) >= n, f0 + (j.frames ?? 4), { timeout: 180000 });
      if (j.eval) { const r = await pg.evaluate(`(async()=>{${j.eval}})()`); if (r !== undefined) console.log('=>', typeof r === 'string' ? r : JSON.stringify(r)); }
      if (j.wait) await pg.waitForTimeout(j.wait);
      if (j.out) { fs.mkdirSync(path.dirname(path.resolve(j.out)), { recursive: true }); await pg.screenshot({ path: j.out, timeout: 120000 }); }
      const info = await pg.evaluate(() => { const g = window.__game, i = g?.stage?.renderer?.info; return i ? `calls=${i.render.calls} tris=${i.render.triangles} geo=${i.memory.geometries} tex=${i.memory.textures}` : ''; });
      console.log(`${j.out || '(无图)'} ${((Date.now() - t0) / 1000).toFixed(1)}s ${info}`);
    } catch (e) { console.log('[fail]', j.out, e.message.slice(0, 400)); bad++; }
    await ctx.close();
  }
  await br.close(); srv.close(); process.exit(bad ? 1 : 0);
}
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
