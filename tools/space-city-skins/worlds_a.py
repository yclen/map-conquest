"""The Moon, Aries, Vulcan and Hephaestus: their cities (LEVELS: 1-16) and houses."""
import math
import random
from kit import *

SIZE = {1: 32, 2: 32, 3: 32, 4: 34, 5: 38, 6: 42, 7: 48, 8: 52, 9: 56, 10: 62, 11: 68, 12: 76, 13: 80, 14: 88, 15: 97, 16: 106}

# ================================================================ the Moon: glass pearls in a crater
DUST, DUSTD, GLASS = ('#d8d4cb', '#b3ada2', '#86817a'), ('#b9b4aa', '#96918a', '#6f6b66'), ('#c3e6f5', '#6fa6c4', '#3f6d8c')
STEEL = ('#e8ecef', '#b9c2ca', '#8d9aa8')


def rim(p, cx, base, hw, h, seed=1, ramp=DUST, lit=0):
    """a crater's wall seen from the front: a long low bank of moon dust, its crest uneven, lit doors in it"""
    r = random.Random(seed); bump = [r.choice((0, 0, 1)) for _ in range(400)]
    for x in range(-hw, hw + 1):
        t = abs(x) / hw; top = int(round(h * min(1, (1 - t) * 3.2) ** 0.7)) - bump[(x + hw) // 3]
        for k in range(max(1, top)):
            c = ramp[0] if k >= top - 1 or x < -hw * 0.55 and k > top * 0.4 else ramp[2] if x > hw * 0.6 or k < 1 else ramp[1]
            p.put(cx + x, base - k, c)
        if top > 3 and r.random() < 0.22: p.put(cx + x, base - r.randrange(1, top - 1), ramp[2])
    if lit:
        for k in range(lit):
            x = cx - int(hw * 0.7) + round(k * hw * 1.4 / max(1, lit - 1)) if lit > 1 else cx
            p.rect(x - 1, base - 3, x + 1, base, '#4b4744'); p.rect(x, base - 2, x, base, WIN)


def pearl(p, cx, base, r, skyline, cut=0.0, ribs=3, seed=2):
    """a ball of glass (cut: how much of its height is sunk in the ground, 0.5: a half dome), a city lit up inside"""
    cy = base - int(r * (1 - 2 * cut)); rnd = random.Random(seed)
    inside = {}
    for y in range(cy - r, base + 1):
        w = circle((y - cy) / (r + 0.3)) * (r + 0.3)
        for x in range(-int(w), int(w) + 1): inside[(cx + x, y)] = (x / max(1, w), (y - cy) / r)
    for (x, y), (u, v) in inside.items(): p.put(x, y, blend('#274a66', '#4d84a4', max(0, min(1, 0.55 - v * 0.6 - u * 0.25))))
    floor = min(base, cy + int(r * 0.42)) if cut < 0.45 else base
    for dx, w, h, k in skyline:                              # the towers inside, pale through the glass
        c = (('#dfeef4', '#a9c6d6', '#7fa3b8'), ('#bcd8e6', '#86adc2', '#648ea6'), ('#f3f7f8', '#c7d9e2', '#98b5c5'))[k]
        for y in range(floor - h, floor + 1):
            for x in range(cx + dx, cx + dx + w):
                if (x, y) in inside: p[(x, y)] = c[0] if y == floor - h else c[2] if x == cx + dx + w - 1 else WIN if (x - cx - dx) % 2 == 1 and (y - floor + h) % 3 == 2 else c[1]
    for (x, y), (u, v) in inside.items():
        if y > floor: p[(x, y)] = blend('#4c4a4a', '#8d8880', max(0, 0.7 - (y - floor) / (r * 0.6)))       # the ground it holds
        elif y >= floor - (1 if r > 8 else 0) and p[(x, y)][1:] not in ('f2d98a',): p[(x, y)] = '#4f9a45' if (x + y) % 3 else '#7cc05c'
    for (x, y), (u, v) in inside.items():                    # its ribs, bent with the ball
        rib = r > 6 and any(abs(u - k / ribs) * circle(v) * r < 0.5 for k in range(-ribs + 1, ribs)) or r > 9 and any(abs((y - cy) - q * r) < 0.5 for q in (-0.72, -0.36, 0, 0.36))
        if rib: p[(x, y)] = blend(p[(x, y)], '#a9dcf0', 0.5)
        d = math.hypot((x - cx) / r + 0.0, (y - cy) / r)
        if d > 0.86: p[(x, y)] = GLASS[0] if u < -0.2 and v < 0.35 else blend(p[(x, y)], GLASS[2], 0.55)
        if 0.66 < d < 0.8 and u < -0.35 and v < -0.1 and v > -0.62: p[(x, y)] = '#eefaff'


def mirror(p, cx, base, h, r):
    """a mast with a dish of mirrors on it, up in the sun that never sets on a crater's rim"""
    p.rect(cx, base - h, cx, base, STEEL[1])
    for y in range(-r, r + 1):
        w = circle(y / (r + 0.3)) * r * 0.62
        for x in range(-int(w), int(w) + 1): p.put(cx + x, base - h - r + y, '#fff3c4' if x + y < 0 else '#9fc4dd' if (x + y) % 3 else '#e8f4fa')


def sky(r, n, top, seed):
    """a skyline to stand in a ball of radius r: tall in the middle"""
    rnd = random.Random(seed); out = []; w = max(3, r // 4 + 1)
    for k in range(n):
        x = -r * 0.72 + k * (r * 1.44 - w) / max(1, n - 1); out.append((round(x), w, max(2, round(top * (1 - abs(x + w / 2) / r * 0.75) * (0.8 + rnd.random() * 0.25))), k % 3))
    return sorted(out, key=lambda t: t[2] and -t[2])


def moon(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base
    if l == 1:                                               # one small glass bubble with a home under heaped dust
        P.draw(lambda p: (p.rect(24, 13, 24, b, STEEL[2]), p.rect(22, 12, 26, 12, STEEL[1]), p.rect(23, 11, 25, 11, STEEL[0]), p.put(24, 9, '#d64045')))
        P.draw(pearl, 14, b, 8, [(-5, 3, 5, 0), (0, 4, 8, 2)], cut=0.28)
        P.draw(rim, 15, b, 12, 5, 3, lit=1)
    if l == 5:
        P.draw(mirror, m + 14, b, 17, 3); P.draw(pearl, m - 1, b, 12, sky(12, 4, 15, 4), cut=0.2)
        P.draw(pearl, m - 13, b, 5, [(-2, 3, 5, 2)], cut=0.3); P.draw(rim, m, b, 17, 6, 5, lit=3)
    if l == 9:
        P.draw(mirror, m - 23, b, 28, 4); P.draw(mirror, m + 24, b, 23, 3)
        P.draw(pearl, m + 14, b - 4, 9, sky(9, 3, 11, 8), cut=0.12); P.draw(pearl, m - 15, b - 3, 8, sky(8, 3, 9, 6), cut=0.12)
        P.draw(rim, m, b - 3, 26, 9, 7, DUSTD); P.draw(pearl, m - 1, b - 3, 18, sky(18, 6, 25, 9), cut=0.12, ribs=4)
        P.draw(pearl, m - 19, b, 6, [(-2, 4, 7, 2)], cut=0.3); P.draw(pearl, m + 19, b, 5, [(-2, 3, 5, 0)], cut=0.3); P.draw(rim, m, b, 25, 7, 6, lit=5)
    if l == 12:
        for x, h, r in ((-34, 38, 5), (34, 34, 5)): P.draw(mirror, m + x, b, h, r)
        P.draw(pearl, m + 21, b - 6, 13, sky(13, 4, 17, 18), cut=0.08); P.draw(pearl, m - 22, b - 6, 12, sky(12, 4, 15, 16), cut=0.08)
        P.draw(rim, m, b - 5, 36, 12, 17, DUSTD); P.draw(pearl, m, b - 6, 26, sky(26, 7, 37, 19), cut=0.07, ribs=4)
        P.draw(rim, m, b - 2, 34, 11, 13, DUST, 0)
        for x, r in ((-26, 7), (26, 8), (-13, 5), (13, 5)): P.draw(pearl, m + x, b, r, sky(r, 2, r + 2, r), cut=0.3)
        P.draw(rim, m, b, 35, 7, 12, lit=7)
    if l == 16:                                              # one pearl as big as a hill, a street running round it like a planet's ring
        for x, h, r in ((-49, 50, 6), (49, 46, 6), (-41, 68, 7), (42, 62, 7)): P.draw(mirror, m + x, b, h, r)
        P.draw(pearl, m + 34, b - 8, 14, sky(14, 4, 19, 28), cut=0.05); P.draw(pearl, m - 34, b - 8, 14, sky(14, 4, 18, 26), cut=0.05)
        P.draw(rim, m, b - 7, 51, 16, 27, DUSTD)
        cy = b - 8 - 41
        def ring(p, back):
            for a in range(0, 1440):
                t = a / 4 * math.pi / 180
                if (math.sin(t) < 0) != back: continue
                for e, c in ((0, '#ffffff'), (1, WIN), (2, '#9aa7b3')): p.put(m + math.cos(t) * 47, cy + 2 + math.sin(t) * 8 + e, c if e != 1 or a // 8 % 2 else '#5d7f97')
        P.draw(ring, True)
        P.draw(pearl, m, b - 8, 41, sky(41, 9, 66, 29), cut=0.0, ribs=5)
        P.draw(lambda p: ring(p, False))
        P.draw(lambda p: (p.rect(m - 3, cy - 44, m + 3, cy - 42, STEEL[0]), p.rect(m + 2, cy - 44, m + 3, cy - 42, STEEL[2]), mast(p, m, cy - 44, 5)))
        P.draw(rim, m, b - 4, 49, 17, 23)
        for x, r in ((-38, 9), (38, 10), (-22, 7), (22, 7)): P.draw(pearl, m + x, b - 1, r, sky(r, 3 if r > 8 else 2, r + 4, r), cut=0.22)
        P.draw(rim, m, b, 50, 9, 22, lit=9)
        P.draw(lambda p: (p.rect(m - 5, b - 9, m + 5, b, STEEL[1]), p.rect(m - 5, b - 9, m + 5, b - 9, STEEL[0]), p.rect(m - 3, b - 7, m + 3, b, WIN), p.rect(m, b - 7, m, b, '#ffffff')))
    return P


def moon_house(k):
    P = Pic(32); b = 27
    if k == 'house': P.draw(rim, 16, b, 10, 7, 41, lit=1); P.draw(pearl, 11, b - 4, 3, [], cut=0.3)
    if k == 'houseB': P.draw(pearl, 16, b, 7, [(-4, 3, 4, 0), (0, 4, 7, 2)], cut=0.25); P.draw(rim, 16, b, 10, 4, 43, lit=1)
    if k == 'house2': P.draw(pearl, 11, b, 7, sky(7, 2, 9, 3), cut=0.2); P.draw(pearl, 21, b, 6, sky(6, 2, 6, 5), cut=0.25); P.draw(rim, 16, b, 13, 4, 44, lit=2)
    if k == 'house3': P.draw(mirror, 26, b, 16, 3); P.draw(pearl, 14, b, 10, sky(10, 4, 14, 7), cut=0.1); P.draw(rim, 15, b, 12, 5, 45, lit=2)
    return P


# ================================================================ Aries: cities cut into red cliffs
ROCK = [('#e58a5c', '#c2613d', '#93452f'), ('#f3c497', '#dba172', '#b27a54'), ('#c9704a', '#a34c33', '#7a3727'), ('#edab7b', '#cf7c52', '#9f573a')]
GREEN, TEAL = ('#8fce62', '#4f9a45', '#33702f'), ('#c6f3ec', '#74c9c0', '#3f8f92')


def mesa(p, cx, base, wt, wb, h, seed, scree=2):
    """a table mountain: bands of rock, steep ragged sides, a flat lit top, fallen stones at its foot"""
    r = random.Random(seed); y, k, jl, jr = 0, r.randrange(4), 0, 0
    crack = [cx + r.randrange(-wt // 2, max(1 - wt // 2, wt // 2)) for _ in range(max(1, wt // 7))]
    while y < h:
        band = min(h - y, r.choice((2, 3, 3, 4))); jl, jr = r.choice((-1, 0, 0, 1)), r.choice((-1, 0, 0, 1)); c = ROCK[k % 4]; k += r.choice((1, 1, 2))
        for q in range(band):
            t = (y + q) / max(1, h - 1); hw = (wb + (wt - wb) * t ** 0.75) / 2 + (scree - (y + q) if y + q < scree else 0)
            L, R = round(cx - hw + jl), round(cx + hw + jr)
            for x in range(L, R + 1):
                u = (x - cx) / max(1, hw)
                p.put(x, base - y - q, c[0] if u < -0.62 or q == band - 1 and u < 0.3 and (x * 7 + y) % 5 else c[2] if u > 0.55 or x in crack and (y + q) % 7 else c[1])
        y += band
    for x in range(int(cx - wt / 2), int(cx + wt / 2) + 1): p.on(x, base - h + 1, ROCK[1][0])


def arches(p, x0, x1, y, h=3, gap=3, glass=False):
    """a street of rooms along the cliff: a dark ledge of arches, each lit from inside"""
    x0, x1 = int(x0), int(x1)
    p.rect(x0, y - h - 1, x1, y - h - 1, ROCK[1][0])
    for x in range(x0, x1 + 1):
        for k in range(h + 1): p.put(x, y - k, '#5a2a20')
    for x in range(x0 + 1, x1, gap):
        for k in range(h): p.put(x, y - k, '#ffe9a6' if k == h - 1 else WIN)
        if gap > 3 and h > 2: p.rect(x + 1, y - h + 2, x + 1, y, WIN)
    if glass:
        for x in range(x0, x1 + 1):
            p.put(x, y, GREEN[1] if x % 3 else GREEN[0]); p.put(x, y - 1, GREEN[0] if x % 4 == 1 else TEAL[2])


def hall(p, x0, x1, y, h=3):
    """a long greenhouse on a flat top: green under a barrel of glass"""
    for x in range(int(x0), int(x1) + 1):
        e = min(x - int(x0), int(x1) - x); t = h - (1 if e == 0 else 0)
        for k in range(t): p.put(x, y - k, GREEN[(x // 2 + k) % 2 + (1 if x % 3 == 0 else 0)] if k < t - 1 else TEAL[0] if x % 4 else TEAL[1])
        if x % 5 == 0:
            for k in range(t): p.put(x, y - k, TEAL[0])


def turret(p, x, base, w, h, flag=False):
    """a mud-brick tower standing on a cliff"""
    p.block(x, w, base - h, base, ('#ffe0b8', '#e2a678', '#b0704c'), step=(2, 3))
    for q in range(0, w, 2): p.put(x + q, base - h - 1, '#ffe0b8')
    if flag: p.rect(x + w // 2, base - h - 5, x + w // 2, base - h - 1, '#7a3727'); p.rect(x + w // 2 + 1, base - h - 5, x + w // 2 + 3, base - h - 4, TEAL[1])


def falls(p, x, y0, y1, w=2):
    """meltwater from the ice caps, let down the cliff"""
    for y in range(int(y0), int(y1) + 1):
        for k in range(w): p.put(x + k, y, '#e8fbff' if (y + k * 2) % 4 < 2 else '#8fd4ea')
    p.rect(x - 1, y1, x + w, y1, '#e8fbff')


def cliff(P, cx, base, wt, wb, h, seed, streets=None, top='hall', gate=0, water=None, towers=()):
    """one table mountain with people in it. streets: how far apart its rows of rooms are"""
    for x, w, th, f in towers: P.draw(turret, cx + x, base - h, w, th, f)
    if top == 'hall': P.draw(hall, cx - wt / 2 + 1, cx + wt / 2 - 1, base - h, 4 if wt > 14 else 3)
    if top == 'trees': P.draw(lambda p: [(p.rect(x, base - h - 1, x, base - h, GREEN[2]), p.rect(x - 1, base - h - 3, x + 1, base - h - 2, GREEN[1]), p.put(x - 1, base - h - 3, GREEN[0])) for x in range(int(cx - wt / 2) + 2, int(cx + wt / 2), 4)])
    def body(p):
        mesa(p, cx, base, wt, wb, h, seed)
        g = streets or 7; n = 0
        for y in range(base - (gate and gate + 4 or 4), base - h + 4, -g):
            t = (base - y) / h; hw = (wb + (wt - wb) * t ** 0.75) / 2 - 3
            if hw > 2: arches(p, cx - hw, cx + hw, y, 2 if g < 7 else 3, 3, glass=n % 3 == 2); n += 1
        if water is not None:
            for x in ([water] if isinstance(water, int) else water): falls(p, cx + x, base - h + 1, base - 1)
        if gate:                                             # a great front cut in the rock, like Petra
            w = max(3, gate // 2)
            p.rect(cx - w - 1, base - gate - 1, cx + w + 1, base, ROCK[1][1]); p.rect(cx - w - 1, base - gate - 1, cx + w + 1, base - gate - 1, '#ffe9c4')
            for q in range(w): p.rect(cx - w + 1 + q, base - gate - 2 - q // 1 if q < 5 else base - gate - 6, cx + w - 1 - q, base - gate - 2 - q if q < 5 else base - gate - 6, ROCK[1][0 if q % 2 else 1])
            for x in range(cx - w, cx + w + 1, 2): p.rect(x, base - gate + 1, x, base, '#ffe0b8'); 
            for x in range(cx - w + 1, cx + w, 2): p.rect(x, base - gate + 1, x, base, '#5a2a20')
            p.rect(cx - w // 3, base - gate + 2, cx + w // 3, base, WIN); p.rect(cx, base - gate + 2, cx, base, '#fff6d0')
    P.draw(body)


def span(p, x0, x1, y):
    """a stone bridge between two cliffs"""
    p.rect(x0, y, x1, y + 1, '#f3c497'); p.rect(x0, y + 2, x1, y + 2, '#b27a54')
    for x in range(int(x0) + 2, int(x1), 5): p.rect(x, y + 3, x, y + 3, '#93452f')


def aries(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; C = lambda *a, **k: cliff(P, *a, **k); B = lambda x0, x1, y: P.draw(span, x0, x1, y)
    if l == 1: C(16, b, 10, 16, 11, 1, top='hall')
    if l == 2: C(21, b - 1, 8, 13, 8, 2, top='trees'); C(11, b, 9, 14, 12, 3)
    if l == 3: C(22, b - 1, 8, 13, 12, 2, top='trees'); C(8, b - 1, 7, 11, 8, 4, top=''); C(14, b, 10, 14, 16, 3)
    if l == 4: C(25, b - 1, 9, 13, 14, 5, top='trees'); C(8, b - 1, 8, 12, 11, 4, top='trees'); C(16, b, 12, 17, 19, 6, water=3)
    if l == 5: C(30, b - 1, 9, 13, 16, 7, top='trees'); C(8, b - 1, 9, 13, 13, 4); C(m, b, 14, 20, 21, 8, gate=6, towers=((-4, 6, 6, True),))
    if l == 6: C(33, b - 2, 11, 15, 20, 7); C(9, b - 2, 10, 14, 15, 9, top='trees'); C(m - 1, b, 15, 22, 24, 10, gate=6, water=6, towers=((-6, 5, 5, False), (0, 6, 8, True)))
    if l == 7: C(38, b - 2, 12, 17, 24, 11, top='trees', water=2); C(10, b - 2, 12, 17, 19, 12); B(14, 34, b - 17); C(m - 1, b, 17, 23, 29, 13, gate=7, towers=((-7, 6, 6, False), (1, 7, 9, True)))
    if l == 8: C(42, b - 2, 13, 17, 28, 14, water=-3); C(10, b - 2, 13, 17, 22, 15, top='trees'); B(14, 38, b - 20); C(m - 1, b - 9, 15, 21, 25, 16, towers=((-6, 5, 5, False), (0, 6, 10, True)), top=''); C(m - 1, b, 24, 29, 13, 17, gate=7, top='trees')
    if l == 9: C(46, b - 3, 13, 17, 34, 18, water=2); C(10, b - 3, 13, 17, 27, 19, top='trees'); B(14, 42, b - 24); C(m, b - 11, 18, 24, 27, 20, towers=((-8, 6, 7, False), (0, 7, 11, True)), top=''); C(m, b, 28, 34, 15, 21, gate=8, water=(-11,))
    if l == 10: C(52, b - 3, 14, 19, 37, 22, top='trees', water=2); C(11, b - 3, 15, 19, 32, 23); B(15, 47, b - 27); C(m, b - 13, 21, 28, 31, 24, towers=((-10, 6, 6, False), (3, 6, 6, False), (-4, 8, 11, True)), top=''); C(m, b, 32, 40, 17, 25, gate=8, water=(-13, 12), top='trees')
    if l == 11: C(58, b - 4, 14, 19, 43, 26, water=-2); C(10, b - 4, 14, 19, 37, 27, top='trees'); B(14, 52, b - 33); C(m, b - 29, 17, 21, 20, 28, towers=((-8, 6, 6, False), (3, 6, 6, False), (-3, 7, 10, True)), top=''); C(m, b - 15, 28, 33, 18, 29, top='trees'); C(m, b, 40, 46, 19, 30, gate=10, water=(-16, 15))
    if l == 12:
        C(66, b - 4, 14, 19, 46, 31, top='trees', water=2); C(10, b - 4, 14, 19, 40, 32); B(14, 62, b - 36)
        C(m, b - 34, 19, 23, 21, 33, towers=((-9, 6, 7, False), (4, 6, 7, False), (-3, 8, 13, True)), top=''); C(m, b - 18, 31, 36, 20, 34, top='trees', water=(10,)); C(m, b, 46, 53, 22, 35, gate=11, water=(-18, 17))
    if l == 13:
        C(70, b - 4, 14, 19, 51, 36, water=-3); C(10, b - 4, 14, 19, 45, 37, top='trees'); B(14, 66, b - 40)
        C(m, b - 37, 21, 26, 21, 38, towers=((-10, 6, 9, False), (5, 6, 9, False), (-4, 9, 16, True)), top=''); C(m, b - 20, 34, 39, 21, 39, water=(-11, 11)); C(m, b, 50, 57, 24, 40, gate=12, water=(-20, 19), top='trees')
    if l == 14:
        C(78, b - 5, 13, 17, 56, 41, top='trees', water=2); C(10, b - 5, 13, 17, 50, 42); B(14, 74, b - 44); B(14, 74, b - 28)
        C(m, b - 54, 17, 21, 14, 43, towers=((-8, 5, 7, False), (4, 5, 7, False), (-3, 7, 12, True)), top=''); C(m, b - 38, 31, 35, 18, 44, top='trees'); C(m, b - 20, 43, 48, 20, 45, water=(-15, 14)); C(m, b, 57, 64, 23, 46, gate=13, water=(-23, 22), top='trees')
    if l == 15:
        C(87, b - 5, 13, 18, 64, 47, water=-2); C(10, b - 5, 13, 18, 58, 48, top='trees'); B(14, 83, b - 50); B(14, 83, b - 32)
        C(m, b - 61, 20, 24, 15, 49, towers=((-10, 6, 8, False), (5, 6, 8, False), (-4, 9, 15, True)), top=''); C(m, b - 43, 34, 39, 20, 50); C(m, b - 23, 49, 54, 22, 51, top='trees', water=(-17, 16)); C(m, b, 65, 71, 25, 52, gate=15, water=(-26, 25))
    if l == 16:                                              # a whole table land, five streets deep, hung with gardens and falls
        C(95, b - 8, 14, 18, 72, 53, top='trees', water=2); C(11, b - 8, 14, 18, 66, 54, water=-4); B(14, 92, b - 60); B(14, 92, b - 38)
        C(m, b - 69, 24, 28, 14, 55, towers=((-12, 6, 7, False), (7, 6, 7, False), (-8, 7, 12, False), (2, 7, 12, False), (-4, 9, 17, True)), top=''); C(m, b - 51, 40, 45, 19, 56, water=(-14, 13)); C(m, b - 29, 56, 62, 23, 57, water=(-22, 21), top='trees')
        C(m, b, 76, 84, 31, 58, gate=18, water=(-32, -17, 16, 31))
        C(14, b, 12, 18, 14, 59, top='trees'); C(93, b, 12, 17, 12, 60)
    return P


def aries_house(k):
    P = Pic(32); b = 27
    if k == 'house': cliff(P, 16, b, 13, 18, 9, 61, top='hall')
    if k == 'houseB': cliff(P, 16, b, 9, 13, 9, 62, top='', towers=((-4, 8, 6, False),))
    if k == 'house2': cliff(P, 21, b, 9, 13, 9, 63, top='trees'); cliff(P, 12, b, 11, 15, 14, 64)
    if k == 'house3': cliff(P, 16, b, 17, 22, 19, 65, top='hall', water=5)
    return P


# ================================================================ Vulcan: towers on legs, in the shade of golden sunshades
GOLD, BASALT = ('#fff4c2', '#f3c455', '#bf7f2c'), ('#c3aed6', '#8b76a0', '#574868')
HOT, LAVA = '#ffb347', ('#ffe07a', '#ff8c2e', '#d1401c')


def shade(p, cx, y, hw, h=None, ribs=True):
    """a sunshade: a wide shallow dish of mirror foil, its edge cut in tongues. y: its rim"""
    h = h or max(2, round(hw * 0.32))
    for k in range(h):
        w = hw * math.sqrt(max(0.02, 1 - (k / h) ** 2)) if k else hw
        for x in range(-int(w), int(w) + 1):
            u = x / max(1, w); c = GOLD[0] if k >= h - 1 or u < -0.35 and k > 0 else GOLD[2] if u > 0.5 else GOLD[1]
            if ribs and hw > 6 and k < h - 1 and any(abs(u - q) * w < 0.5 for q in (-0.66, -0.33, 0, 0.33, 0.66)): c = GOLD[2] if u > -0.2 else GOLD[1]
            p.put(cx + x, y - k, c)
    for x in range(-int(hw), int(hw) + 1):
        p.put(cx + x, y + 1, '#8a4f22' if x % 4 else GOLD[1])
        if x % 4 == 0 and abs(x) < hw: p.put(cx + x, y + 2, GOLD[2])
    p.put(cx, y - h, GOLD[1]); p.put(cx, y - h - 1, '#ffffff')


def legs(p, x0, x1, deck, base, n):
    """a deck on legs, clear of the hot ground: heat runs up the legs and lights the city"""
    p.rect(x0, deck, x1, deck, BASALT[0]); p.rect(x0, deck + 1, x1, deck + 1, BASALT[2])
    for k in range(n):
        x = round(x0 + 1 + k * (x1 - x0 - 3) / max(1, n - 1)); p.rect(x, deck + 2, x + 1, base, BASALT[1]); p.rect(x + 1, deck + 2, x + 1, base, BASALT[2]); p.rect(x, base - 1, x + 1, base, LAVA[1]); p.put(x, base - 1, LAVA[0])


def pool(P, cx, y, hw):
    """the lava under it"""
    def f(p):
        for x in range(-hw, hw + 1):
            for k in range(3):
                if abs(x) / hw + abs(k - 1) * 0.12 < 1: p.put(cx + x, y - 1 + k, LAVA[(x * 3 + k * 5) % 7 % 3] if (x * 5 + k) % 4 else LAVA[1])
    P.draw(f, ink='#4a1c14')


def pillar(P, cx, base, w, h, foot=4, ledge=True):
    """a basalt tower with hot windows, bands of gold"""
    def f(p):
        p.block(cx - w // 2, w, base - h, base, BASALT, win=HOT)
        if ledge:
            for y in range(base - h + 8, base - 3, 9): p.rect(cx - w // 2, y, cx - w // 2 + w - 1, y, GOLD[1]); p.put(cx - w // 2 + w - 1, y, GOLD[2])
    P.draw(f)


def tree(P, cx, base, y, hw, w=2, h=None):
    """a sunshade on its mast"""
    P.draw(lambda p: (p.rect(cx - w // 2, y, cx - w // 2 + w - 1, base, BASALT[1]), p.rect(cx - w // 2 + w - 1, y, cx - w // 2 + w - 1, base, BASALT[2])))
    if hw > 9: P.draw(lambda p: (p.line(cx, y + hw // 2 + 2, cx - hw * 0.6, y + 2, BASALT[1]), p.line(cx, y + hw // 2 + 2, cx + hw * 0.6, y + 2, BASALT[2])))
    P.draw(shade, cx, y, hw, h)


def vulcan(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; T = lambda *a, **k: tree(P, *a, **k); K = lambda *a, **k: pillar(P, *a, **k)
    if l == 1: P.draw(legs, 9, 23, 23, b, 3); T(16, 22, 10, 11); K(16, 22, 9, 7, ledge=False)
    if l == 5:
        pool(P, m, b, 13); P.draw(legs, 5, 33, b - 6, b, 5); T(m - 1, b - 6, 10, 15); K(m - 8, b - 7, 7, 10); K(m + 7, b - 7, 7, 8); K(m, b - 7, 8, 14); T(31, b - 6, 20, 5)
    if l == 9:
        pool(P, m, b, 22); P.draw(legs, 5, 50, b - 7, b, 7)
        T(m, b - 7, 12, 23, 3); K(m - 9, b - 8, 8, 22); K(m + 9, b - 8, 8, 18); K(m, b - 8, 9, 28)
        T(9, b - 7, 28, 8); T(47, b - 7, 32, 7); K(13, b - 8, 6, 9); K(42, b - 8, 6, 7); K(m - 5, b - 8, 7, 9); K(m + 5, b - 8, 7, 11)
    if l == 12:
        pool(P, m, b, 32); P.draw(legs, 5, 70, b - 8, b, 9)
        T(m, b - 8, 15, 32, 3, 9)
        for x, h, w in ((-17, 24, 9), (17, 28, 9), (-9, 36, 9), (9, 33, 9), (0, 42, 9)): K(m + x, b - 9, w, h)
        T(12, b - 8, 32, 11, 2); T(64, b - 8, 37, 10, 2)
        for x, h in ((-30, 13), (-22, 17), (22, 15), (29, 11)): K(m + x, b - 9, 7, h)
        T(m - 14, b - 8, 52, 8); T(m + 13, b - 8, 55, 7)
        for x, h in ((-17, 8), (-9, 10), (0, 15), (9, 8), (16, 7)): K(m + x, b - 9, 7, h, ledge=False)
    if l == 16:                                              # one sunshade over the whole city, a forest of lesser ones under it
        pool(P, m, b, 46); P.draw(legs, 4, 101, b - 10, b, 13)
        P.draw(lambda p: [p.line(m, b - 44, m + s * 34, 24, BASALT[1 if s < 0 else 2], 2) for s in (-1, 1)] + [p.line(m, b - 30, m + s * 22, 24, BASALT[1 if s < 0 else 2], 2) for s in (-1, 1)])
        for x, h, w in ((-33, 34, 9), (33, 38, 9), (-24, 48, 10), (24, 45, 10), (-14, 58, 11), (14, 55, 11)): K(m + x, b - 11, w, h)
        K(m, b - 11, 13, 66); P.draw(shade, m, 22, 50, 13)
        P.draw(lambda p: (p.rect(m - 3, 4, m + 3, 8, GOLD[1]), p.rect(m - 3, 4, m - 2, 8, GOLD[0]), p.rect(m + 2, 4, m + 3, 8, GOLD[2]), p.rect(m - 1, 1, m + 1, 3, '#ffffff')))
        for x, y, r in ((9, 52, 9), (97, 56, 9), (22, 62, 10), (83, 66, 10)): T(x, b - 10, y, r, 2)
        for x, h in ((-44, 16), (-37, 21), (38, 19), (45, 13), (-28, 14), (28, 14)): K(m + x, b - 11, 7, h)
        T(m - 17, b - 10, 74, 9); T(m + 18, b - 10, 76, 8)
        for x, h in ((-21, 9), (-13, 11), (13, 9), (22, 8)): K(m + x, b - 11, 7, h, ledge=False)
        P.draw(lambda p: (p.rect(m - 6, b - 27, m + 6, b - 11, BASALT[1]), p.rect(m - 6, b - 27, m + 6, b - 27, GOLD[0]), p.rect(m - 4, b - 24, m + 4, b - 11, LAVA[1]), p.rect(m - 2, b - 23, m + 2, b - 11, LAVA[0]), p.rect(m, b - 22, m, b - 11, '#ffffff')))   # the great furnace door
    return P


def vulcan_house(k):
    P = Pic(32); b = 27
    if k == 'house': P.draw(legs, 10, 22, b - 4, b, 3); tree(P, 16, b - 5, 13, 9); pillar(P, 16, b - 5, 8, 6, ledge=False)
    if k == 'houseB': P.draw(legs, 9, 23, b - 4, b, 3); tree(P, 21, b - 5, 13, 6); pillar(P, 13, b - 5, 8, 7, ledge=False)
    if k == 'house2': P.draw(legs, 6, 26, b - 4, b, 4); tree(P, 16, b - 5, 10, 12); pillar(P, 12, b - 5, 8, 9, ledge=False); pillar(P, 21, b - 5, 7, 6, ledge=False)
    if k == 'house3': P.draw(legs, 5, 27, b - 4, b, 4); tree(P, 16, b - 5, 6, 13); pillar(P, 11, b - 5, 8, 12); pillar(P, 21, b - 5, 8, 9); pillar(P, 16, b - 5, 7, 6, ledge=False)
    return P


# ================================================================ Hephaestus: kilns over tamed vents
BRONZE, COPPER, STEAM = ('#9ed3ad', '#5c9a76', '#356650'), ('#f0a46a', '#c06a3c', '#7f3d27'), ('#ffffff', '#f3ecd6', '#d9ceb0')


def kiln(P, cx, base, hw, h, steam=1.0, ramp=BRONZE, waist=0.52, rows=None, door=True, fire=True, seed=1):
    """a waisted chimney-tower over a vent: homes wound round it, copper hoops, fire in its throat, steam out of the top"""
    f = lambda t: hw * (waist + (1 - waist) * max(0, (0.72 - t) / 0.72) ** 1.7 + (0.16 * ((t - 0.72) / 0.28) ** 1.5 if t > 0.72 else 0))
    top = base - h + 1; tw = f(1.0)
    if steam:
        r = random.Random(seed * 7 + cx); y, s, n = top, min(tw * 0.75, 11), 4
        rise = min(hw * 1.8 * steam, top - s * 1.35 - 3); way = min(hw * 1.1 * steam, P.W - 3 - cx - s * 1.35)
        at = [(cx + way * (k / n) ** 1.6, y - rise * (k / n) ** 0.8, s * (0.6 + 0.6 * k / n), k / n) for k in range(n + 1)]
        for x, yy, z, q in at[::-1]: P.puff(x + 1, yy + 1, z + 0.8, STEAM[2], 235)
        for x, yy, z, q in at[::-1]: P.puff(x - 0.5, yy - 0.5, z, STEAM[1] if q < 0.3 else STEAM[0], 248)
        for x, yy, z, q in at[1::2]: P.puff(x + z * 0.35, yy + z * 0.4, z * 0.45, STEAM[1], 255)
    def g(p):
        p.prof(cx, base, h, f, ramp)
        for k in range(h):                                   # hoops of copper, streets of windows between them
            w = int(round(f(k / (h - 1)))); y = base - k; q = k % 8
            if h > 13 and q == 7 or k >= h - 2:
                for x in range(-w, w + 1): p.put(cx + x, y, COPPER[0] if x < -w * 0.4 else COPPER[2] if x > w * 0.45 else COPPER[1])
            elif q in (2, 5) and 1 < k < h - 4:
                for x in range(-w + 2, w - 1, 2): p.put(cx + x, y, WIN)
        if fire:
            w = int(round(tw)); p.rect(cx - w + 1, top, cx + w - 1, top, LAVA[1]); p.rect(cx - w + 2, top, cx + w - 2, top, LAVA[0])
        if door:
            d = max(1, hw // 6); p.rect(cx - d, base - d * 2 - 1, cx + d, base, LAVA[1]); p.rect(cx - d + 1, base - d * 2, cx + d - 1, base, LAVA[0]) if d > 1 else p.put(cx, base, LAVA[0])
    P.draw(g)


def pipe(p, pts, w=2):
    """copper pipes from kiln to kiln"""
    for (x0, y0), (x1, y1) in zip(pts, pts[1:]):
        if y0 == y1: p.rect(min(x0, x1), y0, max(x0, x1) + w - 1, y0, COPPER[0]); p.rect(min(x0, x1), y0 + 1, max(x0, x1) + w - 1, y0 + w - 1, COPPER[1])
        else: p.rect(x0, min(y0, y1), x0, max(y0, y1), COPPER[0]); p.rect(x0 + 1, min(y0, y1), x0 + w - 1, max(y0, y1), COPPER[2])


def tank(p, cx, base, r):
    """a round pressure tank"""
    for y in range(-r, r + 1):
        w = circle(y / (r + 0.4)) * (r + 0.2)
        for x in range(-int(w), int(w) + 1): p.put(cx + x, base - r - 1 + y, COPPER[0] if x + y < -r * 0.5 else COPPER[2] if x + y > r * 0.7 else COPPER[1])
    p.rect(cx - r + 1, base, cx - r + 1, base, COPPER[2]); p.rect(cx + r - 1, base, cx + r - 1, base, COPPER[2])
    for x in range(-r + 1, r): p.on(cx + x, base - r - 1, '#ffd9b0' if x < 0 else COPPER[2])


def heph(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; K = lambda *a, **k: kiln(P, *a, **k)
    if l == 1: K(15, b, 8, 14, 0.8); P.draw(tank, 25, b, 2)
    if l == 5: K(30, b - 2, 6, 17, 1); K(8, b - 1, 6, 13, 1); P.draw(pipe, [(9, b - 11), (30, b - 11)]); K(m, b, 9, 23, 0.8); P.draw(tank, 32, b, 3)
    if l == 9:
        K(45, b - 3, 8, 28, 0.8); K(10, b - 3, 8, 24, 0.9); P.draw(pipe, [(10, b - 20), (45, b - 20)], 3); K(m, b - 1, 14, 36, 0.8)
        K(16, b, 5, 13, 0, ramp=COPPER, door=False); P.draw(tank, 42, b, 4); P.draw(tank, 51, b, 3); P.draw(tank, 6, b, 3)
    if l == 12:
        K(9, b - 4, 7, 32, 1); K(67, b - 4, 7, 36, 1); K(21, b - 3, 10, 45, 0.8); K(56, b - 3, 10, 41, 0.9)
        P.draw(pipe, [(21, b - 30), (56, b - 30)], 3); P.draw(pipe, [(9, b - 17), (67, b - 17)], 3); K(m, b - 1, 18, 50, 0.8)
        K(15, b, 6, 16, 0, ramp=COPPER, door=False); K(60, b, 6, 14, 0, ramp=COPPER, door=False); P.draw(tank, 25, b, 4); P.draw(tank, 50, b, 4); P.draw(tank, 70, b, 3); P.draw(tank, 5, b, 3)
    if l == 16:                                              # a volcano of their own making
        K(9, b - 6, 7, 40, 1.1, seed=3); K(97, b - 6, 7, 44, 1, seed=4); K(21, b - 5, 9, 55, 1, seed=5); K(85, b - 5, 9, 51, 1, seed=6)
        P.draw(pipe, [(21, b - 42), (85, b - 42)], 3); P.draw(pipe, [(9, b - 26), (97, b - 26)], 3)
        K(m, b - 1, 36, 78, 0.5, waist=0.4, door=False)
        def crown(p):                                        # walks round it, fire showing through its slits
            for y, w in ((b - 24, 28), (b - 42, 19), (b - 59, 16)):
                p.rect(m - w, y, m + w, y, COPPER[0]); p.rect(m - w, y + 1, m + w, y + 1, COPPER[1]); p.rect(m - w, y + 2, m + w, y + 2, COPPER[2])
                for x in range(m - w, m + w + 1, 3): p.put(x, y - 1, COPPER[2])
        P.draw(crown)
        def slits(p):
            for y, n, g, h in ((b - 28, 3, 7, 10), (b - 46, 2, 7, 9), (b - 63, 2, 6, 6)):
                for k in range(-n + 1, n):
                    p.rect(m + k * g - 1, y - h, m + k * g + 1, y, LAVA[1]); p.rect(m + k * g, y - h + 1, m + k * g, y, LAVA[0])
        P.draw(slits)
        P.draw(lambda p: (p.rect(m - 8, b - 20, m + 8, b - 1, COPPER[1]), p.rect(m - 8, b - 20, m + 8, b - 20, COPPER[0]), p.rect(m - 6, b - 17, m + 6, b - 1, LAVA[2]), p.rect(m - 4, b - 16, m + 4, b - 1, LAVA[1]), p.rect(m - 2, b - 15, m + 2, b - 1, LAVA[0])))
        for x, r in ((14, 5), (27, 4), (79, 4), (92, 5)): P.draw(tank, x, b, r)
        K(36, b, 6, 15, 0, ramp=COPPER, door=False); K(70, b, 6, 17, 0, ramp=COPPER, door=False); K(5, b, 4, 11, 0, ramp=COPPER, door=False); K(101, b, 4, 12, 0, ramp=COPPER, door=False)
    return P


def heph_house(k):
    P = Pic(32); b = 27
    if k == 'house': kiln(P, 16, b, 7, 11, 0.7)
    if k == 'houseB': kiln(P, 13, b, 6, 10, 0.6, ramp=COPPER); P.draw(tank, 23, b, 3)
    if k == 'house2': kiln(P, 21, b, 6, 12, 0.6, ramp=COPPER); kiln(P, 11, b, 7, 15, 0.6)
    if k == 'house3': kiln(P, 25, b - 1, 4, 14, 0.7, ramp=COPPER, door=False); kiln(P, 14, b, 10, 20, 0.45); P.draw(tank, 26, b, 2)
    return P
