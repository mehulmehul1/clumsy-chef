---
description: Review animation timing, pose readability, motion continuity, and action alignment. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Movement, anticipation, impact, locomotion, facial performance, or animation-to-gameplay alignment is in question.

# Procedure
1. Identify the gameplay event and information the motion must communicate.
2. Inspect key poses, timing, trajectory, silhouette, transitions, and camera framing.
3. Compare animation with input acceptance, active frames, collision, and recovery where evidence exists.
4. Load matching `animation` and `gameplay` catalog records.
5. Specify whether a change needs animator review or in-build evaluation.

# Output
Observed motion, evidence source, communication gap, tradeoff, suggested edit, and build test.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- People are lib/avatar, moved by lib/motion; other bodies are meshes or models with their own motion. `look(name, thing, 2)` shows the pose from four sides.
- `look(name, .5)` across an act: anticipation, contact, recovery. A key pose that is on screen for under two frames does not read.
- Feet on the land, hands on what they hold: check the side view.
- Records: `python3 mods/sakurai7/tools/find.py --skill animation-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
