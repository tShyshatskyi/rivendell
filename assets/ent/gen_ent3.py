"""Rivendell Ent v4: a tall, slender, wise tree-shepherd built from posable parts (64x96).

python assets/ent/gen_ent3.py OUT_DIR -> stage sheets, per-stage animation sheets (+ JSON atlas), previews.
Deterministic (coordinate hashes only). Palette = the app's 16 colours.
"""
import json
import math
import sys
from pathlib import Path

from PIL import Image

W, H = 64, 96
GROUND = 93
PAL = {
    "O": "#1b1712", "G": "#1f3d2b", "F": "#2c5440", "M": "#5f8f6b", "L": "#a9d18e",
    "B": "#4a3426", "K": "#7a5636", "H": "#a47a52", "Y": "#c9a227", "y": "#ecd67a",
    "W": "#f6f1e3", "C": "#c8bf62", "V": "#8a8a46", "R": "#a8692f", "P": "#e3a0a8",
}
BARK = ("H", "K", "B")
OLD_BARK = ("K", "K", "B")
HEALTH = {  # leaves, beard moss
    0: (("L", "M", "F", "G"), ("L", "M", "F", "G")),
    1: (("C", "M", "F", "G"), ("C", "M", "F", "G")),
    2: (("C", "C", "V", "F"), ("C", "V", "V", "F")),
    3: (("H", "R", "B", "B"), ("V", "V", "B", "B")),
}


def hsh(x, y, s=0):
    n = (int(x) * 374761393 + int(y) * 668265263 + s * 2147483647) & 0xFFFFFFFF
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

    def image(self):
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for y in range(H):
            for x in range(W):
                c = self.px[y][x]
                if c:
                    h = PAL[c]
                    img.putpixel((x, y), tuple(int(h[i:i + 2], 16) for i in (1, 3, 5)) + (255,))
        return img


# ---------- primitives ----------

def ellipse(cv, cx, cy, rx, ry, ramp, grain=0, seed=0):
    hi, base, lo = ramp
    for y in range(int(cy - ry) - 1, int(cy + ry) + 2):
        for x in range(int(cx - rx) - 1, int(cx + rx) + 2):
            nx, ny = (x - cx) / rx, (y - cy) / ry
            d = nx * nx + ny * ny
            if d > 1:
                continue
            lit = -0.7 * nx - 0.5 * ny
            c = lo if (d > 0.75 and lit < 0.2) else hi if lit > 0.45 else base if lit > -0.3 else lo
            if grain and c == base and (x - int(cx)) % grain == 0 and hsh(x, y // 3, seed) > 0.4:
                c = lo
            cv.set(x, y, c)


def capsule(cv, p0, p1, r0, r1, ramp):
    hi, base, lo = ramp
    (x0, y0), (x1, y1) = p0, p1
    vx, vy = x1 - x0, y1 - y0
    L2 = vx * vx + vy * vy or 1
    R = max(r0, r1)
    for y in range(int(min(y0, y1) - R) - 1, int(max(y0, y1) + R) + 2):
        for x in range(int(min(x0, x1) - R) - 1, int(max(x0, x1) + R) + 2):
            t = max(0.0, min(1.0, ((x - x0) * vx + (y - y0) * vy) / L2))
            r = r0 + (r1 - r0) * t
            dx, dy = x - (x0 + t * vx), y - (y0 + t * vy)
            if dx * dx + dy * dy > r * r + 0.35:
                continue
            lit = -(0.7 * dx + 0.4 * dy) / max(r, 1)
            cv.set(x, y, hi if lit > 0.35 else base if lit > -0.35 else lo)


def limb(cv, p0, p1, r0, r1, ramp):
    """A capsule with its own dark contour, so it reads in front of the body."""
    capsule(cv, p0, p1, r0 + 1, r1 + 1, ("O", "O", "O"))
    capsule(cv, p0, p1, r0, r1, ramp)


def line(cv, p0, p1, c):
    (x0, y0), (x1, y1) = p0, p1
    n = int(max(abs(x1 - x0), abs(y1 - y0))) + 1
    for i in range(n + 1):
        t = i / max(n, 1)
        cv.set(x0 + (x1 - x0) * t, y0 + (y1 - y0) * t, c)


def leaves(cv, clusters, ramp, sparse=0.0):
    light, mid, dark, deep = ramp
    for i, (cx, cy, r) in enumerate(clusters):
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                rr = r + (hsh(x - int(cx), y - int(cy), i) - 0.5) * 1.3
                d = math.hypot(x - cx, y - cy)
                if d > rr or (sparse and hsh(x - int(cx), y - int(cy), 11 + i) < sparse):
                    continue
                lit = -0.6 * (x - cx) / r - 0.8 * (y - cy) / r
                c = deep if (d > rr - 1.2 and lit < 0.3) else light if lit > 0.4 else mid if lit > -0.15 else dark
                if c == mid and hsh(x - int(cx), y - int(cy), 7) < 0.1:
                    c = light
                cv.set(x, y, c)


def fingers(cv, x, y, dirx, diry, n=3, length=4):
    base = math.atan2(diry, dirx)
    for k in range(n):
        a = base + (k - (n - 1) / 2) * 0.45
        for i in range(1, length + 1):
            cv.set(x + i * math.cos(a), y + i * math.sin(a), "K" if i < length else "B")


# ---------- the ent ----------

STAGES = {
    # S scale, beard length, branch spec, staff, blossoms, lichen
    3: dict(S=0.62, beard=0, branches=[(-0.5, 9, 3), (0.5, 9, 3)], staff=False, bloom=False),
    4: dict(S=0.8, beard=4, branches=[(-0.7, 10, 3.5), (-0.15, 12, 3), (0.6, 11, 3.5)], staff=False, bloom=False),
    5: dict(S=0.92, beard=12, branches=[(-0.9, 12, 4), (-0.35, 15, 4), (0.3, 15, 4), (0.85, 12, 4)], staff=False, bloom=False),
    6: dict(S=0.98, beard=20, branches=[(-1.0, 11, 4.3), (-0.45, 14, 4.3), (0.15, 15, 4), (0.75, 12, 4.3)], staff=True, bloom=False),
    7: dict(S=1.0, beard=28, branches=[(-1.15, 12, 4.4), (-0.6, 14, 4.4), (0.0, 14, 4.2), (0.6, 14, 4.4), (1.15, 12, 4.4)], staff=True, bloom=True),
}


def ent(stage=5, pose=None):
    """pose: arms ('rest'|'joy'|'beard'|'droop'), eyes ('open'|'blink'|'up'|'happy'|'sleep'|'tired'),
    bob (px down), health 0..3, beard_stroke (0..2), effects ('zz','sparkle','motes'), sway"""
    p = dict(arms="rest", eyes="open", bob=0, health=0, beard_stroke=0, effects=(), sway=0, fx_phase=0)
    p.update(pose or {})
    st = STAGES[stage]
    S = st["S"]
    leaf_ramp, moss_ramp = HEALTH[p["health"]]
    bark = OLD_BARK if stage >= 6 or p["health"] == 3 else BARK
    cv = Canvas()
    cx = 30 if st["staff"] else 32
    droop = {0: 0, 1: 0, 2: 1, 3: 2}[p["health"]] + (1 if p["arms"] == "droop" else 0)
    bob = p["bob"] + droop

    def Y(v, moving=True):
        return GROUND - v * S + (bob if moving and v > 30 else 0)

    # staff behind the right arm
    if st["staff"]:
        sx = cx + 12 * S
        capsule(cv, (sx, Y(72) - 2), (sx + 1, GROUND), 1.3, 1.1, bark)
        cv.set(sx - 1, Y(72) - 4, "K"), cv.set(sx - 2, Y(72) - 3, "K"), cv.set(sx - 2, Y(72) - 2, "B")  # crook
        for dx, dy, c in [(0, -6, "Y"), (1, -6, "Y"), (0, -7, "y"), (1, -5, "Y"), (-1, -5, "Y"), (0, -5, "y")]:
            cv.set(sx + dx, Y(72) + dy, c)

    # legs: long, root-like
    for side in (-1, 1):
        hip, knee, ankle = (cx + side * 3.2 * S, Y(27, False)), (cx + side * 3.8 * S, Y(13, False)), (cx + side * 4.6 * S, Y(2.5, False))
        limb(cv, hip, knee, 2.6 * S + 0.3, 2.1 * S + 0.3, bark)
        limb(cv, knee, ankle, 2.1 * S + 0.3, 2.3 * S + 0.3, bark)
        fx = cx + side * 5.6 * S
        ellipse(cv, fx, GROUND - 1, 4.4 * S + 0.6, 1.8, bark)
        for i in range(3):  # root toes
            cv.set(fx + side * (4.4 * S + 1 + i), GROUND, "B")
        cv.set(fx - side * (3.4 * S + 1), GROUND, "B")

    # torso: a slender trunk with vertical grain, narrow waist
    top, bottom = Y(55), Y(26, False)
    for y in range(int(top), int(bottom) + 1):
        v = (GROUND - y) / S
        hw = (7.0 if v > 46 else 5.6 + (v - 38) * 0.17 if v > 38 else 5.6 + (38 - v) * 0.09) * S
        x0, x1 = int(round(cx - hw)), int(round(cx + hw))
        for x in range(x0, x1 + 1):
            rel = (x - x0) / max(1, x1 - x0)
            c = bark[0] if rel < 0.22 else bark[2] if rel > 0.78 else bark[1]
            if c == bark[1] and (x - x0) % 3 == 1 and hsh(x, y // 4, 2) > 0.35:
                c = bark[2]
            cv.set(x, y, c)
    if stage >= 5:  # a knot and some lichen
        cv.set(cx + 3, Y(36), "B"), cv.set(cx + 4, Y(36), "O"), cv.set(cx + 3, Y(35), "H")
        for (lx, lv) in [(cx - 4, 44), (cx + 2, 31)]:
            cv.set(lx, Y(lv), "M"), cv.set(lx + 1, Y(lv), "L"), cv.set(lx, Y(lv) + 1, "F")

    # arms (long, reaching the knees at rest)
    for side in (-1, 1):
        sh = (cx + side * 6.8 * S, Y(52))
        kind = p["arms"]
        if st["staff"] and side == 1 and kind in ("rest", "beard", "droop"):
            kind = "staff"
        if kind == "beard" and side == -1:
            kind = "rest"
        if kind == "rest":
            el, hd, fd = (cx + side * 11.5 * S, Y(41)), (cx + side * 12 * S, Y(29)), (side * 0.25, 1)
        elif kind == "joy":
            el, hd, fd = (cx + side * 12 * S, Y(60)), (cx + side * 14 * S, Y(71)), (side * 0.6, -1)
        elif kind == "staff":
            el, hd, fd = (cx + side * 10.5 * S, Y(44)), (cx + 12 * S - 1, Y(50)), (-1, 0.2)
        elif kind == "beard":
            el, hd, fd = (cx + 10 * S, Y(42)), (cx + 3 * S, Y(50 - p["beard_stroke"] * 3)), (-1, 0.6)
        else:  # droop
            el, hd, fd = (cx + side * 8 * S, Y(38)), (cx + side * 7.5 * S, Y(24)), (side * 0.1, 1)
        arm_ramp = ("H", "H", "K") if bark == BARK else ("H", "K", "B")
        limb(cv, sh, el, 2.1 * S + 0.3, 1.7 * S + 0.3, arm_ramp)
        limb(cv, el, hd, 1.7 * S + 0.3, 1.3 * S + 0.3, arm_ramp)
        if kind == "staff":
            for i in range(3):
                cv.set(hd[0] + 1 + i * 0, hd[1] - 1 + i, "K")
        else:
            fingers(cv, hd[0], hd[1], fd[0], fd[1], n=3, length=max(2, int(4 * S)))
        if kind == "rest" and stage >= 4:  # a twig with a leaf on the elbow
            cv.set(el[0] + side * 2, el[1] - 1, "K"), cv.set(el[0] + side * 3, el[1] - 2, leaf_ramp[1])

    # head: long, narrow face
    hcx, hcy = cx, Y(67)
    hrx, hry = 6.2 * S + 0.5, 10 * S + 0.5
    ellipse(cv, hcx, hcy, hrx + 1, hry + 1, ("O", "O", "O"))
    ellipse(cv, hcx, hcy, hrx, hry, bark, grain=3, seed=5)
    # branches (antlers) with leaf clusters, and the sprout with the golden leaf
    head_top = hcy - hry + 1
    tips = []
    for i, (ang, length, lr) in enumerate(st["branches"]):
        bx = hcx + ang * 3.5 * S
        tx = bx + math.sin(ang) * length * S + (p["sway"] if i % 2 == 0 else 0)
        ty = head_top - math.cos(ang) * length * S
        tr = lr * (S + 0.25) - (0 if p["health"] < 3 else 1.6)
        if ty - tr < 3:  # keep the crown inside the canvas
            ty = 3 + tr
        mx, my = (bx + tx) / 2 + math.sin(ang) * 1.5, (head_top + ty) / 2
        line(cv, (bx, head_top + 1), (mx, my), bark[1])
        line(cv, (bx + 1, head_top + 1), (mx + 1, my), bark[2])
        line(cv, (mx, my), (tx, ty), bark[1])
        if stage >= 5:  # side twig
            line(cv, (mx, my), (mx + math.copysign(3, ang or 1), my - 2), bark[2])
        tips.append((tx, ty, tr))
        tips.append((mx + math.sin(ang) * 2, my - 1, lr * (S + 0.1) * 0.8 - (0 if p["health"] < 3 else 1.6)))
    sparse = {0: 0, 1: 0.03, 2: 0.12, 3: 0.4}[p["health"]]
    leaves(cv, [(x, y, r) for x, y, r in tips if r > 0.8], leaf_ramp, sparse)
    if st["bloom"] and p["health"] == 0:
        for (x, y, r) in tips:
            cv.set(x - 1, y - 1, "P"), cv.set(x, y - 1, "W"), cv.set(x + 1, y + 1, "P")
    if p["health"] < 3:
        gx, gy = hcx + 1, head_top - 5 * S - 2
        line(cv, (hcx, head_top), (gx, gy + 2), leaf_ramp[2])
        gold = ("Y", "y") if p["health"] == 0 else ("C", "C")
        for dx, dy, c in [(0, 0, gold[0]), (1, 0, gold[0]), (-1, 1, gold[0]), (0, 1, gold[1]), (1, 1, gold[0]), (2, 1, gold[0]), (0, 2, gold[0]), (1, 2, gold[0]), (0, -1, gold[1])]:
            cv.set(gx + dx, gy + dy, c)

    # face: heavy brows, deep-set eyes with a golden glint, long nose
    ey = int(round(hcy - 0.5 * S))
    for side in (-1, 1):
        ex = int(round(hcx + side * 2.6 * S)) - (1 if side < 0 else 0)
        e = p["eyes"]
        # socket
        for dx in (-1, 0, 1):
            cv.set(ex + dx, ey, "B")
            cv.set(ex + dx, ey + 1, "B")
        if e == "open":
            cv.set(ex, ey, "O"), cv.set(ex, ey + 1, "O"), cv.set(ex - side * 0, ey, "Y" if stage >= 5 else "W")
        elif e == "up":
            cv.set(ex, ey, "Y" if stage >= 5 else "W"), cv.set(ex - 1, ey, "O")
        elif e == "tired":
            cv.set(ex, ey + 1, "O"), cv.set(ex + side, ey + 1, "O")
        elif e == "happy":
            cv.set(ex - 1, ey + 1, "O"), cv.set(ex, ey, "O"), cv.set(ex + 1, ey + 1, "O")
        else:  # blink / sleep
            for dx in (-1, 0, 1):
                cv.set(ex + dx, ey + 1, "O")
        # brow ridge: heavy, sloping down to the outside (calm, wise)
        lift = 1 if e in ("up", "happy") else 0
        for dx in range(-2, 3):
            by = ey - 2 - lift + (1 if dx * side > 0 else 0)
            cv.set(ex + dx, by, "H")
            cv.set(ex + dx, by + 1, "B" if e != "tired" else "B")
        if stage >= 6:  # bushy moss eyebrows
            cv.set(ex + side * 2, ey - 2 - lift, moss_ramp[1]), cv.set(ex + side * 3, ey - 1 - lift, moss_ramp[2])
    # nose
    for v in range(0, int(5 * S) + 2):
        cv.set(hcx, ey + v, "H"), cv.set(hcx + 1, ey + v, "B")
    nt = ey + int(5 * S) + 2
    cv.set(hcx - 1, nt, "H"), cv.set(hcx, nt, "K"), cv.set(hcx + 1, nt, "B"), cv.set(hcx + 2, nt, "B")
    # mouth (seen only without a long beard)
    my = nt + 2
    if st["beard"] < 8:
        if p["eyes"] == "happy":
            cv.set(hcx - 2, my, "O"), cv.set(hcx - 1, my + 1, "O"), cv.set(hcx, my + 1, "O"), cv.set(hcx + 1, my + 1, "O"), cv.set(hcx + 2, my, "O")
        elif p["eyes"] in ("tired",):
            cv.set(hcx - 1, my + 1, "O"), cv.set(hcx, my, "O"), cv.set(hcx + 1, my, "O"), cv.set(hcx + 2, my + 1, "O")
        else:
            for dx in (-1, 0, 1, 2):
                cv.set(hcx + dx, my, "O")
    # beard: moss strands hanging from moustache to chest
    if st["beard"]:
        L = st["beard"] * S
        light, mid, dark, deep = moss_ramp
        top_b = my - 1
        for x in range(int(hcx - 5 * S), int(hcx + 6 * S) + 1):
            off = abs(x - (hcx + 0.5)) / (5.5 * S)
            n = int(L * (1 - 0.55 * off * off) - hsh(x, 1) * 3)
            for k in range(max(2, n)):
                y = top_b + k + (1 if k > 2 and p["eyes"] == "happy" else 0)
                c = light if k == 0 and hsh(x, 2) > 0.4 else mid if k < n * 0.45 else dark
                if (x % 2 == 0) and k > 2:
                    c = dark if c == mid else deep
                cv.set(x + (p["sway"] if k > n * 0.6 else 0), y, c)
        # moustache
        for dx in range(-4, 6):
            cv.set(hcx + dx, top_b - (1 if abs(dx - 0.5) > 3 else 0), mid if dx % 2 else light)
    if p["arms"] == "beard":  # the stroking hand goes over the beard
        hx, hy = cx + 3 * S, Y(50 - p["beard_stroke"] * 3)
        limb(cv, (hx + 3, hy + 1), (hx, hy), 1.3, 1.1, ("H", "H", "K"))
        fingers(cv, hx - 1, hy, -1, 0.4, n=3, length=3)

    cv.outline()
    # effects (outside the silhouette)
    ph = p["fx_phase"]
    if "zz" in p["effects"]:
        for i, (zx, zy) in enumerate([(hcx - 15, hcy - 2 - ph), (hcx - 19, hcy - 7 - ph)]):
            for dx in range(3):
                cv.set(zx + dx, zy, "W"), cv.set(zx + dx, zy + 2, "W")
            cv.set(zx + 1, zy + 1, "W")
    if "sparkle" in p["effects"]:
        for i, (sx, sy) in enumerate([(hcx - 16, hcy - 6), (hcx + 16, hcy - 14), (hcx + 18, hcy + 6), (hcx - 14, hcy - 20)]):
            if (i + ph) % 2 == 0:
                cv.set(sx, sy, "y"), cv.set(sx - 1, sy, "Y"), cv.set(sx + 1, sy, "Y"), cv.set(sx, sy - 1, "Y"), cv.set(sx, sy + 1, "Y")
            else:
                cv.set(sx, sy, "Y")
    if "motes" in p["effects"]:  # golden thought-motes circling the head
        for i in range(3):
            a = ph * 1.2 + i * 2.1
            mx_, my_ = hcx + math.cos(a) * 14, hcy - 4 + math.sin(a) * 5
            cv.set(mx_, my_, "y"), cv.set(mx_ + 1, my_, "Y"), cv.set(mx_ - 1, my_, "Y"), cv.set(mx_, my_ - 1, "Y"), cv.set(mx_, my_ + 1, "Y")
    return cv


def seedling(stage, frame=0):
    cv = Canvas()
    cx = 32
    if stage == 1:  # acorn, sleeping, breathing
        b = 1 if frame in (1, 2) else 0
        for y in range(GROUND - 15, GROUND + 1):
            for x in range(cx - 7, cx + 8):
                if ((x - cx) / 6.8) ** 2 + ((y - (GROUND - 7)) / (8.5 - b * 0.4)) ** 2 <= 1:
                    rel = (x - cx + 7) / 14
                    cv.set(x, y, "y" if rel < 0.25 and y < GROUND - 6 else "Y" if rel < 0.7 else "R")
        top = GROUND - 15 + b
        for y in range(top - 3, top + 3):
            for x in range(cx - 8, cx + 9):
                if ((x - cx) / 8) ** 2 + ((y - top) / 3.2) ** 2 <= 1:
                    cv.set(x, y, "K" if (x + y) % 2 else "B")
        cv.set(cx, top - 4, "B"), cv.set(cx + 1, top - 5, "K")
        for dx in (-3, -2, 2, 3):
            cv.set(cx + dx, GROUND - 7, "O")
        cv.outline()
        if frame in (2, 3):
            zx, zy = cx + 10, GROUND - 26 - frame
            for dx in range(3):
                cv.set(zx + dx, zy, "W"), cv.set(zx + dx, zy + 2, "W")
            cv.set(zx + 1, zy + 1, "W")
    else:  # sprout: a seed body with a long stem, two leaves and an awake face
        sway = [0, 1, 0, -1][frame]
        for y in range(GROUND - 30, GROUND - 8):
            t = (GROUND - 8 - y) / 22
            x = cx + round(sway * t)
            cv.set(x, y, "M" if y % 3 else "F"), cv.set(x + 1, y, "F")
        tx, ty = cx + sway, GROUND - 30
        for i in range(8):
            for j in range(3 - abs(i - 4) // 2):
                cv.set(tx - 1 - i, ty - i // 2 + j + 1, "L" if j == 0 else "M")
                cv.set(tx + 2 + i, ty - i // 2 + j + 1, "M" if j == 0 else "F")
        for y in range(GROUND - 12, GROUND + 1):
            for x in range(cx - 8, cx + 9):
                if ((x - cx) / 7.5) ** 2 + ((y - (GROUND - 6)) / 6.5) ** 2 <= 1:
                    cv.set(x, y, "H" if x < cx - 3 else "K" if x < cx + 4 else "B")
        blink = frame == 3
        for ex in (cx - 4, cx + 3):
            cv.set(ex, GROUND - 7, "O"), cv.set(ex + 1, GROUND - 7, "O")
            if not blink:
                cv.set(ex, GROUND - 8, "O"), cv.set(ex + 1, GROUND - 8, "W")
        cv.set(cx - 1, GROUND - 4, "O"), cv.set(cx, GROUND - 3, "O"), cv.set(cx + 1, GROUND - 4, "O")
        cv.outline()
    return cv


# ---------- animation set ----------

def anims(stage):
    if stage <= 2:
        f = [seedling(stage, i) for i in range(4)]
        return {"idle": (f, [700, 500, 700, 200]), "think": (f, [500] * 4), "joy": (f, [300] * 4), "sleep": (f, [700] * 4)}
    return {
        "idle": ([ent(stage, {}), ent(stage, {"bob": 1}), ent(stage, {"bob": 1, "sway": 1}), ent(stage, {"eyes": "blink"})],
                 [900, 500, 700, 160]),
        "think": ([ent(stage, {"arms": "beard", "eyes": "up", "beard_stroke": i % 3, "effects": ("motes",), "fx_phase": i}) for i in range(4)],
                  [350, 350, 350, 350]),
        "joy": ([ent(stage, {"arms": "joy", "eyes": "happy", "bob": -1 if i % 2 else 0, "effects": ("sparkle",), "fx_phase": i, "sway": i % 2}) for i in range(4)],
                [180, 180, 180, 260]),
        "sleep": ([ent(stage, {"arms": "droop", "eyes": "sleep", "bob": 1 if i in (1, 2) else 0, "effects": ("zz",), "fx_phase": i}) for i in range(4)],
                  [800, 800, 800, 800]),
        "wilt": ([ent(stage, {"health": h, "eyes": "tired" if h >= 2 else "open", "arms": "droop" if h >= 2 else "rest"}) for h in (1, 2, 3)],
                 [1000, 1000, 1000]),
    }


def write_sheet(frames, path):
    img = Image.new("RGBA", (W * len(frames), H), (0, 0, 0, 0))
    for i, cv in enumerate(frames):
        img.alpha_composite(cv.image(), (i * W, 0))
    img.save(path)


def preview(frames, path, scale=4, bg=(246, 241, 227, 255)):
    img = Image.new("RGBA", (W * scale * len(frames), H * scale), bg)
    for i, cv in enumerate(frames):
        img.alpha_composite(cv.image().resize((W * scale, H * scale), Image.NEAREST), (i * W * scale, 0))
    img.save(path)


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    out.mkdir(parents=True, exist_ok=True)
    stages = [seedling(1), seedling(2)] + [ent(s) for s in (3, 4, 5, 6, 7)]
    write_sheet(stages, out / "ent-stages.png")
    preview(stages, out / "preview-stages.png", scale=3)
    atlas = {"frameWidth": W, "frameHeight": H, "stages": {}}
    for s in range(1, 8):
        entry = {}
        for name, (frames, durs) in anims(s).items():
            if s <= 2 and name != "idle":
                continue  # seeds only breathe
            write_sheet(frames, out / f"ent-s{s}-{name}.png")
            entry[name] = {"file": f"ent-s{s}-{name}.png", "frames": len(frames), "durations": durs}
        atlas["stages"][str(s)] = entry
    (out / "ent.json").write_text(json.dumps(atlas, indent=1))
    preview([f for f in anims(6)["idle"][0] + anims(6)["think"][0]], out / "preview-s6-a.png")
    preview([f for f in anims(6)["joy"][0] + anims(6)["sleep"][0]], out / "preview-s6-b.png")
    preview(anims(5)["wilt"][0] + [ent(5)], out / "preview-wilt.png")
    print("ok")
