#!/usr/bin/env node
// node scripts/lod-scene.cjs [fleet-a fleet-b perFleet]
// Count hull submissions through the native frame loop and real worker meshes.
// Capture the same settled formation in each shot, without arrivals, fades,
// combat or a moving camera. This measures geometry and draw calls, not FPS.
const {loadBattle} = require('../tests/tribute-new/headless-battle.cjs');
const scenes = process.argv.length > 2 ? [process.argv.slice(2).map(Number)]
  : [[10,11,540],[6,5,300],[26,27,360]];
for (const [a,b,size] of scenes) {
  if (![a,b,size].every(Number.isInteger) || size < 1 || a < 0 || b < 0 || a===b) throw Error('Expected two distinct fleet IDs and perFleet');
  const battle = loadBattle({width:1600,height:900,modules:true,realHullMeshes:true,search:'?quality=high&post=0'});
  if (Math.max(a,b) >= battle.run('RACE_DEFS.length')) throw Error('Unknown fleet ID');
  const total = battle.start(a,b,42,size);
  battle.run(`
    endIntro();sel=null;watchMode='free';watchGoal=null;updateWatchCamera=()=>{};shakeView=()=>{};
    battleTime=warT0+45;warClock.setRate(0);lastT=1;
    for(const s of ships){s.arr=true;s.delay=0;s.gate=null;}
    const meshLevels=new Map(ships.map(s=>[s.vao,'full']));
    for(const g of distantShips().groups.values()){
      meshLevels.set(g.vao,'middle');
      if(g.farVAO&&g.farVAO!==g.vao)meshLevels.set(g.farVAO,'far');
    }
    // This hook runs once for every hull that survives frustum culling.
    // It checks that a tier change neither omits nor doubles a submission.
    let boundMesh,countsByLevel,visible;
    const queueBurn=queueFleetBurn;
    queueFleetBurn=(...args)=>{visible++;return queueBurn(...args);};
    gl.bindVertexArray=v=>{boundMesh=meshLevels.get(v);};
    gl.drawElements=gl.drawElementsInstanced=(mode,n,type,off,instances=1)=>{
      if(!boundMesh)return;
      const c=countsByLevel[boundMesh];
      c.draws++;c.hulls+=instances;c.triangles+=n*instances/3;
    };
    function lodShot(range,tier,cloak){
      const group=range>=12000?ships:ships.filter(s=>s.side===0);
      const ctr=['x','y','z'].map(k=>group.reduce((sum,s)=>sum+s[k],0)/group.length);
      const az=-1.26,el=-.35;
      cam.yaw=az;cam.pitch=el;
      cam.ex=ctr[0]-range*Math.cos(az)*Math.cos(el);
      cam.ey=ctr[1]-range*Math.sin(el);
      cam.ez=ctr[2]-range*Math.sin(az)*Math.cos(el);
      setQuality(tier,false);
      for(const s of ships){
        s.cloakAmt=cloak&&!s.hulls&&s.side===1?1:0;
        delete s.coarseHull;delete s.tinyHull;delete s.lodAt;
      }
      const empty=()=>({draws:0,hulls:0,triangles:0});
      countsByLevel={full:empty(),middle:empty(),far:empty()};
      visible=0;frame(1040);
      return {levels:countsByLevel,visible};
    }
  `);
  for (const tier of ['high','medium','low']) for (const range of [14000,7000,4000,1200]) {
    for (const cloak of b===11 ? [false,true] : [false]) {
      const {levels,visible} = battle.run(`lodShot(${range},"${tier}",${cloak})`);
      const sum = key => Object.values(levels).reduce((n,v)=>n+v[key],0);
      if (sum('hulls') !== visible) throw Error('Submitted '+sum('hulls')+' of '+visible+' visible hulls');
      console.log(JSON.stringify({a,b,size,tier,range,cloak,total,visible,draws:sum('draws'),triangles:sum('triangles'),...levels}));
    }
  }
}
