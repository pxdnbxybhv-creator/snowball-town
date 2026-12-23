// 全部数值平衡集中在这里。模拟层（js/sim）、AI、界面都读这一份。
// 单位：米、秒、度量为“体温”（生命 0–100）与“雪量”（背包 0–SNOW.max）。

export const TICK = 1 / 60;

export const PLAYER = {
  hp: 100,
  radius: 0.38,
  height: 1.62,      // 碰撞高度，也是受击圆柱高度
  headY: 1.12,       // 高于脚底多少算“正中脑袋”
  eye: 1.36,
  speed: 6.2,
  accel: 46,
  airAccel: 14,
  iceAccel: 9,
  jump: 6.7,
  gravity: 19,
  step: 0.48,        // 可直接迈上的高度
  regenDelay: 6,     // 多久没挨打后开始回暖
  regen: 7,
  respawn: 3.5,
  protect: 2.2,      // 重生保护
};

// slot / tier：0 徒手  1 手枪  2 步枪  3 火箭筒
export const WEAPONS = [
  {
    id: 'hand', name: '雪球', cost: 0,
    dmg: 20, dmgMax: 46, speed: 24, speedMax: 36, gravity: 13, radius: 0.13,
    interval: 0.5, chargeTime: 0.75, spread: 0, bloom: 0, headMul: 1.5,
    mag: Infinity, reload: 0, snowPerRound: 0, move: 1, knock: 1.6, range: 45, noise: 18,
  },
  {
    id: 'pistol', name: '雪球手枪', cost: 45,
    dmg: 21, speed: 48, gravity: 7, radius: 0.1,
    interval: 0.24, spread: 0.007, bloom: 0.004, headMul: 1.5,
    mag: 12, reload: 1.1, snowPerRound: 1, move: 1, knock: 0.7, range: 60, noise: 34,
  },
  {
    id: 'rifle', name: '雪球步枪', cost: 120,
    dmg: 12, speed: 62, gravity: 5, radius: 0.09,
    interval: 0.115, spread: 0.011, bloom: 0.003, headMul: 1.35,
    mag: 30, reload: 1.7, snowPerRound: 1, move: 0.94, knock: 0.45, range: 80, noise: 42,
  },
  {
    id: 'rocket', name: '雪球火箭筒', cost: 180,
    dmg: 20, splash: 79, splashMin: 18, splashRadius: 5.2, selfMul: 0.4,
    speed: 34, gravity: 2.2, radius: 0.24,
    interval: 1.05, spread: 0.002, bloom: 0, headMul: 1,
    mag: 3, reload: 1.9, snowPerRound: 8, move: 0.9, knock: 9, range: 90, noise: 56,
  },
];

export const SNOW = {
  start: 0,
  max: 200,
  ground: 7,         // 每秒，普通雪地
  pile: 18,          // 每秒，雪堆
  pileRegrow: 2.5,   // 雪堆每秒恢复
  collectMove: 0.3,  // 收集时移动倍率
  upgradeTime: 0.9,  // 升级动作时长
  upgradeMove: 0.45,
  koBonus: 10,       // 击倒对手直接获得
  koWarm: 20,        // 击倒对手恢复体温
  dropKeep: 0.5,     // 倒下后保留比例
  dropBag: 25,       // 倒下时掉落的雪包
};

export const PICKUPS = {
  radius: 1.4,
  cocoa: { respawn: 30, heal: 50, shield: 25 },   // shield：体温已满时，多余的暖意最多变成这么多护盾
  gift: { respawn: 40, snow: 40, speedTime: 9, speedMul: 1.28, shield: 50 },
  bag: { life: 18 },
  fireHeal: 14,      // 篝火旁每秒回暖
};

export const MODES = {
  ffa: { name: '个人战', players: 8, target: 12, time: 300 },
  team: { name: '团队战', players: 10, target: 45, time: 360 },
};
export const OVERTIME = 60;
export const COUNTDOWN = 3;

export const TEAMS = [
  { id: 0, name: '驯鹿队', color: '#e5383b', dark: '#8d1a24' },
  { id: 1, name: '雪人队', color: '#3aa0ff', dark: '#17508f' },
];

// AI 难度（用法见 js/sim/bots.js）
//  react 看见敌人到开始瞄准的秒数区间；turn 转身角速度上限 rad/s；aim 收敛速度；err 瞄准误差（弧度，1σ）；settle 误差稳定下来的秒数
//  lead 提前量熟练度 0–1；vlag 对目标变向的反应滞后；pace 出手间隔倍率；burst 步枪连发数；rest 连发间歇；head 瞄头概率
//  charge 徒手蓄力区间；think 决策间隔；strafe 横移幅度；dodge 闪避概率；cover 装填/残血时找掩体的概率；crowd 同时盯住同一个真人的上限；sight 视距
export const DIFFICULTY = {
  easy: { name: '轻松', react: [0.95, 1.6], turn: 3.4, aim: 3.8, err: 0.105, settle: 1.6, lead: 0.35, vlag: 0.55, pace: 2, burst: [2, 5], rest: [0.9, 1.7], head: 0, charge: [0.1, 0.6], think: 0.8, strafe: 0.4, dodge: 0.04, cover: 0.3, crowd: 1, sight: 36 },
  normal: { name: '普通', react: [0.42, 0.8], turn: 5.4, aim: 6.2, err: 0.054, settle: 1, lead: 0.75, vlag: 0.32, pace: 1.35, burst: [4, 8], rest: [0.4, 0.9], head: 0.1, charge: [0.4, 1], think: 0.5, strafe: 0.75, dodge: 0.25, cover: 0.65, crowd: 2, sight: 48 },
  hard: { name: '困难', react: [0.24, 0.45], turn: 8, aim: 9, err: 0.031, settle: 0.6, lead: 0.92, vlag: 0.2, pace: 1.08, burst: [6, 12], rest: [0.2, 0.55], head: 0.25, charge: [0.7, 1], think: 0.35, strafe: 1, dodge: 0.6, cover: 0.9, crowd: 3, sight: 58 },
};

export const BOT_NAMES = ['铃铛', '姜饼', '松果', '拐杖糖', '小鹿', '雪绒', '槲寄生', '热可可', '棉花糖', '圣诞袜', '雪橇', '红手套', '冬青', '肉桂卷', '蜡烛', '胡桃夹子'];
