---
id: make-onboarding-legible
title: "Teach through understandable early experiences"
source_file: C-planning-design.md
---

# Teach through understandable early experiences

## Summary
Introduce rules and controls at a pace that supports comprehension without unnecessary interruption.

## SOURCE
Concept and UI materials discuss lowering entry barriers and non-verbal communication. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Test first-use comprehension; allow replay, skip, or reference where useful.

## AGENT
Experienced audiences may prefer optional or compact onboarding.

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
- `play` as a new player: `players: 2` gives one who is new there; record what the first `look` shows before any press, and how many seconds until the first act lands (`clock.now`).
- Spawn has no loading screen or splash before play: the first minute starts where `you.yml`'s `at` stands and faces, so look from exactly there.
- Check the teaching on `glass: 'phone'` too: a hint naming a key is wrong on glass; a button's `.label` says what to press here.
- No graphics/quality menu or device check in a Spawn game: the engine scales the picture by `detail`; options the game keeps are its own rules, few.
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
