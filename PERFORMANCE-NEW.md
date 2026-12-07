# Dense-battle performance pass

Profile: deterministic 600-slot Imperial/Tesla muster, all ships active, one second of real simulation in the headless harness. The baseline took ~5.55 seconds CPU, including ~2.11 seconds prediction and ~1.69 seconds contact solving. Profiling wrappers add overhead; these timings are comparative CPU measurements, not browser FPS.

Changes:
- Scalar separating-axis checks reject early instead of allocating fifteen vector arrays for every hull pair.
- Collision bases come directly from the rigid rotation matrix rather than three complete mount transforms.
- Collision broad-phase uses oriented hull world bounds instead of length-sized spheres; swept travel padding and two solver passes remain.
- Prediction checks spread across subsequent frames, with the initial safety check still immediate.
- Dense scenes select instanced 3D hulls earlier, with hysteresis to avoid rapid detail switching. No point sprites.

The first revised run took ~3.06 seconds CPU. Collision, swept hit, weapon, Optimus and scale tests pass. A 1,142-ship software-rendered Chromium check has no shader/runtime errors but still measures ~9 FPS during arrivals. No 60 FPS claim is made; native-browser performance must be assessed separately.

## Conventional 600-a-side battle

With Empire and Rebels, seed 1234 and 600 slots per side, this scenario generates 1,142 ships. On the headless harness, initial fleet spacing fell from 4.63–5.29 seconds to 0.17–0.18 seconds across two runs per build. Fleet spacing is one part of startup. Procedural ship construction still takes additional time.

The simulation now reuses sensor neighborhoods and hull transforms and uses sorted swept bounds to find nearby collision candidates. The native renderer also skips draw setup for ships awaiting arrival and runs its tone-mapping pass at scene resolution when FXAA is active.

For a repeatable combat CPU measurement, run the following command on each revision. It samples battle seconds 18 to 22 and reports actual live ships and CPU time per second of simulation. The browser benchmark below measures rendered frame times separately.

```sh
node scripts/sim-bench.cjs --size 600 --matchup 5,6 --seed 1234 --from 18 --to 22
```

## Benchmark a physical Android phone

Use Playwright 1.60 or later and a USB-connected phone with USB debugging enabled and Chrome open. Unlock the phone and accept its USB debugging prompt. Start this server from the repository root in one terminal.

```sh
python3 -m http.server 8791 --bind 127.0.0.1
```

In another terminal, forward Chrome's debugging connection and the test server. Keep the phone awake with the benchmark tab visible throughout the run. Include the phone model in the label.

```sh
adb forward --no-rebind tcp:9223 localabstract:chrome_devtools_remote
adb reverse --no-rebind tcp:8791 tcp:8791
node scripts/bench-tribute.cjs --cdp http://127.0.0.1:9223 \
  --url http://127.0.0.1:8791/armada-war-tribute-new.html \
  --sizes 1200 --from 38 --seconds 30 --seed 1234 \
  --label android-phone-model --out android-600v600.json
```

The benchmark opens a temporary tab at the device's viewport and runs the same wide, medium and close camera phases as desktop. The JSON records the actual ship count, browser user agent, renderer, viewport, pixel ratio, FPS and frame-time percentiles. Use the same seed, size, warm-up and camera duration when comparing devices. Afterward, remove the two forwards created for this run and stop the server.

```sh
adb forward --remove tcp:9223
adb reverse --remove tcp:8791
```
