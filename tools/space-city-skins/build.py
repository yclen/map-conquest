"""Puts space-cities.html together at the top of the repo: page.html with every picture and a real piece of each world's ground inside.

    python tools/space-city-skins/build.py     # draws the sprites again too
"""
import base64, io, json, subprocess, tempfile
from pathlib import Path
from PIL import Image
import sprites

D = Path(__file__).resolve().parent; R = D.parent.parent
PATCH = {'moon': (134, 89), 'aries': (380, 192), 'vulcan': (217, 88), 'hephaestus': (70, 135), 'athena': (72, 92), 'hermes': (236, 141), 'triton': (36, 110), 'amphitrite': (36, 39)}   # 66 x 90 tiles from here
TODAY = {'moon': 'moonSettle5', 'aries': 'ariesSettle5', 'vulcan': 'vulcanSettle5', 'hephaestus': 'moonSettle4', 'athena': 'moonSettle4', 'hermes': 'moonSettle4', 'triton': 'moonSettle4', 'amphitrite': 'moonSettle4'}


def uri(img):
    f = io.BytesIO(); img.save(f, 'PNG', optimize=True); return 'data:image/png;base64,' + base64.b64encode(f.getvalue()).decode()


def main():
    sprites.main()
    pics = {p.stem: uri(Image.open(p)) for p in sorted(sprites.OUT.glob('*.png'))}
    for w, n in TODAY.items(): pics[w + 'Today'] = uri(Image.open(R / 'prototype' / 'sprites' / f'{n}.png'))
    with tempfile.TemporaryDirectory() as t:
        size = json.loads(subprocess.run(['node', str(D / 'ground.js'), t], capture_output=True, text=True, check=True).stdout)
        for w, (x, y) in PATCH.items():
            pics[w + 'Ground'] = uri(Image.frombytes('RGBA', (size[w],) * 2, (Path(t) / f'{w}.rgba').read_bytes()).crop((x, y, x + 66, y + 90)).convert('RGB'))
    out = (D / 'page.html').read_text(encoding='utf8').replace('/*PICS*/', 'const PICS = ' + json.dumps(pics) + ';')
    (R / 'space-cities.html').write_text(out, encoding='utf8', newline='\n'); print('space-cities.html', len(out) // 1024, 'KB')


if __name__ == '__main__':
    import sys; sys.argv = sys.argv[:1]; main()
