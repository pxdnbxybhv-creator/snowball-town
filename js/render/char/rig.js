// 角色骨架与调色板的公共定义：烘焙脚本（bake/）与运行时共用，纯数据。
// 绑定姿势为 A 字站姿，正面朝 -Z，脚底在 y=0，右手为 +X。

const D = 0.62; // 上臂与铅垂线的夹角
export const ARM = { dx: Math.sin(D), dy: -Math.cos(D), up: 0.195, fore: 0.175, ang: D };
export const SHOULDER = [0.178, 0.905, 0];
export const LEG = { x: 0.098, hip: 0.485, up: 0.19, lo: 0.19, ankle: 0.105 };
export const HEAD = [0, 1.3, -0.005];

const arm = (s, t) => [s * (SHOULDER[0] + ARM.dx * t), SHOULDER[1] + ARM.dy * t, 0];

/** [名字, 父骨, 绑定位置(世界)] */
export const BONES = [
  ['hips', -1, [0, 0.5, 0]],
  ['spine', 0, [0, 0.6, 0]],
  ['chest', 1, [0, 0.8, 0]],
  ['neck', 2, [0, 1.02, 0]],
  ['head', 3, [0, 1.08, 0]],
  ['armL', 2, arm(-1, 0)], ['foreL', 5, arm(-1, ARM.up)], ['handL', 6, arm(-1, ARM.up + ARM.fore)],
  ['armR', 2, arm(1, 0)], ['foreR', 8, arm(1, ARM.up)], ['handR', 9, arm(1, ARM.up + ARM.fore)],
  ['thighL', 0, [-LEG.x, LEG.hip, 0]], ['shinL', 11, [-LEG.x, LEG.hip - LEG.up, 0]], ['footL', 12, [-LEG.x, LEG.ankle, 0]],
  ['thighR', 0, [LEG.x, LEG.hip, 0]], ['shinR', 14, [LEG.x, LEG.hip - LEG.up, 0]], ['footR', 15, [LEG.x, LEG.ankle, 0]],
  ['bag', 2, [0, 0.6, 0.17]], ['bagSnow', 17, [0, 0.88, 0.27]],
  ['tailA1', 2, [-0.13, 1.03, 0.14]], ['tailA2', 19, [-0.165, 0.92, 0.2]], ['tailA3', 20, [-0.185, 0.8, 0.225]],
  ['tailB1', 2, [0.02, 1.0, -0.19]], ['tailB2', 22, [0.045, 0.88, -0.225]],
  ['hatA', 4, [0, 1.6, 0.02]], ['hatB', 24, [0, 1.7, 0.05]], ['hatC', 25, [0, 1.75, 0.1]],
  ['hairL', 4, [-0.22, 1.16, 0.06]], ['hairR', 4, [0.22, 1.16, 0.06]],
  ['wingL', 2, [-0.06, 0.88, 0.2]], ['wingR', 2, [0.06, 0.88, 0.2]],
];
export const B = Object.fromEntries(BONES.map((b, i) => [b[0], i]));

/** 调色板下标。0–15 随角色变化，其余固定 */
export const PAL = {
  SKIN: 0, SKIN2: 1, HAIR: 2, JACKET: 3, JACKET2: 4, PANTS: 5, SCARF: 6, SCARF2: 7, ACCENT: 8, HAT: 9, HATTRIM: 10, BOOT: 11, BOOTCUFF: 12, MITT: 13, BAG: 14, LEATHER: 15,
  GOLD: 16, COAL: 17, WHITE: 18, SNOW: 19, RED: 20, GREEN: 21, ICE: 22, WOOD: 23, COPPER: 24, CARROT: 25, CREAM: 26, TINT: 27, PINK: 28,
};
export const PAL_N = 29;

/** 表面类型：决定细节贴图层、粗糙度、绒毛感等 */
export const MAT = { SKIN: 0, FACE: 1, PUFFER: 2, KNIT: 3, FUR: 4, CANVAS: 5, LEATHER: 6, HAIR: 7, METAL: 8, GLOSS: 9, WOOD: 10, SNOW: 11, CANDY: 12, FELT: 13, GLASS: 14, STRIPE: 15 };

/** 帽子骨骼是否串成一条（精灵帽尖）；其余帽子左右两件各自独立挂在头上 */
export const HAT_CHAIN = { elf: true, santa: true };

/** 各帽子活动部件（毛球、帽尖、护耳）的绑定位置，覆盖 BONES 里的默认值 */
export const HAT_BONES = {
  pom: { hatA: [0, 1.575, 0.05] },
  pom2: { hatA: [-0.165, 1.51, 0.012], hatB: [0.165, 1.51, 0.012] },
  antler: { hatA: [-0.13, 1.52, 0.0], hatB: [0.13, 1.52, 0.0] },
  tophat: { hatA: [0, 1.5, 0.02] },
  elf: { hatA: [0, 1.53, 0.05], hatB: [0.02, 1.67, 0.12], hatC: [0.05, 1.7, 0.25] },
  earflap: { hatA: [-0.262, 1.27, 0.0], hatB: [0.262, 1.27, 0.0] },
  beanie: { hatA: [0, 1.52, 0.1] },
  bear: { hatA: [-0.17, 1.5, 0.0], hatB: [0.17, 1.5, 0.0] },
  // 服装头饰
  santa: { hatA: [0.01, 1.57, 0.03], hatB: [0.06, 1.675, 0.06], hatC: [0.16, 1.675, 0.1] },
  tree: { hatA: [0, 1.6, 0.01] },
  crown: { hatA: [0, 1.5, 0] },
  pumpkin: { hatA: [0, 1.51, 0] },
};
