"""The pictures of the worlds beyond the Moon: the Moon's own, with the grey Moon dust turned to each world's colour (rust, purple
basalt with red cities, blue ice, pale gold, old bronze, deep blue, coral). Nothing is drawn here, so run it again after changing a Moon picture. The game uses them on worlds whose sheet
has `dusty` in its look (prototype/world-sheets.js).

    python tools/world_sprites.py                # every one: moonRig.png -> ariesRig.png, vulcanRig.png ...
    python tools/world_sprites.py vulcan         # one world's
    python tools/world_sprites.py vulcan Rig     # only these of it

A city's glass takes its world's colour too (GLASSY): amber on Aries, crimson on Vulcan, elsewhere the colour of its dust. Vulcan's
cities are red from the first dome of dust (the owner's choice), its other buildings purple basalt.
Dust is the only warm grey in the Moon's pictures (metal and glass are cool greys), which is how it is told apart.
"""
import sys
from pathlib import Path
from PIL import Image

OUT = Path(__file__).resolve().parent.parent / 'prototype' / 'sprites'
NEW = [2, 4, 6, *range(8, 16)]   # the levels drawn by space_cities.py
CITIES = [*(f'Settle{n}' for n in range(1, 6)), *(f'City{n}' for n in NEW), *(f'Ruin{n}' for n in range(1, 6)), *(f'CityRuin{n}' for n in NEW),
          'Settlement', 'House', 'HouseB', 'HouseC', 'House2', 'House2B', 'House3', 'House3B', 'RuinHouse']
GLASSY = {n for n in CITIES if n[:4] in ('City', 'Sett', 'Ruin') and n not in ('Settlement', 'RuinHouse')} | {'House3', 'House3B'}
NAMES = [*CITIES, 'Rig', 'Station', 'StationHouse',
         'Solar', 'Nuclear', 'Fusion', 'Mortar', 'Turret', 'Airdef', 'Silo', 'Drill']


def rust(light):
    return min(255, round(light * 0.93 + 46)), round(light * 0.82 - 2), round(light * 0.70 - 16)


def basalt(light):
    return round(light * 0.70 + 22), round(light * 0.60 + 10), round(light * 0.78 + 24)


def ice(light):
    return round(light * 0.62 + 10), min(255, round(light * 0.84 + 34)), min(255, round(light * 0.84 + 46))


def gold(light):
    return min(255, round(light * 0.98 + 26)), min(255, round(light * 0.90 + 12)), round(light * 0.66 + 2)


def bronze(light):
    return round(light * 0.58 + 4), min(255, round(light * 0.80 + 10)), round(light * 0.62 + 6)


def navy(light):
    return round(light * 0.44 + 6), round(light * 0.54 + 10), min(255, round(light * 0.96 + 24))


def coral(light):
    return min(255, round(light * 0.92 + 40)), round(light * 0.60 + 6), round(light * 0.58 + 6)


def ember(light):
    return min(255, round(light * 0.82 + 36)), round(light * 0.46 + 2), round(light * 0.42 + 4)


def tint(dark, light):
    """glass of one colour, from its darkest to its palest"""
    def f(r, g, b):
        t = max(0, min(1, ((r * 3 + g * 5 + b * 2) / 10 - 85) / 150))
        return tuple(round(p + (q - p) * t) for p, q in zip(dark, light))
    return f


def amber(r, g, b):
    return b, round(g * 0.9), r


def crimson(r, g, b):
    return b, round(r * 0.75), round(g * 0.62)


WORLDS = {  # its dust, its cities' glass, and the Moon pictures it has no use for
    'aries': (rust, amber, []),
    'vulcan': (basalt, crimson, ['Drill']),
    'athena': (ice, tint((28, 127, 146), (214, 251, 255)), []),
    'hermes': (gold, tint((154, 116, 40), (255, 244, 207)), ['Drill']),
    'hephaestus': (bronze, tint((44, 107, 78), (212, 245, 220)), ['Drill']),
    'triton': (navy, tint((44, 63, 158), (219, 228, 255)), []),
    'amphitrite': (coral, tint((168, 72, 72), (255, 230, 224)), []),
}
CITY_DUST = {'vulcan': ember}                      # (a world whose cities are another colour than its other buildings)
STEEL = {(0x7d, 0x85, 0x8f), (0x9a, 0xa1, 0xa8), (0x6b, 0x72, 0x7a)}   # masts, doors and tubes: not glass


CRATE = {(0xa4, 0xad, 0x93), (0x7d, 0x87, 0x69), (0x59, 0x61, 0x4c)}   # the nuclear plant's worn paint (NUKE_CRATE in moon_town_sprites.py): half that world's dust


def recolour(c, dust, glass):
    r, g, b, a = c
    if (r, g, b) in CRATE and a > 8:
        return (*(round(p * 0.5 + q * 0.5) for p, q in zip((r, g, b), dust((r * 3 + g * 5 + b * 2) / 10))), a)
    if glass and b - r > 12 and (r, g, b) not in STEEL:
        r, g, b = glass(r, g, b)
    light = (r * 3 + g * 5 + b * 2) / 10
    if a < 8 or not (r >= g >= b and 4 <= r - b <= 30 and light > 62):
        return r, g, b, a
    return (*dust(light), a)


for world in sys.argv[1:2] or WORLDS:
    dust, glass, no = WORLDS[world]
    for name in sys.argv[2:] or [n for n in NAMES if n not in no]:
        im = Image.open(OUT / f'moon{name}.png').convert('RGBA')
        old = list(im.getdata())
        d = CITY_DUST.get(world, dust) if name in CITIES else dust
        new = [recolour(c, d, glass if name in GLASSY else None) for c in old]
        im.putdata(new)
        im.save(OUT / f'{world}{name}.png', optimize=True)
        print(f'{world}{name}.png: {sum(p != q for p, q in zip(old, new))} of {sum(c[3] > 8 for c in old)} pixels are dust')
