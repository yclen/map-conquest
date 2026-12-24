"""Drawing kit for the space cities: the same way of drawing as Earth's cities (tools/city-ladder/sprites.py): front-on,
dark outline round every part, light from the top left, lit windows, a flat shadow on the ground. 10 pixels to a tile."""
import math
import random
from PIL import Image

INK, WIN, SHADOW = '#2a1f1a', '#f2d98a', (0, 0, 0, 56)


def rgb(h): return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def hexa(c): return '#%02x%02x%02x' % tuple(max(0, min(255, int(v))) for v in c[:3])
def blend(a, b, t): return hexa([p + (q - p) * t for p, q in zip(rgb(a), rgb(b))])


class Part(dict):
    """one part of a picture: pixels, outlined together when it is put down"""
    def put(s, x, y, c):
        s[(int(x), int(y))] = c
    def on(s, x, y, c):                      # only where this part already is
        if (int(x), int(y)) in s: s[(int(x), int(y))] = c
    def rect(s, x0, y0, x1, y1, c):
        for y in range(int(y0), int(y1) + 1):
            for x in range(int(x0), int(x1) + 1): s.put(x, y, c)
    def line(s, x0, y0, x1, y1, c, thick=1):
        n = max(abs(int(x1) - int(x0)), abs(int(y1) - int(y0)), 1)
        for i in range(n + 1):
            for k in range(thick): s.put(round(x0 + (x1 - x0) * i / n) + k, round(y0 + (y1 - y0) * i / n), c)
    def prof(s, cx, base, h, hw, ramp, cut=(-0.42, 0.42)):
        """something round or tapering, row by row: hw(t) = half its width, t from 0 (foot) to 1 (top). ramp: lit, mid, shade"""
        for k in range(int(h)):
            w = hw(k / max(1, h - 1)); n = int(round(w))
            for x in range(-n, n + 1):
                t = x / max(1.0, w)
                s.put(cx + x, base - k, ramp[0] if t < cut[0] else ramp[2] if t > cut[1] else ramp[1])
    def block(s, x0, w, top, base, ramp, win=WIN, step=(2, 3), edge=None):
        """a plain block, as Earth's: lit top edge, shaded right side, rows of windows. ramp: top edge, face, shade"""
        s.rect(x0, top, x0 + w - 1, base, ramp[1])
        s.rect(x0 + w - (2 if w > 5 else 1), top, x0 + w - 1, base, ramp[2])
        s.rect(x0, top, x0 + w - 1, top, edge or ramp[0])
        if win:
            for y in range(int(top) + 2, int(base) - 1, step[1]):
                for x in range(int(x0) + 1, int(x0) + w - 2, step[0]): s.put(x, y, win)


class Pic:
    def __init__(s, W):
        s.W, s.px, s.under, s.over = W, {}, {}, []
        s.base, s.m = W - 4, W // 2
        s.shade = (s.m, W - 3, int(W * 0.42))
    def add(s, p, ink=INK):
        if ink:
            for (x, y) in p:
                for q in ((x + 1, y), (x - 1, y), (x, y + 1), (x, y - 1)):
                    if q not in p: s.px[q] = ink
        s.px.update(p)
    def draw(s, f, *a, ink=INK, **k):
        p = Part(); f(p, *a, **k); s.add(p, ink); return s
    def glow(s, cx, cy, r, col, a=110, over=False, squash=1.0):
        """a halo in three flat steps, behind everything (or over it)"""
        for y in range(int(cy - r), int(cy + r) + 1):
            for x in range(int(cx - r), int(cx + r) + 1):
                d = math.hypot(x - cx, (y - cy) / squash) / r
                if d > 1: continue
                k = a if d < 0.6 else a * 0.55 if d < 0.8 else a * 0.28
                (s.over.append(((x, y), col, k)) if over else s.under.__setitem__((x, y), (col, max(k, s.under.get((x, y), (0, 0))[1]))))
    def puff(s, x, y, r, col, a=230):
        for yy in range(int(y - r), int(y + r) + 1):
            for xx in range(int(x - r), int(x + r) + 1):
                if math.hypot(xx - x, yy - y) <= r: s.under[(xx, yy)] = (col, a)
    def image(s):
        W = s.W; img = Image.new('RGBA', (W, W), (0, 0, 0, 0)); P = img.load()
        def lay(x, y, c, a):
            if not (0 <= x < W and 0 <= y < W): return
            r, g, b, A = P[x, y]; f = a / 255; na = f + A / 255 * (1 - f)
            if na <= 0: return
            P[x, y] = tuple(round((n * f + o * A / 255 * (1 - f)) / na) for n, o in zip(c, (r, g, b))) + (round(na * 255),)
        cx, cy, rx = s.shade
        for x in range(cx - rx, cx + rx):
            for y in (cy - 1, cy, cy + 1):
                if abs(x - cx + 0.5) / rx + abs(y - cy) / 2.5 < 1.05: lay(x, y, SHADOW[:3], SHADOW[3])
        for (x, y), (c, a) in s.under.items(): lay(x, y, rgb(c), a)
        for (x, y), c in s.px.items():
            if 0 <= x < W and 0 <= y < W: P[x, y] = rgb(c) + (255,)
        for (x, y), c, a in s.over: lay(x, y, rgb(c), a)
        return img


def circle(t): return math.sqrt(max(0.0, 1 - t * t))
def mast(p, x, top, h, col='#7d858f', light='#d64045'):
    p.rect(x, top - h, x, top - 1, col); p.put(x, top - h, light)
