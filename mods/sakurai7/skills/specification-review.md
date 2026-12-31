---
description: Turn game behavior into clear, implementable, reviewable specifications. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Writing or reviewing mechanics, UI, parameters, task tickets, acceptance criteria, or cross-discipline handoffs.

# Procedure
1. State intent, player-visible behavior, states, triggers, parameters, ownership, and dependencies.
2. Mark open questions separately from decisions and implementation suggestions.
3. Check edge cases, units, timing, failure behavior, and testable acceptance evidence.
4. Load `specification` and relevant domain candidates from `python3 mods/sakurai7/tools/find.py`.
5. Keep documentation proportional to stability and coordination needs.

# Output
Ambiguities, missing behavior, dependencies, proposed wording, acceptance checks, and owner questions.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The spec is `design.md` and `memory/game/`. Check each rule there against a `play` check(), and list the rules where files and design disagree.
- A good handoff names the file, the property and its schema field.
- Records: `python3 mods/sakurai7/tools/find.py --skill specification-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
