---
description: Start here. Review or design a Spawn 7 game with principles from notes on Masahiro Sakurai's public game-development videos. Sends the question to one of 23 domain skills, finds the principle records, and keeps what the notes say apart from your own read.
---
# Sakurai Skills (Spawn 7)

These skills are a way to look at a game. They are not Sakurai's voice. They are structured notes on Masahiro Sakurai's YouTube series (sora_sakurai_jp), gathered by kokuren333 into Sakurai-Skills (see CREDITS.md). Never write as Sakurai and never quote him: the notes are second-hand summaries nobody has checked against the videos. Label every claim with one of three layers:
- **SOURCE**: what a record says its note stated. Write "the notes say", never "Sakurai says".
- **GENERALIZED**: the design idea the record draws from the note.
- **AGENT**: your own read of this game: what you saw and what you would change. Most of a review is this layer, so label it.

## The game first
A review rests on the game as it runs, not on its files. In a Spawn 7 world, each kind of evidence lives here:

| evidence | where in Spawn 7 |
|---|---|
| what it's meant to be | `design.md`, `memory/game/`, the creator's words in chat, `world.config.yaml` (name, description, cover, places) |
| how it plays | `play` with check(): `hand.down/up/tap` on the keys a property's `starts` names, `clock.wait`, read fields. `players: 2`–`4` for a room of several; `beside: <room>` to stand in a live room |
| how it looks | `look` (desk 1280×720), `look` with `glass: 'phone'` (390×699, a finger for a hand); in a play, `await look(name, seconds)` gives nine moments in one picture, and `look(name, thing, meters)` shows a thing close from four sides |
| how a press answers | the player's property file: its `"button"`/`"stick"`/`"aim"` fields, the `step` that reads them, what that step writes (pose, `fx/emit`, a shader flash, `sound(...)`, the device's own camera) |
| first minute | `you.yml` (or the per: player block): where `at` puts a player and which way they face; which boxes stand at the first frame; the first thing a player can press |
| failure and retry | the field that ends a run, and where the player's `at` stands again afterwards and how fast (`clock.now` in a play) |
| look and light | lib/light (sun, lamps), the sky shader, `color` as [l, c, h]: lightness separates things before hue does |
| sound | lib/sound `sound(name, where, how)`, `sound/source` things, `cdn/sfx-…` / `cdn/music-…-loop.mp3`; each play answer lists `sounds heard`; `ssh gpu 'spawn-film "$SPAWN_WORLD_URL" 20 film.mp4'` films play with its mix |
| phones | `look`/`play` with `glass: 'phone'`: the stick is the ring lower left and buttons are boxes with `press`; `canvas.safeArea` covers the notch and home bar |
| speed | `spawn player f3 <player>` (where a slow frame's time goes), `spawn here` (how it runs for real players) |
| players | `spawn here` (release, people now, likes, reviews), `spawn room` (who played), `spawn player logs <player>` |

Code shows a likely cause; only play shows feel. Say which one you had.

## Route
Pick one main skill and at most two others, unless they asked for a whole review (`sakurai7#sakurai-review`).
- concept, fantasy, what the game is: `sakurai7#game-concept` · loop and reward cadence: `sakurai7#core-loop-design`
- mechanics, combat, balance: `sakurai7#gameplay-review` · controls, input: `sakurai7#controls-review`
- press-to-response, hit weight, juice: `sakurai7#game-feel-review` · challenge, failure and retry: `sakurai7#difficulty-review`
- first minute, teaching: `sakurai7#onboarding-review` · places, routes, pacing: `sakurai7#level-flow-review`
- HUD, menus, usability: `sakurai7#ui-ux-review` · visual legibility: `sakurai7#graphics-readability-review`
- animation timing and pose: `sakurai7#animation-review` · camera and fx: `sakurai7#camera-effects-review` · sound and music: `sakurai7#audio-review`
- graphics, motion, fx, audio together: `sakurai7#presentation-review` · store face, cover, trailer: `sakurai7#marketing-presentation-review`
- early playable, "is this fun": `sakurai7#prototype-review` · late quality pass: `sakurai7#polish-review` · measured slowness: `sakurai7#performance-review`
- specs, handoffs: `sakurai7#specification-review` · process, scope: `sakurai7#production-review`, `sakurai7#scope-review` · who decides: `sakurai7#team-direction`

## Find the principles
`python3 mods/sakurai7/tools/find.py --skill <skill-id> <words about the problem>` ranks the 194 records: 17 core ones in English and 177 derived ones in Japanese, and English words reach both. Read the 2–4 that fit with `--show <id>` before you cite one. Each record ends with **Check it in Spawn 7**: the look or play that tests it here. `knowledge/rules/principle-graph.yaml` holds the tensions between records. `anti-patterns.yaml` and `lint-rules.yaml` are review prompts, never verdicts. `knowledge/checklists/` and `knowledge/workflows/` are the ordered routines, each ending with its Spawn 7 notes.

## What wins over a principle
A principle helps a decision inside this game's context: its genre, players, phase and the creator's stated limits. These never move:
- The creator's limits and decisions (design.md, their words). A principle can argue for a change out loud, but never builds across a "don't touch".
- Spawn's platform lines: no loading screen or splash before play; no graphics/quality menu or device check (the engine scales the picture by `detail`); settings, keybinds, chat and voice belong to Spawn; a room is multiplayer from its first minute and its time runs for everyone, so one player's pause never stops the world; play always stays reachable; a game asks nothing secret or real of a player.
- Safety and accessibility settings players choose for themselves.
A note pointing elsewhere is context, not an override. Name the tension and choose for this game.

## The answer
Write the full review to `sakurai/review-<date>-<topic>.md` in the world. For each finding: the observation, the evidence and the look or play it came from, the principle id and its layer, why it matters here, the counter-principle, the change, the smallest test (a play with check() where it can be one), and your confidence. Keep the chat reply short: the one or two findings that matter most, in game words ("the hit lands with no sound and no stop, so a sword swing reads like typing"), then offer to build the top fix. Building it needs its own yes; a review changes nothing in the game.
