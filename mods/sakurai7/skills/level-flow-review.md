---
description: Review navigation, pacing, goals, rewards, and spatial flow through a level or mission. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Level layouts, missions, quest flow, camera framing, or pacing are under design or review.

# Procedure
1. Identify player goal, critical path, optional routes, and intended duration.
2. Map decisions, landmarks, threats, rewards, transitions, and recovery points.
3. Check whether the next useful action is legible while meaningful exploration remains.
4. Load relevant `game_design`, `gameplay`, and `graphics` candidates from the catalog.
5. Recommend a walkthrough or playtest focused on one pacing/readability question.

# Output
Flow summary, strengths, bottleneck evidence, tradeoffs, change, and validation.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Places are spaces: `world.config.yaml`'s `places` (start, sight, rest, goal…) is the maker's map. Walk it in a `play` and `look` at each place a player reaches.
- Pace: `look(name, 20)` along a route. Long stretches of the same nine frames show where it goes flat.
- Records: `python3 mods/sakurai7/tools/find.py --skill level-flow-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
