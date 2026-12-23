#!/usr/bin/env python3
"""把站酷快乐体按界面实际用字子集化成 assets/ui/display.woff2。可重复运行；改了界面文案后重跑。
用法：pip install fonttools brotli shapely && python3 assets/ui/build/subset_font.py [ZCOOLKuaiLe-Regular.ttf]
不给字体路径时从 Google Fonts 仓库下载到临时目录。数字换成 digits.py 里手工剪的等宽数字（原字体的 0 像方框，读数不清）。"""
import pathlib, sys, tempfile, urllib.request
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import digits, embolden
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parents[3]
URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/zcoolkuaile/ZCOOLKuaiLe-Regular.ttf'
SCAN = [*sorted((ROOT / 'js/ui').glob('*.js')), ROOT / 'js/config.js', ROOT / 'js/data/skins.js', ROOT / 'js/main.js', ROOT / 'index.html', ROOT / 'css/game.css']
ALWAYS = ''.join(map(chr, range(0x20, 0x7f))) + '，。！？：；、“”‘’《》（）·—…％×＋－０１２３４５６７８９一二三四五六七八九十百千万零年月日时分秒'

src = pathlib.Path(sys.argv[1]) if len(sys.argv) > 1 else pathlib.Path(tempfile.gettempdir()) / 'ZCOOLKuaiLe-Regular.ttf'
if not src.exists():
    urllib.request.urlretrieve(URL, src)
chars = set(ALWAYS)
for f in SCAN:
    chars |= {c for c in f.read_text('utf-8') if ord(c) > 0x7f}
have = set(TTFont(src).getBestCmap())
miss = sorted(c for c in chars if ord(c) not in have and '\u4e00' <= c <= '\u9fff')
opt = subset.Options(); opt.flavor = 'woff2'; opt.layout_features = ['kern']; opt.name_IDs = [0, 1, 2, 5, 13, 14]; opt.hinting = False; opt.desubroutinize = True
font = subset.load_font(str(src), opt); embolden.grow(font, [c for c in chars if ord(c) > 0x2f], 11); digits.install(font); s = subset.Subsetter(opt); s.populate(unicodes=[ord(c) for c in chars]); s.subset(font)
out = ROOT / 'assets/ui/display.woff2'; subset.save_font(font, str(out), opt)
print(f'{out.relative_to(ROOT)}  {len(chars & {chr(u) for u in have})} 字  {out.stat().st_size / 1024:.1f} KB' + (f'  字体缺字：{"".join(miss)}' if miss else ''))
