/* Executes the page's real setup, forge, combat and frame functions. WebGL and
   DOM calls are inert. The procedural forge supplies real hull dimensions,
   mounts and classes. Set realHullMeshes for renderer submission tests.
   The default uses boxes for faster physics runs.
   This is a simulation test, not a browser or GPU rendering test. */
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const AI = require('../../armada-battle-ai-new.js');
const nativeHtml = fs.readFileSync(path.join(__dirname, '../../armada-war-tribute-new.html'), 'utf8');
const nativeSource = nativeHtml.slice(nativeHtml.indexOf('\n<script>\n') + 10, nativeHtml.lastIndexOf('</script>'));
new vm.Script(nativeSource, {filename: 'armada-war-tribute.html'});

function loadBattle(options = {}) {
  const three=options.renderer==='three';
  const html=three?fs.readFileSync(path.join(__dirname,'../../armada-war-three.html'),'utf8'):nativeHtml;
  const source=three?fs.readFileSync(path.join(__dirname,'../../armada-three-engine.js'),'utf8'):nativeSource;
  const elements = new Map(), jobs = [], blobs = new Map(), events = new Map(), documentEvents=new Map();
  const width=options.width||1280,height=options.height||720;
  const noop = () => {};
  const gl = new Proxy({}, {get: (o, k) => {
    if (k in o) return o[k];
    if (k === 'getShaderParameter' || k === 'getProgramParameter') return () => true;
    if (k.startsWith('create') || k === 'getUniformLocation') return () => ({});
    if (/^[A-Z_0-9]+$/.test(k)) return 1;
    return noop;
  }});
  let createdElement=0;
  // Only interactive tests need a small DOM tree, delegated clicks and native
  // details toggles. This models input ownership, not browser layout or CSS.
  function matches(node,selector){
    return selector.split(',').some(choice=>{
      const parts=choice.trim().split(/\s+/);
      const simple=(e,part)=>{
        const tag=part.match(/^[a-z][\w-]*/i);if(tag&&e.tagName!==tag[0].toUpperCase())return false;
        for(const id of part.matchAll(/#([\w-]+)/g))if(e.id!==id[1])return false;
        for(const cls of part.matchAll(/\.([\w-]+)/g))if(!e.classList.contains(cls[1]))return false;
        for(const attr of part.matchAll(/\[([\w-]+)(?:=["']?([^"'\]]*)["']?)?\]/g)){
          const value=e.getAttribute?.(attr[1]);if(value==null||(attr[2]!=null&&value!==attr[2]))return false;
        }
        return true;
      };
      if(!simple(node,parts.pop()))return false;
      let parent=node.parentNode;
      while(parts.length){const part=parts.pop();while(parent&&!simple(parent,part))parent=parent.parentNode;if(!parent)return false;parent=parent.parentNode;}
      return true;
    });
  }
  // Index static elements once. Scanning the whole page (including all the
  // shaders) for every anonymous option or SVG path made UI tests expensive.
  const tagsById=new Map();
  if(options.interactive)for(const tag of html.slice(0,html.indexOf('<script',html.indexOf('<body'))).matchAll(/<([a-z]+)\b[^>]*?\sid="([^"]+)"/gi)){
    tagsById.set(tag[2],tag[1].toUpperCase());
  }
  function element(id) {
    if (elements.has(id)) return elements.get(id);
    const e = {id, style: {setProperty: noop}, classList: {add:noop,remove:noop,toggle:noop,contains:()=>false},
      value:'',dataset:{},innerHTML:'',textContent:'',width,height,addEventListener:noop,
      focus:noop,appendChild:noop,setAttribute:noop,querySelectorAll:()=>[],querySelector:()=>null,
      getContext:()=>gl,getBoundingClientRect:()=>({width,height,left:0,top:0}),
      closest:()=>null,setPointerCapture:noop,releasePointerCapture:noop};
    if(options.interactive){
      const classes=new Set(),listeners=new Map(),attrs=new Map([['id',id]]),captures=new Set();e.children=[];e.hidden=false;e.open=false;
      e.tagName=tagsById.get(id)||'DIV';
      e.classList={add:(...xs)=>xs.forEach(x=>classes.add(x)),remove:(...xs)=>xs.forEach(x=>classes.delete(x)),contains:x=>classes.has(x),toggle:(x,force)=>{const on=force??!classes.has(x);if(on)classes.add(x);else classes.delete(x);return on;}};
      e.addEventListener=(type,fn)=>{if(!listeners.has(type))listeners.set(type,[]);listeners.get(type).push(fn);};
      e._emit=(type,event)=>{for(const fn of listeners.get(type)||[])fn(event);if(typeof e['on'+type]==='function')e['on'+type](event);};
      e.dispatch=(type,event={})=>{
        const ev={target:e,currentTarget:e,bubbles:type!=='toggle',defaultPrevented:false,preventDefault(){this.defaultPrevented=true;},stopPropagation(){this.stopped=true;},...event};
        for(let node=e;node;node=node.parentNode){ev.currentTarget=node;node._emit?.(type,ev);if(!ev.bubbles||ev.stopped)break;}
        if(ev.bubbles&&!ev.stopped)for(const fn of documentEvents.get(type)||[])fn(ev);
        if(type==='click'&&!ev.defaultPrevented&&e.tagName==='SUMMARY'&&e.parentNode?.tagName==='DETAILS'){
          e.parentNode.open=!e.parentNode.open;e.parentNode.dispatch('toggle');
        }
        if(type==='pointerup'||type==='pointercancel')captures.delete(ev.pointerId);
        return ev;
      };
      e.appendChild=child=>{e.children.push(child);child.parentNode=e;return child;};
      e.setAttribute=(k,v)=>{attrs.set(k,String(v));if(k==='class'){classes.clear();String(v).split(/\s+/).filter(Boolean).forEach(c=>classes.add(c));}else if(k.startsWith('data-'))e.dataset[k.slice(5).replace(/-([a-z])/g,(_,c)=>c.toUpperCase())]=String(v);else if(k==='hidden'||k==='open')e[k]=true;};e.getAttribute=k=>attrs.get(k)??null;
      e.focus=()=>{element('body').activeElement=e;};e.blur=noop;
      e.closest=selector=>{for(let node=e;node;node=node.parentNode)if(matches(node,selector))return node;return null;};
      e.querySelectorAll=selector=>{const found=[];function visit(node){for(const child of node.children||[]){if(matches(child,selector))found.push(child);visit(child);}}visit(e);return found;};
      e.querySelector=selector=>e.querySelectorAll(selector)[0]||null;
      e.setPointerCapture=id=>captures.add(id);e.releasePointerCapture=id=>captures.delete(id);e.hasPointerCapture=id=>captures.has(id);
      let markup='';Object.defineProperty(e,'innerHTML',{get:()=>markup,set:v=>{
        markup=String(v);e.children=[];const stack=[e];
        for(const tag of markup.matchAll(/<(\/)?([a-z][\w-]*)([^>]*)>/gi)){
          if(tag[1]){if(stack.length>1&&stack.at(-1).tagName===tag[2].toUpperCase())stack.pop();continue;}
          const attrs=[...tag[3].matchAll(/([\w-]+)(?:="([^"]*)"|='([^']*)')?/g)],id=attrs.find(a=>a[1]==='id')?.[2];
          const child=element(id||'new-'+(++createdElement));child.tagName=tag[2].toUpperCase();child.children=[];
          for(const attr of attrs)child.setAttribute(attr[1],attr[2]??attr[3]??'');stack.at(-1).appendChild(child);
          if(!/^(AREA|BASE|BR|COL|EMBED|HR|IMG|INPUT|LINK|META|PARAM|SOURCE|TRACK|WBR)$/.test(child.tagName))stack.push(child);
        }
      }});
      if(id==='body')e.classList.add('menu-start');
    }
    elements.set(id,e);return e;
  }
  if(options.interactive){const start=html.indexOf('>',html.indexOf('<body'))+1;element('body').innerHTML=html.slice(start,html.indexOf('<script',start));}
  const storage = options.storage ?? {getItem:()=>null,setItem:noop};
  // Broadcast / replay / quality modules are optional: older suites run the
  // page exactly as before, new suites opt in with {modules:true}.
  const modules = options.modules ? {ArmadaBroadcast:require('../../armada-broadcast-new.js'),ArmadaReplay:require('../../armada-replay-new.js'),ArmadaPost:require('../../armada-post-new.js')} : {};
  const context = vm.createContext({console,ArmadaBattleAI:AI,ArmadaCombatCamera:require('../../armada-combat-camera-new.js'),ArmadaSystems:require('../../armada-systems-new.js'),...modules,performance:{now:()=>0},
    document:{getElementById:element,querySelectorAll:s=>s==='script'?[{textContent:source}]:options.interactive?element('body').querySelectorAll(s):[],
      querySelector:s=>s==='script'?{textContent:source}:options.interactive?element('body').querySelector(s):element(s),createElement:tag=>{const e=element(options.interactive?'new-'+(++createdElement):'new');if(options.interactive)e.tagName=tag.toUpperCase();return e;},
      addEventListener:options.interactive?(type,fn)=>{if(!documentEvents.has(type))documentEvents.set(type,[]);documentEvents.get(type).push(fn);}:noop,
      get activeElement(){return element('body').activeElement;},
      documentElement:element('html'),body:element('body'),head:element('head')},
    location:{hostname:'localhost',protocol:'http:',origin:'http://localhost',search:options.search||'',pathname:'/'},
    localStorage:storage,sessionStorage:storage,URLSearchParams,
    navigator:{hardwareConcurrency:options.cores||3,userAgent:options.userAgent},innerWidth:width,innerHeight:height,devicePixelRatio:1,
    addEventListener:(type,fn)=>{if(!events.has(type))events.set(type,[]);events.get(type).push(fn);},requestAnimationFrame:noop,cancelAnimationFrame:noop,
    setTimeout:noop,clearTimeout:noop,setInterval:noop,clearInterval:noop,
    matchMedia:query=>({matches:query==='(prefers-reduced-motion: reduce)'?!!options.reducedMotion:
      !!options.coarse&&query==='(pointer:coarse)',addEventListener:noop}),
    Blob:class {constructor(parts){this.source=parts.join('');}},
    URL:{createObjectURL:b=>{const id='blob:'+blobs.size;blobs.set(id,b.source);return id;},revokeObjectURL:noop},
    Worker:class {constructor(url){this.source=blobs.get(url);}postMessage(data){jobs.push({worker:this,data});}terminate(){}},
  });
  context.window = context;
  if(three)context.ArmadaThree={geometryStore:{gl,geometry:()=>null},engineSource:source,render:noop};
  vm.runInContext(source, context, {filename:'armada-war-tribute.html'});
  const run = code => vm.runInContext(code,context);
  const workerContexts = new Map();
  function flush() {
    while(jobs.length) {
      const {worker,data} = jobs.shift();
      let ctx = workerContexts.get(worker);
      if (!ctx) {
        ctx = vm.createContext({console,postMessage:out=>worker.onmessage({data:out})});
        vm.runInContext(worker.source,ctx);
        // Draw benchmarks keep the actual packed hulls and skip fragment meshes.
        // Ray obstruction has separate self-obstruction and browser checks.
        if (options.realHullMeshes) vm.runInContext('forgeFireHull=()=>null;fractureMesh=()=>[];',ctx);
        else vm.runInContext(`forgeFireHull=()=>null;packMesh=function(ship,c){
          const bb=[[Infinity,Infinity,Infinity],[-Infinity,-Infinity,-Infinity]],v=new Float32Array(24);
          for(const part of ship.parts)for(const [p,r] of partExtents(part))for(let d=0;d<3;d++){
            bb[0][d]=Math.min(bb[0][d],p[d]-r);bb[1][d]=Math.max(bb[1][d],p[d]+r);
          }
          if(!Number.isFinite(bb[0][0])){bb[0]=ship.bb[0];bb[1]=ship.bb[1];}
          for(let i=0;i<8;i++)for(let d=0;d<3;d++)v[i*3+d]=bb[(i>>d)&1][d]-c[d];
          return {v,i:new Uint32Array([0,1,2,1,3,2,4,6,5,5,6,7]),tris:4};
        };`,ctx);
        workerContexts.set(worker,ctx);
      }
      ctx.input = data;
      vm.runInContext('onmessage({data:input})',ctx);
    }
  }
  function start(a,b,seed=42,size=48,allies=[-1,-1]) {
    // The capture tools and simulation tests share an explicit scenario fixture.
    if(!three&&context.storyForce)run(`(${require('../../scripts/story-scenario.cjs')})(storyForce)`);
    run(`pickMain=[${a},${b}];pickAlly=${JSON.stringify(allies)};perFleet=${size};warSeed=${seed};startWar(false);`);
    flush();
    return run('ships.length');
  }
  function step(seconds) {
    for(let i=0;i<Math.round(seconds*30);i++){
      run('battleTime+=1/30;simStep(battleTime,1/30);introStep(battleTime,1/30);');
      if(jobs.length)flush();
    }
  }
  return {run,start,step,flush,context,elements,dispatch:(type,event={})=>{for(const fn of events.get(type)||[])fn(event);}};
}
module.exports = {loadBattle};
if(require.main===module){
  const b=loadBattle();console.log('ships',b.start(0,1));b.step(10);
  console.log(b.run('({time:battleTime,counts,actions:battleAI.stats.actions})'));
}
