"""Procedural base art for the Rivendell Ent mascot (64x64), later refined in Aseprite.

python assets/ent/gen_ent.py OUT_DIR  -> writes stage1..6.png, idle1..4.png, wilt1..3.png at 1x.
Palette matches the app (see BRIEF.md). Deterministic: no randomness, only a coordinate hash.
"""
import math
import sys
from pathlib import Path

from PIL import Image

W = H = 64
GROUND = 59  # last row of feet

PAL = {
    "O": "#1b1712",  # outline
    "G": "#1f3d2b",  # deep forest
    "F": "#2c5440",  # forest
    "M": "#5f8f6b",  # moss
    "L": "#a9d18e",  # light leaf
    "B": "#4a3426",  # bark dark
    "K": "#7a5636",  # bark
    "H": "#a47a52",  # bark light
    "Y": "#c9a227",  # gold
    "y": "#ecd67a",  # gold light
    "W": "#f6f1e3",  # parchment highlight
    "C": "#c8bf62",  # yellow-green (wilting)
    "V": "#8a8a46",  # olive (wilting)
    "R": "#a8692f",  # rust (dead leaves)
    "P": "#e3a0a8",  # blossom pink
}


def h(x, y, s=0):
    """Small deterministic hash in [0, 1)."""
    n = (x * 374761393 + y * 668265263 + s * 2147483647) & 0xFFFFFFFF
    n = (n ^ (n >> 13)) * 1274126177 & 0xFFFFFFFF
    return ((n ^ (n >> 16)) & 0xFFFF) / 65536


class Canvas:
    def __init__(self):
        self.px = [[None] * W for _ in range(H)]

    def set(self, x, y, c):
        if 0 <= x < W and 0 <= y < H:
            self.px[y][x] = c

    def get(self, x, y):
        return self.px[y][x] if 0 <= x < W and 0 <= y < H else None

    def outline(self, color="O"):
        add = []
        for y in range(H):
            for x in range(W):
                if self.px[y][x] is None and any(
                    self.get(x + dx, y + dy) not in (None, color) for dx, dy in ((1, 0), (-1, 0), (0, 1), (0, -1))
                ):
                    add.append((x, y))
        for x, y in add:
            self.px[y][x] = color

    def save(self, path):
        img = Image.new("RGBA", (W, H), (0, 0, 0, 0))
        for y in range(H):
            for x in range(W):
                c = self.px[y][x]
                if c:
                    hexc = PAL[c]
                    img.putpixel((x, y), tuple(int(hexc[i : i + 2], 16) for i in (1, 3, 5)) + (255,))
        img.save(path)


# ---------- leaf crown ----------

def crown(cv, clusters, scheme, dy=0, sway=0, droop=0, sparse=0.0):
    """clusters: (cx, cy, r) back to front. scheme: (light, mid, dark, deep) colour keys."""
    light, mid, dark, deep = scheme
    for i, (cx, cy, r) in enumerate(clusters):
        base_cx, base_cy = cx, cy
        cy += dy + int(round(droop * max(0, abs(cx - 32) / 16)))
        cx += sway if cy < 16 else 0
        ox, oy = cx - base_cx, cy - base_cy  # texture moves with the cluster
        for y in range(int(cy - r) - 1, int(cy + r) + 2):
            for x in range(int(cx - r) - 1, int(cx + r) + 2):
                # slightly lumpy edge so clusters read as foliage, not circles
                rr = r + (h(x - ox, y - oy, i) - 0.5) * 1.2
                d = math.hypot(x - cx, y - cy)
                if d > rr:
                    continue
                lx, ly = (x - cx) / r, (y - cy) / r
                lit = -0.6 * lx - 0.8 * ly  # light from top-left
                if d > rr - 1.3 and lit < 0.35:
                    c = deep  # rim on the shadow side separates clusters
                elif d > rr - 2.4 and lit < 0.0:
                    c = dark
                elif lit > 0.45:
                    c = light
                elif lit > -0.1:
                    c = mid
                elif lit > -0.55:
                    c = dark
                else:
                    c = deep
                # leaf texture: little highlights and dark notches
                t = h(x - ox, y - oy, 7)
                if c == mid and t < 0.07:
                    c = light
                elif c == light and t < 0.08:
                    c = mid
                elif c == dark and t < 0.06:
                    c = mid
                if sparse and h(x - ox, y - oy, 11) < sparse:
                    continue  # leaves have fallen: gaps in the crown
                cv.set(x, y, c)


def gold_leaf(cv, x, y):
    for (px, py, c) in [
        (x, y, "Y"), (x + 1, y, "Y"), (x - 1, y + 1, "Y"), (x, y + 1, "y"), (x + 1, y + 1, "Y"), (x + 2, y + 1, "Y"),
        (x, y + 2, "Y"), (x + 1, y + 2, "Y"), (x, y - 1, "y"),
    ]:
        cv.set(px, py, c)


def flowers(cv, spots):
    for x, y in spots:
        cv.set(x, y, "P")
        cv.set(x + 1, y, "P")
        cv.set(x, y + 1, "P")
        cv.set(x + 1, y + 1, "W")


# ---------- trunk, face, limbs ----------

def trunk(cv, top, hw_top, hw_bot, lean=0, bark=("H", "K", "B")):
    hi, base, lo = bark
    for y in range(top, GROUND - 3):
        t = (y - top) / max(1, GROUND - 3 - top)
        hw = hw_top + (hw_bot - hw_top) * t ** 1.6
        off = int(round(lean * t))
        x0, x1 = int(32 - hw) + off, int(32 + hw) + off
        for x in range(x0, x1):
            rel = (x - x0) / max(1, x1 - x0 - 1)
            c = hi if rel < 0.2 else lo if rel > 0.8 else base
            # vertical grain, broken up
            if base == c and (x - x0) % 4 == 2 and h(x, y // 3, 3) > 0.35:
                c = lo
            if c == hi and (x - x0) == 1 and h(x, y // 2, 4) > 0.7:
                c = base
            cv.set(x, y, c)


def knot(cv, x, y):
    for px, py, c in [(x, y, "B"), (x + 1, y, "B"), (x, y + 1, "B"), (x + 1, y + 1, "O"), (x - 1, y, "K"), (x + 2, y + 1, "H"), (x, y - 1, "H")]:
        cv.set(px, py, c)


def roots(cv, hw, bark=("H", "K", "B")):
    hi, base, lo = bark
    for side in (-1, 1):
        cx = 32 + side * (hw // 2 + 1)
        rx = hw // 2 + 3
        for y in range(GROUND - 5, GROUND + 1):
            for x in range(cx - rx - 2, cx + rx + 3):
                ny = (y - (GROUND + 1)) / 6
                nx = (x - cx) / rx
                if nx * nx + ny * ny > 1:
                    continue
                rel = (x - (cx - rx)) / (2 * rx)
                c = hi if (rel < 0.25 and y < GROUND - 1) else lo if (rel > 0.75 or y == GROUND) else base
                cv.set(x, y, c)
        # three root toes reaching out along the ground
        for k, (tx, length) in enumerate([(-1, 4), (0, 2), (1, 4)]):
            bx = cx + tx * (rx - 1)
            for i in range(length):
                x = bx + tx * i if tx else bx + side * i
                cv.set(x, GROUND, lo)
                if i < length - 1:
                    cv.set(x, GROUND - 1, base if i else hi)
    for y in range(GROUND - 1, GROUND + 1):  # little gap between the feet
        cv.set(32, y, None)


def face(cv, ey, ex_l, ex_r, blink=False, sad=False, size=2, sleepy=False):
    for ex in (ex_l, ex_r):
        # brow ridge
        for dx in range(-1, size + 1):
            by = ey - 2 + (1 if sad and ((ex == ex_l and dx < 0) or (ex == ex_r and dx >= size)) else 0)
            cv.set(ex + dx, by, "H")
            cv.set(ex + dx, by + 1, "B")
        if sleepy and not blink:
            for dx in range(size):
                cv.set(ex + dx, ey, "B")  # heavy eyelid
                cv.set(ex + dx, ey + 1, "O")
                cv.set(ex + dx, ey + 2, "O")
            cv.set(ex, ey + 1, "W")
            continue
        if blink:
            for dx in range(size):
                cv.set(ex + dx, ey + 1, "O")
        else:
            for dy in range(size + 1):
                for dx in range(size):
                    cv.set(ex + dx, ey + dy, "O")
            cv.set(ex, ey, "W")  # catch-light
    # nose: a little bark bump
    nx = (ex_l + ex_r + size) // 2 - 1
    cv.set(nx, ey + 2, "H")
    cv.set(nx + 1, ey + 2, "K")
    cv.set(nx, ey + 3, "B")
    cv.set(nx + 1, ey + 3, "B")


def beard(cv, top, x0, x1, length, colors=("L", "M", "F", "G"), sad=False):
    """A smiling mouth with moss strands hanging under it (lengths vary per strand)."""
    light, mid, dark, deep = colors
    mx0, mx1 = x0 + 2, x1 - 2
    for x in range(mx0, mx1):  # mouth: a shallow smile
        inner = mx0 < x < mx1 - 1
        cv.set(x, top - 1 + ((0 if inner else 1) if sad else (1 if inner else 0)), "O")
    for x in range(x0, x1):
        n = length - int(abs(x - (x0 + x1) / 2) * 0.8) - int(h(x, 1, 5) * 3)
        for i in range(max(1, n)):
            y = top + 1 + i
            c = light if i == 0 and h(x, 2, 6) > 0.5 else mid if i < n * 0.5 else dark
            if (x - x0) % 2 and i > 1:
                c = dark if c == mid else deep
            cv.set(x, y, c)


def arm(cv, side, sy, reach, lift, fingers=3, leaf=True, droop=0, bark=("H", "K", "B")):
    hi, base, lo = bark
    x0 = 32 + side * 9
    pts = []
    for i in range(reach):
        x = x0 + side * i
        y = sy - int(lift * (i / reach) ** 1.5) + int(droop * (i / reach) ** 2)
        pts.append((x, y))
        cv.set(x, y, hi if i % 5 else base)
        cv.set(x, y + 1, lo)
        if i < reach // 2:
            cv.set(x, y - 1, base)
    ex, ey = pts[-1]
    # twig fingers fanning out
    for f in range(fingers):
        ang = (-0.9 + f * 0.9 / max(1, fingers - 1) * 2) if fingers > 1 else -0.5
        for k in range(1, 4):
            fx = ex + side * int(round(k * math.cos(ang)))
            fy = ey + int(round(k * math.sin(ang))) - (1 if droop == 0 else -1) * 0
            cv.set(fx, fy, base)
    if leaf:
        lx, ly = ex + side * 3, ey - 4 + (3 if droop else 0)
        for px, py, c in [(lx, ly, "M"), (lx + side, ly, "L"), (lx, ly + 1, "F"), (lx + side, ly + 1, "M"), (lx + 2 * side, ly - 1, "L")]:
            cv.set(px, py, c)


def moss(cv, spots):
    for x, y in spots:
        for px, py, c in [(x, y, "M"), (x + 1, y, "F"), (x, y + 1, "F"), (x - 1, y, "L")]:
            if cv.get(px, py) in ("H", "K", "B"):
                cv.set(px, py, c)


# ---------- the Ent at each stage ----------

GREEN = ("L", "M", "F", "G")
WILT1 = ("C", "M", "F", "G")
WILT2 = ("C", "V", "V", "B")
DEAD = ("H", "R", "B", "B")


def young_ent(frame=0, wilt=0):
    """Stage 4 (the idle/wilt subject). frame 0..3 for the idle cycle, wilt 0..3."""
    cv = Canvas()
    breathe = [0, 1, 1, 0][frame]  # crown sinks 1px on the exhale
    sway = [0, 0, 1, 0][frame]
    scheme = [GREEN, WILT1, WILT2, DEAD][wilt]
    droop = [0, 1, 3, 5][wilt]
    slump = [0, 0, 1, 2][wilt]
    bark = ("H", "K", "B") if wilt < 3 else ("K", "B", "B")
    trunk(cv, 24 + slump, 8, 10, bark=bark)
    roots(cv, 18, bark=bark)
    knot(cv, 36, 47)
    moss(cv, [(26, 50), (38, 30)] if wilt < 2 else [])
    arm(cv, -1, 41 + slump, 10, 5 - 2 * min(wilt, 2), droop=droop, leaf=wilt < 3, bark=bark)
    arm(cv, 1, 41 + slump, 10, 5 - 2 * min(wilt, 2), droop=droop, leaf=wilt < 3, bark=bark)
    face(cv, 35 + slump, 27, 35, blink=(frame == 3), sad=wilt >= 2, sleepy=wilt >= 2)
    beard(cv, 41 + slump, 28, 37, 6 - (2 if wilt == 3 else 0), colors=scheme, sad=wilt >= 2)
    clusters = [(22, 15, 8), (42, 15, 8), (32, 9, 9), (15, 22, 7), (49, 22, 7), (26, 23, 8), (38, 23, 8), (32, 17, 9)]
    if wilt == 3:
        clusters = [(cx, cy, r - 1) for i, (cx, cy, r) in enumerate(clusters) if i not in (0, 4)]  # bare patches
        for i in range(8):  # bare twigs showing through
            cv.set(20 - i, 22 - i // 2, "B")
            cv.set(44 + i, 24 - i // 2, "B")
        cv.set(13, 17, "B"), cv.set(12, 16, "B"), cv.set(51, 19, "B"), cv.set(52, 18, "B")
    crown(cv, clusters, scheme, dy=breathe + slump, sway=sway, droop=droop, sparse=[0, 0, 0.06, 0.22][wilt])
    if wilt == 0:
        gold_leaf(cv, 40, 5 + breathe)
    elif wilt == 1:
        cv.set(44, 32, "C")  # a falling leaf
        cv.set(45, 33, "V")
    elif wilt >= 2:
        for x, y in [(12, 40), (50, 45), (20, 52)][: wilt - 1]:
            cv.set(x, y, "R")
            cv.set(x + 1, y, "V")
    cv.outline()
    return cv


def stage(n):
    cv = Canvas()
    if n == 1:  # acorn with one leaf, half in the soil
        cx, top = 32, 44
        for y in range(top, GROUND + 1):
            for x in range(cx - 6, cx + 7):
                if ((x - cx) / 6.5) ** 2 + ((y - 51) / 8.5) ** 2 <= 1:
                    rel = (x - cx + 6) / 12
                    cv.set(x, y, "y" if rel < 0.25 and y < 52 else "Y" if rel < 0.7 else "R")
        for y in range(top - 2, top + 3):  # cap
            for x in range(cx - 7, cx + 8):
                if ((x - cx) / 7.5) ** 2 + ((y - top) / 3) ** 2 <= 1:
                    cv.set(x, y, "K" if (x + y) % 2 else "B")
        cv.set(cx, top - 3, "B")
        cv.set(cx, top - 4, "K")
        for px, py, c in [(cx + 1, top - 5, "M"), (cx + 2, top - 6, "L"), (cx + 3, top - 6, "M"), (cx + 2, top - 5, "F"), (cx + 4, top - 7, "L")]:
            cv.set(px, py, c)
        cv.set(cx - 2, 50, "O")  # sleepy closed eyes
        cv.set(cx - 1, 50, "O")
        cv.set(cx + 2, 50, "O")
        cv.set(cx + 3, 50, "O")
    elif n == 2:  # sprout: stem, two leaves, sleepy face on a little seed body
        for y in range(36, 52):
            cv.set(32, y, "M" if y % 3 else "F")
            cv.set(33, y, "F")
        for i in range(7):
            for j in range(3 - abs(i - 3) // 2):
                cv.set(31 - i, 36 - i // 2 + j, "L" if j == 0 else "M")
                cv.set(34 + i, 37 - i // 2 + j, "M" if j == 0 else "F")
        for y in range(50, GROUND + 1):
            for x in range(26, 39):
                if ((x - 32) / 6.5) ** 2 + ((y - 55) / 5) ** 2 <= 1:
                    cv.set(x, y, "H" if x < 30 else "K" if x < 36 else "B")
        cv.set(29, 54, "O"), cv.set(30, 54, "O"), cv.set(34, 54, "O"), cv.set(35, 54, "O")
    elif n == 3:  # sapling: thin trunk, small crown, face appearing
        trunk(cv, 32, 3, 5)
        roots(cv, 8)
        face(cv, 42, 29, 34, size=1)
        crown(cv, [(27, 24, 6), (37, 24, 6), (32, 19, 7), (32, 27, 6)], GREEN)
    elif n == 4:
        return young_ent()
    elif n == 5:  # full ent: bigger crown, gold leaf, longer beard
        trunk(cv, 22, 9, 12)
        roots(cv, 22)
        knot(cv, 38, 46)
        knot(cv, 25, 30)
        moss(cv, [(24, 52), (40, 28), (27, 38)])
        arm(cv, -1, 39, 12, 7, fingers=4)
        arm(cv, 1, 39, 12, 7, fingers=4)
        face(cv, 33, 26, 36)
        beard(cv, 39, 29, 37, 8)
        crown(cv, [(20, 13, 9), (44, 13, 9), (32, 7, 10), (12, 21, 8), (52, 21, 8), (24, 22, 9), (40, 22, 9), (32, 15, 10)], GREEN)
        gold_leaf(cv, 42, 3)
    elif n == 6:  # elder: widest crown with blossoms, long moss beard, heavier bark
        trunk(cv, 21, 10, 13, bark=("K", "K", "B"))
        roots(cv, 24, bark=("K", "K", "B"))
        knot(cv, 38, 44)
        knot(cv, 24, 49)
        moss(cv, [(22, 50), (41, 27), (26, 30), (40, 52), (30, 24)])
        arm(cv, -1, 38, 13, 6, fingers=4, bark=("K", "K", "B"))
        arm(cv, 1, 38, 13, 6, fingers=4, bark=("K", "K", "B"))
        face(cv, 32, 26, 36)
        beard(cv, 37, 28, 38, 12)
        crown(
            cv,
            [(18, 12, 10), (46, 12, 10), (32, 7, 9), (11, 21, 7), (53, 21, 7), (23, 21, 9), (41, 21, 9), (32, 14, 11)],
            GREEN,
        )
        flowers(cv, [(20, 8), (44, 10), (30, 3), (12, 20), (51, 18), (36, 16), (25, 17)])
        gold_leaf(cv, 31, 2)
    cv.outline()
    return cv


if __name__ == "__main__":
    out = Path(sys.argv[1] if len(sys.argv) > 1 else ".")
    out.mkdir(parents=True, exist_ok=True)
    for n in range(1, 7):
        stage(n).save(out / f"stage{n}.png")
    for f in range(4):
        young_ent(frame=f).save(out / f"idle{f + 1}.png")
    for w in range(1, 4):
        young_ent(wilt=w).save(out / f"wilt{w}.png")
    print("ok", out)
