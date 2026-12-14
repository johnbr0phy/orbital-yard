const test=require("node:test"),assert=require("node:assert/strict");
const plot=require("../../assets/tribute/map.js");
const {loadBattle}=require("./headless-battle.cjs");

test("the map frames both fleets and the whole control zone, hiding unavailable ships",()=>{
  const base={arr:true,vao:true,side:0,x:11000,z:-8200};
  const ships=[base,{...base,x:-6000,z:0,side:1,convoy:true},
    ...[{cloaked:true},{dead:true},{arr:false},{vao:null},{reliefPending:true}].map(s=>({...base,...s}))];
  const {dots,point,scale}=plot.project(ships.map((s,id)=>({...s,id})),
    {kind:"STATION",point:[750,0,1200]},[0,-1],800,460);
  assert.deepEqual(dots.map(d=>d.id),[0,1]);
  assert.ok(dots[0].flag&&dots[1].convoy);
  for(const {x,y} of dots)assert.ok(x>20&&y>20&&x<780&&y<440);
  assert.ok(Math.min(point.x,point.y,800-point.x,460-point.y)>2600*scale);
});

test("touch selection is measured in display pixels and prefers nearby objectives",()=>{
  const dots=[{id:5,x:25,y:20},{id:0,x:32,y:20,flag:true}];
  assert.equal(plot.pick(dots,25,20,2),0);
  assert.equal(plot.pick(dots,25,20,1),5);
  assert.equal(plot.pick(dots,80,20,2),null);
});

test("the map is live only when open, follows a ship and yields to menus and replays",()=>{
  const b=loadBattle({modules:true,interactive:true,userAgent:"A real browser"});
  let draws=0;
  b.context.FleetPlot={...plot,draw(...args){draws++;return plot.draw(...args);}};
  b.run("pickMain=[0,1];perFleet=12;startWar(false,-1,null,battleOrders('STATION',['AMBUSH','HOLD']))");
  b.flush();
  const get=id=>b.elements.get(id),toggle=()=>get("missionToggle").dispatch("click");
  const panel=get("missionPanel"),canvas=get("missionPlot");
  canvas.width=800;canvas.height=460;
  canvas.getBoundingClientRect=()=>({left:35,top:60,width:400,height:230});
  b.run("ships[0].arr=true;updateObjectiveChip(battleTime)");
  assert.equal(draws,0);
  toggle();assert.equal(draws,1);
  assert.equal(get("missionPlanA").textContent,"Ambush");
  assert.equal(get("missionPlanB").textContent,"Hold the line");
  b.run("battleAI.story.objective.holder=1;battleAI.story.sides[1].plan.kind='RAID';updateObjectiveChip(battleTime)");
  assert.match(get("missionDetail").textContent,/◆ controls/);
  assert.equal(get("missionPlanB").textContent,"Hit and run");
  const dot=b.run("missionDots.find(d=>d.id===0)");
  canvas.dispatch("click",{clientX:35+dot.x/2,clientY:60+dot.y/2});
  assert.equal(b.run("sel"),0);assert.equal(b.run("watchMode"),"follow");
  assert.ok(panel.hidden);
  toggle();get("missionAction").dispatch("click");
  assert.equal(b.run("watchMode"),"action");assert.ok(panel.hidden);
  toggle();b.dispatch("keydown",{key:"Escape",preventDefault(){}});
  assert.ok(panel.hidden);assert.equal(get("missionToggle").getAttribute("aria-expanded"),"false");
  for(const [open,close] of [["openPicker()","closePicker()"],["openHelp()","closeHelp()"],["setNoUi(true)","setNoUi(false)"],["replayState={}","replayState=null"],["winner=0","winner=null"]]){
    toggle();assert.equal(panel.hidden,false);
    const before=draws;
    b.run(open+";updateObjectiveChip(battleTime)");
    assert.equal(panel.hidden,true);assert.equal(draws,before);
    b.run(close+";updateObjectiveChip(battleTime)");
  }
});
