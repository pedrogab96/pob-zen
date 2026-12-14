# Converts the tree art that the poe2-toolkit extracts (the PNG files of tree-extractor's --out folder) to WebP for the screen.
# Only the toolkit's images are used by the tree: the sprite sheet of the passive icons, the node frames and the class portraits and rings.
# The atlas indexes (skills.json, frame.json) are copied as they are: each frame is {frame: {x, y, w, h}}.
# usage: py -I convert-toolkit-tree.py <toolkit tree output folder> <output folder>
# Example: py -I convert-toolkit-tree.py "C:\Users\pedro\OpenBot\Shared\poe2-app\tree-out" screen\tree\toolkit
import json, os, shutil, sys
from PIL import Image

# Sheets are lossy with alpha (small files, the icons stay sharp at the sizes the tree uses). Frames are lossless (small).
SHEETS = {'assets/skills.png': 'skills.webp', 'assets/frame.png': 'frame.webp'}
CENTRE_PREFIXES = ('portrait-', 'ring-', 'ascendancy-')

def save(src, dst, quality):
    im = Image.open(src)
    im.load()
    im.save(dst, 'WEBP', quality=quality, method=6, alpha_quality=90)
    print(f'{os.path.basename(dst)}: {im.size[0]}x{im.size[1]}, {os.path.getsize(dst) // 1024} KB')

def main(source, target):
    os.makedirs(target, exist_ok=True)
    for rel, out in SHEETS.items():
        save(os.path.join(source, rel), os.path.join(target, out), quality=90)
    for name in ('skills', 'frame'):
        shutil.copyfile(os.path.join(source, 'assets', name + '.json'), os.path.join(target, name + '.json'))
    centre = os.path.join(source, 'centre')
    for name in sorted(os.listdir(centre)):
        if name.endswith('.png') and name.startswith(CENTRE_PREFIXES):
            save(os.path.join(centre, name), os.path.join(target, name[:-4] + '.webp'), quality=88)
    shutil.copyfile(os.path.join(source, 'classes.json'), os.path.join(target, 'classes.json'))

if __name__ == '__main__':
    if len(sys.argv) != 3:
        raise SystemExit(__doc__)
    main(sys.argv[1], sys.argv[2])
