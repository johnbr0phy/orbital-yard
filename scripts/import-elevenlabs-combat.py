#!/usr/bin/env python3
"""Build the original December combat recordings without rebuilding historical assets.

python3 scripts/import-elevenlabs-combat.py

No API calls. Raw source generations are local inputs. The script shares the production
high-pass, normalization, seamless-loop and validation code with build-audio.py, updates
roles.json and the manifest, and writes a compact reproducible import report.
"""
import hashlib
import importlib.util
import json
import pathlib
import sys

ROOT = pathlib.Path(__file__).resolve().parents[1]
RAW = ROOT / 'audio/src/elevenlabs-2026-12'
OUT = ROOT / 'audio'
FAMILIES = {
    'pulse': 'combat-pulse', 'cannon': 'combat-cannon', 'artillery': 'artillery-shell',
    'thruster': 'combat-thruster', 'explosion': 'combat-explosion',
    'debris': 'combat-debris', 'impact': 'combat-impact', 'rcs': 'combat-rcs',
}
spec = importlib.util.spec_from_file_location('audio_build', ROOT / 'scripts/build-audio.py')
build = importlib.util.module_from_spec(spec)
spec.loader.exec_module(build)


def main():
    man = json.loads((OUT / 'manifest.json').read_text())
    sources = json.loads((OUT / 'src/roles.json').read_text())
    old_report = json.loads((OUT / 'build-report.json').read_text())
    report = {'provider': 'ElevenLabs Sound Effects', 'source_directory': 'audio/src/elevenlabs-2026-12', 'roles': {}}
    for family, role in FAMILIES.items():
        files = sorted(RAW.glob(f'{family}-*.mp3'))
        if not files:
            continue
        sources[role] = [str(f.relative_to(OUT / 'src')) for f in files]
        shipped, takes = [], []
        for i, file in enumerate(files, 1):
            x, rate = build.read_any(file)
            y, sample_rate, info = build.process(x, rate, role, {})
            measurements, rejected = build.measure(y, sample_rate, role, None)
            name = f'{role}-{i}.mp3'
            entry = {'take': name, 'source': str(file.relative_to(ROOT)),
                     'source_sha256': hashlib.sha256(file.read_bytes()).hexdigest(), **measurements, **info}
            if rejected:
                entry['rejected'] = rejected
            else:
                build.encode(y, sample_rate, OUT, name, role, man['loops'])
                shipped.append(name)
                entry['bytes'] = (OUT / name).stat().st_size
                entry['sha256'] = hashlib.sha256((OUT / name).read_bytes()).hexdigest()
            takes.append(entry)
        if not shipped:
            raise RuntimeError(f'All {role} takes failed validation: {takes}')
        man['roles'][role] = shipped
        old_report[role] = takes
        report['roles'][role] = takes
        print(role, f'{len(shipped)} kept, {len(takes)-len(shipped)} rejected')
    man['groups'] = build.groups(man['roles'])
    size = lambda roles: sum((OUT / f).stat().st_size for r in roles for f in man['roles'].get(r, []))
    groups = man['groups']
    fleet = {n: size(roles) for n, roles in groups['fleet'].items()}
    man['sizes'] = {'core_mb': round(size(groups['core']) / 1048576, 2), 'soon_mb': round(size(groups['soon']) / 1048576, 2),
                    'later_mb': round(size(groups['later']) / 1048576, 2), 'fleet_mb': {n: round(v / 1048576, 2) for n, v in fleet.items()},
                    'total_mb': round(sum((OUT / f).stat().st_size for f in {f for files in man['roles'].values() for f in files}) / 1048576, 2)}
    report['shipped_bytes'] = sum(t['bytes'] for takes in report['roles'].values() for t in takes if 'bytes' in t)
    report['shipped_takes'] = sum(len(man['roles'][role]) for role in report['roles'])
    for file, data in [(OUT / 'manifest.json', man), (OUT / 'src/roles.json', sources), (OUT / 'build-report.json', old_report), (OUT / 'combat-import-report.json', report)]:
        file.write_text(json.dumps(data, indent=1) + '\n')
    print(json.dumps({k: v for k, v in report.items() if k != 'roles'}))


if __name__ == '__main__':
    main()
