const test=require('node:test');
const assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');

// Two pairs on separate decks. Each pair has enough clearance to miss the
// collision predictor, yet would converge on one track during a search.
function approaches(){
  const b=loadBattle();
  b.start(10,11,42,18);
  b.run(`
    intro=null;warT0=0;battleTime=1;
    const cruisers=ships.filter(s=>s.race===10&&s.squad<0&&s.slen>=300&&!s.hulls).slice(0,2);
    const scouts=ships.filter(s=>s.race===10&&s.squad<0&&s.gunboat&&s.slen<150).slice(0,2);
    const pack=cruisers.concat(scouts);
    for(const s of ships)s.dead=!pack.includes(s);
    pack.forEach((s,i)=>{
      const big=i<2,L=big?400:110;
      Object.assign(s,{x:0,y:big?1000:-1000,z:(i%2?1:-1)*(big?120:68),yaw:0,pitch:0,roll:0,delay:-5,arr:true,
        slen:L,exL:L*.5,exY:L*.1,exZ:L*.22,rad:L*.55,grace:false,v:75,vx:75,vy:0,vz:0,
        spd:75,spdMax:90,turn:.15,bodyTurn:.18,bodyQ:null});
    });
    battleAI.destination=s=>({goal:[6000,s.slen>300?1000:-1000,0],boost:1,mode:'SEARCH',target:-1});
  `);
  assert.equal(b.run('pack.length'),4);
  return b;
}

test('Federation capitals and independent gunboats open parallel tracks without braking',()=>{
  const b=approaches();
  let capitalGap=240,boatGap=136;
  for(let second=1;second<=9;second++){
    b.step(1);
    const [port,starboard,left,right]=b.run('pack');
    assert.ok(starboard.z-port.z>=capitalGap&&right.z-left.z>=boatGap,'no weaving back across a neighbor');
    capitalGap=starboard.z-port.z;boatGap=right.z-left.z;
    for(const s of [port,starboard,left,right]){
      assert.ok(Math.abs(s.yaw)<.24&&s.x>second*65,'maintain forward progress');
      assert.ok(!s.trafficGoal&&s.avBrake===1,'save braking for actual collision risks');
    }
  }
  assert.ok(capitalGap>425&&boatGap>220);
});

test('squad slots, other fleets and actual collision predictions retain priority',()=>{
  const b=approaches();
  b.run(`
    scouts[0].squad=1;
    cruisers[0].z=-110;cruisers[1].z=110;cruisers[1].vz=-10;
    prepareTraffic(1);for(const s of pack)trafficPilot(s,1);
  `);
  assert.ok(b.run('!scouts[0].cruiserRoom&&!!scouts[1].cruiserRoom'));
  assert.ok(b.run('cruisers.every(s=>!s.cruiserRoom&&s.trafficGoal&&s.trafficBrake<1)'));
  b.run('scouts[0].squad=-1;scouts[1].race=11;prepareTraffic(2);for(const s of scouts)trafficPilot(s,2)');
  assert.ok(b.run('scouts.every(s=>!s.cruiserRoom)'));
});
