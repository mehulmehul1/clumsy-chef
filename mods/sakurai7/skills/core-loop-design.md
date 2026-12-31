---
description: Shape or evaluate the repeated player action, reward, risk, and progression loop. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Defining a concept, progression loop, reward cadence, or level-to-level motivation.

# Inputs and limits
Use concept/design notes, intended audience, genre, phase, and constraints. Without playable evidence, frame claims as hypotheses.

# Procedure
1. Describe repeated player verbs, decision, immediate consequence, and longer reward.
2. Identify meaningful risks, safe strategies, skill expression, and recovery.
3. Trace where the loop varies, escalates, pauses, or ends.
4. Select candidate principles from semantic clusters `gameplay` and `game_design` that match the specific question.
5. Recommend a small prototype or playtest that can disconfirm the design hypothesis.

# Output
Loop diagram in prose, assumptions, evidence gaps, tradeoffs, proposed change, and validation task.

# Guardrails
Do not impose risk/reward or repetition on experiences whose intended appeal is elsewhere.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- `play` one whole loop with `clock.now` stamps: start, first act, first reward, the moment it begins again. Report the seconds.
- What is kept: `per: player` blocks keep a player's own things across rooms, and shared fields are kept when everyone leaves. A loop that resets what it promised to keep is a finding.
- `look` the reward moment. Check `sounds heard` and a visible change in the same moment.
- Records: `python3 mods/sakurai7/tools/find.py --skill core-loop-design <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
