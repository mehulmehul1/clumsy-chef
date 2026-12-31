---
description: Define or review intended player, game promise, concept, and core loop. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Starting a concept, revising direction, evaluating feature fit, or clarifying what makes a game distinct.

# Procedure
1. State intended player, desired experience, fantasy, repeated actions, and constraints.
2. Express the core loop in player verbs and observable outcomes.
3. Identify what makes the concept distinct and which assumptions are unproven.
4. Sort features by contribution to the promise, cost, and uncertainty.
5. Propose a minimal prototype for the riskiest assumption.

# Relevant principles
`preserve-core-concept`, `player-agency-and-tradeoffs`, `prototype-before-polish`, `design-for-context`, `test-with-representative-players`.

# Output
Concept statement, core loop, audience assumptions, risks, scope candidates, prototype question, and evidence that would change direction.

# Guardrails
A concept is a guide, not a reason to dismiss contrary player evidence. Genre conventions are optional unless the project requires them.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- What it is meant to be: `design.md`, `memory/game/`, the creator's words, and `world.config.yaml`'s name and description.
- The first frame: `look` from where `you.yml` puts a player. Does it say the same game the description says?
- The verb: `play` the core act for 30 s, then `look(name, 30)`. Nine moments show whether the fantasy is on screen or only in the text.
- Records: `python3 mods/sakurai7/tools/find.py --skill game-concept <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
