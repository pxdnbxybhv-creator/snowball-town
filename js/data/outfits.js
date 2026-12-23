// 服装、表情与成就的纯数据（无 three 依赖）。界面、角色模块、js/core/progress.js 都读这一份。
// look = { head, face, neck, body, back, feet, mood }，值为下面的 id，空串表示用角色自带的样子。
export const SLOTS = [
  { id: 'head', name: '头饰', en: 'Hat' },
  { id: 'face', name: '脸部', en: 'Face' },
  { id: 'neck', name: '颈饰', en: 'Neck' },
  { id: 'body', name: '外套', en: 'Coat' },
  { id: 'back', name: '背饰', en: 'Back' },
  { id: 'feet', name: '鞋子', en: 'Shoes' },
];

export const ITEMS = [
  { id: 'santa', slot: 'head', name: '圣诞老人帽', en: 'Santa Hat' },
  { id: 'tree', slot: 'head', name: '圣诞树帽', en: 'Tree Hat' },
  { id: 'crown', slot: 'head', name: '冰雪王冠', en: 'Ice Crown' },
  { id: 'rednose', slot: 'face', name: '红鼻子', en: 'Red Nose' },
  { id: 'shades', slot: 'face', name: '星星眼镜', en: 'Star Glasses' },
  { id: 'beard', slot: 'face', name: '白胡子', en: 'White Beard' },
  { id: 'bells', slot: 'neck', name: '铃铛项圈', en: 'Bell Collar' },
  { id: 'lights', slot: 'neck', name: '彩灯围脖', en: 'Light String' },
  { id: 'sweater', slot: 'body', name: '丑毛衣', en: 'Ugly Sweater' },
  { id: 'comet', slot: 'body', name: '星空外套', en: 'Starry Coat' },
  { id: 'suit', slot: 'body', name: '圣诞老人装', en: 'Santa Suit' },
  { id: 'canes', slot: 'back', name: '交叉拐杖糖', en: 'Candy Canes' },
  { id: 'sack', slot: 'back', name: '礼物袋', en: 'Gift Sack' },
  { id: 'wings', slot: 'back', name: '天使翅膀', en: 'Angel Wings' },
  { id: 'bunny', slot: 'feet', name: '兔子棉鞋', en: 'Bunny Slippers' },
  { id: 'curly', slot: 'feet', name: '精灵卷头鞋', en: 'Elf Shoes' },
  { id: 'skates', slot: 'feet', name: '冰刀鞋', en: 'Ice Skates' },
];

/** 表情：一开始就全部可选。选中的表情会一直挂在脸上，对局里按表情键会做出对应动作并在头顶冒气泡 */
export const MOODS = [
  { id: '', name: '自然', en: 'Natural' },
  { id: 'wink', name: '俏皮眨眼', en: 'Wink' },
  { id: 'stars', name: '星星眼', en: 'Star Eyes' },
  { id: 'tongue', name: '吐舌鬼脸', en: 'Silly Face' },
];

/** 成就：key 是累计统计里的字段（见 js/core/progress.js），达到 need 即解锁 item。按大致难度排序 */
export const ACHIEVEMENTS = [
  { id: 'first', key: 'played', need: 1, item: 'rednose', name: '初来小镇', en: 'New in Town', desc: '打完一局', den: 'Finish a match' },
  { id: 'ko10', key: 'ko', need: 10, item: 'canes', name: '开张大吉', en: 'Warmed Up', desc: '累计击倒 10 人', den: 'Get 10 KOs in total' },
  { id: 'win1', key: 'wins', need: 1, item: 'santa', name: '第一场胜利', en: 'First Win', desc: '赢下一局', den: 'Win a match' },
  { id: 'hand', key: 'handKo', need: 10, item: 'sweater', name: '手感火热', en: 'Bare Mittens', desc: '用徒手雪球击倒 10 人', den: 'Get 10 KOs with hand-packed snowballs' },
  { id: 'snow', key: 'snow', need: 2000, item: 'bunny', name: '铲雪能手', en: 'Snow Shoveler', desc: '累计收集 2000 份雪', den: 'Gather 2,000 snow' },
  { id: 'upgrade', key: 'upgrades', need: 25, item: 'bells', name: '装备升级', en: 'Gear Up', desc: '累计升级武器 25 次', den: 'Upgrade your weapon 25 times' },
  { id: 'gifts', key: 'pickups', need: 40, item: 'sack', name: '拆礼物', en: 'Gift Collector', desc: '累计拾取 40 个道具', den: 'Collect 40 pickups' },
  { id: 'regular', key: 'played', need: 10, item: 'curly', name: '小镇常客', en: 'Town Regular', desc: '打完 10 局', den: 'Finish 10 matches' },
  { id: 'heads', key: 'heads', need: 30, item: 'shades', name: '百发百中', en: 'Sharpshooter', desc: '累计命中头部 30 次', den: 'Land 30 headshots' },
  { id: 'rocket', key: 'rocketKo', need: 20, item: 'comet', name: '烟花大师', en: 'Fireworks', desc: '用火箭筒击倒 20 人', den: 'Get 20 KOs with the Snow Rocket' },
  { id: 'breaker', key: 'breaks', need: 25, item: 'tree', name: '拆迁队', en: 'Demolition Crew', desc: '打碎 25 处雪墙或雪人', den: 'Smash 25 snow walls or snowmen' },
  { id: 'streak', key: 'best', need: 6, item: 'wings', name: '势不可挡', en: 'Unstoppable', desc: '一局中连续击倒 6 人且自己没倒下', den: 'Get 6 KOs in a row without going down' },
  { id: 'team', key: 'teamWins', need: 5, item: 'lights', name: '最佳队友', en: 'Team Player', desc: '赢 5 局团队战', den: 'Win 5 Team Battles' },
  { id: 'solo', key: 'ffaWins', need: 5, item: 'beard', name: '独行侠', en: 'Lone Wolf', desc: '赢 5 局个人战', den: 'Win 5 Free-for-alls' },
  { id: 'ko150', key: 'ko', need: 150, item: 'suit', name: '雪仗传说', en: 'Town Legend', desc: '累计击倒 150 人', den: 'Get 150 KOs in total' },
  { id: 'hard', key: 'hardWins', need: 3, item: 'skates', name: '迎难而上', en: 'Hard Mode Hero', desc: '在困难难度赢 3 局', den: 'Win 3 matches on Hard' },
  { id: 'nightmare', key: 'nightmareWins', need: 1, item: 'crown', name: '噩梦终结者', en: 'Nightmare Slayer', desc: '在噩梦难度赢 1 局', den: 'Win a match on Nightmare' },
];

export const itemOf = (id) => ITEMS.find((i) => i.id === id) || null;
export const EMPTY_LOOK = { head: '', face: '', neck: '', body: '', back: '', feet: '', mood: '' };
