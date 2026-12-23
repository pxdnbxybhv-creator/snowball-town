# 特效与声音：素材来源

没有使用任何外部素材、录音或采样，全部由本仓库的代码生成。

## 图像
| 文件 | 来源 |
|---|---|
| `assets/fx/atlas.webp` | `assets/fx/gen_atlas.py` 程序化生成（雪雾、雪粒、雪花、冰晶、雪渍、裂纹、光斑）。重新生成：`python3 assets/fx/gen_atlas.py assets/fx/atlas.webp` |

## 声音
全部音效和乐器单音由 `js/audio/synth.js` 在浏览器里合成（模态合成、Karplus–Strong 拨弦、减法合成、噪声塑形），没有音频文件。

## 音乐
旋律均为已进入公有领域的传统曲调，和声、配器与段落由本项目自行编写（`js/audio/score.js`），没有参考或使用任何现代编曲与录音。

| 用在哪里 | 曲目 | 原作 |
|---|---|---|
| 大厅 | Silent Night（平安夜） | F. X. Gruber，1818 |
| 大厅 | O Christmas Tree（圣诞树） | 德国传统民谣，E. Anschütz 1824 |
| 对战 | Jingle Bells（铃儿响叮当） | J. L. Pierpont，1857 |
| 对战 | Deck the Halls | 威尔士传统曲调 Nos Galan |
| 对战、胜利 | We Wish You a Merry Christmas | 英格兰传统民谣 |
| 对战 | Good King Wenceslas | 中世纪曲调 Tempus adest floridum（1582 年 Piae Cantiones） |
| 对战、胜利 | Joy to the World | L. Mason，1839 |
| 加时赛 | God Rest Ye Merry, Gentlemen | 英格兰传统民谣 |
| 惜败 | Auld Lang Syne（友谊地久天长） | 苏格兰传统民谣 |
