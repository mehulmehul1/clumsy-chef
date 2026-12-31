---
id: specify-for-shared-understanding
title: "Write specifications for implementation and review"
source_file: D-specification.md
---

# Write specifications for implementation and review

## Summary
Describe observable behavior, parameters, ownership, and edge cases for relevant disciplines.

## SOURCE
Specification material advocates compact, concrete, implementation-facing descriptions. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Tie requirements to player-visible behavior and testable evidence.

## AGENT
Avoid over-specifying exploratory questions before evidence exists.

## Apply when
- Project scope includes this decision and context supports the intended outcome.

## Questions
- What player-visible outcome is at stake?
- What evidence supports this diagnosis?
- Which constraints or countervailing principles matter?

## Review criteria
- Tie advice to evidence or explicit assumptions.
- State tradeoffs, exceptions, and a small validation step.

## Check it in Spawn 7
- In a Spawn world the spec is `design.md` and `memory/game/`: check each claim there against a `play` check(); a rule the files and the design disagree on is a finding.
- A handoff between hands names files and fields (the property, its schema field), not intentions.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
