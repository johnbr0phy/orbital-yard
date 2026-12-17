#!/usr/bin/env node
// Save the featured ship and each class from the actual Ship Study renderer.
// node scripts/capture-ship-study.cjs /tmp/study 26 27
// Optional environment variables: CHROMIUM_PATH, VIEW (e.g. rear), SEED.
const fs = require('node:fs');
const path = require('node:path');
const {chromium} = require('playwright');
const [out, ...ids] = process.argv.slice(2);
const view = process.env.VIEW || 'oblique', seed = Number(process.env.SEED || 42);

async function capture() {
  if (!out || !ids.length || ids.some(id => !/^\d+$/.test(id))) {
    throw Error('Usage: node scripts/capture-ship-study.cjs OUTPUT_DIR FLEET_ID [FLEET_ID ...]');
  }
  if (!['oblique','side','top','rear','front'].includes(view)) throw Error('Unknown Ship Study VIEW');
  if (seed !== (seed >>> 0)) throw Error('Expected an unsigned 32-bit SEED');
  fs.mkdirSync(out, {recursive:true});
  const executablePath = process.env.CHROMIUM_PATH || (fs.existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined);
  const browser = await chromium.launch({executablePath, args:['--enable-unsafe-swiftshader']});
  try {
    const page = await browser.newPage({viewport:{width:1250,height:1000}, reducedMotion:'reduce'});
    // Resolve the two same-origin files locally, without a separate web server.
    const origin = 'http://127.0.0.1/';
    for (const file of ['tribute-new-models.html', 'armada-war-tribute-new.html']) {
      await page.route(url => url.href.split('?')[0] === origin + file,
        route => route.fulfill({path:path.join(__dirname, '..', file)}));
    }
    for (const id of ids) {
      await page.goto(origin + 'tribute-new-models.html?fleet=' + id + '&class=hero');
      await page.waitForFunction(() => !document.querySelector('#status').textContent.startsWith('Loading'));
      const models = await page.evaluate(id => {
        const menu = document.querySelector('#model');
        const hero = menu.selectedOptions[0];
        if (hero?.value !== id || !hero.textContent.endsWith(' · featured ship')) {
          throw Error('Cannot load fleet ' + id + ' — ' + document.querySelector('#status').textContent);
        }
        const prefix = hero.textContent.split(' · ')[0] + ' · ';
        const classes = [...menu.options].filter(o => o.textContent.startsWith(prefix) &&
          o !== hero && !o.textContent.endsWith(' · working fleet hull'));
        return [hero, ...classes].map(o => ({label:o.textContent, value:o.value}));
      }, id);
      await page.locator('#seed').fill(String(seed));
      await page.locator('#view').selectOption(view);
      for (const [i, model] of models.entries()) {
        await page.locator('#model').selectOption(model.value);
        const {png, status} = await page.evaluate(() => {
          const canvas = document.getElementById('canvas');
          const gl = canvas.getContext('webgl2'), status = document.getElementById('status').textContent;
          if (!status.includes('triangles') || !gl || gl.getError() !== gl.NO_ERROR) throw Error(status);
          return {png:canvas.toDataURL('image/png').split(',')[1], status};
        });
        const file = path.join(out, [id, i ? i-1 : 'hero', view, seed].join('-') + '.png');
        const [fleet, label] = model.label.split(' · ');
        if (Number(id) >= 18 && i && !status.startsWith(label)) throw Error('Expected ' + model.label + ', got ' + status);
        fs.writeFileSync(file, Buffer.from(png, 'base64'));
        console.log(file, fleet, '·', status);
      }
    }
  } finally { await browser.close(); }
}

capture().catch(err => {console.error(err); process.exitCode = 1;});
