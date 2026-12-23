# 字标生成器：剪纸刀法的中文四字（逐笔定义）与英文字母（剪刀直边轮廓），再分层（底衬/字/积雪）。
# 用法：pip install shapely && python3 assets/ui/build/logo.py，输出 assets/ui/logo.svg、logo-stack.svg、logo-en.svg、logo-en-stack.svg
import math, sys, random
from shapely.geometry import Polygon, Point, LineString, MultiPolygon, box
from shapely.ops import unary_union
from shapely import affinity
def stroke(pts, w0, w1=None, cut0=0, cut1=0):
    """变宽折线笔画；cut 为端头斜切角（度）"""
    w1 = w0 if w1 is None else w1
    n=len(pts); L=[0]
    for i in range(1,n): L.append(L[-1]+math.dist(pts[i-1],pts[i]))
    polys=[]
    def W(i): return w0+(w1-w0)*L[i]/L[-1]
    for i in range(n-1):
        (x0,y0),(x1,y1)=pts[i],pts[i+1]; d=math.dist(pts[i],pts[i+1]); ux,uy=(x1-x0)/d,(y1-y0)/d; nx,ny=-uy,ux
        a,b=W(i)/2,W(i+1)/2
        c0=math.tan(math.radians(cut0))*a if i==0 else 0; c1=math.tan(math.radians(cut1))*b if i==n-2 else 0
        polys.append(Polygon([(x0+nx*a+ux*c0,y0+ny*a+uy*c0),(x1+nx*b+ux*c1,y1+ny*b+uy*c1),(x1-nx*b-ux*c1,y1-ny*b-uy*c1),(x0-nx*a-ux*c0,y0-ny*a-uy*c0)]))
        if i>0:
            # 斜接转角
            (px,py)=pts[i-1]; e=math.dist(pts[i-1],pts[i]); vx,vy=(x0-px)/e,(y0-py)/e
            polys.append(LineString([(x0-vx*a,y0-vy*a),(x0,y0),(x0+ux*a,y0+uy*a)]).buffer(a*0.999,join_style=2,cap_style=2,mitre_limit=2.2))
    return unary_union(polys)
def star(cx,cy,R,r,n=5,rot=-90):
    return Polygon([(cx+(R if i%2==0 else r)*math.cos(math.radians(rot+i*180/n)),cy+(R if i%2==0 else r)*math.sin(math.radians(rot+i*180/n))) for i in range(2*n)])
B=30
def sheng():
    s=[stroke([(40,34),(150,30),(24,116)],27,17,8,-20),
       stroke([(58,54),(182,112)],20,34,0,24),
       stroke([(50,138),(150,134)],25,27,6,-8),
       stroke([(100,100),(100,184)],30,30,8,0),
       stroke([(16,184),(184,180)],29,31,8,-10)]
    return unary_union(s),[],[]
def dan():
    s=[stroke([(8,72),(44,72),(44,160),(66,140)],25,17,6,20),
       stroke([(74,34),(108,34),(82,90),(108,90),(62,178)],22,17,4,-14),
       stroke([(72,122),(104,166),(194,182)],18,31,0,16),
       stroke([(180,18),(120,46)],27,20,10,-14),
       stroke([(152,36),(152,134)],27,27),
       stroke([(152,82),(188,80)],24,26,0,-12),
       stroke([(122,72),(122,136),(190,134)],22,28,6,-12)]
    return unary_union(s),[star(31,33,25,11,5,-100)],[]
def xue():
    s=[stroke([(42,24),(160,20)],25,27,8,-10),
       stroke([(28,44),(20,100)],25,17,8,10),
       stroke([(24,54),(180,50),(168,94)],24,16,0,14),
       stroke([(100,20),(100,106)],26,24,0,8),
       stroke([(42,126),(160,124),(158,192)],23,27,8,0),
       stroke([(56,156),(158,155)],19,19,8,0),
       stroke([(30,188),(172,186)],25,27,8,-8)]
    balls=[(61,73,10.5),(57,98,9),(140,72,10.5),(137,97,9)]
    return unary_union(s),[],balls
def zhang():
    s=[stroke([(74,16),(12,112)],31,17,8,-16),
       stroke([(48,72),(48,190)],30,28,18,6),
       stroke([(78,64),(192,58)],27,30,8,-10),
       stroke([(138,14),(132,96),(64,190)],31,17,8,-14),
       stroke([(88,96),(192,184)],19,36,0,26)]
    return unary_union(s),[],[]
# 英文字母：100×140 的格子，y 向下；(轮廓, 镂空...)，与 digits.py 的数字同一种刀法
LATIN={
 'S':([(90,37),(65,46),(57,30),(42,28),(34,36),(37,47),(77,57),(98,80),(95,115),(71,140),(26,138),(1,110),(28,97),(40,111),(60,112),(67,102),(62,91),(25,82),(5,59),(7,24),(31,1),(72,-2)],),
 'N':([(3,3),(35,-1),(67,72),(64,2),(95,0),(97,137),(69,141),(34,68),(37,138),(5,141)],),
 'O':([(34,0),(84,3),(114,32),(111,108),(80,141),(31,138),(1,107),(4,29)],[(44,31),(73,32),(83,43),(81,98),(70,109),(42,108),(32,97),(34,42)]),
 'W':([(-2,4),(30,-1),(43,80),(62,16),(90,14),(107,80),(119,0),(152,4),(125,138),(94,141),(76,74),(56,141),(24,138)],),
 'B':([(3,3),(66,-1),(93,20),(90,52),(78,66),(99,86),(96,118),(69,141),(5,138)],[(35,28),(55,27),(62,34),(60,48),(51,54),(35,55)],[(35,81),(57,79),(67,90),(65,105),(55,113),(36,113)]),
 'A':([(37,1),(73,-2),(107,137),(75,141),(69,113),(39,114),(32,141),(-1,137)],[(53,46),(63,88),(44,89)]),
 'L':([(4,-1),(36,2),(37,110),(84,104),(88,137),(4,141)],),
 'T':([(-1,4),(102,-2),(104,29),(69,32),(71,138),(36,141),(35,33),(1,36)],),
}
# 不积雪的区域：雪字中间的笔画，S 的腰、B 与 A 的下半截（小尺寸时保持字形清楚）
BARE={'x':(44,108,150,130),'S':(-60,55,300,135),'B':(-60,45,300,300),'A':(-60,45,300,300)}
def latin(ch):
    o,*holes=LATIN[ch[0]]; K=1.3; P=lambda c:Polygon([(x*K,y*K+8) for x,y in c])
    g=P(o)
    for q in holes: g=g.difference(P(q))
    # O*：镂空里放一颗星；O.：放一个雪球
    return g,[star(75,101,25,11,5,-96)] if ch=='O*' else [],[(75,102,21)] if ch=='O.' else []
def snowcap(g, seed, th=13, drip=True, no=None):
    rnd=random.Random(seed); g=g.simplify(0.3); blobs=[]
    ps=g.geoms if g.geom_type=='MultiPolygon' else [g]
    for p in ps:
        for ring in [p.exterior,*p.interiors]:
            c=list(ring.coords); ccw=ring.is_ccw
            for a,b in zip(c,c[1:]):
                dx,dy=b[0]-a[0],b[1]-a[1]; l=math.hypot(dx,dy)
                if l<15: continue
                nx,ny=dy/l,-dx/l
                if not ccw: nx,ny=-nx,-ny
                if ring is not p.exterior: pass
                # 屏幕坐标 y 向下：外法线需朝上
                m=((a[0]+b[0])/2,(a[1]+b[1])/2)
                if g.contains(Point(m[0]+nx*.5,m[1]+ny*.5)): nx,ny=-nx,-ny
                if ny>-0.72: continue
                n=max(2,int(l/9)); run=[]
                for i in range(n+1):
                    t=i/n; x=a[0]+dx*t; y=a[1]+dy*t
                    if g.intersects(LineString([(x-nx*0+0,y-2.5),(x,y-24)])): run.append(None); continue
                    e=min(t,1-t)*l; k=min(1,0.5+e/22)
                    run.append((x,y,k))
                for q in run:
                    if not q: continue
                    x,y,k=q
                    if no is not None and no.contains(Point(x,y)): continue
                    r=th*k*rnd.uniform(.82,1.1)
                    blobs.append(affinity.scale(Point(x,y-r*0.12).buffer(1,32),r*0.98,r*0.8))
                    if drip and k>.75 and rnd.random()<.42:
                        h=rnd.uniform(5,15); w=rnd.uniform(3.6,5.4)
                        blobs.append(LineString([(x,y),(x,y+h)]).buffer(w,32))
    u=unary_union(blobs) if blobs else Polygon()
    u=u.buffer(4.5).buffer(-8).buffer(3.5)
    return u
def path(g,p=1):
    if g.is_empty: return ''
    out=[]
    for q in (g.geoms if hasattr(g,'geoms') else [g]):
        if q.geom_type!='Polygon' or q.area<6: continue
        for r in [q.exterior,*q.interiors]:
            c=list(r.simplify(0.22).coords)[:-1]
            out.append('M'+'L'.join(f'{round(x,p):g} {round(y,p):g}' for x,y in c)+'Z')
    return ''.join(out)
def build(layout, seed=5):
    F=dict(sheng=sheng,dan=dan,xue=xue,zhang=zhang); L=[];St=[];Bl=[];Sn=[]
    for k,(name,x,y,s,r) in enumerate(layout):
        g,st,bl=F[name]() if name in F else latin(name); T=lambda q:affinity.translate(affinity.scale(affinity.rotate(q,r,origin=(100,100)),s,s,origin=(0,0)),x,y)
        g=T(g).buffer(-1.6,join_style=1).buffer(2.4,join_style=1).buffer(-.8); L.append(g); St+= [T(q) for q in st]; Bl+=[T(Point(a,b).buffer(c,32)) for a,b,c in bl]
        Sn.append(snowcap(g,seed+k,th=12*s,no=T(box(*BARE[name[0]])) if name[0] in BARE else None))
    return L,St,Bl,Sn
def svg(layout,W,H,letter='#c8262e',seed=5,colors=None,embed=False,pad=0,label='圣诞雪仗'):
    L,St,Bl,Sn=build(layout,seed); allg=unary_union(L+St+Bl+Sn)
    back=allg.buffer(13).buffer(9).buffer(-9); back=unary_union([Polygon(q.exterior) for q in (back.geoms if hasattr(back,'geoms') else [back])])
    line=allg.buffer(5.5)
    face=unary_union(L); 
    # 纸的厚度：向下平移的侧边
    thick=unary_union([affinity.translate(face,0,i*1.5) for i in range(0,5)])
    snow=unary_union(Sn); shade=snow.difference(affinity.translate(snow,-1.2,-4.2))
    hi=face.difference(affinity.translate(face,0,3)).difference(snow)
    minx,miny,maxx,maxy=back.bounds; minx-=pad;miny-=pad;maxx+=pad;maxy+=pad+8
    vb=f'{minx:.0f} {miny:.0f} {maxx-minx:.0f} {maxy-miny:.0f}'
    s=f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="{vb}" role="img" aria-label="{label}">'
    s+=f'<path fill="#071c17" opacity=".55" d="{path(affinity.translate(back,0,9))}"/>'
    s+=f'<path fill="#0f3a2f" d="{path(back)}"/>'
    s+=f'<path fill="#f6ecd6" d="{path(line)}"/>'
    s+=f'<path fill="#86141d" fill-rule="evenodd" d="{path(thick)}"/>'
    s+=f'<path fill="{letter}" fill-rule="evenodd" d="{path(face)}"/>'
    s+=f'<path fill="#e4574f" opacity=".75" fill-rule="evenodd" d="{path(hi)}"/>'
    s+=f'<path fill="#d9a441" stroke="#8a5a16" stroke-width="1.5" d="{path(unary_union(St))}"/>' if St else ''
    bl=unary_union(Bl)
    s+=f'<path fill="#fff" d="{path(bl)}"/><path fill="#a9cfe3" d="{path(bl.difference(affinity.translate(bl,-1.5,-3)))}"/>'
    s+=f'<path fill="#fff" d="{path(snow)}"/><path fill="#a9cfe3" d="{path(shade)}"/>'
    return s+'</svg>',(maxx-minx,maxy-miny)
if __name__ == '__main__':
    import pathlib
    out = pathlib.Path(__file__).resolve().parents[1]
    one = [('sheng', 0, 14, .86, -4), ('dan', 178, 6, .86, 3), ('xue', 368, -10, 1.02, -2), ('zhang', 578, 2, 1.0, 4)]
    two = [('sheng', 22, -34, .76, -5), ('dan', 186, -40, .78, 3), ('xue', 0, 146, 1.08, -2), ('zhang', 214, 142, 1.1, 4)]
    # 英文：(字母, 缩放, 旋转, 上下错动)，按字宽依次排开
    def row(items, y, x=0, gap=12):
        out=[]
        for ch,k,r,dy in items:
            w=max(a for a,_ in LATIN[ch[0]][0])*1.3*k; h=182*k
            out.append((ch,x,y-h+dy,k,r)); x+=w+gap
        return out,x-gap
    snowball=[('S',1.06,-5,4),('N',.94,2,-2),('O.',.94,-3,4),('W',.96,2,-3),('B',1.0,-2,3),('A',.95,3,-1),('L',.95,-3,4),('L',1.06,3,0)]
    town=[('T',1.02,-3,2),('O*',.96,3,-2),('W',.96,-2,3),('N',1.08,4,0)]
    a,x=row(snowball,200); b,_=row(town,200,x+66); line=a+b
    c,w=row(snowball,196); big=[(ch,k*1.24,r,dy) for ch,k,r,dy in town]; d,v=row(big,452,gap=16); d=[(ch,X+(w-v)/2,Y,k,r) for ch,X,Y,k,r in d]
    for name, layout, label in (('logo.svg', one, '圣诞雪仗'), ('logo-stack.svg', two, '圣诞雪仗'), ('logo-en.svg', line, 'Snowball Town'), ('logo-en-stack.svg', c + d, 'Snowball Town')):
        (out / name).write_text(svg(layout, 0, 0, label=label)[0], 'utf-8')
