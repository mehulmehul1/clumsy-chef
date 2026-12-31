---
description: Review public-facing descriptions, trailers, demos, and promotion for clarity and product accuracy. (Sakurai Skills for Spawn 7, from notes on Masahiro Sakurai's public videos.)
---


# Use when
Preparing a trailer, store page, demo, announcement, or evaluating audience-facing presentation.

# Procedure
1. Identify intended audience, channel, current product state, and communication goal.
2. Check that footage and claims represent available or clearly labeled planned features.
3. Review opening clarity, gameplay visibility, pacing, and evidence for each claim.
4. Load relevant `marketing` candidates and any presentation principles for the task.
5. Provide concrete edits and a product-truth verification checklist.

# Output
Audience/message, claim audit, strengths, unclear/mismatched material, proposed edit, verification owner.

# Guardrails
Do not infer market performance from the source notes or present an edited slice as unaltered gameplay.

# In Spawn 7
Read `sakurai7#sakurai` first: its evidence table and the platform lines no principle overrides.
- The store face is `world.config.yaml`: name, description, cover. `look` with `reference` holds the cover beside real play and reads how they differ.
- A trailer is real play filmed: `ssh gpu 'spawn-film "$SPAWN_WORLD_URL" 20 film.mp4'`. A set no player reaches is not the game.
- `spawn here` shows release, likes and reviews: what players already say.
- Records: `python3 mods/sakurai7/tools/find.py --skill marketing-presentation-review <the problem in words>`, then `--show <id>`. Each record ends with its own *Check it in Spawn 7*.
