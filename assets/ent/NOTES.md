# Ent mascot — notes (v2, 64×64)

## Files
| File | What |
|---|---|
| `ent-stages-64.png` / `.aseprite` | 6 growth stages, horizontal strip (64×64 each): acorn, sprout, sapling, young ent, ent, elder |
| `ent-idle-64.png` + `.json` / `.aseprite` / `.gif` | young ent idle loop, 4 frames, tag `idle` (700 / 400 / 600 / 160 ms: rest, exhale, sway, blink) |
| `ent-wilt-64.png` / `.aseprite` | young ent wilting, 3 levels: yellowing → drooping and tired → brown, sparse and slumped |
| `gen_ent.py` | the generator the base frames came from (`python gen_ent.py OUT_DIR`) |
| `v1-48px/` | the first, simpler 48×48 pass |

All on one baseline (feet on row 59), so stages can swap in place.

## Palette (16, matches the app)
outline `#1b1712` · forest `#1f3d2b` `#2c5440` `#5f8f6b` `#a9d18e` · bark `#4a3426` `#7a5636` `#a47a52` ·
gold `#c9a227` `#ecd67a` · parchment `#f6f1e3` · wilting `#c8bf62` `#8a8a46` · dead leaves `#a8692f` · blossom `#e3a0a8`

## How it was made
The base art is procedural (`gen_ent.py`): leaf clusters lit from the top-left with dark rims so they separate,
bark with broken vertical grain and knots, eyes with a catch-light, a smile with hanging moss strands, root feet with toes.
Frames were imported into headless Aseprite, checked with filmstrip/preview, and validated (palette, strays,
antialiasing, outline: clean). One hand fix after import: the idle frames 1 and 4 got an outline pixel at (32, 0)
where the crown touches the top edge.

## Compromises
- The crown's top and the elder's root tips touch the canvas edge (outline only, nothing cut off).
- The idle "breath" moves the whole crown by 1 px; at 1× that is subtle on purpose, at 2–4× it reads as breathing.
- The dead stage keeps the face readable rather than fully bare branches.
