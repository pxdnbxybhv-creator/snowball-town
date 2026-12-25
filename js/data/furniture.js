// 家具表：服务器和页面共用同一份。价格、尺寸、能不能玩都在这里，模型在 js/home/models.js（按 id 对应）。
// kind：floor 落地 · small 小件（可以放在桌面上）· rug 地毯 · wall 挂墙 · paper 墙纸 · plank 地板
// size：[宽, 高, 深]（米），正面朝 +z；top：能放小件的台面高度；solid:false 可以穿过；act：点一下能做什么（sit / lie / light / tune / game）
// 家园接口不兼容或改动价格、尺寸后把 HOME_V 加 1，旧页面会被请去刷新。
export const HOME_V = 2;

/** 屋子内部尺寸（米），原点在地板中心；墙 0 后 1 右 2 前 3 左；门在左墙靠前的位置 */
export const ROOM = { w: 12, d: 9, h: 3.4, door: { wall: 3, z: 2.6, half: 0.62, high: 2.15 } };
export const TURN = 24;                       // 一圈分成多少格转角，每格 15°
export const CAPS = { placed: 90, same: 20, own: 300, pets: 6 };

const f = (id, cat, kind, name, en, price, size, more = {}) => ({ id, cat, kind, name, en, price, size, ...more });
export const FURNITURE = [
  // —— 坐卧
  f('bed_pine', 'seat', 'floor', '松木小床', 'Pine bed', 180, [1.3, 0.95, 2.2], { act: 'lie', seat: 0.55 }),
  f('bed_royal', 'seat', 'floor', '麋鹿大床', 'Reindeer bed', 620, [2.0, 1.75, 2.35], { act: 'lie', seat: 0.62 }),
  f('sofa_red', 'seat', 'floor', '红绒沙发', 'Red velvet sofa', 420, [2.1, 0.95, 0.95], { act: 'sit', seat: 0.46 }),
  f('armchair', 'seat', 'floor', '炉边扶手椅', 'Fireside armchair', 260, [1.0, 1.05, 0.95], { act: 'sit', seat: 0.46 }),
  f('rocker', 'seat', 'floor', '老摇椅', 'Rocking chair', 300, [0.75, 1.15, 1.0], { act: 'sit', seat: 0.46 }),
  f('stool', 'seat', 'floor', '小木凳', 'Wooden stool', 40, [0.46, 0.45, 0.46], { act: 'sit', seat: 0.45 }),
  f('bench', 'seat', 'floor', '驿站长凳', 'Station bench', 140, [1.6, 0.85, 0.55], { act: 'sit', seat: 0.45 }),
  f('beanbag', 'seat', 'floor', '雪球懒人椅', 'Snowball beanbag', 220, [1.05, 0.75, 1.05], { act: 'sit', seat: 0.4 }),
  // —— 桌柜
  f('table_round', 'table', 'floor', '小圆桌', 'Round table', 120, [1.0, 0.72, 1.0], { top: 0.72 }),
  f('table_long', 'table', 'floor', '团圆长桌', 'Feast table', 360, [2.4, 0.76, 1.0], { top: 0.76 }),
  f('stump', 'table', 'floor', '树墩茶几', 'Stump table', 90, [0.8, 0.44, 0.8], { top: 0.44 }),
  f('desk', 'table', 'floor', '写信书桌', 'Letter desk', 280, [1.5, 0.78, 0.7], { top: 0.78 }),
  f('bookshelf', 'table', 'floor', '满满书架', 'Full bookshelf', 340, [1.3, 2.05, 0.42]),
  f('wardrobe', 'table', 'floor', '彩绘衣柜', 'Painted wardrobe', 380, [1.35, 2.1, 0.65]),
  f('chest', 'table', 'floor', '旅行木箱', 'Travel chest', 150, [0.95, 0.6, 0.58], { top: 0.6 }),
  f('cabinet', 'table', 'floor', '玻璃陈列柜', 'Glass cabinet', 460, [1.1, 1.85, 0.48]),
  f('cocoabar', 'table', 'floor', '热可可吧台', 'Cocoa bar', 520, [1.9, 1.05, 0.7], { top: 1.05 }),
  // —— 灯火
  f('fireplace', 'light', 'floor', '石砌壁炉', 'Stone fireplace', 680, [1.9, 2.3, 0.7], { act: 'light', lit: [0, 0.6, 0.55, 3.2], warm: true }),
  f('stove', 'light', 'floor', '铸铁暖炉', 'Iron stove', 320, [0.8, 1.55, 0.75], { act: 'light', lit: [0, 0.55, 0.5, 2.2], warm: true }),
  f('lamp_floor', 'light', 'floor', '落地灯', 'Floor lamp', 130, [0.5, 1.65, 0.5], { act: 'light', lit: [0, 1.45, 0, 2.6] }),
  f('lamp_mush', 'light', 'small', '蘑菇台灯', 'Mushroom lamp', 110, [0.34, 0.42, 0.34], { act: 'light', lit: [0, 0.4, 0, 1.5] }),
  f('lantern', 'light', 'small', '雪夜提灯', 'Snow lantern', 80, [0.28, 0.46, 0.28], { act: 'light', lit: [0, 0.25, 0, 1.3] }),
  // —— 摆设
  f('tree', 'deco', 'floor', '圣诞树', 'Christmas tree', 480, [1.5, 2.6, 1.5], { act: 'light', lit: [0, 1.3, 0.7, 2] }),
  f('snowman', 'deco', 'floor', '不化雪人', 'Ever-snowman', 160, [0.8, 1.35, 0.8]),
  f('deer', 'deco', 'floor', '木雕驯鹿', 'Carved reindeer', 350, [0.6, 1.6, 1.35]),
  f('nutcracker', 'deco', 'floor', '胡桃夹子卫兵', 'Nutcracker guard', 300, [0.5, 1.65, 0.45]),
  f('gifts', 'deco', 'floor', '礼物堆', 'Pile of gifts', 170, [1.0, 0.75, 0.85]),
  f('sled', 'deco', 'floor', '木雪橇', 'Wooden sled', 210, [0.62, 0.55, 1.4]),
  f('holly', 'deco', 'floor', '冬青盆栽', 'Potted holly', 90, [0.6, 1.05, 0.6]),
  f('globe', 'deco', 'small', '雪花玻璃球', 'Snow globe', 150, [0.32, 0.4, 0.32]),
  f('yulecake', 'deco', 'small', '树桩蛋糕', 'Yule log cake', 60, [0.52, 0.22, 0.28]),
  f('cocoa', 'deco', 'small', '一壶热可可', 'Pot of cocoa', 50, [0.44, 0.28, 0.32]),
  f('teddy', 'deco', 'small', '小熊玩偶', 'Teddy bear', 120, [0.42, 0.5, 0.4]),
  f('gramophone', 'deco', 'small', '老唱片机', 'Gramophone', 260, [0.5, 0.75, 0.5], { act: 'tune' }),
  // —— 地毯
  f('rug_round', 'rug', 'rug', '雪花圆毯', 'Snowflake rug', 80, [2.4, 0.02, 2.4], { round: true }),
  f('rug_plaid', 'rug', 'rug', '红格长毯', 'Plaid runner', 110, [3.0, 0.02, 1.4]),
  f('rug_star', 'rug', 'rug', '夜空地毯', 'Night sky carpet', 240, [3.6, 0.02, 2.6]),
  // —— 墙面
  f('wreath', 'wall', 'wall', '松枝花环', 'Pine wreath', 70, [0.8, 0.8, 0.16]),
  f('stockings', 'wall', 'wall', '圣诞长袜', 'Stockings', 90, [1.4, 0.7, 0.14]),
  f('painting', 'wall', 'wall', '小镇雪景画', 'Painting of the town', 180, [1.3, 0.95, 0.08]),
  f('cuckoo', 'wall', 'wall', '布谷鸟钟', 'Cuckoo clock', 240, [0.6, 0.95, 0.26]),
  f('window', 'wall', 'wall', '落雪小窗', 'Snowy window', 200, [1.3, 1.3, 0.14]),
  f('bulbs', 'wall', 'wall', '彩灯串', 'String lights', 100, [2.6, 0.5, 0.1], { act: 'light', lit: [0, 0, 0.5, 1.4] }),
  // —— 游戏（点开就能玩）
  f('arcade', 'game', 'floor', '接礼物街机', 'Gift Catch arcade', 720, [0.8, 1.75, 0.85], { act: 'game', game: 'catch' }),
  f('piano', 'game', 'floor', '立式钢琴', 'Upright piano', 880, [1.6, 1.3, 0.75], { act: 'game', game: 'piano' }),
  f('cardtable', 'game', 'floor', '翻牌小桌', 'Memory card table', 380, [0.95, 0.72, 0.95], { act: 'game', game: 'cards' }),
  f('whack', 'game', 'floor', '敲雪怪机', 'Whack-a-Yeti', 560, [1.2, 1.15, 0.95], { act: 'game', game: 'whack' }),
  f('darts', 'game', 'wall', '飞镖靶', 'Dartboard', 260, [0.8, 0.8, 0.12], { act: 'game', game: 'darts' }),
  // —— 宠物用品
  f('petbed', 'pet', 'floor', '宠物软窝', 'Pet basket', 130, [0.9, 0.3, 0.8], { solid: false }),
  f('petbowl', 'pet', 'floor', '小饭盆', 'Food bowls', 50, [0.6, 0.14, 0.32], { solid: false }),
  // —— 墙纸与地板：买下后随时换
  f('paper_cream', 'room', 'paper', '奶油条纹墙', 'Cream stripes', 0, [0, 0, 0]),
  f('paper_pine', 'room', 'paper', '松林墙', 'Pine wood wall', 220, [0, 0, 0]),
  f('paper_night', 'room', 'paper', '星夜墙', 'Starry night wall', 260, [0, 0, 0]),
  f('paper_berry', 'room', 'paper', '红莓墙', 'Berry red wall', 220, [0, 0, 0]),
  f('plank_oak', 'room', 'plank', '橡木地板', 'Oak floor', 0, [0, 0, 0]),
  f('plank_dark', 'room', 'plank', '胡桃木地板', 'Walnut floor', 200, [0, 0, 0]),
  f('plank_tile', 'room', 'plank', '红白方砖', 'Red checker tiles', 240, [0, 0, 0]),
  f('plank_snow', 'room', 'plank', '白桦地板', 'Birch floor', 200, [0, 0, 0]),
];
export const ITEM = Object.fromEntries(FURNITURE.map((x) => [x.id, x]));
export const CATS = [['seat', '坐卧', 'Seats'], ['table', '桌柜', 'Tables'], ['light', '灯火', 'Lights'], ['deco', '摆设', 'Decor'], ['rug', '地毯', 'Rugs'], ['wall', '墙面', 'Walls'], ['game', '游戏', 'Games'], ['pet', '宠物', 'Pets'], ['room', '墙地', 'Room']];

/** 新家自带的东西和摆法 */
export const STARTER = { own: { bed_pine: 1, stool: 2, table_round: 1, rug_round: 1, lamp_floor: 1, wreath: 1, window: 1, paper_cream: 1, plank_oak: 1 }, coins: 300, paper: 'paper_cream', plank: 'plank_oak', lay: [{ i: 'rug_round', x: 0, z: 0.4, r: 0 }, { i: 'bed_pine', x: 5.2, z: -3.2, r: 0 }, { i: 'table_round', x: 0, z: 0.4, r: 0 }, { i: 'stool', x: -0.95, z: 0.4, r: 0 }, { i: 'stool', x: 0.95, z: 0.4, r: 0 }, { i: 'lamp_floor', x: 3.9, z: -4, r: 0 }, { i: 'window', w: 0, x: 0, y: 1.75 }, { i: 'wreath', w: 3, x: 0.6, y: 1.9 }] };
