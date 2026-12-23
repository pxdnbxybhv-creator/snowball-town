"""把汉字轮廓整体外扩一点，让显示字和手工数字、字标一样厚实。"""
from fontTools.pens.basePen import BasePen
from fontTools.pens.ttGlyphPen import TTGlyphPen
from shapely.geometry import Polygon


class Flat(BasePen):
    """曲线打散成折线"""
    def __init__(self, gs): super().__init__(gs); self.cs = []
    def _moveTo(self, p): self.cs.append([p])
    def _lineTo(self, p): self.cs[-1].append(p)
    def _qCurveToOne(self, a, b):
        p = self.cs[-1][-1]
        for i in range(1, 6):
            t = i / 5; u = 1 - t; self.cs[-1].append((u * u * p[0] + 2 * u * t * a[0] + t * t * b[0], u * u * p[1] + 2 * u * t * a[1] + t * t * b[1]))
    def _curveToOne(self, a, b, c): raise NotImplementedError


def holes(s):
    return [Polygon(r) for q in getattr(s, 'geoms', [s]) for r in q.interiors]


def grow(font, chars, by):
    cm, gs = font.getBestCmap(), font.getGlyphSet()
    area = lambda c: sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(c, c[1:] + c[:1]))
    done = {}
    for ch in chars:
        g = cm.get(ord(ch))
        if not g or g in done: continue
        pen = Flat(gs); gs[g].draw(pen); cs = [c for c in pen.cs if len(c) > 2]
        if not cs: continue
        # 由大到小逐层填、挖，正确处理“团、圆”这类套叠轮廓
        solid = Polygon()
        for c in sorted(cs, key=lambda c: -abs(area(c))):
            q = Polygon(c).buffer(0); solid = solid.union(q) if area(c) < 0 else solid.difference(q)
        k = by * (1 if len(cs) < 6 else 0.62 if len(cs) < 9 else 0.4)      # 笔画密的字少扩一点，免得糊
        # “置”只有五条轮廓但内缝很窄：按镂空剩下多少再收一收
        while k > 1 and any(h.area > 1500 and h.buffer(-k, join_style=2).area < h.area * 0.62 for h in holes(solid)): k *= 0.75
        done[g] = solid.buffer(k, join_style=2, mitre_limit=1.6).simplify(1.2)
    for g, shape in done.items():
        pen = TTGlyphPen(None)
        for poly in getattr(shape, 'geoms', [shape]):
            for i, ring in enumerate([poly.exterior, *poly.interiors]):
                pts = [(round(x), round(y)) for x, y in ring.coords][:-1]
                if (area(pts) < 0) != (i == 0): pts.reverse()
                pen.moveTo(pts[0]); [pen.lineTo(p) for p in pts[1:]]; pen.closePath()
        q = pen.glyph(); q.recalcBounds(font['glyf']); font['glyf'][g] = q
