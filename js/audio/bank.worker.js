// 后台线程合成采样，算好一个发一个，不占用主线程。
import { renderItem } from './synth.js';
onmessage = (e) => { for (const id of e.data) { const r = renderItem(id); /** @type {any} */ (self).postMessage(r, r.ch.map((c) => c.buffer)); } /** @type {any} */ (self).postMessage(null); };
