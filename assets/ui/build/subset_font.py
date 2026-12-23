#!/usr/bin/env python3
"""生成两份显示字体，可重复运行；改了界面文案后重跑。
  display.woff2     中文界面：站酷快乐体，只留界面实际用字
  display-en.woff2  英文界面：Londrina Solid Black 的西文字符，另从站酷快乐体借来“中文”二字和 ×（语言切换按钮用，免得为两个字下载整份中文字体）
用法：pip install fonttools brotli shapely && python3 assets/ui/build/subset_font.py [ZCOOLKuaiLe-Regular.ttf] [LondrinaSolid-Black.ttf]
不给字体路径时从 Google Fonts 仓库下载到临时目录。两份的数字都换成 digits.py 里手工剪的等宽数字（站酷的 0 像方框，读数不清）。"""
import pathlib, sys, tempfile, urllib.request
sys.path.insert(0, str(pathlib.Path(__file__).resolve().parent))
import digits, embolden
from fontTools import subset
from fontTools.ttLib import TTFont

ROOT = pathlib.Path(__file__).resolve().parents[3]
URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl/'
SCAN = [*sorted((ROOT / 'js/ui').glob('*.js')), ROOT / 'js/config.js', ROOT / 'js/core/i18n.js', *sorted((ROOT / 'js/data').glob('*.js')), ROOT / 'js/main.js', ROOT / 'index.html', ROOT / 'css/game.css']
ALWAYS = ''.join(map(chr, range(0x20, 0x7f))) + '，。！？：；、“”‘’《》（）·—…％×＋－０１２３４５６７８９一二三四五六七八九十百千万零年月日时分秒'

def source(i, path):
    f = pathlib.Path(sys.argv[i]) if len(sys.argv) > i else pathlib.Path(tempfile.gettempdir()) / path.split('/')[-1]
    if not f.exists():
        urllib.request.urlretrieve(URL + path, f)
    return f
def options():
    o = subset.Options(); o.flavor = 'woff2'; o.layout_features = ['kern']; o.name_IDs = [0, 1, 2, 5, 13, 14]; o.hinting = False; o.desubroutinize = True
    return o

src = source(1, 'zcoolkuaile/ZCOOLKuaiLe-Regular.ttf')
chars = set(ALWAYS)
for f in SCAN:
    chars |= {c for c in f.read_text('utf-8') if ord(c) > 0x7f}
have = set(TTFont(src).getBestCmap())
miss = sorted(c for c in chars if ord(c) not in have and '\u4e00' <= c <= '\u9fff')
opt = options()
font = subset.load_font(str(src), opt); embolden.grow(font, [c for c in chars if ord(c) > 0x2f], 11); digits.install(font); s = subset.Subsetter(opt); s.populate(unicodes=[ord(c) for c in chars]); s.subset(font)
out = ROOT / 'assets/ui/display.woff2'; subset.save_font(font, str(out), opt)
print(f'{out.relative_to(ROOT)}  {len(chars & {chr(u) for u in have})} 字  {out.stat().st_size / 1024:.1f} KB' + (f'  字体缺字：{"".join(miss)}' if miss else ''))

# ---------- 英文 ----------
from fontTools.pens.ttGlyphPen import TTGlyphPen
zh = subset.load_font(str(src), options()); embolden.grow(zh, list('中文'), 11)
en = subset.load_font(str(source(2, 'londrinasolid/LondrinaSolid-Black.ttf')), options()); digits.install(en, 4.4, 38)
for c in '中文×':
    pen = TTGlyphPen(None); zh.getGlyphSet()[zh.getBestCmap()[ord(c)]].draw(pen); g = f'uni{ord(c):04X}'; q = pen.glyph(); q.recalcBounds(en['glyf'])
    if g not in en.getGlyphOrder(): en.setGlyphOrder([*en.getGlyphOrder(), g])
    en['glyf'][g] = q; en['hmtx'][g] = zh['hmtx'][zh.getBestCmap()[ord(c)]]
    for t in en['cmap'].tables:
        if t.isUnicode(): t.cmap[ord(c)] = g
LATIN = [*range(0x20, 0x7f), *range(0xa1, 0x180), 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026, *map(ord, '中文')]
s = subset.Subsetter(options()); s.populate(unicodes=LATIN); s.subset(en)
for n in en['name'].names:      # “Londrina Solid” 是保留字体名，改过的版本必须换名
    if n.nameID in (1, 4, 6, 16): n.string = 'Snow Cut Latin' if n.nameID != 6 else 'SnowCutLatin'
out = ROOT / 'assets/ui/display-en.woff2'; subset.save_font(en, str(out), options())
print(f'{out.relative_to(ROOT)}  {len(en.getBestCmap())} 字  {out.stat().st_size / 1024:.1f} KB')
