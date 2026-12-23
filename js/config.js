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
    dmg: 22, dmgMax: 44, speed: 24, speedMax: 36, gravity: 13, radius: 0.13,
    interval: 0.5, chargeTime: 0.85, spread: 0, bloom: 0, headMul: 1.5,
    mag: Infinity, reload: 0, snowPerRound: 0, move: 1, knock: 1.6, range: 45,
  },
  {
    id: 'pistol', name: '雪球手枪', cost: 40,
    dmg: 17, speed: 46, gravity: 7, radius: 0.1,
    interval: 0.27, spread: 0.007, bloom: 0.006, headMul: 1.5,
    mag: 12, reload: 1.1, snowPerRound: 1, move: 1, knock: 0.7, range: 60,
  },
  {
    id: 'rifle', name: '雪球步枪', cost: 70,
    dmg: 13, speed: 62, gravity: 5, radius: 0.09,
    interval: 0.115, spread: 0.011, bloom: 0.0045, headMul: 1.35,
    mag: 30, reload: 1.7, snowPerRound: 1, move: 0.94, knock: 0.45, range: 80,
  },
  {
    id: 'rocket', name: '雪球火箭筒', cost: 110,
    dmg: 45, splash: 70, splashMin: 16, splashRadius: 4.6, selfMul: 0.4,
    speed: 31, gravity: 2.2, radius: 0.24,
    interval: 1.15, spread: 0.002, bloom: 0, headMul: 1,
    mag: 2, reload: 2.1, snowPerRound: 9, move: 0.86, knock: 9, range: 90,
  },
];

export const SNOW = {
  start: 0,
  max: 150,
  ground: 13,        // 每秒，普通雪地
  pile: 34,          // 每秒，雪堆
  pileRegrow: 3.5,   // 雪堆每秒恢复
  collectMove: 0.3,  // 收集时移动倍率
  upgradeTime: 0.9,  // 升级动作时长
  upgradeMove: 0.45,
  koBonus: 15,       // 击倒对手直接获得
  koWarm: 20,        // 击倒对手恢复体温
  dropKeep: 0.4,     // 倒下后保留比例
  dropBag: 30,       // 倒下时掉落的雪包
};

export const PICKUPS = {
  radius: 1.15,
  cocoa: { respawn: 22, heal: 50 },
  gift: { respawn: 26, snow: 60, speedTime: 9, speedMul: 1.28, shield: 50 },
  bag: { life: 18 },
  fireHeal: 14,      // 篝火旁每秒回暖
};

export const MODES = {
  ffa: { name: '个人战', players: 8, target: 20, time: 300 },
  team: { name: '团队战', players: 10, target: 45, time: 360 },
};
export const OVERTIME = 60;
export const COUNTDOWN = 3;

export const TEAMS = [
  { id: 0, name: '驯鹿队', color: '#e5383b', dark: '#8d1a24' },
  { id: 1, name: '雪人队', color: '#3aa0ff', dark: '#17508f' },
];

// AI 难度。字段含义见 js/sim/bots.js
export const DIFFICULTY = {
  easy: { name: '轻松' },
  normal: { name: '普通' },
  hard: { name: '困难' },
};

export const BOT_NAMES = ['铃铛', '姜饼', '松果', '拐杖糖', '小鹿', '雪绒', '槲寄生', '热可可', '棉花糖', '圣诞袜', '雪橇', '红手套', '冬青', '肉桂卷', '蜡烛', '胡桃夹子'];
