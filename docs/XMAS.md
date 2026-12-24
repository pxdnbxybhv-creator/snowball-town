# 圣诞特供（mode: 'xmas'）

人类（6 人）用雪球武器对抗捣蛋鬼（4 人）的感染模式，击倒捣蛋鬼选能力；最后一名人类撑过 60 秒获胜。

- 代码：`js/sim/xmas.js`（规则）、`js/sim/xmasbot.js`（捣蛋鬼 AI）、`js/data/perks.js`（卡牌数据与中英文案）；参数在 `js/config.js` 的 `MODES.xmas`、`XMAS`、`XARMS`、`XTEAMS`。
- `game.js`、`bots.js` 的钩子都以 `this.x` / `m.x` 判断，个人战和团队战不受影响。
- 测试：`node --test tools/xmas.test.mjs`。平衡：`node tools/xmas-sim.mjs 100 normal 1 [only:frost]`，`XMAS_TUNE='{"ghoulHp":30}'` 可临时改参数。

## 接入要点
- 名单用 `xmasTeams(side)`（side 是 0 号玩家的阵营：0 人类，1 捣蛋鬼）；AI 用 `new Bots(match, diff, seed + 1, { relative: true })`，难度只影响玩家的敌人。
- `p.cmd.aim`：捣蛋鬼按下瞬间飞扑（模拟层按边沿触发）。触屏和键鼠都是点一下就飞扑（`main.js` 用 `act.aimHold`）；挥刀有 0.22 秒输入缓冲（`fireTap`）。
- 真人当捣蛋鬼时用 `XMAS.hero` 的手感数值（更快、几乎不僵直、很快复活），AI 用普通数值。
- 难度：`rules.level` 取 easy / normal / hard / nightmare。玩家是人类时捣蛋鬼按 `XMAS.level` 变强，玩家在捣蛋鬼一边时按 `XMAS.ally` 变强；全 AI 对局不用。平衡脚本 `tools/xmas-sim.mjs` 测的是全 AI。
- 最后一战开场有冲击波（`final.blast` 米内震开并定住 `final.daze` 秒），之后每次挨打有短暂无敌（`guard` AI / `heroGuard` 真人）。
- 大招全场只有一份：给第一个变成捣蛋鬼的真人（`m.x.ultist`；开局就选捣蛋鬼的算第一个），持有者掉线由电脑接手后才轮到下一个变的真人。单机只有一名真人，所以不受影响。
- 真人捣蛋鬼的大招：`js/data/ults.js`（文案与 `ultStat`）、`XMAS.ult`（数值；1 级就好用，每级只涨一点）。`m.x.ultOfferFor(0)` 不为空时暂停并调 `m.x.chooseUlt(0, i)`；`cmd.collect` 按下即释放，对全队生效；每倒下一次升 1 级。AI 没有大招。触屏借用收雪键。
- 联机：结构、边打边选、多名真人时的平衡见 `docs/ONLINE.md`。`m.x.hero()` 返回按人数折算后的真人数值，`m.x.ultOf(p)` 返回大招的实际数值；只有一名真人时与 `XMAS.hero`、原数值相同。
- 真人捣蛋鬼的辅助：挥刀朝近处目标突进（`hero.lunge`），飞扑自动对准（`hero.pounceAim`），小地图一直显示人类。
- 连杀读条：`settings.comboPick` 打开时，每次击倒重新计时 `XMAS.combo` 秒，走完后在一次暂停里把攒下的卡连续选完（`main.js` 的 `pickFlow`）；关掉则每次击倒后立刻选。
- 真人选卡：`m.x.offerFor(0)` 不为空时暂停 `m.step`，选好后调 `m.x.choose(0, i)`；排队的下一张会接着出现。
- 查武器一律用 `armOf(slot)`：4 是镰刀，5 是圣诞星炮，6 是榴弹炮。`WEAPONS` 仍是 4 项。能不能换到某一格用 `m.hasSlot(p, slot)` 判断。
- 榴弹炮（`SLOT_NADE`）：人类开局就有的副武器，与等级无关，最后一战不能用，AI 不用。按距离算抛物线，落在准星处（最远 `lob` 米），弹跳后停住，出膛 `fuse` 秒爆炸；碰到敌人会撞停，不会提前爆。主要作用是推开（`knock`，边缘保底 `knockMin`）和炸断飞扑，伤害低，不伤自己和队友。`m.predict(p)` 给出同样的轨迹，最后一点是爆炸点。

## 状态
`p.team` 0 人类、1 捣蛋鬼，感染时改变。`p.xs`：`hearts/maxHearts`、`hpMax`（捣蛋鬼与最后一人的血量上限）、`deaths`、`perks{id:级}`、`blv[分支]`、`picked[]`、`pending`、`offer`、`turnUntil`、`frozenUntil`、`slowUntil`、`rushUntil`、`stagUntil`、`gloatUntil`、`swingAt`、`pounceUntil`、`pounceCool`、`angelAt`。
`m.x`：`final {p, at}`（剩余秒数看 `m.timeLeft`）、`turrets[]`、`fireworks[]`、`humans()`、`orbits(p)`、`orbitPos(p, i, out)`。

## 事件
| 事件 | 字段 |
|---|---|
| swing / slash | p ／ p, x, y, z, yaw, hits |
| pounce / pounceHit | p, x, y, z, dx, dz ／ p, victim |
| heart | p, left, by |
| turnStart / infected | p, by, x, y, z ／ p, by |
| final | p, time |
| ultPick / ult | p, id ／ p, id, lv, dur, back（被复活的队友 id）, x, y, z |
| perkOffer / perk | p, cards ／ p, id, branch, lv |
| bounce | id, x, y, z, v（撞击速度）, mat（榴弹弹起或撞到人） |
| freeze / zero / shatter | p, by, until ／ p, x, y, z ／ p, x, y, z |
| angel | p, x, y, z |
| turret / turretShot / turretGone | id, owner, x, y, z, until ／ id, owner, x, y, z, dx, dy, dz ／ id |
| firework | owner, x0, y0, z0, x, y, z, at |
| orbitHit | p, victim, x, y, z |

原有事件的新增字段：`hit.hearts`（人类剩余心数）、`explode.kind`（splash / pop / shatter / firework / star）。`ko`、`hit` 的 `slot` 可能是 4 或 5。

## 画面与声音
- 特效：`js/render/fx/xmas.js`（混入 Fx，不增加绘制调用）；雪弹颜色跟着投入最多的分支走。
- 声音：`audio.js` 的“圣诞特供”一节；音乐 `xmas`、`laststand` 用《钟声颂歌》旋律（1916，公有领域）。
- 选卡流程在 `main.js` 的 `pickFlow`；界面实现 `ui.pickPerk` / `ui.closePerk`。
