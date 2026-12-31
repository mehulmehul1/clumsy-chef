---
description: Review challenge, failure cost, accessibility, and mastery for an intended audience. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Difficulty spikes, onboarding safety, competitive fairness, or fail/retry loops are being reviewed.

# Procedure
1. Establish intended audience, mastery curve, stakes, and challenge fantasy.
2. Trace challenge signal, player options, failure cause, recovery, and retry cost.
3. Separate intended challenge from opaque rules, control ambiguity, and avoidable barriers.
4. Select relevant `gameplay` and `game_design` candidates; compare countervailing principles.
5. Recommend a bounded test across appropriate skill levels and access needs.

# Output
Challenge profile, evidence, likely cause, audience-specific tradeoff, adjustment, test.

# Guardrails
Do not equate lower difficulty with accessibility or higher difficulty with quality.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Find what failure is: the field that ends a run (hp at 0, a fall under the land) and where the player's `at` stands again afterwards.
- `play` the failure, then time it with `clock.now`: from the loss until the player can press again.
- `play` the hardest part at its own numbers, then with one field eased. Both results are evidence.
- Records: `python3 mods/sakurai7/tools/find.py --skill difficulty-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
