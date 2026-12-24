"""The cities of the worlds in space between the Moon's own five (moonSettle1-5: tools/moon_town_sprites.py, and the Moonopolis,
drawn by hand), so that there is one for each of their 16 levels: domes of moon dust, then of glass, up to the Moonopolis. And
their ruins.

    python tools/space_cities.py        # moonCity2, 4, 6, 8-15 and moonCityRuin* into prototype/sprites/
    python tools/world_sprites.py       # then: the same for every other world, in its own colours

Levels 1, 3, 5, 7 and 16 are moonSettle1-5. Which picture is which level's: ITEMS.settlement in prototype/items.js; how big each is
on the map: GROWN_CITY in prototype/pictures.js.
"""
import moon_town_sprites as mt
import pixel_sprites as ps

def rgb(h):
    h = ps.PAL.get(h, h); return tuple(int(h[i:i + 2], 16) for i in (1, 3, 5))
def mix(a, b, t): return '#%02x%02x%02x' % tuple(round(p + (q - p) * t) for p, q in zip(rgb(a), rgb(b)))


# ---------------------------------------------------------------- domes of dust
def two():                                          # a second, small heap beside the first
    s = mt.S(); mt.tube(s, 14, 24, 23); mt.mast(s, 18, 6, 17); mt.a_hab(s, 25, 26, 5, 5, 7, door=False); mt.a_hab(s, 13, 26, 10, 10, 6); return mt.finish(s)


def four():                                         # three heaps, a small one in front
    s = mt.S(); mt.tube(s, 5, 27, 23); mt.a_hab(s, 5, 26, 5, 6, 7, door=False); mt.a_hab(s, 26, 26, 6, 6, 8, door=False); mt.mast(s, 18, 6, 14)
    mt.a_hab(s, 16, 26, 10, 12, 9); mt.a_hab(s, 24, 27, 4, 3, 14, door=False); return mt.finish(s)


def six():                                          # the first glass dome, between the heaps of dust
    s = mt.S(); mt.a_hab(s, 5, 26, 6, 7, 10, door=False); mt.a_hab(s, 27, 26, 6, 7, 11, door=False)
    mt.a_glass(s, 16, 27, 10, 16, 42, inside=2); mt.a_hab(s, 7, 27, 4, 4, 12, door=False); mt.a_hab(s, 25, 27, 4, 4, 14, door=False); s.px(16, 10, 'x')
    return mt.finish(s, shadow=(16, 29, 14))


# ---------------------------------------------------------------- domes of glass: from moonSettle4 to the Moonopolis
def pane(s, cx, base, rx, ry, q, over=1.0):
    """a glass dome, its colours q of the way from moonSettle4's to the Moonopolis's. over: below 1 what is behind shows through"""
    lit, mid, dark = (mix(a, b, q) for a, b in (('#7fb0cb', '#698ca3'), ('#5f8fab', '#577a94'), ('#44708c', '#476a86')))
    for dy in range(ry + 1):
        hw = rx * max(0.0, 1 - (dy / (ry + 0.5)) ** 2) ** 0.5
        for x in range(round(cx - hw), round(cx + hw) + 1):
            if not (0 <= x < ps.N and base - dy >= 0): continue
            t = (x - cx) / max(hw, 1); c = lit if t < -0.55 else dark if t > 0.45 else mid; was = s.g[base - dy][x]
            s.px(x, base - dy, mix(was, mix(c, '#a9d4ea', 0.25), over) if was and over < 1 else c)


def shine(s, cx, base, rx, ry, q):
    """two ribs, paler the bigger the dome, and the long glint"""
    for dx in (-(rx // 2), rx // 2):
        for dy in range(1, ry):
            hw = rx * max(0.0, 1 - (dy / (ry + 0.5)) ** 2) ** 0.5
            if abs(dx) < hw - 0.5 and 0 <= cx + dx < ps.N: s.px(cx + dx, base - dy, mix(s.g[base - dy][cx + dx], '#a9d4ea', 0.8 - 0.5 * q))
    for dy in range(int(ry * 0.4), int(ry * 0.85)):
        hw = rx * max(0.0, 1 - (dy / (ry + 0.5)) ** 2) ** 0.5; x = round(cx - hw * 0.78)
        if 0 <= x < ps.N and (dy < ry * (0.72 - 0.3 * q) or dy % 3 == 0): s.px(x, base - dy, mix(s.g[base - dy][x], '#d8f1fb', 0.95 - 0.35 * q))


def block(s, x, w, h, base, q, seed):
    """a tower seen through the glass"""
    face, side = mix('#dfe5e6', '#acc3cf', q), mix('#b4bcbf', '#96acb8', q)
    s.rect(x, base - h + 1, w, h, face); s.rect(x + w - 1, base - h + 1, 1, h, side)
    for k, y in enumerate(range(base - h + 3, base - 1, 3)):
        for j, xx in enumerate(range(x + 1, x + w - 1, 2)): s.px(xx, y, 'y' if (k * 7 + j * 5 + seed * 3) % 10 < 8 - 5 * q else '#62829d')


def glass(l, W, main, mids, outs, towers, huts):
    """main: the great dome (half width, height). mids, outs: the domes at its feet and at the ends (how far out, half width, height).
    towers: (from the middle, width, height); huts: little white domes on the green (from the middle, half width)"""
    old, ps.N = ps.N, W; s = mt.S(); q = (l - 7) / 9; m, b = W // 2, W - 5; rx, ry = main
    pane(s, m, b, rx, ry, q)
    for k in range(2): s.rect(m - rx + 1, b - k, 2 * rx - 1, 1, mix('#3f7a35', '#578d76', q) if k == 0 else mix('#56963f', '#669d7e', q))
    for k, (x, w, h) in enumerate(towers): block(s, m + x, w, h, b - 1, q, k)
    for x, r in huts:
        mt.dome(s, m + x, b - 1, r, max(2, r - 1), '#eef0ee', '#cfd3d0', '#a3a8a6'); s.px(m + x, b - 1, 'y')
    shine(s, m, b, rx, ry, q)
    for side in (-1, 1):
        for x, r, h in mids: pane(s, m + side * x, b, r, h, q, 0.62)
        for x, r, h in outs:
            cx = m + side * x; pane(s, cx, b, r, h, q); shine(s, cx, b, r, h, q)
            n = max(2, r - 3); mt.dome(s, cx, b - 1, n, max(2, h // 2), *(mix(c, '#a0bbcc', q * 0.7) for c in ('#eef0ee', '#cfd3d0', '#a3a8a6')))
            for j in range(-n + 2, n - 1, 3): s.px(cx + j, b - 2, 'y')
            s.rect(cx - r + 1, b, 2 * r - 1, 1, mix('#3f7a35', '#578d76', q))
    s.px(m, b - ry, 'x'); s.outline(mix('#2a1f1a', '#231e21', q)); im = s.image(shadow=(m, W - 3, int(W * 0.45))); ps.N = old
    return im


GLASS_CITIES = {
    8: (36, (14, 20), [], [(13, 5, 7)], [(-2, 5, 9)], [(-7, 3), (6, 4), (1, 3)]),
    9: (39, (15, 21), [], [(14, 5, 8)], [(-5, 5, 9), (1, 5, 13)], [(-9, 3), (9, 4)]),
    10: (42, (16, 22), [(10, 5, 7)], [(16, 5, 7)], [(-7, 5, 10), (-1, 5, 15), (5, 4, 8)], []),
    11: (45, (17, 23), [(11, 6, 8)], [(17, 5, 7)], [(-7, 5, 12), (-1, 5, 17), (5, 5, 10)], []),
    12: (49, (18, 24), [(12, 6, 8)], [(18, 6, 8)], [(-8, 5, 13), (-2, 6, 19), (5, 5, 12)], []),
    13: (53, (19, 25), [(13, 7, 9)], [(20, 6, 8)], [(-9, 5, 15), (-3, 6, 20), (4, 5, 14), (10, 4, 8)], []),
    14: (56, (19, 26), [(14, 7, 9)], [(21, 6, 8)], [(-9, 5, 17), (-3, 6, 21), (4, 5, 16), (10, 4, 9)], []),
    15: (60, (20, 27), [(15, 7, 10)], [(23, 6, 8)], [(-10, 5, 18), (-4, 7, 23), (4, 5, 18), (10, 4, 11)], []),
}


def city(l):
    return {2: two, 4: four, 6: six}[l]() if l < 7 else glass(l, *GLASS_CITIES[l])


def main():
    for l in (2, 4, 6, *GLASS_CITIES):
        im = city(l); im.save(ps.OUT / f'moonCity{l}.png', optimize=True)
        old, ps.N = ps.N, im.width                  # (its ruins: as big a picture as its own)
        ps.ruinify(f'moonCity{l}', 40 + l, keep=(0.42, 0.8), heap=2 + l // 4).save(ps.OUT / f'moonCityRuin{l}.png', optimize=True); ps.N = old


if __name__ == '__main__':
    main()
