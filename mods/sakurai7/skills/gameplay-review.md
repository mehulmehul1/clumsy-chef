---
description: Review mechanics, player agency, interaction readability, and balance in context. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Reviewing a mechanic, combat system, movement, progression choice, or gameplay loop.

# Procedure
1. Identify genre, player skill assumptions, intended decisions, and phase.
2. Trace input, response, feedback, consequence, and recovery.
3. Look for dominant strategies, unclear tradeoffs, dead choices, or avoidable interruptions.
4. Check readability under realistic play conditions and concurrent events.
5. Propose a small controlled playtest or parameter experiment.

# Relevant principles
`player-agency-and-tradeoffs`, `communicate-through-feedback`, `readability-before-decoration`, `reduce-unnecessary-friction`, `test-with-representative-players`.

# Output
Mechanic summary, evidence, strengths, issues, tradeoffs, and a testable next adjustment.

# Guardrails
Do not equate difficulty with unfairness or simplicity with accessibility. Judge against the intended audience and evidence.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Rules live in property files: each `step` and the tools in `world.yml`. Read the loop that settles a hit, a score or a win, then prove it with `play` and check().
- Balance: write the field (hp, cooldown, speed) in a play to test a change before proposing it. Report both numbers.
- Many players: `play` with `players: 2` to `4`, because a Spawn room is multiplayer from its first minute.
- Records: `python3 mods/sakurai7/tools/find.py --skill gameplay-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
