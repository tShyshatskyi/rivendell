"""Recover true-resolution pixel art from the upscaled AI references of the Lorekeeper.

The image model draws "pixel art" enlarged ~3.3x with soft, uneven cell edges. For every panel we search the
cell size and phase that make the cells most uniform, take each cell's median colour, snap all panels to one shared
palette (k-means over every panel), drop the grey background and close the outline. The result is a starting point
for hand cleanup in Aseprite, not final art.

python assets/ent/build_lorekeeper.py OUT_DIR
"""
import json
import sys
from pathlib import Path

import numpy as np
from PIL import Image

REF = Path(__file__).parent / "ref"
BG_TOL = 22


def load(name):
    return np.asarray(Image.open(REF / name).convert("RGB")).astype(np.float32)


def panels_storyboard(img, cols=4, rows=4):
    h, w, _ = img.shape
    out = []
    for r in range(rows):
        for c in range(cols):
            y0, y1 = int(r * h / rows) + 6, int((r + 1) * h / rows) - 6
            x0, x1 = int(c * w / cols) + 6, int((c + 1) * w / cols) - 6
            out.append(img[y0:y1, x0:x1])
    return out


def is_bg(px, bg):
    return np.abs(px - bg).sum(-1) < BG_TOL * 3


def grid_error(p, f, ph):
    g = p.mean(-1)
    ys = np.arange(ph, p.shape[0] - f, f)
    xs = np.arange(ph, p.shape[1] - f, f)
    yc, xc = (ys + f / 2).astype(int), (xs + f / 2).astype(int)
    err = 0.0
    for dy, dx in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
        a = g[np.clip(yc + dy, 0, g.shape[0] - 1)][:, np.clip(xc + dx, 0, g.shape[1] - 1)]
        err += np.abs(a - g[yc][:, xc]).mean()
    return err


def best_grid(p, sizes=np.arange(2.9, 3.9, 0.05)):
    """Cell size and phase with the least colour variance inside cells."""
    best = None
    g = p.mean(-1)
    for f in sizes:
        for ph in np.arange(0, f, f / 4):
            ys = np.arange(ph, p.shape[0] - f, f)
            xs = np.arange(ph, p.shape[1] - f, f)
            # sample 4 points inside each cell, compare with the cell centre
            yc, xc = (ys + f / 2).astype(int), (xs + f / 2).astype(int)
            err = 0.0
            for dy, dx in ((-1, -1), (-1, 1), (1, -1), (1, 1)):
                a = g[np.clip(yc + dy, 0, g.shape[0] - 1)][:, np.clip(xc + dx, 0, g.shape[1] - 1)]
                b = g[yc][:, xc]
                err += np.abs(a - b).mean()
            if best is None or err < best[0]:
                best = (err, f, ph)
    return best[1], best[2]


def resample(p, f, ph):
    ys = np.arange(ph, p.shape[0] - f + 0.01, f)
    xs = np.arange(ph, p.shape[1] - f + 0.01, f)
    out = np.zeros((len(ys), len(xs), 3), np.float32)
    for i, y in enumerate(ys):
        for j, x in enumerate(xs):
            cell = p[int(y + 0.5):int(y + f - 0.5), int(x + 0.5):int(x + f - 0.5)].reshape(-1, 3)
            out[i, j] = np.median(cell, axis=0)
    return out


def kmeans(data, k, iters=25, seed=1):
    rng = np.random.default_rng(seed)
    c = data[rng.choice(len(data), k, replace=False)]
    for _ in range(iters):
        d = ((data[:, None, :] - c[None]) ** 2).sum(-1)
        lab = d.argmin(1)
        for i in range(k):
            m = data[lab == i]
            if len(m):
                c[i] = m.mean(0)
    return c


def snap(small, pal, bg):
    mask = is_bg(small, bg)
    d = ((small[..., None, :] - pal[None, None]) ** 2).sum(-1)
    idx = d.argmin(-1)
    return idx, mask


def cleanup(idx, mask, pal):
    """Remove isolated specks of background-ish noise and give the silhouette a closed dark outline."""
    h, w = mask.shape
    keep = ~mask
    # drop opaque cells with <=1 opaque neighbour (antialias crumbs around the silhouette)
    nb = np.zeros_like(keep, dtype=int)
    for dy, dx in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        nb += np.roll(np.roll(keep, dy, 0), dx, 1)
    keep &= nb >= 2
    dark = int(np.argmin(pal.sum(1)))
    # close the outline: a transparent cell next to the silhouette stays transparent, but opaque edge cells
    # that are lighter than the outline and touch transparency become outline only if they were nearly dark
    lum = pal.sum(1)[idx]
    edge = keep & ~(np.roll(keep, 1, 0) & np.roll(keep, -1, 0) & np.roll(keep, 1, 1) & np.roll(keep, -1, 1))
    idx = np.where(edge & (lum < 260), dark, idx)
    # remove the ground line: rows where one long thin run spans most of the width
    ground = None
    for y in range(h):
        if keep[y].sum() > 0.6 * w and (y == h - 1 or keep[y + 1].sum() < 0.3 * w):
            keep[y] = False
            ground = y
    # keep the main figure and small effects near it; drop anything touching the panel border
    lab = np.zeros((h, w), int)
    n = 0
    sizes = {}
    for y in range(h):
        for x in range(w):
            if keep[y, x] and not lab[y, x]:
                n += 1
                stack = [(y, x)]
                lab[y, x] = n
                cnt, border = 0, False
                while stack:
                    cy, cx = stack.pop()
                    cnt += 1
                    border |= cy in (0, h - 1) or cx in (0, w - 1)
                    for ny, nx in ((cy + 1, cx), (cy - 1, cx), (cy, cx + 1), (cy, cx - 1)):
                        if 0 <= ny < h and 0 <= nx < w and keep[ny, nx] and not lab[ny, nx]:
                            lab[ny, nx] = n
                            stack.append((ny, nx))
                sizes[n] = (cnt, border)
    main = max(sizes, key=lambda k: sizes[k][0])
    ys, xs = np.nonzero(lab == main)
    y0, y1, x0, x1 = ys.min() - 8, ys.max() + 2, xs.min() - 10, xs.max() + 10
    for k, (cnt, border) in sizes.items():
        if k == main:
            continue
        cy, cx = np.argwhere(lab == k).mean(0)
        if border or cnt > 40 or not (y0 <= cy <= y1 and x0 <= cx <= x1):
            keep[lab == k] = False
    return idx, keep, ground


def to_image(idx, keep, pal):
    rgb = pal[idx].clip(0, 255).astype(np.uint8)
    a = (keep * 255).astype(np.uint8)
    return Image.fromarray(np.dstack([rgb, a]), "RGBA")


def place(img, ground, w, h, ground_row=94):
    """Stand the frame on its panel's ground line (ground -> ground_row), centred by bounding box."""
    a = np.asarray(img)[..., 3]
    xs = np.nonzero(a)[1]
    out = Image.new("RGBA", (w, h), (0, 0, 0, 0))
    out.alpha_composite(img, (w // 2 - (xs.min() + xs.max() + 1) // 2, ground_row - ground))
    return out


def align_x(frames, ref=0, rows=(69, 94), span=20):
    """Shift each frame horizontally so its roots overlap the reference frame's roots best. The roots stay planted
    in every pose, while arms, sparks and lanterns would drag a bounding-box or colour anchor around."""
    def legs(im):
        return np.asarray(im)[rows[0]:rows[1], :, 3] > 0
    r = legs(frames[ref])
    out = []
    for im in frames:
        m = legs(im)
        best = max(range(-span, span + 1), key=lambda d: (np.roll(m, d, 1) & r).sum() / max(1, (np.roll(m, d, 1) | r).sum()))
        moved = Image.new("RGBA", im.size, (0, 0, 0, 0))
        moved.alpha_composite(im, (best, 0)) if best >= 0 else moved.alpha_composite(im.crop((-best, 0, im.width, im.height)), (0, 0))
        out.append(moved)
    return out


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else "out")
    out.mkdir(parents=True, exist_ok=True)
    sb = load("lorekeeper-storyboard.png")
    bg = np.median(sb[5:40, 5:40].reshape(-1, 3), axis=0)
    panels = panels_storyboard(sb)
    sizes = np.arange(3.0, 4.0, 0.05)
    tot = [sum(min(grid_error(p, f, ph) for ph in np.arange(0, f, f / 4)) for p in panels) for f in sizes]
    F = float(sizes[int(np.argmin(tot))])
    print(f"shared cell size {F:.2f}px")
    small = []
    for p in panels:
        ph = min(np.arange(0, F, F / 6), key=lambda q: grid_error(p, F, q))
        small.append(resample(p, F, ph))
    fg = np.concatenate([s[~is_bg(s, bg)] for s in small])
    anchors = np.array([[0x2a, 0x7f, 0x8f], [0x5f, 0xd4, 0xe0], [0xff, 0xd9, 0x70], [0xff, 0xf6, 0xc8], [0xf0, 0xa0, 0x30]], np.float32)
    pal = np.concatenate([kmeans(fg, 26), anchors])
    pal = pal[np.argsort(pal.sum(1))]
    frames = []
    for s in small:
        idx, mask = snap(s, pal, bg)
        idx, keep, ground = cleanup(idx, mask, pal)
        frames.append(place(to_image(idx, keep, pal), ground, 96, 96))
    frames = align_x(frames)
    for fr in frames:  # leftover ground-line cells below the feet
        px = fr.load()
        for y in range(94, 96):
            for x in range(96):
                px[x, y] = (0, 0, 0, 0)
    names = ["idle", "think", "joy", "sleep"]
    for r, name in enumerate(names):
        sheet = Image.new("RGBA", (96 * 4, 96), (0, 0, 0, 0))
        for c in range(4):
            sheet.alpha_composite(frames[r * 4 + c], (c * 96, 0))
        sheet.save(out / f"lk-s5-{name}.png")
    for i, fr in enumerate(frames):
        fr.save(out / f"lk-s5-f{i + 1:02d}.png")
    (out / "palette.json").write_text(json.dumps(["#%02x%02x%02x" % tuple(int(v) for v in c) for c in pal]))
    prev = Image.new("RGBA", (96 * 4 * 4, 96 * 4 * 4), (128, 128, 130, 255))
    for i, fr in enumerate(frames):
        prev.alpha_composite(fr.resize((384, 384), Image.NEAREST), ((i % 4) * 384, (i // 4) * 384))
    prev.save(out / "preview-storyboard.png")
    durations = {"idle": [900, 450, 450, 140], "think": [500, 500, 500, 700], "joy": [180, 220, 260, 400], "sleep": [700, 900, 900, 700]}
    gif = [Image.new("RGBA", (288, 288), (128, 128, 130, 255)) for _ in frames]
    for g, fr in zip(gif, frames):
        g.alpha_composite(fr.resize((288, 288), Image.NEAREST))
    gif[0].save(out / "preview.gif", save_all=True, append_images=gif[1:], loop=0,
                duration=[d for n in names for d in durations[n]])
    (out / "lorekeeper.json").write_text(json.dumps({"frameWidth": 96, "frameHeight": 96, "groundRow": 94,
        "anims": {n: {"file": f"lk-s5-{n}.png", "durations": durations[n]} for n in names}}, indent=1))
    print("ok")
