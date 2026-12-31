---
id: player-agency-and-tradeoffs
title: "Make meaningful choices carry legible tradeoffs"
source_file: B-game-essence.md
---

# Make meaningful choices carry legible tradeoffs

## Summary
Give players decisions whose alternatives have understandable advantages and costs.

## SOURCE
Gameplay material asks whether strong options contain weaknesses and players have active choices. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Review dominant strategies, risk/reward, and whether choices change situations.

## AGENT
Some experiences intentionally emphasize mastery, expression, or flow over explicit choice.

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
- `play` both sides of the choice with a check() each: what does each give, in fields you can read (score, hp, time)? A choice whose results are equal in the fields is no choice.
- `look` the moment of choosing: are both options visible and readable before the commit?
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
