---
description: Prioritize evidence-backed improvements to a representative game build. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
The core experience exists and the team needs to identify high-value quality improvements.

# Procedure
1. Establish phase, release target, intended players, and build evidence.
2. Gather strengths and issues; distinguish directly observed defects from hypotheses.
3. Prioritize by player impact, reach, confidence, cost, and risk; avoid unsupported severity.
4. Check related gameplay, animation, effects, audio, UI, and performance principles selectively.
5. Define a before/after validation and regression check.

# Output
Ranked findings, evidence, tradeoffs, bounded changes, and verification plan.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- `look` every place a player stands, desk and phone. Look for floating or sunk props, z-fighting, razor edges, round forms with flat sides, and text clipped by the safe area.
- Every `play` answer lists lines that threw: polish starts at none.
- `sounds heard` for every act, and `look(name, .6)` on every hit.
- Records: `python3 mods/sakurai7/tools/find.py --skill polish-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
