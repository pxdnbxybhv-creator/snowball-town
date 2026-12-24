# 开发契约

圣诞小镇里的 3D 雪仗。纯静态网站：原生 ES 模块 + `vendor/three.module.js`（r188，已压缩），**没有构建步骤**，
运行时**不得请求任何外部网址**。界面文案全部为简体中文。由 GitHub Pages 从 `main` 分支根目录发布，所以一律用相对路径。

先读：`js/config.js`（数值）、`js/sim/world.js`（碰撞）、`js/sim/game.js`（对战模拟与事件）、`js/main.js`（装配与主循环）。

## 玩法一句话
徒手捏雪球永远免费，按住蓄力更狠；站在雪地/雪堆旁按住“收集”攒雪，雪够了按“升级”，徒手 → 手枪 → 步枪 → 火箭筒；
雪同时也是弹药。生命叫“体温”，归零会变成雪人，几秒后重生并掉一级武器。个人战 8 人，团队战 5 对 5（驯鹿队红、雪人队蓝）。

## 坐标与单位
米，右手系，Y 向上。`yaw=0` 朝 -Z，向左转为正（等同 three 的 `rotation.y`，角色模型正面朝 -Z）。
地面高度 `world.heightAt(x,z)`。玩家 `x,y,z` 是脚底。身高 1.62，半径 0.38。
渲染用插值后的 `p.rx, p.ry, p.rz, p.ryaw`，**不要**直接用 `p.x`；弹体用 `px→x` 按 `view.alpha` 插值。

## 模块与负责人（只改自己名下的文件）
| 负责人 | 文件 |
|---|---|
| 主控 | `index.html`、`js/main.js`、`js/core/*`、`js/control/*`、`js/sim/world.js`、`js/data/skins.js`、`tools/shot.mjs`、本文件、README |
| 玩法 | `js/sim/game.js`、`js/sim/bots.js`、`js/sim/nav.js`、`js/config.js`、`tools/sim.mjs`、`tools/test.mjs` |
| 小镇 | `js/map/*`（layout.js 纯数据 + town.js 可视化 + 其他自建文件）、`assets/town/*` |
| 光影 | `js/render/stage.js`、`js/render/shading.js`、`js/render/post*.js`、`js/render/sky*.js`、`js/render/ground*.js`、`js/render/snowfall*.js`、`assets/env/*`、`vendor/addons/*` |
| 角色 | `js/render/characters.js`、`js/render/char/*`、`assets/char/*` |
| 界面 | `js/ui/*`、`css/*`、`assets/ui/*`、`icons/*`、`manifest.webmanifest` |
| 特效与声音 | `js/render/fx.js`、`js/render/fx/*`、`js/audio/*`、`assets/fx/*` |

类名、构造参数、方法名以现有占位文件为准（它们就是接口定义），可以加方法，不要改已有签名。每个方法上的注释写了用途。
需要别人改东西时用 SendMessage 告诉主控（名字 `main`），或写进最终报告。**不要 `git commit`**，由主控统一提交。
多人同时在同一个目录里工作：保存前确认文件能加载（`node --check 文件`），大改先写到新文件再切换，别让主干长时间处于坏的状态。
如果截图报错来自别人的模块，等一两分钟重试，不要去改别人的文件。

## 每帧顺序（main.js）
输入 → AI → `match.step()`×n → 分发事件（town / characters / fx / ui / audio 的 `onEvent(ev, match, view)`）→ 相机 →
`town.update` → `characters.update` → `fx.update` → `stage.update` → `ui.update` → `audio.update` → `stage.render`。
`update(dt, view, match)`：`match` 为 null 表示大厅或结算画面；暂停时 `dt=0`（ui 和 audio 除外）。
`view`：`{t,dt,alpha,screen,camera,me,meId,camDist,ads,aim:{x,y,z,enemy,dist,blocked,sx,sy},holdAim,ear,inputMode:'kbm'|'touch'|'pad',scores}`。
`view.camDist` 很小时（<0.9）自己的角色应淡出，避免挡镜头。
`aim.sx/sy`：准星在屏幕上的位置（NDC）；普通视角为 0,0，高位视角（`rig.high`）时在画面上半部，准星元素要跟着平移。`holdAim`：正按住火箭筒或榴弹炮瞄准，松开才发射。`ear`：高位视角时的听音点（角色头部），其余为 null。

## 事件（match.drain()）
`spawn{p,first}` `jump{p}` `land{p,v}` `step{p,surface}` `countdown{n}` `start` `timeWarn{left}` `overtime` `end{winner}` `lead{who}`
`throw{p,slot:0,charge,x,y,z,dx,dy,dz}` `shoot{p,slot,x,y,z,dx,dy,dz}` `reloadStart{p,slot}` `reloadEnd{p,slot}` `dry{p}` `switch{p,slot}`
`impact{id,owner,slot,x,y,z,nx,ny,nz,dx,dy,dz,mat,target,charge}`（mat：player/air/地表名/碰撞体材质） `explode{x,y,z,r,owner,kind?}`
`hit{victim,attacker,dmg,slot,x,y,z,dx,dz,head,ko}` `blocked{victim,attacker,x,y,z}` `shieldBreak{p}` `ko{victim,attacker,slot,head,assist,ended}` `streak{p,n}`
`collectStart{p,pile}` `collectStop{p}` `collectFail{p,reason:'surface'|'full'}` `needSnow{p,need}` `upgradeStart{p,tier}` `upgradeCancel{p}` `upgrade{p,tier}`
`pickup{p,id,kind:'cocoa'|'gift'|'bag',effect:'cocoa'|'bag'|'snow'|'speed'|'shield',shield,x,y,z}` `pickupSpawn{id,kind}` `pickupFull{p,id,kind}`（用不上，未消耗） `propHit{id,hp,by}` `propBreak{id,x,z,h,by}` `propRestore{id}`

玩家状态字段见 `game.js` 的 `_makePlayer`。

表情 `emote{p,mood}` 不来自模拟，由 `main.js` 的 `emote()` 直接发给角色、界面、声音。

## 地图数据（js/map/layout.js 导出 LAYOUT，纯数据，Node 可用）
- `bounds{minX,maxX,minZ,maxZ}`；`heightAt(x,z)`（全平则 null）；`surfaceAt(x,z)` → `'snow'|'road'|'stone'|'wood'|'ice'`，只有 snow 能随地收集
- `colliders[]`：格式见 `world.js` 顶部注释。`noCam` 相机可穿、`noShot` 弹体可穿、`noWalk` 人可穿
- `spawns[{x,z,yaw,side:0|1}]`、`piles[{x,z,r,amount}]` 雪堆、`pickupSpots[{kind:'cocoa'|'gift',x,z,y?}]`、`fires[{x,z,r}]` 篝火回暖圈
- `destructibles[{kind:'snowwall'|'snowman',x,z,yaw,hx,hz,h,hp}]` 可打碎的掩体（sim 会自动加碰撞体，**不要**再写进 colliders）
- `lamps[{x,y,z,color?,intensity?,radius?}]` 暖光源位置（路灯、摊位灯、门灯、篝火），光影模块据此烘焙灯光
- `minimap[]`：`{type:'poly'|'circle', pts?|x,z,r, kind:'building'|'road'|'ice'|'tree'|'wall'|'plaza'}`，界面据此画小地图
- `lobby{x,z,yaw,cam{x,y,z,tx,ty,tz,fov?}}` 大厅站位；`podium{...}` 领奖台站位（冠军居中，左右 ±1.6 m、±3.1 m）

## 画面方向
**圣诞前夜的蓝调时刻**：深靛蓝的天空，地平线还留着一线橙粉余晖；雪地是冷蓝的，窗户、路灯、彩灯、篝火是暖橙金的，冷暖对比是整个画面的骨架。
质感像精致的定格动画微缩小镇：圆润厚实的积雪、木筋房、鹅卵石、结霜的松树，材质要有真实的粗糙度与凹凸细节，不是平涂色块。
但**可玩性优先**：角色在任何位置都要一眼可见（有轮廓光、衣服饱和），阴影处不能死黑，雪花和雾不能遮挡瞄准。
不要霓虹赛博感，不要满屏泛光，不要紫色渐变。

## 性能预算
主要设备 iPad（M 系列，DPR 2，最高 120 Hz）；手机和普通笔记本也必须能玩（画质自动降级）。
- 高画质整帧：绘制调用 ≤ 300，三角形 ≤ 150 万；低画质 ≤ 150 / 50 万。静态物体按材质合并或实例化
- 贴图总显存 ≤ 160 MB；**全站下载合计 ≤ 15 MB**（小镇 ≤ 5，光影 ≤ 3，角色 ≤ 2，界面 ≤ 1.5，特效与声音 ≤ 1）
- 每帧不分配大对象；几何和贴图只上传一次；`stage.quality` 为 `'high'|'medium'|'low'`，各模块自行按它降级
- 实时点光很贵：全场最多 4 盏（由 `stage.flash()` 统一管理），路灯和窗光靠自发光 + 光影模块烘焙的灯光图

## 素材与许可
可以程序化生成，也可以用 **CC0** 素材（Poly Haven、ambientCG、Kenney、Quaternius、KayKit 等），压缩后放进自己的 `assets/` 子目录。
每个来源在 `docs/SOURCES.<模块>.md` 写明名称、网址、作者、许可。不用任何需要署名以外义务的素材，不用任何商业品牌或角色形象。

## 截图自查
`node tools/shot.mjs 输出.png "start=ffa&auto&skip=20&seed=3" 960x600`，全部参数见文件头，也支持 `--batch`。
它自带排队锁（同时最多 2 个浏览器），机器只有 4 核且多人共用；软件渲染很慢，这里的帧率不代表真机。截图放各自的 scratch 目录，不入库。
用 Read 工具**亲眼看**截图并反复改，直到好看为止。检查 1366×1024（iPad 横屏）、844×390（手机横屏，`touch:true`）、1920×1080。

## 各模式的细则
`ffa` 和 `team` 见本文；圣诞特供（`xmas`）见 `docs/XMAS.md`；抢礼物（`grab`）见 `docs/GRAB.md`；无尽抵御（`siege`）见 `docs/ENDLESS.md`。按队伍计分用 `match.teams` 判断（团队战和抢礼物都是真），礼包规则只在 `match.grab` 存在时生效。
