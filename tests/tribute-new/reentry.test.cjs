const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const U=require('../../armada-universe-new.js');

function scene(){
  const b=loadBattle({modules:true});b.context.ArmadaUniverse=U;
  b.run(`
    battleTime=0;warT0=0;
    var planet={center:[0,-1050000,0],radius:1000000,atmoK:1};
    worldBodies=[planet];
    var craft=(y,vx=0,vy=0)=>({x:0,y,z:0,vx,vy,vz:0,slen:30,spd:60,spdMax:100,hp:100,hpMax:100});
    var section=(y,vx,vy)=>({...craft(y,vx,vy),t0:0,rad:22,extents:[20,8,12],ang:0,
      yaw:0,ax:[0,0,1],spin:.13,uid:1,integ:4,paintLength:220,life:180});
    function advance(n){for(let i=0;i<n;i++){battleTime+=1/30;stepBattleWrecks(battleTime,1/30);}}
    var requests=[];cinemaEvent=(...args)=>requests.push(args);
  `);
  return b;
}
test('high and low orbits are reproducible and measure altitude from the rendered world',()=>{
  const {systems}=U.galaxy(),site=6,s=systems[site],heights=[];
  for(let seed=1;seed<=24;seed++){
    const origin=U.battleOrigin(site,seed);
    assert.deepEqual(U.battleOrigin(site,seed),origin);
    const {worlds}=U.engineSystem(site,36000,null,origin);
    const home=worlds.find(w=>w.sys===site&&w.role==='home');
    const clearance=Math.hypot(...home.center)-home.radius*(1+U.ATMO);
    assert.ok(clearance>1500&&Math.abs(origin[1]-s.planet[1]+home.center[1])<.01);
    assert.equal(home.atmoK,s.biome.atmoK);
    assert.ok(worlds.every(w=>w.role!=='sun'||w.atmoK===0));
    heights.push(clearance);
  }
  assert.ok(Math.min(...heights)<6000&&Math.max(...heights)>50000);
});

test('a loss in high orbit follows gravity without inventing plasma or a camera cue',()=>{
  const b=scene();
  b.run(`var w=section(70000,70,12);w.disabled=true;wrecks=[w];advance(630);`);
  assert.ok(b.run('!entryState(w,battleTime)&&!requests.length&&!w.shatter&&w.y>67000&&w.vy<0&&w.vx>69'));
  b.run('worldBodies=[];var vx=w.vx,vy=w.vy;advance(90)');
  assert.ok(b.run('w.vx===vx&&w.vy===vy&&!w.entry'));
});

test('air respects the actual body centre, the atmosphere boundary, airless moons and the speed of each hull',()=>{
  const b=scene();
  b.run(`
    worldBodies=[{...planet,center:[1050000,0,0]},{...planet,atmoK:0},{...planet,kind:5}];
    var high=craft(-4000,3400),edge=craft(0,2400),slow=craft(0,40),hot=craft(0,2200);
    slow.x=hot.x=5000;
    for(let i=0;i<30;i++)for(const o of [high,edge,slow,hot])applyAtmosphere(o,i/30,1/30);
  `);
  assert.ok(b.run('!high.entry&&!edge.entry&&high.vx===3400&&slow.entry.heat===0'));
  assert.ok(b.run('hot.entry.heat>.65&&hot.vx<2200&&hot.vx>0&&hot.speed3d===hot.v&&hot.entry.flow[0]===1'));
  b.run('hot.x=-100;var peak=hot.entry.heat;applyAtmosphere(hot,1,1/30);');
  assert.ok(b.run('hot.entry.heat<peak&&hot.entry.heat>peak*.96&&hot.entry.density===0'));
  b.run('for(let i=1;i<420;i++)applyAtmosphere(hot,1+i/30,1/30);');
  assert.ok(b.run('!hot.entry&&hot.hp===100'));
});

test('a grazing trajectory can leave the air while a steep dive at the same speed builds heat and load',()=>{
  const b=scene();
  b.run(`
    var skim=craft(-800,2400),dive=craft(-800,0,-2400);
    for(let i=0;i<90;i++)for(const o of [skim,dive]){
      o.x+=o.vx/30;o.y+=o.vy/30;applyAtmosphere(o,i/30,1/30);
    }
    var peaks=[skim.entry.heat,dive.entry.heat];
  `);
  assert.ok(b.run('peaks[1]>peaks[0]+.25&&dive.entry.stress>skim.entry.stress&&dive.speed3d<skim.speed3d'));
  b.run('skim.vy=800;for(let i=90;i<330;i++){skim.y+=skim.vy/30;applyAtmosphere(skim,i/30,1/30)}');
  assert.ok(b.run('skim.y>0&&skim.hp===100&&(!skim.entry||skim.entry.heat<.04)'));
});

test('a tow holds a disabled hull up, release restores gravity and an atmospheric section is still solid',()=>{
  const b=scene();
  b.run(`
    var w=section(85,0,0);w.towedBy=0;w.disabled=true;wrecks=[w];advance(240);
  `);
  assert.ok(b.run('w.y===85&&w.vy===0&&!w.entry'));
  b.run('w.towedBy=null;advance(180)');
  assert.ok(b.run('w.y<0&&w.entry.density>0&&w.entry.heat===0&&!w.shatter'));
  b.run('w.vy=-2100;advance(45)');
  assert.ok(b.run('w.entry.heat>.45&&!w.shatter&&debrisHit([w.x-100,w.y,w.z],[w.x+100,w.y,w.z],w,battleTime)!=null'));
  b.run('advance(240)');
  assert.ok(b.run('w.shatter&&!requests.length'));
});

test('slow contact terminates a fall at the surface, and extreme cruise drag cannot reverse velocity',()=>{
  const b=scene();
  b.run(`
    var w=section(-49989,0,-10);wrecks=[w];advance(18);
    var fast=craft(-49500,0,-46000);
    applyAtmosphere(fast,1,1/30);
  `);
  assert.ok(b.run('w.shatter&&w.vy===0&&w.y> -50000&&fast.vy<0&&fast.vy> -46000&&fast.entry.flow[1]===-1'));
});

test('real helm flight heats on a fast plunge, can turn out, and a prolonged dive destroys a hull without awarding a kill',()=>{
  const b=scene();
  b.start(5,6,42,24);
  b.run(`endIntro();warT0=0;battleTime=10;
    worldBodies=[planet];var s=ships.find(t=>t.slen<75&&t.vao),enemy=ships.find(o=>o.side!==s.side);
    var kills=enemy.kills||0;
    Object.assign(s,{arr:true,grace:false,delay:0,x:0,y:-3500,z:0,yaw:0,pitch:0,roll:0,bodyQ:null,
      vx:2400,vy:0,vz:0,pilotCruise:true,pilotThrottle:1,spdMax:2400});
    for(let i=0;i<24;i++)pilotStep(s,battleTime+=1/30,1/30);
    var peak=s.entry.heat;
    s.vy=2200;s.vx=0;keys.add('z');
    for(let i=0;i<100;i++)pilotStep(s,battleTime+=1/30,1/30);
  `);
  assert.ok(b.run('peak>.5&&s.y>0&&s.entry.heat<peak&&!s.dead'));
  b.run(`s.lastHit=enemy.id;s.y=-34500;s.vy=-2850;
    for(let i=0;i<240&&!s.dead;i++)pilotStep(s,battleTime+=1/30,1/30);`);
  assert.ok(b.run('s.dead&&!requests.length&&(enemy.kills||0)===kills'));
});
