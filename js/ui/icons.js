// 全部界面图标：手绘剪影，单色随 currentColor，--i2 为第二色（镂空处）。
const S = (vb, body) => `<svg viewBox="0 0 ${vb}" aria-hidden="true" focusable="false">${body}</svg>`;
const sq = (b) => S('32 32', b), wide = (b) => S('48 32', b);
const c = 'fill="currentColor"', k = 'fill="var(--i2,#123a30)"';
const ln = (d, w = 3) => `<path d="${d}" fill="none" stroke="currentColor" stroke-width="${w}" stroke-linejoin="bevel"/>`;
const ln2 = (d, w = 2) => `<path d="${d}" fill="none" stroke="var(--i2,#123a30)" stroke-width="${w}"/>`;

export const ICONS = {
  // —— 武器（48×32）
  hand: wide(`<path ${c} d="M8 23C4 11 7 3 13 3c6 0 8 4 9 10 2-4 8-4 8 0 0 5-6 7-8 10z"/><path ${c} d="M7 25h16v5H7z"/><circle ${c} cx="37" cy="10" r="8"/><path ${k} opacity=".4" d="M42 5c2 6-1 11-8 10 4 3 10 0 10-6 0-1-1-3-2-4z"/>`),
  pistol: wide(`<path ${c} d="M7 10h29v-2h6v11h-6v-2H24l-3 4h-4l-2 9H5l3-13-3-2z"/><circle ${c} cx="19" cy="6.5" r="5.5"/><path ${k} d="M14 11h10v1.6H14zM36 11h2v5h-2z"/>`),
  rifle: wide(`<path ${c} d="m1 14 9-3h22v1h12v-1h3v7h-3v-1H33l-2 2h-4l2 10h-6l-2-10h-4l-2 5h-4l1-5-2-1-6 4H1z"/><circle ${c} cx="23" cy="6" r="4.8"/><path ${c} d="M34 7h6v5h-6z"/><path ${k} d="M17 12.5h12v1.6H17zM35 12.4h1.6v4H35z"/>`),
  rocket: wide(`<path ${c} d="m1 6 6 3h27V7h4v14h-4v-2H22l-1 9h-5l-1-9H7l-6 3z"/><circle ${c} cx="41" cy="14" r="6.5"/><path ${c} d="M17 3h7v5h-7z"/><path ${k} d="M10 12h20v2H10zM35.4 8h1.4v12h-1.4z"/><path ${k} opacity=".4" d="M45 10c2 4 0 9-5 9 3 2 8 0 8-5 0-2-1-3-3-4z"/>`),
  nade: wide(`<path ${c} d="M1 10h9l3 2v7l-3 1H7l-4 3H1z"/><circle ${c} cx="20" cy="14" r="9"/><path ${c} d="M28 9h11l5-3v15l-5-3H28z"/><path ${c} d="M13 21h6l-2 9h-6z"/><g fill="var(--i2)"><circle cx="20" cy="9.400" r="2.300"/><circle cx="24.200" cy="13" r="2.300"/><circle cx="22.500" cy="18" r="2.300"/><circle cx="17.400" cy="18" r="2.300"/><circle cx="15.800" cy="13" r="2.300"/></g><path ${k} d="M38.500 9h1.500v9h-1.500z"/>`),
  // —— 状态与动作（32×32）
  view: sq(`<path ${c} d="M3 11 16 3l13 8-13 8z"/><circle ${k} cx="16" cy="11" r="4"/><path d="M16 21v5" stroke="currentColor" stroke-width="3.500"/><path ${c} d="m9.500 24 6.500 7 6.500-7z"/>`),
  ball: sq(`<circle ${c} cx="16" cy="16" r="12"/><path ${k} opacity=".35" d="M24 8c4 8-1 17-12 16 9 5 17-1 16-9 0-3-2-5-4-7z"/>`),
  pile: sq(`<path ${c} d="M2 27c0-5 3-7 6-7 0-6 5-9 9-6 5-2 9 2 8 7 3 0 5 3 5 6z"/><circle ${c} cx="23" cy="9" r="4"/><path ${k} opacity=".35" d="M8 23c3-3 6-3 9-1 3-1 5 0 7 2-6-1-10 0-16-1z"/>`),
  collect: sq(`<path ${c} d="M13.5 2h5v12h5l-7.5 8-7.5-8h5z"/><path ${c} d="M2 20c5 0 5 4 14 4s9-4 14-4l-3 10H5z"/>`),
  upgrade: sq(`<path ${c} d="m16 2 13 13h-7v3H10v-3H3z"/><path ${c} d="M10 21h12v3H10zM10 27h12v3H10z"/>`),
  jump: sq(`<path ${c} d="M9 2h9v13l10 4v6H9z"/><path ${c} d="M8 27h20v3H8z"/><path ${k} d="M9 6h9v2H9z"/>`),
  reload: sq(`<path d="M25.5 11A11 11 0 1 0 27 17.5" fill="none" stroke="currentColor" stroke-width="4"/><path ${c} d="M29 3v11H18z"/>`),
  aim: sq(`<circle cx="16" cy="16" r="9" fill="none" stroke="currentColor" stroke-width="3"/><path ${c} d="M14.5 1h3v8h-3zM14.5 23h3v8h-3zM1 14.500h8v3H1zM23 14.500h8v3h-8z"/><circle ${c} cx="16" cy="16" r="2"/>`),
  pause: sq(`<path ${c} d="m7 5 7-.5.5 23L7 27zM18 4.5 25 5v22l-7 .5z"/>`),
  play: sq(`<path ${c} d="M8 3 27 16 8 29z"/>`),
  gear: sq(`<path ${c} d="M13 2h6l1 4 3 1.5 4-1.5 3 5-3 3v4l3 3-3 5-4-1.500L20 26l-1 4h-6l-1-4-3-1.500L5 26l-3-5 3-3v-4L2 11l3-5 4 1.500L12 6z"/><circle ${k} cx="16" cy="16" r="5"/>`),
  globe: sq(`<circle ${c} cx="16" cy="16" r="13"/>${ln2('M3 16h26M16 3v26M16 3c-9 7-9 19 0 26M16 3c9 7 9 19 0 26', 2.2)}`),
  nightmare: sq(`<path ${c} d="M3 5c5 0 7 2 8 4a14 14 0 0 1 10 0c1-2 3-4 8-4-1 4-2 6-4 7a12 12 0 1 1-18 0C5 11 4 9 3 5z"/><path ${k} d="m8 15 7 3.500c-1 3-6 3-7-3.500zM24 15l-7 3.500c1 3 6 3 7-3.500zM8.500 23l3 1.600 2-1.800 2.500 2 2.500-2 2 1.800 3-1.600c-2 6-13 6-15 0z"/>`),
  closet: sq(`<path d="M12 9a4 4 0 1 1 5 4c-1 .5-1 1-1 3" fill="none" stroke="currentColor" stroke-width="3.2"/><path ${c} d="M16 14 30 24v4H2v-4zM16 18.500 8 24.500h16z" fill-rule="evenodd"/>`),
  cup: sq(`<path ${c} d="M9 3h14v3h6v5c0 4-3 6-7 6-1 2-2 3-4 3v4h5v5H9v-5h5v-4c-2 0-3-1-4-3-4 0-7-2-7-6V6h6zM9 9H6v2c0 2 1 3 3 3zM23 9v5c2 0 3-1 3-3V9z" fill-rule="evenodd"/><path ${k} d="m16 5 1.500 3 3.500.500-2.500 2.300.600 3.400L16 12.500l-3.100 1.700.600-3.400L11 8.500l3.500-.500z"/>`),
  move: sq(`<path ${c} d="m16 1 6 7h-4v6h6v-4l7 6-7 6v-4h-6v6h4l-6 7-6-7h4v-6H8v4l-7-6 7-6v4h6V8h-4z"/>`),
  smile: sq(`<circle ${c} cx="16" cy="16" r="13"/><path ${k} d="M10 10h3.500v5H10zM18.500 10H22v5h-3.500zM8.500 18.500h15c0 9-15 9-15 0z"/>`),
  mates: sq(`<circle ${c} cx="10" cy="9" r="6"/><path ${c} d="M0 28c0-9 4-12 10-12s10 3 10 12z"/><circle ${c} cx="23" cy="11" r="5"/><path ${c} d="M22 28c0-5-1-8-3-10 6-3 13 0 13 10z"/>`),
  book: sq(`<path ${c} d="M2 5c5-2 10-1 13 2v21c-3-3-8-4-13-2zM30 5c-5-2-10-1-13 2v21c3-3 8-4 13-2z"/>${ln2('M5 11c3-1 5 0 7 1M5 16c3-1 5 0 7 1M27 11c-3-1-5 0-7 1M27 16c-3-1-5 0-7 1')}`),
  full: sq(`<path ${c} d="M3 3h10v4H7v6H3zM29 3H19v4h6v6h4zM3 29h10v-4H7v-6H3zM29 29H19v-4h6v-6h4z"/>`),
  home: sq(`<path ${c} d="M16 3 31 16h-4v13h-8v-9h-6v9H5V16H1z"/><path ${c} d="M22 4h4v7h-4z"/>`),
  again: sq(`<path d="M7 20A10 10 0 1 0 8 9" fill="none" stroke="currentColor" stroke-width="4"/><path ${c} d="M3 3v12h12z"/>`),
  prev: sq(`<path ${c} d="M22 3 7 16l15 13V20l-4-4 4-4z"/>`),
  next: sq(`<path ${c} d="M10 3 25 16 10 29V20l4-4-4-4z"/>`),
  close: sq(`<path ${c} d="m7 3 9 9 9-9 4 4-9 9 9 9-4 4-9-9-9 9-4-4 9-9-9-9z"/>`),
  check: sq(`<path ${c} d="m3 17 5-5 5 6L25 5l4 5-16 18z"/>`),
  lock: sq(`<path d="M9 15V10a7 7 0 0 1 14 0v5" fill="none" stroke="currentColor" stroke-width="4"/><path ${c} d="M5 14h22v15H5z"/><path ${k} d="M14.5 18h3v7h-3z"/>`),
  flame: sq(`<path ${c} d="M17 1c1 6 9 9 9 18 0 7-5 12-10 12S6 26 6 19c0-4 2-7 4-9 0 3 1 5 3 5 2-4 0-9 4-14z"/><path ${k} opacity=".5" d="M16 17c1 3 4 4 4 8 0 3-2 4-4 4s-4-1-4-4c0-3 3-4 4-8z"/>`),
  cocoa: sq(`<path ${c} d="M4 12h19v3h3c4 0 4 9 0 9h-4c-1 3-3 5-5 5h-7c-3 0-6-4-6-9z"/><path ${k} d="M23 17h2c2 0 2 5 0 5h-2z"/>${ln('M10 9c-3-3 2-4 0-7M17 9c-3-3 2-4 0-7', 2.2)}`),
  gift: sq(`<path ${c} d="M3 10h11v5H3zM18 10h11v5H18zM5 17h9v12H5zM18 17h9v12h-9z"/><path ${c} d="M15 9C9 9 6 6 8 3.500S15 4 16 8c1-4 6-7 8-4.500S23 9 17 9z"/>`),
  shield: sq(`<path ${c} d="M16 2c4 3 8 4 12 4 0 12-3 20-12 24C7 26 4 18 4 6c4 0 8-1 12-4z"/><path ${k} d="M16 6.500c3 2 5.5 2.6 8 2.8 0 8-2.5 13.5-8 17z"/>`),
  speed: sq(`<path ${c} d="M12 3h9v13l9 4v5H12z"/><path ${c} d="M11 27h19v3H11zM1 8h8v3H1zM3 14h6v3H3zM1 20h8v3H1z"/>`),
  snowman: sq(`<path ${c} d="M11 1h10v5h3v3H8V6h3z"/><circle ${c} cx="16" cy="13" r="6"/><circle ${c} cx="16" cy="23" r="8.5"/><path ${k} d="M13 11h2v2h-2zM18 11h2v2h-2zM15 14l5 1.5-5 1zM15 20h2v2h-2zM15 25h2v2h-2z"/>`),
  deer: sq(`<path ${c} d="M8 15C4 14 3 9 4 3l2.5 0C6.5 5 7 7 8 8l1-5h2.500L11 10l2 3h6l2-3-.5-7H23l1 5c1-1 1.5-3 1.5-5H28c1 6 0 11-4 12l5 2-5 3c0 6-4 11-8 11S8 26 8 20l-5-3z"/><path ${k} d="M11.5 18h2.200v2.500h-2.200zM18.3 18h2.200v2.500h-2.200z"/><circle ${k} cx="16" cy="25.5" r="2.6"/>`),
  hat: sq(`<path ${c} d="M4 23C5 12 10 4 18 4c6 0 9 4 9 9l-3 1c0-2-1-3-2-3l4 12z"/><path ${c} d="M2 23h26v6H2z"/><circle ${c} cx="26.5" cy="15.5" r="3.5"/>`),
  crown: sq(`<path ${c} d="m3 7 7 7 6-10 6 10 7-7-3 16H6z"/><path ${c} d="M6 25h20v4H6z"/>`),
  star: sq(`<path ${c} d="m16 2 4 9.5 10 .8-7.7 6.600L24.8 29 16 23.4 7.2 29l2.5-10.100L2 12.300l10-.8z"/>`),
  shovel: sq(`<path ${c} d="m21 2 9 9-3 2-3-3-8 8 3 3-6 9C8 31 1 24 2 19l9-6 3 3 8-8-3-3z"/>`),
  medal: sq(`<path ${c} d="M7 1h7l2 6 2-6h7l-6 13h-6z"/><circle ${c} cx="16" cy="21" r="9.5"/><path ${k} d="m16 15 1.8 4 4.2.3-3.2 2.8 1 4.200L16 24l-3.8 2.3 1-4.200L10 19.300l4.2-.3z"/>`),
  heart: sq(`<path ${c} d="M16 29C6 21 2 16 2 10c0-7 10-9 14-2 4-7 14-5 14 2 0 6-4 11-14 19z"/>`),
  sun: sq(`<circle ${c} cx="16" cy="16" r="7"/><path ${c} d="M14 1h4v5h-4zM14 26h4v5h-4zM1 14h5v4H1zM26 14h5v4h-5zM4 7l3-3 4 4-3 3zM21 24l3-3 4 4-3 3zM4 25l4-4 3 3-4 4zM21 8l4-4 3 3-4 4z"/>`),
  bag: sq(`<path ${c} d="M11 2h10l-2 6c7 4 10 10 10 15 0 5-4 7-13 7S3 28 3 23c0-5 3-11 10-15z"/><path ${k} d="M11 8h10v2.500H11z"/>`),
  list: sq(`<path ${c} d="M3 5h5v5H3zM11 5h18v5H11zM3 14h5v5H3zM11 14h18v5H11zM3 23h5v5H3zM11 23h18v5H11z"/>`),
  rotate: sq(`<path ${c} d="M3 12h9v18H3z" opacity=".55"/><path ${c} d="M14 20h16v10H14z"/><path d="M14 5c7-1 11 3 11 9" fill="none" stroke="currentColor" stroke-width="3"/><path ${c} d="M20 12h10l-5 6z"/>`),
  temp: sq(`<path ${c} d="M12 6c0-5 8-5 8 0v12c3 2 4 4 4 6 0 9-16 9-16 0 0-2 1-4 4-6z"/><path ${k} d="M14.8 8h2.400v11.500c1.6.5 2.6 2 2.6 4 0 5-7.6 5-7.6 0 0-2 1-3.5 2.6-4z"/><path ${c} d="M15.5 13h1v8h-1z"/><circle ${c} cx="16" cy="23.5" r="2.2"/>`),
  // —— 圣诞特供
  scythe: wide(`<path d="M8 31 37 5" fill="none" stroke="currentColor" stroke-width="4.5"/><path ${c} d="M42 1C28-1 11 3 3 17 14 8 27 8 40 11z"/><path ${c} d="m17 17 6 6-3 3-6-6z"/>`),
  star5: wide(`<path ${c} d="M1 11h23V7h6v18h-6v-4H15l-2 9H6l1-9H1z"/><path ${k} d="M5 14h16v2H5z"/><path ${c} d="m39 5 3.200 7 7.300.700-5.500 5 1.600 7.300-6.600-3.800-6.600 3.800 1.600-7.300-1.500-1.400V12.500l3.300-.500z"/>`),
  human: sq(`<path ${c} d="M5 13.500C5 3 27 3 27 13.500z"/><circle ${c} cx="16" cy="4" r="3.500"/><path ${c} d="M3 14.500h26v4H3z"/><path ${c} d="M6 19.500h20c0 7-4 11-10 11s-10-4-10-11z"/><path ${k} d="M11 21.500h3v4h-3zM18 21.500h3v4h-3z"/>`),
  pumpkin: sq(`<path ${c} d="M14 2c2-2 5-1 6 0l-2 5c7-1 13 4 13 11 0 8-6 12-15 12S1 26 1 18C1 11 7 6 14 7z"/><path ${k} d="m7 12.500 6 5H6zM25 12.500l-6 5h7zM5 20.500l4 1.200 2.500-1.700 2 2 2.500-2 2.500 2 2-2 2.500 1.700 4-1.200c-2 8.500-20 8.500-22 0z"/>`),
  pounce: sq(`<path d="M4 25C5 11 13 6 23 11" fill="none" stroke="currentColor" stroke-width="4.8"/><path ${c} d="M19 1 31 15l-14 5z"/><path ${c} d="M1 27h13v3H1zM18 27h6v3h-6z"/>`),
  // 捣蛋鬼的三个大招
  u_rush: sq(`<path ${c} d="M0 9h9v3H0zM2 16h6v3H2zM0 23h9v3H0z"/><g transform="translate(8.500 4) scale(.74)"><path ${c} d="M14 2c2-2 5-1 6 0l-2 5c7-1 13 4 13 11 0 8-6 12-15 12S1 26 1 18C1 11 7 6 14 7z"/><path ${k} d="m7 12.500 6 5H6zM25 12.500l-6 5h7zM5 20.500l4 1.200 2.500-1.700 2 2 2.500-2 2.500 2 2-2 2.500 1.700 4-1.200c-2 8.500-20 8.500-22 0z"/></g>`),
  u_ghost: sq(`<path ${c} d="M16 1.500C8 1.500 4.500 8 4.500 15v15l4-3.500 3.700 3.500 3.800-3.500 3.800 3.500 3.700-3.500 4 3.500V15c0-7-3.500-13.500-11.500-13.500z"/><path ${k} d="M9.500 10.500h4.500V16H9.500zM18 10.500h4.500V16H18zM12.500 19.500h7v3.500h-7z"/>`),
  u_call: sq(`<g transform="translate(6.500 12) scale(.6)"><path ${c} d="M14 2c2-2 5-1 6 0l-2 5c7-1 13 4 13 11 0 8-6 12-15 12S1 26 1 18C1 11 7 6 14 7z"/><path ${k} d="m7 12.500 6 5H6zM25 12.500l-6 5h7zM5 20.500l4 1.200 2.500-1.700 2 2 2.500-2 2.500 2 2-2 2.500 1.700 4-1.200c-2 8.500-20 8.500-22 0z"/></g><path ${c} d="m16 0 5.500 6h-3.700v5h-3.600V6h-3.700zM4 8l4.500 5H5.600v6H2.400v-6H-.500zM28 8l4.500 5h-2.900v6h-3.200v-6h-2.900z"/>`),
  flake: sq(`${ln('M16 1.500v29M3.500 8.700l25 14.600M28.500 8.700l-25 14.600', 3)}${ln('m11.500 3.500 4.500 4 4.500-4M11.500 28.500l4.500-4 4.500 4M3 14.500l5.500-2-1-5.500M29 14.500l-5.500-2 1-5.500M3 17.500l5.500 2-1 5.500M29 17.500l-5.500 2 1 5.500', 2.4)}`),
  // —— 键位图示
  mouseL: sq(`<path d="M7 12a9 9 0 0 1 18 0v8a9 9 0 0 1-18 0z" fill="none" stroke="currentColor" stroke-width="2.4"/><path ${c} d="M8 13v-2c0-4 3-7 7-7v9z"/>`),
  mouseR: sq(`<path d="M7 12a9 9 0 0 1 18 0v8a9 9 0 0 1-18 0z" fill="none" stroke="currentColor" stroke-width="2.4"/><path ${c} d="M24 13v-2c0-4-3-7-7-7v9z"/>`),
};
/** 按 slot 取图标：0–3 四级武器，4 镰刀，5 圣诞星炮 */
export const WEAPON_ICON = ['hand', 'pistol', 'rifle', 'rocket', 'scythe', 'star5', 'nade'];
export { sq, c as FILL, k as HOLE, ln, ln2 };
export const TEAM_ICON = ['deer', 'snowman'];
export const icon = (n) => ICONS[n] || '';
