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
    id: 'hand', name: '雪球', en: 'Snowball', cost: 0,
    dmg: 20, dmgMax: 46, speed: 24, speedMax: 36, gravity: 13, radius: 0.13,
    interval: 0.5, chargeTime: 0.75, spread: 0, bloom: 0, headMul: 1.5,
    mag: Infinity, reload: 0, snowPerRound: 0, move: 1, knock: 1.6, range: 45, noise: 18,
  },
  {
    id: 'pistol', name: '雪球手枪', en: 'Snow Pistol', cost: 45,
    dmg: 21, speed: 48, gravity: 7, radius: 0.1,
    interval: 0.24, spread: 0.007, bloom: 0.004, headMul: 1.5,
    mag: 12, reload: 1.1, snowPerRound: 1, move: 1, knock: 0.7, range: 60, noise: 34,
  },
  {
    id: 'rifle', name: '雪球步枪', en: 'Snow Rifle', cost: 120,
    dmg: 12, speed: 62, gravity: 5, radius: 0.09,
    interval: 0.115, spread: 0.011, bloom: 0.003, headMul: 1.35,
    mag: 30, reload: 1.7, snowPerRound: 1, move: 0.94, knock: 0.45, range: 80, noise: 42,
  },
  {
    id: 'rocket', name: '雪球火箭筒', en: 'Snow Rocket', cost: 180,
    dmg: 20, splash: 79, splashMin: 18, splashRadius: 5.2, selfMul: 0.4,
    speed: 34, gravity: 2.2, radius: 0.24,
    interval: 1.05, spread: 0.002, bloom: 0, headMul: 1,
    mag: 3, reload: 1.9, snowPerRound: 8, move: 0.9, knock: 9, range: 90, noise: 56, hold: true,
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
  ffa: { name: '个人战', en: 'Free-for-all', players: 8, target: 12, time: 300 },
  team: { name: '团队战', en: 'Team Battle', players: 10, target: 45, time: 360 },
  grab: { name: '抢礼物', en: 'Gift Grab', players: 10, target: 12, time: 300 },   // target 为件数；规则见 docs/GRAB.md
  xmas: { name: '圣诞特供', en: 'Christmas Special', players: 10, humans: 6, target: 0, time: 300 },
  siege: { name: '无尽抵御', en: 'Endless Defense', players: 5, target: 0, time: 0 },   // 合作守塔，没有时限；规则见 docs/ENDLESS.md，数值在 js/data/siege.js
};
export const OVERTIME = 60;
export const COUNTDOWN = 3;

export const TEAMS = [
  { id: 0, name: '驯鹿队', en: 'Reindeer', color: '#e5383b', dark: '#8d1a24' },
  { id: 1, name: '雪人队', en: 'Snowmen', color: '#3aa0ff', dark: '#17508f' },
];

// ---------- 抢礼物（规则见 docs/GRAB.md，逻辑在 js/sim/grab.js；基地与刷新点在 layout.js 的 LAYOUT.grab） ----------
export const GRAB = {
  max: 3,                // 场上同时最多几个礼包（含正扛着的）
  gap: 4,                // 两次刷新之间、送达之后至少隔几秒
  pairEvery: 3,          // 每几次刷新里有一次在左右两侧各放一个，其余放在中线上
  radius: 1.3,           // 走到这么近就扛起来
  carry: 0.65,           // 扛着时的移动倍率（不再叠加武器自身的减速）
  drop: 35, forget: 4,   // 累计挨到这么多伤害就脱手；隔 forget 秒没挨打重新累计
  lock: 0.5,             // 刚落地时谁也捡不起来的秒数
  idle: 20,              // 掉在地上这么久没人捡就收走，换个地方再刷
  snow: 30,              // 送到一件的人得到的雪
};

// ---------- 圣诞特供（规则见 docs/XMAS.md，逻辑在 js/sim/xmas.js） ----------
/** 圣诞特供的阵营：0 人类，1 捣蛋鬼 */
export const XTEAMS = [
  { id: 0, name: '人类', en: 'Humans', color: '#59b8ff', dark: '#1d5d93' },
  { id: 1, name: '捣蛋鬼', en: 'Tricksters', color: '#ff8a1f', dark: '#8f3d06' },
];
/** WEAPONS 之外的三件：slot 4 镰刀（捣蛋鬼专用），slot 5 圣诞星炮（最后一战），slot 6 榴弹炮（人类副武器） */
export const XARMS = [
  {
    id: 'scythe', name: '南瓜镰刀', en: 'Pumpkin Scythe', cost: 0, melee: true,
    windup: 0.22, reach: 2.3, arc: 110, interval: 0.85, dmg: 0,
    speed: 1, gravity: 0, radius: 0, spread: 0, bloom: 0, headMul: 1,
    mag: Infinity, reload: 0, snowPerRound: 0, move: 1, knock: 3.2, range: 2.3, noise: 22,
  },
  {
    id: 'super', name: '圣诞星炮', en: 'Star Cannon', cost: 0, pierce: true,
    dmg: 30, splash: 22, splashMin: 8, splashRadius: 2.4, selfMul: 0,
    speed: 64, gravity: 3, radius: 0.16,
    interval: 0.15, spread: 0.01, bloom: 0.002, headMul: 1.2,
    mag: Infinity, reload: 0, snowPerRound: 0, move: 1, knock: 7, range: 70, noise: 40, kind: 'star',
  },
  {
    // 人类副武器：开局就有。落在准星指的地方，弹两下，出膛 fuse 秒后爆炸；重在推开，不重伤害
    id: 'nade', name: '榴弹炮', en: 'Grenade Launcher', cost: 0, noSelf: true, kind: 'nade', hold: true,
    dmg: 0, splash: 15, splashMin: 6, splashRadius: 4.4, selfMul: 0,
    speed: 18, gravity: 16, radius: 0.15, fuse: 1.5, lob: 26, bounce: 0.36, grip: 0.76,
    interval: 0.8, spread: 0, bloom: 0, headMul: 1,
    mag: 3, reload: 2.1, snowPerRound: 6, move: 0.96, knock: 13, knockMin: 0.4, range: 26, noise: 40,
  },
];
/** 按 slot 查武器：0–3 为 WEAPONS，4–6 为 XARMS */
export const armOf = (slot) => (slot < WEAPONS.length ? WEAPONS[slot] : XARMS[slot - WEAPONS.length]);
export const SLOT_SCYTHE = 4, SLOT_SUPER = 5, SLOT_NADE = 6;

export const XMAS = {
  hearts: 2,             // 人类初始心数：挨两下就被感染
  hurtGuard: 3.5,         // 挨打后无敌秒数
  hurtRush: 1.8,         // 挨打后加速秒数
  hurtRushMul: 1.3,
  startTier: 1, startSnow: 60,
  combo: 2,              // 真人连杀合并选卡的读条秒数（设置里可关）
  ghoulHp: 28, ghoulStep: 10,   // 捣蛋鬼 maxHp = ghoulHp + ghoulStep × 自己倒下次数
  ghoulSpeed: 0.78, swingMove: 0.55,
  stagger: { time: 0.35, slow: 0.35 },   // 被雪球打中后短暂踉跄（减速）
  gloat: 1.4,             // 砍中人后偷笑的秒数：几乎走不动，也不能出手
  ghoulRespawn: 11,
  // 真人当捣蛋鬼时的手感：跑得更快、几乎不僵直、很快复活、血量乘 hp；AI 用上面的数值
  // stag 中弹减速；lunge 挥刀时朝近处目标突进的距离、半角与速度；pounceAim 飞扑自动对准的半角；hitR 飞扑命中半径
  hero: { speed: 1.06, gloat: 0.35, respawn: 3.5, hp: 2, stag: 0.12, lunge: { dist: 4.6, cone: 1.05, speed: 9 }, pounceAim: 0.6, hitR: 1.35 },
  // 联机时真人捣蛋鬼越多，hero 的加强越弱：数值 = many + (hero - many) / n²，n 为真人捣蛋鬼人数（人类那边还有真人时再加 0.5）
  many: { speed: 0.86, gloat: 1.2, respawn: 8, hp: 0.85, stag: 0.3, lunge: { dist: 2.8, cone: 0.75, speed: 7 }, pounceAim: 0.35, hitR: 1.08 },
  // 真人捣蛋鬼的大招（三选一，对全队生效）。每倒下一次升 1 级：xxUp 是每级增量；cool 冷却，每级减 coolUp，最低 coolMin；refund 倒下时返还的冷却
  ult: {
    max: 8, coolUp: 0.5, coolMin: 12, refund: 5,
    pvp: { cool: 1.8, dur: 0.75, power: 0.6 },   // 联机时人类那边还有真人：冷却、持续、强度各乘这么多
    rush: { cool: 16, dur: 6, durUp: 0.2, speed: 0.32, speedUp: 0.012, rate: 1.4 },   // 全队加速、出刀更快，不怕减速和冰冻
    ghost: { cool: 16, dur: 5.4, durUp: 0.2, cut: 0.58, cutUp: 0.03, see: 6 },          // 全队减伤，see 米外的人类看不见
    call: { cool: 15, n: 5, nUp: 1, heal: 0.85, healUp: 0.05, rush: 4, speed: 0.25, rate: 1.3 },             // 倒下的队友在身边复活，全队回血，再小跑一阵
  },
  spawnAway: 26,         // 捣蛋鬼复活点离任何人类至少这么远
  pounce: { dist: 6, time: 0.3, cool: 7, hitR: 1.05 },
  // 玩家当人类时，AI 捣蛋鬼按难度再乘这些系数（近战只靠反应快慢拉不开差距）；全 AI 时不用
  level: { easy: { hp: 0.9, speed: 0.96, respawn: 1.25, dmg: 0.8 }, normal: { hp: 1.2, speed: 1.05, respawn: 0.85, dmg: 1 }, hard: { hp: 1.6, speed: 1.12, respawn: 0.6, dmg: 1.15 }, nightmare: { hp: 2.6, speed: 1.26, respawn: 0.4, dmg: 1.6 } },   // dmg：最后一战里砍掉的血
  // 玩家在捣蛋鬼一边时，AI 捣蛋鬼队友的系数：难度越高人类打得越准，队友要跟着变强，否则高难度没法赢
  ally: { easy: { hp: 0.9, speed: 0.95, respawn: 1.3 }, normal: { hp: 1, speed: 1, respawn: 1 }, hard: { hp: 1.4, speed: 1.05, respawn: 0.8 }, nightmare: { hp: 2.2, speed: 1.15, respawn: 0.55 } },   // hp 对玩家自己也生效
  turn: 2,               // 被感染后原地变身的秒数
  cocoaRush: 5, giftSnow: 45,
  final: { time: 60, hp: 275, heartHp: 50, perReal: 35, slash: 70, pounce: 45, speed: 1, respawn: 4.5, blast: 14, daze: 2.4, guard: 0.35, heroGuard: 0.9 },   // blast/daze：开场冲击波半径与定住秒数；guard/heroGuard：每次挨打后的无敌秒数，AI / 真人；perReal：联机时从第二名真人捣蛋鬼起，每名给最后一人加的血
    // speed/respawn：最后一战里捣蛋鬼全员亢奋，跑得更快、回来得更快
  pal: { orbit: 5, turret: 3.5, life: 7 },   // 环绕雪球每下伤害、炮台每发伤害、炮台停留秒数
  tooFewWin: 2,          // 到时仍有这么多人类：人类胜
};

// AI 难度（用法见 js/sim/bots.js）
//  react 看见敌人到开始瞄准的秒数区间；turn 转身角速度上限 rad/s；aim 收敛速度；err 瞄准误差（弧度，1σ）；settle 误差稳定下来的秒数
//  lead 提前量熟练度 0–1；vlag 对目标变向的反应滞后；pace 出手间隔倍率；burst 步枪连发数；rest 连发间歇；head 瞄头概率
//  charge 徒手蓄力区间；think 决策间隔；strafe 横移幅度；dodge 闪避概率；cover 装填/残血时找掩体的概率；crowd 同时盯住同一个真人的上限；sight 视距
export const DIFFICULTY = {
  easy: { name: '轻松', en: 'Easy', react: [1.2, 2], turn: 3, aim: 3, err: 0.16, settle: 2.2, lead: 0.2, vlag: 0.7, pace: 2.3, burst: [2, 4], rest: [1.1, 2], head: 0, charge: [0.1, 0.5], think: 0.9, strafe: 0.35, dodge: 0.02, cover: 0.25, crowd: 1, sight: 32 },
  normal: { name: '普通', en: 'Normal', react: [0.85, 1.45], turn: 4, aim: 4.2, err: 0.12, settle: 1.8, lead: 0.36, vlag: 0.54, pace: 1.9, burst: [3, 5], rest: [0.8, 1.5], head: 0, charge: [0.2, 0.7], think: 0.7, strafe: 0.5, dodge: 0.08, cover: 0.4, crowd: 1, sight: 38 },
  hard: { name: '困难', en: 'Hard', react: [0.55, 1], turn: 5.2, aim: 5.6, err: 0.076, settle: 1.35, lead: 0.58, vlag: 0.4, pace: 1.48, burst: [4, 7], rest: [0.5, 1.05], head: 0.05, charge: [0.35, 0.95], think: 0.5, strafe: 0.7, dodge: 0.22, cover: 0.65, crowd: 2, sight: 46 },
  nightmare: { name: '噩梦', en: 'Nightmare', react: [0.2, 0.38], turn: 8.5, aim: 10, err: 0.028, settle: 0.5, lead: 0.95, vlag: 0.17, pace: 1.03, burst: [7, 14], rest: [0.15, 0.45], head: 0.3, charge: [0.75, 1], think: 0.3, strafe: 1, dodge: 0.7, cover: 0.95, crowd: 4, sight: 60 },
};
/** 噩梦难度的解锁条件：在困难难度累计赢这么多场（个人战、团队战都算） */
export const NIGHTMARE_WINS = 3;
export const nightmareOpen = (settings) => (settings.hardWins || 0) >= NIGHTMARE_WINS;

export const BOT_NAMES = ['铃铛', '姜饼', '松果', '拐杖糖', '小鹿', '雪绒', '槲寄生', '热可可', '棉花糖', '圣诞袜', '雪橇', '红手套', '冬青', '肉桂卷', '蜡烛', '胡桃夹子'];
export const BOT_NAMES_EN = ['Jingle', 'Ginger', 'Pinecone', 'Candy Cane', 'Dasher', 'Flurry', 'Mistletoe', 'Cocoa', 'Marshmallow', 'Stocking', 'Sleigh', 'Mittens', 'Holly', 'Cinnamon', 'Candle', 'Nutcracker'];

// ---------- 联机（见 docs/ONLINE.md） ----------
/** 联机服务器地址，例如 'https://snowball-town.example.workers.dev'；留空则大厅不显示联机入口 */
export const ONLINE_URL = '';
