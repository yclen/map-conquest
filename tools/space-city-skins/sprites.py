"""New skins for the cities of the other worlds: a proposal, nothing here is in the game yet.

    python tools/space-city-skins/sprites.py [sheet.png]   # writes tools/space-city-skins/sprites/*.png, and a contact sheet

Each city is <world>City<level>.png (levels 1, 5, 9, 12 and 16 of a 16-step ladder like Earth's; all 16 for Aries), at the size in
pixels of Earth's city of that level, 10 pixels to a tile, so GROWN_CITY in prototype/pictures.js can take them as they are.
Houses are 32 x 32 like the game's: <world>TownHouse, TownHouseB, TownHouse2, TownHouse3."""
import sys
from pathlib import Path
from PIL import Image
import worlds_a as a, worlds_b as b

OUT = Path(__file__).resolve().parent / 'sprites'
WORLDS = {'moon': (a.moon, a.moon_house), 'aries': (a.aries, a.aries_house), 'vulcan': (a.vulcan, a.vulcan_house), 'hephaestus': (a.heph, a.heph_house),
          'athena': (b.athena, b.athena_house), 'hermes': (b.hermes, b.hermes_house), 'triton': (b.triton, b.triton_house), 'amphitrite': (b.amph, b.amph_house)}
STEPS, HOUSES = (1, 5, 9, 12, 16), ('house', 'houseB', 'house2', 'house3')
GROUND = {'moon': '#807c7a', 'aries': '#c06a40', 'vulcan': '#322e36', 'hephaestus': '#d2bc60', 'athena': '#e2dfd6', 'hermes': '#5b534c', 'triton': '#d6bab0', 'amphitrite': '#c4daeb'}


def main():
    OUT.mkdir(exist_ok=True); rows = []
    for w, (city, house) in WORLDS.items():
        r = []
        for l in (range(1, 17) if w == 'aries' else STEPS):
            img = city(l).image(); img.save(OUT / f'{w}City{l}.png'); r.append((l, img))
        hs = []
        for h in HOUSES: img = house(h).image(); img.save(OUT / f'{w}Town{h[0].upper()}{h[1:]}.png'); hs.append(img)
        rows.append((w, [i for l, i in r if l in STEPS] + hs, [i for l, i in r]))
    if len(sys.argv) > 1:
        only = sys.argv[2].split(',') if len(sys.argv) > 2 else None; k = 4
        rows = [r for r in rows if not only or r[0] in only]
        sheet = Image.new('RGBA', (470 * k, 112 * k * len(rows)))
        for n, (w, pics, _) in enumerate(rows):
            sheet.paste(Image.new('RGBA', (470 * k, 112 * k), GROUND[w]), (0, n * 112 * k)); x = 4
            for p in pics: q = p.resize((p.width * k, p.height * k), 0); sheet.alpha_composite(q, (x * k, (n * 112 + 110 - p.height) * k)); x += p.width + 3
        sheet.save(sys.argv[1])


if __name__ == '__main__':
    main()
