const test = require('node:test');
const assert = require('node:assert/strict');
const {spawnSync} = require('node:child_process');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {loadBattle} = require('./headless-battle.cjs');
const ArmadaAudio = require('../../armada-audio-new.js');

require('../../audio/tribute-new.js');
const {files, roles, loops} = globalThis.TributeSounds;
const rate = 48000;

test('every Tribute sound resolves locally, with no orphaned files or score roles', () => {
  const used = new Set();
  for (const [role, takes] of Object.entries(roles)) {
    assert.doesNotMatch(role, /^(music|score|stinger|coda)(-|$)/);
    assert.ok(Array.isArray(takes) && takes.length, role);
    assert.equal(new Set(takes).size, takes.length, role + ' repeats a take');
    for (const key of takes) {
      assert.ok(Object.hasOwn(files, key), role + ' missing ' + key);
      used.add(key);
    }
  }
  assert.deepEqual(used, new Set(Object.keys(files)));
  assert.equal(new Set(Object.values(files)).size, used.size, 'aliases should share one file');
});

test('the bank covers the actual fleet arsenals, hulls and travel styles', () => {
  const required = new Set([
    'ui-click', 'ui-open', 'ui-close', 'ui-confirm', 'ui-tick', 'ion-charge', 'ion-fire', 'intake',
    'explosion0', 'explosion1', 'explosion2', 'explosion3', 'xcrack', 'xdebris', 'xsub', 'xtail',
    'capital-break', 'age-end', 'hit-light', 'hit-heavy', 'sparks', 'debris', 'groan',
    'whoosh-0', 'whoosh-1', 'whizz-k', 'whizz-e', 'weapon-rail', 'weapon-arc',
    'weapon-kinetic', 'weapon-organic', 'weapon-plasma', 'weapon-pulse', 'weapon-laser-5', 'weapon-laser-6'
  ]);
  const sustained = new Set(['cockpit-f', 'cockpit-c', 'ambience', 'combat-rcs', 'vent']);
  const fleets = loadBattle().run(`RACE_DEFS.map((r, id) => ({
    id, boom:r.boom, gun:AUDIO_STYLE[id], shield:SHIELD_SOUND[id], travel:ARRIVAL_STYLE[id],
    secondary:FLEET_ARSENALS[id][1], artillery:FLEET_ARSENALS[id][8]
  }))`);
  assert.ok(fleets.length >= 28, 'include the five fleets added after the original 23');
  for (const {id, boom, gun, shield, travel, secondary, artillery} of fleets) {
    required.add('weapon-' + gun).add('beam-' + id).add('boom-' + boom);
    required.add('launch-' + secondary).add('artillery-' + artillery);
    if (shield) required.add(shield);
    if (travel) required.add('arrive-' + travel).add('exit-' + travel);
    sustained.add('beamloop-' + id);
    for (const size of ['f', 'm', 'c']) sustained.add('eng-' + size + '-' + id);
  }
  for (const role of [...required, ...sustained]) assert.ok(roles[role]?.length, role);
  const loopFiles = [...sustained].flatMap(role => roles[role]);
  assert.deepEqual(new Set(Object.keys(loops)), new Set(loopFiles));
});

test('the loader decodes each file once and fits in 64 MiB at 48 kHz', async () => {
  const lengths = new Map();
  let bytes = 0;
  for (const [key, encoded] of Object.entries(files)) {
    const data = Buffer.from(encoded, 'base64');
    assert.ok(data.toString('base64') === encoded, key + ' invalid base64');
    // build-tribute-sounds.py writes mono MPEG-1 Layer III at 32 kHz. Its Xing
    // table follows the four header bytes and 17 bytes of mono side information.
    const tag = data.indexOf('Xing');
    const frame = tag - 21;
    assert.ok(frame >= 0, key + ' missing Xing metadata');
    assert.equal(data.readUInt16BE(frame), 0xfffb, key + ' MPEG format');
    assert.equal(data[frame + 2] & 12, 8, key + ' sample rate');
    assert.equal(data[frame + 3] >> 6, 3, key + ' channel mode');
    assert.equal(data.readUInt32BE(tag + 4) & 3, 3, key + ' frame and byte counts');
    const frames = data.readUInt32BE(tag + 8);
    assert.ok(frames > 0, key + ' empty recording');
    assert.equal(data.readUInt32BE(tag + 12), data.length - frame, key + ' truncated MP3');
    // Counting all 1,152 samples per frame includes the encoder padding, so
    // this upper bound also covers decoders without gapless trimming.
    const samples = Math.ceil(frames * 1152 * rate / 32000);
    lengths.set(encoded, samples);
    bytes += samples * Float32Array.BYTES_PER_ELEMENT;
  }
  assert.ok(bytes <= 64 * 1024 * 1024, bytes + ' decoded bytes');
  // Give the real loader just the AudioBuffer dimensions. Even when all
  // fleets are present, aliases must reuse the same decoded samples.
  let decodes = 0;
  const context = {sampleRate:rate, async decodeAudioData(data) {
    decodes++;
    const encoded = Buffer.from(data).toString('base64');
    const length = lengths.get(encoded);
    lengths.delete(encoded);
    return {length, numberOfChannels:1, sampleRate:rate};
  }};
  const audio = ArmadaAudio.create({tribute:true, context});
  const loaded = await audio.loadSamples(globalThis.TributeSounds);
  assert.deepEqual(new Set(loaded), new Set(Object.keys(roles)));
  assert.equal(decodes, Object.keys(files).length);
  assert.equal(lengths.size, 0);
  assert.equal(audio.stats().decodedBytes, bytes);
});

test('decoded loop points join the same waveform at zero lag', {
  skip: spawnSync('ffmpeg', ['-version']).status !== 0 && 'ffmpeg missing'
}, t => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tribute-loop-'));
  t.after(() => fs.rmSync(dir, {recursive:true, force:true}));
  const input = path.join(dir, 'take.mp3');
  for (const [key, [start, end]] of Object.entries(loops)) {
    fs.writeFileSync(input, Buffer.from(files[key], 'base64'));
    const result = spawnSync('ffmpeg', ['-v', 'error', '-i', input, '-ar', String(rate),
      '-ac', '1', '-f', 'f32le', '-'], {maxBuffer:8 * 1024 * 1024});
    assert.equal(result.status, 0, key + ' ' + result.stderr);
    const pcm = new Float32Array(result.stdout.buffer, result.stdout.byteOffset, result.stdout.length / 4);
    const a = Math.round(start * rate), b = Math.round(end * rate), n = 2048;
    assert.ok(a >= n && a < b && b + n + 48 <= pcm.length, key + ' missing wrap padding');
    // Compare both sides of the join, allowing for independent MP3 coding
    // noise. A shifted peak would skip or repeat samples at every wrap.
    function correlation(lag) {
      let xy = 0, xx = 0, yy = 0;
      for (let i = -n; i < n; i++) {
        const x = pcm[a + i], y = pcm[b + i + lag];
        xy += x * y;
        xx += x * x;
        yy += y * y;
      }
      return xy / Math.sqrt(xx * yy);
    }
    const aligned = correlation(0);
    assert.ok(aligned >= .9, key + ' wrap correlation ' + aligned);
    for (let lag = -48; lag <= 48; lag++) {
      assert.ok(correlation(lag) <= aligned, key + ' better aligned at lag ' + lag);
    }
  }
});
