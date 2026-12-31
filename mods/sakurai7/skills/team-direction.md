---
description: Support creative direction, team communication, decision ownership, and feedback handling. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Direction is unclear, reviews stall, feedback conflicts, or team roles and decisions need clarification.

# Procedure
1. Identify decision type, accountable owner, contributors, and deadline constraints.
2. Separate creative judgment from facts, specialist risks, and mandatory requirements.
3. Gather relevant input; record the decision rationale and unresolved dissent.
4. Resolve tensions between authorship, consensus, speed, and evidence in context.
5. Load matching `creator_workflow` and `team` principles; do not use them to override accessibility or safety needs.

# Output
Decision statement, evidence/input, owner, tradeoff, next step, and revisit condition.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The creator decides. Their chat words, `design.md` and `memory/game/` outrank every principle, so a principle argues out loud and never overrides.
- Write decisions into `memory/game/` so every hand (every Savi, every helper) reads the same.
- Records: `python3 mods/sakurai7/tools/find.py --skill team-direction <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
