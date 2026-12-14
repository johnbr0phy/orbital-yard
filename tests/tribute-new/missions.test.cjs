const test=require("node:test"),assert=require("node:assert/strict");
const {loadBattle}=require("./headless-battle.cjs");
const page=()=>loadBattle({modules:true,interactive:true,userAgent:"A real browser"});

test("curated convoy and openings survive editing and restarting without affecting quick battles",()=>{
  const b=page();
  b.run("pickMain=[0,1];perFleet=12");
  for(const [id,value] of [["missionKind","CONVOY1"],["planA","AMBUSH"],["planB","PINCER"]]){
    const e=b.elements.get(id);e.value=value;e.dispatch("change");
  }
  assert.match(b.elements.get("missionHint").textContent,/second fleet/);
  b.elements.get("pickGo").dispatch("click");b.flush();
  const check=()=>{
    assert.equal(b.run("orderQuery(currentDeal.force)"),"&objective=CONVOY&escort=2&plan=AMBUSH,PINCER");
    assert.equal(b.run("battleAI.story.objective.kind"),"CONVOY");
    assert.equal(b.run("battleAI.story.objective.side"),1);
    assert.equal(b.run("battleAI.story.sides.map(x=>x.plan.kind).join()"),"AMBUSH,PINCER");
    assert.ok(b.run("battleAI.story.objective.ids.every(id=>ships[id].convoy&&ships[id].side===1)"));
  };
  check();
  b.elements.get("missionKind").value="STATION";b.elements.get("planA").value="";
  b.elements.get("restartBattle").dispatch("click");b.flush();check();
  b.run("randomWar()");assert.equal(b.run("currentDeal.force"),null);
});

test("specialist fleets without escorts can play a convoy without risking their flagship",()=>{
  const b=page();
  b.run("pickMain=[17,17];warSeed=492;startWar(false,-1,null,battleOrders('CONVOY',[],0))");b.flush();
  assert.equal(b.run("battleAI.story.objective.ids.length"),4);
  assert.equal(b.run("ships[battleAI.story.sides[0].flag].convoy"),undefined);
  assert.equal(b.run("battleAI.story.objective.need"),2);
  b.run("battleAI.story.objective.saved=1;updateObjectiveChip(battleTime)");
  assert.match(b.elements.get("bcObjective").textContent,/▲ Convoy.*1\/2 safe/);
});

test("mission display reports both fleets, limits station points and hides for replays",()=>{
  const b=page();
  b.run("pickMain=[0,1];perFleet=12;startWar(false,-1,null,battleOrders('STATION'))");b.flush();
  b.run("battleAI.story.objective.progress=[2.5,89.5];updateObjectiveChip(battleTime)");
  const chip=b.elements.get("bcObjective");
  assert.equal(chip.hidden,false);assert.match(chip.textContent,/▲ 2 .*◆ 89 .*90/);
  b.run("battleAI.story.objective.kind='FLAGSHIP';updateObjectiveChip(battleTime)");
  assert.match(chip.textContent,/▲ 100%.*◆ 100%/);
  b.run("replayState={};updateObjectiveChip(battleTime)");assert.equal(chip.hidden,true);
});

test("orders preserve automatic slots and reject invalid values",()=>{
  const b=page();
  assert.equal(b.run("orderQuery(battleOrders('JUNK',['bad','OTHER'],8))"),"");
  assert.equal(b.run("orderQuery(battleOrders('FLAGSHIP',[null,'RAID'],0))"),"&objective=FLAGSHIP&plan=,RAID");
  assert.equal(b.run("orderQuery(battleOrders('CONVOY',null,0))"),"&objective=CONVOY&escort=1");
  assert.equal(b.run("orderQuery(battleOrders('CONVOY',null,7))"),"&objective=CONVOY");
});
