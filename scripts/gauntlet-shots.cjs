#!/usr/bin/env node
/*
 * Start a local server in the repository root (e.g. python3 -m http.server 3000
 * --bind 127.0.0.1). Requires Node 18+, Playwright and Chromium. Example:
 *
 * node scripts/gauntlet-shots.cjs --port 3000 --out /tmp/gauntlet-shots \
 *   --seed 77 --matchup 5,6 --size 50 --times 1,4,8 --width 960
 *
 * --url accepts a local origin or the full Tribute New URL. --chromium or
 * CHROMIUM_PATH overrides the executable. Times are simulation seconds at 30 Hz.
 * Each JPEG and its actual battle time are listed in the output's frames.json.
 */
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { parseArgs } = require('node:util');

const defaults = {
  url: 'http://127.0.0.1:3000/', out: path.join(os.tmpdir(), 'gauntlet-shots'),
  seed: '77', matchup: '5,6', size: '50', width: '960',
  times: '1,4,8,12,16,20,24,28,32,36,40,44,48',
  chromium: process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : ''),
};

function options() {
  const strings = Object.fromEntries(Object.keys(defaults).map(key => [key, { type: 'string' }]));
  const { values } = parseArgs({ options: { ...strings, port: { type: 'string' }, help: { type: 'boolean', short: 'h' } } });
  if (values.help) {
    console.log('node scripts/gauntlet-shots.cjs [--port PORT] [options]\nDefaults:');
    for (const [key, value] of Object.entries(defaults)) console.log('  --' + key, value || '(Playwright default)');
    return;
  }
  const args = { ...defaults, ...values };
  const integer = (text, name, min, max = Number.MAX_SAFE_INTEGER) => {
    if (!/^\d+$/.test(text) || +text < min || +text > max) throw Error('Invalid --' + name + ': ' + text);
    return +text;
  };
  const url = new URL(args.url);
  if (!['http:', 'https:'].includes(url.protocol) || !['localhost', '127.0.0.1', '[::1]'].includes(url.hostname))
    throw Error('--url must point at a local HTTP server');
  if (args.port !== undefined) url.port = integer(args.port, 'port', 1, 65535);
  if (url.pathname.endsWith('/')) url.pathname += 'armada-war-tribute-new.html';
  if (!url.searchParams.has('quality')) url.searchParams.set('quality', 'high');
  url.searchParams.set('bench', '1');
  const matchup = args.matchup.split(',').map(v => integer(v, 'matchup', 0, 22));
  if (matchup.length !== 2) throw Error('--matchup requires two fleet IDs');
  const times = args.times.split(',').map(v => v.trim() ? Number(v) : NaN);
  if (times.some((t, i) => !Number.isFinite(t) || t < 0 || (i && t <= times[i - 1])))
    throw Error('--times must be increasing, nonnegative seconds');
  const width = integer(args.width, 'width', 2);
  return { url, matchup, times, width, height: Math.round(width * 9 / 16),
    size: integer(args.size, 'size', 1), seed: integer(args.seed, 'seed', 0, 0xffffffff),
    out: path.resolve(args.out), executablePath: args.chromium || undefined };
}

async function capture(page, config) {
  const { url, out, times, seed, size, matchup, width, height } = config;
  // Only change the intercepted page. Keep simulation, camera and interpolation
  // running for skipped frames, but draw to WebGL only for requested stills.
  const response = await page.request.get(url.href, { maxRedirects: 0 });
  if (!response.ok()) throw Error('Battle page HTTP ' + response.status());
  const html = await response.text();
  const hook = 'shakeView(elapsed,cosmosDriving);';
  if (html.split(hook).length !== 2) throw Error('Expected a single frame render hook before shakeView');
  const body = html.replace(hook, 'if(window.skipDraw)return; ' + hook)
    .replace(/<link\b[^>]*href="https?:\/\/[^>]*>/gi, '')
    .replace('</head>', '<link rel="icon" href="data:,"></head>');
  await page.route('**/*', route => {
    const request = route.request();
    if (new URL(request.url()).origin !== url.origin) return route.abort();
    if (request.isNavigationRequest()) return route.fulfill({ response, body });
    return route.continue();
  });
  await page.addInitScript(() => { window.requestAnimationFrame = () => 0; });
  await page.goto(url.href, { waitUntil: 'load', timeout: 90000 });
  await page.evaluate(({ matchup, size, seed }) => {
    pickMain = matchup;
    pickAlly = [-1, -1];
    perFleet = size;
    warSeed = seed;
    startWar(false);
    window.captureClock = 1000;
    lastT = 0;
    window.skipDraw = true;
    setNoUi(true);
  }, { matchup, size, seed });
  await page.waitForFunction(() => Number.isFinite(warT0), null, { polling: 100, timeout: 120000 });

  const frames = [];
  fs.mkdirSync(out, { recursive: true });
  for (const time of times) {
    const { jpeg, ...info } = await page.evaluate(target => {
      const advance = () => frame(window.captureClock += 1000 / 30);
      window.skipDraw = true;
      let stalled = 0;
      while (battleTime + 1 / 30 < target - 1e-8) {
        const prior = battleTime;
        advance();
        stalled = battleTime === prior ? stalled + 1 : 0;
        if (stalled > 300) throw Error('Battle clock stopped at ' + battleTime);
      }
      window.skipDraw = false;
      advance();
      const error = gl.getError();
      if (gl.isContextLost() || error !== gl.NO_ERROR) throw Error('WebGL error ' + error + ' at ' + battleTime);
      const jpeg = cvs.toDataURL('image/jpeg', .96);
      if (!jpeg.startsWith('data:image/jpeg;base64,')) throw Error('Canvas capture failed');
      return { jpeg, requestedSeconds: target, battleTime, watchMode, ships: ships.length,
        winner, width: cvs.width, height: cvs.height };
    }, time);
    const file = 'frame-' + String(frames.length).padStart(3, '0') + '.jpg';
    fs.writeFileSync(path.join(out, file), Buffer.from(jpeg.split(',')[1], 'base64'));
    frames.push({ file, ...info });
    console.log(file, info.battleTime.toFixed(3) + 's', info.watchMode, info.ships + ' ships');
  }
  const manifest = { url: url.href, seed, matchup, size, width, height, frames };
  fs.writeFileSync(path.join(out, 'frames.json'), JSON.stringify(manifest, null, 2) + '\n');
}

async function main() {
  const config = options();
  if (!config) return;
  const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
  const browser = await chromium.launch({ executablePath: config.executablePath,
    args: ['--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  try {
    const page = await browser.newPage({ viewport: { width: config.width, height: config.height }, serviceWorkers: 'block' });
    const failure = new Promise((_, reject) => {
      page.on('crash', () => reject(Error('Chromium renderer crashed')));
      page.on('pageerror', reject);
      page.on('console', message => { if (message.type() === 'error') reject(Error(message.text())); });
    });
    await Promise.race([capture(page, config), failure]);
  } finally {
    await browser.close();
  }
}

main().catch(error => { console.error(error); process.exitCode = 1; });
