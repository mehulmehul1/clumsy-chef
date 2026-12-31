---
description: Review interface clarity, navigation friction, player control, and onboarding. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Reviewing menus, HUD, settings, text, tutorials, prompts, or accessibility-related interaction.

# Procedure
1. Identify player task, frequency, context, and input method.
2. Trace the shortest successful path and identify confusion or repeated work.
3. Check focus, feedback, terminology, error recovery, skip/pause, remapping, and text pace as applicable.
4. Distinguish purposeful pacing from avoidable friction.
5. Suggest a small usability test with the intended audience.

# Relevant principles
`reduce-unnecessary-friction`, `protect-player-from-dev-constraints`, `make-onboarding-legible`, `player-first`, `design-for-context`.

# Output
Task path, evidence, comprehension/friction findings, exceptions, suggested adjustment, and verification.

# Guardrails
Consider genre, localization, input, accessibility, and platform constraints.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- HUD and menus are boxes (`style`, `text`, `press`). Read each box's style, then `look` desk and `glass: 'phone'`.
- On a phone: thumb boxes 48 px or more, text that reads at 390 px wide, nothing under the notch or the home bar (`canvas.safeArea`), and the HUD clear of the thumbs' corners.
- `play` each menu with `hand.click` or `hand.finger`: can you get out of every screen? Play must stay reachable.
- Records: `python3 mods/sakurai7/tools/find.py --skill ui-ux-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
