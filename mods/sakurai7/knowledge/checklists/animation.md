# Animation checklist
- Does anticipation communicate action intent without delaying input unnecessarily?
- Do key poses and trajectories remain readable from the game camera?
- Does visible motion align with collision and gameplay state?
- Are transitions, interruption, and recovery consistent with control rules?
- Has the change been evaluated in build rather than only in a DCC preview?

## In Spawn 7
- Evidence comes from the game as it runs: `look` (desk and `glass: 'phone'`), `look(name, seconds)` for motion, `play` with check() for rules, `sounds heard` for audio, `spawn player f3 <player>` for frame time.
- The router `sakurai7#sakurai` lists where each kind of evidence lives and the platform lines no item here overrides.
