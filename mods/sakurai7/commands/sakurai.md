---
name: sakurai
description: Review this game with Sakurai Skills. "/sakurai" reviews the whole game; "/sakurai <area> [what]" reviews one area (feel, controls, onboarding, difficulty, ui, camera, audio, concept, loop, scope, polish, perf, trailer), e.g. "/sakurai feel the sword swing".
---

Load `sakurai7#sakurai`, then:

1. Read `design.md`, `memory/game/index.md` if it exists, `world.config.yaml`, and the creator's last asks: what the game is meant to be and every limit they set.
2. Route. With no area, load `sakurai7#sakurai-review` (the whole game, the 3–5 findings with the most impact). With an area, load its domain skill: `feel` → game-feel-review, `controls` → controls-review, `onboarding` → onboarding-review, `difficulty` → difficulty-review, `ui` → ui-ux-review, `camera` → camera-effects-review, `audio` → audio-review, `concept` → game-concept, `loop` → core-loop-design, `scope` → scope-review, `polish` → polish-review, `perf` → performance-review, `trailer` → marketing-presentation-review.
3. Gather the evidence the router's table names for that area, before writing anything:
   - `look` on desk and with `glass: 'phone'` from where a player begins.
   - `play` the moment in question: press its keys with `hand`, `await look(name, seconds)` for anything that moves, check() what the rules should prove, and read `sounds heard` and any lines that threw.
   - `players: 2` when the question involves a second player or a newcomer.
   - read the property files that answer the press.
   - `spawn here` for what real players say and how it runs; `spawn player f3 <player>` for perf.
   Note what you could not get (a real device, a webcam, a crowd).
4. `python3 mods/sakurai7/tools/find.py --skill <skill> <the problem in words>`, then `--show` each record you will cite and use its *Check it in Spawn 7*.
5. Write `sakurai/review-<YYYY-MM-DD>-<area>.md` with the domain skill's output sections. Tag every finding SOURCE / GENERALIZED / AGENT with its record id, and name the look or play behind each AGENT one.
6. Reply in chat with the top finding or two in plain game words, where the full review is, and an offer to build the first fix. Build nothing until they say yes.
