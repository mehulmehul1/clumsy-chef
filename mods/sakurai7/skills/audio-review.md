---
description: Review game audio hierarchy, feedback, music pacing, ambience, and implementation constraints. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Audio cues mask one another, lack gameplay clarity, feel mismatched, or audio behavior needs specification.

# Procedure
1. Identify player-critical events, expected emotional role, platform, and mix context.
2. Inspect cue timing, priority, repetition, masking, transitions, ambience, and settings.
3. Tie code findings to behavior cautiously; sound quality requires listening to representative builds.
4. Load relevant `audio`, `gameplay`, and `effects` candidates.
5. Propose listening checks with captions/accessibility and player volume controls considered.

# Output
Listening context, evidence, hierarchy issue, tradeoff, mix/asset/system change, and verification.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Sound is lib/sound: `sound(name, where, how)` and `sound/source` things. Store sounds are `cdn/sfx-...mp3` and music is `cdn/music-...-loop.mp3`.
- Every `play` answer lists `sounds heard`: press each act once and list the acts that make no sound.
- The mix: a loop's `gain` against act sounds, distance falloff in a place. For timing, film real play with sound on the GPU machine (`spawn-film`) and listen to it.
- Records: `python3 mods/sakurai7/tools/find.py --skill audio-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
