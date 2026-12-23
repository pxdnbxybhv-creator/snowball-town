# 角色与武器素材来源

全部为本项目原创的程序化素材，**没有使用任何外部模型、贴图或动作数据**，按仓库许可证发布。

| 内容 | 位置 | 生成方式 |
|---|---|---|
| 8 套冬装小朋友、帽子、头发、背包、围巾 | `assets/char/kids.bin` | `js/render/char/bake/`：参数曲面 + SDF 网格化 + 平滑蒙皮权重 + 射线环境光遮蔽 |
| 17 件可搭配服装 | 同上 | `js/render/char/bake/outfits.mjs`，星空外套与毛衣花纹由着色器绘制 |
| 雪球手枪 / 步枪 / 火箭筒、手中雪球、KO 雪人 | 同上 | `js/render/char/bake/weapons.mjs`，玩具造型，不对应任何真实枪型或品牌 |
| 圣诞特供：南瓜头、破边披风长袍、南瓜镰刀、圣诞星炮、雪人炮台 | 同上 | `js/render/char/bake/ghoul.mjs`、`weapons.mjs`；南瓜脸与披风绣脸由 `material.js` 着色器按距离场绘制 |
| 毛线、绗缝、毛绒、帆布、发丝、木纹、雪的细节贴图 | 无文件，加载时生成 | `js/render/char/textures.js` |
| 表情、背包徽章、帽子提花图集 | 无文件，加载时用 Canvas 绘制 | `js/render/char/textures.js` |
| 全部动作 | 无文件，运行时计算 | `js/render/char/anim.js`：程序化骨骼动画 + 双骨 IK + 弹簧 |

重新烘焙：`node js/render/char/bake/build.mjs`（约 1 分钟；`--fast` 降低环境光遮蔽采样，便于迭代）。
`bake/` 目录只在 Node 里使用，网页不会加载。
