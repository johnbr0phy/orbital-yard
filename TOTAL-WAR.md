# Total War

[Open Total War](https://johnbr0phy.github.io/orbital-yard/armada-total-war.html)

## The battle

This separate page starts all 23 production fleets in one free-for-all. Each fleet
starts with 600 individual ships: 420 fighters, 144 frigates, and 36 capitals. The
initial population is 13,800. There are no alliances and no camera-dependent combat.
Every living ship keeps moving and fighting until destroyed. The original battle
pages keep their existing model and controls.

Fleet positions form 23 deep wedges around a shared battlefield. Neighboring fleets
engage immediately, with fighters making gun passes and heavier ships holding firing
lines. Capitals carry long-range artillery. The weapon set includes pulse fire,
beams, cannon, and artillery, with fleet-specific primary weapons. Shots lead their
individual targets. Damage arrives after travel time and can miss a moving target.

Main engines push along the hull and spool up over time. Turning changes orientation
without instantly redirecting velocity. Reverse and side jets are weaker than main
thrust, and capitals have slower angular acceleration. Collision work uses bounded
coarse avoidance and separation. It does not run the older battle's full hull-contact
model for every ship.

## Controls

| Control | Result |
| --- | --- |
| New war | Restarts all 23 fleets at 600 ships each, using a new seed. |
| Action | Follows nearby exchanges and holds briefly on a capital as it breaks apart. |
| Overview | Shows the whole battlefield. |
| Fleets | Opens standings; choose a faction to follow its fighting. |
| Pause / Resume | Stops or resumes the simulation and sound. |
| Sound off / on | Explicitly starts or mutes the existing spatial combat mix. |
| W / A / S / D | Takes manual control and flies forward, left, backward, or right. |
| Q / E | Flies down or up. |
| Shift | Boosts flight speed while held. |
| Drag | Orbits the camera. |
| Pinch or scroll | Changes the camera distance. |

Keyboard flight keeps the current viewpoint and stops automatic camera tracking.
Choose Action, Overview, or a fleet to resume automatic viewing. With reduced motion
enabled, Action stays on the exchange during a capital breakup.

Canvas taps do not open a menu or unmute sound. Mobile controls use a compact two-row
dock, 44-pixel tap targets, safe-area spacing, and a bounded fleet dialog. Returning
from a hidden tab preserves explicit pause and sound choices. There is no music.

## How the model limits work

### Simulation

`armada-total-war-worker.js` owns the battle at a target 20 Hz. Positions, velocities,
attitudes, health, faction IDs, classes, and targets live in typed arrays. A linked
spatial grid replaces all-pairs targeting and avoidance. Ships stagger decisions:
up to 72 target candidates on one eighth of ships per step and 16 avoidance
candidates on one quarter. A bounded faction-centroid fallback finds an individual
enemy when local cells are empty. Grid insertion rotates to avoid faction-order bias.

This is a different combat model, designed for the population. All 13,800 entities
remain simulated. Camera position and graphics quality never enter the simulation.
A fixed-capacity impact queue handles real damage separately from display effects.
If that queue fills, new shots wait instead of silently losing their damage.

Each snapshot contains 16 floats per ship, totaling 883,200 bytes. The worker lends
one transferable buffer at a time. The controller copies into two persistent arrays
and immediately returns that buffer, then interpolates between snapshots. Reset
generations reject stale data. Hidden tabs pause without accumulating catch-up steps.

### Rendering

The asset pack contains 69 real hulls from the existing ship generator, one per
fleet and combat class. The models share GPU geometry through instancing. Each model
contains 116 to 597 triangles. The whole pack has 29,736 triangles and is 665,059 bytes
of JSON, about 171 KB gzipped. Ships use a readable class scale for this mode.

The renderer checks the view once per frame. Large visible hulls get geometry, with
capitals and frigates considered before fighters. Remaining visible ships become
small colored points. Objects outside the camera stop drawing but keep fighting.
The model's true bounding radius protects unusually tall or wide hulls from clipping.
Only active buffer prefixes upload to the GPU.

| Graphics tier | Detailed hull cap | Laser cap | Explosion cap | Maximum pixel ratio |
| --- | ---: | ---: | ---: | ---: |
| Low | 600 | 650 | 80 | 0.70 |
| Balanced | 1,400 | 1,200 | 150 | 1.00 |
| High | 2,600 | 2,200 | 240 | 1.25 |

Capital losses have two magazine ruptures. Faction-colored fragments carry the
hull's momentum through the blast. Each explosion uses at most seven sprites.
The Canvas map marks the drifting wreck with an expanding faction-colored ring.
Laser ribbons and sprite effects are batched.
Sustained low FPS lowers detail, effect budgets, and resolution. Recovery requires
sustained headroom and a cooldown. None of these changes reduces the population.

The worker emits at most three shot effects per faction and 48 deaths per snapshot.
This keeps presentation traffic bounded. Dropping a display effect does not cancel
its combat damage. The scene therefore shows representative fire rather than one
separate rendered effect for every shot in the simulation.

WebGL2 provides the 3D view. A device without WebGL2 gets a clearly labeled Canvas
map of the same complete simulation. The fallback does not claim to be the 3D view.

### Sound

This page reuses the current ElevenLabs sample library and spatial audio runtime.
It selects at most eight nearby engines and eight relevant events per snapshot.
Only nearby factions request sample preparation. Audio voices and the sample cache
remain bounded. The Sound button is the only control that starts audio.

## Measurements and verification

The reproducible CPU benchmark is [bench/total-war-cpu.json](bench/total-war-cpu.json).
It uses Node v24.22.3 on an AMD EPYC 9V74 80-Core Processor. Both scenarios keep all 13,800 ships
alive throughout the measurement by raising health. There are 300 measured steps
per scenario after warm-up, spanning 17 simulated seconds including warm-up.

| Full-population scenario | Median simulation step | 95th percentile | Maximum | Snapshot packing, 95th percentile |
| --- | ---: | ---: | ---: | ---: |
| Opening formations | 7.57 ms | 9.61 ms | 16.34 ms | 0.20 ms |
| Dense contact | 8.43 ms | 9.89 ms | 21.97 ms | 0.19 ms |

Peak candidate checks stayed within 124,200 for targeting and 55,200 for avoidance
per simulation step. Neither benchmark encountered damage-queue backpressure.
These are CPU measurements on the test host. They are not GPU FPS or phone FPS.

A separate two-minute natural battle ended with 834 survivors, 293,203 shots, and
all 23 factions still represented. It produced no non-finite or out-of-bounds ships
and no damage-queue backpressure.

The 23 automated tests cover population and classes, every faction participating,
determinism, delayed enemy damage, sparse and dense search limits, thrust and turn
limits, worker pause/reset behavior, model integrity, matrix math, render caps,
audio selection, and quality recovery at very low FPS. All passed. The three custom
shader programs also compiled and linked in Mesa OpenGL ES 3.2 with GLSL300 wrappers.

Browser checks exercised the real worker through the desktop page and a 390-pixel
mobile viewport: restart, exact 600-per-fleet counts, pause, camera mode controls,
fleet selection, dialog close, and canvas taps without popups. The mobile body had
no horizontal overflow. The test browser lacked WebGL2, so those interactive checks
used the labeled map fallback. Full 3D performance on a physical phone remains
unmeasured. Shader compilation and CPU timings do not substitute for that check.

## Development

Serve this directory over HTTP. Workers and module imports need HTTP rather than
opening the HTML directly from disk.

```sh
node --test tests/total-war/*.test.cjs tests/total-war/*.test.mjs
node scripts/bench-total-war.cjs
node scripts/build-total-war-models.cjs
```

The asset builder uses the existing forge to produce the shared hull pack. Rebuild
only when the authored fleet geometry changes. The Total War page has no build step,
no new package dependency, no external CDN import, and no runtime service key.
