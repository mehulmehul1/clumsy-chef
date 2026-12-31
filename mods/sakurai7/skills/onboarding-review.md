---
description: Review first-use comprehension, tutorial pacing, and learning through play. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
First-session confusion, tutorials, rule teaching, or early-stage player drop-off is in scope.

# Procedure
1. Identify what a new player must understand and what prior knowledge is assumed.
2. Trace the earliest opportunity to act, feedback, safe practice, failure, and optional help.
3. Inspect whether instructions arrive just before they are needed and can be revisited or skipped.
4. Load matching `game_design`, `ui`, and `gameplay` candidates.
5. Propose an observed first-use task with intended players; do not rely only on designer intuition.

# Output
Learning goals, observed friction, evidence gaps, tutorial change, and comprehension test.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The first minute starts at `you.yml`'s `at`, with no splash or loading screen before play (a Spawn line). `look` from exactly there, on desk and on `glass: 'phone'`.
- `play` with `players: 2`: player 2 is new there. Time it with `clock.now` to their first act and their first success.
- Hints are boxes: a hint naming a key reads wrong on a phone. Check the `.label` and how the box reads on glass.
- Records: `python3 mods/sakurai7/tools/find.py --skill onboarding-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
