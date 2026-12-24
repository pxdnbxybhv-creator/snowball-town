// 给陌生人看的昵称：明显的脏话、长串数字（多半是联系方式）和网址不显示，界面会改用“玩家 3”这样的称呼。只用于公开匹配，好友房间不管。
const ZH = /傻[逼比屄叉B]|[操草肏艹日]你|你妈[逼的死]|妈[的逼]|鸡[巴吧]|[贱婊]人|婊子|狗[日逼]|[装牛]逼|屌|屄|强奸|卖淫|约炮|嫖|纳粹|希特勒|加[薇微威Vv群Qq]/;
const EN = /fuck|shit|bitch|cunt|nigg|fagg?ot|retard|whore|slut|rapis|penis|vagina|dick(?!ens)|pussy|(?<!pea|han|bab)cock(?!tail|er)|porn|hitler|nazi|killyour|kys\b/;
const LEET = { 0: 'o', 1: 'i', 3: 'e', 4: 'a', 5: 's', 7: 't', '@': 'a', $: 's', '!': 'i' };
export function safeName(name) {
  const s = name.normalize('NFKC'), flat = s.toLowerCase().replace(/[013457@$!]/g, (c) => LEET[c]).replace(/[^a-z]/g, '');
  return ZH.test(s.replace(/[\s._*\-]/g, '')) || EN.test(flat) || /\d{5,}/.test(s.replace(/\D{1,2}(?=\d)/g, '')) || /https?|www\.|\.(com|cn|net|top|xyz)/i.test(s) ? '' : name;
}
