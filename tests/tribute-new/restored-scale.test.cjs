const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

const link = '42,24,5,6,20,-1';
function phone(search = '', storage) {
  return loadBattle({
    modules:true, interactive:true, width:390, height:844, coarse:true,
    userAgent:'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Mobile Safari',
    search, storage
  });
}

function preferences() {
  const values = new Map();
  return {
    getItem:key => values.get(key) ?? null,
    setItem:(key,value) => values.set(key,String(value))
  };
}

test('an iPhone starts with 600 slots per fleet even at low graphics quality', () => {
  const b = phone();
  assert.equal(b.run('perFleet'),600);
  assert.equal(b.elements.get('pick').querySelector('[data-n="600"]').getAttribute('aria-pressed'),'true');
  b.run('setQuality("low",false);pickMain=[5,6];pickAlly=[-1,-1];warSeed=1234;startWar(false)');
  // The roster exists before the asynchronous mesh work finishes.
  assert.equal(b.run('currentDeal.size'),600);
  assert.deepEqual(Array.from(b.run('counts')),[601,541]);
  assert.equal(b.run('ships.length'),1142);
});

test('a Curate War size survives reload and a URL override does not overwrite it', () => {
  const storage = preferences();
  const b = phone('',storage);
  b.elements.get('menuCurate').dispatch('click');
  b.elements.get('pick').querySelector('[data-n="100"]').dispatch('click');
  assert.equal(storage.getItem('tributeFleetSize'),'100');
  assert.equal(phone('',storage).run('perFleet'),100);
  const override = phone('?size=73',storage);
  override.elements.get('menuQuick').dispatch('click');
  assert.equal(override.run('currentDeal.size'),73);
  assert.equal(storage.getItem('tributeFleetSize'),'100');
});

test('replay keeps the shared start and rematch keeps its size, opponents and ally', () => {
  const b = phone('?battle='+link);
  assert.equal(b.run('dealCode(currentDeal)'),link);
  const roster = b.run('JSON.stringify(ships.map(s=>[s.side,s.seed]))');
  b.elements.get('restartBattle').dispatch('click');
  assert.equal(b.run('dealCode(currentDeal)'),link);
  assert.equal(b.run('JSON.stringify(ships.map(s=>[s.side,s.seed]))'),roster);
  b.flush();
  b.run(`endIntro();battleTime=warT0+47.4;declareWinner(0,"annihilation",battleTime);
    afterFrame(10,1/30);afterFrame(18,1/30)`);
  b.elements.get('bcEnd').querySelector('[data-end="restart"]').dispatch('click');
  assert.notEqual(b.run('currentDeal.seed'),42);
  assert.equal(b.run('currentDeal.size'),24);
  assert.deepEqual(Array.from(b.run('sideRace')),[5,6]);
  assert.deepEqual(Array.from(b.run('currentDeal.allies')),[20,-1]);
  assert.equal(b.run('ships.length'),50);
  b.run('spectacleWar(true)');
  assert.equal(b.run('currentDeal.size'),600);
});

test('curating the next war leaves the active battle’s reinforcements at the shared size', () => {
  const b = phone('?battle='+link);
  b.flush();
  b.elements.get('bCurate').dispatch('click');
  const pick = b.elements.get('pick');
  assert.equal(pick.querySelector('[data-n="600"]').getAttribute('aria-pressed'),'true');
  pick.querySelector('[data-n="300"]').dispatch('click');
  b.elements.get('pickBack').dispatch('click');
  b.run(`battleTime=30;
    for(const s of ships){s.arr=true;s.grace=false;s.delay=-1;}
    for(const s of ships.filter(s=>s.side===0).slice(0,-2)){s.dead=true;counts[0]--;}
    maybeCallAlly(battleTime);`);
  assert.equal(b.run('dealCode(currentDeal)'),link);
  assert.equal(b.run('reliefBatches[0].ids.length'),25); // 24 slots plus the hero
  b.run('randomWar()');
  assert.equal(b.run('currentDeal.size'),300);
});

for (const next of ['randomWar()', 'spectacleWar(true)']) {
  test(next+' uses the preferred size after a shared battle instead of inheriting its 24 slots', () => {
    for (const [saved,query,expected] of [[null,'',600],[150,'',150],[100,'&size=73',73]]) {
      const storage = preferences();
      if (saved !== null) storage.setItem('tributeFleetSize',saved);
      const b = phone('?battle='+link+query,storage);
      assert.equal(b.run('dealCode(currentDeal)'),link);
      b.run('playDeal(currentDeal)');
      assert.equal(b.run('currentDeal.size'),24);
      b.run(next);
      assert.equal(b.run('currentDeal.size'),expected);
      assert.equal(storage.getItem('tributeFleetSize'),saved === null ? null : String(saved));
    }
  });
}
