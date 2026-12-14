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

## Sound comparison

[Hear the same battle in two mixes](sound.html). The MP3s come from 42 seconds of the actual game audio graph. Both use seed 77, 50 ships on each side, the Action camera, a 390 × 844 touch viewport, and Low graphics quality. Original uses the December 14 build at `d032a34`. Phone speaker uses the revised default touch mix. Start with low media volume. Neither file is loudness-normalized.

Capture with the current scripts for both versions, passing an extracted original checkout to the first command. Chromium and Playwright are required. Set `CHROMIUM_PATH` to use a system browser.

```sh
node scripts/capture-audio.cjs --scene 11 --dir /tmp/oy-before --opts '{"meters":true}' --out /tmp/original.wav
node scripts/capture-audio.cjs --scene 11 --opts '{"meters":true}' --out /tmp/phone.wav
ffmpeg -i /tmp/original.wav -c:a libmp3lame -b:a 160k original.mp3
ffmpeg -i /tmp/phone.wav -c:a libmp3lame -b:a 160k phone.mp3
```

The blind sound review compared the first redesign to the original in three unlabeled segments at equal RMS, using mono audio with a 230 Hz to 9.2 kHz bandpass. The reviewer analysed waveforms and frequency content. The first redesign had stronger continuity in the opening and chase. The original had two clearer accents in the finale. The last pass made crowded volleys quieter and brought the pressure wave forward in the mix. The first of those accents rose from 1.9 to 3.5 dB over the preceding 200 ms, the second from −0.7 to 1.6 dB. The original's corresponding jumps were 11.1 and 6.2 dB. Exact results vary with browser and sample loading.
