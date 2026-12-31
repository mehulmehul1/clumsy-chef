---
id: coordinate-audio-visual-priority
title: "Coordinate sensory channels by gameplay priority"
source_file: I-sound.md
---

# Coordinate sensory channels by gameplay priority

## Summary
Allocate prominence across sound, effects, animation, and UI according to gameplay importance.

## SOURCE
Sound and presentation materials describe prioritizing important events and avoiding masking. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Review concurrent events, mix hierarchy, captions, and adjustable settings.

## AGENT
Accessibility options and player preferences can override a default hierarchy.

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
- Every `play` answer lists `sounds heard`: run each act once and check each has its own; silence on a hit, a pickup or a loss is a finding.
- Sound is lib/sound: `sound(name, where, how)` in a place is heard by distance; check a loud loop's `gain` against the act sounds, and hear the mix in a `spawn gpu` film if timing matters.
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
