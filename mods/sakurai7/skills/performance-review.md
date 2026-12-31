---
description: Review runtime constraints, content budgets, profiling evidence, and optimization tradeoffs. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Frame-time, memory, load time, rendering, audio, or asset-budget concerns are reported.

# Procedure
1. Identify target hardware, build configuration, workload, and measured symptom.
2. Request or inspect profiler evidence before attributing cause.
3. Rank bottlenecks by player impact and measurement confidence.
4. Load only matching `technical`, `graphics`, `effects`, or `audio` candidates.
5. Propose one measurable change and re-profile representative scenes.

# Output
Measurement context, bottleneck evidence, proposed optimization, quality tradeoff, and before/after result.

# Guardrails
Do not recommend speculative micro-optimization or source-note numeric thresholds without measurement.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The bar is 60 fps on an ordinary phone. Measure with `spawn player f3 <player>` (where a slow frame's time goes) and `spawn here` (how it runs for real players), never by guess.
- Usual causes: a loop over every thing each step, a mesh made for every distinct value it reads, a heavy fragment on every pixel, many lights or emitters.
- Never a graphics menu or device check (a Spawn line): the engine scales the picture through `detail`, and a file's `detailRange` says what goes first.
- Records: `python3 mods/sakurai7/tools/find.py --skill performance-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
