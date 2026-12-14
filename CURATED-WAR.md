# Curated War release

This update covers the eight requested areas in Tribute New, with the shared
battle changes integrated in its Three port.

## Eight changes

1. **Cities.** Cities now follow connected street plans with a transit corridor,
   park parcels, industrial districts and several centres of taller buildings.
   Low buildings include courtyard blocks, paired apartment slabs and broad
   civic halls. Towers have podiums and distinct roofs. Building groups stay
   complete as detail changes with distance. Shared footprints keep the terrain,
   buildings and city collision checks aligned.

2. **More speed.** The global pace factor is 1.65, with additional class scaling
   that lifts escorts and capitals more than interceptors. Acceleration, engine
   allocation, damage, turning and braking still affect the speed a hull can
   attain. A large ship takes time to redirect its momentum.

3. **Independent body rotation and drift.** Hull attitude now rotates around the
   ship's own centre, separately from its velocity. Ships can roll, flip, point
   across their course, and fire while drifting. Mounts, firing arcs, cameras,
   hull rendering and collision bounds share that attitude. Thrusters redirect
   velocity over time. Replay preserves the same body orientation.

4. **Mixed weapons and rear artillery.** All 23 fleets have class-based loadouts
   that retain their signature primary weapons. Suitable ships add independent
   secondary weapons, including torpedoes, missiles, kinetic rounds, shells,
   biological ammunition, plasma and ion fire. Close defences use pulses, flak
   or spores. Selected capitals carry artillery with 3.6–5.2 km reach, a minimum
   firing distance and a separate reload cycle. They hold a rear station around
   72% of that range and require real sensor contacts. Artillery projectiles
   travel through the scene and can strike intervening wreckage. Small craft
   receive suitable payloads, not capital siege guns; the First Ones retain
   their separate ancient discharges.

5. **Stronger explosions and varied breakup.** Deaths combine a larger initial
   blast, faction reactor colours, directed vents, ember streaks and a sequence
   of later magazine ruptures. Organic, crystal, reactor and magazine failures
   differ. Real hull fragments inherit the ship's physical velocity and receive
   breakup impulses suited to the hull. Existing flash, fragment and draw-buffer
   limits remain in place.

6. **Battle sound and music.** Native Tribute New now rotates three opening
   themes and selects later movements as the fighting changes. Music has a
   separate control in Options. Ordnance and failure modes have distinct sound
   profiles. Engines and ambience stay dry, capital rumble and hall levels are
   lower, and close blasts use a shorter dip. Speakers mode uses equal-power
   panning throughout. Effects muting includes wet returns, and recorded
   variants avoid immediately repeating a take. See
   [SOUND-DESIGN-NEW.md](SOUND-DESIGN-NEW.md).

7. **Physical ship collisions.** Collision checks use oriented hull envelopes,
   continuous translation and bounded rotational sweeps. A turning tip can make
   contact even when the beginning and ending poses are clear. Contact impulses
   preserve tangential momentum; bounded solver passes separate overlapping
   hulls. These are conservative whole-hull boxes, rather than triangle-level
   collision meshes for every opening and appendage.

8. **A simpler Curate War interface.** The page opens at **Curate War** before
   building a battle. The default battle HUD is quieter, with one primary
   Curate War action, Pause, Sound and Options. Secondary controls and battle
   details are available through Options. The first-run fleet setting is
   **600 per side** before faction scaling. Choices are **50, 100, 150, 200, 300, 450 and 600**, and an
   explicit choice is remembered. A shared battle keeps its own size for replays
   and rematches. The next new war uses your chosen size or the session’s `?size=` override.

## Flight controls added in this release

| Control | Behaviour |
|---|---|
| Q / E | Roll around the ship's own forward axis |
| Hold Z | Cut directional thrust and retain velocity while rotating or firing |
| Release Z | Let thrust redirect momentum toward the current bow |
| X | Brake |

W/S adjusts throttle. A/D or the left/right arrows controls yaw; the up/down
arrows controls pitch. Full rotations remain usable through vertical and inverted
attitudes. [INERTIAL-FLIGHT.md](INERTIAL-FLIGHT.md) documents the movement and
collision model in more detail.

## Verification and evidence

**Validation complete: 433 unique regression checks passed across the integration
campaign and final focused reruns.** The results are:

| Coverage | Final result |
|---|---:|
| Final integration pass, excluding the separate groups below | 414 passed |
| Its remaining 85-second story determinism check, rerun after the event-timing fix | 1 passed |
| Relief-motion and Tyranid fixtures, preserving arrival and firing requirements | 7 passed |
| Ship-variety campaign, with the ship-forge source confirmed unchanged | 9 passed |
| New native and Three event-cadence regressions | 2 passed |

The determinism failure exposed duel, cloak and arrival observations running only
after rendered frames. They now run on simulation ticks in both engines. The
original complete-story equality assertion passes unchanged. The final broadcast
suite also passed 9/9 checks, including the two new cadence checks. Replay, audio
and momentum work retain their existing frame cadence.

The complete regression command is:

```sh
node --test --test-concurrency=2 tests/tribute-new/*.test.cjs \
  tests/tribute-new/model-review/*.test.cjs \
  tests/three/*.test.cjs tests/three/*.test.mjs
```

Both runtime sources parse, native/Three integration was independently reviewed,
and `git diff --check` is clean. Release and deployment status is tracked in
[pull request 26](https://github.com/johnbr0phy/orbital-yard/pull/26).

Focused regression coverage exercises the real weapon, movement, contact,
collision and replay entry points. New arsenal tests cover the 23 loadouts,
independent firing cycles, artillery range and flight time, crossing-target
tracking, swept torpedo hits, wreck interception, close defence categories and
fixed budgets. Three effects tests verify the distinct projectile shapes,
delayed moving ruptures and bounded buffers. UI tests exercise the actual
curator choices, first-run state, pause/resume, sound restoration and keyboard
handling.

Browser checks cover a UI-only fixture. The available Cloud browser does not
provide WebGL2. The actual procedural city shaders were rendered separately
through offscreen EGL. A complete live browser GPU rendering of the battle has
not been verified in this environment.

A real 24-second native Rust WebAudio `OfflineAudioContext` comparison measured
the revised fallback at **-1.41 dBTP, -11.3 LUFS and zero clipped samples**. The
baseline measured **-0.30 dBTP, -8.4 LUFS and zero clipped samples**, with music
forced off in both. This did not exercise the AudioWorklet limiter and is not
the historical 90-second war or a listening verdict. [AUDIO.md](AUDIO.md)
separates this evidence from the preserved historical tables.
