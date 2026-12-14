const test=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),systems=require('../../armada-systems-new.js'),{loadBattle}=require('./headless-battle.cjs');
test('world centers stay fixed and apparent size grows on approach',()=>{const w=systems.worlds(systems.generate(7),36000)[0],copy=JSON.stringify(w),d=Math.hypot(...w.center),start=[0,0,0],near=w.center.map(v=>v*(1-w.radius*1.2/d));assert.ok(systems.nearest([w],near).distance<systems.nearest([w],start).distance);assert.ok(w.radius/Math.hypot(...near.map((v,i)=>v-w.center[i]))>w.radius/d*2);assert.equal(JSON.stringify(w),copy);});
test('swept contacts stop cruise tunnelling and permit tangent flight',()=>{const body={center:[0,0,0],radius:100};const impact=systems.move([body],[-1000,0,0],[1000,0,0],5);assert.equal(impact.hit,body);assert.ok(impact.position[0]<=-105);assert.ok(Math.abs(impact.position[0]+105)<.01);const tangent=systems.move([body],[-106,0,0],[-106,50,0],5);assert.equal(tangent.hit,null);const inside=systems.move([body],[0,0,0],[0,0,0],5);assert.ok(Math.hypot(...inside.position)>=105);});
test('real helm can approach a generated world and stop at its surface',()=>{const b=loadBattle();b.run(fs.readFileSync(path.join(__dirname,'../../armada-systems-new.js'),'utf8'));b.start(5,6,42,24);assert.ok(b.run(`(()=>{const s=ships.find(s=>s.vao&&s.slen<100),world=worldBodies.find(b=>b.kind===2)||worldBodies[0];worldBodies=[world];s.x=s.y=s.z=0;s.pitch=Math.atan2(world.center[1],Math.hypot(world.center[0],world.center[2]));s.yaw=Math.atan2(world.center[2],world.center[0]);s.pilotThrottle=1;s.pilotCruise=true;s.v=0;const initial=worldClearance([0,0,0]).distance;for(let i=0;i<9000;i++)pilotStep(s,i/30,1/30);const remaining=worldClearance([s.x,s.y,s.z]).distance,margin=Math.max(s.nose||0,s.slen*.6)+4;return remaining<initial*.05&&remaining>=margin-.01&&remaining<margin+1&&!s.pilotCruise&&s.v===0;})()`));});
test('depth and camera transforms use real planetary positions',()=>{
  const html=fs.readFileSync(path.join(__dirname,'../../armada-war-tribute-new.html'),'utf8');
  assert.match(html,/CU.pos,c3.x,c3.y,c3.z/);
  assert.doesNotMatch(html,/CU.pos,c3.x\+cam.ex/);
  const opaque=html.indexOf('drawWorlds(m,now,false)'),ships=html.indexOf('/* the combatants */'),air=html.indexOf('drawWorlds(m,now,true)');
  assert.ok(opaque>=0&&opaque<ships&&ships<air);
  // The planets and hulls share scene depth through both drawing passes.
  assert.doesNotMatch(html.slice(opaque,air),/gl\.clear\([^)]*DEPTH_BUFFER_BIT|gl\.clearBufferfv\(gl\.DEPTH\b/);
  // A separate depth-only clear is valid on the light's shadow target.
  for(const clear of html.matchAll(/gl\.clear\(\s*gl\.DEPTH_BUFFER_BIT\s*\)/g)){
    const start=html.lastIndexOf('\nfunction ',clear.index);
    const before=html.slice(start,clear.index),after=html.slice(clear.index,html.indexOf('\n}',clear.index));
    assert.match(before,/^\nfunction drawHullShadows\(/);
    assert.match(before.slice(before.lastIndexOf('gl.bindFramebuffer')),/^gl\.bindFramebuffer\(gl\.FRAMEBUFFER,map\.fbo\)/);
    assert.match(after,/gl\.bindFramebuffer\(gl\.FRAMEBUFFER,null\)/);
  }
});
