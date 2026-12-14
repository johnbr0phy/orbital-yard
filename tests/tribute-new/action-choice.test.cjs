const test = require('node:test');
const assert = require('node:assert/strict');
const {loadBattle} = require('./headless-battle.cjs');

function scene(renderer,interactive=false) {
  const b = loadBattle({renderer,interactive});
  b.run(`
    warT0=0; battleTime=20; warSeed=77;
    const cut={clock:20,index:4,kindAt:{},history:[],lastWide:0};
    function pick(){return cinemaChoose(cut,ships,battleTime);}
    function pair(){const c=pick();return [c.subject,c.partner].sort().join(',');}
    function beam(from,target){beams.push({from,target,t0:19.9,life:.6,coherent:true});}
    ships.length=0;
    for(let i=0;i<4;i++){
      const side=i%2;
      ships.push({id:i,side,race:side,arr:true,vao:{},slen:60,
        x:side?240:-240,y:0,z:i<2?0:2000,yaw:side?Math.PI:0,v:100,
        mark:i^1,lastFire:20,hurtT:-100});
    }
  `);
  return b;
}

test('only live, launched effects with identified opponents create contacts', () => {
  for(const renderer of ['native','three']){
    const b=scene(renderer);
    for(const [list,field] of [['missiles','tgt'],['plasmas','seek'],['tracers','target']]){
      const states=b.run(`(()=>{
        const p={from:2,${field}:1,t0:17,life:4};
        ${list}.push(p);
        const count=(now=20)=>cinemaExchanges(ships,now).size;
        const result=[count(16),count(21)];
        for(const flag of ['pending','launch','dead']){
          p[flag]=true;result.push(count());p[flag]=false;
        }
        p.${field}=0;result.push(count());
        p.${field}=1;ships[1].cloaked=true;result.push(count());ships[1].cloaked=false;
        const contacts=cinemaExchanges(ships,20);
        result.push(contacts.get(1).other.id,contacts.get(2).other.id,pair());
        ${list}.pop();return result;
      })()`);
      assert.deepEqual(Array.from(states),[0,0,0,0,0,0,0,2,1,'1,2'],list);
    }
  }
});

test('a contested pass remains eligible when each ship has a stronger individual contact', () => {
  const b=scene();
  const result=b.run(`(()=>{
    beam(0,3);beam(1,2);
    tracers.push({from:0,target:1,t0:19.8},{from:1,target:0,t0:19.8});
    const links=cinemaExchanges(ships,20);
    return [links.get(0).other.id,links.get(1).other.id,pair()];
  })()`);
  assert.deepEqual(Array.from(result),[3,2,'0,1']);
});

test('the cut favours a fast crossing over equally active ships pulling apart', () => {
  const b=scene();
  b.run(`
    beam(0,1);beam(2,3);
    ships[0].vx=-120;ships[1].vx=120;
    ships[2].vz=-150;ships[3].vz=150;
  `);
  assert.equal(b.run('pair()'),'2,3');
});

test('untagged streaks favour the pair they cross without being assigned an opponent', () => {
  const b=scene();
  b.run('beam(0,1);beam(2,3);');
  const before=b.run('pair()');
  const expected=before==='0,1'?'2,3':'0,1';
  b.run(`for(let i=0;i<8;i++)tracers.push({from:1,x:i*10,y:0,z:${expected==='2,3'?2000:0},t0:19.9});`);
  assert.equal(b.run('pair()'),expected);
  assert.equal(b.run('beams.length=0;cinemaExchanges(ships,20).size'),0);
});

test('put the small ship in front when the reverse angle would show a speck', () => {
  const b=scene();
  b.run('ships.length=2;ships[0].slen=450;ships[1].slen=12;ships[1].v=180;beam(0,1);');
  const shot=b.run('pick()');
  assert.deepEqual([shot.kind,shot.subject,shot.partner],['chase',1,0]);
});

test('an isolated high-scoring story cannot override a live exchange', () => {
  const b=scene();
  b.run(`
    ships.forEach(s=>s.lastFire=-100);
    storyCandidates=()=>[{kind:'squad',subject:3,partner:null,score:200}];
    beam(0,1);
  `);
  assert.equal(b.run('pair()'),'0,1');
  assert.equal(b.run('beams.length=0;pick().kind'),'squad');
});

test('multiple effects from one direction do not outweigh actual return fire', () => {
  const b=scene();
  b.run('for(let i=0;i<25;i++)beam(0,1);beam(2,3);beam(3,2);');
  assert.equal(b.run('pair()'),'2,3');
});

test('hiding the HUD keeps automatic cuts outside until the cabin can be seen', () => {
  for(const renderer of ['native','three']){
    const b=scene(renderer,true);
    b.run(`
      window.ArmadaCrew={drawInterior(){}};
      beam(0,1);
      Object.assign(cut,{kind:'chase',subject:0,partner:1,clock:60,lastWide:45});
      document.body.classList.add('noui');
    `);
    const shot=b.run('pick()');
    assert.ok(['chase','duel','capital'].includes(shot.kind));
    assert.deepEqual([shot.subject,shot.partner].sort(),[0,1]);
    assert.equal(b.run("document.body.classList.remove('noui');pick().kind"),'captain');
  }
});

test('a wide reset favours a readable exchange over tiny ships in a dispersed group', () => {
  const b=scene();
  b.run(`
    beam(0,1);beam(2,3);
    ships[0].slen=ships[1].slen=20;
    ships[2].slen=320;ships[3].slen=600;
    cut.clock=42;
  `);
  const shot=b.run('pick()');
  assert.deepEqual([shot.kind,shot.subject,shot.partner],['top',2,3]);
});
