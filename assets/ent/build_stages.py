"""The Lorekeeper's seven growth stages, recovered from ref/lorekeeper-stages-simple.png and snapped to the stage-5
palette (v5/palette.json), so every stage belongs to one family. Animations are made from each stage's pixels in
code (breathing, blinking, swaying lanterns, motes, a hop, sleep), no image model involved.

python assets/ent/build_stages.py OUT_DIR
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

import build_lorekeeper as b

HERE = Path(__file__).parent
F = float(__import__("os").environ.get("ENT_F", "4.5"))  # picture pixels per sprite pixel: stage 5 fits 96 px, stage 7 160 px
GROUND_Y = 769  # the picture's ground line, just under every stage's feet


def stage_columns(img, bg):
    """x ranges of the seven stages: runs of columns with figure pixels above the ground."""
    m = ~b.is_bg(img[:GROUND_Y - 2], bg)
    cols = m.sum(0)
    runs, start = [], None
    for x, c in enumerate(cols):
        if c > 0 and start is None:
            start = x
        if c == 0 and start is not None:
            if x - start > 15:
                runs.append([start, x])
            start = None
    # the last two figures touch: split them at the thinnest column between them
    while len(runs) < 8:
        s, e = max(runs, key=lambda r: r[1] - r[0])
        mid = s + (e - s) // 3 + int(np.argmin(cols[s + (e - s) // 3:e - (e - s) // 3]))
        i = runs.index([s, e])
        runs[i:i + 1] = [[s, mid], [mid, e]]
    return runs


def recover(img, bg, x0, x1, pal):
    ys = np.nonzero((~b.is_bg(img[:GROUND_Y - 2, x0:x1], bg)).any(1))[0]
    y0 = max(0, ys.min() - 8)
    p = img[y0:GROUND_Y + 6, max(0, x0 - 8):x1 + 8]
    ph = min(np.arange(0, F, F / 6), key=lambda q: b.grid_error(p, F, q))
    small = b.resample(p, F, ph)
    idx, mask = b.snap(small, pal, bg)
    idx, keep, ground = b.cleanup(idx, mask, pal)
    if ground is None:  # the feet's lowest row stands on the ground
        ground = int(np.nonzero(keep.any(1))[0].max()) + 1
    return b.to_image(idx, keep, pal), ground


def main():
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "out")
    out.mkdir(parents=True, exist_ok=True)
    img = b.load("lorekeeper-stages-simple.png")
    bg = np.median(img[5:40, 5:40].reshape(-1, 3), axis=0)
    pal = np.array([[int(h[i:i + 2], 16) for i in (1, 3, 5)] for h in json.loads((HERE / "v5" / "palette.json").read_text())], np.float32)
    # blossoms of the elders: pink, which stage 5 never needed
    pal = np.concatenate([pal, np.array([[0x8a, 0x3a, 0x55], [0xd9, 0x6f, 0x93], [0xf4, 0xa6, 0xc0], [0xfc, 0xd5, 0xe2]], np.float32)])
    for n, (x0, x1) in enumerate(stage_columns(img, bg), start=1):
        im, ground = recover(img, bg, x0, x1, pal)
        a = np.asarray(im)[..., 3]
        ys, xs = np.nonzero(a)
        print(f"stage {n}: x {x0}-{x1}, sprite {xs.max() - xs.min() + 1}x{ground - ys.min()}")
        im.save(out / f"raw-s{n}.png")


if __name__ == "__main__":
    main()
