---
id: communicate-through-feedback
title: "Make action results readable through feedback"
source_file: D-specification.md
---

# Make action results readable through feedback

## Summary
Align visual, audio, motion, and interface feedback with action and consequence.

## SOURCE
Specification and feel materials describe response and feedback as parts of game feel. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Check timing, location, intensity, consistency, and competing signals.

## AGENT
Respect sensory accessibility settings and avoid overwhelming the play space.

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
- `play` the press: `hand.tap('Space', .1)` or the act's key, then `await look(name, .6)`: nine moments in one picture show whether a flash, pose, number or shake answers within the first frames.
- Read the answer list for `sounds heard`: an act with no sound there reads silent to a player.
- On `glass: 'phone'`, press the act's button box with `hand.finger(0)`: the thumb hides what is under it, so the answer must show beside or above it.
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
