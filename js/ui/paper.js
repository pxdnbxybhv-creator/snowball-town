// 剪纸材质：把“剪过角的厚卡纸”做成九宫格 border-image，尺寸随内容伸缩而剪角、纸边厚度不变形。
// 以 CSS 变量形式挂在 :root 上（--cut-*），css/game.css 直接引用。
const uri = (svg) => `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;

/** 96×96 单位，切片 32；face 纸面、edge 纸的侧边、line 内沿描边、stitch 缝线、rim 外圈衬纸 */
function cut({ face, edge, rim, line, stitch, corner = 11, thick = 5 }) {
  // 四个剪角故意不等长，像剪刀剪的
  const poly = (i, dy = 0) => {
    const q = corner - i * 0.4, a = [q, q * 0.72, q * 0.8, q * 1.05], L = i, R = 96 - i, T = i, B = 96 - thick - i;
    return `M${L + a[0]} ${T + dy}H${R - a[1]}L${R} ${T + a[2] + dy}V${B - a[0] + dy}L${R - a[3]} ${B + dy}H${L + a[1]}L${L} ${B - a[3] + dy}V${T + a[1] + dy}Z`;
  };
  let b = `<path fill="${edge}" d="${poly(0, thick)}"/><path fill="${edge}" d="${poly(0, thick / 2)}"/>`;
  if (rim) b += `<path fill="${rim}" d="${poly(0)}"/><path fill="${face}" d="${poly(2.6)}"/>`; else b += `<path fill="${face}" d="${poly(0)}"/>`;
  if (line) b += `<path fill="none" stroke="${line}" stroke-width="1.2" d="${poly(6)}"/>`;
  // 只画剪角处的缝线；直边的缝线由 css 渐变画，避免平铺接缝
  if (stitch) b += `<path fill="none" stroke="${stitch}" stroke-width="1.6" d="M7 15L15 7M81 7L89 15M7 ${81 - thick}L15 ${89 - thick}M81 ${89 - thick}L89 ${81 - thick}"/>`;
  return uri(`<svg xmlns="http://www.w3.org/2000/svg" width="288" height="288" viewBox="0 0 96 96">${b}</svg>`);
}

/** 纸片上沿的积雪：200×30，左右各 40 为端头，中段可平铺 */
const SNOW_D = 'M4 17C2 9 12 5 20 6S32 4 40 5C56 7 62 2 78 3S104 7 118 4S146 6 160 5C170 4 180 3 188 7S199 12 196 17C195 21 189 21 187 17C185 15 182 16 181 20C180 25 174 25 173 20C172 16 166 16 160 16C154 16 153 18 152 21C151 26 145 26 144 21C143 17 138 16 130 16C120 16 118 17 117 22C116 29 109 29 108 22C107 17 100 16 92 16C84 16 83 18 82 20C81 23 76 23 75 20C74 17 66 16 58 16C52 16 46 16 40 16C34 16 33 18 32 22C31 27 25 27 24 21C23 17 18 16 15 18C12 22 5 22 4 17Z';
const snowcap = () => uri(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="96" viewBox="0 0 200 32"><path fill="#9cc4da" d="${SNOW_D}" transform="translate(0 2.4)"/><path fill="#fdfefe" d="${SNOW_D}"/></svg>`);

/** 雪槽里雪面的起伏（可横向平铺） */
const drift = () => uri('<svg xmlns="http://www.w3.org/2000/svg" width="144" height="24" viewBox="0 0 72 12"><path fill="#fff" d="M0 12V6C6 2 12 2 18 5S30 9 37 5 50 1 56 4 67 9 72 6V12Z"/></svg>');

export const PAPER = {
  cream: '#f6ecd6', creamEdge: '#c9b48a', pine: '#123a30', pineEdge: '#061c16', red: '#c8262e', redEdge: '#7c121b', gold: '#d9a441', goldEdge: '#8a5a16', ice: '#a9cfe3',
};

export function installPaper(root = document.documentElement) {
  const P = PAPER, set = (n, v) => root.style.setProperty(n, v);
  set('--cut-sheet', cut({ face: P.cream, edge: P.creamEdge, stitch: P.red, corner: 13, thick: 6 }));
  set('--cut-card', cut({ face: '#fffaf0', edge: P.creamEdge }));
  set('--cut-pine', cut({ face: P.pine, edge: P.pineEdge, rim: P.cream }));
  set('--cut-pinebtn', cut({ face: '#1c5443', edge: P.pineEdge, line: 'rgba(246,236,214,.45)' }));
  set('--cut-red', cut({ face: P.red, edge: P.redEdge, rim: P.cream }));
  set('--cut-redbtn', cut({ face: P.red, edge: P.redEdge, stitch: 'rgba(255,240,214,.75)' }));
  set('--cut-hud', cut({ face: 'rgba(12,42,35,.88)', edge: 'rgba(4,20,16,.55)', corner: 8, thick: 3 }));
  set('--cut-pump', cut({ face: '#a63c05', edge: '#5e2002', rim: '#ffd9ae' }));
  set('--cut-on', cut({ face: P.cream, edge: P.goldEdge, corner: 8, thick: 4 }));
  set('--snowcap', snowcap());
  set('--drift', drift());
}
