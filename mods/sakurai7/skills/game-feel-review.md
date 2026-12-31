---
description: Review controls, timing, action response, hit feedback, and sensory coordination. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Controls feel unresponsive, actions lack weight, feedback is unclear, or sensory signals compete.

# Procedure
1. Identify intended action timing and player expectation.
2. Trace input acceptance, startup, active response, recovery, and feedback.
3. Inspect timing, location, magnitude, consistency, and cancellation/retry behavior.
4. Review visual/audio signals for masking, accessibility settings, and sensory intensity.
5. Recommend a bounded tuning experiment and comparison capture.

# Relevant principles
`communicate-through-feedback`, `readability-before-decoration`, `coordinate-audio-visual-priority`, `player-first`, `design-for-context`.

# Output
Action trace, observed mismatch, evidence, tradeoff, adjustment, and validation plan.

# Guardrails
Do not invent frame or decibel targets without project evidence. Respect user-adjustable accessibility options.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Trace a press: the `button` field `.pressed`, the step that answers it, and what that step writes (pose, `fx/emit`, a shader flash, `sound(...)`, a camera nudge on this device's eye).
- `play` the press, then `await look(name, .6)`: nine moments show the startup, the hit, the recovery. Read `sounds heard` in the same answer.
- Hitstop or shake is this device's own: a local camera or `time.scale` for one player never stops a shared room. Check that a pause of one does not freeze the others (`players: 2`).
- Only play shows feel: code alone is a likely cause, and the review says which you had.
- Records: `python3 mods/sakurai7/tools/find.py --skill game-feel-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
