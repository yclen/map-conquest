"""The one picture to show: the Moon's 16 cities, and the other worlds' at a few sizes, each on its own ground.

    python tools/space-city-skins/cities.py && python tools/space-city-skins/picture.py     # writes shots/space-cities.png
"""
import json, subprocess, tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import cities as c

W, K = 1080, 33                                      # pixels across, pixels a tile
PATCH = {'moon': (134, 89), 'aries': (380, 192), 'vulcan': (217, 88), 'hephaestus': (70, 135), 'athena': (72, 92), 'hermes': (236, 141), 'triton': (36, 110), 'amphitrite': (36, 39)}
ROWS = [range(1, 9), range(9, 13), range(13, 17)]
FEW = [1, 5, 7, 10, 13, 16]
font = lambda n: ImageFont.truetype('C:/Windows/Fonts/segoeuib.ttf', n)
INK, GOLD = (24, 22, 26), (255, 209, 92)

tmp = Path(tempfile.mkdtemp())
size = json.loads(subprocess.run(['node', str(c.D / 'ground.js'), str(tmp)], capture_output=True, text=True, check=True).stdout)


def ground(w, h):
    n = size[w]; im = Image.frombytes('RGBA', (n, len((raw := (tmp / f'{w}.rgba').read_bytes())) // 4 // n), raw); x, y = PATCH[w]
    return im.crop((x, y, x + W // K + 1, y + h // K + 1)).resize(((W // K + 1) * K, (h // K + 1) * K), Image.Resampling.BICUBIC).crop((0, 0, W, h))


def row(out, w, steps, y, numbers):
    """the cities standing on one line at y, all to the same scale"""
    ims = [(l, c.world(c.moon(l), w), round(c.TILES[l] * K)) for l in steps]; gap = (W - 24 - sum(n for *_, n in ims)) / len(ims); x = 12 + gap / 2; d = ImageDraw.Draw(out)
    for l, im, n in ims:
        out.alpha_composite(im.resize((im.width * 12, im.height * 12), Image.Resampling.NEAREST).resize((n, n), Image.Resampling.BOX), (round(x), y - n))
        if numbers:
            m, now = x + n / 2, l in c.HAVE
            d.rounded_rectangle((m - 25, y + 8, m + 25, y + 46), 19, fill=GOLD if now else INK); d.text((m, y + 27), str(l), font=font(26), fill=INK if now else 'white', anchor='mm')
        x += n + gap


def name(d, x, y, text):
    f = font(32); d.rounded_rectangle((x, y, x + d.textlength(text, font=f) + 32, y + 48), 12, fill=INK); d.text((x + 16, y + 24), text, font=f, fill='white', anchor='lm')


MOON, EACH = 790, 212
out = Image.new('RGBA', (W, MOON + 7 * EACH), INK); out.paste(ground('moon', MOON), (0, 0)); d = ImageDraw.Draw(out)
name(d, 16, 16, 'Moon: 16 city sizes')
f = font(28); t = 'in the game now'; x = W - 16 - d.textlength(t, font=f) - 32; d.rounded_rectangle((x, 16, W - 16, 64), 12, fill=GOLD); d.text((x + 16, 40), t, font=f, fill=INK, anchor='lm')
for steps, y in zip(ROWS, (228, 460, 730)): row(out, 'moon', steps, y, True)
for k, w in enumerate(c.WORLDS[1:]):
    y = MOON + k * EACH; out.paste(ground(w, EACH), (0, y)); row(out, w, FEW, y + EACH - 6, False); name(d, 16, y + 12, w.capitalize())
(c.T.parent / 'shots').mkdir(exist_ok=True)
out.convert('RGB').save(c.T.parent / 'shots' / 'space-cities.png', optimize=True)
