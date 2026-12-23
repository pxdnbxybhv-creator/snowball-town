# 界面素材来源

| 素材 | 来源 | 作者 | 许可 |
|---|---|---|---|
| 显示字体 `assets/ui/display.woff2` | 站酷快乐体 ZCOOL KuaiLe，https://github.com/googlefonts/zcool-kuaile （经 https://github.com/google/fonts/tree/main/ofl/zcoolkuaile 获取） | The ZCOOL KuaiLe Project Authors | SIL OFL 1.1，全文见 `assets/ui/OFL.txt` |
| 字标 `assets/ui/logo.svg`、`logo-stack.svg` | 本项目自绘（逐笔定义笔画后分层描边、加积雪） | 本项目 | 随项目 |
| 全部图标、玩法插图、载入页剪影与围巾花样、纸片材质 | 本项目自绘（`js/ui/icons.js`、`menu.js`、`paper.js`） | 本项目 | 随项目 |
| `icons/*` | 本项目自绘，取字标里的“雪”字 | 本项目 | 随项目 |

对字体的修改（OFL 允许，原字体没有保留字体名）：只保留界面用到的字；汉字笔画略微加粗；数字 0–9 和冒号换成自绘的等宽数字。
界面文案改动后重新生成：`python3 assets/ui/build/subset_font.py`（需要 `fonttools brotli shapely`）。
