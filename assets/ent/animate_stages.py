"""Animations for every Lorekeeper stage, made in code from the stage's own pixels (build_stages.py makes them).

idle  breathes (the upper body rises a pixel), the glowing heart and lanterns pulse, blinks
think golden motes circle above the head, the glow brightens
joy   a hop with sparkles, eyes wide
sleep eyes shut, the upper body slumps a pixel, "z"s float up

python assets/ent/animate_stages.py RAW_DIR OUT_DIR   (RAW_DIR: build_stages.py's raw-s<N>.png)
"""
import json
import math
import sys
from pathlib import Path

import numpy as np
from PIL import Image

# picture figure -> app stage (figure 6 is nearly figure 5, so the app's 7 stages skip it)
FIGURES = {1: 1, 2: 2, 3: 3, 4: 4, 5: 5, 6: 7, 7: 8}
DURATIONS = {"idle": [900, 450, 450, 140], "think": [500, 500, 500, 700], "joy": [180, 220, 260, 400], "sleep": [700, 900, 900, 700]}
GOLD, PALE, DEEP = (0xFF, 0xD9, 0x70), (0xFF, 0xF6, 0xC8), (0xF0, 0xA0, 0x30)
Z_COLOR = (0xE6, 0xEE, 0xF2)


def glow_mask(a):
    r, g, bl, al = a[..., 0].astype(int), a[..., 1].astype(int), a[..., 2].astype(int), a[..., 3]
    return (al > 0) & (r >= 235) & (g >= 150) & (bl < 210)  # lanterns, heart, eyes; not the light bark


def components(mask):
    h, w = mask.shape
    lab = np.zeros((h, w), int)
    comps = []
    for y in range(h):
        for x in range(w):
            if mask[y, x] and not lab[y, x]:
                stack, pts = [(y, x)], []
                lab[y, x] = len(comps) + 1
                while stack:
                    cy, cx = stack.pop()
                    pts.append((cy, cx))
                    for ny in (cy - 1, cy, cy + 1):
                        for nx in (cx - 1, cx, cx + 1):
                            if 0 <= ny < h and 0 <= nx < w and mask[ny, nx] and not lab[ny, nx]:
                                lab[ny, nx] = len(comps) + 1
                                stack.append((ny, nx))
                comps.append(np.array(pts))
    return comps


def find_eyes(a):
    """The two glowing eyes: a pair of small glow spots side by side, each set in dark bark (an eye socket)."""
    comps = [c for c in components(glow_mask(a)) if len(c) <= 6]
    lum = a[..., :3].astype(int).sum(-1)
    best = None
    for i, c1 in enumerate(comps):
        for c2 in comps[i + 1:]:
            (y1, x1), (y2, x2) = c1.mean(0), c2.mean(0)
            if abs(y1 - y2) > 1.5 or not 3 <= abs(x1 - x2) <= 9:
                continue
            dark = 0
            for c in (c1, c2):
                y0, x0 = c.min(0)
                ring = lum[max(0, y0 - 1):c[:, 0].max() + 2, max(0, x0 - 1):c[:, 1].max() + 2]
                dark += (ring < 200).sum()
            score = dark - 0.3 * min(y1, y2)  # dark sockets; the higher of equal pairs (the face, not the chest)
            if best is None or score > best[0]:
                best = (score, np.concatenate([c1, c2]))
    return best[1] if best is not None else None


def shut_eyes(a, eyes):
    out = a.copy()
    if eyes is None:
        return out
    dark = a[..., :3].astype(int).sum(-1)
    for y, x in eyes:
        # the darkest opaque neighbour: the eyelid is the socket's colour
        nb = [(ny, nx) for ny in (y - 1, y, y + 1) for nx in (x - 1, x, x + 1)
              if 0 <= ny < a.shape[0] and 0 <= nx < a.shape[1] and a[ny, nx, 3] > 0 and not any((ny, nx) == tuple(e) for e in eyes)]
        if nb:
            ny, nx = min(nb, key=lambda p: dark[p])
            out[y, x] = a[ny, nx]
    # a lid line: the middle row of each eye becomes the dark line
    return out


def brighten(a, mask, step):
    """Glow one step brighter (step > 0) or dimmer, along deep -> gold -> pale."""
    out = a.copy()
    ladder = [DEEP, GOLD, PALE]
    for y, x in zip(*np.nonzero(mask)):
        c = tuple(int(v) for v in a[y, x, :3])
        i = min(range(3), key=lambda k: sum((c[j] - ladder[k][j]) ** 2 for j in range(3)))
        out[y, x, :3] = ladder[max(0, min(2, i + step))]
    return out


def rise(a, waist, dy):
    """The rows above the waist move up by dy pixels (breathing in), the waist row stretches to close the gap."""
    out = a.copy()
    if dy == 0:
        return out
    if dy > 0:
        out[:waist - dy] = a[dy:waist]
    else:  # slump: the upper body sinks
        out[-dy:waist] = a[:waist + dy]
        out[:-dy] = 0
    return out


def shift(a, dx, dy):
    out = np.zeros_like(a)
    h, w = a.shape[:2]
    ys, xs = slice(max(0, dy), h + min(0, dy)), slice(max(0, dx), w + min(0, dx))
    ys0, xs0 = slice(max(0, -dy), h + min(0, -dy)), slice(max(0, -dx), w + min(0, -dx))
    out[ys, xs] = a[ys0, xs0]
    return out


def dot(a, x, y, color, alpha=255):
    if 0 <= y < a.shape[0] and 0 <= x < a.shape[1]:
        a[y, x] = (*color, alpha)


def sparkle(a, x, y, big):
    dot(a, x, y, PALE)
    for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)):
        dot(a, x + dx, y + dy, GOLD)
    if big:
        for dx, dy in ((2, 0), (-2, 0), (0, 2), (0, -2)):
            dot(a, x + dx, y + dy, DEEP)


def zee(a, x, y, size):
    pts = [(i, 0) for i in range(size)] + [(size - 1 - i, i) for i in range(size)] + [(i, size - 1) for i in range(size)]
    for dx, dy in pts:
        dot(a, x + dx, y + dy, Z_COLOR)


def frame_size(w, h):
    side = lambda n, pad: max(96, int(math.ceil((n + pad) / 16)) * 16)
    return side(w, 24), side(h, 8)


def animate(raw):
    """raw: the stage standing on its last row. Returns (frames by mood, frame w, h, head crop)."""
    a0 = np.asarray(raw.convert("RGBA")).copy()
    ys, xs = np.nonzero(a0[..., 3])
    a0 = a0[ys.min():ys.max() + 1, xs.min():xs.max() + 1]
    sh, sw = a0.shape[:2]
    W, H = frame_size(sw, sh)
    ground = H - 2
    base = np.zeros((H, W, 4), np.uint8)
    ox, oy = (W - sw) // 2, ground - sh
    base[oy:ground, ox:ox + sw] = a0
    eyes = find_eyes(base)
    glow = glow_mask(base)
    if eyes is not None:
        glow[tuple(eyes.T)] = False
    top = oy
    waist = top + int(sh * 0.62)  # the legs stay planted, the body above moves
    head_y = int(eyes[:, 0].mean()) if eyes is not None else top + sh // 4
    head_x = int(eyes[:, 1].mean()) if eyes is not None else W // 2
    small = sh < 40

    closed = shut_eyes(base, eyes)
    idle = [
        base,
        rise(brighten(base, glow, 1), waist, 0 if small else 1),
        rise(brighten(base, glow, 1), waist, 0 if small else 1),
        closed,  # blink
    ]
    think = []
    for i in range(4):
        f = brighten(base, glow, 1 if i % 2 else 0)
        r = max(6, sw // 4)
        for k in range(3):  # motes circle above the head
            t = (i + k * 4 / 3) / 4 * 2 * math.pi
            mx, my = int(head_x + r * math.cos(t)), int(head_y - r // 2 - 6 + (r // 3) * math.sin(t))
            sparkle(f, mx, my, big=False) if k == i % 3 else (dot(f, mx, my, GOLD), dot(f, mx + 1, my, DEEP))
        think.append(f)
    hops = [0, 3, 2, 0] if not small else [0, 2, 1, 0]
    joy = []
    for i, h in enumerate(hops):
        f = shift(brighten(base, glow, 1), 0, -h)
        if i in (1, 2):
            for k, (sx, sy) in enumerate(((-0.55, 0.15), (0.55, 0.1), (-0.35, -0.12), (0.4, -0.15))):
                if (k + i) % 2 == 0 or i == 2:
                    sparkle(f, int(W / 2 + sx * (sw + 2) * 0.8), int(top + sy * sh) - h + 4, big=(k + i) % 3 == 0)
        joy.append(f)
    sleep = []
    for i in range(4):
        f = rise(closed, waist, 0 if small or i in (0, 3) else -1)
        f = brighten(f, glow, -1)
        zx, zy = min(W - 6, head_x + 5), max(1, head_y - 8)
        zee(f, zx + i, zy - 2 * i, 3)
        if i >= 2:
            zee(f, zx + 5 + i, zy - 6 - 2 * i, 4)
        sleep.append(f)
    crop_w, crop_h = 40, 34
    head = {"x": int(max(0, min(W - crop_w, head_x - crop_w // 2))), "y": int(max(0, min(H - crop_h, head_y - 14))), "w": crop_w, "h": crop_h}
    frames = {"idle": idle, "think": think, "joy": joy, "sleep": sleep}
    return {k: [Image.fromarray(f, "RGBA") for f in v] for k, v in frames.items()}, W, H, head, eyes is not None


def main():
    raw_dir, out = Path(sys.argv[1]), Path(sys.argv[2])
    out.mkdir(parents=True, exist_ok=True)
    meta = {"stages": {}}
    for stage, fig in FIGURES.items():
        frames, W, H, head, has_eyes = animate(Image.open(raw_dir / f"raw-s{fig}.png"))
        entry = {"frameWidth": W, "frameHeight": H, "groundRow": H - 2, "head": head, "anims": {}}
        for mood, fr in frames.items():
            sheet = Image.new("RGBA", (W * len(fr), H), (0, 0, 0, 0))
            for i, f in enumerate(fr):
                sheet.alpha_composite(f, (i * W, 0))
            name = f"lk-s{stage}-{mood}.png"
            sheet.save(out / name)
            entry["anims"][mood] = {"file": name, "durations": DURATIONS[mood]}
        meta["stages"][str(stage)] = entry
        print(f"stage {stage} (figure {fig}): {W}x{H}, eyes {'found' if has_eyes else 'none'}")
    (out / "lorekeeper.json").write_text(json.dumps(meta, indent=1))


if __name__ == "__main__":
    main()
