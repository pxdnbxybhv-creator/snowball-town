# 生成特效图集 assets/fx/atlas.webp（全部程序化，无外部素材）
# R,G = 切线空间法线 xy；B = 厚度（着色器用阈值溶解它，薄的地方先消失）
# 用法：python3 assets/fx/gen_atlas.py 输出.webp [预览.png]   依赖 numpy + pillow
import sys, math
import numpy as np
from PIL import Image

S = 256; COLS, ROWS = 8, 4
SS = 2; N = S * SS
rng = np.random.default_rng(20241224)
yy, xx = np.mgrid[0:N, 0:N]
X = (xx + 0.5) / N * 2 - 1; Y = 1 - (yy + 0.5) / N * 2   # Y 向上
R = np.hypot(X, Y); TH = np.arctan2(Y, X)

def blur(a, px):
    if px <= 0: return a
    f = np.fft.rfft2(np.pad(a, N // 4, mode='edge')); n = N + N // 2
    ky = np.fft.fftfreq(n)[:, None]; kx = np.fft.rfftfreq(n)[None, :]
    g = np.exp(-2 * (math.pi * px) ** 2 * (kx * kx + ky * ky))
    return np.fft.irfft2(f * g, s=(n, n))[N // 4:N // 4 + N, N // 4:N // 4 + N]

def noise(beta=2.2, lo=2, hi=90):
    ky = np.fft.fftfreq(N)[:, None] * N; kx = np.fft.rfftfreq(N)[None, :] * N
    k = np.hypot(kx, ky); k[0, 0] = 1
    amp = k ** (-beta / 2 - 0.5) * (k >= lo) * np.exp(-(k / hi) ** 2)
    f = np.fft.rfft2(rng.standard_normal((N, N))) * amp
    a = np.fft.irfft2(f, s=(N, N)); a -= a.mean(); return a / (a.std() + 1e-9)

def sm(a, b, x):
    t = np.clip((x - a) / (b - a), 0, 1); return t * t * (3 - 2 * t)

def down(a): return a.reshape(S, SS, S, SS).mean((1, 3))

def cell(height, thick, k=1.0):
    """height：起伏（算法线），thick：0..1 厚度"""
    gy, gx = np.gradient(height); s = N / 2 * k
    nx, ny = -gx * s, gy * s
    l = np.sqrt(nx * nx + ny * ny + 1); nx /= l; ny /= l
    win = 1 - sm(0.93, 0.995, np.maximum(abs(X), abs(Y)))
    t = np.clip(thick, 0, 1) * win
    w = sm(0.0, 0.02, t)
    return np.dstack([down(nx * w) * .5 + .5, down(ny * w) * .5 + .5, down(t)])

def spheres(cs):
    h = np.zeros((N, N))
    for x, y, r, z in cs:
        d2 = 1 - ((X - x) ** 2 + (Y - y) ** 2) / (r * r)
        h = np.maximum(h, np.where(d2 > 0, z + np.sqrt(np.maximum(d2, 0)) * r, 0))
    return h

def puff(n, spread, r0, r1, ax=1.0, ay=1.0, ang=0.0):
    cs = []
    for i in range(n):
        a = rng.uniform(0, 2 * math.pi); q = math.sqrt(rng.uniform()) * spread
        x, y = math.cos(a) * q * ax, math.sin(a) * q * ay
        x, y = x * math.cos(ang) - y * math.sin(ang), x * math.sin(ang) + y * math.cos(ang)
        r = (r0 + (r1 - r0) * rng.uniform()) * (1.12 - 0.62 * q / spread)
        cs.append((x, y, r, 0.12 * (1 - q / spread)))
    h = spheres(cs)
    n1, n2 = noise(2.6, 3, 34), noise(2.0, 10, 100)
    # 小一号的绒团铺在表面，像棉花而不是石头
    cs2 = []
    for x, y, r, z in cs:
        for k in range(9):
            a = rng.uniform(0, 2 * math.pi); q = r * rng.uniform(.35, 1.0)
            cs2.append((x + math.cos(a) * q, y + math.sin(a) * q, r * rng.uniform(.2, .42), z + math.sqrt(max(0, r * r - q * q)) * .82))
    h2 = np.maximum(h, spheres(cs2))
    h2 = blur(h, 11) * .55 + blur(h2, 7) * .45 + 0.010 * n1 + 0.0022 * n2
    base = blur((h > 0.02).astype(float), 16)
    t = blur(np.maximum(h, spheres(cs2) * .9), 12) / (h.max() + 1e-6)
    t = np.clip(t * 1.05 + (0.075 * n1 + 0.05 * n2) * sm(0.02, 0.4, t), 0, 1) * sm(0.05, 0.75, base)
    return cell(blur(h2, 3), t, 0.62)

def haze(stretch=1.0):
    n1 = noise(2.4, 2, 30); n2 = noise(1.8, 6, 90)
    r = np.hypot(X, Y * stretch) + 0.09 * n1
    t = (1 - sm(0.05, 0.86, r)) * np.clip(0.72 + 0.2 * n1 + 0.1 * n2, 0, 1)
    return cell(blur(t, 8) * 0.35, t, 1.0)

def spray(n, rmin, rmax, inner=0.0, power=1.4):
    h = np.zeros((N, N)); t = np.zeros((N, N))
    for i in range(n):
        a = rng.uniform(0, 2 * math.pi); q = inner + (0.88 - inner) * rng.uniform() ** power
        r = (rmin + (rmax - rmin) * rng.uniform() ** 2.5) * (1.15 - 0.7 * q)
        x, y = math.cos(a) * q, math.sin(a) * q
        d = np.hypot(X - x, Y - y) / r
        b = np.sqrt(np.maximum(1 - d * d, 0)); h = np.maximum(h, b * r)
        t = np.maximum(t, sm(1.05, 0.55, d) * (0.45 + 0.55 * rng.uniform()))
    return cell(blur(h, 1.4), blur(t, 1.0), 0.8)

def clump(n=9):
    cs = [(rng.uniform(-.34, .34), rng.uniform(-.34, .34), rng.uniform(.26, .5), 0) for _ in range(n)]
    h = spheres(cs); nn = noise(1.6, 8, 90)
    h = blur(h, 5) + 0.008 * nn * (h > 0)
    return cell(blur(h, 2.2), sm(0.02, 0.2, h) * np.clip(0.8 + 0.1 * nn, 0, 1), 1.0)

def seg(x0, y0, x1, y1):
    dx, dy = x1 - x0, y1 - y0; l2 = dx * dx + dy * dy
    u = np.clip(((X - x0) * dx + (Y - y0) * dy) / l2, 0, 1)
    return np.hypot(X - x0 - u * dx, Y - y0 - u * dy)

def flake(kind):
    d = np.full((N, N), 9.0); L = 0.86
    branches = [[(0.32, .22), (0.52, .28), (0.7, .17)], [(0.42, .36), (0.66, .2)], [(0.26, .16), (0.44, .24), (0.6, .2), (0.75, .11)]][kind]
    w = [0.036, 0.046, 0.032][kind]
    for k in range(6):
        a = k * math.pi / 3 + math.pi / 6; c, s = math.cos(a), math.sin(a)
        d = np.minimum(d, seg(0, 0, c * L, s * L))
        for q, l in branches:
            for sg in (-1, 1):
                b = a + sg * math.pi / 3
                d = np.minimum(d, seg(c * q, s * q, c * q + math.cos(b) * l, s * q + math.sin(b) * l))
    hexr = np.max([np.cos(TH - k * math.pi / 3) * R for k in range(6)], 0)
    if kind == 1: d = np.minimum(d, abs(hexr - 0.24))
    if kind == 2: d = np.minimum(d, np.maximum(hexr - 0.17, 0))
    t = sm(w * 1.5, w * 0.5, d) * 0.95 + 0.22 * np.exp(-(d / 0.07) ** 2)
    return cell(np.maximum(0, w - d) * 1.2, np.clip(t, 0, 1), 1.0)

def shard():
    pts = [(-.12, .86), (.24, .3), (.17, -.55), (-.08, -.88), (-.27, -.2), (-.22, .35)]
    ins = np.full((N, N), 9.0)
    for i in range(len(pts)):
        x0, y0 = pts[i]; x1, y1 = pts[(i + 1) % len(pts)]
        ex, ey = x1 - x0, y1 - y0; l = math.hypot(ex, ey)
        ins = np.minimum(ins, ((X - x0) * -ey + (Y - y0) * ex) / l * -1)
    h = np.minimum(ins, 0.12) + np.where(X > (Y * -0.12), 0.35 * np.clip(ins, 0, .2), 0)
    return cell(h, sm(0, 0.02, ins) * (0.55 + 0.45 * sm(0.08, 0.0, ins)), 1.4)

def splat(seed_drops, core=.3, streaks=16):
    cs = [(rng.normal(0, .15), rng.normal(0, .15), rng.uniform(core * .3, core * .8), .03) for _ in range(13)]
    for i in range(streaks):
        a = rng.uniform(0, 2 * math.pi); L = rng.uniform(.3, .78); r = rng.uniform(.045, .11)
        m = 7
        for k in range(m):
            q = core * .5 + (L - core * .5) * k / (m - 1)
            cs.append((math.cos(a) * q, math.sin(a) * q, r * (1 - .62 * k / m), 0))
    for i in range(seed_drops):
        a = rng.uniform(0, 2 * math.pi); q = rng.uniform(.4, .88)
        cs.append((math.cos(a) * q, math.sin(a) * q, rng.uniform(.012, .045), 0))
    h = spheres(cs); nn = noise(1.6, 8, 100)
    hh = blur(np.minimum(h, .2), 7) * .8 + blur(np.minimum(h, .1), 3) * .3 + 0.005 * nn * (h > 0)
    t = sm(0.0, 0.05, blur(h, 1.5)) * (0.38 + 0.62 * np.clip(blur(h, 5) / .3 + .12 * nn, 0, 1))
    return cell(blur(hh, 1.6), t, 0.95)

def crack():
    t = np.zeros((N, N)); d = np.full((N, N), 9.0)
    def grow(x, y, a, l, w, dep):
        nonlocal d, t
        while l > 0.02:
            st = min(l, rng.uniform(.05, .13)); a2 = a + rng.normal(0, .32)
            x1, y1 = x + math.cos(a2) * st, y + math.sin(a2) * st
            t = np.maximum(t, sm(w, w * .25, seg(x, y, x1, y1)) * min(1, .45 + l))
            if dep < 2 and rng.uniform() < .42: grow(x1, y1, a2 + rng.choice([-1, 1]) * rng.uniform(.5, 1.1), l * rng.uniform(.3, .6), w * .7, dep + 1)
            x, y, l = x1, y1, l - st; w *= .94
    for i in range(8): grow(0, 0, i * math.pi / 4 + rng.normal(0, .2), rng.uniform(.5, .86), .016, 0)
    frost = np.exp(-(R / .3) ** 2) * np.clip(.4 + .25 * noise(1.2, 10, 120), 0, 1)
    return cell(blur(t, 1.2) * .02, np.maximum(t, frost), 1.0)

def crater():
    n1, n2 = noise(2.0, 3, 40), noise(1.4, 12, 110)
    r = R + 0.035 * n1
    rays = np.zeros((N, N))
    for i in range(26):
        a = rng.uniform(0, 2 * math.pi); w = rng.uniform(.03, .1); L = rng.uniform(.6, .92)
        da = np.abs((TH - a + math.pi) % (2 * math.pi) - math.pi)
        rays = np.maximum(rays, np.exp(-(da / w) ** 2) * sm(L, .4, R))
    bowl = -0.16 * (1 - sm(.0, .44, r)); rim = 0.13 * np.exp(-((r - .5) / .1) ** 2)
    h = bowl + rim + 0.05 * rays * sm(.4, .55, r) + 0.004 * n2 * sm(.95, .5, r)
    t = np.clip((1 - sm(.52, .72, r)) + rays * .75 * (1 - sm(.6, .93, R)), 0, 1)
    return cell(blur(h, 5), t, 1.0)

def footprint():
    # 靴印：前掌 + 后跟 + 花纹
    def ell(cx, cy, rx, ry): return np.hypot((X - cx) / rx, (Y - cy) / ry)
    f = np.minimum(ell(.02, .3, .3, .5), ell(-.01, -.5, .235, .3))
    waist = np.where((abs(Y + .16) < .3) & (abs(X) < .19), .82, 9); f = np.minimum(f, waist)
    ins = blur(sm(1.02, .9, f), 4)
    tread = .5 + .5 * np.cos((Y + .15 * np.abs(X)) * 26)
    h = -.13 * ins + .025 * ins * tread + .05 * np.exp(-((blur(f, 6) - 1.12) / .11) ** 2)
    t = np.clip(ins + .55 * np.exp(-((f - 1.1) / .12) ** 2), 0, 1)
    return cell(blur(h, 2.5), t, 1.0)

def flat(t): return cell(np.zeros((N, N)), t)

def star():
    a = np.exp(-(np.abs(X) / .018) - (np.abs(Y) / .3)) + np.exp(-(np.abs(Y) / .018) - (np.abs(X) / .3))
    d1, d2 = (X + Y) / 1.414, (X - Y) / 1.414
    b = np.exp(-(np.abs(d1) / .014) - (np.abs(d2) / .12)) + np.exp(-(np.abs(d2) / .014) - (np.abs(d1) / .12))
    return flat(np.clip(a * .9 + b * .5 + np.exp(-(R / .1) ** 2) + .16 * np.exp(-(R / .3) ** 2), 0, 1) * (1 - sm(.8, 1, R)))

cells = [
    puff(26, .5, .26, .42), puff(30, .52, .22, .4), puff(24, .48, .28, .42), puff(34, .56, .18, .34),
    puff(26, .6, .18, .32, 1, .5, .2), puff(26, .62, .16, .3, 1, .45, -.3), haze(1.0), haze(1.35),
    spray(150, .012, .07, 0, 1.0), spray(110, .015, .085, .12, .8), clump(9), clump(7), flake(0), flake(1), flake(2), shard(),
    splat(40, .3, 16), splat(55, .24, 22), splat(30, .34, 12), splat(70, .2, 26), crack(), crater(), footprint(),
    flat(np.exp(-((R - .72) / .06) ** 2) * (.75 + .25 * np.clip(noise(1.8, 4, 40), -1, 1))),
    flat(np.clip(np.exp(-(R / .34) ** 2) * .62 + .38 * np.exp(-(R / .13) ** 2), 0, 1) * (1 - sm(.75, 1, R))), star(),
    flat(np.exp(-(Y / .1) ** 2) * (1 - sm(.2, .95, abs(X)))), flat(sm(.055, .02, abs(R - .78)) ),
    flat(sm(.62, .5, R) * .85 + .35 * np.exp(-((R - .62) / .12) ** 2)), spray(60, .02, .11, .3, .7), spray(420, .006, .02, 0, .8), flat(X * 0 + 1),
]
assert len(cells) == COLS * ROWS
img = np.zeros((ROWS * S, COLS * S, 3))
for i, c in enumerate(cells): r, q = divmod(i, COLS); img[r * S:(r + 1) * S, q * S:(q + 1) * S] = c
im = Image.fromarray((np.clip(img, 0, 1) * 255 + .5).astype(np.uint8))
im.save(sys.argv[1], quality=88, method=6)
if len(sys.argv) > 2:
    L = np.clip(.45 + .55 * ((img[..., 1] * 2 - 1) * .8 + (img[..., 0] * 2 - 1) * -.3) + .15, 0, 1)
    bg = np.array([.12, .17, .3]); a = img[..., 2:3]; rgb = L[..., None] * np.array([.9, .95, 1.0])
    Image.fromarray(((bg * (1 - a) + rgb * a) * 255).astype(np.uint8)).save(sys.argv[2])
