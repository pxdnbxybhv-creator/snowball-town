// 宠物表与饲养规则：服务器和页面共用。模型和动作在 js/home/pets.js。
export const PETS = [
  { id: 'cat', name: '橘猫', en: 'Ginger cat', price: 400, say: ['喵', 'Meow'], speed: 0.9 },
  { id: 'dog', name: '柴犬', en: 'Shiba', price: 400, say: ['汪', 'Woof'], speed: 1.25 },
  { id: 'bunny', name: '雪兔', en: 'Snow bunny', price: 350, say: ['嗅嗅', 'Sniff'], speed: 1.0, hop: true },
  { id: 'penguin', name: '小企鹅', en: 'Penguin', price: 500, say: ['嘎', 'Honk'], speed: 0.6 },
  { id: 'fox', name: '白狐', en: 'Arctic fox', price: 650, say: ['嘤', 'Yip'], speed: 1.2 },
  { id: 'fawn', name: '小驯鹿', en: 'Reindeer fawn', price: 800, say: ['呦', 'Bleat'], speed: 1.05 },
];
export const PET = Object.fromEntries(PETS.map((p) => [p.id, p]));
export const FOODS = [
  { id: 'biscuit', name: '姜饼干', en: 'Ginger biscuit', price: 8, full: 25, love: 2 },
  { id: 'stew', name: '热肉汤', en: 'Warm stew', price: 20, full: 60, love: 5 },
  { id: 'feast', name: '圣诞大餐', en: 'Christmas feast', price: 45, full: 100, love: 12 },
];
export const FOOD = Object.fromEntries(FOODS.map((x) => [x.id, x]));
/** hungry：每小时饿掉多少；每天前几次抚摸、喂食会涨亲密度；饿不死，只是没精神 */
export const CARE = { hungry: 3, pats: 5, patLove: 1, meals: 4, max: 5 };
/** 亲密度等级需要的点数，0 级到 5 级 */
export const LOVE = [0, 10, 30, 70, 140, 240];
export const loveLevel = (v) => { let n = 0; while (n + 1 < LOVE.length && v >= LOVE[n + 1]) n++; return n; };
/** 现在的饱食度：f 为上次记录的值，t 为当时的服务器时间（毫秒） */
export const fullness = (p, now) => Math.max(0, Math.min(100, p.f - ((now - p.t) / 3600e3) * CARE.hungry));
