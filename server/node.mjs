// 普通服务器版本：同一个进程既提供游戏网页，也跑联机房间。没有任何依赖，Node 22 以上：
//   node server/node.mjs --port 8080                                   本机试玩
//   node server/node.mjs --port 8080 --data data                       本机试玩，带家园（存档写在 data 目录）
//   node server/node.mjs --port 443 --cert 证书.pem --key 私钥.pem       对外提供（https 与 wss 同一个端口）
// --data 目录：家园存档放哪里。没有给、或者目录写不进去时，家园关闭，对战照常。
// 加上 --http 80 --acme 目录：80 端口负责证书验证，并把网页访问转到 https；证书还没有时先等着。安装脚本见 server/install.sh
import http from 'node:http';
import https from 'node:https';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { Room } from './room.js';
import { Hub } from './hub.js';
import { Home } from './home.js';
import { Store } from './store.js';
import { HOME_V } from '../js/data/furniture.js';
import { validCode, CODE_CHARS, CODE_LEN } from '../js/net/proto.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..'), PUBLIC = ['index.html', 'manifest.webmanifest', 'manifest.en.webmanifest', 'css', 'js', 'assets', 'icons', 'vendor'];
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.json': 'application/json', '.webmanifest': 'application/manifest+json', '.png': 'image/png', '.jpg': 'image/jpeg', '.webp': 'image/webp', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.bin': 'application/octet-stream', '.ktx2': 'image/ktx2', '.wasm': 'application/wasm' };
const MAX_ROOMS = 40, MAX_LOBBY = 600, MAX_FRAME = 4096, TEXT = /^(text\/|application\/(json|manifest)|image\/svg)/;

const MAX_BODY = 16384, YEAR = 34560000;   // 浏览器最多让 cookie 留 400 天，每次来都会续上
/** 打开存档；不成功就返回 null，家园关闭 */
async function openHome(dir) { if (!dir) return null; try { return new Home({ store: await Store.open(path.resolve(dir)) }); } catch (e) { console.error('家园没有开启：存档目录不能用', e.message); return null; } }

export async function serve({ port = 8080, cert = '', key = '', files = true, data = '' } = {}) {
  const rooms = new Map(), now = () => performance.now(), zipped = new Map(), home = await openHome(data);
  const done = (list) => home?.matchDone(list.map((x) => ({ ...x, uid: x.conn.uid })));
  const newCode = () => { let c; do c = [...crypto.randomBytes(CODE_LEN)].map((v) => CODE_CHARS[v % CODE_CHARS.length]).join(''); while (rooms.has(c)); return c; };
  const hub = new Hub({ rooms, make: (mode) => { if (rooms.size >= MAX_ROOMS) return null; const r = new Room({ code: newCode(), open: mode, done }); rooms.set(r.code, r); return r; } });
  /** 文字类文件压缩后再发，首次打开更快；同一版本只压一次 */
  const zip = (k, b) => { let z = zipped.get(k); if (!z) { if (zipped.size > 400) zipped.clear(); zipped.set(k, z = zlib.gzipSync(b)); } return z; };
  // ---------- 家园接口：POST /api/操作，JSON 进 JSON 出；凭证在 HttpOnly 的 cookie 里 ----------
  const token = (req) => /(?:^|;\s*)snowhome=([\w-]{43})(?:;|$)/.exec(String(req.headers.cookie || ''))?.[1] || '', same = (req) => { try { return new URL(String(req.headers.origin)).host === req.headers.host; } catch { return false; } };
  const reply = (res, status, body, tk = '') => { const b = Buffer.from(JSON.stringify(body)); res.writeHead(status, { 'content-type': 'application/json', 'content-length': b.length, 'cache-control': 'no-store', 'x-content-type-options': 'nosniff', ...(tk && { 'set-cookie': `snowhome=${tk}; Path=/; Max-Age=${YEAR}; HttpOnly; SameSite=Strict${cert ? '; Secure' : ''}` }) }); res.end(b); };
  const api = (req, res, verb) => {
    if (!home) { req.resume(); reply(res, 200, { ok: false, why: 'off' }); return; } const tk = token(req), r = home.who(tk), ip = req.socket.remoteAddress || '';
    if (req.method === 'GET' && verb === 'me') { if (!home.limit.take('ip' + ip, 120, 60, Date.now())) { reply(res, 429, { ok: false, why: 'slow' }); return; } reply(res, 200, { ok: true, me: r ? home.me(r) : null, now: Date.now(), v: HOME_V }, r ? tk : ''); return; }
    if (req.method !== 'POST' || !same(req) || !/^application\/json\b/.test(String(req.headers['content-type']))) { req.resume(); reply(res, 403, { ok: false, why: 'bad' }); return; }
    const parts = []; let n = 0; req.on('error', () => {}); req.on('data', (d) => { if ((n += d.length) > MAX_BODY) { req.destroy(); return; } parts.push(d); });
    req.on('end', async () => { let d; try { d = JSON.parse(Buffer.concat(parts).toString('utf8') || '{}'); } catch { reply(res, 400, { ok: false, why: 'bad' }); return; } try { const o = await home.call(verb, d, r, ip); reply(res, o.status, { ...o.body, now: Date.now() }, o.token); } catch (e) { console.error('家园出错', verb, e); reply(res, 500, { ok: false, why: 'bad' }); } });
  };
  const page = (req, res) => {
    const verb = /^\/api\/([a-z]{2,12})$/.exec(req.url || '')?.[1]; if (verb) { api(req, res, verb); return; }
    let p; try { p = decodeURIComponent(new URL(req.url, 'http://x').pathname); } catch { res.writeHead(400).end(); return; } if (p === '/') p = '/index.html'; const f = path.normalize(path.join(ROOT, p)), top = path.relative(ROOT, f).split(path.sep)[0];
    if (!files || !PUBLIC.includes(top) || !f.startsWith(ROOT + path.sep) || !/^(GET|HEAD)$/.test(req.method)) { res.writeHead(404).end(); return; }
    fs.stat(f, (e, s) => {
      if (e || !s.isFile()) { res.writeHead(404).end(); return; } const type = MIME[path.extname(f)] || 'application/octet-stream', tag = `"${s.size}-${Math.floor(s.mtimeMs)}"`; const head = { 'content-type': type, etag: tag, 'cache-control': req.url.includes('?v=') ? 'public, max-age=31536000, immutable' : 'no-cache' };
      if (req.headers['if-none-match'] === tag) { res.writeHead(304, head).end(); return; }
      const gz = TEXT.test(type) && /\bgzip\b/.test(String(req.headers['accept-encoding'])); if (TEXT.test(type)) head.vary = 'accept-encoding';
      if (top === 'index.html' || gz) { let b; try { b = fs.readFileSync(f); } catch { res.writeHead(404).end(); return; } if (top === 'index.html') b = Buffer.from(b.toString('utf8').replace('<meta name="viewport"', '<meta name="online" content="self">\n<meta name="viewport"')); if (gz) { b = zip(f + tag, b); head['content-encoding'] = 'gzip'; } res.writeHead(200, { ...head, 'content-length': b.length }); res.end(req.method === 'HEAD' ? undefined : b); return; }   // 告诉网页：联机服务器就是这里
      res.writeHead(200, { ...head, 'content-length': s.size }); if (req.method === 'HEAD') res.end(); else fs.createReadStream(f).on('error', () => res.destroy()).pipe(res);
    });
  };
  const server = cert ? https.createServer({ cert: fs.readFileSync(cert), key: fs.readFileSync(key) }, page) : http.createServer(page);
  if (cert) fs.watchFile(cert, { interval: 60000 }, () => { try { /** @type {any} */ (server).setSecureContext({ cert: fs.readFileSync(cert), key: fs.readFileSync(key) }); } catch (e) { console.error('换证书失败', e.message); } });   // 证书续期后不用重启

  server.on('upgrade', (req, sock) => {
    let at = ''; try { at = new URL(req.url, 'http://x').pathname; } catch { /* 按无效地址处理 */ } sock.on('error', () => {});
    const house = at === '/home', me = home && same(req) ? home.who(token(req)) : null; if (house && (!me || !req.headers['sec-websocket-key'])) { sock.end(`HTTP/1.1 ${me ? 400 : 403} No\r\n\r\n`); return; }
    const lobby = at === '/lobby', code = /^\/room\/([0-9A-Z]+)$/.exec(at)?.[1] || '', k = req.headers['sec-websocket-key']; if (!(lobby || house || validCode(code)) || !k) { sock.end('HTTP/1.1 400 Bad Request\r\n\r\n'); return; }
    if ((lobby && hub.conns.size >= MAX_LOBBY) || (house && home.conns.size >= MAX_LOBBY)) { sock.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; }
    let r = house ? home : lobby ? hub : rooms.get(code); if (!r) { if (rooms.size >= MAX_ROOMS) { sock.end('HTTP/1.1 503 Service Unavailable\r\n\r\n'); return; } rooms.set(code, r = new Room({ code, done })); }
    sock.write(`HTTP/1.1 101 Switching Protocols\r\nUpgrade: websocket\r\nConnection: Upgrade\r\nSec-WebSocket-Accept: ${crypto.createHash('sha1').update(k + '258EAFA5-E914-47DA-95CA-C5AB0DC85B11').digest('base64')}\r\n\r\n`); socket(sock, r, me);
  });
  /** 最小的 WebSocket 服务端：收发文本与二进制，处理分片、心跳和关闭 */
  function socket(sock, room, me) {
    sock.setNoDelay(true); sock.setTimeout(45000, () => sock.destroy()); let buf = Buffer.alloc(0), parts = [], kind = 0, over = false;
    const put = (op, d) => { if (over || sock.destroyed) return; if (sock.writableLength > 1 << 20) { sock.destroy(); return; } const n = d.length, hd = n < 126 ? Buffer.from([128 | op, n]) : n < 65536 ? Buffer.from([128 | op, 126, n >> 8, n & 255]) : null; if (!hd) return; sock.write(Buffer.concat([hd, d])); };
    const conn = { member: null, uid: me?.u || '', send: (d) => put(typeof d === 'string' ? 1 : 2, Buffer.from(d)), close: (c, why = '') => { const b = Buffer.alloc(2 + Buffer.byteLength(why)); b.writeUInt16BE(c); b.write(why, 2); put(8, b); over = true; sock.end(); } };
    const end = () => { if (conn.gone) return; conn.gone = true; over = true; room.gone(conn, now()); };
    if (room === home) home.join(conn, me);
    sock.on('data', (d) => {
      buf = buf.length ? Buffer.concat([buf, d]) : d;
      while (buf.length >= 2) {
        const op = buf[0] & 15, fin = buf[0] & 128; let n = buf[1] & 127, o = 2; if (!(buf[1] & 128)) { sock.destroy(); return; } if (n === 126) { if (buf.length < 4) return; n = buf.readUInt16BE(2); o = 4; } else if (n === 127) { sock.destroy(); return; } if (n > MAX_FRAME) { sock.destroy(); return; } if (buf.length < o + 4 + n) return;
        const mask = buf.subarray(o, o + 4), body = Buffer.from(buf.subarray(o + 4, o + 4 + n)); for (let i = 0; i < n; i++) body[i] ^= mask[i & 3]; buf = buf.subarray(o + 4 + n);
        if (op === 8) { put(8, body.subarray(0, 2)); sock.end(); end(); return; } if (op === 9) { put(10, body); continue; } if (op === 10) continue; if (op) { kind = op; parts = []; } parts.push(body); if (parts.length > 8) { sock.destroy(); return; } if (!fin) continue;
        const all = parts.length > 1 ? Buffer.concat(parts) : parts[0]; parts = []; try { room.message(conn, kind === 1 ? all.toString('utf8') : all.buffer.slice(all.byteOffset, all.byteOffset + all.length), now()); } catch (e) { console.error('消息出错', e); }
      }
    });
    sock.on('error', () => {}); sock.on('close', end);
  }
  const timer = setInterval(() => { const t = now(); for (const [c, r] of rooms) { try { r.advance(t); } catch (e) { console.error('对局出错', c, e); r.stop(); r.tell(); } } }, 8), sweep = setInterval(() => { for (const [c, r] of rooms) if (!r.online.length && !r.made) rooms.delete(c); }, 5000), news = setInterval(() => hub.tick(now()), 500), folk = home && setInterval(() => home.tick(), 120);
  return new Promise((ok) => server.listen(port, () => ok({ server, rooms, hub, home, busy: () => [...rooms.values()].filter((r) => r.online.length).length + (home?.busy() || 0), port: /** @type {any} */ (server.address()).port, close: () => { clearInterval(timer); clearInterval(folk); clearInterval(sweep); clearInterval(news); server.close(); server.closeAllConnections?.(); if (cert) fs.unwatchFile(cert); return home?.store.close(); } })));
}

/** 80 端口：证书验证文件、转到 https；本机可以问一句现在有没有人在玩（自动更新时用） */
export function helper({ port = 80, acme = '', busy = () => 0 }) {
  const h = http.createServer((req, res) => {
    const t = /^\/\.well-known\/acme-challenge\/([\w-]+)$/.exec(req.url || '')?.[1]; if (t && acme) { fs.readFile(path.join(acme, '.well-known/acme-challenge', t), (e, b) => { if (e) res.writeHead(404).end(); else res.writeHead(200, { 'content-type': 'text/plain' }).end(b); }); return; }
    if (req.url === '/busy' && /^(::ffff:)?127\.|^::1$/.test(req.socket.remoteAddress || '')) { res.writeHead(200, { 'content-type': 'text/plain' }).end(String(busy())); return; }
    const host = String(req.headers.host || '').replace(/:\d+$/, ''); if (!/^[\w.-]+$/.test(host) || !/^\/[^\s\\]*$/.test(req.url || '')) { res.writeHead(400).end(); return; } res.writeHead(302, { location: `https://${host}${req.url}`, 'cache-control': 'no-store' }).end();
  });
  return new Promise((ok, no) => { h.on('error', no); h.listen(port, () => ok(h)); });
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const A = process.argv, a = (k, d) => (A.includes('--' + k) ? A[A.indexOf('--' + k) + 1] : d), cert = a('cert', ''); let s = null;
  if (a('http', '')) { await helper({ port: +a('http'), acme: a('acme', ''), busy: () => s?.busy() || 0 }); if (cert && !fs.existsSync(cert)) console.log('等待证书…'); while (cert && !fs.existsSync(cert)) await new Promise((r) => setTimeout(r, 1000)); }
  s = await serve({ port: +a('port', process.env.PORT || 8080), cert, key: a('key', ''), data: a('data', '') }); console.log(`联机服务器已启动，端口 ${s.port}${s.home ? `，家园已开启（${s.home.recs.size} 个账号）` : '，家园未开启'}`);
  for (const g of ['SIGTERM', 'SIGINT']) process.once(g, () => { Promise.race([s.home?.store.close(), new Promise((r) => setTimeout(r, 4000))]).finally(() => process.exit(0)); });   // 等存档写完再退出
}
