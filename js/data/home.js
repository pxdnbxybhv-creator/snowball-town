// 家园的规则数字：服务器和页面共用。改这里就能调整金币、签到、礼物与好友的上限。
const MIN = 60e3, HOUR = 3600e3;
/** 每天从北京时间零点算起 */
export const dayOf = (now) => Math.floor((now + 8 * HOUR) / (24 * HOUR));
/** 连续签到 7 天一轮，断了从第一天重来 */
export const CHECK = [60, 70, 80, 90, 100, 120, 200];
/**
 * 对局金币。online：两名以上真人的联机局，由服务器结算；solo：单机，或联机但只有自己一个真人。
 * play 参与奖，win 服务器模拟的对局获胜再加，ko 每次击倒（最多算 kos 次），cap 每天上限，need 至少在场多少秒，gap 两次领取至少隔多久
 */
export const PAY = {
  online: { play: 40, win: 40, ko: 3, kos: 15, cap: 600, need: 45 },
  solo: { play: 15, win: 15, ko: 1, kos: 10, cap: 200, need: 45, gap: 60e3 },
};
/** 家具小游戏：coins = 分数 ÷ per，每局最多 max；所有小游戏合计每天 GAME_CAP */
export const GAME_CAP = 120, GAME_GAP = 12e3;
export const GAMES = {
  catch: { name: '接礼物', en: 'Gift Catch', per: 6, max: 20 },
  piano: { name: '铃儿响叮当', en: 'Jingle Bells', per: 5, max: 20 },
  cards: { name: '翻牌配对', en: 'Memory', per: 5, max: 20 },
  whack: { name: '敲雪怪', en: 'Whack-a-Yeti', per: 4, max: 20 },
  darts: { name: '飞镖', en: 'Darts', per: 15, max: 20 },
};
export const coinsFor = (g, score) => (Object.hasOwn(GAMES, g) ? Math.min(GAMES[g].max, Math.floor(Math.max(0, score) / GAMES[g].per)) : 0);
/** 礼物：coin 小红包里的金币（系统出，不扣送的人）；send 每天能送几个红包；got 每天能收几个；items 每天能送几件家具；mail 没拆的礼物最多存几件 */
export const GIFT = { coin: 20, send: 10, got: 5, items: 10, mail: 40 };
/** 好友：friends 好友上限，asks 待处理申请上限，day 每天能发几次申请，cool 被婉拒后多久能再申请；做客：guests 客人上限，invite 邀请有效期，grant 同意后多久内能进门 */
export const SOCIAL = { friends: 50, asks: 40, day: 20, cool: 24 * HOUR, guests: 5, invite: 10 * MIN, grant: 30 * MIN };
/** 随礼物附带的话，固定几句 */
export const WORDS = [['圣诞快乐！', 'Merry Christmas!'], ['谢谢你陪我打雪仗。', 'Thanks for the snowball fights.'], ['这个很配你的小屋。', 'This would look lovely in your home.'], ['下次一起玩。', 'Let’s play again soon.'], ['新年好！', 'Happy New Year!'], ['给你的宠物带了好吃的。', 'A little treat for your pets.']];
/** 做客时的表情 */
export const EMOTES = ['wave', 'cheer', 'emo'];
