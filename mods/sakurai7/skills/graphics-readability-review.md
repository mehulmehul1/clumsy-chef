---
description: Review visual hierarchy, gameplay legibility, contrast, composition, and asset consistency. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Players cannot read a scene, target, state, or interface, or art direction needs gameplay review.

# Procedure
1. Identify gameplay information that must remain visible and viewing conditions.
2. Inspect hierarchy, silhouette, contrast, scale, camera distance, background, and competing effects.
3. Distinguish visual taste from a demonstrated readability issue.
4. Load the specific `graphics` candidates relevant to the asset and platform.
5. Propose a comparison capture or representative-build check, including accessibility settings.

# Output
Context, image/build evidence, strengths, readability finding, proposed art change, verification.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- `look` at the start and at the busiest moment, desk and phone. Can the subject be found in a second?
- Read lightness first: `color` is [l, c, h], and the subject, threat and ground should differ in l, not hue alone. `look(name, thing, meters)` shows a thing's silhouette from four sides.
- Light is lib/light (sun, lamps) and the sky's shader. A flat or crushed scene is a lighting finding before it is a texture one.
- Records: `python3 mods/sakurai7/tools/find.py --skill graphics-readability-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
