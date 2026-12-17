const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const {loadForge} = require('../../scripts/variety-lib.cjs');
const {loadBattle} = require('./headless-battle.cjs');

const banks = new Map([[23, /Culture/i], [24, /Idiran Empire/i], [25, /Affront/i]]);
const fleets = new Map([...banks, [26, /Vogon/i], [27, /Panspecific Galactic Culture/i]]);
const bands = [[0, 1], [2, 3], [4, 5, 6]];
const {worker, wrun, forge} = loadForge(path.join(__dirname, '../..'), {fast:true});
const build = wrun('raceBuild');

// Intersect one hull part along X at a socket's Y and Z. Keeping parts
// separate prevents a gap between outriggers from counting as solid hull.
function spanAt(triangles, [, y, z]) {
  let left = Infinity, right = -Infinity;
  for (let i = 0; i < triangles.length; i += 9) {
    const x0 = triangles[i], y0 = triangles[i+1], z0 = triangles[i+2];
    const ay = triangles[i+4]-y0, az = triangles[i+5]-z0;
    const by = triangles[i+7]-y0, bz = triangles[i+8]-z0;
    const det = ay*bz - az*by;
    if (Math.abs(det) < 1e-10) continue;
    const u = ((y-y0)*bz - (z-z0)*by)/det;
    const v = ((z-z0)*ay - (y-y0)*az)/det;
    if (u < -1e-6 || v < -1e-6 || u+v > 1.000001) continue;
    const x = x0 + u*(triangles[i+3]-x0) + v*(triangles[i+6]-x0);
    left = Math.min(left, x);
    right = Math.max(right, x);
  }
  return [left, right];
}

function checkSockets(ship, record) {
  const label = ship.meta.klass;
  const center = worker.centre(ship);
  const skin = ship.parts.filter(p => p.k !== 'tube')
    .map(p => worker.shipMeshQ({parts:[p], bb:ship.bb}, .65).t);
  assert.equal(record.guns.length, ship.muzzles.length, label);
  assert.equal(record.exhaust.length, ship.exhaust.length, label);
  for (const [ports, drive] of [[record.guns, false], [record.exhaust, true]]) {
    const kind = drive ? 'drive' : 'muzzle';
    assert.ok(ports.length, label+' missing '+kind);
    for (const port of ports) {
      assert.ok(port.every(Number.isFinite), label);
      const socket = ship.parts.find(p => p.k === 'tube' && !!p.driveGroup === drive &&
        p.b.every((value, axis) => Math.abs(value-center[axis]-port[axis]) < 1e-6));
      assert.ok(socket, label+' displaced '+kind);
      if (drive) assert.ok(port[3] > 0 && port[3] === socket.r2, label);
      assert.ok(skin.some(part => {
        const [left, right] = spanAt(part, socket.a);
        return left <= socket.a[0] && socket.a[0] <= right;
      }), label+' detached '+kind);
      assert.ok(skin.every(part => {
        const [aft, fore] = spanAt(part, socket.b);
        return drive ? socket.b[0] < aft : socket.b[0] > fore;
      }), label+' obstructed '+kind);
    }
  }
}

function checkHull(f, seed, band, hero = false) {
  const ship = build(f, seed, 0, hero, band);
  const {meta} = ship;
  assert.deepEqual(ship, build(f, seed, 0, hero, band), meta.klass+' is not repeatable');
  assert.ok(meta.nativeMuzzles && meta.architecture && meta.desig, meta.klass);
  assert.equal(worker.fleetBandOf(meta.length, f), band, meta.klass);
  assert.equal(worker.attachmentGroups(ship.parts).groups.length, 1, meta.klass);
  const {out, study} = forge({id:0, f, seed, hulls:0, band, hero});
  assert.equal(out.seed, seed, meta.klass+' required a band re-cut');
  assert.equal(out.hero, hero);
  for (const key of ['klass', 'desig', 'architecture']) assert.equal(out.meta[key], meta[key]);
  assert.ok(study > 20 && study < 4000, meta.klass+' study triangles '+study);
  assert.ok(out.mountSites.length > 0 && out.mountSites.length <= 64, meta.klass);
  for (const {v, i} of [out.mesh, out.low]) {
    assert.ok(v.length && v.every(Number.isFinite), meta.klass);
    assert.ok(i.length && i.length%3 === 0 && i.every(k => k*3 < v.length), meta.klass);
    const vertices = new Set();
    for (let j = 0; j < v.length; j += 3) vertices.add(v.subarray(j,j+3).join(','));
    for (const p of out.mountSites) assert.ok(vertices.has(p.join(',')), meta.klass+' floating mount');
  }
  checkSockets(ship, out);
  return meta;
}

for (const [f, name] of fleets) {
  test(name.source+' deals seven seeded classes and a flagship with seated sockets', () => {
    const classes = worker.EXTRA_CLASSES[f-18];
    assert.equal(classes.length, 7);
    assert.equal(new Set(classes).size, 7);
    for (const [band, types] of bands.entries()) {
      // Discover examples through the actual band selector instead of forcing
      // class IDs. A class missing from its muster pool must fail the test.
      const seen = new Set();
      for (let seed = 1; seed <= 128 && seen.size < types.length; seed++) {
        const type = build(f, seed, 0, false, band).meta.extraClass;
        assert.ok(types.includes(type), name.source+' unexpected type '+type+' in band '+band);
        if (seen.has(type)) continue;
        seen.add(type);
        assert.equal(checkHull(f, seed, band).klass, classes[type]);
      }
      assert.deepEqual(seen, new Set(types), name.source+' missing class in band '+band);
    }
    const flagship = checkHull(f, 42, 2, true);
    assert.equal(flagship.klass, classes[6]);
    assert.equal(flagship.desig, worker.NOVEL_FLEETS[f-23].flagship);
    assert.notEqual(flagship.desig, build(f, 42, 50, false).meta.desig);
  });
}

test('Novel fleets enter battle with one named flagship each, active AI and valid mounts', () => {
  const battle = loadBattle();
  for (const [a, b] of [[23, 24], [25, 23], [26, 27]]) {
    battle.start(a, b, 1987, 16);
    battle.step(.2);
    const ships = battle.run(`ships.map(s => ({
      race:s.race, side:s.side, hulls:s.hulls, meta:s.meta, hero:s.hero, profile:s.ai?.profile?.name,
      hp:s.hpMax, color:weaponProfile(s).color, guns:s.guns, exhaust:s.exhaust,
      barrels:shipBarrels(s), sites:s.mountSites, position:[s.x,s.y,s.z]
    }))`);
    for (const [side, f] of [a, b].entries()) {
      const classes = worker.EXTRA_CLASSES[f-18];
      assert.match(battle.run('RACE_DEFS['+f+'].name'), fleets.get(f));
      const navy = ships.filter(s => s.side === side);
      const heroes = navy.filter(s => s.hero);
      assert.equal(heroes.length, 1);
      assert.equal(heroes[0].meta.klass, classes[6]);
      assert.equal(heroes[0].meta.desig, worker.NOVEL_FLEETS[f-23].flagship);
      assert.ok(navy.some(s => s.hulls === 50 && s.meta.klass === classes[6]));
      assert.ok(navy.some(s => s.hulls === 10 && s.meta.klass === classes[5]));
      for (const s of navy) {
        assert.equal(s.race, f);
        assert.ok(classes.includes(s.meta.klass), s.meta.klass);
        assert.match(s.profile, fleets.get(f));
        assert.ok(s.hp > 0 && s.position.every(Number.isFinite), s.meta.klass);
        assert.ok(s.color.every(Number.isFinite) && s.color.some(x => x > 0), s.meta.klass);
        assert.ok(s.guns.length && s.exhaust.length, s.meta.klass);
        for (const p of s.barrels) {
          assert.ok(s.sites.some(q => q.every((x,i) => x === p[i])), s.meta.klass);
        }
      }
    }
  }
});

test('Ship Study imports the battle lighting and offers all 35 novel fleet classes', async () => {
  const fs=require('node:fs'),vm=require('node:vm');
  const read=name=>fs.readFileSync(path.join(__dirname,'../..',name),'utf8');
  const html=read('tribute-new-models.html');
  const study=html.slice(html.indexOf('<script>')+8,html.lastIndexOf('</script>'));
  const shaders=[],models=[],errors=[];
  let count=0;
  const noop=()=>{};
  const gl=new Proxy({
    shaderSource:(_,source)=>shaders.push(source),
    getShaderParameter:()=>true,getProgramParameter:()=>true,getExtension:()=>null,
    drawArrays:(_,start,n)=>{count=n;}
  },{get:(obj,k)=>obj[k]??noop});
  const ui={canvas:{getContext:()=>gl,clientWidth:380,clientHeight:420},
    model:{append:o=>models.push(o)},seed:{value:'42'},refit:{value:'auto',options:Array.from({length:8},()=>({}))},
    drive:{value:'auto',options:Array.from({length:4},()=>({}))}};
  await vm.runInNewContext(study,{
    URLSearchParams,location:{search:'?fleet=23&class=6'},clearTimeout,addEventListener:noop,
    console:{error:e=>errors.push(String(e))},
    document:{getElementById:id=>ui[id]??={},createElement:()=>({})},
    fetch:async()=>({ok:true,text:async()=>read('armada-war-tribute-new.html')})
  },{timeout:6000});
  assert.deepEqual(errors,[]);
  assert.match(ui.status.textContent,/GENERAL SYSTEMS VEHICLE/);
  assert.match(shaders[1],/vec3 hullFinishLight/);
  assert.equal(shaders.length,2);
  const classes=models.filter(o=>/^(The Culture|Idiran Empire|The Affront|Vogon Constructor Fleet|Panspecific Galactic Culture) · [A-Z]/.test(o.textContent));
  assert.equal(classes.length,35);
  for(const option of classes){
    count=0;ui.model.value=option.value;ui.model.onchange();
    assert.ok(ui.status.textContent.startsWith(option.textContent.split(' · ')[1]),option.textContent);
    assert.ok(count>0&&count%3===0);
  }
});

test('the simulated odds cover each new pairing with the published fleet ratings',()=>{
  const b=loadBattle({modules:true});
  assert.deepEqual(Array.from(b.run('FLEET_RATINGS')),require('../../bench/ratings/ratings.json').elo);
  for(const a of fleets.keys())for(let c=0;c<a;c++){
    const odds=b.run(`fleetOdds(${a},${c})`);
    assert.ok(odds>0&&odds<1);
  }
});
