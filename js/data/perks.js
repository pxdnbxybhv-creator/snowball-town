// 圣诞特供的肉鸽卡牌：五个分支，每支 4 张普通卡（可叠级）+ 1 张终极卡。
// 只有数据和文案；效果在 js/sim/xmas.js 里按 id 读取 lv(p, id)。
// 文案字段：name/en 卡名，desc/den 每级效果。

export const BRANCHES = [
  { id: 'rapid', name: '连发', en: 'Rapid Fire', color: '#ffc94a', icon: 'rifle' },
  { id: 'frost', name: '冰霜', en: 'Frost', color: '#8fe3ff', icon: 'flake' },
  { id: 'burst', name: '爆裂', en: 'Burst', color: '#ff6a3d', icon: 'rocket' },
  { id: 'guard', name: '守护', en: 'Guardian', color: '#ff8fb8', icon: 'heart' },
  { id: 'pal', name: '伙伴', en: 'Companions', color: '#8ddc6a', icon: 'snowman' },
];

/** 同分支普通卡累计达到这么多级后，下一次就会出现该分支的终极卡 */
export const ULT_AT = 3;

export const PERKS = [
  // 连发
  { id: 'r_dmg', b: 'rapid', max: 3, name: '压实雪球', en: 'Packed Snow', desc: '射击伤害 +30%，命中让敌人踉跄更久', den: '+30% shot damage, hits stagger foes longer' },
  { id: 'r_rof', b: 'rapid', max: 3, name: '快手', en: 'Quick Hands', desc: '射速 +25%，击倒敌人后短暂加速', den: '+25% fire rate, brief speed burst after a KO' },
  { id: 'r_mag', b: 'rapid', max: 2, name: '大弹匣', en: 'Deep Pockets', desc: '弹匣 +40%，装填快 25%，击倒敌人时自动装满', den: '+40% magazine, 25% faster reload, refills on every KO' },
  { id: 'r_multi', b: 'rapid', max: 2, name: '多重弹', en: 'Multishot', desc: '每发多射 1 颗散弹（60% 伤害）', den: 'Each shot fires 1 extra pellet (60% damage)' },
  { id: 'r_ult', b: 'rapid', ult: true, name: '暴风雪', en: 'Blizzard', desc: '射速 +35%，不耗弹药，每发再多 2 颗散弹', den: '+35% fire rate, no ammo cost, 2 more pellets per shot' },
  // 冰霜
  { id: 'f_chill', b: 'frost', max: 2, name: '寒意', en: 'Chill', desc: '命中减速 16%，持续 2 秒', den: 'Hits slow by 16% for 2 s' },
  { id: 'f_freeze', b: 'frost', max: 2, name: '冰封', en: 'Deep Freeze', desc: '命中叠寒冰，叠满冻住 1.2 秒（每级少 1 层）', den: 'Hits stack frost; full stacks freeze for 1.2 s (1 fewer stack per level)' },
  { id: 'f_shatter', b: 'frost', max: 2, name: '碎冰', en: 'Shatter', desc: '冻住的敌人受伤 +40%，被击倒时冰块四溅', den: 'Frozen foes take +40% damage and burst into ice when downed' },
  { id: 'f_aura', b: 'frost', max: 2, name: '寒气光环', en: 'Cold Aura', desc: '身边 4 米（每级 +1 米）的敌人减速 20%', den: 'Foes within 4 m (+1 m per level) are slowed by 20%' },
  { id: 'f_ult', b: 'frost', ult: true, name: '绝对零度', en: 'Absolute Zero', desc: '每 8 秒冻住身边 6 米内的敌人 1.4 秒', den: 'Every 8 s, freezes foes within 6 m for 1.4 s' },
  // 爆裂
  { id: 'b_splash', b: 'burst', max: 2, name: '雪花溅射', en: 'Splash', desc: '雪球命中时炸开一小圈，再造成 45% 伤害（2 级 65%）', den: 'Hits burst in a small ring for 45% extra damage (65% at level 2)' },
  { id: 'b_radius', b: 'burst', max: 2, name: '大范围', en: 'Big Bang', desc: '爆炸范围 +25%，雪球伤害 +35%', den: '+25% blast radius, +35% shot damage' },
  { id: 'b_knock', b: 'burst', max: 2, name: '冲击波', en: 'Shockwave', desc: '命中让敌人踉跄更久，溅射伤害 +25%', den: 'Hits stagger foes longer, +25% splash damage' },
  { id: 'b_ko', b: 'burst', max: 2, name: '击倒爆炸', en: 'Pop', desc: '击倒的捣蛋鬼会爆炸（每级更痛）', den: 'Downed tricksters explode (stronger per level)' },
  { id: 'b_ult', b: 'burst', ult: true, name: '连锁烟花', en: 'Chain Fireworks', desc: '击倒爆炸再弹出 3 枚烟花，各自再炸一次', den: 'Pops launch 3 fireworks that explode again' },
  // 守护
  { id: 'g_heart', b: 'guard', max: 2, name: '多一颗心', en: 'Extra Heart', desc: '最多心数 +1，并立刻补 1 颗；最后一战多 50 血', den: '+1 max heart, and refill 1 now; +50 HP in the last stand' },
  { id: 'g_speed', b: 'guard', max: 2, name: '轻快', en: 'Light Feet', desc: '移速 +4%', den: '+4% move speed' },
  { id: 'g_snow', b: 'guard', max: 2, name: '雪多多', en: 'Snow Saver', desc: '收集快 25%，击倒多得 15 雪', den: '25% faster gathering, +15 snow per KO' },
  { id: 'g_guard', b: 'guard', max: 2, name: '护身符', en: 'Charm', desc: '挨打后无敌多 0.2 秒', den: '+0.2 s invulnerability after a hit' },
  { id: 'g_ult', b: 'guard', ult: true, name: '圣诞天使', en: 'Christmas Angel', desc: '抵消一次致命攻击，150 秒后再次就绪', den: 'Blocks one fatal hit; ready again after 150 s' },
  // 伙伴
  { id: 'p_orbit', b: 'pal', max: 3, name: '环绕雪球', en: 'Orbiting Snowball', desc: '多 1 颗绕身旋转的雪球', den: '+1 snowball circling you' },
  { id: 'p_turret', b: 'pal', max: 2, name: '雪人炮台', en: 'Snowman Turret', desc: '击倒时放下一座雪人炮台（2 级射得更快）', den: 'Downs drop a snowman turret (fires faster at level 2)' },
  { id: 'p_dmg', b: 'pal', max: 2, name: '默契', en: 'Teamwork', desc: '伙伴伤害 +30%', den: '+30% companion damage' },
  { id: 'p_time', b: 'pal', max: 2, name: '持久', en: 'Staying Power', desc: '炮台多留 40%，雪球转得更快', den: 'Turrets last 40% longer, snowballs spin faster' },
  { id: 'p_ult', b: 'pal', ult: true, name: '雪人大军', en: 'Snowman Army', desc: '每次击倒放 2 座炮台，再多 2 颗环绕雪球', den: 'Each down drops 2 turrets, plus 2 more orbiting snowballs' },
];

export const PERK = Object.fromEntries(PERKS.map((c) => [c.id, c]));
export const branchOf = (id) => BRANCHES.findIndex((b) => b.id === PERK[id].b);
