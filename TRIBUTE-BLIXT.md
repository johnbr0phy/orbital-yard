# Orbital Yard · Tribute War · Blixt edition

Open `armada-war-tribute-blixt.html` for the new game. The original
`armada-war-tribute-new.html` and its shared components are unchanged.
The new page is an independent implementation inspired by Blixt's flight
footage. It uses the yard's existing WebGL 2 battle simulation and original
JavaScript for the new flight, scenery and multiplayer features.

## Run the game

With Node.js 20 or newer installed, run this in the game directory.

```sh
node tribute-server.mjs
```

Open [the game](http://localhost:3000/armada-war-tribute-blixt.html) in a
WebGL 2 browser with hardware acceleration. No package installation or build
step is required. The server defaults to all interfaces on port 3000. Use
`HOST=127.0.0.1 node tribute-server.mjs` for a loopback-only session on Unix.
Set `PORT` to change the listener. Static hosting also runs the game.

## Fly

- [Launch from Yavin 4](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-blixt.html?home=6)
  or [fly through Coruscant](https://johnbr0phy.github.io/orbital-yard/armada-war-tribute-blixt.html?home=5).
  The flight follows a squadron from the surface through the blockade and
  past the flagship to the main battle. Click or tap to unlock audio.
- **Homeworlds** opens the roster of 28 planets. Pick one and choose **Launch
  from surface** to start with the home fleet defending. Direct links accept
  `?home=0` through `?home=27`. Launches use seed 12 and a fleet budget of
  250 per side, or 150 on small touchscreens. The actual number depends on
  the selected fleets. Choose a size in Homeworlds or use `?home=6&size=100`
  on slower devices. The largest option is 600 per side. **Curate war**
  retains its separate settings.
- **Explore** or **J** opens the flight panel. Use **Browse homeworlds** and
  **Fly to orbit** to visit another planet without restarting the battle.
  **New battle here** replaces the current match. **Descend** follows a
  route to the local surface. **Launch** ascends to the local orbit.
- **Explore → Orbital battles** lists local engagements while the battle is
  live and Gaussian splats are enabled. Pick a sector and choose **Fly there**
  to follow a flight around the planet, sweep past the front and take over
  in free flight. The counts show surviving attackers, defenders and total
  losses at that front. **Watch battle** returns to the main fleet.
- **Free flight** or **Esc** leaves the guided flight. Drag to turn, use
  **WASD** to fly, **Q / E** to change altitude and **Shift** to accelerate.
  Pinch or scroll to move along the view direction. **Watch battle** returns
  to the live action camera. **U** toggles the interface.
- **Explore → Shape the sky** places a coloured cloud five radii ahead of
  the camera. Move or turn to place the next one. **Undo mine** removes your
  most recent cloud. Private edits persist in browser storage when available.
  **Gaussian splats** toggles the new effects. The original nebula pass
  remains available if a device cannot compile the new shaders.

## Fly together

Two people with access to the same Node server can use **Explore → Fly
together**. Join the same room name or copy a room link. **Meet nearest
pilot** positions the camera behind another participant. Room names are
shared invitations. Anyone who can access the server and knows a name can
join it. A private cloud preview still requires access to that environment.

The server relays camera positions and directions, and cloud edits, using
HTTP event streams and JSON posts. The stream updates at up to 10 Hz.
Each browser runs its own combat, controls and replay timeline. A room link
includes the initial battle configuration. Server rooms allow 16 pilots,
64 edits per pilot and 256 total. Edits expire on server restart or an hour
after the last pilot leaves. On a static host, room sharing is limited to
tabs in the same browser profile through BroadcastChannel.

## Rendering and tests

`tribute-splats.js` projects three oriented axes through the camera's
perspective Jacobian, sorts by eye depth with a radix sort and draws a
single batch of up to 32,768 ellipsoids. It accepts procedural data or
32-byte binary records through `TributeSplats.decodeSplat(buffer)`. The
game generates its scenery procedurally. Close terrain uses a separate
height field blended into the planetary shader as the camera climbs.
`tribute-surface.js` streams vegetation and draws city districts, moving
traffic, defensive fire and smoke. `tribute-clouds.js` integrates sunlight
through a moving 3D noise field at reduced resolution. `tribute-weather.js`
adds fine cloud splats, lightning, thunder and engine sounds. The lightning
also illuminates the aircraft and terrain. Reduced motion disables strikes.

`tribute-fronts.js` runs a smaller engagement simulation around the active
planet. Opposing patrols acquire targets, exchange fire, take hits and
receive replacements. Combat runs at six updates per simulation second
with smooth motion between updates. Long absences skip old volleys.
`tribute-patrol.js` draws six instanced hull designs. Small silhouettes
switch to oriented splats. The main fleets retain their own meshes, AI
and hit detection. `tribute-battlefx.js` adds splat effects to their live
exhaust, shots and impacts. Only the main fleets decide victory, participate
in replays and support boarding. The city dogfights in `tribute-raids.js`
and ground batteries are visual sequences tied to battle time.

The camera and the visual escort are independent of the fleet AI. The
fighter, flight paths, room transport and integration are in
`tribute-interceptor.js`, `tribute-flight.js`, `tribute-room.js` and
`tribute-voyage.js`. The atlas was rendered from the game's planet shaders.
Regenerate it with `node scripts/blixt-worlds.cjs`.

With Playwright and Chromium available, run the following from the repository
root. Set `CHROMIUM_PATH` if using a system Chromium executable. The browser flight tests and benchmark
require the server above. Set `TRIBUTE_URL` for a different address.

```sh
node tests/tribute-blixt/paths.cjs
node tests/tribute-blixt/fronts.cjs
node tests/tribute-blixt/splats.cjs
node tests/tribute-blixt/rooms.cjs
node tests/tribute-blixt/voyage.cjs
node tests/tribute-blixt/arrival.cjs
PHONE=1 node tests/tribute-blixt/arrival.cjs
node tests/tribute-blixt/ship-benchmark.cjs
```

The arrival test advances the real main battle at 30 fixed ticks per
second and samples the launch camera at set times. It counts hulls
submitted by the renderer before occlusion. At 17 seconds on Yavin 4 the
desktop test submitted 399 main-fleet ships, compared with 80 in the
previous 50-per-side release. A 390 × 844 touch viewport submitted 215.
These are frame samples, not real-time performance measurements.

The benchmark isolates 1,024 moving ships of six classes at 12 pixels
each in 1280 × 720 Chromium with SwiftShader. In a sample of seven draws,
eight Gaussians per hull took a median 206 ms through synchronized readback
with 49% silhouette overlap. The existing instanced hulls took 504 ms.
At 32 Gaussians the median rose to 976 ms with 56% overlap. Results vary
with hull complexity and machine load. This test uses software rendering
and excludes game logic. It cannot predict frame rates on a hardware GPU.
