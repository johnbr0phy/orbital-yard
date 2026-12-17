const test = require('node:test');
const assert = require('node:assert/strict');
const {createHash} = require('node:crypto');
const crew = require('../../armada-crew-new.js');
for (const name of ['faces', 'officers', 'helmet', 'suit', 'headgear', 'xeno']) {
  require('../../assets/tribute/' + name + '.js');
}
const {buildPilot, pack, pilotMotion} = require('../../assets/tribute/flightdeck.js');

// The vertex shader reads position, normal, RGB, material and three expression channels.
const stride = 13, visor = 6;
function inspect(mesh, label) {
  const data = pack(mesh);
  assert.ok(mesh.length > 0, label);
  assert.equal(data.length, mesh.length * 3 * stride, label);
  assert.ok(data.every(Number.isFinite), label + ' has non-finite vertex data');

  // Compare front and side outlines in horizontal bands. Ignore paint, triangle
  // ordering, repeated vertices and sub-unit differences in surface detail.
  const bands = new Map();
  let gaze = false, sealed = false, upper = false, lower = false, brow = false, mouth = false;
  for (let i = 0; i < data.length; i += stride) {
    const x = Math.round(data[i]), y = Math.floor(data[i + 1] / 5), z = Math.round(data[i + 2]);
    if (!bands.has(y)) bands.set(y, [x, x, z, z]);
    const row = bands.get(y);
    row[0] = Math.min(row[0], x);
    row[1] = Math.max(row[1], x);
    row[2] = Math.min(row[2], z);
    row[3] = Math.max(row[3], z);
    sealed ||= data[i + 9] === visor;
    upper ||= data[i + 10] < 0;
    lower ||= data[i + 10] > 0;
    brow ||= data[i + 11] === 1;
    gaze ||= data[i + 11] === -1;
    mouth ||= data[i + 12] > 0;
  }
  const shape = JSON.stringify([...bands].sort(([a], [b]) => a - b));
  const digest = createHash('sha256').update(data).digest('hex');
  return {shape, digest, gaze, sealed, upper, lower, brow, mouth};
}

// Cache summaries only. A complete model can contain tens of thousands of vertices.
const commands = new Map();
function command(race) {
  if (!commands.has(race)) {
    const p = crew.profile(42, race), mesh = buildPilot(p);
    commands.set(race, {
      kind: p.kind,
      head: inspect(mesh.head, p.kind + ' head'),
      body: inspect(mesh.body, p.kind + ' body')
    });
  }
  return commands.get(race);
}

const officers = [7, 11, 12, 15];
test('all fleets have finite, distinct head and uniform or body geometry', () => {
  const heads = new Map(), bodies = new Map();
  for (let race = 0; race < 28; race++) {
    const {kind, head, body} = command(race);
    assert.ok(!heads.has(head.shape), kind + ' duplicates the head of ' + heads.get(head.shape));
    assert.ok(!bodies.has(body.shape), kind + ' duplicates the body of ' + bodies.get(body.shape));
    heads.set(head.shape, kind);
    bodies.set(body.shape, kind);
    assert.ok(!body.upper && !body.lower && !body.brow && !body.mouth, kind + ' body moves with expression');
  }
});

test('PGC delegates have four distinct heads and share a flight collar', () => {
  const heads = new Set(), collars = new Set(), species = new Set();
  for (let seed = 0; seed < 80; seed++) {
    const p = crew.profile(seed, 27);
    if (species.has(p.species)) continue;
    species.add(p.species);
    const {head, body} = buildPilot(p);
    const model = inspect(head, p.species);
    heads.add(model.shape);
    // The Portiid legs and octopus arms also move with the torso.
    inspect(body, p.species);
    collars.add(inspect(body.filter(f => f.col === p.color || f.col === '#f1e7cf'), 'collar').shape);
    if (p.species === 'Human') assert.ok(model.gaze && model.mouth && model.brow);
    assert.equal(crew.profile(seed, 27, '', false).species, p.species);
  }
  assert.deepEqual(species, new Set(['Portiid', 'Human', 'Corvid', 'Octopus']));
  assert.equal(heads.size, 4);
  assert.equal(collars.size, 1);
});

test('open faces carry both blink directions, gaze, brow and mouth expression channels', () => {
  for (const race of [3, 6, 9, 10, 14, 18, 19, ...officers]) {
    const {kind, head} = command(race);
    assert.ok(!head.sealed && head.upper && head.lower && head.gaze && head.brow && head.mouth, kind);
  }
});

test('the same seed reproduces the pilot while another seed changes physical features', () => {
  // Sample a helmet, a face and several nonhuman crews.
  for (const race of [0, 1, 9, 23, 24, 25, 26, 27]) {
    const build = seed => buildPilot(crew.profile(seed, race));
    const first = command(race), again = build(42);
    for (const joint of ['head', 'body']) {
      assert.equal(first[joint].digest, inspect(again[joint], joint).digest, `fleet ${race} unstable ${joint}`);
    }
    assert.notEqual(first.head.shape, inspect(build(77).head, 'alternate').shape,
      'unchanged head for fleet ' + race);
  }
});

test('bridge officers swap the expressive face and open collar for sealed flight gear', () => {
  for (const race of officers) {
    const p = crew.profile(42, race, '', false);
    const flight = buildPilot(p), bridge = command(race);
    const helmet = inspect(flight.head, p.kind + ' helmet');
    assert.ok(helmet.sealed && !helmet.upper && !helmet.lower && !helmet.brow && !helmet.mouth, p.kind);
    assert.ok(!bridge.head.sealed, p.kind);
    assert.notEqual(helmet.shape, bridge.head.shape, p.kind + ' helmet');
    assert.notEqual(inspect(flight.body, p.kind + ' flight suit').shape, bridge.body.shape, p.kind + ' collar');
  }
});

test('a hit closes the eyes and moves the head before it settles, including during replay', () => {
  const p = crew.profile(42, 10);
  function at(age, reduced = false) {
    const state = {hit: Math.max(0, 1 - age / 1.5)};
    return pilotMotion(p, state, reduced ? 0 : 4 + age, 'captain', crew.emotion(state), true);
  }
  const peak = at(.073), recovery = at(.5), still = at(.073, true);
  assert.ok(peak.blink > .95 && peak.recoil > .8 && peak.tension > .9);
  assert.ok(Math.abs(recovery.recoil) < .05);
  assert.equal(still.recoil, 0);
  assert.equal(still.glance, 0);
  assert.equal(still.blink, 0);
  assert.deepEqual(at(.073), peak);
  assert.equal(at(1.5).tension, 0);
});
