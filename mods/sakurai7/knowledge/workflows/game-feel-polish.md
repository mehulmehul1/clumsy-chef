# Game-feel polish
1. Capture target build, device, action, expected behavior, and actual observation.
2. Trace input, response timing, animation, collision, VFX, audio, camera, and recovery.
3. Identify the single strongest evidenced mismatch; do not infer feel from code alone.
4. Change one bounded variable or signal where practical.
5. Compare under the same conditions and check accessibility and regression impacts.

## In Spawn 7
- Evidence comes from the game as it runs: `look` (desk and `glass: 'phone'`), `look(name, seconds)` for motion, `play` with check() for rules, `sounds heard` for audio, `spawn player f3 <player>` for frame time.
- The router `sakurai7#sakurai` lists where each kind of evidence lives and the platform lines no item here overrides.
- Step 5 is a pair of plays: the same `hand` presses and `look(name, .6)` before and after the one change.
