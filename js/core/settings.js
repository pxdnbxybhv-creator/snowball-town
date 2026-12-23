const KEY = 'snowtown.settings.v1';
export const DEFAULTS = {
  name: '', skin: 0,
  lang: 'auto',               // auto | zh | en
  mode: 'ffa', difficulty: 'easy',
  quality: 'auto',            // auto | high | medium | low
  sens: 1, touchSens: 1, invertY: false, aimAssist: true, shake: 1,
  music: 0.6, sfx: 0.9,
  seenHelp: false,
  hardWins: 0,                // 困难难度累计胜场，达到 NIGHTMARE_WINS 解锁噩梦
};
export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 无痕模式等情况忽略 */ }
}
