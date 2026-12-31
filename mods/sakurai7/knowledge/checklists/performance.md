# Performance checklist
- What target device, build, workload, and metric define the problem?
- Is a profile available from a representative scene?
- Which bottleneck is measured rather than assumed?
- What visual, audio, or gameplay tradeoff will an optimization create?
- Was the same scenario re-profiled after the change?

## In Spawn 7
- Evidence comes from the game as it runs: `look` (desk and `glass: 'phone'`), `look(name, seconds)` for motion, `play` with check() for rules, `sounds heard` for audio, `spawn player f3 <player>` for frame time.
- The router `sakurai7#sakurai` lists where each kind of evidence lives and the platform lines no item here overrides.
- Target: 60 fps on an ordinary phone. Profile with `spawn player f3 <player>` on a real player and `spawn here` (how it runs); never answer with a quality menu, the engine scales the picture by `detail`.
