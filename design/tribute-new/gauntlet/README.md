# Tribute New flight review

The [comparison page](index.html) shows real gameplay frames sampled from the same setup. The original is commit `2783028`. First pass captures reflect the initial camera, sky and hull changes. Third pass captures include the pursuit camera and more detailed planets. The later handoff after a fighter's destruction is easiest to see by replaying the battle at 38–41 seconds.

## Reproduce

Serve the repository root locally and run the capture from another shell with Playwright and Chromium installed.

```sh
python3 -m http.server 3000 --bind 127.0.0.1
```

```sh
node scripts/gauntlet-shots.cjs --port 3000 --out /tmp/tribute-review \
  --seed 77 --matchup 5,6 --size 50 --times 4,8,20,24,32,40 --width 960
```

For each comparison, use a separate output directory. The manifest records actual simulation times. Rendering is skipped between samples, so use normal gameplay or a continuous recording to judge frame rate, exposure changes, camera smoothness and sound. A capture cannot establish any of these on its own.

## Blind reviews

Following the [original prompt](https://github.com/mshumer/Claude-of-Duty/blob/main/prompt.md) and [the author's method](https://somethingbig.ai/gauntlet-loop), judges saw unlabeled, equal-sized frame sheets. The commercial references were official Steam videos. No commercial footage ships in this repository.

- [Homeworld 3](https://store.steampowered.com/app/1840080/) overview, 03:39–03:41 and 04:32–04:36, plus WarGames, 01:39–01:41. Reviewers preferred the reference for readable interactions, reflected light and foreground detail. The revised game beat the original in both environment and action comparisons.
- [Battlestar Galactica Deadlock](https://store.steampowered.com/app/544610/) battle trailer II, 01:27–01:30. The reference narrowly won for tracking a ranged exchange. The reviewer found Tribute more frenetic.
- During a late chase, an asteroid hid the surviving ship after the fighter died. Cutting to the survivor after the brief flash improved tracking in the next blind review. The reference still led on scale.

The judges compared visual presentation. The source trailers and in-game samples have different staging, camera paths and production budgets. Their rankings are subjective.
