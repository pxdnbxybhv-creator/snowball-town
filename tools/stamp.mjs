// 发布前运行：给全部模块打上内容版本号，写进 index.html 的 importmap，
// 避免浏览器缓存造成新旧文件混用。用法：node tools/stamp.mjs
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const walk = (d) => fs.readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(path.join(d, e.name)) : [path.join(d, e.name)]));
const hash = (b) => crypto.createHash('sha1').update(b).digest('hex').slice(0, 8);
const rel = (f) => path.relative(ROOT, f).split(path.sep).join('/');

// 联机版本号：规则、数值、地图或协议变了就变，服务器会请旧页面刷新（js/net/version.js）
const SIM = [...walk(path.join(ROOT, 'js/sim')).sort(), ...['js/config.js', 'js/core/util.js', 'js/map/layout.js', 'js/data/siege.js', 'js/data/skins.js', 'js/data/outfits.js', 'js/net/proto.js'].map((f) => path.join(ROOT, f))];
fs.writeFileSync(path.join(ROOT, 'js/net/version.js'), `// 由 tools/stamp.mjs 生成\nexport const SIM_V = '${hash(SIM.map((f) => hash(fs.readFileSync(f))).join(''))}';\n`);

const mods = walk(path.join(ROOT, 'js')).filter((f) => f.endsWith('.js') && !f.endsWith('.worker.js')).sort();
const imports = { three: './vendor/three.module.js', 'three/addons/': './vendor/addons/' };
for (const f of mods) imports['./' + rel(f)] = `./${rel(f)}?v=${hash(fs.readFileSync(f))}`;
const all = hash(mods.map((f) => hash(fs.readFileSync(f))).join('') + hash(fs.readFileSync(path.join(ROOT, 'css/game.css'))));
const day = new Date(Date.now() + 8 * 3600e3).toISOString().slice(5, 10).replace('-', '');

const p = path.join(ROOT, 'index.html'); let s = fs.readFileSync(p, 'utf8');
s = s.replace(/<html lang="zh-CN"[^>]*>/, `<html lang="zh-CN" data-v="${day}-${all.slice(0, 4)}">`)
  .replace(/<script type="importmap">[\s\S]*?<\/script>/, `<script type="importmap">${JSON.stringify({ imports })}</script>`)
  .replace(/css\/game\.css(\?v=\w+)?/, `css/game.css?v=${hash(fs.readFileSync(path.join(ROOT, 'css/game.css')))}`)
  .replace(/src="js\/main\.js(\?v=\w+)?"/, `src="js/main.js?v=${hash(fs.readFileSync(path.join(ROOT, 'js/main.js')))}"`);
fs.writeFileSync(p, s);
console.log(`版本 ${day}-${all.slice(0, 4)}，${mods.length} 个模块`);
