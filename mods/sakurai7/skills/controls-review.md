---
description: Inspect input mapping, control response, timing, and accessibility in context. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Inputs feel inconsistent, controls are being specified, or remapping/input support is under review.

# Procedure
1. Identify device, platform, player skill assumptions, action intent, and evidence type.
2. Trace input acceptance, buffering, acceleration, cancellation, feedback, and recovery from source/build evidence.
3. Compare control naming and layout with player expectations; inspect remapping and alternate input needs.
4. Load matching `gameplay`, `specification`, or `game_design` principles from `python3 mods/sakurai7/tools/find.py`.
5. State what requires hands-on build verification and propose a focused test.

# Output
Input trace, evidence and limits, risk, tradeoff, proposed change, and validation.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- Input is fields on the player's thing: `"stick"`, `"button"`, `"aim"`, with keys in `starts`. Read them and their `.label`.
- `play` each key with `hand.down/up`, then `clock.wait(1/60)` and compare `t.at`: one frame, or several?
- Phone: `play` with `glass: 'phone'` and use `hand.finger(n)` on the ring (lower left) and the button boxes. Check thumb room, 48 px or more, and keep them clear of `canvas.safeArea`'s edges.
- Remapping, settings and pads are Spawn's. Propose `starts` and labels, never an in-game remap screen.
- Records: `python3 mods/sakurai7/tools/find.py --skill controls-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
