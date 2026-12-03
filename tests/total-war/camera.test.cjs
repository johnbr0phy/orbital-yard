const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const vm=require('node:vm');
const path=require('node:path');

// Run the page controller, with only renderer import and automatic boot removed.
function harness(){
  const elements=new Map(),handlers=new Map();
  function element(id){
    if(!elements.has(id))elements.set(id,{open:false,style:{},attributes:{},
      setAttribute(key,value){this.attributes[key]=value;},
      addEventListener(type,fn){handlers.set(id+':'+type,fn);},
      showModal(){this.open=true;},close(){this.open=false;}});
    return elements.get(id);
  }
  const document={hidden:false,getElementById:element,addEventListener(type,fn){handlers.set('document:'+type,fn);}};
  const context=vm.createContext({document,performance:{now:()=>1000},
    crypto:{getRandomValues:a=>{a[0]=1;return a;}},matchMedia:()=>({matches:false}),
    ArmadaTotalWarFleets:require('../../armada-total-war-fleets.js'),
    ArmadaTotalWarState:require('../../armada-total-war-state.js'),
    window:{addEventListener(type,fn){handlers.set('window:'+type,fn);}}});
  const source=fs.readFileSync(path.join(__dirname,'../../armada-total-war.js'),'utf8')
    .replace(/^import .*;\n/,'').replace(/\nboot\(\);\s*$/,'');
  vm.runInContext(source,context);
  const run=code=>vm.runInContext(code,context);
  run('camera.yaw=0;camera.pitch=0;updateCamera(0,1000)');
  function emit(type,props={},surface='window'){
    const event={preventDefault(){this.prevented=true;},...props};
    handlers.get(surface+':'+type)?.(event);return event;
  }
  const eye=()=>Array.from(run('camera.eye'));
  const tick=()=>run('updateCamera(.1,1000)');
  return {run,emit,eye,tick,element,document};
}
const distance=(a,b)=>Math.hypot(...a.map((v,i)=>v-b[i]));

test('all six flight keys move in the view direction and keyup stops motion',()=>{
  for(const [code,axis,sign] of [['KeyW',0,-1],['KeyS',0,1],['KeyA',2,1],['KeyD',2,-1],['KeyQ',1,-1],['KeyE',1,1]]){
    const h=harness(),before=h.eye();
    assert.equal(h.emit('keydown',{code}).prevented,true);
    assert.deepEqual(h.eye(),before,'taking control does not jump');
    h.tick();const after=h.eye();
    assert.equal(Math.sign(after[axis]-before[axis]),sign,code);
    assert.equal(h.run('cameraMode'),'free');
    h.emit('keyup',{code});h.tick();assert.deepEqual(h.eye(),after);
  }
});
test('flight cancels pending automatic focus and stays manual until a view is selected',()=>{
  const h=harness();h.run("setCameraMode('action',3);updateCamera(.1,1000);camera.desiredTarget[0]+=5000;camera.desiredRadius=15000");
  const before=h.eye();h.emit('keydown',{code:'KeyW'});h.emit('keyup',{code:'KeyW'});h.tick();
  assert.deepEqual(h.eye(),before);assert.equal(h.run('selectedFleet'),-1);
  h.run("directCamera([{type:'death',from:[4000,0,540],fleet:0}],999999);updateCamera(.1,999999)");
  assert.deepEqual(h.eye(),before);
  assert.equal(h.element('actionView').attributes['aria-pressed'],'false');
  h.run("setCameraMode('overview')");assert.equal(h.run('cameraMode'),'overview');
  h.run("setCameraMode('action',2)");assert.equal(h.run('selectedFleet'),2);
});
test('Shift boosts, diagonals retain speed, and yaw changes the flight direction',()=>{
  function move(codes){const h=harness(),before=h.eye();for(const code of codes)h.emit('keydown',{code});h.tick();return distance(h.eye(),before);}
  assert.ok(Math.abs(move(['ShiftLeft','KeyW'])/move(['KeyW'])-3)<1e-9);
  assert.ok(Math.abs(move(['KeyW','KeyD'])-move(['KeyW']))<1e-9);
  assert.equal(move(['KeyW','KeyS']),0);
  const h=harness();h.run('camera.yaw=Math.PI/2;updateCamera(0,1000)');
  const before=h.eye();h.emit('keydown',{code:'KeyW'});h.tick();assert.ok(h.eye()[2]<before[2]);
});
test('focus, visibility, page changes and the fleet dialog clear held keys',()=>{
  for(const [type,surface] of [['blur','window'],['focusin','document'],['visibilitychange','document'],['pagehide','window'],['click','openFleets']]){
    const h=harness();h.emit('keydown',{code:'KeyW'});h.tick();
    h.emit(type,{},surface);const before=h.eye();h.tick();assert.deepEqual(h.eye(),before,type);
  }
});
test('typing, browser shortcuts and modal interaction do not take over the camera',()=>{
  for(const props of [{ctrlKey:true},{metaKey:true},{altKey:true},{defaultPrevented:true},
    {target:{isContentEditable:true}},{target:{closest:()=>({})}}]){
    const h=harness();h.emit('keydown',{code:'KeyW',...props});h.tick();assert.equal(h.run('cameraMode'),'action');
  }
  const h=harness();h.element('fleetsDialog').open=true;
  h.emit('keydown',{code:'KeyW'});assert.equal(h.run('flightKeys.size'),0);
});
