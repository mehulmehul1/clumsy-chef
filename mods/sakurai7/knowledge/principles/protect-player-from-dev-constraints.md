---
id: protect-player-from-dev-constraints
title: "Keep development constraints out of the experience"
source_file: A-work-attitude.md
---

# Keep development constraints out of the experience

## Summary
Where feasible, solve production limitations in implementation rather than transferring avoidable friction to players.

## SOURCE
The source material discusses protecting the player perspective from development-side convenience. This is a thematic attribution to supplied intermediate material, not a verified quotation or timestamp. See [preserved source](the original repository's sources/raw (not shipped: see CREDITS.md)).

## GENERALIZED
Translate internal constraints into clear, low-friction player-facing behavior.

## AGENT
Some constraints must be communicated honestly, including network, accessibility, safety, and platform limits.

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
- Spawn holds 60 fps on phones as the bar: `spawn player f3 <player>` says where a slow frame's time goes; `spawn here` shows how the game runs for real players.
- Count what runs per step: a loop over all things each step, a mesh rebuilt per value, a shader on every pixel; the fix is fewer things or cheaper ones, never a quality menu (the engine scales the picture, `detail`).
- Write what you saw as AGENT, with the look or play that showed it; this record is SOURCE/GENERALIZED only.
