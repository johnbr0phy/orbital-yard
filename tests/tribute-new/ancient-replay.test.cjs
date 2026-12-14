const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

function scene(){
  const b=loadBattle({modules:true});
  b.run(`
    bc.ring=RP.createRing({maxShips:2,seconds:1});
    const testHull={x:0,y:0,z:0,yaw:0,roll:0,pitch:0,vao:{},dead:false,slen:100,race:17};
    ships=[{...testHull,id:0},{...testHull,id:1,x:1500}];
    const base={a:[36,0,0],b:[1500,0,0],race:17,foId:0,ancient:true,coherent:true,t0:5,wid:70,life:1};
    const lock={...base,foWindup:0,foLock:1,t0:4.9,progress:.25,foDuration:1.5,wid:2,life:.17};
    const primary={...base,foColumn:5,wid:135,life:2.2};
    const secondary={...base,a:[1500,0,0],b:[3000,-100,200],foColumn:5,foSatellite:true,wid:58,life:.95};
    const record=t=>bc.ring.record(t,ships,()=>true,replaySegments());
    function seek(t,clip){
      replayState={t,clip};replayApply();
      try{
        const fp=foMuz(ships[0],t);
        sphereVis=()=>true;drawAncientColumns(t,[],mat(),[0,0,3000],null);
        return JSON.stringify({beams,fp,instances:columnRenderer?.data.slice(0,24)});
      }finally{replayRestore();replayState=null;}
    }
  `);
  return b;
}

test('windup tracks both interpolated hulls between samples without changing live aims',()=>{
  const b=scene();
  b.run(`
    beams=[lock];record(5);
    ships[0].x=50;ships[1].y=100;
    beams=[primary,secondary];record(5.1);
    const saved=JSON.stringify(beams);
  `);
  const snap=JSON.parse(b.run('seek(5.08)'));
  assert.equal(snap.beams.length,1);
  assert.deepEqual(snap.beams[0].a,snap.fp);
  assert.ok(Math.abs(snap.beams[0].b[1]-80)<1e-5);
  assert.equal(snap.beams[0].foWindup,0);
  assert.equal(snap.instances[21],-1);
  assert.ok(Math.abs(snap.instances[22]-.37)<1e-5);
  assert.ok(b.run('JSON.stringify(beams)===saved&&beams[0]===primary&&ships[0].x===50&&ships[1].y===100'));
});

test('saved highlights preserve local timing, satellite origin and ordinary shot kinds after wrap',()=>{
  const b=scene();
  b.run(`
    beams=[primary,secondary,base,{...base,ion:true},{...base,coherent:false}];
    tracers=[{x:101,y:0,z:3,vx:220,vy:0,vz:0,race:1}];
    record(5);record(5.1);
    const clip=bc.ring.clip(5,5.1,[],{flashes:[]}),first=seek(5.08,clip);
    beams=[];tracers=[];for(let i=0;i<20;i++)record(6+i*.1);
  `);
  assert.ok(b.run('bc.ring.range()[0]>5.1&&seek(5.08,clip)===first'));
  const snap=JSON.parse(b.run('first'));
  const [main,sat,ordinary,ion,bolt]=snap.beams;
  assert.equal(snap.beams.length,5);
  assert.equal(main.foColumn,5);
  assert.equal(main.wid,135);
  assert.deepEqual(main.a,[36,0,0]);
  assert.ok(Math.abs(snap.instances[21]-.08/2.2)<1e-5);
  assert.ok(sat.foSatellite&&sat.foColumn===5&&sat.wid===58);
  assert.deepEqual(sat.a,[1500,0,0]);
  assert.ok(ordinary.coherent&&!ordinary.ancient&&ion.ion&&!bolt.coherent);
});

test('paired records cannot overflow the weapon budget or consume a following round',()=>{
  const b=scene();
  b.run(`
    beams=[{...lock,t0:-Infinity},...Array(599).fill(base),primary,base];
    tracers=Array(110).fill({x:1,y:2,z:3,vx:2,vy:0,vz:0,race:1});
    const seg=replaySegments();
  `);
  assert.equal(b.run('seg.length'),700);
  assert.ok(b.run('seg.every((s,i)=>s.length===8&&s.every(Number.isFinite)&&s[7]===(i<600?1:2))'));
});
