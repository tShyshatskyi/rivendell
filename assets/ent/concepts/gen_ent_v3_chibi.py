"""Rivendell Ent v3: a small humanoid tree-spirit built from posable parts (64x64).

python assets/ent/gen_ent2.py OUT_DIR  -> concept.png and frames for each stage/animation.
"""
import math
import sys
from pathlib import Path

from PIL import Image

W = H = 64
PAL = {
    "O": "#1b1712", "G": "#1f3d2b", "F": "#2c5440", "M": "#5f8f6b", "L": "#a9d18e",
    "B": "#4a3426", "K": "#7a5636", "H": "#a47a52", "Y": "#c9a227", "y": "#ecd67a",
    "W": "#f6f1e3", "C": "#c8bf62", "V": "#8a8a46", "R": "#a8692f", "P": "#e3a0a8",
}
BARK = ("H", "K", "B")
LEAF = ("L", "M", "F", "G")


def hsh(x, y, s=0):
    n = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536


class Canvas:
    def __init__(self):
        self.px = [[None] * W for _ in range(H)]

    def set(self, x, y, c):
        x, y = int(round(x)), int(round(y))
        if 0 <= x < W and 0 <= y < H:
            self.px[y][x] = c

    def get(self, x, y):
        return self.px[y][x] if 0 <= x < W and 0 <= y < H else None

    def outline(self, c="O"):
        add = [(x, y) for y in range(H) for x in range(W) if self.px[y][x] is None and any(
            self.get(x + dx, y + dy) not in (None, c) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1)))]
        for x, y in add:
            self.px[y][x] = c

    def image(self, bg=None):
        img = Image.new("RGBA", (W, H), bg or (0, 0, 0, 0))
        for y in range(H):
            for x in range(W):
                c = self.px[y][x]
                if c:
                    h = PAL[c]
                    img.putpixel((x, y), tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,))
        return img


def shade(lit, ramp, rim):
    hi, base, lo = ramp[0], ramp[1], ramp[2]
    if rim and lit < 0.3:
        return lo
    return hi if lit > 0.45 else base if lit > -0.25 else lo


def ellipse(cv, cx, cy, rx, ry, ramp, grain=False, seed=0):
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            nx, ny = (x - cx) / rx, (y - cy) / ry
            d = nx * nx + ny * ny
            if d > 1:
                continue
            c = shade(-0.6 * nx - 0.8 * ny, ramp, d > 0.78)
            if grain and c == ramp[1] and (x - int(cx)) % 3 == 0 and hsh(x, y // 3, seed) > 0.45:
                c = ramp[2]
            cv.set(x, y, c)


def capsule(cv, p0, p1, r, ramp):
    (x0, y0), (x1, y1) = p0, p1
    vx, vy = x1 - x0, y1 - y0
    L2 = vx * vx + vy * vy or 1
    for y in range(int(min(y0, y1) - r) - 1, int(max(y0, y1) + r) + 2):
        for x in range(int(min(x0, x1) - r) - 1, int(max(x0, x1) + r) + 2):
            t = max(0, min(1, ((x - x0) * vx + (y - y0) * vy) / L2))
            dx, dy = x - (x0 + t * vx), y - (y0 + t * vy)
            if dx * dx + dy * dy > r * r + 0.3:
                continue
            lit = -(0.6 * dx + 0.8 * dy) / max(r, 1)
            cv.set(x, y, shade(lit, ramp, False))


def leaves(cv, clusters, ramp=LEAF, sparse=0.0):
    light, mid, dark, deep = ramp
    for i, (cx, cy, r) in enumerate(clusters):
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                rr = r + (hsh(x - int(cx), y - int(cy), i) - 0.5) * 1.4
                d = math.hypot(x - cx, y - cy)
                if d > rr:
                    continue
                if sparse and hsh(x - int(cx), y - int(cy), 11 + i) < sparse:
                    continue
                lx, ly = (x - cx) / r, (y - cy) / r
                lit = -0.6 * lx - 0.8 * ly
                c = deep if (d > rr - 1.3 and lit < 0.3) else light if lit > 0.4 else mid if lit > -0.15 else dark
                if c == mid and hsh(x - int(cx), y - int(cy), 7) < 0.08:
                    c = light
                cv.set(x, y, c)


def twig_hand(cv, x, y, side, spread=1.0, up=0):
    for ang in (-0.9 * spread, 0, 0.9 * spread):
        a = ang - (math.pi / 2 if up else 0) * 0
        for k in range(1, 4):
            if up:
                fx, fy = x + side * k * math.sin(ang) * 0.9, y - k * math.cos(ang)
            else:
                fx, fy = x + side * k * math.cos(ang), y + k * math.sin(ang)
            cv.set(fx, fy, "K" if k < 3 else "H")


# ---------- the character ----------

def ent(stage=4, pose=None):
    """pose keys: bob, arm_l/arm_r ('rest'|'up'|'wave'|'chin'|'droop'), eyes ('open'|'blink'|'happy'|'look_up'|'sleep'),
    mouth ('smile'|'open'|'o'|'frown'|'flat'), hair ('green'|'yellow'|'brown'), sparse, jump, lean, leaf_spin"""
    p = {"bob": 0, "arm_l": "rest", "arm_r": "rest", "eyes": "open", "mouth": "smile", "hair": "green",
         "sparse": 0.0, "jump": 0, "lean": 0, "zz": False, "sparkle": False}
    p.update(pose or {})
    cv = Canvas()
    # size by stage
    S = {3: 0.8, 4: 1.0, 5: 1.1, 6: 1.18, 7: 1.22}[stage]
    ground = 60 - p["jump"]
    hair_ramp = {"green": LEAF, "yellow": ("C", "C", "V", "F"), "brown": ("H", "R", "B", "B"),
                 "bloom": LEAF}[p["hair"]]
    cx = 32 + p["lean"]
    # proportions (chibi: big head)
    leg_len = 6 * S
    body_ry = 7.5 * S
    head_rx, head_ry = 12 * S, 10.5 * S
    hip_y = ground - 2 - leg_len
    body_cy = hip_y - body_ry * 0.55 + p["bob"] * 0.5
    neck_y = body_cy - body_ry * 0.8
    head_cy = neck_y - head_ry * 0.75 + p["bob"]

    # legs + root feet
    for side in (-1, 1):
        hx = cx + side * 4 * S
        fx = cx + side * 6 * S
        capsule(cv, (hx, hip_y), (fx, ground - 2), 2.6 * S, BARK)
        ellipse(cv, fx + side * 1.5, ground - 1, 4.2 * S, 1.8, BARK)
        cv.set(fx + side * (4.5 * S + 1), ground, "B")  # root toe
        cv.set(fx - side * 3 * S, ground, "B")
    # body: a little barrel of bark with a moss belt
    ellipse(cv, cx, body_cy, 8 * S, body_ry, BARK, grain=True, seed=2)
    for x in range(int(cx - 7 * S), int(cx + 7 * S) + 1):
        y = int(body_cy + body_ry * 0.25 + (hsh(x, 3) > 0.6))
        if cv.get(x, y) in BARK:
            cv.set(x, y, "M" if hsh(x, 4) > 0.3 else "L")
            cv.set(x, y + 1, "F")
    if stage >= 5:  # acorn button
        cv.set(cx, body_cy - 2, "Y")
        cv.set(cx, body_cy - 3, "K")

    # arms
    sh_y = body_cy - body_ry * 0.45
    for side, kind in ((-1, p["arm_l"]), (1, p["arm_r"])):
        sx = cx + side * 7 * S
        if kind == "rest":
            el, hd = (sx + side * 4 * S, sh_y + 5 * S), (sx + side * 5 * S, sh_y + 10 * S)
        elif kind == "up":
            el, hd = (sx + side * 5 * S, sh_y - 4 * S), (sx + side * 6 * S, sh_y - 11 * S)
        elif kind == "wave":
            el, hd = (sx + side * 6 * S, sh_y - 1 * S), (sx + side * 8 * S, sh_y - 8 * S)
        elif kind == "wave2":
            el, hd = (sx + side * 6 * S, sh_y - 1 * S), (sx + side * 5 * S, sh_y - 9 * S)
        elif kind == "chin":
            el, hd = (sx + side * 3 * S, sh_y + 6 * S), (cx + side * 4 * S, head_cy + head_ry * 0.75)
        else:  # droop
            el, hd = (sx + side * 2 * S, sh_y + 6 * S), (sx + side * 2.5 * S, sh_y + 12 * S)
        capsule(cv, (sx, sh_y), el, 2.2 * S, BARK)
        capsule(cv, el, hd, 1.8 * S, BARK)
        up = kind in ("up", "wave", "wave2")
        twig_hand(cv, hd[0], hd[1] - (1 if up else 0), side, up=up)
        if kind == "rest" and stage >= 4:  # a leaf sprouting on the elbow
            cv.set(el[0] + side * 2, el[1] - 1, "L")
            cv.set(el[0] + side * 3, el[1] - 2, "M")

    # head (drawn after arms, except a hand on the chin which goes over the face later)
    ellipse(cv, cx, head_cy, head_rx, head_ry, BARK, grain=True, seed=5)
    # a smooth, lighter face so the eyes read against it
    ellipse(cv, cx - 0.5, head_cy + 2 * S, head_rx * 0.74, head_ry * 0.6, ("H", "H", "K"))
    # leafy hair: a fringe across the forehead and a tuft on top
    top = head_cy - head_ry
    hair = [(cx - 9 * S, top + 4 * S, 5.5 * S), (cx + 9 * S, top + 4 * S, 5.5 * S), (cx - 4 * S, top + 1 * S, 6.5 * S),
            (cx + 5 * S, top + 1 * S, 6.5 * S), (cx, top - 1 * S, 6 * S)]
    if stage >= 6:
        hair += [(cx - 13 * S, top + 8 * S, 4.5 * S), (cx + 13 * S, top + 8 * S, 4.5 * S)]
    leaves(cv, hair, hair_ramp, p["sparse"])
    # sprout antenna with the golden leaf of knowledge
    if p["hair"] != "brown":
        ax, ay = cx + 2, top - 6 * S
        for i in range(int(4 * S)):
            cv.set(ax - (i > 2), ay + 3 * S - i, "F" if i % 2 else "M")
        lx, ly = ax - 1, ay - 1
        gold = ("Y", "y") if stage >= 4 else ("M", "L")
        for dx, dy, c in [(0, 0, gold[0]), (1, 0, gold[0]), (-1, 1, gold[0]), (0, 1, gold[1]), (1, 1, gold[0]), (2, 1, gold[0]), (0, 2, gold[0]), (1, 2, gold[0]), (0, -1, gold[1])]:
            cv.set(lx + dx, ly + dy, c)

    # face
    ey = head_cy + 1 * S
    exl, exr = cx - 5 * S, cx + 3 * S
    for ex in (exl, exr):
        ex = int(round(ex))
        e = p["eyes"]
        ey_i = int(round(ey))
        if e in ("open", "look_up"):
            for dy in range(4):
                for dx in range(3):
                    if (dx, dy) in ((0, 0), (2, 0), (0, 3), (2, 3)):
                        continue
                    cv.set(ex + dx, ey_i + dy, "O")
            hy = ey_i + (0 if e == "look_up" else 1)
            cv.set(ex + 1, hy, "W")
            cv.set(ex + 2 if e == "look_up" else ex, hy + (0 if e == "look_up" else 0), "W")
        elif e == "happy":  # ^ ^
            cv.set(ex, ey_i + 2, "O"), cv.set(ex + 1, ey_i + 1, "O"), cv.set(ex + 2, ey_i + 2, "O")
        elif e in ("blink", "sleep"):
            for dx in range(3):
                cv.set(ex + dx, ey_i + 2, "O")
            if e == "sleep":
                cv.set(ex, ey_i + 1, "B"), cv.set(ex + 2, ey_i + 1, "B")
        elif e == "tired":
            for dx in range(3):
                cv.set(ex + dx, ey_i + 1, "B")
                cv.set(ex + dx, ey_i + 2, "O")
                cv.set(ex + dx, ey_i + 3, "O")
            cv.set(ex + 1, ey_i + 2, "W")
        # brows
        by = ey_i - 2 + (1 if e == "tired" else 0)
        cv.set(ex, by + (1 if e == "tired" and ex == int(round(exl)) else 0), "B")
        cv.set(ex + 1, by, "B")
        cv.set(ex + 2, by + (1 if e == "tired" and ex != int(round(exl)) else 0), "B")
    # blush
    if p["hair"] == "green" and p["eyes"] != "tired":
        for ex in (exl - 2, exr + 3):
            cv.set(ex, ey + 4, "P")
            cv.set(ex + 1, ey + 4, "P")
    # mouth
    mx, my = int(round(cx - 1)), int(round(ey + 5))
    m = p["mouth"]
    if m == "smile":
        cv.set(mx - 1, my, "O"), cv.set(mx, my + 1, "O"), cv.set(mx + 1, my + 1, "O"), cv.set(mx + 2, my, "O")
    elif m == "open":
        for dx in range(-1, 3):
            cv.set(mx + dx, my, "O")
        cv.set(mx, my + 1, "O"), cv.set(mx + 1, my + 1, "P"), cv.set(mx, my + 2, "O"), cv.set(mx + 1, my + 2, "O")
        cv.set(mx - 1, my + 1, "O"), cv.set(mx + 2, my + 1, "O")
    elif m == "o":
        cv.set(mx, my, "O"), cv.set(mx + 1, my, "O"), cv.set(mx, my + 1, "O"), cv.set(mx + 1, my + 1, "O")
    elif m == "frown":
        cv.set(mx - 1, my + 1, "O"), cv.set(mx, my, "O"), cv.set(mx + 1, my, "O"), cv.set(mx + 2, my + 1, "O")
    else:
        for dx in range(3):
            cv.set(mx + dx - 1, my, "O")
    # beard for the bigger stages
    if stage >= 6:
        for i, x in enumerate(range(mx - 3, mx + 5)):
            n = 3 + int(hsh(x, 1) * 3) + (2 if 1 < i < 6 else 0)
            for k in range(n):
                cv.set(x, my + 3 + k, "M" if k < n // 2 else "F")
    if p["arm_l"] == "chin" or p["arm_r"] == "chin":
        side = -1 if p["arm_l"] == "chin" else 1
        hx, hy = cx + side * 4 * S, head_cy + head_ry * 0.8
        twig_hand(cv, hx, hy, -side, spread=0.6)
    if stage >= 7 or p["hair"] == "bloom":
        for fx, fy in [(cx - 9 * S, top + 2 * S), (cx + 6 * S, top - 1 * S), (cx + 12 * S, top + 6 * S), (cx - 3 * S, top - 2 * S)]:
            cv.set(fx, fy, "P"), cv.set(fx + 1, fy, "P"), cv.set(fx, fy + 1, "P"), cv.set(fx + 1, fy + 1, "W")
    cv.outline()
    # effects after the outline (floating, not part of the silhouette)
    if p["zz"]:
        for (zx, zy) in ((cx + 14, head_cy - 10), (cx + 18, head_cy - 15)):
            for dx in range(3):
                cv.set(zx + dx, zy, "W"), cv.set(zx + dx, zy + 2, "W")
            cv.set(zx + 1, zy + 1, "W")
    if p["sparkle"]:
        for (sx, sy) in ((cx - 18, head_cy - 8), (cx + 17, head_cy - 12), (cx + 19, head_cy + 2)):
            cv.set(sx, sy, "y"), cv.set(sx - 1, sy, "Y"), cv.set(sx + 1, sy, "Y"), cv.set(sx, sy - 1, "Y"), cv.set(sx, sy + 1, "Y")
    return cv


def sheet(cvs, scale=4, bg=(246, 241, 227, 255)):
    img = Image.new("RGBA", (W * scale * len(cvs), H * scale), bg)
    for i, cv in enumerate(cvs):
        img.alpha_composite(cv.image().resize((W * scale, H * scale), Image.NEAREST), (i * W * scale, 0))
    return img


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    out.mkdir(parents=True, exist_ok=True)
    concept = [
        ent(4),
        ent(4, {"arm_r": "wave", "eyes": "happy", "mouth": "open"}),
        ent(4, {"arm_l": "up", "arm_r": "up", "eyes": "happy", "mouth": "open", "jump": 3, "sparkle": True}),
        ent(4, {"arm_r": "chin", "eyes": "look_up", "mouth": "o"}),
        ent(4, {"arm_l": "droop", "arm_r": "droop", "eyes": "sleep", "mouth": "flat", "bob": 1, "zz": True}),
        ent(4, {"arm_l": "droop", "arm_r": "droop", "eyes": "tired", "mouth": "frown", "hair": "yellow", "sparse": 0.08}),
    ]
    sheet(concept).save(out / "concept.png")
    sheet([ent(s) for s in (3, 4, 5, 6, 7)]).save(out / "concept-stages.png")
    print("ok")
