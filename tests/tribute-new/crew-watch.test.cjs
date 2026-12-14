const test=require('node:test'),assert=require('node:assert/strict');
const {loadBattle}=require('./headless-battle.cjs');
const crew=require('../../armada-crew-new.js');

function page(){
  const b=loadBattle({interactive:true,modules:true});
  b.context.ArmadaCrew={...crew,draw(){},drawInterior(){}};
  return b;
}
function launch(b,code=null,race=6){
  b.run(`playDeal({...readDeal("42,8,${race},5,-1,-1"),crew:readCrew(${JSON.stringify(code)})})`);
  b.flush();
}
function click(b,id){b.elements.get(id).dispatch('click');}
function nextCut(b){
  // Run the camera on a fixed combat scene until the first automatic cut.
  const before=b.run('actionCamera.index');
  b.run(`for(let i=0;i<100&&actionCamera.index===${before};i++){
    battleTime+=.1;updateActionCamera(battleTime,.1);
  }
  updateCrewPortrait(battleTime,true)`);
  assert.equal(b.run('actionCamera.index'),before+1);
  return b.run('actionCamera.kind');
}

test('roster links validate the unsigned seed and uniform and round-trip both roles',()=>{
  const b=page();
  for(const code of ['0,0','4294967295,1']){
    const c=b.run(`readCrew("${code}")`);
    assert.deepEqual({...c},{seed:Number(code.split(',')[0]),flight:code.endsWith(',1')});
    assert.equal(b.run(`crewQuery({crew:readCrew("${code}")})`),'&crew='+code);
  }
  for(const bad of [null,'','1','-1,1','4294967296,0','1,2','42,01','9,1,1','8,0&other']){
    assert.equal(b.run(`readCrew(${JSON.stringify(bad)})`),null);
  }
  assert.equal(b.run('crewQuery({})'),'');
});

test('roster launch follows the chosen pilot on arrival, keeps the same ship across cuts and hands over the helm',()=>{
  const b=page();
  launch(b,'3699543011,1');
  const s=b.run('posting'),profile=crew.profile(3699543011,6,'',false);
  assert.equal(s.side,0);
  assert.ok(s.vao&&!s.hulls&&s.slen<180&&!s.convoy);
  assert.deepEqual(s.crewProfile,profile);
  b.run('followOnArrival()');
  assert.ok(b.run('crewPending&&watchedPilot()===null'));
  b.step(5);
  b.run('followOnArrival()');
  assert.ok(b.run('!crewPending&&watchedPilot()===posting&&actionCamera.aboard&&pilotId===null'));
  assert.equal(b.run('actionCamera.kind'),'captain');
  assert.equal(b.elements.get('crewTitle').textContent,profile.role+' '+profile.name);
  assert.match(nextCut(b),/^(capital|chase)$/);
  assert.equal(b.run('watchedPilot()'),s);
  assert.equal(b.elements.get('crewInset').hidden,false);
  assert.equal(nextCut(b),'cockpit');
  assert.equal(b.run('watchedPilot()'),s);
  assert.equal(b.elements.get('crewInset').hidden,true);
  click(b,'crewSwitch');
  assert.ok(b.run('!cinemaInteriorKind(actionCamera.kind)&&watchedPilot()===posting'));
  click(b,'crewHelm');
  assert.ok(b.run("watchMode==='fly'&&pilotId===posting.id&&sel===posting.id&&crewPanel.hidden"));
  click(b,'restartBattle');b.flush();
  assert.ok(b.run('crewPending&&pilotId===null'));
  assert.equal(b.run('posting.id'),s.id);
  assert.deepEqual(b.run('posting.crewProfile'),profile);
});

test('bridge posting and camera cuts preserve the original muster and combat rolls',()=>{
  const b=page();
  const muster=()=>b.run('JSON.stringify(ships.map(s=>[s.seed,s.side,s.delay,s.meta.klass]))');
  const rolls=()=>b.run('Array.from({length:5},()=>combatRandom())');
  launch(b);
  const original=muster(),expected=rolls();
  launch(b,'42,0');
  assert.equal(muster(),original);
  assert.ok(b.run('posting.side===0&&(posting.hulls||posting.slen>=180)'));
  assert.deepEqual(b.run('posting.crewProfile'),crew.profile(42,6,'',true));
  b.run('battleTime=12;posting.arr=true;posting.grace=false;followOnArrival()');
  nextCut(b);
  assert.deepEqual(rolls(),expected);
  click(b,'crewLeave');
  b.run('followOnArrival()');
  assert.ok(b.run("watchMode==='action'&&!watchedPilot()&&crewPanel.hidden"));
});

test('a cloaked arrival stays with the chosen pilot inside until the ship decloaks',()=>{
  const b=page();
  launch(b,'42,1',11);
  b.step(4);
  assert.ok(b.run('posting.arr&&!posting.grace&&posting.cloaked'));
  b.run('followOnArrival()');
  assert.ok(b.run("watchedPilot()===posting&&actionCamera.aboard&&actionCamera.kind==='captain'"));
  assert.equal(nextCut(b),'cockpit');
  click(b,'crewSwitch');
  assert.ok(b.run("watchedPilot()===posting&&posting.cloaked&&actionCamera.kind==='captain'"));
  assert.equal(b.elements.get('crewInset').hidden,true);
  b.run('posting.cloaked=false');
  assert.match(nextCut(b),/^(capital|chase)$/);
  assert.ok(b.run('watchedPilot()===posting&&actionCamera.aboard'));
  b.run('posting.cloaked=true;updateActionCamera(battleTime,.1);updateCrewPortrait(battleTime,true)');
  assert.ok(b.run('watchedPilot()===posting&&cinemaInteriorKind(actionCamera.kind)'));
});

test('a brief card visit ends after the cockpit, while Stay aboard follows until the ship is lost',()=>{
  const b=page();
  launch(b);
  b.run('battleTime=12;for(const s of ships){s.arr=true;s.grace=false} select(0)');
  click(b,'crewCamBtn');
  assert.ok(b.run("watchedPilot()===ships[0]&&actionCamera.kind==='captain'&&!actionCamera.aboard"));
  assert.equal(nextCut(b),'cockpit');
  nextCut(b);
  assert.ok(b.run("watchMode==='action'&&!actionCamera.visit&&crewPanel.hidden&&sel===null"));
  b.run('visitPilot(0)');
  assert.equal(b.elements.get('crewStay').hidden,false);
  click(b,'crewStay');
  assert.equal(b.elements.get('crewSwitch').hidden,false);
  assert.match(nextCut(b),/^(capital|chase)$/);
  assert.equal(nextCut(b),'cockpit');
  assert.ok(b.run('actionCamera.aboard&&watchedPilot()===ships[0]'));
  b.run('ships[0].dead=true;ships[0].deadT=battleTime;updateActionCamera(battleTime,.1);updateCrewPortrait(battleTime,true)');
  assert.ok(b.run("watchMode==='action'&&!actionCamera.visit&&!actionCamera.aboard&&crewPanel.hidden"));
  assert.equal(b.elements.get('toast').textContent,b.run('ships[0].crewProfile.name')+' · Ship lost');
});
