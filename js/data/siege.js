// 无尽抵御的全部内容与数值：塔、炮塔、设施、武器、陷阱、道具、捣蛋鬼、波次。
// 逻辑在 js/sim/siege*.js，说明与来由见 docs/ENDLESS.md。每一项都有 name/en（名字）和 desc/den（说明）。
// 时间单位秒，长度米，雪量与其他模式相同（背包 0–200）。

/** 守住这么多波算赢，用在小结画面和金币结算 */
export const SIEGE_WIN = 10;
/** 特效的分量：只管热闹，不影响胜负。画面和声音要对得上，所以放在一起 */
export const SHOW = {
  fireworks: (n) => (n % 10 === 0 ? 14 : n % 5 === 0 ? 8 : 4),   // 守住第 n 波放几朵烟花
  gap: 0.3, rise: 0.8,                                          // 两朵之间隔多久、从升空到炸开多久
  budget: { high: 1500, medium: 1000, low: 500 },               // 每秒大约最多撒多少颗粒子，超过就自动变稀
};

export const SIEGE = {
  seats: 5,                 // 四座炮塔各一名炮手，加塔中心一名指挥
  first: 45, rest: 50,      // 第一波之前、两波之间的备战秒数；所有人都按了“准备好了”就提前开始
  warn: 4,                  // 提前开始时的倒数
  coins: 200,               // 开局每人的金币
  bonus: (w) => 40 + w * 8, // 撑过一波，每人得到的金币
  assist: 0.5,              // 助攻拿到的金币比例（倒下前 8 秒内出过两成以上的力，或者当时在指挥）；托管炮塔打倒的由所有人平分，巨人和飞艇人人都拿整份
  alive: 24,                // 场上同时最多几个捣蛋鬼，其余排队
  most: 46, mostUp: 9,      // 一波最多来多少个、每多一名真人再加几个；份量用不完时改为更结实、金币也更多，不靠数量淹没
  down: (w) => Math.min(16, 5 + w * 0.5),   // 倒下后多少秒回到塔上
  share: 0.45, crowd: 0.38, bossCrowd: 0.45, // 每多一名真人：共建价格、捣蛋鬼数量、巨人血量各多这么多
  load: [5, 2.3, 0.17],     // 每波的份量：常数、每波多多少、按平方再多多少
  mend: 0.45,               // 守住一波后，塔自己修好损失的几成
  step: 50,                 // 联机时共建，一次投这么多
  rush: 75,                 // 最后几个捣蛋鬼拖得太久就加速冲过来
};

/** 塔的等级没有上限：1–6 级照表来，再往上每级固定加一些 */
export const towerAt = (list, lv) => list[Math.min(lv, list.length) - 1];
export const towerHp = (lv) => towerAt(TOWER.hp, lv) + TOWER.more.hp * Math.max(0, lv - TOWER.hp.length);
export const towerCost = (lv) => (lv <= TOWER.up.length ? TOWER.up[lv - 1] : TOWER.up[TOWER.up.length - 1] * TOWER.more.cost ** (lv - TOWER.up.length));
export const towerDmg = (lv) => 1 + TOWER.more.dmg * Math.max(0, lv - TOWER.hp.length);

export const TOWER = {
  y: 4.6, rail: 0.95,                            // 平台高度、栏杆高度
  half: [3.4, 4.1, 4.8, 5.4],                    // 平台半边长：第 0–3 次扩建
  slots: [0, 2, 4, 4],                           // 扩建后能放几件设施（在四个角上）
  hp: [800, 1050, 1350, 1700, 2100, 2600],        // 1–6 级的塔的最大耐久。6 级以后没有上限，见 more
  extHp: 0.08,                                   // 每次扩建再加这么多耐久上限
  snow: [6, 9, 12, 15, 18, 22],                  // 站在塔上每秒自动恢复的雪
  traps: [5, 7, 9, 11, 13, 15],                  // 陷阱数量上限（联机时每多一人再加 2）
  arms: [2, 3, 4, 5, 5, 5],                      // 个人武器最高能升到几级
  guns: [2, 2, 3, 4, 4, 4],                      // 炮塔最高能升到几级
  up: [0, 220, 380, 600, 900, 1300],             // 升到该级的价格
  more: { hp: 320, dmg: 0.1, cost: 1.16 },       // 6 级以后每升一级：耐久多多少、炮塔和武器的伤害多几成、价格是上一级的几倍
  ext: [0, 160, 320, 520],                       // 扩建的价格
  fix: 1.1,                                      // 修塔：每 1 点耐久多少金币的倒数，即 1 金币修这么多
  // 转动的塔角把够得着的捣蛋鬼甩出去：转多快才算、比塔角多够多远、伤害、甩出去的速度（向外、顺着转动、向上）、晕多久、同一个多久才能再甩一次
  fling: { min: 0.3, reach: 1.2, dmg: 14, out: 8.5, side: 3.5, up: 5.2, stun: 1, every: 3.2 },
  // 塔檐积雪：这一波里耐久第一次掉到这些比例时，积雪滑落，把塔脚周围的捣蛋鬼冲开并冻住
  slide: { at: [0.6, 0.35, 0.15], r: 8, dmg: 45, out: 9, up: 5, freeze: 2.6 },
  spin: { max: 0.95, acc: 2.4, crew: 0.5 },      // 整座塔转动：最快每秒多少弧度、起步和停下的快慢；没人指挥时炮手也能转，但只有这么多倍的速度
};

// ---------- 炮塔（四边各一座） ----------
// auto：托管时的射速倍率。用户定的标准：托管的威力是真人新手的八成（node tools/siege-sim.mjs duel 里 auto 与 easy 之比），改了这里的数字要重新量
export const GUNS = {
  hail: { id: 'hail', name: '冰雹机炮', en: 'Hail Gun', desc: '连发冰雹，打得远，最会打飞在天上的', den: 'Rapid hail with long reach. Best against flyers', cost: 120, up: [0, 150, 260, 420], auto: 0.58, range: 38, speed: 74, gravity: 3, dmg: 13, every: 0.115, spread: 0.012, heat: 0.021, air: true, slot: 7 },
  mortar: { id: 'mortar', name: '雪球臼炮', en: 'Snow Mortar', desc: '抛出大雪球，一炸一大片；打不着天上的，也打不了脚下的', den: 'Lobs a big snowball that bursts wide. Cannot reach flyers or the tower foot', cost: 150, up: [0, 180, 300, 480], auto: 1, range: 44, min: 6.5, speed: 24, gravity: 22, dmg: 66, splash: 3.4, every: 1.25, spread: 0.008, heat: 0.17, air: false, slot: 8 },
  beam: { id: 'beam', name: '极光射线', en: 'Aurora Ray', desc: '一道不断的冷光，会在附近几个之间跳，还能冻住他们；射程短', den: 'A steady cold ray that leaps between nearby tricksters and chills them. Short reach', cost: 170, up: [0, 200, 330, 520], auto: 0.525, range: 25, dmg: 46, every: 0.1, heat: 0.021, air: true, chain: [1, 2, 3, 4], chill: 16, slot: 9 },
};
export const GUN_IDS = ['hail', 'mortar', 'beam'];
export const GUN = {
  lv: [1, 1.55, 2.3, 3.3],                       // 各级伤害倍率
  arc: Math.PI / 3,                              // 炮口左右能转的半角：每座炮塔管 120 度，其余的方向靠转动塔身
  turn: 5.2, pitch: [-1.42, 1.25],                // 真人炮手的转速、俯仰范围
  man: 1.55,                                     // 有人操作时的伤害倍率：坐上去才发挥得出全部威力
  // 托管：伤害倍率、转速、瞄准误差（弧度）、提前量、换目标要多久
  auto: { dmg: 1.3, turn: 2.2, err: 0.022, lead: 0.85, react: 0.36 },
  helm: 1.25, mark: 1.18,                        // 有人指挥时的转速倍率；打被标记的目标的伤害倍率
  cool: 0.3, over: 2.2,                          // 每秒散热；过热后要停几秒
  up: 0.95, out: 0.35,                           // 炮口离平台的高度、炮塔中心比栏杆往外多少
};

// ---------- 设施（四个角） ----------
export const FACS = {
  stove: { name: '暖炉', en: 'Stove', desc: '塔上的人会慢慢回暖，倒下后回来得更快', den: 'Warms everyone on the tower and shortens the wait after a fall', cost: [110, 180, 300], v: [5, 9, 14] },
  maker: { name: '造雪机', en: 'Snow Maker', desc: '塔上的雪恢复得更快', den: 'Snow refills faster on the tower', cost: [100, 170, 280], v: [0.4, 0.75, 1.15] },
  bench: { name: '工匠台', en: 'Workbench', desc: '塔会一直慢慢自己修补', den: 'The tower slowly mends itself', cost: [140, 230, 380], v: [1.6, 3.2, 5.5] },
  flag: { name: '号令旗', en: 'Rally Flag', desc: '所有炮塔打得更快', den: 'Every turret fires faster', cost: [150, 240, 400], v: [0.1, 0.18, 0.26] },
  bell: { name: '许愿铃', en: 'Wishing Bell', desc: '每个人拿到的金币更多', den: 'Everyone earns more coins', cost: [130, 210, 340], v: [0.12, 0.2, 0.28] },
  scope: { name: '瞭望镜', en: 'Spyglass', desc: '炮塔打得更远，手里的武器打脑袋更疼', den: 'Turrets reach farther and your headshots hit harder', cost: [110, 180, 300], v: [0.14, 0.24, 0.34] },
};
export const FAC_IDS = Object.keys(FACS);

// ---------- 个人：武器、雪芯、棉衣 ----------
export const ARMS = {                             // 键是武器的 slot
  1: { cost: 0 }, 2: { cost: 160 }, 3: { cost: 240 }, 6: { cost: 140 },
};
export const ARM = { lv: [1, 1.35, 1.8, 2.4, 3.2], up: [0, 70, 130, 220, 340], mag: [1, 1.15, 1.3, 1.45, 1.6], base: { 0: 1, 1: 1, 2: 1, 3: 0.95, 6: 2.6 } };   // base：换成打捣蛋鬼时的伤害倍率
export const CORES = {
  frost: { name: '霜雪芯', en: 'Frost Core', desc: '打中会变冷，冷透了就冻住', den: 'Hits chill. A fully chilled trickster freezes', cost: 120 },
  ember: { name: '炭火芯', en: 'Ember Core', desc: '打中会着火；打在冻着的身上会炸开', den: 'Hits burn. Burning a chilled trickster makes it burst', cost: 120 },
  spark: { name: '电光芯', en: 'Spark Core', desc: '每隔几下放一道电，沿着变冷的捣蛋鬼跳', den: 'Every few hits a spark leaps, and leaps farther between chilled tricksters', cost: 120 },
};
export const CORE_IDS = Object.keys(CORES);
export const COAT = { cost: [90, 160, 260], hp: 30 };   // 每件棉衣加多少体温上限

// ---------- 陷阱：放在塔外的地面上 ----------
// r 触发或作用半径；life 总共能作用多少“个·秒”（或次数）
export const TRAPS = {
  frost: { name: '冰霜垫', en: 'Frost Mat', desc: '踩上去越走越慢，最后冻住', den: 'Slows whoever steps on it and finally freezes them', cost: 35, r: 1.8, life: 26, chill: 34, slow: 0.4 },
  syrup: { name: '糖浆洼', en: 'Syrup Puddle', desc: '粘住脚；着了火会烧成一片', den: 'Sticky underfoot. Set it alight and the fire spreads', cost: 30, r: 2.2, life: 34, slow: 0.62 },
  ember: { name: '炭火盆', en: 'Brazier', desc: '路过的都会着火', den: 'Sets passers-by alight', cost: 45, r: 2, life: 26, burn: 9 },
  lights: { name: '彩灯电网', en: 'Shock Lights', desc: '每隔一会儿电一下附近的捣蛋鬼', den: 'Zaps nearby tricksters every moment or so', cost: 55, r: 2.6, life: 16, every: 1.1, dmg: 22, n: 3 },
  snowman: { name: '雪人炸弹', en: 'Snowman Bomb', desc: '靠近就炸，炸冻住的伤害加倍', den: 'Bursts when approached. Double damage to the frozen', cost: 45, r: 1.7, life: 1, dmg: 130, blast: 3.8 },
  spring: { name: '弹簧礼盒', en: 'Spring Box', desc: '把他们弹回去，能弹好几次', den: 'Launches them back the way they came, several times', cost: 40, r: 1.2, life: 7, every: 2, push: 11, dmg: 14 },
  wall: { name: '姜饼路障', en: 'Gingerbread Wall', desc: '挡住去路，要砸开才能过', den: 'Blocks the way until they break it', cost: 40, r: 1.5, life: 1, hp: 240, hx: 1.5, hz: 0.3, h: 1.25 },
};
export const TRAP_IDS = Object.keys(TRAPS);
export const TRAP = { near: 0.6, far: 26, gap: 1.5, lv: 0.22 };   // 离塔角扫过的圈子至少多远、离塔心最远多远；两个陷阱之间的间隔；塔每升一级，陷阱伤害加这么多

// ---------- 道具：放进口袋，随时用 ----------
export const ITEMS = {
  cocoa: { name: '热可可', en: 'Hot Cocoa', desc: '回 70 点体温，多的变成护盾', den: 'Restores 70 warmth, extra becomes a shield', cost: 25, heal: 70, cool: 1 },
  flask: { name: '雪壶', en: 'Snow Flask', desc: '马上得到 140 份雪', den: 'Gain 140 snow at once', cost: 20, snow: 140, cool: 1 },
  chime: { name: '冰封铃', en: 'Freezing Chime', desc: '塔周围的捣蛋鬼全部冻住一小会儿', den: 'Freezes every trickster around the tower for a moment', cost: 60, r: 15, time: 2.6, cool: 3 },
  works: { name: '礼花齐射', en: 'Firework Volley', desc: '朝准星指的地方落下六发礼花', den: 'Six fireworks fall where you aim', cost: 80, n: 6, dmg: 95, r: 3.6, cool: 3 },
  kit: { name: '修理包', en: 'Repair Kit', desc: '塔马上恢复两成耐久，打着的时候也能用', den: 'Mends a fifth of the tower at once, even mid-wave', cost: 70, fix: 0.2, cool: 6 },
  sock: { name: '幸运袜', en: 'Lucky Stocking', desc: '25 秒内自己拿到的金币翻倍', den: 'Your own coins are doubled for 25 seconds', cost: 45, time: 25, cool: 1 },
};
export const ITEM_IDS = Object.keys(ITEMS);
export const BAG_MAX = 3;                         // 每种最多带几个

// ---------- 状态与组合 ----------
export const MIX = {
  slowMin: 0.35, chillFade: 9, freeze: 2, thaw: 40,   // 冷意每秒消退；满 100 冻住几秒，化开后留多少冷意
  burn: 4, burnK: 1.8,                           // 着火几秒；踩着糖浆着火时的倍率
  burst: 46, burstR: 2.6,                        // 冰火炸裂：一次伤害与半径
  spread: 2.4,                                   // 糖浆上的火会烧到多远
  zap: 20, zapR: 5, zapN: 2,                     // 电光：伤害、每跳距离、跳几个（变冷的再多跳两个）
  shatter: 2,                                    // 爆炸打在冻住的身上的倍率
  stun: 0.5,
};

// ---------- 捣蛋鬼 ----------
// size 体型；reach 够得着多远；every 出手间隔；cost 占多少波次预算；from 第几波开始出现；coin 打倒的金币
export const MOBS = [
  { id: 'imp', name: '捣蛋鬼', en: 'Trickster', hp: 44, speed: 2.9, size: 1, dmg: 6, every: 1.3, coin: 10, cost: 1, from: 1 },
  { id: 'runner', name: '快腿', en: 'Runner', hp: 30, speed: 4.9, size: 0.86, dmg: 4, every: 0.9, coin: 9, cost: 1.1, from: 2 },
  { id: 'thrower', name: '投手', en: 'Thrower', hp: 48, speed: 2.7, size: 1, dmg: 9, every: 2.6, coin: 13, cost: 1.7, from: 3, stand: 12 },
  { id: 'climber', name: '攀墙手', en: 'Climber', hp: 54, speed: 3.4, size: 0.95, dmg: 13, every: 1.2, coin: 14, cost: 2, from: 4 },
  { id: 'shield', name: '锅盖兵', en: 'Lid Bearer', hp: 95, speed: 2.3, size: 1.1, dmg: 10, every: 1.5, coin: 16, cost: 2.4, from: 5, block: 0.25 },
  { id: 'flyer', name: '扫帚飞手', en: 'Broom Flyer', hp: 46, speed: 6.2, size: 0.92, dmg: 8, every: 2.4, coin: 15, cost: 2.2, from: 6, air: true },
  { id: 'bomber', name: '炸弹怪', en: 'Bomber', hp: 66, speed: 3.1, size: 1.05, dmg: 60, every: 1, coin: 17, cost: 2.6, from: 7, blast: 3 },
  { id: 'drummer', name: '鼓手', en: 'Drummer', hp: 90, speed: 2.5, size: 1.05, dmg: 0, every: 1, coin: 20, cost: 2.8, from: 8, stand: 14, aura: 8 },
  { id: 'balloon', name: '气球搬运工', en: 'Balloonist', hp: 130, speed: 2, size: 1.15, dmg: 0, every: 1, coin: 26, cost: 4, from: 9, air: true, cargo: 3 },
  { id: 'giant', name: '巨人', en: 'Giant', hp: 1000, speed: 1.45, size: 3.1, dmg: 75, every: 4.2, coin: 110, cost: 0, from: 5, boss: true },
  { id: 'ship', name: '捣蛋飞艇', en: 'Mischief Airship', hp: 1100, speed: 2.6, size: 3, dmg: 14, every: 6.5, coin: 110, cost: 0, from: 10, air: true, boss: true },
];
export const KIND = Object.fromEntries(MOBS.map((m, i) => [m.id, i]));
export const MOB = {
  radius: 0.4, height: 1.62, head: 1.12,         // 身体与头的高度，乘 size
  hpUp: 0.055, hpLate: 0.016, late: 14,          // 每波血量增加；第 late 波以后按平方再加
  dmgUp: 0.03,                                   // 每波伤害增加
  bossUp: 0.35,                                  // 每多一次巨人波，血量再乘 1 + 这么多
  chase: 7,                                      // 塔下的人离得这么近就追过去
  drum: { speed: 1.3, guard: 0.75, heal: 3 },    // 鼓声里跑得更快、更耐打、慢慢回血
  slam: { wind: 1.4, r: 4.2, hurt: 26, push: 8, stag: 0.05, stun: 2.6 },   // 巨人砸塔：抬手多久；抬手时头上挨到这么多比例的血就会被打断
  toss: { every: 9, dmg: 34, splash: 3.2, hurt: 18 },   // 巨人在路上扔大雪球
  salvo: { n: 5, warn: 1.3, r: 2.2, hurt: 22 },         // 飞艇齐射，落点先亮出来
};

// ---------- 波次 ----------
/** 这一波的预算：决定来多少、来什么 */
export const budget = (w) => SIEGE.load[0] + w * SIEGE.load[1] + w * w * SIEGE.load[2];
/** 每波的主题。mix：各种捣蛋鬼的比重；dirs：从几个方向来 */
export const THEMES = {
  mix: { name: '混编来袭', en: 'Mixed Raid', from: 1, dirs: 2, mix: { imp: 5, runner: 2, thrower: 2, climber: 1, shield: 1 } },
  rush: { name: '快腿冲锋', en: 'Runner Rush', from: 2, dirs: 2, mix: { runner: 7, imp: 2 } },
  pitch: { name: '投手列阵', en: 'Pitcher Line', from: 3, dirs: 2, mix: { thrower: 5, imp: 2, shield: 2 } },
  climb: { name: '攀墙突袭', en: 'Wall Scalers', from: 4, dirs: 3, mix: { climber: 5, imp: 3 } },
  lids: { name: '锅盖方阵', en: 'Lid Phalanx', from: 6, dirs: 1, mix: { shield: 5, thrower: 3, drummer: 1 } },
  sky: { name: '空中来客', en: 'From the Sky', from: 6, dirs: 2, mix: { flyer: 6, balloon: 1.5, imp: 2 } },
  boom: { name: '爆破小队', en: 'Demolition Crew', from: 7, dirs: 2, mix: { bomber: 4, runner: 3, shield: 1 } },
  band: { name: '敲锣打鼓', en: 'Marching Band', from: 8, dirs: 1, mix: { drummer: 2, imp: 5, shield: 2, climber: 2 } },
  ring: { name: '四面合围', en: 'Encircled', from: 9, dirs: 4, mix: { imp: 4, runner: 3, climber: 3, flyer: 2, bomber: 1 } },
};
export const THEME_IDS = Object.keys(THEMES).concat('giant', 'ship', 'duo');
export const BOSS_THEMES = {
  giant: { name: '巨人来了', en: 'The Giant', boss: ['giant'], dirs: 2, mix: { imp: 4, thrower: 2, shield: 1 } },
  ship: { name: '飞艇压境', en: 'The Airship', boss: ['ship'], dirs: 2, mix: { flyer: 3, runner: 3, climber: 2 } },
  duo: { name: '巨人与飞艇', en: 'Giant and Airship', boss: ['giant', 'ship'], dirs: 3, mix: { imp: 3, flyer: 3, shield: 2, bomber: 2, climber: 1 } },
};
export const themeOf = (id) => THEMES[id] || BOSS_THEMES[id];
/** 四个方向：下标 0 北 1 东 2 南 3 西，与炮塔的编号一致 */
export const SIDES = [{ x: 0, z: -1, yaw: 0, name: '北', en: 'North' }, { x: 1, z: 0, yaw: -Math.PI / 2, name: '东', en: 'East' }, { x: 0, z: 1, yaw: Math.PI, name: '南', en: 'South' }, { x: -1, z: 0, yaw: Math.PI / 2, name: '西', en: 'West' }];
