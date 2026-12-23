# 圣诞特供（mode: 'xmas'）

**现状：只有模拟层。** 界面、角色、特效、声音和 js/main.js 的接线都没做，菜单里没有入口，网页里还不能玩。

- 代码：`js/sim/xmas.js`（规则）、`js/sim/xmasbot.js`（捣蛋鬼 AI）、`js/data/perks.js`（卡牌数据与中英文案）；参数在 `js/config.js` 的 `MODES.xmas`、`XMAS`、`XARMS`、`XTEAMS`。
- `game.js`、`bots.js` 的钩子都以 `this.x` / `m.x` 判断，个人战和团队战不受影响。
- 测试：`node --test tools/xmas.test.mjs`。平衡：`node tools/xmas-sim.mjs 100 normal 1 [only:frost]`，`XMAS_TUNE='{"ghoulHp":30}'` 可临时改参数。

## 接入要点
- 名单用 `xmasTeams(side)`（side 是 0 号玩家的阵营：0 人类，1 捣蛋鬼）；AI 用 `new Bots(match, diff, seed + 1, { relative: true })`，难度只影响玩家的敌人。
- `p.cmd.aim`：捣蛋鬼按下瞬间飞扑（模拟层按边沿触发）。触屏瞄准现在是切换式，要改成点按。
- 真人选卡：`m.x.offerFor(0)` 不为空时暂停 `m.step`，选好后调 `m.x.choose(0, i)`；排队的下一张会接着出现。
- 查武器一律用 `armOf(slot)`：4 是镰刀，5 是圣诞星炮。`WEAPONS` 仍是 4 项。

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
| perkOffer / perk | p, cards ／ p, id, branch, lv |
| freeze / zero / shatter | p, by, until ／ p, x, y, z ／ p, x, y, z |
| angel | p, x, y, z |
| turret / turretShot / turretGone | id, owner, x, y, z, until ／ id, owner, x, y, z, dx, dy, dz ／ id |
| firework | owner, x0, y0, z0, x, y, z, at |
| orbitHit | p, victim, x, y, z |

原有事件的新增字段：`hit.hearts`（人类剩余心数）、`explode.kind`（splash / pop / shatter / firework）。`ko`、`hit` 的 `slot` 可能是 4 或 5。
