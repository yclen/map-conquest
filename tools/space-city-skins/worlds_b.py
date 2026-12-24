"""Athena, Hermes, Triton and Amphitrite: their cities (LEVELS: 1, 5, 9, 12, 16) and houses."""
import math
import random
from kit import *
from worlds_a import SIZE, GREEN, LAVA, tank

# ================================================================ Athena: temples of sawn ice
ICE, DEEP, ROOF, SALT = ('#eefbff', '#a9d8ea', '#6aa6c6'), '#1f4a6b', ('#7fb4da', '#4a83b4', '#2f5c8a'), ('#d99a6a', '#a8623e', '#74402a')
YEL = '#ffe08a'


def steps(p, cx, base, w, n):
    for k in range(n): p.rect(cx - w // 2 - n + k, base - k, cx + w // 2 + n - k, base - k, ICE[0] if k == n - 1 else ICE[1] if k % 2 else ICE[2])


def row(p, x0, x1, base, h, gap=3, lit=True):
    """a row of columns (the round cores drilled out of the wells), lamplight between them, a beam of ice on top"""
    x0, x1 = int(x0), int(x1)
    p.rect(x0, base - h + 1, x1, base, DEEP)
    for x in range(x0, x1 + 1):
        if (x - x0) % gap and lit:
            for y in range(base - h + 3, base + 1): p.put(x, y, blend(DEEP, YEL, 0.25 + 0.75 * (y - base + h) / h))
    for x in range(x0, x1 + 1, gap): p.rect(x, base - h + 1, x, base, ICE[0] if x < (x0 + x1) / 2 + (x1 - x0) * 0.25 else ICE[1])
    p.rect(x0 - 1, base - h, x1 + 1, base - h, ICE[1]); p.rect(x0 - 1, base - h - 1, x1 + 1, base - h - 1, ICE[0])


def temple(P, cx, base, w, h, gap=3, st=2, gold=True):
    """w: from first column to last. A gable of blue ice on a row of columns on steps"""
    def f(p):
        steps(p, cx, base, w, st); row(p, cx - w // 2, cx - w // 2 + w, base - st, h, gap)
        y = base - st - h - 2; hw = w // 2 + 2; rise = max(3, round(w * 0.27))
        for k in range(rise + 1):
            q = round(hw * (1 - k / rise))
            for x in range(-q, q + 1): p.put(cx + x, y - k, ICE[0] if x <= -q + 1 or k == 0 else ROOF[2] if x >= q - 1 else ROOF[1] if x > 0 else ROOF[0])
        if gold:
            p.put(cx, y - rise - 1, '#ffd24a'); p.put(cx - hw, y - 1, '#ffd24a'); p.put(cx + hw, y - 1, '#ffd24a')
            if w > 10: p.rect(cx - 1, y - rise // 2, cx + 1, y - rise // 2 + 1, '#ffd24a')
    P.draw(f)


def wall(p, x0, x1, top, base, doors=0, seed=1):
    """a wall of sawn ice blocks"""
    x0, x1 = int(x0), int(x1)
    for y in range(top, base + 1):
        r = (y - top) // 3
        for x in range(x0, x1 + 1):
            u = (x - x0) / max(1, x1 - x0); seam = (y - top) % 3 == 2 or (x + r * 3) % 7 == 0
            p.put(x, y, ICE[0] if y == top else ICE[2] if seam or u > 0.88 else ICE[0] if u < 0.06 else ICE[1])
    if doors:
        for k in range(doors):
            x = round(x0 + (k + 0.5) * (x1 - x0) / doors); h = min(5, base - top - 2)
            p.rect(x - 1, base - h, x + 1, base, DEEP); p.rect(x, base - h + 1, x, base, YEL)


def terrace(P, cx, base, w, h, lit=True, gap=3):
    """a storey of the acropolis: a wall, a street of columns along it, a ledge"""
    def f(p): wall(p, cx - w // 2, cx + w // 2, base - h + 1, base); row(p, cx - w // 2 + 2, cx + w // 2 - 2 - (w - 4) % gap, base - 1, h - 4, gap)
    P.draw(f)


def tholos(P, cx, base, hw, h):
    """a round temple under a dome of ice"""
    def f(p):
        steps(p, cx, base, hw * 2, 2); row(p, cx - hw, cx + hw, base - 2, h, 2 if hw < 5 else 3)
        p.prof(cx, base - h - 4, hw, lambda t: (hw + 1) * circle(t * 0.96), ROOF); p.rect(cx, base - h - 4 - hw - 1, cx, base - h - 4 - hw, '#ffd24a')
    P.draw(f)


def stairs(p, cx, top, base, w0, w1):
    for y in range(top, base + 1):
        w = round((w0 + (w1 - w0) * (y - top) / max(1, base - top)) / 2); p.rect(cx - w, y, cx + w, y, '#ffffff' if (y - top) % 2 else ICE[1]); p.put(cx - w, y, ICE[2]); p.put(cx + w, y, ICE[2])


def spear(p, x, base, h):
    """a tall column with a gold flame on it"""
    p.rect(x, base - h, x + 1, base, ICE[0]); p.rect(x + 1, base - h, x + 1, base, ICE[2]); p.rect(x - 1, base - h - 1, x + 2, base - h - 1, ICE[0]); p.rect(x, base - h - 4, x + 1, base - h - 2, '#ffd24a'); p.put(x, base - h - 5, '#fff3b8')


def athena(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; T = lambda *a, **k: temple(P, *a, **k)
    if l == 1: P.draw(wall, 20, 27, b - 6, b, 1); T(13, b, 12, 7, 4)
    if l == 5: P.draw(spear, 4, b - 1, 20); tholos(P, 31, b - 2, 4, 8); T(9, b - 1, 9, 6); terrace(P, m, b - 1, 22, 9); T(m, b - 10, 15, 8); P.draw(stairs, m, b - 9, b, 4, 7)
    if l == 9:
        P.draw(spear, 5, b - 2, 30); P.draw(spear, 49, b - 2, 30)
        terrace(P, m, b - 2, 42, 12); tholos(P, m - 15, b - 14, 4, 8); tholos(P, m + 15, b - 14, 4, 8); terrace(P, m, b - 13, 24, 8); T(m, b - 21, 18, 11)
        P.draw(stairs, m, b - 20, b - 2, 5, 9); T(9, b, 9, 6); T(47, b, 9, 6)
    if l == 12:
        for x in (6, 68): P.draw(spear, x, b - 3, 42)
        terrace(P, m, b - 3, 60, 13); tholos(P, m - 23, b - 16, 5, 9); tholos(P, m + 23, b - 16, 5, 9); terrace(P, m, b - 16, 40, 11); P.draw(spear, m - 18, b - 27, 13); P.draw(spear, m + 17, b - 27, 13)
        terrace(P, m, b - 27, 30, 7); T(m, b - 34, 24, 14); P.draw(stairs, m, b - 33, b - 3, 5, 12)
        T(9, b, 9, 7); T(23, b, 9, 6); T(53, b, 9, 6); T(67, b, 9, 7)
    if l == 16:                                              # the whole hill sawn into storeys of columns, a temple of light on top
        P.glow(m, 20, 24, '#fff0b0', 120)
        for x in (5, 99): P.draw(spear, x, b - 5, 58)
        terrace(P, m, b - 4, 88, 16); 
        for s in (-1, 1): tholos(P, m + s * 35, b - 20, 6, 11)
        terrace(P, m, b - 20, 62, 15)
        for s in (-1, 1): P.draw(spear, m + s * 28 - (s > 0), b - 35, 22); tholos(P, m + s * 21, b - 35, 5, 9)
        terrace(P, m, b - 35, 48 - 12, 12); terrace(P, m, b - 47, 34, 7)
        T(m, b - 54, 27, 19, 3, 3)
        P.draw(lambda p: (p.rect(m - 6, b - 75, m + 6, b - 57, '#123450'), p.rect(m - 3, b - 60, m + 2, b - 57, '#e0a93a'), p.rect(m - 2, b - 67, m + 1, b - 60, '#ffd24a'), p.rect(m - 2, b - 67, m - 2, b - 57, '#fff3b8'), p.rect(m - 1, b - 70, m, b - 68, '#fff3b8'), p.rect(m - 1, b - 72, m + 1, b - 71, '#e0a93a'), p.rect(m + 4, b - 74, m + 4, b - 57, '#ffd24a'), p.rect(m + 2, b - 66, m + 3, b - 66, '#ffd24a'), p.rect(m - 5, b - 65, m - 3, b - 61, '#e0a93a'), p.put(m - 4, b - 63, '#fff3b8')))   # Athena herself, in gold, with her spear
        P.draw(stairs, m, b - 53, b - 4, 7, 17)
        def well(p):                                         # the first well, down to the sea under the ice
            p.rect(m - 10, b - 15, m + 10, b, ICE[1]); p.rect(m - 10, b - 15, m + 10, b - 15, ICE[0]); p.rect(m + 9, b - 14, m + 10, b, ICE[2])
            for y in range(b - 12, b + 1):
                w = 7 if y > b - 9 else 7 - (b - 9 - y) * 2; p.rect(m - w, y, m + w, y, '#1c5f94'); p.rect(m - max(0, w - 3), y, m + max(0, w - 3), y, '#4fd0ee')
            p.rect(m - 1, b - 9, m + 1, b, '#d8fbff')
        P.draw(well)
        for x, w, h in ((8, 9, 8), (22, 12, 8), (83, 12, 8), (97, 9, 8), (36, 9, 6), (69, 9, 6)): T(x, b, w, h)
    return P


def athena_house(k):
    P = Pic(32); b = 27
    if k == 'house': temple(P, 16, b, 12, 6, 4)
    if k == 'houseB': P.draw(wall, 9, 23, b - 7, b, 2); P.draw(lambda p: p.rect(8, b - 9, 24, b - 8, ROOF[1]))
    if k == 'house2': tholos(P, 23, b - 1, 4, 7); temple(P, 11, b, 12, 9, 3)
    if k == 'house3': terrace(P, 16, b, 24, 10); temple(P, 16, b - 10, 15, 7, 3)
    return P


# ================================================================ Hermes: girders and cranes
IRON, CAB, RUST, DARK = ('#ffe08a', '#e0a63c', '#96682a'), ('#fbf3e2', '#d8c9ad', '#a08d72'), ('#f08a5a', '#c1522f', '#7f3222'), '#3a3029'


def truss(p, cx, base, h, hw, cell=None, fill=DARK):
    """an open tower of girders. hw(t): half its width, foot to top"""
    y = 0
    for k in range(h):
        w = round(hw(k / (h - 1)))
        for x in range(-w, w + 1): p.put(cx + x, base - k, fill)
    mesh = 4 if hw(0) < 4 else 8 if hw(0) > 11 else 6        # the crossed girders, a net of diamonds
    for (x, yy) in list(p):
        u, v = (x - cx + yy) % mesh, (x - cx - yy) % mesh
        if u == 0 or v == 0: p[(x, yy)] = IRON[1] if u == 0 else '#b98532'
    for k in range(h):
        w = round(hw(k / (h - 1))); p.put(cx - w, base - k, IRON[0]); p.put(cx + w, base - k, IRON[2])
        if w > 4: p.put(cx - w + 1, base - k, IRON[1]); p.put(cx + w - 1, base - k, IRON[1])


def crane(P, x, base, h, arm, back=None, load=None, drop=6):
    """a tower crane: mast, a long arm to one side (arm below 0: left), a counterweight, something on the hook"""
    s = 1 if arm > 0 else -1; back = back or max(3, abs(arm) // 3)
    def f(p):
        truss(p, x, base, h, lambda t: 1, 4); y = base - h
        p.rect(min(x - s * back, x + arm), y, max(x - s * back, x + arm), y, IRON[0])
        for q in range(0, abs(arm), 2): p.put(x + s * q, y - 1, IRON[1])
        p.line(x, y - 5, x + arm * 0.75, y - 1, IRON[2]); p.line(x, y - 5, x - s * back, y - 1, IRON[2]); p.rect(x, y - 6, x, y - 1, IRON[1]); p.put(x, y - 7, '#ff5a4a')
        p.rect(min(x - s * back, x - s * back + s * 2), y + 1, max(x - s * back, x - s * back + s * 2), y + 3, RUST[1])
        p.rect(x - 1, y + 1, x + 1, y + 3, CAB[0]); p.put(x + s, y + 2, '#6fd0e8')
    P.draw(f)
    hx = round(x + arm * 0.82)
    P.draw(lambda p: p.rect(hx, base - h + 1, hx, base - h + drop, '#c9bfae'), ink=None)
    P.draw(lambda p: (cabin(p, hx - 3, 7, base - h + drop + 1, base - h + drop + 5, RUST) if load == 'cab' else p.rect(hx - 3, base - h + drop + 1, hx + 3, base - h + drop + 2, IRON[1])))


def cabin(p, x0, w, top, base, ramp=CAB, win=WIN):
    """a home the size of a shipping box, slid into the girders"""
    p.rect(x0, top, x0 + w - 1, base, ramp[1]); p.rect(x0, top, x0 + w - 1, top, ramp[0]); p.rect(x0 + w - 1, top, x0 + w - 1, base, ramp[2])
    for y in range(top + 2, base, 3):
        for x in range(x0 + 1, x0 + w - 1, 2): p.put(x, y, win)


def stack(P, cx, base, cols, rows, w=6, h=5, seed=1, lean=0):
    """boxes stacked in rows, pale and rust-red, with gaps where the next will go"""
    r = random.Random(seed)
    for j in range(rows):
        for i in range(cols):
            if j == rows - 1 and rows > 1 and r.random() < 0.3 and cols > 1: continue
            x = cx - cols * w // 2 + i * w; P.draw(cabin, x + 1, w - 1, base - (j + 1) * h + 1, base - j * h - 1, (CAB, RUST, CAB, ('#b8d4dc', '#7fa3b0', '#527482'))[r.randrange(4)])


def deck(p, x0, x1, y):
    p.rect(x0, y, x1, y, IRON[0]); p.rect(x0, y + 1, x1, y + 1, IRON[2])
    for x in range(int(x0) + 1, int(x1), 3): p.put(x, y - 1, IRON[2])


def legs4(P, cx, base, h, foot, waist, arch, topw=2, cell=None):
    """a tower on splayed feet with an arch between them"""
    def f(p):
        g = lambda t: topw + (waist - topw) * (1 - t) ** 1.0 + (foot - waist) * max(0, 1 - t * 1.9) ** 1.8
        truss(p, cx, base, h, g, cell)
        for k in range(arch + 1):                            # the arch, cut out
            w = round(circle(k / (arch + 0.5)) * arch * 0.95); 
            for x in range(-w, w + 1): p.pop((cx + x, base - k), None)
            for s in (-1, 1): p.put(cx + s * (w + 1), base - k, IRON[0] if s < 0 else IRON[1])
    P.draw(f)


def hermes(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; S = lambda *a, **k: stack(P, *a, **k); X = lambda *a, **k: crane(P, *a, **k)
    if l == 1: X(25, b, 19, -15, load='cab', drop=2); P.draw(truss, 12, b, 9, lambda t: 8, 6); S(12, b, 2, 1, 7, 6, 2); P.draw(deck, 3, 21, b - 8)
    if l == 5:
        X(31, b - 1, 24, -11, load='cab', drop=5); P.draw(truss, 14, b - 1, 22, lambda t: 9 - 1.5 * t, 7); S(14, b - 2, 2, 2, 7, 6, 3); S(14, b - 15, 2, 1, 6, 6, 5); P.draw(deck, 4, 24, b - 14); P.draw(deck, 5, 23, b - 23); S(27, b, 2, 1, 6, 5, 6)
    if l == 9:
        X(8, b - 2, 34, 12, load='cab', drop=8); X(48, b - 2, 40, -13, load='cab', drop=6)
        legs4(P, m, b - 1, 47, 19, 9, 9, 2, 7)
        P.draw(deck, m - 12, m + 12, b - 15); S(m, b - 16, 3, 1, 7, 6, 7); P.draw(deck, m - 8, m + 8, b - 28); S(m, b - 29, 1, 1, 7, 6, 8); P.draw(deck, m - 4, m + 4, b - 40)
        S(10, b, 2, 2, 7, 6, 9); S(46, b, 2, 2, 7, 6, 10); P.draw(lambda p: mast(p, m, b - 47, 4))
    if l == 12:
        X(7, b - 3, 44, 14, load='cab', drop=9); X(69, b - 3, 52, -16, load='cab', drop=10)
        for x, h in ((17, 34), (59, 38)): P.draw(truss, x, b - 2, h, lambda t: 7, 7); [S(x, b - 14 - k * 14, 2, 1, 6, 6, x + k) for k in range(2)]; P.draw(deck, x - 9, x + 9, b - h - 2)
        P.draw(truss, m, b - 26, 5, lambda t: 21, 5); P.draw(deck, 17, 59, b - 31)
        legs4(P, m, b - 1, 66, 24, 12, 12, 2, 8)
        P.draw(deck, m - 16, m + 16, b - 19); S(m, b - 20, 4, 1, 7, 6, 17); P.draw(deck, m - 11, m + 11, b - 35); S(m, b - 36, 2, 1, 7, 6, 18); P.draw(deck, m - 6, m + 6, b - 49); S(m, b - 50, 1, 1, 7, 6, 3); P.draw(lambda p: mast(p, m, b - 66, 4))
        S(14, b, 3, 2, 7, 6, 19); S(62, b, 3, 2, 7, 6, 20); P.draw(cabin, m - 4, 9, b - 5, b, RUST)
    if l == 16:                                              # a tower of girders with a town on every deck, a ship being built between its feet
        X(6, b - 5, 58, 16, load='cab', drop=9); X(100, b - 5, 66, -18, load='cab', drop=10)
        for x, h in ((19, 44), (87, 48)): P.draw(truss, x, b - 4, h, lambda t: 9, 8); [S(x, b - 17 - k * 15, 2, 1, 7, 6, x + k) for k in range(2)]; P.draw(deck, x - 11, x + 11, b - h - 4)
        P.draw(truss, m, b - 42, 8, lambda t: 34, 6); P.draw(deck, 19, 87, b - 50)
        legs4(P, m, b - 2, 92, 37, 18, 19, 3, 9)
        P.draw(deck, m - 26, m + 26, b - 26); S(m, b - 27, 6, 1, 7, 6, 27); P.draw(deck, m - 19, m + 19, b - 45); S(m, b - 51, 3, 1, 7, 6, 28)
        P.draw(deck, m - 13, m + 13, b - 63); S(m, b - 64, 2, 1, 7, 6, 29); P.draw(deck, m - 8, m + 8, b - 78); S(m, b - 79, 2, 1, 5, 6, 30)
        def wings(p):                                        # Hermes's wings, in lights, at the top
            for s in (-1, 1):
                for k, (n, y) in enumerate(((15, 0), (12, 3), (8, 6))):
                    for q in range(3, n): p.put(m + s * q, b - 91 + y - q // 3, '#ffffff' if k == 0 else IRON[0]); p.put(m + s * q, b - 90 + y - q // 3, IRON[1])
        P.draw(wings); P.draw(lambda p: (p.rect(m - 1, b - 97, m + 1, b - 88, IRON[0]), p.rect(m + 1, b - 97, m + 1, b - 88, IRON[2]), p.put(m, b - 98, '#ff5a4a')))
        def ship(p):                                         # the ship on its stand
            p.prof(m, b - 3, 15, lambda t: 5 * circle(max(0, t - 0.35) / 0.66) if t > 0.35 else 5, CAB); p.rect(m - 5, b - 8, m + 5, b - 7, RUST[1]); p.rect(m - 1, b - 12, m + 1, b - 11, '#6fd0e8'); p.rect(m - 7, b - 5, m - 6, b, RUST[1]); p.rect(m + 6, b - 5, m + 7, b, RUST[2]); p.rect(m - 3, b - 2, m + 3, b - 1, LAVA[1])
        P.draw(ship)
        S(12, b, 3, 2, 7, 6, 31); S(94, b, 3, 2, 7, 6, 32); S(30, b, 2, 1, 7, 6, 33); S(76, b, 2, 1, 7, 6, 34)
    return P


def hermes_house(k):
    P = Pic(32); b = 27
    if k == 'house': P.draw(truss, 16, b, 13, lambda t: 9 - 2 * t, 6); stack(P, 16, b, 2, 1, 7, 7, 3); P.draw(deck, 7, 25, b - 9)
    if k == 'houseB': P.draw(truss, 23, b, 15, lambda t: 2.6 - 1.4 * t, 4); stack(P, 12, b, 2, 1, 7, 6, 4); stack(P, 13, b - 6, 1, 1, 7, 6, 6)
    if k == 'house2': crane(P, 25, b, 15, -9, drop=3); stack(P, 13, b, 2, 2, 8, 6, 5)
    if k == 'house3': P.draw(truss, 16, b, 22, lambda t: 10, 7); stack(P, 16, b - 1, 3, 1, 6, 6, 7); stack(P, 16, b - 8, 3, 1, 6, 6, 8); stack(P, 16, b - 15, 3, 1, 6, 6, 2); P.draw(deck, 5, 27, b - 22)
    return P


# ================================================================ Triton: lanterns round a sun of their own
NIGHT, LAMP = ('#8f9ff0', '#4c5cc0', '#2b3580'), ('#fffbe0', '#ffdf7a', '#f0a03c')


def lantern(P, cx, base, hw, h, glow=True, seed=1):
    """a home like a paper lantern: narrow foot (it must not melt the ice), wide lit belly, a dark hood"""
    foot = max(2, h // 7); hood = max(3, round(h * 0.3)); body = h - foot - hood
    if glow: P.glow(cx, base - foot - body * 0.5, hw * 1.9 + 1, '#ffd98a', 90)
    def f(p):
        p.rect(cx - 1, base - foot, cx + 1, base, NIGHT[1]); p.put(cx + 1, base, NIGHT[2])
        for k in range(body):
            t = k / max(1, body - 1); w = round(hw * (0.62 + 0.38 * math.sin(math.pi * min(1, t * 1.15) ** 0.9)))
            for x in range(-w, w + 1):
                rib = hw > 3 and (abs(x) == w or abs(abs(x) - w * 0.45) < 0.5) or body > 9 and k % 6 == 5
                p.put(cx + x, base - foot - k, (NIGHT[1] if x < w * 0.4 else NIGHT[2]) if rib else LAMP[0] if abs(x) < w * 0.4 and 0.2 < t < 0.8 else LAMP[1] if x < w * 0.6 else LAMP[2])
        y = base - foot - body
        for k in range(hood):
            w = round((hw + 1) * (1 - k / hood) ** 1.4); p.rect(cx - w, y - k, cx + w, y - k, NIGHT[1])
            for x in range(-w, w + 1): p.put(cx + x, y - k, NIGHT[0] if x < -w * 0.25 else NIGHT[2] if x > w * 0.45 else NIGHT[1])
        p.rect(cx - hw - 1, y, cx + hw + 1, y, NIGHT[0]); p.put(cx, y - hood, LAMP[1])
    P.draw(f)


def sun(P, cx, cy, r):
    """the little sun they made"""
    P.glow(cx, cy, r * 2.3, '#ffe9a0', 135)
    def f(p):
        for y in range(-r, r + 1):
            w = int(circle(y / (r + 0.3)) * (r + 0.2))
            for x in range(-w, w + 1): d = math.hypot(x + r * 0.2, y + r * 0.2) / r; p.put(cx + x, cy + y, '#ffffff' if d < 0.5 else LAMP[0] if d < 0.8 else LAMP[1] if d < 1.05 else LAMP[2])
    P.draw(f, ink='#c9742c')


def trident(P, cx, base, h, w, r, stem=2, cy=None):
    """a three-pronged tower, the sun held between its prongs. w: how far its outer prongs stand, r: the sun"""
    cy = cy or base - h + r + 5; cy = max(cy, r + 2 * stem + 5); yoke = cy + r + 4
    def prongs(p):
        for s in (-1, 1):
            for k in range(0, 41):
                a = k / 40 * math.pi / 2; x, y = cx + s * w * math.sin(a), yoke - (yoke - cy) * (1 - math.cos(a))
                for q in range(stem): p.put(x + q - stem // 2, y, NIGHT[0] if s < 0 and q == 0 else NIGHT[2] if s > 0 and q == stem - 1 else NIGHT[1]); p.put(x, y + 1, NIGHT[1])
            top = cy - r - 2; x = cx + s * w
            p.rect(x - stem // 2, top, x - stem // 2 + stem - 1, cy, NIGHT[1]); p.rect(x - stem // 2, top, x - stem // 2, cy, NIGHT[0])
            H = stem * 2                                       # a barbed point
            for k in range(H): n = round((stem * 0.5 + 1.6) * (1 - k / H)); p.rect(x - n, top - k, x + n, top - k, NIGHT[1]); p.put(x - n, top - k, NIGHT[0]); p.put(x + n, top - k, NIGHT[2] if n else NIGHT[0])
            p.put(x, top - H, LAMP[0])
    P.draw(prongs); sun(P, cx, cy, r)
    def shaft(p):
        H = base - yoke
        p.prof(cx, base, H, lambda t: stem * 0.9 + stem * 1.7 * (1 - t) ** 2, NIGHT)
        for y in range(yoke + 5, base - 2, 4):
            p.put(cx, y, LAMP[1])
            if stem > 2: p.put(cx - 2, y, LAMP[1]); p.put(cx + 2, y, LAMP[1])
        p.rect(cx - stem - 2, yoke + 1, cx + stem + 2, yoke + 2, NIGHT[1]); p.rect(cx - stem - 2, yoke, cx + stem + 2, yoke, NIGHT[0]); p.rect(cx - stem - 1, yoke + 3, cx + stem + 1, yoke + 3, NIGHT[2])
    P.draw(shaft)


def gable(P, cx, base, w, h, seed=1):
    """a dark block of flats with lamplit windows and a lit rim, legs under it to keep its warmth off the ice"""
    def f(p): p.block(cx - w // 2, w, base - h, base - 2, NIGHT, win=LAMP[1]); p.rect(cx - w // 2, base - h, cx - w // 2 + w - 1, base - h, LAMP[1]); [p.rect(x, base - 1, x, base, NIGHT[2]) for x in range(cx - w // 2, cx - w // 2 + w, 3)]
    P.draw(f)


def triton(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base; L = lambda *a, **k: lantern(P, *a, **k); G = lambda *a: gable(P, *a)
    if l == 1:
        P.draw(lambda p: (p.rect(24, 12, 24, b, NIGHT[1]), p.rect(21, 11, 24, 11, NIGHT[0]), p.rect(20, 12, 21, 14, LAMP[1]), p.put(20, 12, LAMP[0]))); P.glow(21, 14, 5, '#ffd98a', 100); L(13, b, 6, 17)
    if l == 5: trident(P, m, b, 34, 8, 4, 2); L(31, b - 1, 5, 16); L(7, b, 5, 14)
    if l == 9:
        G(11, b - 3, 9, 20); G(45, b - 3, 9, 23); trident(P, m, b - 2, 50, 12, 7, 3)
        L(17, b - 1, 6, 22); L(40, b - 1, 6, 20); L(7, b, 5, 15); L(49, b, 5, 14); L(m - 4, b, 4, 12); L(m + 6, b, 4, 13)
    if l == 12:
        for x, h in ((9, 26), (67, 29), (19, 36), (57, 33)): G(x, b - 4, 10, h)
        trident(P, m, b - 3, 70, 16, 10, 4); L(m - 13, b - 2, 7, 27); L(m + 14, b - 2, 7, 25)
        L(14, b - 1, 6, 21); L(63, b - 1, 6, 20); L(6, b, 5, 14); L(70, b, 5, 14); L(m - 5, b, 5, 15); L(m + 7, b, 4, 13); L(24, b, 4, 12); L(54, b, 4, 12)
    if l == 16:                                              # the great trident: a city's own sun, and daylight at its feet
        for x, h in ((9, 30), (97, 33), (19, 42), (87, 39), (29, 50), (77, 47)): G(x, b - 6, 11, h)
        trident(P, m, b - 5, 99, 25, 16, 6)
        for s in (-1, 1): P.draw(lambda p: (p.rect(m + s * 13 - 3, b - 40, m + s * 13 + 3, b - 5, NIGHT[1]), p.rect(m + s * 13 + 2, b - 40, m + s * 13 + 3, b - 5, NIGHT[2]), [p.rect(m + s * 13 - 2, y, m + s * 13 + 1, y, LAMP[1]) for y in range(b - 37, b - 8, 3)], p.rect(m + s * 13 - 3, b - 40, m + s * 13 + 3, b - 40, LAMP[0])))
        for s in (-1, 1): L(m + s * 23, b - 3, 8, 32)
        for x, w, h in ((13, 7, 26), (93, 7, 25), (5, 5, 16), (101, 5, 16), (22, 6, 19), (84, 6, 19), (m - 10, 6, 20), (m + 10, 6, 19), (37, 5, 14), (70, 5, 14)): L(x, b - (1 if w > 5 else 0), w, h)
        P.draw(lambda p: (p.rect(m - 5, b - 12, m + 5, b, NIGHT[1]), p.rect(m - 5, b - 12, m + 5, b - 12, LAMP[0]), p.rect(m - 3, b - 9, m + 3, b, LAMP[1]), p.rect(m - 1, b - 9, m + 1, b, '#ffffff')))
    return P


def triton_house(k):
    P = Pic(32); b = 27
    if k == 'house': lantern(P, 16, b, 6, 16)
    if k == 'houseB': lantern(P, 12, b, 5, 13); lantern(P, 22, b, 4, 10)
    if k == 'house2': gable(P, 21, b, 9, 14); lantern(P, 11, b, 5, 17)
    if k == 'house3': gable(P, 20, b, 11, 21); gable(P, 10, b, 8, 14); lantern(P, 13, b + 1, 4, 11)
    return P


# ================================================================ Amphitrite: ships frozen into the ice
HULL, WHITE, FLOE = ('#ff9a86', '#dd5a4c', '#96343a'), ('#ffffff', '#dfe8f0', '#a7b8ca'), ('#ffffff', '#cfe6f5', '#8fbcd9')


def hull(p, x0, x1, deck_y, base, bow=6, stern=2, stripe=True):
    """a ship from the side, its bow to the left, a white line along it, round windows"""
    h = base - deck_y
    for y in range(deck_y - 2, base + 1):
        t = (y - deck_y) / max(1, h); L = x0 + bow * max(0, t) ** 0.8 if y >= deck_y else x0 - 1; R = x1 - stern * max(0, t)
        if y < deck_y: R = x0 + max(4, (x1 - x0) // 6) if y == deck_y - 1 else x0 + max(2, (x1 - x0) // 9)
        for x in range(round(L), round(R) + 1):
            u = (x - x0) / (x1 - x0); p.put(x, y, WHITE[0] if stripe and y in (deck_y, deck_y + 1) and h > 5 and y == deck_y else HULL[2] if t > 0.78 or u > 0.93 else HULL[0] if u < 0.1 or y == deck_y + (1 if stripe else 0) else HULL[1])
    for y in range(deck_y + 3, base - 3, 4):
        for x in range(x0 + bow + 2, x1 - 3, 3): p.put(x, y, WIN)


def decks(P, x0, x1, y, n, h=4, inset=3, left=None):
    """white decks, each shorter than the one under it"""
    left = inset if left is None else left
    for k in range(n):
        P.draw(lambda p: (p.rect(x0, y - h + 1, x1, y, WHITE[1]), p.rect(x0, y - h + 1, x1, y - h + 1, WHITE[0]), p.rect(x1 - 1, y - h + 1, x1, y, WHITE[2]), [p.put(x, y - h + 3, '#2f5c86' if (x // 2 + k) % 3 else WIN) for x in range(x0 + 1, x1 - 1, 2)]))
        x0 += left; x1 -= inset; y -= h
    return y


def funnel(p, x, base, w, h, rake=1):
    for k in range(h):
        o = -k * rake // 6; c = ('#fff', '#ffffff')[1]
        for q in range(w): t = k / h; p.put(x + q - o, base - k, INK if k >= h - 2 else (WHITE[0] if q < w * 0.7 else WHITE[2]) if 0.5 < t < 0.72 else HULL[0] if q == 0 else HULL[2] if q >= w * 0.7 else HULL[1])


def rig(p, x, base, h, flag='#ffd24a', yard=True):
    p.rect(x, base - h, x, base, '#5f6b7d')
    if yard: p.rect(x - 3, base - h + 4, x + 3, base - h + 4, '#7c8fa4')
    p.rect(x + 1, base - h, x + 4, base - h + 1, flag); p.put(x, base - h - 1, '#d64045')


def floes(P, x0, x1, base, seed=1, big=3):
    """the ice she is frozen into: broken slabs along her side, dark water in the gaps"""
    P.draw(lambda p: p.rect(x0 - 1, base - 1, x1 + 1, base, '#2f6a94'), ink=None)
    r = random.Random(seed); x = x0 - 3
    while x < x1:                                            # each slab tilted up where the ice pushed it, its broken edge to us
        w = r.randrange(6, 9 + big * 2); h = r.randrange(max(1, big - 2), big + 2); up = r.choice((-1, 1))
        def f(p):
            for q in range(w):
                u = q / (w - 1); t = 1 + round(h * (u if up > 0 else 1 - u))
                for k in range(t + 1): p.put(x + q, base + 1 - k, FLOE[0] if k >= t - 1 else FLOE[2] if k == 0 else FLOE[1])
        P.draw(f, ink='#3f789f'); x += w + r.randrange(-1, 2)


def bridge_tower(P, cx, base, w, h, win=WIN):
    """a white tower on a ship's deck with coral bands and a round lookout"""
    def f(p):
        p.block(cx - w // 2, w, base - h, base, WHITE, win='#2f5c86', step=(2, 3))
        for y in range(base - h + 4, base - 2, 6):
            for x in range(cx - w // 2 + 1, cx - w // 2 + w - 2, 2): p.put(x, y, win)
        p.rect(cx - w // 2 - 1, base - h - 3, cx - w // 2 + w, base - h - 1, '#2f5c86'); p.rect(cx - w // 2 - 1, base - h - 4, cx - w // 2 + w, base - h - 4, HULL[1]); p.put(cx - w // 2, base - h - 2, '#9fe0f5'); p.put(cx - w // 2 + 1, base - h - 3, '#9fe0f5')
    P.draw(f)


def amph(l):
    P = Pic(SIZE[l]); m, b = P.m, P.base
    if l == 1: P.draw(rig, 11, 19, 9, yard=False); P.draw(funnel, 20, 18, 3, 7); decks(P, 12, 24, 20, 1, 5); P.draw(hull, 5, 27, 21, b, 5); floes(P, 7, 26, b, 1, 2)
    if l == 5: P.draw(rig, 11, 22, 16); P.draw(funnel, 21, 14, 5, 9); decks(P, 10, 32, 24, 3, 4, 3, 3); P.draw(hull, 2, 35, 25, b, 7); floes(P, 5, 34, b, 2, 3)
    if l == 9:
        P.draw(rig, 14, 32, 24); P.draw(rig, 46, 32, 18)
        for x in (24, 35): P.draw(funnel, x, 22, 6, 13)
        y = decks(P, 13, 50, 38, 4, 5, 3, 3); bridge_tower(P, 19, 28, 6, 12)
        P.draw(hull, 2, 53, 39, b, 10); floes(P, 7, 52, b, 3, 4)
    if l == 12:
        P.draw(rig, 17, 46, 34); P.draw(rig, 65, 46, 26)
        for x in (34, 45, 55): P.draw(funnel, x, 29, 7, 16)
        decks(P, 16, 70, 53, 5, 5, 3, 3); bridge_tower(P, 27, 36, 8, 22); bridge_tower(P, 62, 42, 6, 9)
        P.draw(hull, 2, 73, 54, b, 13, 3); floes(P, 9, 71, b, 4, 4)
        P.draw(hull, 40, 60, b - 6, b, 4); decks(P, 47, 56, b - 7, 1, 4); floes(P, 42, 60, b, 5, 2)
    if l == 16:                                              # an ark: a skyline on a hull as long as a street
        P.draw(rig, 17, 66, 46); P.draw(rig, 97, 66, 34)
        for x, h in ((49, 26), (61, 24), (73, 22)): P.draw(funnel, x, 44, 9, h)
        decks(P, 18, 101, 75, 7, 5, 4, 3)
        for x, y, w, h in ((30, 60, 8, 26), (46, 50, 7, 17), (62, 50, 7, 13), (77, 50, 7, 12), (92, 65, 7, 14)): bridge_tower(P, x, y, w, h)
        bridge_tower(P, 38, 50, 11, 39)
        def green(p):                                        # her garden, under glass on the foredeck
            for y in range(9):
                w = round(circle(y / 9.4) * 8)
                for x in range(-w, w + 1): p.put(17 + x, 75 - y, '#c6f3ec' if abs(x) == w or y == 8 or x % 5 == 0 else GREEN[(x + y) % 3 if y < 5 else 0] if y < 6 else '#74c9c0')
        P.draw(green)
        P.draw(hull, 2, 103, 76, b, 19, 4)
        P.draw(lambda p: (p.rect(10, 80, 13, 88, '#ffd24a'), p.put(11, 79, '#fff3b8'), p.line(8, 82, 5, 79, '#ffd24a')))
        P.draw(lambda p: [p.rect(x, 84, x + 4, 95, '#5a2430') or p.rect(x + 1, 85, x + 3, 95, WIN) for x in (48, 74)])   # doors in her side, onto the ice
        floes(P, 13, 101, b, 6, 5)
        for x0, x1, s in ((22, 42, 7), (84, 102, 8)): P.draw(hull, x0, x1, b - 6, b + 1, 4); decks(P, x0 + 7, x1 - 4, b - 7, 1, 4); floes(P, x0 + 2, x1, b + 1, s, 2)
    return P


def amph_house(k):
    P = Pic(32); b = 26
    if k == 'house': P.draw(funnel, 19, b - 9, 3, 6); decks(P, 11, 22, b - 6, 1, 5); P.draw(hull, 6, 26, b - 5, b, 4); floes(P, 8, 25, b, 11, 2)
    if k == 'houseB': P.draw(rig, 16, b - 5, 14); decks(P, 14, 21, b - 5, 1, 4); P.draw(hull, 8, 25, b - 4, b, 3); floes(P, 10, 24, b, 12, 2)
    if k == 'house2': P.draw(funnel, 18, b - 13, 4, 6); decks(P, 9, 25, b - 6, 2, 4); P.draw(hull, 4, 28, b - 5, b, 5); floes(P, 7, 27, b, 13, 2)
    if k == 'house3': P.draw(funnel, 20, b - 15, 4, 6); decks(P, 9, 26, b - 7, 2, 4); bridge_tower(P, 13, b - 14, 6, 6); P.draw(hull, 3, 29, b - 6, b, 6); floes(P, 7, 28, b, 14, 2)
    return P
