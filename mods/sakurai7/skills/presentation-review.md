---
description: Review presentation across graphics, motion, effects, sound, and public-facing material. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Presentation obscures gameplay, lacks impact, conflicts across disciplines, or public material needs review.

# Procedure
1. Identify the gameplay information and emotion presentation should support.
2. Review representative camera, display, audio, and concurrent-event conditions.
3. Check visibility, timing, scale, masking, mix priority, and adjustable settings.
4. For publicity, verify footage and claims against the current product state.
5. Recommend targeted changes and a before/after evaluation.

# Relevant principles
`readability-before-decoration`, `communicate-through-feedback`, `coordinate-audio-visual-priority`, `promote-the-real-product`, `design-for-context`.

# Output
Context, evidence, strengths, presentation risks, tradeoffs, proposed adjustment, verification.

# Guardrails
Do not prescribe stylistic uniformity or make unsupported claims about audience response or source fidelity.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Run the graphics, animation, camera and audio checks above together on one moment. The `look(name, .6)` of a hit and its `sounds heard` are one piece of evidence.
- Desk and phone both. On a phone the same moment is 390 px wide.
- Records: `python3 mods/sakurai7/tools/find.py --skill presentation-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
