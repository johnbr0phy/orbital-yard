#!/usr/bin/env python3
"""Edit the original Sound WAVs and package the Tribute New sound bank.

Usage: python3 scripts/build-tribute-sounds.py /path/to/takes
Requires numpy, scipy, ffmpeg. All layers come from recordings. Rebuilding
is optional. The game ships the finished, locally playable bank.
"""
import base64
import json
import subprocess
import sys
from fractions import Fraction
from functools import lru_cache
from pathlib import Path

import numpy as np
from scipy import signal
from scipy.io import wavfile

source = Path(sys.argv[1])
output = Path(__file__).resolve().parents[1] / 'audio' / 'tribute-new.js'
rate = 32000
roles, loops, files = {}, {}, {}


def samples(seconds):
    return round(seconds * rate)


@lru_cache(None)
def read(name):
    sr, x = wavfile.read(source / (name + '.wav'))
    assert sr == 48000 and x.dtype == np.int16
    return signal.resample_poly(x.mean(axis=1) / 32768, 2, 3)


def cut(name, start, duration, speed=1, low=42, high=13000, reverse=False):
    """Window a take, change its playback rate and band-limit before mixing."""
    x = read(name)[samples(start):samples(start + duration)]
    if reverse:
        x = x[::-1]
    if speed != 1:
        ratio = Fraction(1 / speed).limit_denominator(200)
        x = signal.resample_poly(x, ratio.numerator, ratio.denominator)
    x = signal.sosfilt(signal.butter(2, [low, high], 'bandpass', fs=rate, output='sos'), x)
    return x / max(abs(x))


def mix(duration, *layers):
    """Each layer is a trimmed take, relative level and optional delay."""
    x = np.zeros(samples(duration))
    for sound, level, *offset in layers:
        start = samples(offset[0]) if offset else 0
        part = x[start:start + len(sound)]
        part += sound[:len(part)] * level
    return x


def save(role, x, rms=.17, fade=.04, attack=.001, loop=False):
    keys = roles.setdefault(role, [])
    key = role + '-' + str(len(keys) + 1)
    keys.append(key)
    x = x.copy()
    if loop:
        # Equal power overlap, then wrap padding on both sides for MP3 decoders.
        n = samples(fade)
        w = np.linspace(0, np.pi / 2, n)
        x[-n:] = x[-n:] * np.cos(w) + x[:n] * np.sin(w)
        x = x[n:]
        x = np.roll(x, len(x) // 2)
        loops[key] = [.108, .108 + len(x) / rate]
        x = np.pad(x, samples(.108), mode='wrap')
    else:
        n, m = samples(attack), min(samples(fade), len(x) // 2)
        x[:n] *= np.linspace(0, 1, n)
        x[-m:] *= np.linspace(1, 0, m) ** 2
    # Match strongest 60ms windows without flattening the quiet tails.
    frames = np.array_split(x, max(1, round(len(x) / samples(.06))))
    energy = max(np.mean(p ** 2) for p in frames) ** .5
    assert energy > .0001, role
    x *= min(.79 / np.max(abs(x)), rms / energy)
    subprocess.check_output([
        'ffmpeg', '-v', 'error', '-f', 'f32le', '-ar', str(rate), '-ac', '1',
        '-i', '-', '-c:a', 'libmp3lame', '-q:a', '2', '-y', str(source / (key + '.mp3'))
    ], input=x.astype('<f4').tobytes())
    # Use a seekable output so the encoder writes gapless timing metadata.
    files[key] = base64.b64encode((source / (key + '.mp3')).read_bytes()).decode()


# Console switches. Decode these first for the initial menu gesture.
for i, at in enumerate([.09, 1.55, 3.17, 4.617, 5.3]):
    name = ['click', 'click', 'open', 'tick', 'close'][i]
    save('ui-' + name, cut('ui', at, .14, [.79, .94, .92, 1, .83][i], 90, 8500), .085)
save('ui-confirm', mix(.24, (cut('ui', .09, .09, .83), .6),
                       (cut('ui', 3.17, .13, 1.16), 1, .045)), .11)

# Cutter, battery and projectile attacks. One premixed mono voice per shot.
light, pulse = [.09, 2.24, 4.34], [.1, .757, 1.276, 2.08, 2.716, 3.369]
hits, shields = [.19, 2.314, 4.33, 6.552], [.115, 2.75, 5.19]
slug = [1.491, 3, 4.51, 6.01, 7.51, 8.918]
for i, at in enumerate(pulse):
    bolt = cut('light', light[i % 3], .54, [.94, 1.05, 1][i % 3], 130, 7400)
    snap = cut('pulse', at, .27, [.76, .84, .8][i % 3], 180, 8400)
    body = cut('guns', slug[i], .26, [.85, .96, 1][i % 3], 48, 3100)
    edge = cut('coil', .425, .4, .85 + i * .045, 400, 8400)
    fire = cut('plasma', .042, .84, [.91, 1, 1.14][i % 3], 56, 8300)
    if i < 3:
        save('weapon-laser', mix(.33, (bolt, .9), (body, .81), (snap, .32)), .195, .105)
        save('weapon-laser-5', mix(.39, (fire, .86), (bolt, .66, .01), (body, .72)), .2, .14)
        save('weapon-laser-6', mix(.29, (snap, .7), (bolt, .66), (body, .84)), .19, .097)
        save('weapon-rail', mix(.43, (edge, .68), (body, .92),
                                (cut('heavy', [.032, 5.011, .032][i], .5, 1.19), .6)), .21, .17)
        save('weapon-plasma', mix(.58, (fire, 1), (body, .7), (snap, .21, .036)), .2, .195)
        save('weapon-organic', mix(.42, (cut('guns', [10.495, 12, 13.52][i], .46, .88), 1),
                                    (fire, .56), (body, .65)), .19, .125)
        save('weapon-arc', mix(.32, (cut('arc', [.071, .37, .74][i], .3, 1.15), .8),
                                (cut('guns', [15, 16.5, 15][i], .25), .64), (body, .85)), .17, .124)
        save('beam-attack', mix(.43, (cut('beam', .028, .5, .82 + i * .13, 130, 6700), .85),
                                 (body, .8), (bolt, .48)), .17, .18)
    save('weapon-pulse', mix(.245, (snap, .77), (body, 1), (fire, .33)), .18, .078)
    save('weapon-kinetic', mix(.235, (body, 1), (edge, .43),
                               (cut('impacts', hits[i % 4], .21, .7, 140, 3600), .31, .022)), .19, .092)

# Charge is stretched to the individual lock time at runtime. Separate the
# cannon release so it can only happen at the visual strike.
save('ion-charge', cut('ion', .38, 2.2), .2, .035, .18)
save('ion-fire', cut('ion', 2.58, 3.2), .25, .5)
save('intake', cut('ion', 1.56, 1, 1.5), .15, .06, .09)

for i in range(2):
    cannon = cut('heavy', [.031, 5.01][i], 1.43)
    flame = cut('launch', .03, 1.24, [.98, 1.15][i], 65, 8200)
    blast = cut('pops', [.26, 4.36][i], 1.08)
    plasma = cut('plasma', .042, .9, [.95, 1.12][i])
    piston = cut('guns', slug[i], .25, .78)
    save('launch-shell', mix(.56, (cannon, 1), (piston, .8)), .2, .22)
    save('launch-missile', mix(.8, (flame, 1), (piston, .6)), .18, .29)
    save('launch-torpedo', mix(1, (cannon, .75), (flame, 1, .026)), .205, .38)
    save('launch-ion', mix(.46, (cut('arc', .1 + i * .33, .52, .81), .6),
                             (plasma, .92), (piston, .55)), .18, .21)
    save('launch-flak', mix(.26, (piston, 1), (cut('coil', .15, .32, 1.5), .65),
                              (cut('impacts', hits[i], .18, 1.15), .45, .053)), .17, .081)
    save('artillery-shell', mix(1.25, (cannon, 1), (piston, .44)), .255, .42)
    save('artillery-rail', mix(1.06, (cannon, .9), (cut('coil', .425, .8, .79), 1)), .24, .41)
    save('artillery-pulse', mix(.94, (cannon, .8), (plasma, .8),
                                  (cut('pulse', pulse[i], .26, .71), .53)), .225, .31)
    save('explosion0', mix(.67, (blast, 1), (piston, .48)), .22, .18)
    save('explosion1', mix(1.28, (blast, 1), (cannon, .7, .032)), .23, .34)

for kind in ['plasma', 'pulse', 'rail']:
    roles['launch-' + kind] = roles['weapon-' + kind]
roles['launch-bio'] = roles['weapon-organic']
for kind, base in [('bio', 'bio'), ('plasma', 'plasma'), ('ion', 'ion'), ('torpedo', 'torpedo'), ('missile', 'missile')]:
    roles['artillery-' + kind] = roles['launch-' + base]

# Impact materials. Different contacts keep their own high-frequency tails.
for i, at in enumerate(hits):
    contact = cut('impacts', at, .33, .82 + i * .035, 90, 9100)
    thud = cut('guns', slug[i], .25, .7, 56, 1200)
    metal = cut('wreck', [.718, 1.52, 3.035, 5.61][i], .4, .69)
    save('hit-light', mix(.24, (contact, .86), (thud, .76)), .15, .077)
    save('hit-heavy', mix(.51, (metal, .75, .023), (thud, .66),
                          (cut('pops', [.26, 4.36][i % 2], .48, 1.05), .9)), .21, .155)
    save('debris', mix(.56, (metal, 1), (contact, .4, .045)), .155, .18, .004)
    save('sparks', cut('arc', 1.25 + i * .38, .173, .94, 2000, 10400), .11, .065, .003)
for i, at in enumerate(shields):
    shield = cut('shields', at, .59, 1.06, 85, 7700)
    thud = cut('guns', slug[i], .26, .77, 65, 1670)
    save('shield-ring', mix(.46, (shield, 1), (cut('fracture', .11, .48, .65), .31), (thud, .62)), .17, .15)
    save('shield-hum', mix(.43, (shield, .76), (cut('beam', .3 + .52 * i, .52, .5, 60, 2300), .4), (thud, .92)), .18, .14)
    save('shield-crackle', mix(.32, (cut('arc', .24 * i + .1, .32), .63), (thud, .83), (shield, .52)), .155, .12)

# Failure sequences and the more distant rolling tails.
for i in range(2):
    main = cut('blast', .451, 4.9, [1.15, .96][i], 34)
    crunch = cut('wreck', [.717, 5.575][i], 1.4, .76)
    save('explosion2', mix(2.78, (main, 1), (crunch, .27, .16),
                            (cut('pops', [.26, 4.36][i], 1.1), .62)), .245, .91)
    save('explosion3', mix(4.22, (main, 1), (cut('ion', 2.58, 3, .77), .66),
                            (cut('jump', .035, 2.8, .69), .52, .1)), .26, 1.12)
    save('xdebris', crunch, .15, .49, .023)
    save('xcrack', cut('pops', [.26, 4.36][i], .16, 1.22, 450), .18, .054)
    save('groan', mix(2.15, (cut('pressure', 2.24, 2.57, [.87, 1.12][i]), 1),
                         (crunch, .36, .21)), .165, .46, .18)
save('capital-break', cut('wreck', .715, 1.6, .61), .18, .45)
save('xtail', cut('blast', 1.36, 3.75, .91, 42, 1800), .17, .73, .16)
save('age-end', cut('pressure', 1.41, 3.53, .74), .15, .85, .28)
save('xsub', cut('blast', .451, .72, .96, 38, 240), .23, .26)
save('boom-crystal', cut('fracture', .11, 1.58, .78), .15, .5)
save('boom-cleave', cut('wreck', 5.58, 1.77, .88), .17, .36)
save('boom-burst', mix(.94, (cut('guns', 12, .4, .53), 1), (cut('arc', .32, .8, .84), .4)), .16, .34)
save('boom-tie', cut('pass', .68, .62, 1.23), .185, .185)
save('boom-warp', cut('portal', 1.37, 1.65, 1.12), .19, .27, .036)
save('boom-cookoff', mix(.73, (cut('guns', 3, .3), 1), (cut('pops', .26, .56, 1.2), .6, .128)), .21, .195)
for kind, base in [('shatter', 'crystal'), ('flash', 'warp'), ('dissolve', 'burst'), ('bronze', 'cleave'),
                   ('fossil', 'cleave'), ('cloakpop', 'warp')]:
    roles['boom-' + kind] = roles['boom-' + base]

# Flybys already contain a pitch drop. The game lines up their loudest point
# with closest approach, and applies the ship's own Doppler only to the engine.
for i, start in enumerate([.08, 3.2]):
    wind = cut('whizz', start, .32, 1.08)
    save('whizz-k', wind, .16, .055)
    save('whizz-e', mix(.31, (wind, .8), (cut('pulse', pulse[i], .25, 1.09), .62, .04)), .16, .07)
save('whoosh-0', cut('pass', .269, 1.29), .195, .18, .05)
save('whoosh-0', cut('flyby', .79, 2.35, 1.38), .2, .34, .23)
save('whoosh-1', cut('flyby', .75, 2.91, .93), .21, .53, .3)
save('whoosh-1', mix(2.16, (cut('pass', .29, 1.26, .59), .81),
                     (cut('flyby', .81, 2.2), .81)), .205, .47, .25)

# Arrival and departure have opposite envelopes. Leave a pressure tail on
# each departure so it does not end with an abrupt backwards attack.
for kind, motion, weight in [
    ('hyper', cut('jump', .033, .91, 1.38), cut('whizz', .08, .26, .82)),
    ('jump', cut('jump', .034, 2.34, .92), cut('portal', 2.27, 1.88)),
    ('warp', cut('pass', .43, 1), cut('beam', .03, .59, 1.25)),
    ('conduit', cut('portal', 1.43, 2.28, 1.08), cut('arc', .57, .5, .65)),
    ('rift', cut('jump', .03, 1.83, .69), cut('guns', 12, .45, .54)),
    ('rocket', cut('launch', .035, 1.55, .93), cut('heavy', .03, 1, .84)),
]:
    length = len(motion) / rate
    save('arrive-' + kind, mix(length, (motion, 1), (weight, .55)), .175, length * .35, .006)
    save('exit-' + kind, mix(length + .32, (motion[::-1], 1), (weight, .74, max(0, length - .21)),
                              (cut('portal', 2.42, .55, 1.18), .42, length - .15)), .16, .26, .085)

# Steady-state loops are premixed in full, no two-second resynthesis at runtime.
def bed(name, length, layers, level, overlap=.46):
    save(name, mix(length + overlap, *layers), level, overlap, loop=True)


jet = cut('afterburner', .19, 5.38, .94, 65, 4800)
turbine = cut('fighter', .74, 7.86, 1.1, 86, 6600)
hull = cut('capital', .25, 9.6, 1.18, 35, 2300)
field = cut('alien', .65, 8.3, 1.24, 42, 2800)
air = cut('jets', .15, 5.68, .89, 250, 5100)
ray = cut('beam', 1.31, 6.22, .89, 120, 4900)
bed('interceptor', 4.86, [(jet, .65), (turbine, 1), (air, .12)], .168)
bed('turbine', 5.14, [(jet, 1), (hull, .42), (air, .21)], .158)
bed('fusion', 5.8, [(field, .8), (turbine, .81), (ray, .11)], .17)
bed('corvette', 5.08, [(hull, 1), (jet, .56), (turbine, .3)], .175)
bed('carrier', 6.93, [(hull, 1), (cut('afterburner', .5, 6.7, .77, 75, 1300), .38)], .185)
bed('bioship', 5.87, [(field, 1), (hull, .45), (turbine, .22)], .168)
bed('combat-rcs', 2.4, [(air, 1), (jet, .4)], .105)
bed('vent', 3.06, [(air, 1), (cut('arc', 1.19, 1.89, .5), .21)], .116)
bed('cockpit-f', 6.1, [(cut('cabin', .45, 8.42, 1.17, 47, 3600), 1), (turbine, .37)], .14)
bed('cockpit-c', 6.5, [(cut('cabin', .26, 8.8, .95, 36, 2200), 1), (hull, .6)], .154)
bed('ambience', 10.48, [(cut('distance', .55, 12.2, 1, 44, 1400), 1),
                         (cut('blast', 1, 4.2, 1, 72, 920), .22, 4.33)], .147, .86)
bed('beam-hot', 3.33, [(ray, 1), (turbine, .5)], .155)
bed('beam-cold', 3.8, [(cut('beam', 2.17, 5.1, .57, 90, 3500), 1), (field, .61)], .165)
bed('beam-rough', 3.58, [(ray, .73), (cut('arc', 1.32, 1.82, .43, 100, 3200), .3), (field, .52)], .16)

# Aliases share decoded buffers. Fleet indices follow RACE_DEFS.
for fleet in range(28):
    organic = fleet in (1, 8, 15, 21, 25)
    smooth = fleet in (2, 4, 7, 10, 12, 13, 17, 18, 19, 23, 27)
    fighter = 'fusion' if organic or smooth else 'turbine' if fleet in (3, 5, 9, 11, 14, 20, 24, 26) else 'interceptor'
    drives = (fighter, 'bioship' if organic else 'fusion' if smooth else 'corvette',
              'bioship' if organic or smooth else 'carrier')
    for cls, name in zip('fmc', drives):
        roles[f'eng-{cls}-{fleet}'] = roles[name]
    roles[f'beam-{fleet}'] = roles['beam-attack']
    roles[f'beamloop-{fleet}'] = roles['beam-rough' if organic or fleet in (12, 26) else 'beam-cold' if smooth else 'beam-hot']
for alias in ['interceptor', 'turbine', 'fusion', 'corvette', 'carrier', 'bioship', 'beam-hot', 'beam-cold', 'beam-rough']:
    del roles[alias]
roles['weapon-phaser'] = roles['beam-attack']
roles['weapon-beam'] = roles['beam-attack']

# A single classic script also works when opening the game directly from disk.
# Keep one take per line for diffing. No loader or build step on the user's PC.
with output.open('w') as js:
    js.write('// Generated by scripts/build-tribute-sounds.py from original Sound effects.\n')
    js.write('globalThis.TributeSounds = {\n')
    for key, data in [('roles', roles), ('loops', loops), ('files', files)]:
        js.write(f'  {key}: {{\n')
        for name, value in data.items():
            js.write(f'    {json.dumps(name)}: {json.dumps(value)},\n')
        js.write('  },\n')
    js.write('};\n')
print(f'{len(files)} recordings, {len(loops)} loops, {len(roles)} roles, {output.stat().st_size} bytes')
