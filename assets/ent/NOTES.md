# Ent mascot — notes

**Current: v6 (`v6/`, all seven stages)** — the same Lorekeeper, now with root legs, recovered from
`ref/lorekeeper-stages-simple.png` by `build_stages.py` (4.5 picture px per sprite px, snapped to the v5 palette plus four
pinks for the elders' blossoms). The picture has 8 figures; the app's 7 stages skip figure 6 (nearly figure 5).
`animate_stages.py` makes idle / think / joy / sleep for every stage from its own pixels: breathing (the body above
the legs rises a pixel), glow pulse of heart and lanterns, blink (eyes found as a pair of glow spots in dark sockets),
golden motes, a hop with sparkles, shut eyes with a slump and floating "z"s. Frames: 96×96 for stages 1–5, 96×128 for
6, 96×160 for 7 (the Ent grows taller); `v6/lorekeeper.json` has each stage's frame size, timing and head crop.

    ENT_F=4.5 python assets/ent/build_stages.py OUT && python assets/ent/animate_stages.py OUT assets/ent/v6

## Previous: v5 (stage 5 only, from the storyboard, no legs)

**Current: v5 "Lorekeeper" (`v5/`, 96×96, feet on row 93)** — an ancient walking oak spirit that guards knowledge:
mossy leaf-cloak and long moss beard, glowing amber eyes, a glowing "heart of knowledge" in its chest hollow,
blue runes in the bark, an owl on its shoulder and two lanterns hanging from its antler-branch crown.

Design came from an image model (`ref/`: first concept, simplified 7-stage sheet, 4×4 animation storyboard).
`build_lorekeeper.py` recovers the real pixel grid from the upscaled storyboard (shared 3.6px cell, per-panel phase,
median per cell), snaps all frames to one 31-colour palette, removes background/ground line, and aligns every frame
on the roots so the body does not jitter. Then imported into Aseprite: `v5/lorekeeper-s5.aseprite`
(tags idle/think/joy/sleep, validate: clean), `lorekeeper-s5.gif` (3×), `lorekeeper-s5-sheet.png/.json`.

| tag | frames | what happens |
|---|---|---|
| idle | 900/450/450/140 ms | breathes, lanterns sway, blinks |
| think | 500/500/500/700 | hand to beard, strokes it, amber motes |
| joy | 180/220/260/400 | arms up, hop with sparks, owl flaps |
| sleep | 700/900/900/700 | eyes close, head lowers, wakes |

Not done yet: only the adult stage (5 of 7) is animated; other stages exist only in `ref/lorekeeper-stages-simple.png`.
Wilt is not in the storyboard.

---

## Previous: v4
**Current: v4 (`v4/`, 64×96)** — a tall, slender, wise tree-shepherd: long bark body, long arms with twig fingers,
root legs, a long face with heavy brows, deep-set eyes with a golden glint, a long nose, a moss beard that grows with
the stages, antler-like branches with leaf crowns, and the sprout with the golden leaf of knowledge. Elders carry a staff.

## Stages (`v4/ent-stages.png`, 7 × 64×96, feet on row 93)
1 acorn (asleep) · 2 sprout · 3 sapling · 4 young ent · 5 ent (beard, golden-glint eyes) · 6 elder (long beard, staff)
· 7 ancient (longest beard, blossoming crown)

## Animations (`v4/ent-s<stage>-<name>.png`, horizontal sheets; timing in `v4/ent.json`)
| name | when in the app | frames |
|---|---|---|
| idle | nothing happening | breathe, sway, blink |
| think | the tutor is checking / preparing | strokes his beard, looks up, golden motes circle |
| joy | correct answer, topic done, new stage | arms up, sparkles |
| sleep | long break from the course | eyes closed, slump, Z |
| wilt | missed days (3 levels) | yellowing → tired and thinning → bare branches |

Stages 1–2 have only `idle`. `v4/ent-s6-elder.aseprite` holds stage 6 with all four tags (validated in Aseprite).

## Made with
`gen_ent3.py` (deterministic, posable parts: limbs with their own contour, shaded bark, leaf clusters), checked with
Aseprite (palette, strays, antialiasing: clean; the floating effects are deliberately outline-less).
Regenerate: `python assets/ent/gen_ent3.py assets/ent/v4`.

## History
`v1-48px/` first pass · `v2-64px/` detailed tree · `concepts/` v3 chibi (rejected: too cute) and v4 previews.
