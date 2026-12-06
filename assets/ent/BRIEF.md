# Ent mascot — art brief

Rivendell is a visual tutor app. Each course has its own Ent: a small tree-spirit that grows as the student
masters the course and slowly wilts when they stop studying. It sits in a corner of the app (shown at 2–4× scale).

## Character
- An original little tree-being: a stocky trunk body with bark texture, two stubby root-feet, twig arms,
  a leafy crown, and a kind face carved in the bark (two small dark eyes, a tiny mossy beard/mouth line).
- Personality: patient, curious, a bit sleepy. "Don't be hasty" energy.
- Not a copy of any film or game design: no Treebeard likeness.

## Palette (match the app)
Deep forest #1f3d2b, forest #2c5440, moss #5f8f6b, light leaf #a9d18e, bark dark #4a3426, bark #7a5636,
bark light #a47a52, gold accent #c9a227 (a small glowing leaf or acorn — the "knowledge" spark), outline #1b1712,
plus parchment #f6f1e3 for highlights. Keep it within ~12–16 colours.

## Detail level (v2, after the first pass)
The first pass (48×48) read well but was too simple. v2 is 64×64 with more detail:
bark with vertical grain lines and a knot, a 3–4 tone leaf crown made of distinct leaf clusters (not one blob),
eyes with a 1-px highlight, a small mossy beard, root-feet with toes, twig fingers, a few moss patches on the trunk.
Keep the readable silhouette and the same palette and character as v1.

## Deliverables (save into this folder: assets/ent/)
1. `ent-stages.aseprite` + `ent-stages.png` (horizontal strip): 6 growth stages, each on a 64×64 canvas, same baseline:
   1 seed (acorn with one tiny leaf), 2 sprout, 3 sapling with a face appearing, 4 young ent (arms, small crown),
   5 ent (full crown, gold leaf), 6 elder ent (bigger crown, moss beard, a few flowers).
2. `ent-idle.aseprite` + `ent-idle.png` sprite sheet + `ent-idle.json`: stage 4 (young ent) 4-frame idle loop
   (gentle breathing / leaves swaying), 64×64, tagged "idle".
3. `ent-wilt.png`: stage 4 in 3 wilting levels (leaves yellowing, drooping, then brown and slumped), 64×64 each.

Look at your work after each step and fix silhouettes and readability at 1× before moving on.
At the end, write `assets/ent/NOTES.md`: what you made, the palette, and anything you compromised on.
