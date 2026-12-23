const KEY = 'snowtown.settings.v1';
export const DEFAULTS = {
  name: '', skin: 0,
  lang: 'auto',               // auto | zh | en
  mode: 'ffa', difficulty: 'easy', side: 0,   // side：圣诞特供的阵营，0 人类 1 捣蛋鬼
  quality: 'auto',            // auto | high | medium | low
  sens: 1, touchSens: 1, invertY: false, aimAssist: true, shake: 1,
  highView: false,            // 高位视角：镜头升高俯看，身后几米也看得见
  holdFire: true,             // 火箭筒、榴弹炮：按住瞄准，松开才发射
  comboPick: true,            // 圣诞特供：击倒后读条 XMAS.combo 秒，连续击倒重新计时，走完再一次选完能力卡
  music: 0.6, sfx: 0.9,
  seenHelp: false, seenXmas: 0,   // seenXmas：圣诞特供新手引导，1 人类已学会，2 捣蛋鬼已学会
  look: { head: '', face: '', neck: '', body: '', back: '', feet: '', mood: 'wink' },   // 服装与表情，见 js/data/outfits.js
  pads: null,                 // 自定义触屏按键：{ land:{act:{x,y,s}}, port:{…} }，见 js/ui/padedit.js；null 为默认布局
  hardWins: 0,                // 困难难度累计胜场，达到 NIGHTMARE_WINS 解锁噩梦
};
export function loadSettings() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return { ...DEFAULTS }; }
}
export function saveSettings(s) {
  try { localStorage.setItem(KEY, JSON.stringify(s)); } catch { /* 无痕模式等情况忽略 */ }
}
