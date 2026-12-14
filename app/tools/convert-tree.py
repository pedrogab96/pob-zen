# Converts the Path of Building tree images (.dds.zst and .png) so the screen can show them.
# Common images become PNG/WEBP. Stacked textures (one .dds with several layers, like the passive icons) become one image per layer:
#   "name.dds.zst#3" is the 3rd layer (PoB calls layers by number, starting at 1), and "name.dds.zst" alone is the 1st.
# Writes sizes.json with the size of each image: the engine needs it to compute the texture coordinates.
# usage: py -I convert-tree.py <PoB TreeData folder> <output folder>
# usage: py -I convert-tree.py --assets <PoB Assets folder> <output folder>  (rings; output folder: screen\tree\pob\assets)
# usage: py -I convert-tree.py --join <screen\tree\pob folder>
# Example: py -I convert-tree.py "%APPDATA%\Path of Building Community (PoE2)\TreeData\1_0" screen\tree\pob\1_0
import io, json, os, struct, sys
import zstandard
from PIL import Image

# Jewel and node rings that PoB loads from Assets/ (not from TreeData/).
ASSET_FILES = ['ShadedOuterRing.png', 'ShadedOuterRingFlipped.png', 'ShadedInnerRing.png', 'ShadedInnerRingFlipped.png', 'ring.png', 'small_ring.png']

# DXGI formats used by the stacks: (kind, bytes per 4x4 block or per pixel).
FORMATS = {71: ('block', 8), 98: ('block', 16), 28: ('pixel', 4), 87: ('pixel', 4)}  # BC1, BC7, RGBA8, BGRA8

def layer_bytes(fmt, w, h, mips):
    total = 0
    for m in range(mips):
        mw, mh = max(1, w >> m), max(1, h >> m)
        kind, n = FORMATS[fmt]
        total += (((mw + 3) // 4) * ((mh + 3) // 4) * n) if kind == 'block' else mw * mh * n
    return total

def layers_of_dds(dds):
    # A .dds with several layers (DX10, arraySize > 1): returns one image per layer. Without a stack, returns None.
    if dds[84:88] != b'DX10':
        return None
    array_size = struct.unpack_from('<I', dds, 140)[0]  # DDS_HEADER_DXT10.arraySize
    if array_size <= 1:
        return None
    height, width = struct.unpack_from('<II', dds, 12)
    mips = struct.unpack_from('<I', dds, 28)[0]
    fmt = struct.unpack_from('<I', dds, 128)[0]
    if fmt not in FORMATS:
        raise SystemExit(f'DXGI format {fmt} not supported in a stack ({width}x{height}).')
    size = layer_bytes(fmt, width, height, mips)
    header = bytearray(dds[:128]); struct.pack_into('<I', header, 28, 1)   # only detail level 1
    dx10 = bytearray(dds[128:148]); struct.pack_into('<I', dx10, 12, 1)    # one layer only
    images = []
    for i in range(array_size):
        start = 148 + i * size
        slice_ = dds[start:start + layer_bytes(fmt, width, height, 1)]
        im = Image.open(io.BytesIO(bytes(header) + bytes(dx10) + slice_))
        im.load()
        images.append(im)
    return images

def save_image(im, path):
    # Small image without loss; large image with light lossy compression (package size matters).
    if im.width * im.height <= 256 * 256:
        im.save(path, 'WEBP', lossless=True, method=6)
    else:
        im.save(path, 'WEBP', quality=88, method=4)

def convert(source, target, names=None):
    os.makedirs(target, exist_ok=True)
    sizes = {}
    used = set()
    for name in sorted(os.listdir(source)):
        if names is not None and name not in names:
            continue
        path = os.path.join(source, name)
        if name.endswith('.dds.zst'):
            base = name[:-len('.dds.zst')]
            dds = zstandard.ZstdDecompressor().stream_reader(open(path, 'rb')).read()
            stack = layers_of_dds(dds)
            if stack is not None:
                for i, im in enumerate(stack, 1):
                    im = im.convert('RGBA')
                    out = f'{base}__{i}.webp'
                    if out in used:
                        raise SystemExit(f'Repeated names in {source}: {out}')
                    used.add(out)
                    save_image(im, os.path.join(target, out))
                    sizes[f'{name}#{i}'] = {'file': out, 'w': im.width, 'h': im.height}
                sizes[name] = dict(sizes[f'{name}#1'])
                continue
            im = Image.open(io.BytesIO(dds))
            im.load()
        elif name.lower().endswith('.png'):
            base = name[:-len('.png')]
            im = Image.open(path)
            im.load()
        elif name.lower().endswith('.webp'):
            # Tree 1.0 keeps its sprite sheets (backgrounds per ascendancy, frames, skill icons) as WebP.
            base = name[:-len('.webp')]
            im = Image.open(path)
            im.load()
        else:
            continue
        im = im.convert('RGBA')
        if name.lower().endswith('.webp'):
            out = name  # big sprite sheets stay WebP (a PNG of 3000x3000 would be far bigger)
            if out in used:
                raise SystemExit(f'Repeated names in {source}: {out}')
            used.add(out)
            save_image(im, os.path.join(target, out))
        else:
            out = base + '.png'
            if out in used:
                raise SystemExit(f'Repeated names in {source}: {out}')
            used.add(out)
            im.save(os.path.join(target, out), optimize=True)
        sizes[name] = {'file': out, 'w': im.width, 'h': im.height}
    with open(os.path.join(target, 'sizes.json'), 'w', encoding='utf-8') as f:
        json.dump(sizes, f, ensure_ascii=False, indent=1)
    print(f'{len(sizes)} images in {target}')

def join(folder):
    # Joins the sizes.json of every version into sizes.js, which the screen loads without waiting.
    # Each item: "version/original name" -> [width, height, file].
    # Folders converted before the rename have tamanhos.json with the key "arquivo"; they are still read.
    everything = {}
    for version in sorted(os.listdir(folder)):
        path = os.path.join(folder, version, 'sizes.json')
        if not os.path.isfile(path):
            path = os.path.join(folder, version, 'tamanhos.json')
        if not os.path.isfile(path):
            continue
        with open(path, encoding='utf-8') as f:
            for name, t in json.load(f).items():
                everything[f'{version}/{name}'] = [t['w'], t['h'], t.get('file', t.get('arquivo'))]
    with open(os.path.join(folder, 'sizes.js'), 'w', encoding='utf-8') as f:
        f.write('// Generated by tools/convert-tree.py. Do not edit by hand.\n')
        f.write('window.TREE_IMAGE_SIZES = ' + json.dumps(everything, ensure_ascii=False) + ';\n')
    print(f'{len(everything)} entries in {folder}')

if __name__ == '__main__':
    if sys.argv[1] == '--join':
        join(sys.argv[2])
    elif sys.argv[1] == '--assets':
        convert(sys.argv[2], sys.argv[3], ASSET_FILES)
    else:
        convert(sys.argv[1], sys.argv[2])
