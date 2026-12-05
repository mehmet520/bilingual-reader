#!/opt/homebrew/opt/ocrmypdf/libexec/bin/python
"""make_icon.py - the app icon from the designed picture (a rounded teal square with white margins, in the middle third).

  /opt/homebrew/opt/ocrmypdf/libexec/bin/python make_icon.py SOURCE.png
  -> assets/app-icon-1024.png (master, transparent outside the shape) and src/app/Resources/AppIcon.icns (16 to 1024 px)

The teal square is placed on Apple's macOS icon grid (an 824 px shape on a 1024 px canvas) and cut with a superellipse
(n = 5), close to macOS's continuous-corner mask, so no white corners stay. Pillow comes with ocrmypdf's Python."""
import os, subprocess, sys, tempfile
from PIL import Image, ImageChops

HERE = os.path.dirname(os.path.abspath(__file__))
CANVAS, SHAPE, N, SS = 1024, 824, 5.0, 4          # canvas, shape size, superellipse exponent, mask supersampling


def teal_box(im):
    """Bounding box of the non-white shape in the centred square."""
    bg = Image.new("RGB", im.size, (255, 255, 255))
    diff = ImageChops.difference(im.convert("RGB"), bg).convert("L").point(lambda v: 255 if v > 30 else 0)
    return diff.getbbox()


def mask(size):
    """Superellipse |x|^n + |y|^n <= 1, drawn large and scaled down for smooth edges."""
    big = size * SS
    m = Image.new("L", (big, big), 0); px = m.load(); r = big / 2
    for y in range(big):
        dy = abs((y + 0.5 - r) / r) ** N
        if dy >= 1:
            continue
        half = int(r * (1 - dy) ** (1 / N))
        for x in range(int(r - half), int(r + half)):
            px[x, y] = 255
    return m.resize((size, size), Image.LANCZOS)


def main(src):
    im = Image.open(src).convert("RGBA")
    w, h = im.size
    sq = im.crop(((w - h) // 2, 0, (w - h) // 2 + h, h))
    box = teal_box(sq)
    shape = sq.crop(box)
    # 3 % larger, centre cropped: the soft white edge of the drawing falls outside the mask
    grow = round(SHAPE * 1.03)
    shape = shape.resize((grow, grow), Image.LANCZOS)
    off = (grow - SHAPE) // 2
    shape = shape.crop((off, off, off + SHAPE, off + SHAPE))
    shape.putalpha(mask(SHAPE))
    icon = Image.new("RGBA", (CANVAS, CANVAS), (0, 0, 0, 0))
    icon.paste(shape, ((CANVAS - SHAPE) // 2, (CANVAS - SHAPE) // 2), shape)
    os.makedirs(os.path.join(HERE, "assets"), exist_ok=True)
    master = os.path.join(HERE, "assets", "app-icon-1024.png")
    icon.save(master)
    with tempfile.TemporaryDirectory() as td:
        iconset = os.path.join(td, "AppIcon.iconset"); os.mkdir(iconset)
        for s in (16, 32, 128, 256, 512):
            icon.resize((s, s), Image.LANCZOS).save(os.path.join(iconset, "icon_%dx%d.png" % (s, s)))
            icon.resize((s * 2, s * 2), Image.LANCZOS).save(os.path.join(iconset, "icon_%dx%d@2x.png" % (s, s)))
        out = os.path.join(HERE, "src", "app", "Resources", "AppIcon.icns")
        subprocess.run(["/usr/bin/iconutil", "-c", "icns", iconset, "-o", out], check=True)
    print(master); print(out); print("shape box in the source square:", box)


if __name__ == "__main__":
    sys.exit(main(sys.argv[1]) if len(sys.argv) == 2 else print(__doc__) or 2)
