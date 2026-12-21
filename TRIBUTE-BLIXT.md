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

- **Launch from Yavin 4** follows a fighter from the coast to an orbital battle.
  [Direct launch](http://localhost:3000/armada-war-tribute-blixt.html?home=6)
  uses the same fleet deal each time. Audio requires a user gesture.
- **Homeworlds** opens the roster of 28 planets. Pick one and choose **Launch
  from surface** to start with the home fleet defending. Direct links accept
  `?home=0` through `?home=27`. The starting flights use seed 12 and 50 ships
  per side. **Curate war** keeps the game's custom fleets and size controls.
- **Explore** or **J** opens the flight panel. Use **Browse homeworlds** and
  **Fly to orbit** to visit another planet without restarting the battle.
  **New battle here** replaces the current match. **Descend** follows a
  route to the local surface. **Launch** ascends to the local orbit.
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
`tribute-surface.js` also streams nearby vegetation tiles. Cloud movement,
weather audio, nebula illumination, smoke and exhaust are handled by
`tribute-weather.js` and `tribute-battlefx.js`.

The camera and the visual escort are independent of the fleet AI. The
fighter, flight paths, room transport and integration are in
`tribute-interceptor.js`, `tribute-flight.js`, `tribute-room.js` and
`tribute-voyage.js`. The atlas was rendered from the game's planet shaders.
Regenerate it with `node scripts/blixt-worlds.cjs`.

With Playwright and Chromium available, run the following from the repository
root. Set `CHROMIUM_PATH` if using a system Chromium executable. The last
check requires the server above. Set `TRIBUTE_URL` for a different address.

```sh
node tests/tribute-blixt/paths.cjs
node tests/tribute-blixt/splats.cjs
node tests/tribute-blixt/rooms.cjs
node tests/tribute-blixt/voyage.cjs
```
