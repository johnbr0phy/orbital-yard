const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs');
const path=require('node:path');
const vm=require('node:vm');

const universe=fs.readFileSync(path.join(__dirname,'../../armada-universe-new.js'),'utf8');
const cosmos=fs.readFileSync(path.join(__dirname,'../../armada-cosmos-new.js'),'utf8');

// Run the actual universe, navigation and UI updates. Only DOM painting and
// the host camera are stubbed, so no WebGL context or battle simulation is needed.
function setup(saved=null,battleOnly=false){
  const elements=new Map(),noop=()=>{};
  const drawing=new Proxy({},{get:(_,key)=>key==='measureText'?()=>({width:0}):noop});
  let document;
  function make(tag){
    const classes=new Set(),listeners=new Map();
    const node={tagName:tag.toUpperCase(),children:[],dataset:{},style:{setProperty:noop},hidden:false,
      classList:{add:(...xs)=>xs.forEach(x=>classes.add(x)),remove:(...xs)=>xs.forEach(x=>classes.delete(x)),
        contains:x=>classes.has(x),toggle:(x,on)=>{on=on??!classes.has(x);if(on)classes.add(x);else classes.delete(x);return on;}},
      appendChild(child){this.children.push(child);child.parentNode=this;return child;},
      setAttribute(key,value){if(key==='id')this.id=value;else if(key.startsWith('data-'))this.dataset[key.slice(5)]=String(value);else this[key]=String(value);},
      addEventListener(type,fn){if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);},
      dispatch(type,target=this){for(const fn of listeners.get(type)||[])fn({target,currentTarget:this,preventDefault:noop});},
      closest(selector){return selector==='button'&&this.tagName==='BUTTON'?this:null;},
      focus(){document.activeElement=this;},getContext:()=>drawing
    };
    let id='',markup='';
    Object.defineProperty(node,'id',{get:()=>id,set:value=>{id=value;elements.set(value,node);}});
    Object.defineProperty(node,'innerHTML',{get:()=>markup,set:value=>{
      markup=value;node.children=[];
      for(const match of value.matchAll(/<([a-z][\w-]*)([^>]*)>/gi)){
        const child=make(match[1]);
        for(const attr of match[2].matchAll(/([\w-]+)="([^"]*)"/g))child.setAttribute(attr[1],attr[2]);
        node.appendChild(child);
      }
    }});
    Object.defineProperty(node,'firstChild',{get:()=>node.children[0]});
    Object.defineProperty(node,'lastChild',{get:()=>node.children.at(-1)});
    return node;
  }
  document={createElement:make,getElementById:id=>elements.get(id)||null,body:make('body'),head:make('head')};
  const context=vm.createContext({console,document,innerWidth:390,innerHeight:844,
    performance:{now:()=>0},localStorage:{getItem:()=>saved,setItem:noop},setTimeout:noop});
  context.window=context;
  vm.runInContext(universe,context,{filename:'armada-universe-new.js'});
  vm.runInContext(cosmos,context,{filename:'armada-cosmos-new.js'});
  const U=context.ArmadaUniverse,C=context.ArmadaCosmos;
  const state={ships:[{race:0},{race:1}],spawned:[1,1],counts:[1,1],sideRace:[0,1],
    winner:null,pilotId:null,watchMode:'broadcast',menuOpen:false,quality:'low'};
  const cam={ex:0,ey:0,ez:0,yaw:0,pitch:0};
  const host={battleOnly,cam,sceneR:36000,state:()=>state,setFrame:noop,toast:noop,
    RACE_DEFS:U.WORLDS.map((_,i)=>({name:'Fleet '+i,beam:[.4,.7,.9]})),
    fleetTitle:name=>name,fleetEmblem:()=>'',invade:noop,
    freeCam(){state.watchMode='free';state.pilotId=null;},
    watchBattle(){state.watchMode='broadcast';cam.ex=cam.ey=cam.ez=0;}
  };
  C.init(host);C.siteFor(0,1);
  let wall=0;
  const tick=()=>C.update(++wall,.016);
  const finish=()=>{C.finish();tick();};
  const panel=elements.get('uniPanel');
  function click(action){
    const button=panel.children.find(child=>child.dataset.act===action);
    assert.ok(button,'World sheet has a '+action+' button');
    panel.dispatch('click',button);
  }
  function moveToWorld(index){
    const destination=U.galaxy().systems[index].site,origin=C.debug().origin;
    [cam.ex,cam.ey,cam.ez]=destination.map((value,i)=>value-origin[i]);tick();
  }
  tick();
  return {C,U,state,cam,panel,elements,document,tick,finish,click,moveToWorld};
}

test('battle-only hosts keep the sky and flight effects without navigation or conquest',()=>{
  const b=setup(JSON.stringify({owners:[1,1]}),true);
  assert.equal(b.C.siteFor(1,0).name,b.U.WORLDS[0].world);
  assert.equal(b.C.owners[0],0);
  b.state.watchMode='free';b.cam.ex=120000;b.tick();
  for(const id of ['uniDock','uniTags','uniPanel','uniPrompt','uniGalaxy'])assert.equal(b.elements.has(id),false,id);
  assert.ok(b.elements.has('uniFx'));
  for(const k of ['tab','enter','pageup','pagedown','.',',','l'])
    assert.equal(b.C.key(k,{preventDefault(){assert.fail(k)}}),false);
  b.C.onWinner(0);
  assert.equal(b.C.owners[0],0);
  assert.equal(b.C.driving,false);
});

test('previous conquests survive when new homeworlds join the campaign',()=>{
  const owners=Array.from({length:23},(_,i)=>i);
  owners[11]=6;
  const {C,U}=setup(JSON.stringify({owners}));
  assert.deepEqual(Array.from(C.owners),owners.concat(23,24,25));
  for(const race of [23,24,25])assert.equal(C.siteFor(6,race).name,U.WORLDS[race].world);
});

test('battle taps, pans and zoom do not opt in to world information',()=>{
  const b=setup();assert.equal(b.panel.hidden,true);
  // Native canvas pointerdown and an empty-space tap both select free camera.
  // This reproduced the popup before the explicit exploration gate.
  b.state.watchMode='free';
  for(let i=0;i<8;i++){b.cam.yaw+=.1;b.tick();assert.equal(b.panel.hidden,true);}
  b.cam.ex=120000;b.tick();
  assert.equal(b.document.body.classList.contains('away'),true);
  assert.equal(b.panel.hidden,true,'zooming away from the battle does not open a menu');
});

test('explicit galaxy, world, city and orbit navigation retain the world sheet',()=>{
  const b=setup();
  b.C.showGalaxy();b.finish();assert.equal(b.panel.hidden,true);
  b.C.jump(1);b.finish();assert.equal(b.panel.hidden,false);
  assert.match(b.panel.innerHTML,/Close world information/);
  b.click('city');b.finish();
  assert.equal(b.panel.hidden,false);assert.match(b.panel.innerHTML,/Back to orbit/);
  b.click('orbit');b.finish();
  assert.equal(b.panel.hidden,false);assert.match(b.panel.innerHTML,/Watch the battle/);
});

test('Close remains dismissed while moving around that world, and navigation can reopen it',()=>{
  const b=setup();b.C.jump(1);b.finish();
  b.click('close');assert.equal(b.panel.hidden,true);
  assert.equal(b.C.dismissPanel(),false,'an already hidden sheet was not dismissed again');
  assert.equal(b.document.activeElement.id,'uniGalaxy');
  for(let i=0;i<12;i++){b.cam.ey+=100;b.tick();assert.equal(b.panel.hidden,true);}
  const world=b.U.galaxy().systems[1];
  b.C.descend(world,world.cities[0]);b.finish();
  assert.equal(b.panel.hidden,false,'an explicit city visit clears dismissal');
  assert.equal(b.C.dismissPanel(),true);b.tick();assert.equal(b.panel.hidden,true);
  b.moveToWorld(2);assert.equal(b.panel.hidden,false,'arrival at another world is a new context');
  b.moveToWorld(1);assert.equal(b.panel.hidden,false);
});

test('main menus suppress world information and host dismissal persists after closing them',()=>{
  const b=setup();b.C.jump(1);b.finish();
  b.state.menuOpen=true;b.tick();assert.equal(b.panel.hidden,true);
  assert.equal(b.C.key('tab',{preventDefault(){assert.fail('menus retain native Tab navigation');}}),false);
  assert.equal(b.C.driving,false);
  b.state.menuOpen=false;b.tick();assert.equal(b.panel.hidden,false);
  assert.equal(b.C.dismissPanel(),true);
  b.state.menuOpen=true;b.tick();b.state.menuOpen=false;b.tick();
  assert.equal(b.panel.hidden,true,'opening another menu must not resurrect a dismissed world sheet');
  b.C.jump(1);b.finish();assert.equal(b.panel.hidden,false);
});

test('Watch battle, battle dock, camera selection and a new war end exploration',()=>{
  const b=setup();
  function checkBattleTap(){
    assert.equal(b.panel.hidden,true);
    b.state.watchMode='free';b.tick();assert.equal(b.panel.hidden,true);
  }
  b.C.jump(1);b.finish();b.click('watch');checkBattleTap();
  b.C.jump(1);b.finish();b.elements.get('uniBattle').dispatch('click');checkBattleTap();
  b.C.jump(1);b.finish();b.state.watchMode='broadcast';b.tick();checkBattleTap();
  b.C.jump(1);b.finish();b.C.siteFor(0,1);checkBattleTap();
});
