# Ent mascot — notes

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
