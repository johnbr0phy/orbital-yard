// With Playwright available, run node tests/tribute-blixt/rooms.cjs.
// The server binds to a free loopback port for the lifetime of this test.
const assert = require('node:assert/strict');
const {spawn} = require('node:child_process');
const {createInterface} = require('node:readline');
const path = require('node:path');
const {chromium} = require('playwright');

const stroke = seed => ({seed, p: [66000000000.987, 0, 2], kind: 2, r: 2000});

async function checkApi(base) {
  for (const file of ['/', '/armada-war-tribute-blixt.html', '/assets/tribute/score.js',
    '/tribute-room.js', '/audio/manifest.json']) {
    const response = await fetch(base + file, {method: 'HEAD'});
    assert.equal(response.status, 200, file);
    assert.equal(response.headers.get('X-Tribute-Room'), '1');
  }
  for (const file of ['/.git/config', '/README.md', '/tribute-server.mjs', '/audio/build-report.json',
    '/assets/tribute/.env', '/tests/tribute-blixt/rooms.cjs']) {
    assert.equal((await fetch(base + file)).status, 404, file);
  }

  const api = base + '/tribute-room';
  assert.equal((await fetch(api + '?room=test&scene=../x')).status, 400);
  assert.equal((await fetch(api, {method: 'POST'})).status, 401);
  const stream = await fetch(api + '?room=api&scene=galaxy-1', {signal: AbortSignal.timeout(10000)});
  assert.equal(stream.status, 200);
  const reader = stream.body.pipeThrough(new TextDecoderStream()).getReader();
  try {
    let line = '';
    while (!line.includes('\n')) {
      const chunk = await reader.read();
      assert.ok(!chunk.done, 'Expected a session greeting');
      line += chunk.value;
    }
    const {token} = JSON.parse(line.split('\n')[0].slice('data: '.length));
    const post = async msg => (await fetch(api, {method: 'POST', body: JSON.stringify(msg),
      headers: {'Content-Type': 'application/json', Authorization: 'Bearer ' + token}})).status;
    const pose = {type: 'pose', p: [-1e9, 0, 0], f: [0, 1, 0]};
    assert.equal(await post(pose), 204);
    assert.equal(await post({...pose, p: [-1e15, 0, 0]}), 400);
    assert.equal(await post({...pose, f: [0, 0, 0]}), 400);
    assert.equal(await post({...pose, extra: 'A'.repeat(1024)}), 413);
    for (const patch of [{kind: 9}, {seed: -1}, {p: ['x', 0, 2]}, {r: 1e6}]) {
      assert.equal(await post({type: 'add', data: {...stroke(1), ...patch}, key: 'c'.repeat(32)}), 400);
    }
    const burst = await Promise.all(Array.from({length: 32}, () => post(pose)));
    assert.ok(burst.includes(429), 'Expected rate limiting');
  } finally { await reader.cancel(); }
  console.log('Room API validation, asset access and limits passed');
}

async function checkPilots(browser, base, mode) {
  const errors = [];
  const first = await browser.newContext();
  // Separate browser profiles for real multiplayer. Static tabs need shared storage.
  const second = mode === 'online' ? await browser.newContext() : first;
  async function pilot(context) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on('pageerror', e => errors.push(e.message));
    // Run the real client without rendering a battle. Omit the discovery
    // header only for the static-host scenario.
    await page.route(base + '/', route => {
      if (route.request().method() === 'HEAD' && mode === 'online') return route.continue();
      return route.fulfill({contentType: 'text/html', body:
        '<script src="/tribute-room.js"></script><script>const room=TributeRoom.create();room.join("");</script>'});
    });
    await page.goto(base + '/');
    return page;
  }
  async function join(page, scene = 'galaxy-1', name = 'flight') {
    await page.evaluate(([n, s]) => room.join(n, s), [name, scene]);
    await page.waitForFunction(m => room.mode === m, mode);
  }
  const add = (page, seed) => page.evaluate(value => room.add(value), stroke(seed));
  const clear = page => page.evaluate(() => room.clear());
  const expectMarks = (page, seeds) => page.waitForFunction(expected =>
    room.edits.map(x => x.seed).sort((a, b) => a - b).join() === expected.join(), seeds);
  try {
    const a = await pilot(first), b = await pilot(second);
    assert.equal(await add(a, 42), true);
    assert.equal(await add(a, -1), false);
    await a.reload();
    await expectMarks(a, [42]);
    await clear(a);
    await join(a);
    await join(b);
    await a.evaluate(() => room.pose([1e12, 5, 6], [0, 0, 4]));
    await b.waitForFunction(() => room.peers()[0]?.f[2] === 1 && room.peers()[0].p[0] === 1e12);
    await add(a, 1);
    await expectMarks(b, [1]);
    assert.deepEqual(await b.evaluate(() => room.edits[0].p), stroke(1).p);
    await add(b, 2);
    await expectMarks(a, [1, 2]);
    await clear(a);
    await expectMarks(b, [2]);
    await add(a, 3);
    await expectMarks(b, [2, 3]);
    await a.evaluate(() => room.undo());
    await expectMarks(b, [2]);
    await join(a, 'galaxy-2');
    await expectMarks(a, []);
    await b.waitForFunction(() => !room.peers().length);
    await join(a, 'galaxy-1', 'other');
    await expectMarks(a, []);
    await join(a);
    await expectMarks(a, [2]);
    await a.evaluate(() => room.leave());
    await expectMarks(a, []);
    await b.reload();
    await join(b);
    await expectMarks(b, [2]);
    await b.evaluate(() => room.undo());
    await expectMarks(b, []);
    await join(a);
    await Promise.all([add(a, 10), add(b, 11)]);
    await Promise.all([a, b].map(p => expectMarks(p, [10, 11])));
    await Promise.all([clear(a), clear(b)]);
    await Promise.all([a, b].map(p => expectMarks(p, [])));
    assert.deepEqual(errors, []);
    console.log(mode, 'pilot poses, room and scene isolation, persistence and concurrent edits passed');
  } finally {
    await first.close();
    if (second !== first) await second.close();
  }
}

async function main() {
  const server = spawn(process.execPath, [path.resolve(__dirname, '../../tribute-server.mjs')], {
    env: {...process.env, HOST: '127.0.0.1', PORT: '0'}, stdio: ['ignore', 'pipe', 'inherit']
  });
  try {
    const output = createInterface({input: server.stdout});
    const {value} = await output[Symbol.asyncIterator]().next();
    const port = value?.match(/localhost:(\d+)/)?.[1];
    assert.ok(port, 'Missing server startup port');
    const base = 'http://127.0.0.1:' + port;
    await checkApi(base);
    const browser = await chromium.launch({executablePath: process.env.CHROMIUM_PATH});
    try {
      await checkPilots(browser, base, 'online');
      await checkPilots(browser, base, 'local');
    } finally { await browser.close(); }
  } finally { server.kill(); }
}
main().catch(error => { console.error(error); process.exitCode = 1; });
