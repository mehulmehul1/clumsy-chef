---
description: Review scope, specifications, dependencies, team communication, and production risks. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Planning work, resolving dependencies, writing specifications, reviewing schedule risk, or coordinating change.

# Procedure
1. Identify phase, owners, dependencies, constraints, and decision authority.
2. Check that specifications describe observable behavior and acceptance evidence.
3. Surface blockers, unclear ownership, hidden assumptions, and unnecessary scope.
4. Compare change cost with the cost and player impact of leaving the issue.
5. Make a decision record with owner, next step, and revisit conditions.

# Relevant principles
`specify-for-shared-understanding`, `make-work-visible`, `scope-and-cut-deliberately`, `preserve-core-concept`, `design-for-context`.

# Output
Risks, dependencies, scope decision, owners, validation, and revisit trigger.

# Guardrails
Do not infer team performance from sparse status artifacts. Keep backup, security, compliance, and rollback planning explicit.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- History: `spawn versions` and `history/changes/<file>`. Many saves on one file show where work stalls.
- Every save is live in every room at once, so a process that leaves the world broken between saves is a finding.
- `spawn who <file>` shows who works where.
- Records: `python3 mods/sakurai7/tools/find.py --skill production-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
