---
description: Review feature scope, cuts, dependencies, and fit with the intended game promise. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
The feature list, schedule, production plan, or concept boundaries need prioritization.

# Procedure
1. State the core promise and the player value of each contested item.
2. Map cost, dependencies, uncertainty, risk, and opportunity cost.
3. Identify cuts that preserve the experience and obligations that cannot be traded away.
4. Load relevant `game_design`, `team`, and `creator_workflow` principles.
5. Recommend a reversible decision or a validation that reduces uncertainty.

# Output
Keep/cut/defer candidates, rationale, affected risks, owners, and revisit evidence.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Inventory: places (spaces, `world.config.yaml` `places`), property files, tools in `world.yml`. `play` each place's main act once.
- What does not hold in a play is the first cut candidate. What players never reach (check `spawn here`) is the second.
- Records: `python3 mods/sakurai7/tools/find.py --skill scope-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
