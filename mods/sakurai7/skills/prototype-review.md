---
description: Review an early prototype for learning value, core-loop clarity, and next experiments. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
A playable, mock-up, paper prototype, or technical spike exists and uncertainty remains high.

# Procedure
1. Ask what assumption the prototype is meant to test.
2. Separate representative elements from placeholders and list confounds.
3. Review whether players can understand action and outcome.
4. Compare observations against the hypothesis without treating a small sample as proof.
5. Recommend the next smallest experiment, including what result changes the decision.

# Relevant principles
`rapid-prototyping`, `prototype-before-polish`, `test-with-representative-players`, `communicate-through-feedback`, `design-for-context`.

# Output
Hypothesis, evidence, caveats, learning, next experiment, and a stop/continue/revise recommendation.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- A Spawn prototype is a few property files and a yml block. Judge the verb with `play` and check(), not the art.
- Ask the one uncertain question and write the smallest play that answers it.
- Records: `python3 mods/sakurai7/tools/find.py --skill prototype-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
