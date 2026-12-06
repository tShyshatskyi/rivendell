"""Minimal Rivendell app icons, drawn as flat vector shapes (supersampled, then downscaled).

python assets/icon/make_icon.py  ->  assets/icon/rivendell-{sapling,tree,leaf}.ico/.png and preview.png
"""
import math
from pathlib import Path

from PIL import Image, ImageDraw

OUT = Path(__file__).parent
S = 1024  # drawing size; downscaled for the icon sizes
FOREST = (31, 61, 43, 255)  # the app's top bar
FOREST_2 = (47, 93, 58, 255)
PARCHMENT = (245, 238, 220, 255)
LEAF = (143, 190, 104, 255)


def rounded_bg(color, radius=0.22):
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    ImageDraw.Draw(img).rounded_rectangle([0, 0, S - 1, S - 1], radius=int(S * radius), fill=color)
    return img


def leaf(cx, cy, length, width, angle_deg, steps=80):
    """A pointed leaf from its base (cx, cy) along angle; returns polygon points."""
    a = math.radians(angle_deg)
    ux, uy = math.cos(a), -math.sin(a)
    nx, ny = -uy, ux
    pts = []
    for side in (1, -1):
        rng = range(steps + 1) if side == 1 else range(steps, -1, -1)
        for i in rng:
            t = i / steps
            half = width / 2 * math.sin(math.pi * t) ** 0.85 * (1 - 0.25 * t)
            px = cx + ux * length * t + nx * half * side
            py = cy + uy * length * t + ny * half * side
            pts.append((px, py))
    return pts


def stroke(d, pts, w, color):
    d.line(pts, fill=color, width=w, joint="curve")
    r = w / 2
    for x, y in (pts[0], pts[-1]):
        d.ellipse([x - r, y - r, x + r, y + r], fill=color)


def sapling():
    img = rounded_bg(FOREST)
    d = ImageDraw.Draw(img)
    # stem: a gentle curve up from the ground line
    stem = [(512 + 30 * math.sin(t * math.pi / 2) - 15, 800 - 470 * t) for t in [i / 40 for i in range(41)]]
    stroke(d, stem, 46, PARCHMENT)
    d.polygon(leaf(520, 470, 300, 170, 35), fill=PARCHMENT)
    d.polygon(leaf(505, 560, 270, 150, 150), fill=PARCHMENT)
    stroke(d, [(330, 800), (700, 800)], 40, PARCHMENT)
    return img


def tree():
    img = rounded_bg(PARCHMENT)
    d = ImageDraw.Draw(img)
    # three round crowns over a forked trunk: an old, wise tree
    for (x, y, r) in [(512, 380, 190), (360, 470, 150), (664, 470, 150)]:
        d.ellipse([x - r, y - r, x + r, y + r], fill=FOREST_2)
    stroke(d, [(512, 820), (512, 520)], 64, FOREST)
    stroke(d, [(512, 640), (420, 540)], 40, FOREST)
    stroke(d, [(512, 600), (610, 510)], 40, FOREST)
    stroke(d, [(370, 830), (654, 830)], 36, FOREST)
    return img


def single_leaf():
    img = rounded_bg(FOREST)
    d = ImageDraw.Draw(img)
    pts = leaf(300, 760, 560, 330, 45)
    d.polygon(pts, fill=LEAF)
    a = math.radians(45)
    stroke(d, [(300 - 70 * math.cos(a), 760 + 70 * math.sin(a)), (300 + 470 * math.cos(a), 760 - 470 * math.sin(a))], 26, FOREST)
    return img


def save(name, img):
    sizes = [16, 24, 32, 48, 64, 128, 256]
    img.resize((256, 256), Image.LANCZOS).save(OUT / f"rivendell-{name}.ico", sizes=[(s, s) for s in sizes])
    img.resize((512, 512), Image.LANCZOS).save(OUT / f"rivendell-{name}.png")


variants = {"sapling": sapling(), "tree": tree(), "leaf": single_leaf()}
for n, im in variants.items():
    save(n, im)

# preview: each variant at 128, 48, 32, 16 px (16/32 enlarged ×4 nearest, as a taskbar would show them) on light and dark
cell = 140
prev = Image.new("RGBA", (cell * 4 * 2 + 40, cell * 3 + 20), (255, 255, 255, 255))
dark = ImageDraw.Draw(prev)
dark.rectangle([cell * 4 + 20, 0, prev.width, prev.height], fill=(32, 32, 32, 255))
for row, im in enumerate(variants.values()):
    for half in (0, 1):
        for col, s in enumerate([128, 48, 32, 16]):
            small = im.resize((s, s), Image.LANCZOS)
            shown = small if s >= 48 else small.resize((s * 4 if s == 16 else s * 2,) * 2, Image.NEAREST)
            x = half * (cell * 4 + 20) + col * cell + (cell - shown.width) // 2
            y = 10 + row * cell + (cell - shown.height) // 2
            prev.alpha_composite(shown, (x, y))
prev.save(OUT / "preview.png")
print("done")
