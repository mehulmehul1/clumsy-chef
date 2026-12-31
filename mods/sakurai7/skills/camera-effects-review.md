---
description: Review camera behavior, VFX timing, masking, comfort, and action readability. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Camera motion, screen shake, effects, hit marks, flashes, or overlapping action signals need review.

# Procedure
1. Identify gameplay-critical subjects and player comfort constraints.
2. Inspect camera framing, motion, effect timing, contrast, occlusion, and concurrent events.
3. Separate style preference from an evidenced visibility or comfort problem.
4. Load relevant `effects`, `graphics`, and `gameplay` candidates.
5. Recommend a representative-scene capture/playtest and respect player-adjustable settings.

# Output
Scene context, evidence, strength, issue, tradeoff, bounded change, and verification.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The camera is this device's own thing (`camera`, `local`). Read who writes its `at` and `rotation` each frame (here `follow.js` / `eye.js`).
- `look(name, 1)` through a turn, a shake and an effect: is the subject framed in all nine moments?
- Effects (`fx/emit`, a post shader, bloom) on `glass: 'phone'`: what covers the player? Cost shows in `spawn player f3 <player>`.
- Records: `python3 mods/sakurai7/tools/find.py --skill camera-effects-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
