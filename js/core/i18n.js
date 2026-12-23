// 语言：中文 / 英文。优先级：网址 ?lang=en|zh → 设置里选过的 → 浏览器语言（中文系统用中文，其余用英文）
// 用法：L('中文', 'English')；带 name/en 字段的数据用 nameOf(x)。在渲染时调用，不要在模块顶层缓存结果。
import { loadSettings } from './settings.js';

const norm = (v) => (v === 'zh' || v === 'en' ? v : null);

function detect() {
  if (typeof window === 'undefined') return 'zh';
  const q = norm(new URLSearchParams(location.search).get('lang')); if (q) return q;
  const s = norm(loadSettings().lang); if (s) return s;
  const n = (navigator.languages && navigator.languages[0]) || navigator.language || 'en';
  return /^zh/i.test(n) ? 'zh' : 'en';
}

let cur = detect();
export const TITLE = { zh: '圣诞雪仗', en: 'Snowball Town' };
export const lang = () => cur;
export const L = (zh, en) => (cur === 'zh' ? zh : en);
export const nameOf = (x) => (cur === 'zh' ? x.name : x.en || x.name);

/** 同步到 <html lang> 与标题；切换语言后由界面重建自己 */
export function applyLang() {
  if (typeof document === 'undefined') return;
  document.documentElement.lang = cur === 'zh' ? 'zh-CN' : 'en';
  document.title = TITLE[cur];
}
export function setLang(v) { if (norm(v)) { cur = v; applyLang(); } return cur; }
applyLang();
