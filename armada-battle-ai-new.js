/* Fleet minds. No rendering or wall clock dependencies. Also loaded by the
   headless battle checks with Node. All randomness belongs to a battle or pilot. */
(function (host, factory) {
  const api = factory();
  if (typeof module === 'object' && module.exports) module.exports = api;
  else host.ArmadaBattleAI = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';
  const clamp = (v, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, v));
  const length = (x, y, z = 0) => Math.hypot(x, y, z);
  const distance = (a, b) => length(a.x - b.x, a.y - b.y, a.z - b.z);
  const angle = a => Math.atan2(Math.sin(a), Math.cos(a));
  // World attitude is independent of the navigation course. Local X is the
  // bow, Y the deck normal and Z the starboard axis. A quaternion keeps all
  // three body axes usable through a vertical or inverted attitude.
  const Attitude={
    multiply(a,b){return [a[3]*b[0]+a[0]*b[3]+a[1]*b[2]-a[2]*b[1],a[3]*b[1]-a[0]*b[2]+a[1]*b[3]+a[2]*b[0],a[3]*b[2]+a[0]*b[1]-a[1]*b[0]+a[2]*b[3],a[3]*b[3]-a[0]*b[0]-a[1]*b[1]-a[2]*b[2]];},
    axis(v,a){const k=Math.sin(a/2)/(Math.hypot(...v)||1);return [v[0]*k,v[1]*k,v[2]*k,Math.cos(a/2)];},
    normal(q){const n=Math.hypot(...q)||1;return q.map(v=>v/n);},
    fromAngles(yaw=0,pitch=0,roll=0){return this.multiply(this.axis([0,-1,0],yaw),this.multiply(this.axis([0,0,1],pitch),this.axis([1,0,0],roll)));},
    rotate(q,v){const [x,y,z,w]=q,tx=2*(y*v[2]-z*v[1]),ty=2*(z*v[0]-x*v[2]),tz=2*(x*v[1]-y*v[0]);return [v[0]+w*tx+y*tz-z*ty,v[1]+w*ty+z*tx-x*tz,v[2]+w*tz+x*ty-y*tx];},
    angle(a,b){return 2*Math.acos(clamp(Math.abs(a.reduce((n,v,i)=>n+v*b[i],0)),-1,1));},
    blend(a,b,t){let dot=a.reduce((n,v,i)=>n+v*b[i],0),sign=dot<0?-1:1;dot=Math.abs(dot);if(dot>.9995)return this.normal(a.map((v,i)=>v+(b[i]*sign-v)*t));const theta=Math.acos(clamp(dot,-1,1)),d=Math.sin(theta),u=Math.sin((1-t)*theta)/d,w=Math.sin(t*theta)/d*sign;return a.map((v,i)=>v*u+b[i]*w);},
    pose(q,yaw=0){const r=this.multiply(this.axis([0,1,0],yaw),q),n=Math.hypot(r[0],r[1],r[2]);return n<1e-8?{ax:[0,1,0],ang:0}:{ax:r.slice(0,3).map(v=>v/n),ang:2*Math.atan2(n,r[3])};},
    angles(q){const f=this.rotate(q,[1,0,0]),u=this.rotate(q,[0,1,0]),pitch=Math.asin(clamp(f[1],-1,1));if(Math.hypot(f[0],f[2])<1e-6)return {yaw:0,pitch,roll:Math.atan2(u[2],-Math.sign(f[1])*u[0])};const yaw=Math.atan2(f[2],f[0]),side=-Math.sin(yaw)*u[0]+Math.cos(yaw)*u[2];return {yaw,pitch,roll:Math.atan2(side,u[1]/Math.cos(pitch))};}
  };
  function random(seed) {
    let n = seed >>> 0;
    return () => {
      n = (n + 0x6d2b79f5) | 0;
      let t = Math.imul(n ^ n >>> 15, 1 | n);
      t ^= t + Math.imul(t ^ t >>> 7, 61 | t);
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  const TRAITS = ['skill', 'aggression', 'courage', 'discipline', 'cooperation', 'creativity'];
  /* Each existing fleet has its own prior, rather than a universal mood with
     a different paint colour. Columns: traits, sensor range / angle, capital
     style, and weapons / armour / engines. Individual pilots overlap. */
  // Navigation and target choice after contact. The same tactical family can
  // have very different ships, weapons, preferred formations and nerve.
  const TACTICS = {
    Yard:'battery', Shoal:'envelop', Lattice:'predict', Drift:'raid', Choir:'shield',
    Empire:'battery', Rebels:'raid', Minbari:'predict', Shadows:'ambush', EarthForce:'battery',
    Federation:'shield', Klingons:'breach', Borg:'predict', Mondoshawan:'shield',
    USCM:'battery', Engineers:'predict', Yautja:'ambush', 'First Ones':'ancient',
    Romulans:'ambush', Dominion:'breach', 'Space Marines':'battery', Tyranids:'envelop',
    Tesla:'raid', 'The Culture':'predict', 'Idiran Empire':'battery', 'The Affront':'ambush',
    'Vogon Constructor Fleet':'battery', 'Panspecific Galactic Culture':'shield'
  };
  const PROFILES = [
    ['Yard',       [.60,.48,.60,.80,.78,.45], 1050,250,'broadside', [34,35,31]],
    ['Shoal',      [.43,.80,.53,.28,.88,.72],  760,310,'swarm',     [32,23,45]],
    ['Lattice',    [.80,.45,.66,.94,.90,.28], 1350,340,'encircle',  [34,34,32]],
    ['Drift',      [.48,.38,.42,.38,.62,.86],  950,260,'skirmish',  [31,42,27]],
    ['Choir',      [.77,.34,.66,.83,.88,.60], 1450,280,'support',   [39,30,31]],
    ['Empire',     [.56,.73,.68,.88,.62,.30], 1100,230,'siege',     [43,35,22]],
    ['Rebels',     [.73,.58,.70,.55,.84,.86], 1150,270,'flank',     [33,24,43]],
    ['Minbari',    [.90,.47,.79,.88,.72,.67], 1750,250,'flank',     [42,26,32]],
    ['Shadows',    [.86,.90,.79,.40,.68,.88], 1450,210,'pounce',    [42,20,38]],
    ['EarthForce', [.61,.49,.65,.83,.84,.46], 1150,280,'broadside', [33,42,25]],
    ['Federation',[.83,.30,.64,.84,.94,.72], 1600,330,'support',   [32,37,31]],
    ['Klingons',   [.67,.91,.90,.54,.64,.57], 1050,220,'pounce',    [45,28,27]],
    ['Borg',       [.92,.66,.94,.99,.99,.20], 1700,360,'encircle',  [35,44,21]],
    ['Mondoshawan',[.66,.25,.80,.85,.95,.35], 1300,310,'support',   [27,49,24]],
    ['USCM',      [.76,.64,.65,.92,.87,.45], 1250,260,'broadside', [40,33,27]],
    ['Engineers', [.87,.44,.79,.66,.57,.84], 1550,300,'encircle',  [39,36,25]],
    ['Yautja',    [.90,.78,.76,.59,.36,.91], 1700,190,'ambush',    [42,20,38]],
    ['First Ones',[.94,.49,.90,.73,.45,.90], 2500,350,'ancient',   [43,31,26]],
    ['Romulans',[.85,.58,.70,.86,.75,.87], 1650,290,'ambush', [41,27,32]],
    ['Dominion',[.82,.86,.96,.95,.90,.38], 1450,300,'pounce', [43,29,28]],
    ['Space Marines',[.84,.78,.97,.94,.88,.42], 1400,280,'broadside', [42,42,16]],
    ['Tyranids',[.62,.94,.99,.72,.99,.33], 1200,340,'swarm', [40,25,35]],
    ['Tesla',[.68,.62,.81,.88,.92,.72], 1400,310,'skirmish', [30,22,48]],
    ['The Culture',[.98,.45,.84,.95,.96,.96], 2200,360,'flank', [36,16,48]],
    ['Idiran Empire',[.79,.85,.98,.96,.88,.36], 1500,285,'pounce', [40,43,17]],
    ['The Affront',[.72,.88,.64,.35,.78,.83], 1350,315,'ambush', [38,21,41]],
    ['Vogon Constructor Fleet',[.61,.67,.86,.97,.75,.12], 1420,255,'siege', [43,41,16]],
    ['Panspecific Galactic Culture',[.88,.36,.74,.81,.99,.93], 1850,360,'support', [31,32,37]]
  ].map((p, race) => ({ race, name:p[0], traits:p[1], range:p[2], fov:p[3], style:p[4], budget:p[5], tactic:TACTICS[p[0]] }));
  const alive = s => !s.dead && s.arr !== false && !s.grace;
  const radius = s => Math.max(8, s.rad || 0, s.exL || (s.slen || 30) * .5);
  const capital = s => !!(s.steadyCapital || s.hulls || (!s.hero && ((s.slen || 0) >= 300 || (s.race === 8 && s.slen > 180))));
  const surface = (s, t) => Math.max(0, distance(s, t) - radius(t));
  const strength = s => Math.sqrt(Math.max(1, s.hpMax || 3)) * (s.hulls ? 1.4 : 1) * (.6 + .4 * clamp(s.hp / Math.max(1, s.hpMax)));
  function allocation(base, r) {
    const values=base.map(n=>Math.max(8,n+(r()+r()-1)*24));
    const sum=values.reduce((a,b)=>a+b,0);
    const out=values.map(n=>Math.round(n/sum*100));out[2]=100-out[0]-out[1];return out;
  }
  const MOODS={RETREAT:'FLEE',ROUT:'FLEE',PANIC:'FLEE',EVADE:'EVADE',ESCORT:'DEFEND',RESCUE:'DEFEND',RECOVER:'DEFEND',TOW:'DEFEND',FLANK:'FLANK',MANEUVER:'FLANK',REGROUP:'REGROUP',HIDE:'REGROUP',HOLD:'REGROUP',DRIFT:'REGROUP',SEARCH:'SEARCH',CONVOY:'SEARCH'};
  // Story orders override a pilot's own choice while they last.
  const ORDER_ACTION={ROUT:'ROUT',PANIC:'PANIC',COVER:'ESCORT',BERSERK:'ATTACK',RAM:'RAM',RESCUE:'RESCUE',HIDE:'HIDE',MANEUVER:'MANEUVER',
    HOLD:'HOLD',GUARD:'ESCORT',STRIKE:'STRIKE',CONVOY:'CONVOY',RECOVER:'RECOVER',TOW:'TOW',DRIFT:'DRIFT'};
  // Posture orders a pilot drops once the killing starts. Nobody holds a parade line under fire.
  const SOFT_ORDERS=new Set(['HOLD','HIDE','MANEUVER','GUARD']);
  const ORDER_REASON={ROUT:'Squadron broken. Running for the edge',PANIC:'Breaking formation and scattering',COVER:'Screening the retreat',BERSERK:'Command is gone. Charging',
    RAM:'Doomed. Turning to ram',RESCUE:'Screening a crippled capital',HIDE:'Holding in cover for the ambush',MANEUVER:'Swinging wide on the plan',
    HOLD:'Holding the line',GUARD:'Screening the capitals',STRIKE:'Striking for their flagship',CONVOY:'Running the convoy lane',
    RECOVER:'Recovering escape pods',TOW:'Towing a disabled hull clear',DRIFT:'Abandoned. Adrift'};
  class FleetMinds {
    constructor(definitions) { this.definitions=definitions;this.story=null;this.reset(1);this.story=new WarStory(this);this.story.reset(1); }
    reset(seed) {
      this.seed=seed;this.rng=random(seed ^ 0x615d37);this.ships=[];this.byId=new Map();
      this.shelters=[];this.nextShelters=-1;
      this.grid=new Map();this.neighborhoods=new Map();this.large=[];this.sectors=[[],[]];this.squads=[];this.locks=[];this.now=0;this.nextIndex=-1;
      this.stats={scans:0,decisions:0,actions:{},ionDodges:0};
      if(this.story)this.story.reset(seed);
    }
    seedShip(s) {
      if(s.ai)return s.ai;
      const profile=PROFILES[s.race] || PROFILES[0];
      const r=random((s.seed || 1) ^ Math.imul(s.race+1,0x45d9f3b));
      const traits={};TRAITS.forEach((key,i)=>traits[key]=clamp(profile.traits[i]+(r()+r()+r()-1.5)*.26,.06,.98));
      traits.luck=.30+r()*.40;
      if(s.hero){traits.skill=Math.max(.86,traits.skill);traits.courage=Math.max(.68,traits.courage);}
      s.ai={profile,traits,budget:allocation(profile.budget,r),rng:r,contacts:new Map(),friends:[],
        fear:.05,confidence:.55,action:'SEARCH',reason:'Scanning the approach',nextScan:r()*.35,
        nextThink:r()*.35,lastScan:0,lastThink:0,lastHp:s.hp,until:0,target:-1,orbit:r()<.5?-1:1,
        lane:(r()-.5)*2,vertical:(r()-.5)*2,preferredRange:.48+r()*.52,
        // Its own axis, hashed from the seed so no pilot's stream shifts. Station
        // spreads used lane for both x and z, which parked a squadron on a diagonal line.
        depth:((Math.imul((s.seed||1)^0x2c1b3c6d,0x297a2d39)>>>0)/4294967296-.5)*2,
        actionBias:{ATTACK:r()*.2,FLANK:r()*.2,ESCORT:r()*.2,REGROUP:r()*.2},
        killsSeen:0,plan:null,scanCount:0};
      return s.ai;
    }
    equip(s) {
      const a=this.seedShip(s);if(a.equipped)return;
      const [w,arm,e]=a.budget.map(n=>n/100);
      s.hpMax=Math.max(2,Math.round(s.hpMax*(.72+.84*arm)));s.hp=s.hpMax;
      s.damageK=.70+.90*w;s.armourK=.86+.42*arm;s.cycleK=1.12-.35*w;
      s.spd*=.67+e;s.spdMax*=.67+e;s.turn*=.80+.60*e;
      if(capital(s)&&!s.steadyCapital){
        const scale=clamp(Math.pow(900/Math.max(150,s.slen),.15),.66,1.4);
        const mobility=['pounce','flank','ambush'].includes(a.profile.style)?1.15:1;
        // Reserve the long spool for mass. Even a flagship needs enough
        // cruise to complete a crossing while the engagement is still live.
        const base=s.hulls>=50?63:69;
        s.spd=base*scale*(.70+e)*mobility;
        s.spdMax=s.spd*(1.30+.35*e);
        s.turn=clamp(75/Math.max(300,s.slen),.035,.22)*(.8+.6*e);
      }
      a.lastHp=s.hp;a.equipped=true;
    }
    senses(s) {
      const a=this.seedShip(s);
      if(a.sensor&&a.sensor.length===s.slen&&a.sensor.artillery===(s.artilleryRange||0))return a.sensor;
      return a.sensor={length:s.slen,artillery:s.artilleryRange||0,range:Math.max(a.profile.range*(capital(s)?1:1.5)+(capital(s)?radius(s):Math.min(600,(s.slen||30)*.30)),(s.artilleryRange||0)+radius(s)),
        fov:Math.min(360,a.profile.fov+(capital(s)?35:0)),
        interval:(.44+(1-a.traits.skill)*.50)*(s.hulls?.9:1)};
    }
    index(ships, now, squads, locks) {
      this.ships=ships;this.now=now;this.squads=squads||[];this.locks=(locks||[]).filter(Boolean);
      if(now<this.nextIndex)return;
      if(this.nextIndex<0)this.guardScreens=new WeakMap();
      this.nextIndex=now+.10;this.grid.clear();this.neighborhoods.clear();this.byId.clear();this.large=[];
      const sectors=[new Map(),new Map()];
      for(const s of ships){
        if(alive(s)&&!s.cloaked){const key=[Math.floor(s.x/3000),Math.floor(s.y/3000),Math.floor(s.z/3000)].join(",");let q=sectors[s.side].get(key);if(!q)sectors[s.side].set(key,q={x:0,y:0,z:0,n:0});q.x+=s.x;q.y+=s.y;q.z+=s.z;q.n++;}
        this.byId.set(s.id,s);if(!alive(s))continue;
        if(radius(s)>500)this.large.push(s);
        const key=this.key(s.x,s.y,s.z);let cell=this.grid.get(key);
        if(!cell)this.grid.set(key,cell=[]);cell.push(s);
      }
      this.sectors=sectors.map(m=>Array.from(m.values(),q=>({x:q.x/q.n,y:q.y/q.n,z:q.z/q.n})));
    }
    // Fleet command supplies a coarse search sector, never a firing lock.
    searchPoint(s){
      let best=null,near=Infinity;for(const q of this.sectors[1-s.side]||[]){const d=distance(s,q);if(d<near){near=d;best=q;}}
      return best;
    }
    hash(x,y,z){return Math.imul(x,73856093)^Math.imul(y,19349663)^Math.imul(z,83492791);}
    key(x,y,z){return this.hash(Math.floor(x/640),Math.floor(y/640),Math.floor(z/640));}
    nearby(s, range, forScan=false) {
      const x=Math.floor(s.x/640),y=Math.floor(s.y/640),z=Math.floor(s.z/640),n=Math.ceil(range/640);
      // The sensor itself applies a tighter exact radius than this broad
      // phase. On a full-roster scan it only needs one distance check.
      if((2*n+1)**3>this.grid.size*6){
        if(forScan)return this.ships;
        return this.ships.filter(t=>{
          if(t===s||!alive(t))return false;
          const dx=t.x-s.x,dy=t.y-s.y,dz=t.z-s.z,reach=range+110+radius(t);
          return dx*dx+dy*dy+dz*dz<=reach*reach;
        });
      }
      // Squadmates in one cell share the same broad-phase list until the
      // next index rebuild. Sight, concealment and distance stay per pilot.
      const key=x+','+y+','+z+','+n;
      let nearby=this.neighborhoods.get(key);
      if(!nearby){
        nearby=[];const seen=new Set();
        for(let ix=-n;ix<=n;ix++)for(let iy=-n;iy<=n;iy++)for(let iz=-n;iz<=n;iz++){
          const cell=this.grid.get(this.hash(x+ix,y+iy,z+iz));
          if(cell)for(const t of cell)if(!seen.has(t.id)){seen.add(t.id);nearby.push(t);}
        }
        for(const t of this.large)if(!seen.has(t.id))nearby.push(t);
        this.neighborhoods.set(key,nearby);
      }
      return forScan?nearby:nearby.filter(t=>t!==s);
    }
    // Terrain: rocks and moons block sight lines; a nebula shortens sensors
    // and hides cloaks longer; a ship lurking in cover is quiet until close.
    setField(field){
      const solids=[];
      if(field){for(const k of field.rocks||[])solids.push({x:k.p[0],y:k.p[1],z:k.p[2],r:k.r,rr:(k.r*.9)**2});
        if(field.moon)solids.push({x:field.moon.p[0],y:field.moon.p[1],z:field.moon.p[2],r:field.moon.r,rr:(field.moon.r*.97)**2});}
      this.field=field?{solids,nebula:field.nebula?{x:field.nebula.p[0],y:field.nebula.p[1],z:field.nebula.p[2],r:field.nebula.r}:null}:null;
      if(this.story)this.story.field=field;
    }
    blocked(s,t){
      const f=this.field;if(!f||!f.solids.length)return false;
      const dx=t.x-s.x,dy=t.y-s.y,dz=t.z-s.z,dd=dx*dx+dy*dy+dz*dz;if(dd<1)return false;
      for(const o of f.solids){
        const ox=o.x-s.x,oy=o.y-s.y,oz=o.z-s.z,u=(ox*dx+oy*dy+oz*dz)/dd;if(u<=0||u>=1)continue;
        const px=ox-dx*u,py=oy-dy*u,pz=oz-dz*u;if(px*px+py*py+pz*pz<o.rr)return true;
      }
      return false;
    }
    // A real shadow in all three axes. Discount rocks that would send the
    // pilot towards the pursuer, and score the berth, not the near surface.
    coverFor(s,c,reach=2200){
      const f=this.field;if(!f||!f.solids.length)return null;
      const foe=c||(this.story&&this.story.sides[1-s.side].center);if(!foe)return null;
      let best=null,bd=reach;
      const gap=distance(s,foe);
      for(const o of f.solids){
        if(o.r<90||distance(s,o)>reach+o.r)continue;
        const n=distance(foe,o),stand=o.r+radius(s)+115;
        if(n<o.r||n+stand<gap)continue;
        const k=stand/n,x=o.x+(o.x-foe.x)*k,y=o.y+(o.y-foe.y)*k,z=o.z+(o.z-foe.z)*k;
        const cost=length(x-s.x,y-s.y,z-s.z)+Math.max(0,gap-n)*1.5;
        if(cost<bd){bd=cost;best=[x,y,z];}
      }
      return best;
    }
    fogged(p){const n=this.field&&this.field.nebula;return !!n&&length(p.x-n.x,p.y-n.y,p.z-n.z)<n.r;}
    // Extra quiet range a target gets from terrain: nebula and lurking.
    hidden(s,t,gap){
      if(!this.field&&!t.lurk)return false;
      if(t.lurk&&gap>650)return true;
      if(this.field){
        if(this.field.nebula&&(this.fogged(t)||this.fogged(s))&&gap>(t.cloaked?60:this.senses(s).range*.42))return true;
        if(gap>40&&this.blocked(s,t))return true;
      }
      return false;
    }
    inView(s,t) {
      const sensor=this.senses(s),dx=t.x-s.x,dy=t.y-s.y,dz=t.z-s.z,d=length(dx,dy,dz);
      if(d-radius(t)>sensor.range)return false;
      if(t.cloaked && d-radius(t)>(this.field&&this.field.nebula&&this.fogged(t)?60:160))return false;
      if((this.field||t.lurk)&&this.hidden(s,t,d-radius(t)))return false;
      if(d<radius(t)+100 || sensor.fov>=359)return true;
      const forward=this.bodyDirection(s,[1,0,0]);
      const dot=(dx*forward[0]+dy*forward[1]+dz*forward[2])/Math.max(1,d);
      // Sensor field is fixed hardware. Fear reduces attention and contact detail,
      // not the physical antenna's field of view.
      return dot>=Math.cos(sensor.fov*Math.PI/360);
    }
    snapshot(t, now, direct=true) {
      return {id:t.id,x:t.x,y:t.y,z:t.z,yaw:t.yaw||0,v:t.v||0,vx:t.vx??Math.cos(t.yaw||0)*(t.v||0),vy:t.vy||0,vz:t.vz??Math.sin(t.yaw||0)*(t.v||0),
        hp:t.hp,hpMax:t.hpMax,slen:t.slen,rad:radius(t),hulls:t.hulls,side:t.side,race:t.race,
        seen:now,reported:now,direct,confidence:direct?1:.72};
    }
    scan(s,now) {
      const a=this.seedShip(s);if(now<a.nextScan)return;
      const sensor=this.senses(s);a.nextScan=now+sensor.interval*(.9+a.rng()*.2);
      const previousScan=a.lastScan;
      a.lastScan=now;a.scanCount++;this.stats.scans++;
      const nearby=this.nearby(s,sensor.range,true);a.friends=[];
      for(const c of a.contacts.values())c.direct=false;
      const spotted=[],allies=[];
      const [fx,fy,fz]=this.bodyDirection(s,[1,0,0]);
      const cone=Math.cos(sensor.fov*Math.PI/360);
      for(const t of nearby){
        if(t===s||!alive(t))continue;
        const dx=t.x-s.x,dy=t.y-s.y,dz=t.z-s.z,r=radius(t),reach=sensor.range+r;
        if(dx>reach||dx< -reach||dy>reach||dy< -reach||dz>reach||dz< -reach)continue;
        const d=Math.sqrt(dx*dx+dy*dy+dz*dz),gap=d-r;
        if(gap>sensor.range)continue;
        if(t.side===s.side){allies.push({t,d});continue;}
        if(t.cloaked&&gap>160)continue;
        if((this.field||t.lurk)&&this.hidden(s,t,gap))continue;
        if(gap<100||sensor.fov>=359||(dx*fx+dy*fy+dz*fz)/Math.max(1,d)>=cone)spotted.push({t,gap});
      }
      spotted.sort((l,r)=>l.gap-r.gap);
      const capacity=Math.round(12+a.traits.skill*16-a.fear*5);
      for(const {t} of spotted.slice(0,capacity)){
        const c=this.snapshot(t,now);
        // Two local observations give a short estimate of a changing course.
        // A radio report or gap in sight cannot supply a turn rate.
        if(a.profile.tactic==='predict'){
          const last=a.contacts.get(t.id),dt=last&&now-last.seen;
          if(last&&last.seen===previousScan&&last.reported===last.seen&&!last.casualtyReport&&dt>.1&&dt<1.4){
            c.ax=(c.vx-last.vx)/dt;c.ay=(c.vy-last.vy)/dt;c.az=(c.vz-last.vz)/dt;
          }
        }
        // A fresh jump is a threat only to pilots who can actually see it.
        if(t.reliefArrivedAt!=null&&now-t.reliefArrivedAt<5&&!t.cloaked){
          c.arrival=t.reliefArrivedAt;c.wave=t.reliefBatch;
        }
        a.contacts.set(t.id,c);
      }
      // One-hop reports retain the original observation time. Reports cannot
      // endlessly refresh one another or disclose fresh coordinates off-screen.
      allies.sort((l,r)=>l.d-r.d);a.friends=allies.slice(0,20).map(o=>o.t);
      if(a.traits.cooperation>.2)for(const ally of a.friends.slice(0,4)){
        if(!ally.ai||distance(s,ally)>sensor.range*(.4+a.traits.cooperation*.4))continue;
        for(const c of ally.ai.contacts.values()){
          if(!c.direct||now-c.seen<.18||now-c.seen>1.8)continue;
          const prev=a.contacts.get(c.id);
          if(!prev||prev.seen<c.seen)a.contacts.set(c.id,{...c,direct:false,reported:now,confidence:.70});
        }
      }
      for(const [id,c] of a.contacts){
        c.confidence=clamp((c.direct?1:.72)-(now-c.seen)/(7+a.traits.skill*9));
        // A contact seen to die (or jump out) is struck off at once: nobody keeps attacking a wreck.
        const t=this.byId.get(id);
        if(c.confidence<=0||now-c.seen>16||(t&&t.dead))a.contacts.delete(id);
      }
      if(a.contacts.size>36){const keep=[...a.contacts.values()].sort((l,r)=>r.seen-l.seen).slice(0,36);a.contacts=new Map(keep.map(c=>[c.id,c]));}
    }
    contacts(s,now=this.now){this.scan(s,now);return [...s.ai.contacts.values()];}
    fireable(s,t,now=this.now,contact) {
      if(!t||!alive(t)||t.side===s.side)return false;
      const c=contact||this.seedShip(s).contacts.get(t.id);
      if(!c||now-c.seen>1.15)return false;
      if(c.direct)return this.inView(s,t);
      return !c.casualtyReport&&now-c.reported<.9&&(!t.cloaked||this.inView(s,t));
    }
    targets(s,now=this.now) {
      this.scan(s,now);const out=[];
      for(const c of s.ai.contacts.values()){
        const t=this.byId.get(c.id);if(this.fireable(s,t,now,c))out.push(t);
      }
      return out;
    }
    threat(s,now) {
      const a=s.ai;
      for(const lock of this.locks){
        if(lock.side===s.side||!lock.point||lock.fire<now)continue;
        if(!a.contacts.has(lock.gun))continue;
        const p={x:lock.point[0],y:lock.point[1],z:lock.point[2]};
        if(distance(s,p)<lock.radius+radius(s)*.55+(s.spdMax||40)*(lock.fire-now)*.4)return lock;
      }
      return null;
    }
    think(s,now) {
      const a=this.seedShip(s);this.scan(s,now);
      const warning=this.threat(s,now);
      const damaged=(a.lastHp-s.hp)/Math.max(1,s.hpMax);
      if(now<a.nextThink&&!warning&&damaged<.12)return a;
      const dt=clamp(now-a.lastThink,.05,1);a.lastThink=now;a.nextThink=now+.30+(1-a.traits.skill)*.40;
      const contacts=[...a.contacts.values()];
      const fresh=contacts.filter(c=>now-c.seen<2.5);
      const hp=clamp(s.hp/Math.max(1,s.hpMax));
      let enemy=0;for(const c of fresh)if(surface(s,c)<900)enemy+=strength(c)*c.confidence;
      let friends=strength(s);for(const f of a.friends.slice(0,8))if(surface(s,f)<900)friends+=strength(f)*.65;
      const pressure=enemy/Math.max(1,friends),isolation=a.friends.length?0:1;
      const hurt=now-(s.hurtT||-100)<2.8;
      const fearTarget=clamp((pressure-1)*.24+(1-hp)*.62+(hurt?.20:0)+isolation*.13-a.traits.courage*.23);
      const st=this.story&&this.story.ready?this.story:null;
      const fearGoal=st?st.fearTarget(s,a,fearTarget,pressure,dt):fearTarget;
      a.fear+=(fearGoal-a.fear)*Math.min(1,dt*(fearGoal>a.fear?1.8:.32+.65*a.traits.discipline));
      const confidenceTarget=clamp(.64+(1-pressure)*.20+(a.traits.aggression-.5)*.18+(s.kills||0)*.025-(1-hp)*.38);
      a.confidence+=(confidenceTarget-a.confidence)*Math.min(1,dt*.75);
      a.lastHp=s.hp;a.pressure=pressure;
      const known=contacts.filter(c=>c.confidence>.12);
      // Split the local screen when a second fleet breaks into view. Some
      // pilots keep pressing the old target. No global notification or lock.
      if(!warning&&!s.routing&&!s.vendetta&&!s.reliefGoal&&!s.deckRun&&!s.strafe&&!s.convoy&&!s.abandoned&&
          !a.response&&s.race!==17&&hp>.26&&!(a.breakUntil>now)&&
          (!a.order||a.order.until<=now||SOFT_ORDERS.has(a.order.kind))&&!st?.host?.atHelm?.(s)){
        let entrant=null,cost=Infinity;
        for(const c of fresh){
          if(c.wave==null||!c.direct||c.wave===a.answeredWave||now-c.seen>1||now-c.arrival>=5)continue;
          const gap=surface(s,c);
          if(gap>1500||gap>420&&((s.id+c.wave)%3===0||a.fear>.66))continue;
          const rank=gap-(c.hulls?230:0);
          if(rank<cost){entrant=c;cost=rank;}
        }
        if(entrant){
          a.answeredWave=entrant.wave;
          a.turnOnArrival={id:entrant.id,until:now+2.8+1.4*a.traits.aggression};
          a.order=null;a.until=0;a.breakUntil=a.turnOnArrival.until;s.lurk=false;
        }
      }
      const redirect=a.turnOnArrival;
      const counter=redirect&&now<redirect.until&&!warning&&!s.routing&&!a.response&&!s.vendetta&&
        !s.strafe&&!(a.order?.until>now)&&fresh.find(c=>c.id===redirect.id&&c.direct&&now-c.seen<1.15);
      let target=null,best=-Infinity;
      // Votes are local. The pilot still has to know the target independently.
      // Orders, lone emergencies and vendettas keep their own priorities.
      const tactic=fresh.length&&!warning&&!s.routing&&!s.vendetta&&!a.response&&!(a.order?.until>now)&&a.profile.tactic;
      const pack=tactic==='envelop'||tactic==='battery',votes=(pack||tactic==='shield')&&new Map();
      if(votes)for(const f of a.friends){
        if(!alive(f)||f.routing)continue;
        if(pack&&f.ai?.profile?.tactic===tactic&&f.ai.target>=0&&now-f.ai.lastThink<1.5)
          votes.set(f.ai.target,(votes.get(f.ai.target)||0)+1);
        if(tactic==='shield'&&now-f.hurtT<4&&f.lastHit!=null)
          votes.set(f.lastHit,f.hp<f.hpMax*.6?1.5:.95);
      }
      for(const c of known){
        let score=2.2/(1+surface(s,c)/650)+(1-c.hp/Math.max(1,c.hpMax))*.48+c.confidence*.35;
        if(c.hulls)score+=s.hulls?.52:-.25;
        if(!capital(s)&&(s.slen||0)<120&&!c.hulls&&c.slen<120)score+=.65;
        const sq=this.squads[s.squad];
        if(sq&&sq.tgt===c.id&&now-c.seen<5){
          // A formed flight converges on its shared mark. An immediate local threat can still win.
          const inFlight=sq.fm?.lead===s.id||sq.fm?.rank?.has(s.id);
          score+=a.traits.cooperation*(inFlight ? .8 : .28);
        }
        score+=((Math.imul(s.seed^c.id,2654435761)>>>0)%100)/500;
        if(c.id===a.target)score+=.18;
        if(c===counter)score+=2.65;
        if(tactic&&c.direct&&now-c.seen<1.3){
          if(pack)score+=Math.min(.95,(votes.get(c.id)||0)*.32)+(tactic==='envelop'&&c.hulls?.65:0);
          else if(tactic==='shield')score+=votes.get(c.id)||0;
          else if(tactic==='breach')score+=c.hulls?.95:clamp(c.slen/800)*.55;
          else if(tactic==='ambush'||tactic==='raid'){
            // Is the mark beyond its screen? Only observed escorts count.
            const alone=fresh.length>1&&!fresh.some(t=>t!==c&&t.direct&&distance(c,t)<radius(c)+radius(t)+380);
            if(alone)score+=.72;
            if(tactic==='raid')score+=.65*(1-c.hp/Math.max(1,c.hpMax));
            else if(s.race===16)score+=clamp(c.hpMax/80)*.7;
          }
        }
        if(st)score+=st.targetBonus(s,a,c);
        if(score>best){best=score;target=c;}
      }
      a.target=target?target.id:-1;
      const weak=a.friends.filter(f=>f.hp/f.hpMax<.58).sort((l,r)=>l.hp/l.hpMax-r.hp/r.hpMax)[0];
      let order=st?st.order(s,a,now):null;
      // Shock: allies dying around this pilot in the last few seconds. It fades fast.
      a.shock=(a.shock||0)*Math.exp(-dt/5);
      const shocked=a.shock>1.1;
      if(order&&SOFT_ORDERS.has(order.kind)&&(hurt||shocked||a.fear>.55)){
        a.order=null;order=null;a.breakUntil=now+12;a.until=0;
      }
      if(order&&!(warning&&!['RAM','ROUT','PANIC'].includes(order.kind))){
        const action=ORDER_ACTION[order.kind]||order.kind;
        if(a.action!==action||a.orderKind!==order.kind){this.stats.decisions++;this.stats.actions[action]=(this.stats.actions[action]||0)+1;}
        if(a.action!==action){this.logGoal(s,a,a.action,action,'order: '+order.kind,now);a.since=now;}a.action=action;a.orderKind=order.kind;a.reason=order.reason||ORDER_REASON[order.kind]||a.reason;a.weak=weak;a.until=0;
        if(order.kind==='RAM'||order.kind==='STRIKE')a.target=order.target!=null?order.target:a.target;
        return a;
      }
      a.orderKind=null;
      const tr=a.traits;
      // Fight or flight: when the pilots around it are being unmade, a pilot either
      // throws everything at the killer or runs. Doctrine and nerve decide which.
      if(shocked&&!warning&&!capital(s)&&(!a.response||now>=a.responseUntil)){
        const d=st?st.doctrine(s):DOCTRINE[s.race]||DOCTRINE[0];
        const charge=tr.courage*.7+tr.aggression*.7+d.berserk;
        const flee=d.retreat?a.fear*.9+(1-tr.courage)*.7+d.panic+(1-hp)*.4:0;
        a.response=a.rng()*(charge+flee)<charge?'CHARGE':'FLEE';a.responseUntil=now+7+a.rng()*4;
        a.until=0;
      }
      if(a.response&&now>=a.responseUntil&&!shocked)a.response=null;
      if(a.response&&!warning){
        const dread=a.contacts.get(a.dread);
        const action=a.response==='CHARGE'?'ATTACK':'RETREAT';
        if(a.response==='CHARGE'&&dread)a.target=dread.id;
        if(a.action!==action){this.logGoal(s,a,a.action,action,'fight or flight: '+a.response,now);a.since=now;this.stats.decisions++;this.stats.actions[action]=(this.stats.actions[action]||0)+1;}
        a.action=action;a.weak=weak;a.until=a.responseUntil;
        a.reason=a.response==='CHARGE'?'Massacre. Throwing everything at the killer':'Massacre. Breaking formation and running';
        return a;
      }
      if(counter&&target===counter&&damaged<.12&&a.fear<.78){
        const next=capital(s)||a.lane<0?'ATTACK':'FLANK';
        if(a.action!==next){this.logGoal(s,a,a.action,next,'New fleet entering the fight',now);a.since=now;this.stats.decisions++;}
        a.action=next;a.reason='Turning to intercept the reinforcements';a.weak=weak;a.until=0;
        return a;
      }
      if(now<a.until&&!warning&&damaged<.12&&!(a.fear>.78&&a.action!=='RETREAT')&&target){a.weak=weak;return a;}
      let action='SEARCH',reason=target?'Reacquiring a lost contact':'Sweeping the approach';
      if(warning){action='EVADE';reason='Ion lock detected. Clearing the firing zone';this.stats.ionDodges++;}
      else if(fresh.length){
        const scores={
          ATTACK:.42+tr.aggression*.48+a.confidence*.33-a.fear*.65,
          FLANK:.29+tr.skill*.30+tr.creativity*.32-a.fear*.30,
          ESCORT:.08+tr.cooperation*.30+(weak?.53:0),
          REGROUP:isolation*.23+tr.cooperation*.15+a.fear*.45-tr.aggression*.20,
          RETREAT:st&&!st.doctrine(s).retreat?-Infinity:a.fear*.92+(1-hp)*.64+Math.max(0,pressure-2)*.10-tr.courage*.34,
          EVADE:(hurt?.54:.06)+tr.skill*.15+a.fear*.22
        };
        const sq=this.squads[s.squad],tac=sq&&sq.tac;
        const order={CHARGE:'ATTACK',SWARM:'ATTACK',HUNT:'FLANK',FLANK:'FLANK',ENVELOP:'FLANK',SCREEN:'ESCORT',FEIGN:'REGROUP',MINE:'FLANK'}[tac];
        if(order)scores[order]+=.28*tr.cooperation;
        let value=-Infinity;const vals={};
        for(const name of Object.keys(scores)){
          const v=scores[name]+(a.actionBias[name]||0)+(a.rng()-.5)*tr.creativity*.38;
          vals[name]=v;if(v>value){value=v;action=name;}
        }
        // Intent hysteresis: a new goal must beat the current one by a margin and
        // keep beating it for a dwell that grows with the hull, unless it is an emergency.
        const cur=a.action,emergency=damaged>=.12||a.fear>.78||hp<.3;
        if(action!==cur&&vals[cur]!=null&&vals[cur]>-Infinity&&!emergency){
          const h=this.hand(s),margin=.06+.14*h.commit;
          if(value<vals[cur]+margin){action=cur;a.challenger=null;}
          else if(a.challenger!==action){a.challenger=action;a.challengerAt=now;action=cur;}
          else if(now-a.challengerAt<this.dwell(s,h))action=cur;
          else a.why='beat '+cur+' by '+(value-vals[cur]).toFixed(2)+' for '+(now-a.challengerAt).toFixed(1)+' s';
        }else if(action!==cur)a.why=emergency?(damaged>=.12?'emergency: hit hard':a.fear>.78?'emergency: terror':'emergency: crippled'):'no current goal to hold';
        if(action===cur)a.challenger=a.challenger===cur?null:a.challenger;
        reason={ATTACK:'Local advantage. Committing to an attack run',FLANK:'Changing angle to split their attention',ESCORT:weak?'Covering a damaged ally':'Holding an escort position',REGROUP:'Rejoining the nearest friendly group',RETREAT:'Damage and local threat exceed acceptable risk',EVADE:'Incoming fire. Breaking the firing solution'}[action];
      }
      if(a.action!==action){this.logGoal(s,a,a.action,action,warning?'emergency: ion lock':fresh.length?a.why||'decision':'no contact',now);a.since=now;}
      a.why=null;a.action=action;a.reason=reason;a.weak=weak;
      a.until=now+(warning?1:1.3+tr.discipline*2.4+a.rng()*1.7)*(s.hulls?1.7:1);
      this.stats.decisions++;this.stats.actions[action]=(this.stats.actions[action]||0)+1;
      return a;
    }
    // The bridge plots a pass against a ship of the line. The turrets keep
    // their own mark, so a fighter crossing the bow cannot wheel the fleet.
    capitalLeg(s,now,pursue){
      const a=s.ai,prior=a.leg;
      if(prior&&now<prior.review)return prior;
      const bow=this.bodyDirection(s,[1,0,0]);
      let peer=null,best=Infinity,x=0,y=0,z=0,count=0;
      for(const c of a.contacts.values()){
        if(c.casualtyReport||now-c.seen>4||c.hp<=0)continue;
        x+=c.x;y+=c.y;z+=c.z;count++;
        if(!capital(c))continue;
        // Prefer a ship ahead. Keep a crossing engagement through the turn.
        const dx=c.x-s.x,dz=c.z-s.z;
        const cost=Math.max(0,distance(s,c)-radius(c))-.38*(dx*bow[0]+dz*bow[2])
          -(prior?.target===c.id?(now<prior.until?6000:650):0);
        if(cost<best){best=cost;peer=c;}
      }
      const id=peer?.id??-1,gun=s.weaponRole==='artillery'&&s.artilleryRange;
      if(peer){
        const lead=now-peer.seen+Math.min(4,distance(s,peer)/550);
        x=peer.x+(peer.vx||0)*lead;y=peer.y+(peer.vy||0)*lead;z=peer.z+(peer.vz||0)*lead;
      }else if(count){
        // Against a fighter screen, sweep the group instead of chasing its members.
        x/=count;y/=count;z/=count;
      }else return a.leg=null;
      const dx=x-s.x,dz=z-s.z,d=Math.hypot(dx,dz)||1;
      const same=prior&&prior.target===id&&now-prior.review<3;
      const cross=dx*bow[2]-dz*bow[0];
      const side=same?prior.side:Math.abs(cross)>.1*d?Math.sign(cross):a.orbit;
      const wide=a.profile.tactic==='battery'||a.profile.tactic==='raid';
      // A short carrier's escorts and main battery need it much closer
      // than a siege flagship. A screen alone cannot hold either at range.
      const station=gun?Math.min(gun*(.5+.13*a.preferredRange),780+.68*s.slen):0;
      // The heavy rear line can press into a screen without overtaking
      // its own frigates. Light carriers stay close to their air wing.
      const reach=pursue?280:gun&&(peer||s.slen>=900)?station*(peer?1:.55):(wide?820:530)*a.preferredRange;
      const beam=Math.max(s.exZ||0,radius(s)*.32);
      const berth=beam+(peer?radius(peer):0)+reach;
      // Steer down the tangent from outside. At the beam, carry on past the
      // opponent before rounding the stern. Inside the lane open out gently.
      const radial=d>berth?Math.sqrt(1-(berth/d)**2):Math.max(-.5,(d-berth)/berth);
      const across=side*Math.sqrt(1-radial*radial);
      const passing=d<berth*1.22;
      const run=Math.max(520,Math.min(2200,(s.spd||0)*18));
      const goal=[s.x+(dx*radial-dz*across)/d*run,y+a.vertical*Math.min(380,beam+155),
                  s.z+(dz*radial+dx*across)/d*run];
      // Preserve the vertical separation of ships passing the same flank.
      // A distant wing closes in height as it comes into broadside range.
      if((s.race===10||s.race===20)&&!pursue){
        const height=(s.race===20?760:480)+.45*Math.max(0,d-berth);
        goal[1]=y+clamp(s.y-y,-height,height);
      }
      // Drive through a fighter screen in the original assault lanes.
      // Release the helm into the broadside as a peer comes into range
      // or the ship reaches midfield. Never turn back to find a lane.
      if(s.race===20&&s.stn&&!pursue&&s.reliefBatch==null){
        const forward=s.side?-1:1;
        const weight=clamp((-s.x*forward-400)/1450)*clamp(bow[0]*forward*1.5)
          *(peer?clamp((d-berth)/1000):1);
        goal[0]+=(s.x+forward*run-goal[0])*weight;
        goal[2]+=(s.stn[2]-goal[2])*weight;
      }
      const leg={target:id,side,goal,review:now+.6,until:same?prior.until:now+14,
        closing:Math.max(0,d-berth),boost:passing?1.13:1.32,
        reason:passing?(side>0?'Carrying the port broadside past the line':'Carrying the starboard broadside past the line'):
          gun?'Closing to a running bombardment':'Cutting across the enemy line'};
      // Constructors sharing a sighting advance on parallel tracks. The
      // forward hull eases off until the wall catches up. Blend back into
      // the ordinary passing course as the demolition line comes abeam.
      if(s.race===26&&peer?.direct&&now-peer.seen<=1.3&&!pursue&&d>berth){
        let ax=0,az=0,n=1;
        for(const f of a.friends){
          if(f.race!==s.race||!capital(f)||!alive(f)||f.routing||!f.spd)continue;
          const sight=f.ai?.contacts.get(id);
          if(!sight?.direct||now-sight.seen>1.3)continue;
          ax+=f.x-s.x;az+=f.z-s.z;n++;
        }
        if(n>1){
          ax/=n;az/=n;
          const fx=dx-ax,fz=dz-az,len=Math.hypot(fx,fz)||1;
          const weight=clamp((d-berth)/Math.max(700,beam));
          goal[0]+=(s.x+run*fx/len-goal[0])*weight;
          goal[2]+=(s.z+run*fz/len-goal[2])*weight;
          leg.boost=clamp(1.13+(ax*fx+az*fz)/(len*run),.78,1.33);
          leg.reason='Keeping the demolition line abreast';
        }
      }
      return a.leg=leg;
    }
    federationCruiser(s){
      return s.race===10&&(capital(s)||s.slen>=120||s.squad<0&&s.slen>=80);
    }
    // Six bearings in the plane across the threat. One diameter out, even
    // adjacent bearings clear both hulls. Ordered escorts can take another
    // rank. Extra volunteers stay on their own course instead of piling in.
    screenBerth(s,ally,ux,uz,now,volunteer){
      const screens=this.guardScreens??=new WeakMap();
      let screen=screens.get(ally);
      if(!screen)screens.set(ally,screen=new Map());
      const prior=screen.get(s);
      if(prior&&s.ai.berth===prior&&now-prior.at<2){
        prior.at=now;return prior;
      }
      // A claim lives across brief changes in orders. Only a new arrival
      // needs to check the local roster, never the entire side.
      for(const [ship,b] of screen){
        if(!alive(ship)||ship.routing||ship.ai?.berth!==b||now-b.at>=2)screen.delete(ship);
      }
      if(volunteer&&screen.size>=6)return null;
      const edges=[0,0,0,0,0,0],r=radius(s)+55;
      for(const b of screen.values())edges[b.ray]=Math.max(edges[b.ray],b.edge);
      // Prefer the side the ship is already on, reducing crossing traffic.
      const lateral=ux*(s.z-ally.z)-uz*(s.x-ally.x),height=s.y-ally.y;
      let best=null,cost=Infinity;
      for(let i=0;i<6;i++){
        if(edges[i]&&screen.size<6)continue;
        const reach=Math.max(2*r,edges[i]+r);
        const across=Math.cos(i*Math.PI/3)*reach,up=Math.sin(i*Math.PI/3)*reach;
        const d=(across-lateral)**2+(up-height)**2+edges[i]**2;
        if(d<cost){cost=d;best={across,up,ray:i,edge:reach+r,at:now};}
      }
      screen.set(s,best);s.ai.berth=best;
      return best;
    }
    // Project the protected ship's motion so the escort sails alongside.
    screenStation(s,ally,threat,now=this.now,volunteer=false){
      const a=s.ai,dx=threat?threat.x-ally.x:(s.side?-1:1),dz=threat?threat.z-ally.z:0;
      const n=Math.hypot(dx,dz),ux=n?dx/n:(s.side?-1:1),uz=n?dz/n:0;
      const berth=radius(ally)+radius(s)+260;
      let across=.6*berth*a.orbit,up=a.vertical*160,front=.8*berth;
      if(this.federationCruiser(s)){
        const b=this.screenBerth(s,ally,ux,uz,now,volunteer);
        if(!b)return null;
        across=b.across;up=b.up;front=Math.max(front,berth-200);
      }
      const x=ally.x+front*ux-across*uz,z=ally.z+front*uz+across*ux;
      const vx=ally.vx??Math.cos(ally.yaw)*(ally.v||0),vz=ally.vz??Math.sin(ally.yaw)*(ally.v||0);
      const off=Math.hypot(x-s.x,z-s.z);
      return {goal:[x+vx*8,ally.y+up+(ally.vy||0)*5,z+vz*8],
        boost:clamp((Math.hypot(vx,vz)+off/12)/Math.max(1,s.spd),.35,1.35)};
    }
    destination(s,now,capital=false) {
      const a=this.think(s,now),c=a.contacts.get(a.target),warning=this.threat(s,now);
      const sq=this.squads[s.squad];
      const speed=s.spdMax||s.spd||40;
      let goal,boost=1,mode=a.action,orbit=null;
      let order=a.order&&now<a.order.until?a.order:null;
      const st=this.story&&this.story.ready?this.story:null;
      // A stationary platform can still track a mark. It has no drive
      // with which to run a pass or attempt a transit burn.
      if(capital&&s.spd===0&&s.spdMax===0)
        return a.plan={goal:[s.x,s.y,s.z],boost:0,mode:'HOLD',target:a.target,reason:a.reason,station:true};
      // Relief has a job before it has a formation: reach the fight. The old
      // fleet's HOLD order and a slow squadron leader must not park new arrivals.
      if(s.reliefGoal&&!warning&&!s.routing&&!(order&&SOLO_ORDERS.has(order.kind))){
        if(c&&now-c.seen<3&&surface(s,c)<(s.reliefReach||700)){
          s.reliefGoal=null;s.reliefEngaged=now;
          if(a.order&&FORMATION_ORDERS.has(a.order.kind)){a.order=null;order=null;}
          a.nextThink=0;a.until=0;
        }else{
          const sector=this.searchPoint(s),point=c&&now-c.seen<5?[c.x,c.y,c.z]:sector?[sector.x,sector.y,sector.z]:s.reliefGoal;
          const dx=point[0]-s.x,dz=point[2]-s.z,n=Math.hypot(dx,dz)||1;
          const goal=[point[0]-dz/n*a.lane*120,point[1]+a.vertical*60,point[2]+dx/n*a.lane*120];
          a.reason='Relief inbound. Closing to weapons range';
          return a.plan={goal:this.avoidField(s,goal),boost:1.3,mode:'SEARCH',target:a.target,reason:a.reason,slot:null,orbit:null,station:false};
        }
      }
      const route=st&&sq?.recovery;
      // Discard a diversion as soon as the pilot takes another assignment.
      if(a.shelter&&(order||route||warning||a.response||s.routing||s.vendetta||a.screen||a.withdrawal))a.shelter=null;
      if(!capital&&(a.withdrawal||a.screen)){
        const move=this.coverPlan(s,now,warning);
        if(move)return a.plan=move;
      }
      if(route&&!warning&&!order&&!s.routing&&!a.response&&!s.vendetta&&
        mode!=='EVADE'&&!(mode==='RETREAT'&&(s.hp<s.hpMax*.45||a.fear>.7))&&
        !(c&&now-c.seen<3&&surface(s,c)<Math.max(1000,s.artilleryRange||0))){
        // Each pilot flies toward the same moving rendezvous from its own position.
        // A little lateral separation keeps the rendezvous clear of hull traffic.
        const lane=Math.max(90,radius(s)*1.5)*a.lane;
        goal=[route.x-route.dz*lane,route.y+a.vertical*80,route.z+route.dx*lane];
        a.reason='Rejoining the fight with the squadron';
        return a.plan={goal:this.avoidField(s,goal),boost:1.2,mode:'SEARCH',target:a.target,
          reason:a.reason,recovering:true,slot:null,orbit:null,station:false};
      }
      if(!capital&&!order&&!warning&&!route&&!a.response&&!s.routing&&!s.vendetta&&
         (a.shelter||a.profile.tactic==='raid'||a.profile.tactic==='ambush'||
          sq?.lost>0&&a.pressure>1.5&&this.story.doctrine(s).retreat)){
        const move=this.shelterPlan(s,c,now);
        if(move)return a.plan=move;
      }
      // A flight call changes navigation, never the sensors or firing rules.
      if(!capital&&sq?.fm?.call&&!warning&&!s.routing&&!s.reliefGoal&&!a.response&&!s.vendetta&&
        (!order||order.kind==='GUARD')&&mode!=='EVADE'&&!(mode==='RETREAT'&&(s.hp<s.hpMax*.45||a.fear>.7))){
        const flight=this.flightPlan(s,sq.fm,now,c);
        if(flight)return a.plan=flight;
      }
      if(order&&a.orderKind===order.kind&&!warning){
        const kind=order.kind,dir=s.side?-1:1;
        if(kind==='ROUT'){goal=order.point?order.point.slice():[s.x-dir*600,s.y,s.z];boost=1.3;mode='ROUT';}
        else if(kind==='PANIC'){
          const t=order.dir||0;
          goal=[s.x+Math.cos(t)*1050,s.y+(order.lift??a.vertical*300),s.z+Math.sin(t)*1050];
          boost=1.4;mode='PANIC';
        }else if(kind==='COVER'){
          // Keep moving between a particular withdrawing ship and its pursuer.
          // An unconfirmed distress bearing guides the helm, never the guns.
          const runner=this.byId.get(order.anchor);
          if(runner&&alive(runner)){
            const threat=c||order.threat;
            if(this.federationCruiser(s))goal=this.screenStation(s,runner,threat,now).goal;
            else{
              const gap=distance(runner,threat)||1;
              const standOff=Math.min(gap*.55,radius(runner)+radius(s)+Math.max(230,speed*1.6));
              const k=standOff/gap;
              goal=[runner.x+(threat.x-runner.x)*k,runner.y+(threat.y-runner.y)*k+a.vertical*75,runner.z+(threat.z-runner.z)*k];
            }
            boost=1.28;mode='ESCORT';
          }
        }
        else if(kind==='DRIFT'){goal=[s.x+Math.cos(s.yaw)*200,s.y,s.z+Math.sin(s.yaw)*200];boost=.1;mode='DRIFT';}
        else if(kind==='RAM'){const t=this.byId.get(order.target);if(t&&alive(t)){const lead=Math.min(8,distance(s,t)/Math.max(20,speed*1.3));goal=[t.x+(t.vx??Math.cos(t.yaw)*(t.v||0))*lead,t.y+(t.vy||0)*lead,t.z+(t.vz??Math.sin(t.yaw)*(t.v||0))*lead];}else goal=[s.x+Math.cos(s.yaw)*500,s.y,s.z+Math.sin(s.yaw)*500];boost=1.6;mode='RAM';}
        else if(kind==='RESCUE'||kind==='GUARD'){
          const cap=this.byId.get(order.anchor);
          if((capital||this.federationCruiser(s))&&cap&&alive(cap)){
            ({goal,boost}=this.screenStation(s,cap,c||this.searchPoint(s),now));
          }else if(cap&&alive(cap)){
            const foe=st&&st.sides[1-s.side].center,threat=cap.lastHit!=null&&this.byId.get(cap.lastHit)&&alive(this.byId.get(cap.lastHit))?this.byId.get(cap.lastHit):foe;
            let ux=threat?threat.x-cap.x:dir,uz=threat?threat.z-cap.z:0;const n=Math.hypot(ux,uz)||1;ux/=n;uz/=n;
            const theta=(s.seed%628)/100+now*.25*a.orbit,berth=radius(cap)+170;
            goal=[cap.x+ux*berth+Math.cos(theta)*120,cap.y+a.vertical*berth*.25,cap.z+uz*berth+Math.sin(theta)*120];
            // The screen circles its capital just outside the hull, never inside it.
            orbit={x:cap.x,y:cap.y+a.vertical*berth*.25,z:cap.z,r:berth};
          }else goal=[s.x,s.y,s.z];
          if(!capital)boost=1.1;
          mode='ESCORT';
        }else if(order.point){goal=order.point.slice();if(order.spread){goal[0]+=a.lane*order.spread;goal[1]+=a.vertical*order.spread*.45;goal[2]+=a.depth*order.spread;}
          // Keep the cruisers' jump lanes across a holding line. At a
          // capture point the entire line must fit inside the 2600 m zone.
          if(kind==='HOLD'&&order.posture&&s.stn&&capital&&s.race===20){
            // Advance the staggered line as a whole. A common X would
            // make the front rank turn back across the following barges.
            goal=[s.stn[0]+(s.side?-1:1)*(900+s.slen*.3),s.stn[1],s.stn[2]];
          }else if(kind==='HOLD'&&order.spread&&s.stn&&!sq&&this.federationCruiser(s)){
            const y=s.stn[1]-order.point[1],z=s.stn[2]-order.point[2];
            const k=order.posture?1:2200/Math.hypot(2200,y,z);
            goal[1]=order.point[1]+k*y;goal[2]=order.point[2]+k*z;
          }
          // A tug with a hull on the line crawls: a capital does not tow like a fighter.
          boost=kind==='HIDE'?.9:kind==='HOLD'?.8:kind==='CONVOY'?1:kind==='TOW'&&order.slow?.3:1.15;mode=kind==='CONVOY'?'SEARCH':kind;}
        else if(kind==='STRIKE'){const t=this.byId.get(order.target);goal=t&&alive(t)?[t.x,t.y+a.vertical*80,t.z]:[s.x,s.y,s.z];boost=1.2;mode='ATTACK';}
        else if(kind==='BERSERK'){mode='ATTACK';}
        if(kind==='BERSERK'&&c){const n=distance(s,c)||1;goal=[c.x+(s.x-c.x)/n*60,c.y,c.z+(s.z-c.z)/n*60];boost=1.35;}
        // A squadron keeps its shape on a posture order: the leader takes the point, the wingmen their slots.
        let slot=null;
        if(goal&&(!capital||sq)&&FORMATION_ORDERS.has(kind)&&this.formed(s,now)){slot=this.slotFor(s,sq,now);if(slot)goal=slot.goal;}
        if(goal){a.plan={course:capital,goal:slot?this.slotAround(s,slot,goal):this.avoidField(s,goal),boost,mode,target:a.target,reason:a.reason,slot,orbit:slot?null:orbit,station:!slot&&kind!=='COVER'&&kind!=='ROUT'&&kind!=='PANIC'&&kind!=='RAM'&&kind!=='STRIKE'&&kind!=='BERSERK'};return a.plan;}
      }
      // After a long gap without a hostile hit, uncommitted pilots close
      // the occupied sector. Orders, emergency responses, and firing locks still apply normally.
      const pursue=st?.stalled&&!warning&&!order&&!a.response&&!s.routing&&
        !['EVADE','RETREAT'].includes(mode)&&(!c||now-c.seen>3||s.hp>=s.hpMax*.45);
      if(pursue&&['ESCORT','REGROUP'].includes(mode)){
        mode=c?'ATTACK':'SEARCH';a.reason='Rejoining the fight after a lull';
      }
      const leg=capital&&!warning&&!order&&!a.response&&!s.routing&&!s.vendetta&&
        (mode==='ATTACK'||mode==='FLANK'||mode==='SEARCH')?this.capitalLeg(s,now,pursue):null;
      if(warning){
        let dx=s.x-warning.point[0],dy=s.y-warning.point[1],dz=s.z-warning.point[2];
        if(length(dx,dy,dz)<5){dx=-Math.sin(s.yaw)*a.orbit;dy=a.vertical*.5;dz=Math.cos(s.yaw)*a.orbit;}
        const n=length(dx,dy,dz)||1,k=warning.radius+radius(s)+240;
        goal=[warning.point[0]+dx/n*k,warning.point[1]+dy/n*k+speed*1.5*a.vertical,warning.point[2]+dz/n*k];boost=1.45;
      }else if(a.response==='FLEE'&&mode==='RETREAT'){
        // Scatter away from the killer, each on its own line, so one blast cannot take the group.
        const d=a.contacts.get(a.dread)||c||(st&&st.sides[1-s.side].center);
        let ux=d?s.x-d.x:(s.side?1:-1),uz=d?s.z-d.z:0;const n=Math.hypot(ux,uz)||1;ux/=n;uz/=n;
        goal=[s.x+ux*1800-uz*a.lane*900,s.y+a.vertical*600,s.z+uz*1800+ux*a.lane*900];boost=1.35;
      }else if(mode==='RETREAT'||mode==='REGROUP'||mode==='ESCORT'){
        const friend=mode==='ESCORT'&&a.weak&&alive(a.weak)?a.weak:a.friends.find(f=>f.hulls&&alive(f))||a.friends.find(alive);a.anchor=friend?friend.id:-1;
        // Terrain is cover: a pilot falling back puts a rock or the moon between itself and them.
        const cover=mode!=='ESCORT'&&!capital&&st&&!this.formed(s,now)?this.coverFor(s,c):null;
        if(cover){goal=cover;a.anchor=-2;boost=mode==='RETREAT'?1.2:.95;a.plan={goal:this.avoidField(s,goal),boost,mode,target:a.target,reason:a.reason='Falling back behind cover',station:true};return a.plan;}
        boost=mode==='RETREAT'?1.25:.95;
        if(friend&&(capital||this.federationCruiser(s))&&mode==='ESCORT'){
          ({goal,boost}=this.screenStation(s,friend,c||this.searchPoint(s),now));
        }else if(friend){
          const theta=(s.seed%628)/100+now*(capital?.022:.085)*a.orbit;
          const berth=radius(friend)+radius(s)+(capital?330:150);
          goal=[friend.x+Math.cos(theta)*berth,friend.y+a.vertical*berth*.4,friend.z+Math.sin(theta)*berth];
          orbit={x:friend.x,y:friend.y+a.vertical*berth*.4,z:friend.z,r:berth};
        }else if(c){const n=distance(s,c)||1;goal=[s.x+(s.x-c.x)/n*700,s.y+a.vertical*220,s.z+(s.z-c.z)/n*700];}
        else goal=[s.x+(s.side?1:-1)*500,s.y+a.vertical*160,s.z+a.orbit*250];
      }else if(leg){
        goal=leg.goal;boost=leg.boost;a.reason=leg.reason;
      }else if(c&&!(capital&&mode==='SEARCH')){
        const age=Math.min(3,now-c.seen),tx=c.x+(c.vx??Math.cos(c.yaw)*c.v)*age,ty=c.y+c.vy*age,tz=c.z+(c.vz??Math.sin(c.yaw)*c.v)*age;
        const dx=s.x-tx,dz=s.z-tz,n=Math.hypot(dx,dz)||1;
        let range=capital?(this.definitions[s.race].hold||500)*a.preferredRange:55+a.preferredRange*75;
        if(capital&&['pounce','swarm'].includes(a.profile.style))range*=.48;
        if(capital&&['siege','support','ancient'].includes(a.profile.style))range*=1.35;
        if(capital&&st&&st.sides[s.side].plan&&st.sides[s.side].plan.kind==='SIEGE'&&st.sides[s.side].plan.state!=='done')range*=1.6;
        if(pursue&&capital)range=Math.min(range,280);
        if(capital&&s.weaponRole==='artillery'&&s.artilleryRange){range=s.artilleryRange*.72;a.reason='Bombardment station. Keeping the main battery behind the screen';}
        const berth=radius(c)+radius(s)*.65+range;
        const tangent=capital?berth*.62:45+speed*.7;
        const sweep=now*(capital?.055:.20)+(s.seed%97);
        const flank=mode==='FLANK'||(capital&&['flank','encircle','ambush','ancient'].includes(a.profile.style));
        if(flank){
          const theta=c.yaw+(capital?Math.PI*.55:Math.PI*.82)*a.orbit+Math.sin(sweep)*.35;
          goal=[tx+Math.cos(theta)*berth,ty+a.vertical*(capital?320:75),tz+Math.sin(theta)*berth];
        }else{
          const pass=surface(s,c)<range*1.3?1:.35;
          goal=[tx+dx/n*berth-dz/n*tangent*a.orbit*pass,ty+a.vertical*(capital?190:90),tz+dz/n*berth+dx/n*tangent*a.orbit*pass];
        }
        if(mode==='EVADE'){goal[0]+=-dz/n*speed*3*a.orbit;goal[1]+=speed*1.8*a.vertical;goal[2]+=dx/n*speed*3*a.orbit;boost=1.30;}
        else boost=a.response==='CHARGE'?1.35:capital?1.10:1.12;
        if(!capital&&mode!=='EVADE'){
          // The pilot's attack geometry: how it comes in, and the circle it works the target on.
          const h=this.hand(s),g=GEOMETRY[h.geometry]||GEOMETRY.slash,far=surface(s,c)>range*3;
          if(far&&g.climb)goal[1]+=g.climb*Math.min(600,surface(s,c)*.3);
          if(far&&h.geometry==='stalk'){goal=[tx-Math.cos(c.yaw)*berth*1.4,ty+a.vertical*60,tz-Math.sin(c.yaw)*berth*1.4];}
          if(far&&h.geometry==='swarm'){const th=Math.atan2(s.z-tz,s.x-tx)+a.lane*.7;goal=[tx+Math.cos(th)*berth,ty+a.vertical*90,tz+Math.sin(th)*berth];}
          orbit={x:tx,y:ty+a.vertical*(s.gunboat?40:90),z:tz,r:berth*g.r+(s.gunboat?radius(s)*.8:0)};
        }
      }else{
        const bearing=s.side?Math.PI:0,phase=now*.045+a.lane*2;
        const front=(s.side?-1:1)*Math.min(1400,250+now*7);
        const sector=this.searchPoint(s);
        goal=sector?[sector.x,sector.y+a.vertical*100,sector.z+a.lane*150]:sq&&sq.wp?sq.wp.slice():[front,Math.sin(phase)*280,Math.sin(phase*.8+a.orbit)*900];
        if(sector)a.reason='Closing on the enemy fleet sector';
        if(capital&&!pursue){goal[1]+=a.vertical*330;goal[2]+=a.lane*500;}
        // A distant sector is a bearing. Keep separate jump lanes on
        // approach, then release even a wide wing as it comes abreast.
        if(sector&&!pursue&&s.stn&&((!sq&&this.federationCruiser(s))||(capital&&s.race===20))){
          const k=clamp((Math.abs(sector.x-s.x)-800)/2000);
          goal[1]+=(s.stn[1]-goal[1])*k;goal[2]+=(s.stn[2]-goal[2])*k;
        }
        if(distance(s,{x:goal[0],y:goal[1],z:goal[2]})<100)goal=[s.x+Math.cos(bearing+phase)*500,s.y+a.vertical*180,s.z+Math.sin(bearing+phase)*500];
        boost=.98;
      }
      // A formed squadron flies as one: wingmen hold their slots while the leader flies the squadron's
      // intent, until contact breaks it. A pilot with its own emergency, or one whose nature is to
      // break off for a friend, is free.
      let slot=null;
      // A fighter whose mark is inside gun-pass range flies its own pass: fixed guns cannot aim from a slot.
      const run=(mode==='ATTACK'||mode==='FLANK')&&!capital&&!s.gunboat&&(s.slen||20)<120&&c&&surface(s,c)<1250;
      if((!capital||sq)&&!(capital&&s.weaponRole==='artillery')&&!warning&&!a.response&&!run&&this.formed(s,now)&&!(s.vendetta)&&!(a.order&&now<a.order.until&&SOLO_ORDERS.has(a.order.kind))&&!(mode==='ESCORT'&&a.weak&&this.hand(s).breakaway>.55)&&mode!=='EVADE'
        &&!(mode==='RETREAT'&&(s.hp/Math.max(1,s.hpMax)<.45||a.fear>.7))){
        slot=this.slotFor(s,sq,now);if(slot){goal=slot.goal;boost=1;orbit=null;}
      }
      // Only independent combat passes may depart from the standard attack.
      // The original collision, formation, terrain and firing rules still apply.
      let pass=null;
      if(!slot&&!order&&!warning&&!a.response&&!s.vendetta&&!s.routing&&!s.reliefGoal&&
         (mode==='ATTACK'||mode==='FLANK')&&c?.direct&&now-c.seen<1.3&&!c.casualtyReport&&
         (!leg||(leg.target===c.id&&leg.closing>450)||a.profile.tactic==='shield')&&
         s.weaponRole!=='artillery'&&now>=(s.passUntil||0)){
        pass=this.combatPass(s,c,now,capital);
        if(pass){goal=pass.goal;boost=pass.boost;orbit=null;}
      }
      // Command holds a squadron together; without it they spread.
      if(!slot&&st&&!capital&&sq&&sq.cx!=null&&['ATTACK','FLANK','SEARCH','EVADE'].includes(mode)){
        const side=st.sides[s.side],flag=side.flag>=0&&this.byId.get(side.flag);
        if(flag&&alive(flag)&&!side.leaderless){
          const dx=sq.cx-s.x,dy=sq.cy-s.y,dz=sq.cz-s.z,d=length(dx,dy,dz);
          if(d>260){const k=Math.min(.35,(d-260)/1400);goal=[goal[0]+(sq.cx-goal[0])*k,goal[1]+(sq.cy-goal[1])*k,goal[2]+(sq.cz-goal[2])*k];}
        }
      }
      a.plan={goal:slot?this.slotAround(s,slot,goal):this.avoidField(s,goal),boost,mode,target:a.target,reason:pass?.reason||a.reason,slot,orbit,
        course:capital,leg:slot||pass?null:leg,
        tactic:pass?.tactic,wide:!!pass,breakSide:pass?.side,
        station:!slot&&!orbit&&(mode==='REGROUP'||mode==='ESCORT'||mode==='SEARCH')};
      return a.plan;
    }
    // A pass changes the waypoint only. Body aim, engine authority, collision
    // avoidance and the final fixed-gun run all remain with the normal helm.
    combatPass(s,c,now,big,flight){
      const a=s.ai,kind=a.profile.tactic;
      if(kind==='ancient'||kind==='battery'&&(big||s.race!==26))return null;
      const age=now-c.seen,vx=c.vx||0,vy=c.vy||0,vz=c.vz||0;
      const x=c.x+vx*age,y=c.y+vy*age,z=c.z+vz*age;
      const dx=x-s.x,dy=y-s.y,dz=z-s.z,d=length(dx,dy,dz)||1;
      const gap=d-radius(c)-(big?radius(s):0),speed=s.spd||40;
      // Give fixed guns their straight final approach and close-pass break.
      if(gap<(big?250:kind==='envelop'?310:440))return null;
      const n=Math.hypot(dx,dz),ux=n>1?dx/n:Math.cos(s.yaw),uz=n>1?dz/n:Math.sin(s.yaw);
      const side=a.orbit,span=clamp(gap*.43,100,big?700:460);
      const offset=(lateral,up,forward=0)=>[x-uz*lateral+ux*forward,y+up,z+ux*lateral+uz*forward];
      if(s.race===26){
        // Hunter tugs cut across traffic moving sideways through their
        // lane, then fly straight in as the last stretch closes.
        const lead=Math.min(3,(gap-440)/Math.max(40,speed));
        const cut=clamp((vz*ux-vx*uz)*lead,-span,span);
        return {tactic:'sweep',goal:offset(cut,clamp(vy*lead,-span,span)),boost:1.24,
          reason:'Clearing traffic ahead of the constructors'};
      }
      if(kind==='envelop'){
        // Broodmates take unclaimed bearings around the approach axis. Keep
        // each bearing through the turn, even if a neighbour switches prey.
        let lane=a.envelopment;
        if(!lane||lane.target!==c.id||now-lane.last>2){
          const used=new Uint8Array(8);
          for(const f of a.friends){
            const other=f.ai?.envelopment;
            if(alive(f)&&other?.target===c.id&&now-other.last<1.5)used[other.index]++;
          }
          let index=(s.id*3+c.id)&7;
          for(let i=1;i<8;i++){
            const j=(s.id*3+c.id+i*3)&7;
            if(used[j]<used[index])index=j;
          }
          const angle=(index+.5)*Math.PI/4;
          lane=a.envelopment={target:c.id,index,across:Math.cos(angle),up:Math.sin(angle),gap};
        }
        lane.last=now;
        // The flight keeps the approach axis it had at contact. Bend as a
        // group with the distance closed, even if the prey turns across us.
        if(flight){
          const turn=clamp((lane.gap-gap)/Math.max(1,lane.gap-310))*flight.hand*(s.race===1?1.25:.72);
          const across=lane.across*Math.cos(turn)-lane.up*Math.sin(turn);
          const up=lane.up*Math.cos(turn)+lane.across*Math.sin(turn);
          const width=Math.min(span*1.65,(gap-275)*1.12);
          return {tactic:kind,goal:[x-flight.uz*across*width,y+up*width,z+flight.ux*across*width],
            side:Math.sign(across),boost:1.3,reason:up>0?'Encircling the target from above':'Encircling the target from below'};
        }
        const reach=Math.min(span*1.45,(gap-240)*.95);
        return {tactic:kind,goal:offset(reach*lane.across,reach*lane.up),side:Math.sign(lane.across),boost:1.28,
          reason:lane.up>0?'Encircling the target from above':'Encircling the target from below'};
      }
      if(kind==='predict'){
        // Extrapolate only a bounded part of the observed arc. A hard turn
        // outside the field of view cannot redirect this pilot.
        const approach=-(dx*vx+dy*vy+dz*vz)/d;
        const horizon=Math.min(s.race===23?4:2.8, gap/Math.max(60,speed+approach)*.72);
        const curve=Math.min(.5*horizon*horizon,120/(length(c.ax||0,c.ay||0,c.az||0)||1));
        const lead=[vx*horizon+(c.ax||0)*curve,vy*horizon+(c.ay||0)*curve,vz*horizon+(c.az||0)*curve];
        const scale=Math.min(1,gap*.60/(length(...lead)||1));
        // An incoming opponent that can follow the first move is offered
        // one flank. Once it closes, cut across its course. The Borg hold
        // their intercept and never bluff. Re-arm only on a new approach.
        let feint=a.feint;
        if(feint&&(feint.target!==c.id||now-feint.last>2))feint=a.feint=null;
        if(!feint&&s.race!==12&&gap>720&&approach>24&&approach>length(vx,vy,vz)*.62)
          feint=a.feint={target:c.id,start:now,gap,side,ux,uz};
        if(feint)feint.last=now;
        if(feint&&(now-feint.start>=1.9||gap<=feint.gap*.74))feint.committed=true;
        const showing=feint&&!feint.committed;
        const crossing=feint?.committed&&now-feint.start<4.8;
        const swing=showing||crossing?span*feint.side*(showing?.94:-1.25):0;
        const goal=[x+lead[0]*scale-(feint?.uz??uz)*swing,y+lead[1]*scale,z+lead[2]*scale+(feint?.ux??ux)*swing];
        return {tactic:showing?'feint':crossing?'cross':kind,goal,boost:showing?.86:1.21,
          reason:showing?'Drawing their pursuit to one flank':crossing?'Reversing across their approach':'Intercepting their projected course'};
      }
      if(kind==='shield'){
        const ally=a.friends.find(f=>alive(f)&&now-f.hurtT<4&&f.lastHit===c.id);
        if(!ally)return null;
        if(this.federationCruiser(s)){
          const station=this.screenStation(s,ally,c,now,true);
          return station&&{...station,tactic:kind,reason:'Covering a gap in the escort screen'};
        }
        const k=clamp((radius(ally)+radius(s)+160)/Math.max(1,distance(ally,c)),.25,.7);
        return {tactic:kind,goal:[ally.x+(x-ally.x)*k-uz*side*95,ally.y+(y-ally.y)*k,ally.z+(z-ally.z)*k+ux*side*95],
          boost:1.25,reason:'Crossing the line of fire to cover an ally'};
      }
      if(kind==='breach'){
        // Carry momentum past one shoulder of a heavy hull without a ram order.
        if(!capital(c))return null;
        return {tactic:kind,goal:offset(side*Math.min(span*1.6,radius(c)+radius(s)+90),a.vertical*75,span),boost:1.3,
          reason:'Breaking through the capital screen at full thrust'};
      }
      if(kind==='raid'){
        // A fresh discharge is the signal to peel away. Other pilots continue
        // their own attack until their weapons cycle.
        if(gap>1050)return null;
        if(now-s.lastFire<.35&&now>=(a.raidReady||0)){a.peelUntil=now+2.25;a.raidReady=now+8;}
        if(!(now<a.peelUntil))return null;
        return {tactic:kind,goal:offset(side*span*1.8,a.vertical*span,-n*.85),boost:1.3,
          reason:'Peeling away to reload after the strike'};
      }
      if(kind==='ambush'){
        const dive=s.race===8;
        const goal=offset(side*span,dive?span:span*a.vertical*.4);
        goal[0]-=Math.cos(c.yaw)*span*.72;goal[2]-=Math.sin(c.yaw)*span*.72;
        return {tactic:kind,goal,boost:1.17,reason:dive?'Climbing for a dive behind the target':'Slipping behind the target on its blind side'};
      }
      return null;
    }
    // A wingman's slot goal: a point ahead of the slot along the squadron's heading, so a pilot in
    // station flies parallel to the leader instead of chasing a dot, plus what the throttle needs.
    slotFor(s,sq,now){
      const p0=this.slotPoint(s,sq,now);if(!p0)return null;
      // The pilot sees where the slot is by their own reaction delay (timing differs by pilot);
      // the steering itself uses the ship's current position, so the delay never sits in the loop.
      const d=this.delayed(s,'slotBuf',p0),p=[d[0],d[1],d[2],p0[3]];
      const lead=this.byId.get(sq.fm.lead),fm=sq.fm,h=this.hand(s);
      // Formation keeping: fly the slot's own velocity (the leader's, plus the formation's turn
      // carrying the slot round its arc), corrected by the pilot toward the slot. The correction
      // along the heading is floored, so a wingman ahead of its slot eases off; it never turns round.
      // The slot moves along the leader's track at the leader's pace.
      let sv=lead.v||0;
      const fx=p0[4],fz=p0[5],svx=fx*sv,svz=fz*sv;
      const rx=p[0]-s.x,rz=p[2]-s.z,along=rx*fx+rz*fz,side=-rx*fz+rz*fx,off=Math.hypot(rx,rz);
      const k=(.12+.18*h.reform)*(off>p[3]*1.5?1.6:1),spd=s.spd||20,top=s.spdMax||spd*1.3;
      // Far from the slot: fly an intercept on where it will be, at full pace, and ignore its turns.
      // Close: match its velocity. Hysteresis between the two, so the choice does not flicker.
      const farOn=Math.min(p[3]*3,p[3]+600),farOff=Math.min(p[3]*1.8,p[3]+300);
      // A wingman ahead of its slot never turns round for it, near or far: it eases off instead.
      s.slotFar=(s.slotFar?off>farOff:off>farOn)&&(along>-p[3]*1.5||sv<5);
      if(s.slotFar){
        const t=clamp(off/Math.max(10,top-sv*.5),0,8),ix=p[0]+svx*t,iz=p[2]+svz*t,dx=ix-s.x,dz=iz-s.z,dn=Math.hypot(dx,dz)||1;
        const reach=Math.max(60,(s.slen||20)*2,top*1.2);
        // Arrival: close at a pace that falls with the distance left, so the slot is met, not overflown.
        // ...and never more than 1.6 times the formation's own pace, so the squadron still reads as one.
        const want=clamp(sv+(.25+.25*h.reform)*off,spd*.35,Math.min(top,Math.max(sv*1.6,spd*.7)));
        return {goal:[s.x+dx/dn*reach,p[1],s.z+dz/dn*reach],point:p,along,off,want,spacing:p[3],reform:h.reform,far:true};
      }
      // Wheel with the leader. The outer rank has a longer arc to fly (v = ωr).
      // Lead the turn by part of the stick response so the bank travels down
      // the line before a large slot error develops. Leave wide rejoins alone.
      const wheel=!s.gunboat&&!capital(s)&&s.slen<120&&lead.slen<120&&fm.phase!=='BREAK'
        ?clamp(lead.yawV||0,-fm.turnCap,fm.turnCap)*clamp(2.5-off/p[3]) : 0;
      sv-=clamp(wheel*p0[6],-sv*.30,sv*.30);
      // Easing off to let the slot come back is for small corrections; a real rejoin is flown at pace, as an arc.
      // Ahead of its slot, a wingman drops right back and lets the formation come to it.
      // A big hull (80 m or more) turns only with way on, so it never eases off below four-fifths of the formation's pace.
      const big=(s.slen||20)>=80;
      const floor=along<0?Math.max(spd*.25,sv*(big?.8:.5)):off<p[3]*1.2?Math.max(spd*.25,sv*(big?.8:.55)):Math.max(spd*.6,sv*.8);
      // Sideways correction scales with forward pace: at a crawl a small error must not swing the nose.
      // Near the slot a pilot closes gently: never more than 30% off the formation's pace.
      const corr=off<p[3]*2?clamp(along*k,-.3*Math.max(sv,spd*.5),.3*Math.max(sv,spd*.5)):along*k;
      // A rejoin never runs at more than about half as fast again as the formation: a wingman sprinting at
      // three times a crawling squadron's pace reads as a ship that has left it.
      const va=clamp(sv+corr,floor,Math.min(top,Math.max(sv*1.45+spd*.1,spd*.5))),lmax=va*(off<p[3]*1.2?.35:.7),vl=clamp(side*k,-lmax,lmax);
      // Each pilot's own slow wander on the line: a squadron never flies as one autopilot.
      const wander=(.044+.061*(1-this.hand(lead).tight))*Math.sin(now*(.4+.5*h.breath)+h.ph[4]);
      const reach=Math.max(60,(s.slen||20)*2,va*1.2),ang=Math.atan2(vl,va)+wander+wheel*(.5+h.smooth);
      const gx=Math.cos(ang)*fx-Math.sin(ang)*fz,gz=Math.sin(ang)*fx+Math.cos(ang)*fz;
      return {goal:[s.x+gx*reach,p[1],s.z+gz*reach],point:p,along,off,wheel,want:Math.min(top,Math.hypot(va,vl)),spacing:p[3],reform:h.reform};
    }
    // Pass around rocks and moons: if the leg to the goal clips one, fly to a
    // point on its near flank first. Only the first obstruction ahead counts.
    // A wingman whose slot lies beyond a rock goes round the rock, not into it.
    slotAround(s,slot,goal){const g=this.avoidField(s,slot.point);return g===slot.point?goal:g;}
    avoidField(s,goal){
      const f=this.field;if(!f||!f.solids.length)return goal;
      const r0=radius(s),dx=goal[0]-s.x,dy=goal[1]-s.y,dz=goal[2]-s.z,len=length(dx,dy,dz);if(len<1)return goal;
      const reach=Math.min(len,2500),ux=dx/len,uy=dy/len,uz=dz/len;
      let best=null,bu=Infinity;
      for(const o of f.solids){
        const ox=o.x-s.x,oy=o.y-s.y,oz=o.z-s.z,u=ox*ux+oy*uy+oz*uz;
        if(u<-o.r||u>reach+o.r)continue;
        const clear=o.r+r0+70,px=ox-ux*u,py=oy-uy*u,pz=oz-uz*u,miss=length(px,py,pz);
        // Ignore a near miss on the imaginary extension of a clear leg.
        if(u>len&&miss*miss+(u-len)*(u-len)>=clear*clear)continue;
        if(miss>=clear||u>=bu)continue;
        bu=u;best={o,px,py,pz,miss,clear};
      }
      if(!best)return goal;
      const {o,clear}=best;let {px,py,pz,miss}=best;
      if(miss<1){px=-uz;py=0;pz=ux;miss=Math.hypot(px,pz);if(miss<.01){px=1;pz=0;miss=1;}}
      // (px,py,pz) runs from the path's closest point to the centre: pass on the path's own side.
      const k=(clear+40)/miss;
      return [o.x-px*k,o.y-py*k,o.z-pz*k];
    }
    // Ease the intended course away from nearby friendly hulls without
    // slowing the column. Only bend the track across the requested heading,
    // by at most 21 degrees. The usual helm and drive still fly the turn.
    openCourse(s,dx,dy,dz) {
      const [x,y,z]=s.cruiserRoom,rail=Math.hypot(dx,dz);
      const gain=(1-(s.avW||0))/Math.max(.6,Math.hypot(x,y,z));
      const side=(dx*z-dz*x)*gain*.38/Math.max(1,rail),scale=1/Math.sqrt(1+side*side);
      return [(dx-dz*side)*scale,dy+y*gain*Math.min(180,rail*.4),(dz+dx*side)*scale];
    }
    moveCapital(s,now,dt) {
      s.bodyQ??=this.bodyQuaternion(s);
      const p=this.destination(s,now,true),a=s.ai;
      // Traffic only requests a passing altitude, and it blends in and out rather than toggling.
      const avoiding=!!(s.trafficGoal&&now<s.trafficUntil);
      if(avoiding)s.avY=s.trafficGoal[1];
      const aw=this.avoidBlend(s,avoiding,avoiding?s.trafficBrake:1,dt);
      // Passing traffic takes precedence over a debris corridor, as it always has: it only changes altitude.
      const debris=!avoiding&&s.debrisGoal&&now<s.debrisUntil;
      const goal=debris?s.debrisGoal:[p.goal[0],aw>0&&s.avY!=null?p.goal[1]+(s.avY-p.goal[1])*aw:p.goal[1],p.goal[2]];
      let dx=goal[0]-s.x,dy=goal[1]-s.y,dz=goal[2]-s.z;
      if(s.cruiserRoom&&!avoiding&&!debris&&!p.slot&&p.mode!=='RAM'&&p.mode!=='EVADE')
        [dx,dy,dz]=this.openCourse(s,dx,dy,dz);
      for(const other of (s.trafficScan!=null?[]:a.friends.slice(0,10))){
        const d=distance(s,other),safe=radius(s)+radius(other)+90;
        if(d>1&&d<safe){const k=(safe-d)/d;dx+=(s.x-other.x)*k*1.8;dy+=(s.y-other.y)*k;dz+=(s.z-other.z)*k*1.8;}
      }
      // A terrain contact can brake a large hull below its normal turning speed.
      // Give the escape helm an outward course so it can clear the surface again.
      let escape=false;
      if(now<(s.rockUntil||0)&&s.rockN){
        const n=s.rockN,fx=Math.cos(s.yaw),fz=Math.sin(s.yaw),fn=fx*n[0]+fz*n[2];
        if(fn<.3){const tx=fx-n[0]*fn,tz=fz-n[2]*fn,tn=Math.hypot(tx,tz)||1;
          dx=tx/tn*250+n[0]*250;dz=tz/tn*250+n[2]*250;dy=n[1]*250;escape=true;}
      }
      const dist=length(dx,dy,dz),turn=(s.turn||.07)*(p.mode==='RAM'?1.5:1);
      // Holding a point: a capital runs its way in, brakes, and stops. It does not circle or pivot.
      const holding=!escape&&p.station&&(p.mode==='HOLD'||p.mode==='HIDE'||p.mode==='GUARD'||p.mode==='MANEUVER');
      const close=holding&&dist<Math.max(250,(s.slen||300)*.6);
      const err=close?0:angle(Math.atan2(dz,dx)-s.yaw);
      const vectoring=(p.course||p.mode==='SEARCH')&&!close&&p.mode!=='DRIFT';
      const bowRate=vectoring?this.bodyLimits(s).rate:0;
      this.helmTurn(s,err,dt,now,{max:turn,clean:true,capital:true,escape,bowRate});
      const dash=s.spdMax||s.spd*1.3;
      let velocity=clamp(s.spd*p.boost,s.spd*(p.mode==='ESCORT'?.35:.65),dash);
      // The muster parks a 19 km ship well behind its screen. A sustained transit burn
      // builds over the spool and tapers as the ship reaches its pass.
      const approach=p.leg?p.leg.closing:dist;
      const transit=(p.leg||p.mode==='SEARCH')&&approach>1600&&!p.slot&&!debris&&!escape;
      const transitV=Math.max(dash,Math.min(180,Math.max(s.spd*(2.4+a.budget[2]/40),(approach-1600)/25)));
      if(transit){
        velocity+=Math.max(0,transitV-velocity)*clamp((approach-1600)/1500);
        if(!p.leg)a.reason='Transit burn. Closing to sensor contact';
      }
      // An emergency burn: a doomed hull spends everything it has left on the ram.
      if(p.mode==='RAM'&&s.v!==0){velocity=Math.max(dash*1.25,Math.min(90,Math.max(40,(s.slen||300)*.06)));}
      if(p.mode==='DRIFT')velocity=0;
      // A cruiser in a squadron holds its station: the slot's pace, inside its own engines.
      if(p.slot)velocity=clamp(p.slot.want,s.spd*.25,dash);
      velocity=Math.min(velocity,this.leadCap(s,now));
      if(debris){velocity*=s.debrisBrake;a.reason="Avoiding debris corridor";}
      velocity*=s.avBrake??1;
      if(now<(s.trafficBrakeUntil||0))velocity*=.65;
      if(s.stunT&&now<s.stunT)velocity*=.62;
      // A capital answers the fight too: hard turns and engine damage cost speed,
      // and a big hull takes 8 to 30 s to reach full burn (a ram spends everything).
      if(p.mode!=='DRIFT'&&!transit&&p.mode!=='RAM'){
        const hp=clamp((s.hp||1)/Math.max(1,s.hpMax||1),0,1),turnUse=Math.min(1,Math.abs(s.yawV||0)/Math.max(.01,turn));
        velocity*=(1-.25*turnUse)*(.65+.35*hp);
      }
      const spool=p.mode==='RAM'?4:Math.min(30,8+(s.slen||300)/200);
      // Keep the transit drive available until its counter-burn has settled.
      // Crossing combat dash must not cut the force rating beneath an active
      // braking burn, which would create a discontinuity in thrust.
      const settling=(s.fullBurn||0)>dash&&Math.hypot(...(s.thrustA||[]))>dash/spool*.8;
      const onTransit=transit||settling||(s.v||0)>Math.max(dash,s.spd)*1.02;
      const burn=onTransit?Math.max(transitV,dash,s.fullBurn||0):p.mode==='RAM'?Math.max(velocity,dash):Math.max(dash,s.spd);
      const dec=burn/spool*1.5;
      if(holding)velocity=Math.min(velocity,Math.sqrt(2*dec*.55*Math.max(0,dist-(s.slen||300)*.2)));
      s.fullBurn=burn;
      // A long hull can put its bow into the turn before the main engines
      // spool up. Bound lateral thrust by the actual bow, and lead the wake
      // less at cruising speed. Never rotate existing momentum.
      let course,thrust;
      if(vectoring){
        const bow=this.bodyDirection(s,[1,0,0]),heading=Math.atan2(bow[2],bow[0]);
        const desired=Math.atan2(dz,dx),error=angle(desired-heading);
        const track=s.v>8?Math.atan2(s.vz??bow[2],s.vx??bow[0]):heading;
        const lead=.33+.65*clamp(1-(s.v||0)/55);
        course=track+clamp(angle(desired-track),-lead,lead);
        thrust=heading+clamp(error,-.42,.42);
        velocity*=.37+.63*Math.max(0,Math.cos(error));
      }
      const climbLim=Math.min(s.spd*.65,Math.max(6,Math.abs(s.v||0)*.8));
      s.navVy=clamp(dy*.15,-climbLim,climbLim);
      s.throttleWant=velocity;
      const vector=thrust==null?null:[Math.cos(thrust)*velocity,s.navVy,Math.sin(thrust)*velocity];
      this.moveShip(s,dt,{speed:velocity,vertical:s.navVy,velocity:vector,power:burn,spool});
      this.helmBank(s,dt,now,{});
      const pitch=Math.atan2(s.vy,Math.max(12,s.v));s.pitch=(s.pitch||0)+(pitch-(s.pitch||0))*Math.min(1,dt*.6);
      this.helmAttitude(s,now,dt,{mode:p.mode,target:p.target,formed:!!p.slot,course});
      s.mark=p.target;s.mood=MOODS[p.mode]||'ATTACK';
    }
    command(squads,now) {
      this.formations(squads,now);
      for(const sq of squads){
        sq.mem=sq.mem.filter(id=>this.byId.get(id)&&!this.byId.get(id).dead);if(!sq.mem.length)continue;
        if(sq.aiUntil&&sq.aiUntil>now)continue;
        const lead=this.byId.get(sq.fm?.lead) || this.byId.get(sq.mem[0]);if(!lead||!alive(lead))continue;
        const a=this.seedShip(lead),intel=new Map();
        for(const id of sq.mem){const member=this.byId.get(id);if(!member)continue;this.scan(member,now);for(const c of member.ai.contacts.values())if(now-c.seen<5)intel.set(c.id,c);}
        if(!intel.size){sq.tac='ADVANCE';sq.adv=true;sq.tgt=-1;const sector=this.searchPoint(lead);sq.wp=sector?[sector.x,sector.y+a.vertical*100,sector.z+a.lane*150]:[(sq.side?-1:1)*600,a.vertical*280,a.lane*700];sq.aiUntil=now+1;continue;}
        sq.adv=false;
        let tgt=null,score=-Infinity;
        for(const c of intel.values()){const v=1/(1+surface(lead,c)/900)+(1-c.hp/Math.max(1,c.hpMax))*.25+a.rng()*.18;if(v>score){score=v;tgt=c;}}
        // A living flagship shares its target with squadrons in command range.
        const st=this.story&&this.story.ready?this.story:null,side=st&&st.sides[sq.side],flag=side&&side.flag>=0&&!side.leaderless?this.byId.get(side.flag):null;
        if(flag&&alive(flag)&&flag.ai&&flag.ai.target>=0&&distance(flag,lead)<6000){const c=flag.ai.contacts.get(flag.ai.target)||intel.get(flag.ai.target);if(c&&a.rng()<.25+a.traits.discipline*.35){tgt=c;sq.shared=flag.id;}else sq.shared=-1;}
        const doctrine=this.definitions[lead.race].doct;
        const injured=sq.mem.some(id=>{const s=this.byId.get(id);return s.hp/s.hpMax<.45;});
        const deck=Object.keys(doctrine).filter(k=>doctrine[k]>0);
        let tactic='CHARGE',best=-Infinity;
        for(const key of deck){let weight=doctrine[key]*(.30+a.rng());if(key===sq.tac)weight*=.55;if(injured&&['SCREEN','FEIGN'].includes(key))weight*=1.7;if(tgt.hulls&&key==='HUNT')weight*=1.4;if(weight>best){best=weight;tactic=key;}}
        sq.tac=tactic;sq.phase=tactic==='SCREEN'?2:tactic==='FEIGN'?3:1;
        sq.tgt=tgt.id;sq.tgtSq=-1;sq.wp=null;
        const guard=a.friends.find(s=>s.hulls);sq.guard=guard?guard.id:-1;
        sq.aiUntil=now+8+a.rng()*12;sq.until=sq.aiUntil;
      }
    }
    ionLock(g,side,now) {
      const targets=this.targets(g,now);if(!targets.length)return null;
      const reachable=targets.filter(t=>surface(g,t)<Math.max(2200,Math.min(6000,g.slen*.6)));
      let target=null,best=-Infinity;
      for(const t of reachable){
        let score=t.hulls?2:1;
        for(const o of reachable)if(o!==t&&distance(t,o)<210)score+=o.hulls?.35:.5;
        score-=surface(g,t)/5000;if(score>best){best=score;target=t;}
      }
      if(!target)return null;
      const charge=4.2+g.ai.rng()*1.2;
      const lead=Math.min(1.4,charge*g.ai.traits.skill*.3);
      return {gun:g.id,side,target:target.id,point:[target.x+(target.vx??Math.cos(target.yaw)*(target.v||0))*lead,target.y+(target.vy||0)*lead,target.z+(target.vz??Math.sin(target.yaw)*(target.v||0))*lead],
        radius:clamp(150+g.slen*.012,150,270),fire:now+charge,last:0,started:now};
    }
    hitChance(s,t,range,now) {
      const a=this.seedShip(s),ta=this.seedShip(t),dodge=clamp((t.v||t.spd||0)/170);
      return clamp(.39+a.traits.skill*.42+(a.traits.luck-.5)*.12-a.fear*.16-dodge*.20-range*.00012+(capital(t)?.18:0)-(ta.action==='EVADE'?.14:0),.12,.94);
    }
    damage(t,raw,source,now) {
      let amount=raw;
      if(source){amount*=source.damageK||1;if(source.hero)amount*=1.12;}
      amount/=t.armourK||1;
      if(t.hero)amount*=.88;
      // A hull committed to a ram has diverted everything to its forward shields.
      if(t.ramming!=null)amount*=.4;
      if(amount>0&&source&&source.side!==t.side&&this.story.ready){
        this.story.exchange(source,t,now);
        // Even a surviving capital can report a devastating ancient strike.
        if(source.race===17&&amount>=t.hpMax*.2&&amount<t.hp)this.story.raiseAlarm(t,source,now,'firstOne');
      }
      if(source&&source.ai){const a=source.ai;a.confidence=clamp(a.confidence+.009);}
      const ai=t.ai;if(ai)ai.fear=clamp(ai.fear+Math.min(.18,amount/Math.max(1,t.hpMax)*.6));
      return amount;
    }
    intentReason(s,now=this.now){
      const a=s.ai;
      if(s.wreckRun||s.breakaway||now<s.debrisUntil||now<s.trafficUntil)return a.reason;
      if(s.strafe?.reason)return s.strafe.reason;
      if(a.plan?.manoeuvre)return a.plan.reason;
      if(a.salvo?.release>now&&!a.response&&!s.routing&&!(a.order?.until>now)&&['ATTACK','FLANK'].includes(a.action))return 'Holding for a coordinated '+a.salvo.role+' salvo';
      return a.plan?.tactic?a.plan.reason:a.reason;
    }
    describe(s) {
      const a=this.seedShip(s);
      return {traits:{...a.traits},budget:a.budget.slice(),fear:a.fear,confidence:a.confidence,
        action:a.plan?.manoeuvre?a.plan.mode:a.action,reason:this.intentReason(s),contacts:a.contacts.size,visible:[...a.contacts.values()].filter(c=>c.direct).length,sensors:this.senses(s)};
    }
  }
  /* ------------------------------- doctrine -------------------------------
     How each fleet's nerve works. Design choices for drama, not canon; the
     last column is the rationale DECISIONS.md prints.
       rout        squadron mean fear that breaks it (null: never breaks)
       retreat     a single pilot may withdraw on its own
       spread      how strongly fear passes between neighbours (0: none)
       panic       share of pilots who scatter when the flagship falls
       berserk     share who charge instead
       succession  seconds without command before a successor takes over
       pursue      1 hunts routing enemies, 0 re-engages elsewhere
       escape      'jump' leaves by the fleet's arrival effect in reverse, 'edge' flies off
       rally       chance a routed squadron that gets clear turns back
       rescue      propensity to screen crippled capitals and pick up pods
       stand       last-stand weights [ram, volley, abandon ship]
       ruthless    fires on escape pods
       plans       weights for PINCER, AMBUSH, HOLD, RAID, DECAPITATE, SIEGE */
  const PLANS=['PINCER','AMBUSH','HOLD','RAID','DECAPITATE','SIEGE'];
  const D=(rout,retreat,spread,panic,berserk,succession,pursue,escape,rally,rescue,stand,ruthless,plans,why)=>({rout,retreat,spread,panic,berserk,succession,pursue,escape,rally,rescue,stand,ruthless,plans,why});
  const DOCTRINE=[
    D(.62,true,.8,.25,.10,8,.5,'jump',.35,.6,[.2,.4,.3],false,[2,1,3,1,1,2],'A drilled yard navy: breaks by the book and regroups by the book.'),
    D(.55,true,1.3,.45,.30,12,.9,'edge',.2,.3,[.5,.3,0],true,[3,2,0,2,1,0],'A social swarm: fear and fury both run through it like a current.'),
    D(.70,true,.5,.10,.05,3,.3,'jump',.5,.7,[.1,.6,.2],false,[3,0,2,0,1,3],'A coordinated lattice: a node falls, the next one holds the geometry.'),
    D(.45,true,1.0,.40,.10,10,.2,'jump',.4,.8,[.2,.2,.5],false,[1,3,0,3,1,0],'Salvagers: they run early, strike from cover and tow home what they can.'),
    D(.60,true,.6,.20,.05,6,.2,'jump',.6,.9,[0,.5,.4],false,[1,1,3,0,0,3],'A patient choir: holds its line, shelters the wounded, comes back.'),
    D(.72,true,.5,.15,.15,5,.9,'jump',.15,.3,[.35,.45,.1],true,[2,0,2,0,1,4],'Imperial officers fear their superiors more than the enemy. They siege, and they run down the broken.'),
    D(.50,true,.9,.30,.15,7,.3,'jump',.3,.9,[.4,.2,.4],false,[2,3,0,3,3,0],'The Rebellion retreats to fight another day, and never leaves a pilot in the void.'),
    D(.75,true,.4,.10,.20,4,.6,'jump',.5,.7,[.2,.6,.1],false,[3,1,2,0,2,2],'Composed and proud: slow to break, precise in pursuit.'),
    D(.80,true,.3,.30,.50,2,1,'jump',.2,0,[.6,.4,0],true,[2,3,0,3,2,0],'The Shadows are chaos with a purpose: leaderless, they get more dangerous, not less.'),
    D(.60,true,.7,.20,.15,6,.4,'jump',.5,.8,[.4,.4,.2],false,[2,1,3,1,1,2],'EarthForce holds the line and covers its wounded.'),
    D(.55,true,.7,.20,.05,5,.1,'jump',.5,1,[.3,.3,.4],false,[2,1,3,0,1,3],'Starfleet does not hunt a beaten enemy, and always beams out the crew.'),
    D(.90,true,.4,.05,.60,3,1,'jump',.3,.2,[.8,.2,0],true,[3,2,0,3,2,0],'Klingons almost never break; losing the flagship makes them charge.'),
    D(null,false,0,0,0,.5,.6,'jump',0,0,[.3,.7,0],false,[2,0,2,0,1,3],'The Collective has no nerve to break and no captain to lose.'),
    D(.60,true,.6,.20,.05,8,.1,'jump',.5,1,[.1,.3,.6],false,[0,0,4,0,0,3],'A protective convoy: it holds, shelters the wounded and abandons ships before lives.'),
    D(.70,true,.6,.20,.20,4,.6,'jump',.4,.9,[.3,.5,.3],false,[2,1,2,2,2,1],'Marines leave nobody behind and hold together under pressure.'),
    D(.80,true,.3,.10,.30,6,.8,'edge',.1,.1,[.5,.5,0],true,[1,2,1,0,2,3],'The Engineers are indifferent to loss and merciless to the fleeing.'),
    D(.85,true,.2,.05,.40,5,.8,'jump',.2,0,[.5,.5,0],false,[0,4,0,3,2,0],'Hunters: they ambush, they hunt the strongest, and they do not surrender a ship.'),
    D(.90,true,.1,0,0,1,.5,'jump',0,0,[0,1,0],true,[0,0,0,0,1,0],'The First Ones do not plan around anyone. They go where they please and unmake what they choose.'),
    D(.60,true,.6,.20,.10,5,.5,'jump',.4,.3,[.2,.3,.4],false,[1,4,0,3,2,0],'Romulans strike from the cloak and leave when the odds turn.'),
    D(null,false,.1,0,.50,3,1,'jump',0,0,[.9,.1,0],true,[3,1,0,1,3,0],'The Jem\'Hadar never retreat. Losing command only makes them charge.'),
    D(null,true,.1,0,.20,3,.7,'jump',.5,.6,[.5,.5,0],false,[1,0,3,1,3,1],'Space Marines do not break, though a lone ship may fall back to its brothers.'),
    D(null,false,0,.60,.40,10,1,'edge',0,0,[.8,.2,0],true,[3,2,0,1,1,0],'The swarm cannot rout; when the hive ship dies the broods lose synapse and go feral.'),
    D(.60,true,.8,.25,.10,4,.5,'jump',.5,.7,[.4,.2,.4],false,[2,1,1,3,2,1],'A startup fleet: fast, improvised, and willing to pull out and relaunch.'),
    D(null,true,0,0,0,.45,.05,'jump',.95,1,[0,.35,.65],false,[4,1,0,2,5,0],'Each Mind can take command. They cut the opposing chain of command and cover the evacuation.'),
    D(.92,false,.18,.03,.55,3,.8,'jump',.7,.5,[.35,.65,0],false,[2,0,1,0,2,5],'Idiran captains close ranks under fire and carry the assault through even after losing their flagship.'),
    D(.58,true,1.1,.28,.45,7,1,'jump',.25,.1,[.15,.55,.3],true,[2,4,0,5,1,0],'Affront hunting parties spring from cover, chase stragglers and scatter when the hunt turns against them.'),
    D(.86,true,.24,.04,.02,10,.12,'jump',.65,.18,[.05,.82,.13],true,[0,0,3,0,0,8],'Constructor crews keep the demolition schedule, ignoring fleeing traffic and waiting for orders to withdraw.'),
    D(.68,true,.35,.08,.04,1.5,.08,'jump',.85,1,[0,.3,.7],false,[5,2,3,0,0,1],'The species share command across the web. Neighbouring crews close a gap and recover survivors.')
  ];
  // The swarm never holds ground: its capitals go to the prey, even in a station war.
  DOCTRINE[21].hunts=true;
  const SQUAD_NAMES={5:['Black','Onyx','Obsidian','Sabre','Scimitar','Night','Storm','Ash','Void','Iron'],
    6:['Red','Gold','Blue','Green','Grey','Yellow','Tan','Silver','Orange','Purple'],
    7:['Flyer','Crest','Wave','Dawn','Light','Star','Shore','Chime'],8:['Umbra','Hush','Veil','Dusk','Shade','Thorn'],
    9:['Alpha','Beta','Zeta','Delta','Kappa','Omega','Sigma','Tango'],10:['Alpha','Beta','Gamma','Delta','Epsilon','Zeta','Eta','Theta'],
    11:['Blood','Fang','Talon','Blade','Fire','Claw','Spear','Storm'],12:['Nexus','Vinculum','Conduit','Adjunct','Tertiary','Subunit','Cortex','Relay'],
    19:['First','Second','Third','Fourth','Fifth','Sixth','Seventh','Eighth'],20:['Storm','Thunder','Iron','Blade','Hammer','Wrath'],
    21:['Brood','Maw','Spine','Claw','Sway','Hunger'],22:['Falcon','Merlin','Raptor','Dragon','Kestrel','Grasshopper'],
    23:['Footnote','Aside','Caveat','Postscript','Quibble','Errata','Rebuttal','Addendum'],
    24:['Vow','Edict','Vigil','Testament','Pillar','Decree','Penance','Litany'],
    25:['Goad','Spur','Hound','Trophy','Lure','Bait','Snare','Barb'],
    26:['Bypass','Permit','Notice','Clearance','Docket','Annex','Detour','Appeal'],
    27:['Portia','Fabian','Bianca','Viola','Kern','Paul','Salome','Miranda']};
  const DEFAULT_SQUADS=['Alpha','Bravo','Cobalt','Delta','Echo','Falcon','Granite','Hammer','Jade','Kestrel','Lancer','Mercury'];
  const ACE_NAMES=['Vane','Kestrel','Hollow','Saint','Jackal','Ember','Rook','Tally','Spinner','Ghost','Nines','Brass','Lucky','Halo','Tinder','Mako','Dagger','Sparrow','Wick','Cinder','Quill','Slate','Morrow','Juno'];
  const ACE_KILLS=2;
  const OBJECTIVES=[['ANNIHILATE',4],['FLAGSHIP',2.5],['CONVOY',2],['STATION',1.5]];

  /* ------------------------------ war story ------------------------------
     Flagships and succession, squadron morale and routs, last stands, aces,
     vendettas, rescues, battle plans and objectives. Pure simulation: it
     reads and writes ship and squadron state and draws only from its own
     seeded stream and the pilots' streams. The page supplies a host with a
     few actions it cannot do itself (leaving the battle, pods, volleys,
     declaring a winner) and forwards the events to the broadcast. */
  const pickWeighted=(r,w)=>{let t=0;for(const x of w)t+=Math.max(0,x);let u=r()*t;for(let i=0;i<w.length;i++){u-=Math.max(0,w[i]);if(u<0)return i;}return w.length-1;};
  class WarStory {
    constructor(minds){this.minds=minds;this.host=null;this.reset(1);}
    reset(seed){
      this.seed=seed;this.rng=random((seed^0x57a3f1)>>>0);this.events=[];this.now=0;this.ready=false;
      this.sides=[0,1].map(side=>({side,race:0,flag:-1,flagHistory:[],leaderless:false,successorAt:0,plan:null,center:null,lostCaps:0,alive0:0}));
      this.objective=null;this.field=null;this.aceUsed=0;this.rescues=[];this.stands=0;this.nextSecond=0;this.start=null;this.duels=null;this.contact=false;this.lastExchangeAt=null;this.stalled=false;
    }
    doctrine(s){return DOCTRINE[s&&s.race!=null?s.race:0]||DOCTRINE[0];}
    emit(ev){ev.t=ev.t==null?this.now:ev.t;this.events.push(ev);if(this.events.length>512)this.events.splice(0,this.events.length-512);return ev;}
    drain(){const out=this.events;this.events=[];return out;}
    ships(){return this.minds.ships;}
    ship(id){return id>=0?this.minds.ships[id]:null;}
    live(s){return !!s&&alive(s)&&!s.jumped;}
    exchange(source,target,now){
      this.lastExchangeAt=now;
      const attacker=this.minds.squads[source.squad],defender=this.minds.squads[target.squad];
      if(attacker){attacker.lastExchangeAt=now;attacker.recovery=null;attacker.approach=null;}
      if(defender){defender.lastExchangeAt=now;defender.recovery=null;defender.approach=null;}
    }
    // ---- setup, once the muster exists ----
    setup(env){
      // The same seed in a different matchup is a different war: mix in the fleets.
      this.rng=random((this.seed^0x57a3f1^Math.imul(env.sideRace[0]+1,0x9E3779B1)^Math.imul(env.sideRace[1]+7,0x85EBCA6B))>>>0);
      const ships=env.ships,squads=env.squads,r=this.rng;this.field=env.field||null;this.env=env;
      for(const side of [0,1]){
        const st=this.sides[side];st.race=env.sideRace[side];
        const own=ships.filter(s=>s.side===side);st.alive0=own.length;
        // The flagship is the fleet's crown hull; the First Ones' is their eldest.
        const crown=own.filter(s=>(s.hulls||0)>=50)[0]||own.filter(s=>(s.hulls||0)>=10)[0]||own[0];
        st.flag=crown?crown.id:-1;st.flagHistory=[st.flag];
        const names=(SQUAD_NAMES[st.race]||DEFAULT_SQUADS).slice(),used=new Set();
        let k=0;
        for(const sq of squads){
          if(sq.side!==side)continue;
          // Overflow squadrons get a Roman numeral: "Red II", never "Red 2 4".
          let name=names[k%names.length]+(k>=names.length?' '+['','II','III','IV','V','VI','VII','VIII','IX','X'][Math.min(9,Math.floor(k/names.length))]:'');k++;
          while(used.has(name))name+='′';used.add(name);
          sq.name=name;sq.size0=sq.mem.length;sq.state='steady';sq.role='main';sq.lost=0;
          sq.mem.forEach((id,i)=>{const s=ships[id];if(!s)return;s.callsign=s.hero?null:i===0?name+' Leader':name+' '+(i+1);});
        }
      }
      this.chooseObjective(env);
      for(const side of [0,1])this.choosePlan(side,env,true);
      this.ready=true;
      this.emit({type:'warPlan',side:0,plans:this.sides.map(s=>s.plan.kind),objective:this.objective.kind,objSide:this.objective.side,t:0});
    }
    chooseObjective(env){
      const r=this.rng,w=OBJECTIVES.map(o=>o[1]),ships=env.ships;
      const unique=env.sideRace.some(x=>DOCTRINE[x]===DOCTRINE[17]);
      if(unique)w[2]=w[3]=0; // the First Ones do not escort convoys or hold beacons
      let kind=OBJECTIVES[pickWeighted(r,w)][0];
      const forced=env.force&&env.force.objective;if(forced&&OBJECTIVES.some(o=>o[0]===forced))kind=forced;
      const o={kind,side:-1,ids:[],point:null,progress:[0,0],saved:0,lost:0,need:0,done:false};
      if(kind==='CONVOY'){
        const draw=r()<.5?0:1,side=env.force?.convoySide??draw,dir=side?-1:1;
        const pool=ships.filter(s=>s.side===side&&!s.hero&&!(s.hulls>0)&&s.band===1);
        // A player can request a convoy even from a fleet with no escort class.
        // Keep random battles unchanged, and keep the flagship on the field.
        if(forced==='CONVOY'&&pool.length<3){
          const reserves=ships.filter(s=>s.side===side&&!s.hero&&s.id!==this.sides[side].flag&&!pool.includes(s));
          reserves.sort((a,b)=>a.hulls-b.hulls||a.id-b.id);
          pool.push(...reserves.slice(0,4-pool.length));
        }
        const ids=[];for(let i=0;i<pool.length&&ids.length<4;i+=Math.max(1,Math.floor(pool.length/4)))ids.push(pool[i].id);
        if(ids.length<3){kind='ANNIHILATE';o.kind=kind;}
        else{o.side=side;o.ids=ids;o.need=Math.ceil(ids.length/2);o.point=[dir*2600,0,(r()<.5?-1:1)*(5200+r()*1400)];
          for(const id of ids){ships[id].convoy=true;}}
      }
      if(kind==='STATION')o.point=[(r()-.5)*900,(r()-.5)*300,(r()-.5)*2400];
      this.objective=o;
    }
    choosePlan(side,env,first,exclude){
      const st=this.sides[side],d=DOCTRINE[st.race]||DOCTRINE[0],r=this.rng;
      const squads=(env||this.env).squads.filter(q=>q.side===side&&q.mem.some(id=>this.live(this.ship(id))||first));
      const w=d.plans.slice();
      if(!squads.length){w.fill(0);w[5]=1;} // no squadrons: siege is the only plan
      if(exclude)for(const k of exclude)w[PLANS.indexOf(k)]=0;
      // Against a convoy run, waiting is losing: the side that must stop it cannot hold or siege.
      const hunter=this.objective&&this.objective.kind==='CONVOY'&&this.objective.side===1-side;
      if(hunter){w[2]=w[5]=0;}
      if(!first)w[1]=w[3]=0; // ambushes and raids are set before the fight, not mid-war
      if(w.every(x=>x<=0))w[hunter?0:2]=1;
      const env2=env||this.env,all=env2.ships,forced=first&&env2.force?.plans?.[side];
      const wings=squads.filter(q=>!q.command&&q.mem.some(id=>all[id]?.band===0&&(first||this.live(all[id]))));
      const regular=wings.filter(q=>!q.hero);
      // Keep a viable opening draw intact. If a small force lacks the two
      // wings for a pincer, redistribute only that roll over eligible plans.
      const roll=r(),draw=()=>PLANS[pickWeighted(()=>roll,w)];
      let kind=draw();
      if(forced&&PLANS.includes(forced))kind=forced;
      if(wings.length<2)w[0]=0;
      if(!wings.length)w[1]=w[3]=0;
      if(!wings.length&&!squads.some(q=>q.hero))w[4]=0;
      if(!w[PLANS.indexOf(kind)]&&!forced){
        if(w.every(x=>x<=0))w[hunter?4:5]=1;
        kind=draw();
      }
      // Keep aces independent if regular flights suffice. On a small roster
      // their wing may be the only one that can actually execute the plan.
      const need=kind==='PINCER'?2:kind==='RAID'||kind==='AMBUSH'?1:0;
      const fighters=regular.length>=need?regular:wings;
      st.plan={kind,state:'forming',since:this.now,roles:new Map(),cover:null,cycles:0,strikers:0,caps0:st.lostCaps,switches:(st.plan?st.plan.switches+1:0)};
      for(const q of squads){q.role='main';}
      if(kind==='PINCER')fighters.forEach((q,i)=>q.role=i%2?'right':'left');
      if(kind==='AMBUSH'){
        const n=Math.max(1,Math.round(fighters.length/3));fighters.slice(-n).forEach(q=>q.role='ambush');
        st.plan.cover=this.coverPoint(side);
        if(!st.plan.cover&&first){
          // No terrain to hide behind: a hyperspace ambush that jumps in behind them.
          st.plan.hyper=true;const dir=side?-1:1;
          for(const q of fighters.slice(-n))for(const id of q.mem){const s=env.ships[id];if(!s)continue;s.x+=dir*9000+(r()-.5)*400;s.z+=(r()-.5)*1600;s.yaw=side?0:Math.PI;s.delay+=16+r()*4;}
        }
      }
      if(kind==='RAID')fighters.forEach((q,i)=>{if(i%2===0)q.role='raid';});
      if(kind==='DECAPITATE'){const strike=squads.filter(q=>q.hero).concat(fighters).slice(0,2);strike.forEach(q=>q.role='strike');}
      if(kind==='HOLD'||kind==='SIEGE')fighters.forEach((q,i)=>{if(i%2===0)q.role='screen';});
      for(const q of squads){q.roleSize=q.mem.length;q.roleLost=0;}
      return kind;
    }
    coverPoint(side){
      const f=this.field;if(!f)return null;
      const dir=side?-1:1,own={x:dir*-3000,y:0,z:0};
      const spots=[];
      if(f.moon)spots.push({x:f.moon.p[0],y:f.moon.p[1],z:f.moon.p[2],r:f.moon.r,kind:'moon'});
      if(f.nebula)spots.push({x:f.nebula.p[0],y:f.nebula.p[1],z:f.nebula.p[2],r:f.nebula.r*.4,kind:'nebula'});
      for(const k of f.rocks||[])if(k.r>=180)spots.push({x:k.p[0],y:k.p[1],z:k.p[2],r:k.r,kind:'rocks'});
      if(!spots.length)return null;
      spots.sort((a,b)=>distance(a,own)-distance(b,own));
      const c=spots[0];
      // Hide on the side of the cover facing home, out of the enemy's sight line.
      return {x:c.x-dir*(c.r+(c.kind==='nebula'?0:260)),y:c.y,z:c.z,kind:c.kind};
    }
    // ---- per ship, from think() ----
    fearTarget(s,a,base,pressure,dt){
      const d=this.doctrine(s);a.witness=(a.witness||0)*Math.exp(-dt/9);
      let spread=0,n=0;
      for(const f of a.friends){if(n>=8)break;if(!f.ai||f.dead)continue;n++;spread+=Math.max(0,f.ai.fear-a.fear);}
      spread=n?spread/n:0;
      const ratio=clamp(pressure,.5,2);
      let fear=base+d.spread*(spread*.45+a.witness*.07)*ratio;
      // Watching the pilots around you die is frightening at any range, even with no enemy on the scope.
      fear+=Math.min(.55,(a.shock||0)*.14)*(1.1-a.traits.courage*.5);
      // Encircled: enemies on opposite sides. A closed pincer or a sprung ambush
      // frightens through this, not through a scripted morale hit.
      let sx=0,sz=0,k=0;
      for(const c of a.contacts.values()){if(k>=10)break;if(!c.direct||this.now-c.seen>1.5)continue;const dx=c.x-s.x,dz=c.z-s.z,dd=Math.hypot(dx,dz);if(dd<60||dd>1600)continue;sx+=dx/dd;sz+=dz/dd;k++;}
      if(k>=4)fear+=.10*(1-Math.hypot(sx,sz)/k)*Math.min(1,d.spread+.3);
      const st=this.sides[s.side];
      if(st.leaderless)fear+=.10*(1-a.traits.courage)+.05;
      else if(st.flag>=0&&this.live(this.ship(st.flag)))fear-=.05;
      const sq=this.minds.squads[s.squad];
      if(sq&&sq.role==='line'&&st.plan&&st.plan.kind==='HOLD')fear-=.06;
      if(d.rout==null&&!d.retreat)fear*=.55; // fear exists, it just is not allowed to decide
      return clamp(fear);
    }
    targetBonus(s,a,c){
      let v=0;const t=this.ship(c.id);if(!t)return 0;
      if(a.order?.lastStand&&a.order.until>this.now&&a.order.target===c.id&&
        c.direct&&this.minds.fireable(s,t,this.now,c))v+=4;
      if(s.vendetta&&s.vendetta.target===c.id)v+=2.4;
      if((s.ace||s.hero)&&(t.ace||t.hero))v+=.45;
      if(a.order?.kind==='COVER'){
        const protectedShip=this.ship(a.order.anchor);
        if(this.live(protectedShip)){
          if(t.mark===protectedShip.id||t.ai?.target===protectedShip.id||t.id===protectedShip.lastHit)v+=2.5;
          v+=1.2/(1+surface(protectedShip,c)/650);
        }
      }
      if(t.routing||t.ai?.order?.kind==='PANIC'){const d=this.doctrine(s);v+=d.pursue*.55-(1-d.pursue)*.45;}
      const sq=this.minds.squads[s.squad],st=this.sides[s.side],foe=this.sides[1-s.side];
      if(sq&&sq.role==='strike'&&c.id===foe.flag)v+=2;
      const o=this.objective;
      if(o){
        if(o.kind==='FLAGSHIP'&&c.id===foe.flag)v+=.6;
        if(o.kind==='CONVOY'&&t.convoy)v+=.7;
        if(o.kind==='STATION'&&o.point&&length(t.x-o.point[0],t.y-o.point[1],t.z-o.point[2])<2600)v+=.35;
      }
      if(st.plan&&st.plan.kind==='DECAPITATE'&&c.id===foe.flag)v+=.25;
      return v;
    }
    order(s,a,now){
      const o=a.order;if(!o)return null;
      if(now>=o.until||(o.anchor!=null&&!this.live(this.ship(o.anchor))&&o.kind!=='TOW')){a.order=null;if(o.kind==='ROUT'){s.routing=false;}return null;}
      return o;
    }
    setOrder(s,kind,extra){const a=this.minds.seedShip(s);a.order={kind,until:this.now+10,...extra};a.until=0;a.nextThink=0;return a.order;}
    // ---- per step, from the page ----
    step(now,ships,squads){
      this.now=now;if(!this.ready)return;
      if(this.start==null&&ships.some(s=>s.arr))this.start=now;
      const frame=Math.round(now*30);
      // Side centres every half second: cheap and good enough for "away from them".
      if(frame%15===0){
        for(const st of this.sides){
          let x=0,y=0,z=0,n=0,reserves=0,lost=0;
          for(const s of ships)if(s.side===st.side){
            if(s.jumped)continue;
            if(s.dead){lost++;continue;}
            if(!this.live(s)){reserves++;continue;}
            x+=s.x;y+=s.y;z+=s.z;n++;
          }
          st.center=n?{x:x/n,y:y/n,z:z/n,n}:null;
          st.remaining=n+reserves;st.destroyed=lost;
        }
        for(const st of this.sides)this.remnantStep(st,now);
      }
      // Wait until the whole salvo has resolved before assigning survivors.
      if(frame%6===0)for(const st of this.sides)this.distressStep(st,now);
      // Squadron morale, bucketed by squadron id: each one thinks twice a second.
      for(const sq of squads)if((frame+sq.id)%15===0)this.squadMorale(sq,now);
      // Capital crises, bucketed by ship id.
      for(const s of ships)if(this.live(s)&&(s.hulls||s.slen>=180)&&(frame+s.id)%15===7)this.capitalCrisis(s,now);
      for(const side of [0,1]){
        const st=this.sides[side];
        if(st.leaderless&&now>=st.successorAt)this.succeed(side,now);
      }
      // First shots: the moment the war actually starts is a beat worth telling.
      if(!this.contact&&frame%15===3)for(const s of ships)if(this.live(s)&&s.arr&&s.lastFire!=null&&now-s.lastFire<.5&&this.minds.byId.get(s.mark)&&this.minds.byId.get(s.mark).side!==s.side){this.contact=true;this.emit({type:'contact',side:s.side,ship:s.id,partner:s.mark,x:s.x,y:s.y,z:s.z,size:s.slen});break;}
      if(now>=this.nextSecond){this.nextSecond=now+1;this.planStep(now,squads);this.planOrders(now,squads);this.objectiveStep(now);this.rescueStep(now);this.aceDuels(now,ships);}
    }
    squadMorale(sq,now){
      const members=sq.mem.map(id=>this.ship(id)).filter(s=>this.live(s)&&s.ai&&s.arr);
      if(!members.length){sq.cx=null;sq.approach=null;sq.recovery=null;return;}
      let x=0,y=0,z=0,fear=0;for(const s of members){x+=s.x;y+=s.y;z+=s.z;fear+=s.ai.fear;}
      const n=members.length;sq.cx=x/n;sq.cy=y/n;sq.cz=z/n;sq.fear=fear/n;
      this.squadApproach(sq,members,now);
      const lead=members[0],d=this.doctrine(lead),st=this.sides[sq.side];
      // command() prunes the dead from sq.mem, so losses are counted against the original size.
      const lost=Math.max(0,(sq.size0||n)-sq.mem.filter(id=>{const s=this.ship(id);return s&&!s.dead;}).length);
      sq.lost=lost;
      if(sq.state==='steady'){
        if(sq.breakUntil>now||d.rout==null||!d.retreat||sq.hero||now<(sq.rallyUntil||0)||sq.role==='ambush'&&st.plan&&st.plan.state==='forming')return;
        // A squadron remembers. Each loss adds stress at once, sustained fear adds
        // more, calm and a living flagship bleed it off. It breaks on stress, so
        // it breaks on losses actually taken, not on first sight of the enemy.
        const fresh=lost-(sq.lostSeen||0);sq.lostSeen=lost;
        if(sq.engagedAt==null){if(members.some(s=>now-(s.hurtT||-99)<2||now-(s.lastFire||-99)<2))sq.engagedAt=now;else return;}
        const flagNear=st.flag>=0&&this.live(this.ship(st.flag))&&!st.leaderless;
        sq.stress=Math.max(0,(sq.stress||0)+fresh/Math.max(1,sq.size0||n)*2.2+(sq.fear-.35)*.12-(flagNear?.01:0));
        const threshold=d.rout*1.9-(st.leaderless?.2:0);
        if(sq.stress>threshold&&n>=1){
          sq.state='routing';sq.rallyTried=false;sq.routAt=now;sq.escapeAt=now+8+this.rng()*6;
          const foe=this.sides[1-sq.side].center;
          let dx=foe?sq.cx-foe.x:(sq.side?1:-1),dz=foe?sq.cz-foe.z:0;const distance=Math.hypot(dx,dz)||1;dx/=distance;dz/=distance;
          for(const s of members){this.setOrder(s,'ROUT',{point:[sq.cx+dx*650-dz*s.ai.lane*180,s.y,sq.cz+dz*650+dx*s.ai.lane*180],until:sq.escapeAt+1});s.routing=true;}
          this.emit({type:'rout',side:sq.side,squad:sq.id,ship:lead.id,name:sq.name,n,x:sq.cx,y:sq.cy,z:sq.cz,size:lead.slen});
          // A rout is contagious: neighbouring squadrons watched it happen.
          for(const q of this.minds.squads)if(q!==sq&&q.side===sq.side&&q.state==='steady'&&q.cx!=null&&length(q.cx-sq.cx,q.cy-sq.cy,q.cz-sq.cz)<1800)q.stress=(q.stress||0)+.18*(DOCTRINE[st.race]||DOCTRINE[0]).spread;
        }
        return;
      }
      if(sq.state==='routing'){
        const foe=this.sides[1-sq.side].center;
        const clear=!foe||length(sq.cx-foe.x,sq.cy-foe.y,sq.cz-foe.z)>2600;
        const flagAlive=st.flag>=0&&this.live(this.ship(st.flag));
        let early=false;
        if(clear&&flagAlive&&sq.fear<.34&&now-sq.routAt>7&&!sq.rallyTried){
          sq.rallyTried=true;
          early=this.rng()<d.rally;
        }
        if(early||now>=sq.escapeAt){
          // A routine rout always ends in a rally. Both paths release the
          // helm immediately and leave superseding orders intact.
          sq.state='steady';sq.stress=0;sq.rallyUntil=now+18;
          for(const s of members){if(s.ai.order?.kind==='ROUT')s.ai.order=null;s.routing=false;s.ai.fear*=.5;s.ai.until=0;s.ai.nextThink=0;}
          this.emit({type:'rally',side:sq.side,squad:sq.id,ship:lead.id,name:sq.name,anchor:st.flag,n,x:sq.cx,y:sq.cy,z:sq.cz,size:lead.slen});
        }
      }
    }
    squadApproach(sq,members,now){
      const objective=this.objective;
      // Only free combat patrols advance. Convoys, rescue work, defensive
      // stations, and deliberate manoeuvres retain their own destinations.
      if(!objective||objective.done||(objective.kind!=='ANNIHILATE'&&objective.kind!=='FLAGSHIP')||
        sq.state!=='steady'||now-(sq.lastExchangeAt??-Infinity)<2||
        members.every(m=>m.reliefGoal||m.routing||(m.ai.order&&m.ai.order.until>now))){
        sq.approach=null;sq.recovery=null;return;
      }
      const center={x:sq.cx,y:sq.cy,z:sq.cz,side:sq.side};
      const sector=this.minds.searchPoint(center);
      const gap=sector?distance(center,sector):0;
      if(gap<1100){
        sq.approach=null;sq.recovery=null;return;
      }
      const leg=sq.approach;
      if(!sq.recovery){
        // Measure our own advance toward the previous fix. An enemy moving
        // toward a stranded patrol must not keep resetting its clock.
        if(!leg){sq.approach={since:now,sector,gap,gain:0};return;}
        leg.gain+=leg.gap-distance(center,leg.sector);
        leg.sector=sector;leg.gap=gap;
        if(leg.gain>=120){
          leg.since=now;leg.gain=0;return;
        }
        if(now-leg.since<45)return;
      }
      const dx=sector.x-center.x,dy=sector.y-center.y,dz=sector.z-center.z;
      const step=850/gap,horizontal=Math.hypot(dx,dz)||1;
      sq.recovery={x:center.x+dx*step,y:center.y+dy*step,z:center.z+dz*step,
        dx:dx/horizontal,dz:dz/horizontal};
    }
    // Once, when most of a side has actually been destroyed. Delayed
    // arrivals, embarked wings and relief still count towards the muster.
    remnantStep(st,now){
      const {side,remaining}=st,enemy=this.sides[1-side].center;
      if(st.remnant||!st.center||!enemy||!this.objective||this.objective.done||this.host?.finished?.()||
        remaining>Math.min(8,Math.max(2,st.alive0*.2))||st.destroyed<Math.max(3,st.alive0*.6)||
        enemy.n<remaining*1.5)return;
      const line=[],votes=new Map();
      for(const s of this.ships()){
        if(s.side!==side||!this.live(s)||!s.ai||s.convoy||s.race===17||s.deckRun||s.embarked!=null||
          s.reliefGoal||s.reliefPending||s.abandoned||s.ramming!=null||s.cloaked||s.stunT>now||
          s.breakaway?.until>now||this.host?.atHelm?.(s)||(s.stand&&s.stand!=='considered'))continue;
        const a=s.ai,o=a.order;
        // A shaken pilot can turn back. Never interrupt a jump, tow or rescue.
        if(o?.until>now&&(o.jump||!['GUARD','HOLD','HIDE','MANEUVER','STRIKE','ROUT','PANIC','BERSERK'].includes(o.kind)))continue;
        const marks=[];
        for(const c of a.contacts.values()){
          const t=this.ship(c.id);
          if(!c.direct||!this.minds.fireable(s,t,now,c)||t.cloaked||surface(s,t)>Math.max(850,radius(s)+600,s.artilleryRange||0))continue;
          marks.push(t);votes.set(t.id,(votes.get(t.id)||0)+1);
        }
        if(marks.length)line.push({s,a,d:this.doctrine(s),hp:s.hp/Math.max(1,s.hpMax),marks});
      }
      if(!line.length)return;
      // One wounded ship may run. An escort needs a real sighting of
      // the pursuit and enough nerve to fly back between the two ships.
      let runner,guard,best=-Infinity;
      if(remaining>1&&!st.jumps?.length&&this.objective.kind==='ANNIHILATE'&&this.host?.leave){
        for(const r of line){
          const s=r.s;
          if(!r.d.retreat||r.d.rout==null||r.d.escape!=='jump'||s.id===st.flag||s.hero||s.ace||
            (r.hp>.62&&r.a.fear<.72)||!this.host.canJump?.(s))continue;
          for(const g of line){
            const gap=distance(s,g.s);
            if(g===r||g.d.rescue<=0||g.a.traits.courage<.52||gap>1800||!g.marks.some(t=>r.marks.includes(t)))continue;
            const score=g.d.rescue+g.a.traits.courage+(g.s.hero||g.s.ace ? .45 : 0)-r.hp-gap/2000;
            if(score>best){runner=r;guard=g;best=score;}
          }
        }
      }
      // Prefer a common mark, especially the ship bearing down on the runner.
      // No pilot gains a firing solution from another pilot's vote.
      const anchor=runner?.s||line[0].s;
      const priority=t=>votes.get(t.id)+(t.mark===anchor.id||t.ai?.target===anchor.id?2:0)-surface(anchor,t)/950;
      for(const m of line){
        m.marks.sort((a,b)=>priority(b)-priority(a)||a.id-b.id);
        m.target=m===guard?m.marks.find(t=>runner.marks.includes(t)):m.marks[0];
      }
      // One volunteer, facing a substantial hull it can plausibly reach.
      // A slow ship cannot chase a faster target already opening the gap.
      let ram;best=-Infinity;
      for(const m of line){
        const {s,a,d,hp}=m;
        if(m===runner||m===guard||s.hero||s.ace||s.hangar||s.titan||s.hulls>=50||!d.stand[0]||
          hp>.34+.36*d.stand[0]||a.traits.courage+d.stand[0]<1||!(s.spdMax>0))continue;
        for(const t of m.marks){
          const gap=Math.max(0,surface(s,t)-radius(s)),dist=distance(s,t)||1,dx=t.x-s.x,dz=t.z-s.z;
          const closing=s.spdMax-(dx*(t.vx??Math.cos(t.yaw)*t.v)+dz*(t.vz??Math.sin(t.yaw)*t.v))/dist;
          const turn=Math.abs(angle(Math.atan2(dz,dx)-s.yaw))/Math.max(.01,s.turn||0);
          if(t.slen<Math.max(45,s.slen*.55)||closing<12||turn+gap/closing>9||Math.abs(s.y-t.y)>radius(t)+s.spdMax*1.5)continue;
          const score=d.stand[0]+a.traits.aggression-hp-turn*.1-gap/closing*.06;
          if(score>best){ram=m;ram.target=t;best=score;}
        }
      }
      st.remnant=true;this.stands++;
      const until=now+8;
      for(const m of line){
        const {s,a,target}=m,sq=this.minds.squads[s.squad];
        s.routing=false;s.lurk=false;a.response=null;a.breakUntil=m===ram?now+12:until;
        if(sq)sq.breakUntil=Math.max(sq.breakUntil||0,a.breakUntil);
        const order={lastStand:true,target:target.id,until:a.breakUntil};
        if(m===runner){
          const foe=guard.target;
          const dir=Math.atan2(s.z-foe.z,s.x-foe.x);
          const o=this.setOrder(s,'PANIC',{...order,dir,lift:a.vertical*240,reason:'Making a last jump under covering fire'});
          this.chargeJump(st,s,o,guard.s.id,now);
        }else if(m===ram){
          s.stand='RAM';s.ramming=target.id;
          this.setOrder(s,'RAM',{...order,reason:'Last stand. Committing to the ram'});
        }else{
          s.stand=m===guard?'COVER':'VOLLEY';
          if(m===guard){
            this.setOrder(s,'COVER',{...order,anchor:runner.s.id,threat:this.minds.snapshot(target,now),reason:'Holding off pursuit until the jump'});
            this.emit({type:'breakCover',side,ship:s.id,partner:runner.s.id,by:target.id,x:s.x,y:s.y,z:s.z,size:s.slen});
          }else this.setOrder(s,'BERSERK',{...order,reason:'Last stand. Concentrating fire'});
          this.host?.volley?.(s,now,target,true);
        }
      }
      const {s,target}=guard||ram||line[0];
      this.emit({type:'lastStand',remnant:true,side,ship:s.id,kind:s.stand,partner:target.id,
        runner:runner?.s.id,rammer:ram?.s.id,n:line.length-(runner?1:0)-(ram?1:0),left:remaining,x:s.x,y:s.y,z:s.z,size:s.slen});
    }
    capitalCrisis(s,now){
      const frac=s.hp/Math.max(1,s.hpMax),a=s.ai;
      if(!a||this.host?.atHelm?.(s)||s.convoy||a.order?.jump||a.order?.lastStand||this.host?.finished?.())return;
      // Last stand: a doomed capital chooses how to go.
      // Doomed: nearly gone, or badly hurt and outgunned where it stands.
      const doomed=frac<.30||(frac<.45&&(a.pressure||0)>1.6);
      if(doomed&&!s.stand&&now-(s.hurtT||-99)<3&&!(s.hulls>=50&&this.objective&&this.objective.kind==='FLAGSHIP')){
        s.stand='considered';const d=this.doctrine(s),w=d.stand.slice();
        const foes=this.ships().filter(t=>t.side!==s.side&&this.live(t)&&(t.hulls||t.slen>=180)&&surface(s,t)<1400+s.slen*.8);
        foes.sort((l,r)=>distance(s,l)-distance(s,r));
        if(!foes.length||s.v===0&&s.hulls>=50)w[0]=0;
        if(s.hero||s.ace)w[0]=w[2]=0;
        const total=w.reduce((x,y)=>x+y,0);
        // Most doomed ships simply die: a stand needs the nerve and a reason.
        if(total<=0||a.rng()>Math.min(.85,total)*(.45+a.traits.courage*.5))return;
        const kind=['RAM','VOLLEY','ABANDON'][pickWeighted(a.rng,w)];
        s.stand=kind;this.stands++;
        const target=foes[0];
        if(kind==='RAM'){this.setOrder(s,'RAM',{target:target.id,until:now+40});s.ramming=target.id;}
        if(kind==='VOLLEY'&&this.host&&this.host.volley)this.host.volley(s,now,target);
        if(kind==='ABANDON'&&this.host&&this.host.abandon)this.host.abandon(s,now);
        this.emit({type:'lastStand',side:s.side,ship:s.id,kind,partner:target?target.id:null,x:s.x,y:s.y,z:s.z,size:s.slen});
        return;
      }
      // A crippled capital under fire calls for a screen.
      if(frac<.38&&frac>0&&now-(s.hurtT||-99)<3&&!s.rescue&&!s.stand){
        const d=this.doctrine(s);if(d.rescue<=0)return;
        const pool=this.minds.squads.filter(q=>q.side===s.side&&q.state==='steady'&&!(q.breakUntil>now)&&!q.rescue&&!['strike','ambush','raid'].includes(q.role)&&q.cx!=null&&!q.mem.includes(s.id)&&length(q.cx-s.x,q.cy-s.y,q.cz-s.z)<Math.max(3500,s.slen*2));
        if(!pool.length||this.rng()>d.rescue)return;
        pool.sort((l,r)=>length(l.cx-s.x,l.cy-s.y,l.cz-s.z)-length(r.cx-s.x,r.cy-s.y,r.cz-s.z));
        const q=pool[0];q.rescue={cap:s.id,until:now+22,t0:now};s.rescue={squad:q.id,t0:now};
        for(const id of q.mem){const m=this.ship(id);if(this.live(m))this.setOrder(m,'RESCUE',{anchor:s.id,until:now+22});}
        this.rescues.push({kind:'screen',cap:s.id,squad:q.id,t0:now,until:now+22,side:s.side});
        this.emit({type:'rescueStart',side:s.side,ship:s.id,squad:q.id,name:q.name,kind:'screen',x:s.x,y:s.y,z:s.z,size:s.slen});
      }
    }
    rescueStep(now){
      for(const r of this.rescues){
        if(r.done)continue;
        const cap=this.ship(r.cap);
        if(r.kind==='screen'){
          const q=this.minds.squads[r.squad];
          if(!this.live(cap)){r.done=true;if(q)q.rescue=null;this.emit({type:'rescue',side:r.side,ship:r.cap,squad:r.squad,kind:'screen',outcome:'lost',x:cap.x,y:cap.y,z:cap.z,size:cap.slen});}
          else if(now>=r.until){r.done=true;if(q)q.rescue=null;cap.rescue=null;cap.rescued=true;this.emit({type:'rescue',side:r.side,ship:r.cap,squad:r.squad,kind:'screen',outcome:'saved',x:cap.x,y:cap.y,z:cap.z,size:cap.slen});}
        }
      }
      if(this.rescues.length>40)this.rescues=this.rescues.filter(r=>!r.done);
    }
    succeed(side,now){
      const st=this.sides[side];st.leaderless=false;
      const pool=this.ships().filter(s=>s.side===side&&this.live(s)&&s.arr&&!s.routing);
      pool.sort((a,b)=>((b.hulls||0)*1e6+(b.hpMax||0)*(b.hp/Math.max(1,b.hpMax)))-((a.hulls||0)*1e6+(a.hpMax||0)*(a.hp/Math.max(1,a.hpMax)))||a.id-b.id);
      const next=pool.find(s=>!s.ai?.order?.jump)||pool[0];if(!next){st.flag=-1;return;}
      st.flag=next.id;st.flagHistory.push(next.id);
      for(const s of pool)if(s.ai){s.ai.fear*=.75;if(s.ai.order&&!s.ai.order.lastStand&&(s.ai.order.distress==null||s===next)&&['PANIC','BERSERK'].includes(s.ai.order.kind)){
        s.ai.order=null;s.ai.response=null;s.ai.nextThink=0;
      }}
      this.emit({type:'successor',side,ship:next.id,x:next.x,y:next.y,z:next.z,size:next.slen});
    }
    // One distress call per salvo. Keep the original fix so a relayed
    // warning cannot track a cloaked killer or produce a firing solution.
    raiseAlarm(t,killer,now,cause){
      const st=this.sides[t.side];
      if(this.objective?.done||this.host?.finished?.()||t.race===17)return;
      if(cause!=='flagship'&&(st.distress||now<(st.calmUntil||0)))return;
      const threat=killer?{...this.minds.snapshot(killer,now,false),confidence:.65,casualtyReport:true}:null;
      st.distress={cause,at:now,x:t.x,y:t.y,z:t.z,threat};
      st.calmUntil=now+16;
    }
    freeToBreak(s,now){
      if(!this.live(s)||!s.arr||!s.ai||s.race===17||s.convoy||s.abandoned||s.ramming!=null||
        s.volleyUntil>now||s.routing||s.reliefGoal||s.deckRun||s.embarked!=null||this.host?.atHelm?.(s))return false;
      const o=s.ai.order;
      return !o||now>=o.until||(!o.distress&&['GUARD','HOLD','HIDE','MANEUVER','STRIKE'].includes(o.kind));
    }
    chargeJump(st,s,order,escort,now){
      order.jump={ready:now+2.6+Math.min(2,s.slen/200)+Math.abs(s.ai.depth),deadline:order.until-.25,escort};
      (st.jumps??=[]).push({s,order});
      this.emit({type:'panicJump',outcome:'charging',side:s.side,ship:s.id,partner:escort,x:s.x,y:s.y,z:s.z,size:s.slen});
    }
    distressStep(st,now){
      // Charging takes place in the fight. A hull may die, be recalled,
      // lose its drive to a stun, or fail to turn into the escape lane.
      if(st.jumps?.length)st.jumps=st.jumps.filter(({s,order})=>{
        const jump=order.jump;
        let outcome='aborted';
        if(s.dead)outcome='lost';
        else if(s.ai.order===order&&this.live(s)&&!s.deckRun&&!s.abandoned&&s.ramming==null&&
          !this.host?.finished?.()&&!this.host?.atHelm?.(s)&&now<jump.deadline){
          const aligned=Math.cos(s.yaw-order.dir)>.42;
          if(now<jump.ready||s.stunT>now||now-s.hurtT<1||!aligned||s.breakaway?.until>now)return true;
          // A rear guard can fall during the charge. The departing
          // ship must still be allowed to leave when the drive comes up.
          if((!order.lastStand||this.host.canJump?.(s))&&this.host.leave(s,now,'jump'))outcome='escaped';
        }
        order.jump=null;order.reason='Jump interrupted. Breaking away';
        this.emit({type:'panicJump',outcome,ship:s.id,side:s.side,partner:jump.escort,x:s.x,y:s.y,z:s.z,size:s.slen});
        return false;
      });
      const call=st.distress;if(!call)return;
      if(this.objective?.done||this.host?.finished?.()){st.distress=null;return;}
      if(!call.pending)this.distressRoster(st,call,now);
      const {threat,pending}=call;
      for(let i=pending.length-1;i>=0;i--){
        const m=pending[i],s=m.ship,a=s.ai;
        // Seeing a wingman peel away can beat the command relay.
        if(now<m.at&&(m.runner||!a.friends.some(f=>this.live(f)&&f.ai?.order?.distress===call.at&&
          f.ai.order.relayAt<=now&&distance(f,s)<900)))continue;
        pending.splice(i,1);
        if(!this.freeToBreak(s,now))continue;
        const sq=this.minds.squads[s.squad],until=now+8+Math.abs(a.depth)*4;
        a.breakUntil=until;a.nextThink=0;a.until=0;s.lurk=false;
        if(sq){sq.breakUntil=Math.max(sq.breakUntil||0,until);sq.recovery=null;sq.approach=null;}
        if(threat){
          a.dread=threat.id;
          const seen=a.contacts.get(threat.id);
          if(this.live(this.ship(threat.id))&&(!seen||seen.seen<threat.seen-.5))a.contacts.set(threat.id,{...threat});
        }
        a.responseUntil=until;a.shock=Math.max(a.shock||0,1.6);
        if(m.flee){
          const from=threat||this.sides[1-s.side].center||call;
          // Peel off on either beam, above and below the stricken flight.
          const bearing=Math.atan2(s.z-from.z,s.x-from.x);
          const dir=bearing+(a.lane<0?-1:1)*(.25+Math.abs(a.lane)*1.04);
          a.response='FLEE';a.fear=Math.max(a.fear,.68);
          const order=this.setOrder(s,'PANIC',{dir,lift:(a.vertical<0?-1:1)*(200+Math.abs(a.vertical)*510),until,distress:call.at,relayAt:now+.18});
          if(m.jump){
            order.reason='Charging the drive for an emergency jump';
            this.chargeJump(st,s,order,m.escort,now);
          }
        }else if(m.runner&&this.live(m.runner)&&m.runner.ai.order?.kind==='PANIC'){
          a.response=null;
          this.setOrder(s,'COVER',{anchor:m.runner.id,until,distress:call.at,threat:threat||this.sides[1-s.side].center||{x:call.x,y:call.y,z:call.z}});
          if(m.featured)this.emit({type:'breakCover',side:s.side,ship:s.id,partner:m.runner.id,by:threat?.id,x:s.x,y:s.y,z:s.z,size:s.slen});
        }else{
          a.order=null;a.response='CHARGE';
        }
      }
      if(!pending.length)st.distress=null;
    }
    distressRoster(st,call,now){
      const {cause,threat}=call,side=st.side,run=[],fight=[];
      const severe=cause==='firstOne'||cause==='flagship'||st.recentLosses?.length>=Math.max(4,st.alive0*.2);
      // Nerve belongs to the captain, including when allies share a side.
      for(const s of this.ships()){
        if(s.side!==side||!this.freeToBreak(s,now))continue;
        const d=this.doctrine(s);if(!d.retreat||d.rout==null)continue;
        const a=s.ai,tr=a.traits,range=distance(s,call),local=clamp(1-range/2200);
        const risk=(severe?.67:.44)+local*.2+d.panic*.55+d.spread*.15+(1-s.hp/Math.max(1,s.hpMax))*.42+
          a.fear*.28-tr.courage*.65-tr.discipline*.14-d.berserk*.5+(.65-d.rout)*.55;
        const flee=s.id!==st.flag&&!s.hero&&!s.ace&&tr.luck*.85+a.depth*.2<risk;
        const at=call.at+Math.min(1.65,range/2700)+Math.abs(a.vertical)*.32;
        (flee?run:fight).push({ship:s,flee,at,risk});
      }
      // A captain with no free lane must turn under fire. Do not drain
      // a fleet with a series of timed jumps or jump the last combatant.
      const limit=severe?Math.min(3,Math.floor((run.length+fight.length)/6)+1):0;
      run.sort((a,b)=>b.risk-a.risk||a.ship.id-b.ship.id);
      let jumps=0,covering=0;
      for(const m of run){
        const s=m.ship;
        if(jumps<limit&&this.host?.leave&&this.host.canJump?.(s)&&this.doctrine(s).escape==='jump'){
          m.jump=true;jumps++;
        }
      }
      // Rescue-minded pilots volunteer first. Pair each with a nearby
      // runner, favouring those trying to get a jump drive online.
      fight.sort((a,b)=>b.ship.ai.traits.courage-a.ship.ai.traits.courage||a.ship.id-b.ship.id);
      for(const m of fight){
        const s=m.ship,d=this.doctrine(s);
        if(!d.rescue||covering>=Math.ceil(run.length*.55)||s.ai.traits.courage<.53)continue;
        let best=null,cost=Infinity;
        for(const r of run){
          if(r.escort!=null)continue;
          const gap=distance(s,r.ship),score=gap-(r.jump?850:0)-(s.squad>=0&&s.squad===r.ship.squad?400:0);
          if(gap<1500+2300*d.rescue&&score<cost){cost=score;best=r;}
        }
        if(!best)continue;
        best.escort=s.id;m.runner=best.ship;m.at=Math.max(m.at,best.at);
        m.featured=covering++===0;
      }
      call.pending=fight.concat(run);
      if(run.length){
        const lead=run.find(m=>m.jump)?.ship||run[0].ship;
        this.emit({type:'fleetPanic',side,ship:lead.id,by:threat?.id,cause,n:call.pending.length,
          fleeing:run.length,charging:fight.length-covering,covering,jumps,x:lead.x,y:lead.y,z:lead.z,size:lead.slen});
      }
    }
    // ---- deaths, from kill() ----
    onDeath(t,killer,now){
      this.now=now;if(!this.ready)return;
      const st=this.sides[t.side];
      if(t.hulls||t.slen>=180)st.lostCaps++;
      // Witnesses: allies near the loss take it to heart, weighted by what was lost.
      const weight=t.hulls>=50?2.2:(t.hulls||t.slen>=180)?1.4:t.hero?1.2:.5;
      const hostile=killer&&killer.side!==t.side&&this.live(killer);
      if(killer&&killer.side!==t.side){st.lossAt=now;this.exchange(killer,t,now);}
      for(const s of this.minds.nearby(t,1400))if(s.side===t.side&&s.ai&&distance(s,t)<1400){
        s.ai.witness=Math.min(4,(s.ai.witness||0)+weight);
        s.ai.shock=Math.min(5,(s.ai.shock||0)+weight);
        // The shot that killed a wingman shows where it came from: a report, not a firing lock.
        if(hostile){s.ai.dread=killer.id;const c=s.ai.contacts.get(killer.id);if(!c||now-c.seen>.5)s.ai.contacts.set(killer.id,{...this.minds.snapshot(killer,now,false),confidence:.8,casualtyReport:true});s.ai.nextThink=0;}
      }
      if(hostile&&killer.race===17&&t.embarked==null)this.raiseAlarm(t,killer,now,'firstOne');
      if(hostile&&t.embarked==null){
        // A volley can erase every nearby witness while the flank flights
        // survive kilometres away. A burst of casualty reports reaches those
        // pilots through command; isolated distant losses remain local.
        const losses=st.recentLosses||(st.recentLosses=[]);losses.push(now);
        while(losses.length&&losses[0]<now-3)losses.shift();
        if(losses.length>=Math.max(3,Math.ceil(st.alive0*.1))&&now-(st.shockBroadcastAt??-Infinity)>=4){
          st.shockBroadcastAt=now;
          this.raiseAlarm(t,killer,now,'losses');
          for(const s of this.ships())if(s.side===t.side&&this.live(s)&&s.ai){
            const a=s.ai;a.shock=Math.max(a.shock||0,2.2);a.witness=Math.max(a.witness||0,1.4);a.dread=killer.id;a.nextThink=0;
            const c=a.contacts.get(killer.id);if(!c||now-c.seen>.5)a.contacts.set(killer.id,{...this.minds.snapshot(killer,now,false),confidence:.6,casualtyReport:true});
          }
        }
      }
      // The flagship.
      if(t.id===st.flag){
        st.flag=-1;
        this.emit({type:'flagshipDown',side:t.side,ship:t.id,by:killer?killer.id:null,x:t.x,y:t.y,z:t.z,size:t.slen});
        if(this.objective&&this.objective.kind==='FLAGSHIP'&&!this.objective.done){this.objective.done=true;this.declare(1-t.side,'flagship',now);}
        else{
          const d=DOCTRINE[st.race]||DOCTRINE[0];st.leaderless=true;st.successorAt=now+d.succession*(.8+this.rng()*.4);
          this.raiseAlarm(t,hostile?killer:null,now,'flagship');
          let panic=0,berserk=0;
          for(const s of this.ships()){
            if(s.side!==t.side||!this.live(s)||!s.ai||!s.arr||s.hulls>=10)continue;
            // Fleets that can break answer through the distress network.
            // Others retain their own synapse loss and last-charge reactions.
            const own=this.doctrine(s);
            if((own.retreat&&own.rout!=null)||!this.freeToBreak(s,now))continue;
            const a=s.ai,u=a.rng();
            if(s.race===21&&u<own.panic*(1.15-a.traits.courage)){this.setOrder(s,'PANIC',{until:now+4+a.rng()*5,dir:a.rng()*6.283});panic++;}
            else if(u<own.panic*(1.15-a.traits.courage)+own.berserk*(.4+a.traits.aggression)){this.setOrder(s,'BERSERK',{until:now+8+a.rng()*6});berserk++;}
            a.fear=clamp(a.fear+.25*(own.spread>0?1:.3));
          }
          for(const q of this.minds.squads)if(q.side===t.side&&q.state==='steady')q.stress=(q.stress||0)+.3*Math.max(.3,d.spread);
          if(panic||berserk)this.emit({type:'shock',side:t.side,ship:t.id,panic,berserk,x:t.x,y:t.y,z:t.z,size:t.slen});
        }
      }
      if(killer&&killer.side!==t.side&&this.live(killer)){
        // Aces: a small craft that reaches the threshold earns a callsign.
        // The side's first ace needs ACE_KILLS, each later one a kill more, at most four.
        const ks=this.sides[killer.side];
        if(!killer.hero&&!killer.ace&&!(killer.hulls>0)&&(killer.band===0||killer.slen<60)&&(ks.aces||0)<4&&(killer.kills||0)>=ACE_KILLS+(ks.aces||0)){
          ks.aces=(ks.aces||0)+1;
          killer.ace=ACE_NAMES[this.aceUsed++%ACE_NAMES.length]+(this.aceUsed>ACE_NAMES.length?' '+Math.ceil(this.aceUsed/ACE_NAMES.length):'');
          const a=this.minds.seedShip(killer);a.traits.skill=Math.min(.98,a.traits.skill+.06);a.traits.courage=Math.min(.98,a.traits.courage+.05);
          this.emit({type:'ace',side:killer.side,ship:killer.id,name:killer.ace,kills:killer.kills,x:killer.x,y:killer.y,z:killer.z,size:killer.slen});
        }
        // Vendettas settled.
        if(killer.vendetta&&killer.vendetta.target===t.id){this.emit({type:'vendettaSettled',side:killer.side,ship:killer.id,partner:t.id,lost:killer.vendetta.lost,x:t.x,y:t.y,z:t.z,size:t.slen});killer.vendetta=null;}
      }
      // Vendettas begun: an ace (or hero) who loses a wingman remembers who did it.
      const sq=this.minds.squads[t.squad];
      if(sq&&killer&&this.live(killer)&&killer.side!==t.side)for(const id of sq.mem){
        const ace=this.ship(id);
        if(ace===t||!this.live(ace)||!(ace.ace||ace.hero)||ace.vendetta||distance(ace,t)>3000)continue;
        ace.vendetta={target:killer.id,lost:t.id,since:now};
        this.emit({type:'vendetta',side:ace.side,ship:ace.id,partner:killer.id,lost:t.id,x:ace.x,y:ace.y,z:ace.z,size:ace.slen});
        break;
      }
      for(const s of this.ships())if(s.vendetta&&(s.vendetta.target===t.id&&s.vendetta.lost!==undefined&&killer!==s)){s.vendetta=null;}
      if(t.vendetta){this.emit({type:'vendettaFailed',side:t.side,ship:t.id,partner:t.vendetta.target,x:t.x,y:t.y,z:t.z,size:t.slen});t.vendetta=null;}
      if(t.convoy&&this.objective&&this.objective.kind==='CONVOY'&&!this.objective.done){this.objective.lost++;this.emit({type:'convoyLost',side:t.side,ship:t.id,lost:this.objective.lost,x:t.x,y:t.y,z:t.z,size:t.slen});}
    }
    onLeave(s,now){
      if(s.convoy&&this.objective&&this.objective.kind==='CONVOY'&&!this.objective.done&&s.convoyHome){this.objective.saved++;this.emit({type:'convoySaved',side:s.side,ship:s.id,x:s.x,y:s.y,z:s.z,size:s.slen});}
      const st=this.sides[s.side];
      if(s.id===st.flag){st.flag=-1;st.leaderless=true;st.successorAt=now+2;}
    }
    declare(side,reason,now){if(this.host&&this.host.declare)this.host.declare(side,reason,now);}
    // ---- battle plans ----
    planStep(now,squads){
      const lastExchange=this.lastExchangeAt??this.start;
      const seekBattle=this.objective?.kind==='ANNIHILATE'||this.objective?.kind==='FLAGSHIP';
      this.stalled=seekBattle&&!this.objective.done&&lastExchange!=null&&
        now-lastExchange>=45&&this.sides.every(side=>side.center);
      for(const side of [0,1]){
        const st=this.sides[side],p=st.plan;if(!p||p.state==='done')continue;
        const foe=this.sides[1-side].center,own=st.center;if(!foe||!own)continue;
        const mine=squads.filter(q=>q.side===side);
        const roleLoss=role=>{let size=0,lost=0;for(const q of mine)if(q.role===role){const was=q.roleSize||q.mem.length;size+=was;lost+=Math.max(0,was-q.mem.filter(id=>{const s=this.ship(id);return s&&!s.dead;}).length);}return size?lost/size:0;};
        const dir=side?-1:1,age=now-p.since;
        // A plan gets a fair chance before it can fail, and a fleet changes plan at most twice.
        const endPlan=()=>{
          p.state='done';
          for(const q of mine){q.role='main';q.aiUntil=0;}
          // Clear plan stations on the same tick, including unsquadded capitals.
          // A station objective or a rescue owns its own orders.
          for(const s of this.ships())if(s.side===side&&s.ai?.order?.posture){
            s.ai.order=null;s.ai.until=0;s.ai.nextThink=0;s.lurk=false;
          }
        };
        const fail=why=>{
          if(age<18)return;
          endPlan();
          const to=p.switches>=2?'CHARGE':this.choosePlan(side,null,false,[p.kind]);
          this.emit({type:'planSwitch',side,from:p.kind,to,why,x:own.x,y:own.y,z:own.z});
        };
        const win=what=>{
          endPlan();
          this.emit({type:'planWorked',side,plan:p.kind,what,x:foe.x,y:foe.y,z:foe.z});
        };
        if(p.kind==='PINCER'){
          if(p.state==='forming'){
            // A wing has closed when it sits on the enemy's flank, off their centre line and in range.
            let left=false,right=false;
            for(const q of mine){
              if((q.role!=='left'&&q.role!=='right')||q.cx==null||q.state==='routing')continue;
              const lat=(q.cz-foe.z)*(q.role==='left'?-1:1);
              if(lat>1100&&length(q.cx-foe.x,q.cz-foe.z)<3800){
                if(q.role==='left')left=true;else right=true;
              }
            }
            if(left&&right)win('closed');
            else if(roleLoss('left')>.5||roleLoss('right')>.5)fail('a wing was cut off');
            else if(age>70)fail('the wings never met');
          }
        }else if(p.kind==='AMBUSH'){
          if(p.state==='forming'){
            const hidden=mine.filter(q=>q.role==='ambush'&&q.cx!=null&&q.mem.some(id=>this.live(this.ship(id))));
            const near=hidden.some(q=>length(q.cx-foe.x,q.cy-foe.y,q.cz-foe.z)<3200);
            const found=hidden.some(q=>q.mem.some(id=>{const s=this.ship(id);return s&&s.ai&&now-(s.hurtT||-99)<2;}));
            if(!hidden.length&&age>18){fail('the ambushers were lost');continue;}
            if(near||hidden.length&&age>60){p.state='sprung';for(const q of hidden){q.role='main';q.tac='CHARGE';q.aiUntil=0;for(const id of q.mem){const s=this.ship(id);if(s&&s.ai&&s.ai.order&&s.ai.order.kind==='HIDE')s.ai.order=null;s&&(s.lurk=false);}}
              this.emit({type:'planWorked',side,plan:'AMBUSH',what:'sprung',x:hidden[0]?hidden[0].cx:own.x,y:hidden[0]?hidden[0].cy:own.y,z:hidden[0]?hidden[0].cz:own.z});}
            else if(found&&!p.hyper){for(const q of hidden){q.role='main';for(const id of q.mem){const s=this.ship(id);if(s){s.lurk=false;if(s.ai&&s.ai.order&&s.ai.order.kind==='HIDE')s.ai.order=null;}}}fail('the ambush was found');}
          }
        }else if(p.kind==='HOLD'||p.kind==='SIEGE'){
          const engaged=this.lastExchangeAt!=null&&this.lastExchangeAt>=p.since&&now-this.lastExchangeAt<2;
          const waited=now-Math.max(p.since,this.start??now)>=(p.kind==='HOLD'?35:40);
          if(engaged||waited){
            p.released=engaged?'under fire':'waited';
            endPlan();
            this.emit({type:'planSwitch',side,from:p.kind,to:'CHARGE',why:engaged?'the fleets exchanged fire':'they would not come to the line',x:own.x,y:own.y,z:own.z});
            continue;
          }
          const share=this.shares()[side];
          if(st.lostCaps-p.caps0>=Math.max(2,Math.ceil(this.capitals(side,true)*.4))||share<.36)fail(p.kind==='HOLD'?'the line broke':'the siege line was overrun');
          else if(share>.72&&age>40)win('held');
        }else if(p.kind==='RAID'){
          if(roleLoss('raid')>.55)fail('the raiders were caught');
          else if(p.cycles>=2&&p.state!=='done')win('raided');
          this.raidStep(side,now,mine,foe);
        }else if(p.kind==='DECAPITATE'){
          const target=this.ship(this.sides[1-side].flag);
          if(roleLoss('strike')>.6)fail('the strike was shot down');
          else if(age>80&&target&&target.hp/target.hpMax>.5)fail('the flagship held out');
        }
      }
    }
    // Orders that carry a plan or an objective, refreshed once a second so
    // they lapse on their own when the plan ends.
    planOrders(now,squads){
      const until=now+1.6,o=this.objective;
      for(const side of [0,1]){
        const st=this.sides[side],p=st.plan,foe=this.sides[1-side].center,own=st.center;if(!p||!foe||!own)continue;
        const dir=side?-1:1;
        // One posture decision per side and tick, not once (or twice) per squadron.
        const posturePoint=this.posture(side,p,now,foe,own);
        for(const q of squads){
          if(q.side!==side||q.state!=='steady')continue;
          const members=q.mem.map(id=>this.ship(id)).filter(m=>this.live(m)&&m.arr&&m.ai&&!m.reliefGoal&&!(m.ai.breakUntil>now)&&!(m.ai.order&&['RESCUE','RAM','PANIC','BERSERK','RECOVER','TOW'].includes(m.ai.order.kind)&&now<m.ai.order.until));
          if(!members.length)continue;
          if(p.state==='forming'&&(q.role==='left'||q.role==='right')){
            // Keep the 900-unit arrival radius plus 220 of formation spread
            // inside the 3800-unit closure radius and beyond the 1100 flank.
            const lat=q.role==='left'?-1:1,point=[foe.x-dir*500,foe.y,foe.z+lat*2500];
            for(const m of members)if(length(m.x-point[0],m.z-point[2])>900)this.setOrder(m,'MANEUVER',{point,until,spread:220,posture:true});
          }else if(p.kind==='AMBUSH'&&p.state==='forming'&&q.role==='ambush'&&p.cover){
            const point=[p.cover.x,p.cover.y,p.cover.z];
            for(const m of members){this.setOrder(m,'HIDE',{point,until,spread:160,posture:true});m.lurk=true;}
          }else if((p.kind==='HOLD'||p.kind==='SIEGE')&&posturePoint&&q.role==='screen'){
            let best=null,bd=Infinity;for(const c of this.ships())if(c.side===side&&this.live(c)&&(c.hulls||c.slen>=180)&&!q.mem.includes(c.id)){const d=q.cx!=null?length(c.x-q.cx,c.z-q.cz):0;if(d<bd){bd=d;best=c;}}
            if(best)for(const m of members)this.setOrder(m,'GUARD',{anchor:best.id,until,posture:true});
          }else if(q.role==='main'&&posturePoint){
            // The rest of the fleet keeps the plan's posture: on the line, in reserve, or waiting for the wings.
            const point=posturePoint;
            for(const m of members)this.setOrder(m,'HOLD',{point,until,spread:420,posture:true});
          }else if(p.kind==='DECAPITATE'&&p.state!=='done'&&q.role==='strike'){
            const flag=this.ship(this.sides[1-side].flag);
            if(this.live(flag))for(const m of members){const seen=m.ai.contacts.has(flag.id)&&distance(m,flag)<1600;if(!seen)this.setOrder(m,'STRIKE',{target:flag.id,until});}
          }
        }
        // Capitals: hold the line, or hold the station.
        const holdLine=(p.kind==='HOLD')&&p.state!=='done'&&!p.released;
        if(holdLine&&!p.line)p.line=[own.x+dir*900,own.y,own.z];
        for(const c of this.ships()){
          if(c.side!==side||!this.live(c)||!c.arr||!c.ai||c.reliefGoal||c.ai.breakUntil>now||!(c.hulls||c.slen>=180)||(c.ai.order&&['RAM','DRIFT'].includes(c.ai.order.kind))||this.doctrine(c).hunts)continue;
          if(o&&o.kind==='STATION'&&!o.done&&(c.hulls||0)<50)this.setOrder(c,'HOLD',{point:o.point,until,spread:400});
          else if(holdLine&&(c.hulls||0)<50)this.setOrder(c,'HOLD',{point:p.line,until,spread:500,posture:true});
        }
      }
      // The convoy waits for its escorts to reach the fight, then runs.
      if(o&&o.kind==='CONVOY'&&!o.done&&now-(this.start??now)>=12)for(const id of o.ids){
        const c=this.ship(id);if(!this.live(c)||!c.arr)continue;
        if(length(c.x-o.point[0],c.z-o.point[2])<700){c.convoyHome=true;if(this.host&&this.host.leave)this.host.leave(c,now,'jump');}
        else this.setOrder(c,'CONVOY',{point:o.point,until});
      }
    }
    // Where the main body waits under this plan, or null to fight freely.
    posture(side,p,now,foe,own){
      if(!p||p.state==='done')return null;
      const dir=side?-1:1,home=p.home||(p.home={x:own.x,y:own.y,z:own.z});
      const d=length(foe.x-home.x,foe.z-home.z),age=now-p.since;
      if(p.released)return null;
      const release=why=>{p.released=why;return null;};
      // The whole defensive formation releases together in planStep.
      if(p.kind==='HOLD')return [home.x+dir*1400,home.y,home.z];
      if(p.kind==='SIEGE')return [home.x+dir*500,home.y,home.z];
      // Ships are dying: whatever the plan said about waiting, the fight is here.
      if(this.sides[side].lossAt!=null&&now-this.sides[side].lossAt<20)return release('under fire');
      if(p.kind==='PINCER'){if(p.state!=='forming'||d<2400)return release('closed');return [home.x+dir*1800,home.y,home.z];}
      if(p.kind==='RAID'){if(p.cycles>=1||d<2600||age>70)return release('raided');return [home.x+dir*900,home.y,home.z];}
      return null;
    }
    raidStep(side,now,mine,foe){
      const p=this.sides[side].plan;if(!this.host||!this.host.rejump)return;
      for(const q of mine){
        if(q.role!=='raid'||q.cx==null)continue;
        const engaged=length(q.cx-foe.x,q.cz-foe.z)<2200;
        if(engaged&&q.raidT==null)q.raidT=now;
        if(q.raidT!=null&&now-q.raidT>16&&(q.raids||0)<2){
          q.raids=(q.raids||0)+1;q.raidT=null;p.cycles=Math.max(p.cycles,q.raids);
          const dir=side?-1:1,z=(this.rng()-.5)*4000;
          let n=0;for(const id of q.mem){const s=this.ship(id);if(this.live(s)&&!(s.ai?.breakUntil>now)&&this.host.rejump(s,now,[foe.x+dir*3200,foe.y+(this.rng()-.5)*300,foe.z+z],9+this.rng()*3))n++;}
          if(n)this.emit({type:'raid',side,squad:q.id,name:q.name,n,x:q.cx,y:q.cy,z:q.cz});
        }
      }
    }
    capitals(side,initial){let n=0;for(const s of this.ships())if(s.side===side&&(s.hulls||s.slen>=180)&&(initial||this.live(s)))n++;return n;}
    shares(){let a=0,b=0;for(const s of this.ships())if(this.live(s)&&s.arr){const v=Math.pow(Math.max(1,s.hpMax||1),.8)*clamp(s.hp/Math.max(1,s.hpMax));if(s.side)b+=v;else a+=v;}const t=a+b||1;return [a/t,b/t];}
    // ---- objectives ----
    objectiveStep(now){
      const o=this.objective;if(!o||o.done)return;
      if(o.kind==='CONVOY'){
        if(o.saved>=o.need){o.done=true;this.declare(o.side,'convoy',now);}
        else if(o.lost>o.ids.length-o.need){o.done=true;this.declare(1-o.side,'convoy',now);}
      }else if(o.kind==='STATION'){
        let a=0,b=0;const R=2600;
        for(const s of this.ships())if(this.live(s)&&s.arr&&length(s.x-o.point[0],s.y-o.point[1],s.z-o.point[2])<R){const v=Math.pow(Math.max(1,s.hpMax||1),.6);if(s.side)b+=v;else a+=v;}
        const was=o.holder;
        if(a>b*1.5&&a>0){o.progress[0]=Math.min(90,o.progress[0]+1);o.progress[1]=Math.max(0,o.progress[1]-.5);o.holder=0;}
        else if(b>a*1.5&&b>0){o.progress[1]=Math.min(90,o.progress[1]+1);o.progress[0]=Math.max(0,o.progress[0]-.5);o.holder=1;}
        else o.holder=-1;
        if(o.holder!==was&&o.holder>=0)this.emit({type:'stationTaken',side:o.holder,x:o.point[0],y:o.point[1],z:o.point[2],progress:o.progress[o.holder]});
        for(const side of [0,1])if(o.progress[side]>=90){o.done=true;this.declare(side,'station',now);}
      }
    }
    // Share of the momentum bar: strength, blended with the objective's state.
    objectiveShare(share){
      const o=this.objective;if(!o)return share;
      // A quarter of the bar is the objective; the rest stays the fleets' strength.
      if(o.kind==='FLAGSHIP'){const f=[0,1].map(s=>{const t=this.ship(this.sides[s].flag);return t&&this.live(t)?clamp(t.hp/Math.max(1,t.hpMax)):0;});return share*.75+.25*clamp(.5+(f[0]-f[1])*.5);}
      if(o.kind==='CONVOY'){const n=o.ids.length||1,good=(o.saved-o.lost)/n;const k=clamp(.5+good*.5);return share*.75+.25*(o.side?1-k:k);}
      if(o.kind==='STATION'){const d=(o.progress[0]-o.progress[1])/90;return share*.75+.25*clamp(.5+d*.5);}
      return share;
    }
    aceDuels(now,ships){
      if(Math.round(now)%2)return;
      const aces=ships.filter(s=>this.live(s)&&(s.ace||s.hero)&&s.arr);
      for(const a of aces)for(const b of aces){
        if(a.side!==0||b.side!==1)continue;
        if(distance(a,b)>1100||!(a.ai&&(a.ai.target===b.id||(b.ai&&b.ai.target===a.id))))continue;
        const key=a.id+':'+b.id;this.duels=this.duels||new Map();
        if(now-(this.duels.get(key)??-99)<30)continue;this.duels.set(key,now);
        this.emit({type:'aceDuel',side:a.side,ship:a.id,partner:b.id,x:(a.x+b.x)/2,y:(a.y+b.y)/2,z:(a.z+b.z)/2,size:Math.max(a.slen,b.slen)});
      }
    }
    planNames(){return this.sides.map(s=>s.plan&&s.plan.kind);}
    objectiveName(){return this.objective&&this.objective.kind;}
  }

  /* ------------------------------- handling -------------------------------
     How each fleet flies, beside how it thinks. These are game rules, not claims
     about canon; the last column is the reason BATTLE-AI-NEW.md prints. Every
     pilot draws their own values around the row from a stream seeded by their
     own hull (hand()), which nothing else reads, so a squadron shares a style
     but never a stick.
       shape      formation: finger-four, wedge, line abreast, swarm, cluster
       geometry   preferred attack geometry: slash, joust, orbit, dive, stalk, swarm
       smooth     stick smoothing, 0 snappy to 1 silky (the yaw response time)
       bank       bank eagerness: how far a pilot rolls into a turn
       overshoot  tolerance for swinging past a heading (0: damping 1.05, 1: 0.70)
       rhythmHz   throttle rhythm frequency (Hz); rhythm is its depth (share of speed)
       tight      formation tightness, 0 loose to 1 close
       breakaway  willingness to leave the formation for a friend or a kill
       reform     how soon and how hard a squadron re-forms after a fight
       react      reaction delay (s) before a new heading demand reaches the stick
       weave      stick weave depth, 0 to 1, at weaveHz
       commit     how long a pilot sticks with a decision (hysteresis margin and dwell) */
  const HD=(shape,geometry,smooth,bank,overshoot,rhythmHz,rhythm,tight,breakaway,reform,react,weave,weaveHz,commit,why)=>
    ({shape,geometry,smooth,bank,overshoot,rhythmHz,rhythm,tight,breakaway,reform,react,weave,weaveHz,commit,why});
  const HANDLING=[
    HD('finger-four','slash', .60,.75,.30,.16,.055,.78,.30,.70,.34,.30,.50,.55,'A drilled yard navy flies the textbook: clean banked turns, fingers held, passes by the manual.'),
    HD('swarm','swarm',       .22,1.15,.80,.42,.10,.30,.75,.40,.20,.90,.95,.25,'A social swarm: quick hands, big swings past the mark, surging together like a current.'),
    HD('line abreast','orbit',.85,.45,.08,.10,.045,.95,.08,.95,.40,.10,.30,.80,'A coordinated lattice: exact rails, almost no weave, the line snaps back at once.'),
    HD('cluster','stalk',     .50,.80,.60,.30,.08,.50,.50,.50,.48,.60,.70,.40,'Salvagers: loose and wary, always ready to slide off the line and come back.'),
    HD('wedge','orbit',       .90,.60,.25,.07,.07,.75,.30,.60,.60,.35,.25,.60,'A patient choir: long slow swells on the throttle, silky turns.'),
    HD('wedge','joust',       .42,.78,.14,.20,.05,.90,.10,.90,.24,.14,.60,.70,'Drilled aggression: crisp and precise, tight wedges, straight in and re-formed fast.'),
    HD('finger-four','slash', .50,1.00,.62,.26,.08,.52,.78,.55,.30,.65,.80,.35,'Creative and loose: deep banks, wide fingers, quick to break off and help a friend.'),
    HD('wedge','slash',       .88,.55,.05,.09,.05,.85,.20,.80,.30,.08,.35,.75,'Composed and exact: no wasted motion, long clean passes, nothing swings past the mark.'),
    HD('swarm','dive',        .20,.30,.72,.45,.12,.35,.60,.50,.16,.80,1.10,.40,'Chaos with a purpose: sudden surges and swoops, little bank, predatory dives.'),
    HD('finger-four','slash', .60,.72,.30,.18,.055,.80,.35,.75,.34,.30,.55,.55,'EarthForce flies by the book and holds its fingers.'),
    HD('line abreast','orbit',.75,.60,.20,.12,.055,.75,.45,.70,.40,.25,.40,.55,'Measured and aware: wide orbits, a steady rhythm, peels off to cover a friend.'),
    HD('wedge','joust',       .35,.90,.50,.32,.09,.60,.50,.45,.20,.30,.65,.95,'They commit and do not look back: long dwell on a choice, hard banks, surging burns.'),
    HD('cluster','joust',    1.00,.00,.00,.05,.045,.95,.00,1.00,.70,.00,.20,.90,'Cold, unhurried certainty: no bank, no weave, no overshoot, a slow even pulse.'),
    HD('line abreast','orbit',.85,.50,.20,.08,.06,.80,.30,.70,.55,.20,.30,.60,'A protective convoy: slow, careful, wide turns.'),
    HD('finger-four','slash', .50,.80,.25,.22,.055,.80,.35,.80,.26,.30,.60,.60,'Marines: skilled and disciplined, sharp fingers, quick re-forms.'),
    HD('cluster','dive',      .80,.40,.30,.10,.07,.60,.30,.60,.45,.20,.30,.65,'Inventive and composed: slow deliberate dives, little bank.'),
    HD('swarm','stalk',       .50,.90,.40,.24,.07,.35,.80,.35,.20,.50,.70,.70,'Hunters: independent loose packs that stalk from behind and commit.'),
    HD('cluster','orbit',    1.00,.20,.00,.04,.04,.50,.50,.50,.50,.00,.20,.90,'Ancient and absolute: they move as if nothing can touch them.'),
    HD('wedge','stalk',       .65,.60,.28,.14,.06,.70,.30,.70,.30,.25,.45,.60,'Patient ambushers: smooth, controlled, quick to slip away.'),
    HD('line abreast','joust',.50,.70,.30,.20,.055,.85,.15,.80,.25,.20,.55,.80,'Relentless: straight lines in, no hesitation.'),
    HD('wedge','joust',       .40,.60,.20,.18,.05,.85,.20,.85,.28,.15,.50,.80,'Fearless and drilled: tight wedges, straight at the enemy.'),
    HD('swarm','swarm',       .30,.40,.90,.40,.12,.28,.55,.60,.25,1.00,.90,.30,'The swarm: organic weaving and wild overshoots; synapse pulls it back together.'),
    HD('finger-four','slash', .40,1.20,.45,.30,.08,.60,.50,.60,.22,.50,.85,.40,'A startup fleet: fast hands, eager banks, improvised lines.')
  ];
  /* The rows above are the authored characters. So that fleets read apart from motion alone, each motion
     parameter is then spread across its range by rank: every fleet keeps its place in the order (the Borg
     still bank least, the swarms still weave hardest), but near-twins no longer sit on the same number. */
  const SPREAD={smooth:[.05,1],bank:[0,1.5],overshoot:[0,.95],rhythmHz:[.03,.7],rhythm:[.045,.2],weave:[0,1.4],weaveHz:[.12,1.6],react:[.15,.75]};
  for(const key of Object.keys(SPREAD)){
    const [lo,hi]=SPREAD[key],order=HANDLING.map((row,i)=>[row[key],i]).sort((a,b)=>a[0]-b[0]||a[1]-b[1]);
    order.forEach(([,i],j)=>{HANDLING[i][key]=+(lo+(hi-lo)*j/(order.length-1)).toFixed(3);});
  }
  // Tune these in final units so the existing fleets retain their seeded handling ranks.
  HANDLING.push(
    HD('line abreast','slash',.96,.24,.02,.12,.05,.78,.65,.97,.10,.05,.18,.42,'Minds cross the line in long, level cuts and reform almost immediately.'),
    HD('wedge','joust',.72,.48,.13,.19,.06,.98,.06,.94,.42,.12,.37,.94,'Idiran wedges stay together, hold their heading and drive straight through.'),
    HD('cluster','stalk',.26,1.21,.61,.52,.17,.48,.83,.47,.24,.84,1.13,.38,'Affront packs bank hard behind their quarry and peel away in pursuit.'),
    HD('line abreast','sweep',.94,.15,.08,.065,.048,.97,.04,.91,.57,.04,.21,.98,'Constructors keep a level front while the tugs sweep ahead to clear the lane.'),
    HD('finger-four','web',.76,.87,.31,.24,.086,.82,.88,.96,.18,.44,.66,.51,'Escorts braid their paths in pairs, opening the web to cover a neighbour and closing it again.')
  );
  // Attack geometry: orbit radius, extend after a pass, climb before a run.
  const GEOMETRY={slash:{r:1.25,extend:1.45,climb:0},joust:{r:.8,extend:1,climb:0},orbit:{r:1.4,extend:.8,climb:0},
    dive:{r:1,extend:1.25,climb:.6},stalk:{r:.9,extend:1.1,climb:0},swarm:{r:1.05,extend:1,climb:.2},
    sweep:{r:.74,extend:1.55,climb:0},web:{r:1.18,extend:.92,climb:.32}};
  // The jump berths and the airborne helm use the same leader and slot order.
  function formationRoster(members){
    const kind=m=>capital(m)?2:m.gunboat?1:0,count=[0,0,0];
    for(const m of members)count[kind(m)]++;
    let major=kind(members[0]);for(let k=0;k<3;k++)if(count[k]>count[major])major=k;
    const lead=members.find(m=>kind(m)===major),ranked=[lead];
    const cruise=m=>m.spd||20,dash=m=>m.spdMax||cruise(m)*1.3;
    let floor=cruise(lead)*.25,ceiling=dash(lead)*.86;
    // A slow escort can join if its dash overlaps the other ships' throttle range.
    for(const m of members){
      if(m===lead)continue;
      const low=Math.max(floor,cruise(m)*.25),high=Math.min(ceiling,dash(m)*.86);
      if(low>high)continue;
      floor=low;ceiling=high;ranked.push(m);
    }
    return {lead,ranked,floor,ceiling};
  }
  // Slot offsets in units of spacing: x forward, y up, z right. i is the wingman's rank (0 first).
  function slotOffset(shape,i,n){
    // Line ahead with a stagger that grows down the line, so no two ships sit on the same offset.
    if(shape==='column'){const sd=i&1?1:-1;return [-(i+1),.16*sd,(.45+.14*(i>>1))*sd];}
    if(shape==='wedge'){const r=(i>>1)+1,sd=i&1?1:-1;return [-r*.9,.14*r*sd,sd*r*.95];}
    if(shape==='line abreast'){const r=(i>>1)+1,sd=i&1?1:-1;return [-.16*r,.12*sd*r,sd*r*1.25];}
    if(shape==='swarm'){const a=i*2.399+.7,rr=.9+.5*Math.sqrt(i+1);return [-.45-rr*.75*Math.abs(Math.cos(a)),Math.sin(a*1.7)*.85,Math.sin(a)*rr*1.1];}
    if(shape==='cluster'){const N=n+1,k=i+1,z=1-2*(k+.5)/N,rad=Math.sqrt(Math.max(0,1-z*z)),phi=k*2.399;return [-(.7+Math.cos(phi)*rad*.8),z*.9,Math.sin(phi)*rad*1.15];}
    // finger-four: elements of four, the second element in trail on the other side
    const e=Math.floor((i+1)/4),j=(i+1)%4,base=[-e*2.6,e?.35*(e&1?1:-1):0,e?(e&1?1.7:-1.7):0];
    const off=j===0?[0,0,0]:j===1?[-.8,.12,-1.0]:j===2?[-.8,-.12,1.0]:[-1.6,.22,2.0];
    return [base[0]+off[0],base[1]+off[1],base[2]+off[2]];
  }
  /* Spacing by hull: fighters a few lengths apart, frigates 1.7 lengths, cruisers 1.4 lengths (L is the
     squadron's median hull). Then held to a squadron that reads as one: its radius (RMS distance of the
     hulls from their centre, for this shape with n wingmen) at least 1.55 to 2.6 mean hull lengths (Lm), so
     hulls never stack, and at most 560 m, so a column of big frigates is one squadron, not a kilometre-long
     string. When the two bounds cross (hulls over about 300 m), the hulls win. */
  function formationSpacing(shape,n,L,Lm,capital,tight){
    const d=capital?L*1.4:shape==='column'?Math.max(60,L*1.7)*(1.3-.5*tight):Math.max(42,L*3)*(1.55-.75*tight);
    if(!n)return d;
    const P=[[0,0,0]];for(let i=0;i<n;i++)P.push(slotOffset(shape,i,n));
    const c=[0,1,2].map(j=>P.reduce((a,p)=>a+p[j],0)/P.length);
    const r1=Math.sqrt(P.reduce((a,p)=>a+(p[0]-c[0])**2+(p[1]-c[1])**2+(p[2]-c[2])**2,0)/P.length)||1;
    // Aim for the middle of that range, not its edge: a squadron loitering at a crawl draws in on itself.
    const lo=Math.max(1.55*Lm,Math.min(2.6*Lm,560)),hi=Math.max(560,lo);
    return Math.max(lo/r1,Math.min(d,hi/r1));
  }
  // Orders a pilot carries out alone: they free that pilot from the formation, not the squadron.
  const SOLO_ORDERS=new Set(['ROUT','PANIC','COVER','BERSERK','RAM','TOW','RECOVER','DRIFT','CONVOY']);
  // Orders a squadron carries out together: the leader flies the order, the wingmen hold their slots.
  const FORMATION_ORDERS=new Set(['HOLD','HIDE','MANEUVER','GUARD','RESCUE','STRIKE']);
  Object.assign(FleetMinds.prototype,{
    bodyQuaternion(s){return s.bodyQ||Attitude.fromAngles(s.yaw||0,s.pitch||0,s.roll||0);},
    bodyDirection(s,v){return Attitude.rotate(this.bodyQuaternion(s),v);},
    bodyLimits(s){
      const L=s.slen||20,rate=s.bodyTurn||Math.max(.025,Math.min(1.7,1.9/(1+L/100)));
      const acceleration=rate/(.65+Math.sqrt(L/100)*.7);
      return {rate,acceleration,jerk:acceleration/(.18+Math.min(.9,L/1000)),response:.22+Math.min(.4,L/2000)};
    },
    bodyRate(s,command,dt){
      // RCS changes angular velocity through a finite burn. Releasing or
      // reversing the stick first counter-fires, then the hull settles.
      const lim=this.bodyLimits(s),n=Math.hypot(...command),k=Math.min(1,lim.rate/Math.max(1e-9,n)),want=command.map(v=>v*k);
      const w=s.bodyOmega||(s.bodyOmega=[0,0,0]),a=s.bodyAlpha||(s.bodyAlpha=[0,0,0]);
      let [qx,qy,qz,qw]=this.bodyQuaternion(s),remaining=Math.max(0,dt);
      while(remaining>1e-8){
        const step=Math.min(1/60,remaining),tx=(want[0]-w[0])/lim.response,ty=(want[1]-w[1])/lim.response,tz=(want[2]-w[2])/lim.response;
        const tk=Math.min(1,lim.acceleration/Math.max(1e-9,Math.hypot(tx,ty,tz))),dx=tx*tk-a[0],dy=ty*tk-a[1],dz=tz*tk-a[2];
        const ck=Math.min(1,lim.jerk*step/Math.max(1e-9,Math.hypot(dx,dy,dz))),px=w[0],py=w[1],pz=w[2];
        a[0]+=dx*ck;a[1]+=dy*ck;a[2]+=dz*ck;
        w[0]+=a[0]*step;w[1]+=a[1]*step;w[2]+=a[2]*step;
        const wk=Math.min(1,lim.rate/Math.max(1e-9,Math.hypot(...w)));w[0]*=wk;w[1]*=wk;w[2]*=wk;
        const mx=(w[0]+px)*.5,my=(w[1]+py)*.5,mz=(w[2]+pz)*.5,speed=Math.hypot(mx,my,mz);
        if(speed>1e-10){
          // Integrate in the hull frame without allocating temporary vectors
          // for every substep of every ship in a large battle.
          const half=speed*step*.5,rk=Math.sin(half)/speed,rx=mx*rk,ry=my*rk,rz=mz*rk,rw=Math.cos(half);
          const nx=qw*rx+qx*rw+qy*rz-qz*ry,ny=qw*ry-qx*rz+qy*rw+qz*rx,nz=qw*rz+qx*ry-qy*rx+qz*rw,nw=qw*rw-qx*rx-qy*ry-qz*rz;
          qx=nx;qy=ny;qz=nz;qw=nw;
        }
        remaining-=step;
      }
      const qn=Math.hypot(qx,qy,qz,qw)||1,q=[qx/qn,qy/qn,qz/qn,qw/qn];
      s.bodyQ=q;s.bodyTrimQ=q;s.bodyThrust=clamp(Math.hypot(...a)/lim.acceleration);
      return q;
    },
    spinBody(s,roll,yaw,pitch,dt){
      // Angular velocity lives in the hull's own frame, including when inverted.
      s.bodyManeuver=null;
      return this.bodyRate(s,[roll,-yaw,pitch],dt);
    },
    helmAttitude(s,now,dt,o={}){
      const L=s.slen||20,h=this.hand(s),contact=s.ai?.contacts.get(o.target),combat=!o.formed&&['ATTACK','FLANK','STRIKE','EVADE'].includes(o.mode);
      let yaw=s.yaw,pitch=s.pitch||0,roll=s.roll||0;
      // A hull may point its guns at a contact while its engines carry it past.
      // Only a fresh sensor observation can steer the body toward an opponent.
      if(o.course!=null)yaw=o.course;
      else if(combat&&contact&&now-contact.seen<1.6){
        const dx=(o.aim?.[0]??contact.x)-s.x,dy=(o.aim?.[1]??contact.y)-s.y,dz=(o.aim?.[2]??contact.z)-s.z;
        yaw=Math.atan2(dz,dx);pitch=Math.atan2(dy,Math.hypot(dx,dz));
      }
      // A roll must answer a threat. Ordinary attack passes and formation
      // flight never acquire a repeating aerobatic animation.
      const evading=o.mode==='EVADE',hit=s.hurtT??-Infinity,freshHit=now-hit<.45&&hit!==(s.bodyLastHit??-Infinity);
      if(combat&&L<=95&&!s.hulls&&h.bank>.12&&now>=(s.bodyEvadeAfter||0)&&((evading&&!s.bodyEvading)||freshHit)){
        const sign=((s.seed||s.id||1)&1)?1:-1;
        s.bodyManeuver={roll:sign*(evading?Math.PI*.7:.75)*Math.min(1,h.bank+.3),until:now+(evading?2.8:1.4)};
        s.bodyEvadeAfter=now+9;
      }
      s.bodyEvading=evading;s.bodyLastHit=hit;
      if(s.bodyManeuver&&now>=s.bodyManeuver.until)s.bodyManeuver=null;
      roll+=s.bodyManeuver?.roll||0;
      const target=Attitude.fromAngles(yaw,pitch,roll),q=this.bodyQuaternion(s),inverse=[-q[0],-q[1],-q[2],q[3]],error=Attitude.multiply(inverse,target);
      if(error[3]<0)for(let i=0;i<4;i++)error[i]*=-1;
      const n=Math.hypot(error[0],error[1],error[2]),arc=2*Math.atan2(n,Math.max(0,error[3])),lim=this.bodyLimits(s);
      // Brake before alignment. A disappearing or changing target cannot
      // discard angular momentum, and the same limits apply to a full flip.
      const rate=Math.min(lim.rate,Math.sqrt(2*lim.acceleration*arc)*.7,arc/(.45+Math.min(.9,L/2200)));
      const command=error.slice(0,3).map(v=>v*rate/Math.max(1e-9,n));
      const loss=s.orbitalLoss;
      if(loss){
        // A dead bank lets the hull list toward that side. RCS recovery
        // goes through the usual torque and angular velocity limits.
        const roll=loss.hand*Math.min(.42,lim.rate*.8);
        command[0]+=loss.failure*(roll-command[0]);
        command[1]+=loss.failure*(roll*.42-command[1]);
        command[2]+=loss.failure*(-Math.abs(roll)*.3-command[2]);
      }
      this.bodyRate(s,command,dt);
    },
    moveShip(s,dt,o={}){
      // Navigation asks for a velocity, not a position. A body turn never
      // rotates existing momentum. Thrusters spend time bending the trajectory.
      const L=s.slen||20,power=Math.max(s.spdMax||s.spd||20,s.fullBurn||0,o.power||0),spool=o.spool||(L<60?1.5:L<180?4:Math.min(30,8+L/200));
      const acceleration=power/spool*(o.accel||1),response=Math.max(.4,Math.min(4,spool*.18)),rise=L<60?.24:L<180?.5:Math.min(1.8,.7+L/3500);
      const speed=o.speed??s.throttleWant??s.v??0,want=o.velocity||[Math.cos(s.yaw)*speed,o.vertical??s.navVy??s.vy??0,Math.sin(s.yaw)*speed];
      const a=s.thrustA||(s.thrustA=[0,0,0]);
      const authority=s.orbitalLoss?.authority??1;
      let vx=s.vx??Math.cos(s.yaw)*(s.v||0),vy=s.vy||0,vz=s.vz??Math.sin(s.yaw)*(s.v||0),remaining=Math.max(0,dt);
      if(o.drift){
        // Closing the thrust valves preserves the entire velocity vector,
        // even while attitude jets roll or flip the ship.
        a.fill(0);s.x+=vx*dt;s.y+=vy*dt;s.z+=vz*dt;
      }else while(remaining>1e-8){
        const step=Math.min(1/60,remaining),tx=(want[0]-vx)/response,ty=(want[1]-vy)/response,tz=(want[2]-vz)/response;
        const braking=tx*vx+ty*vy+tz*vz<0,limit=acceleration*(braking?1.5:1),k=Math.min(1,limit/Math.max(1e-9,Math.hypot(tx,ty,tz)));
        const dx=tx*k-a[0],dy=ty*k-a[1],dz=tz*k-a[2],ck=Math.min(1,acceleration/rise*step/Math.max(1e-9,Math.hypot(dx,dy,dz)));
        a[0]+=dx*ck;a[1]+=dy*ck;a[2]+=dz*ck;
        // The servo stays spooled while a damaged drive cuts in and out.
        const burn=step*authority;
        s.x+=(vx+a[0]*burn*.5)*step;s.y+=(vy+a[1]*burn*.5)*step;s.z+=(vz+a[2]*burn*.5)*step;
        vx+=a[0]*burn;vy+=a[1]*burn;vz+=a[2]*burn;
        remaining-=step;
      }
      s.vx=vx;s.vy=vy;s.vz=vz;s.v=Math.hypot(vx,vz);s.speed3d=Math.hypot(vx,vy,vz);
      const along=(a[0]*vx+a[1]*vy+a[2]*vz)/Math.max(1,s.speed3d);
      const forward=this.bodyDirection(s,[1,0,0]),main=a[0]*forward[0]+a[1]*forward[1]+a[2]*forward[2];
      // The stern plume only shows thrust the main engines could produce.
      // Sideways drift correction and reverse thrust belong to maneuvering jets.
      s.vA=along;s.engineBurn=clamp(main/acceleration);s.engineBrake=clamp(-along/(acceleration*1.5));
      s.engineManeuver=clamp(Math.hypot(a[0]-forward[0]*Math.max(0,main),a[1]-forward[1]*Math.max(0,main),a[2]-forward[2]*Math.max(0,main))/acceleration);
      if(authority<1){s.vA*=authority;s.engineBurn*=authority;s.engineBrake*=authority;s.engineManeuver*=authority;}
      s.engineBoost=s.engineBurn*clamp((Math.hypot(...want)-(s.spd||power))/Math.max(1,power-(s.spd||power)));
    },
    // A pilot's own hands: drawn once from a stream seeded by the hull, never shared.
    hand(s){
      const a=this.seedShip(s);if(a.hand)return a.hand;
      const row=HANDLING[s.race]||HANDLING[0];
      const r=random(((s.seed||1)^0x6a09e667^Math.imul((s.race|0)+3,0x9E3779B1))>>>0);
      const u=(m,d,lo=0,hi=1)=>clamp(m+(r()+r()-1)*d,lo,hi),k=(m,lo,hi)=>m*(lo+(hi-lo)*r());
      /* The draws that make a pilot's motion signature are spread over the squadron, not left to chance:
         squadmates have consecutive ids, and a golden-ratio sequence on the id puts neighbours far apart
         (a little jitter on top), so no two pilots in a squadron fly the same hand. */
      const g=(j,lo,hi)=>{const q=((s.id+1)*[.6180339,.7548776,.5698403,.8191725,.4142136,.5436890][j]+r()*.08)%1;return lo+(hi-lo)*q;};
      a.hand={row,shape:row.shape,geometry:row.geometry,smooth:u(row.smooth,.12),bank:clamp(row.bank+g(5,-.25,.25),0,1.4),overshoot:u(row.overshoot,.15),
        rhythmHz:row.rhythmHz*g(0,.65,1.4),rhythm:row.rhythm*g(1,.7,1.35),tight:u(row.tight,.10),breakaway:u(row.breakaway,.20),reform:u(row.reform,.15),
        react:Math.min(.9,k(row.react,.6,1.4)),weave:clamp(row.weave+g(2,-.18,.18)),weaveHz:row.weaveHz*g(3,.65,1.45),commit:u(row.commit,.12),
        ph:[r()*6.283,r()*6.283,r()*6.283,r()*6.283,r()*6.283],slot:[r()*2-1,r()*2-1,g(4,-1,1)],breath:.08+r()*.12};
      return a.hand;
    },
    handling(race){return HANDLING[race]||HANDLING[0];},
    // Physics limits by hull, whoever flies: a frigate cannot pivot inside its own length.
    turnLimit(s){
      const w=s.turn||1,L=s.slen||20;
      if(s.gunboat)return Math.min(w,Math.max(.1,(s.spd||20)/(1.4*L)));
      if(s.midcraft)return Math.min(w,Math.max(.25,(s.spd||20)/(.9*L)));
      return w;
    },
    // How long a challenger must keep beating the current goal before it takes over.
    dwell(s,h){const L=s.slen||20;return (.5+Math.min(4.5,L/120))*(.6+.8*h.commit)*(s.hulls?1.4:1);},
    logGoal(s,a,from,to,why,now){
      this.stats.goalChanges=(this.stats.goalChanges||0)+1;
      const log=a.goalLog||(a.goalLog=[]);log.push({t:+now.toFixed(2),from,to,why});if(log.length>16)log.shift();
    },
    /* ----- living formations ----- */
    // Split off one damaged pilot and, when possible, one healthy escort.
    // This runs on the existing staggered muster, never once per render frame.
    freePilot(s,now){
      const a=s.ai;
      return a&&!capital(s)&&!s.gunboat&&s.slen<120&&!s.routing&&!s.abandoned&&!s.deckRun&&
        !s.strafe&&!s.wreckRun&&!s.breakaway&&!s.reliefGoal&&!s.vendetta&&!s.convoy&&
        !a.response&&!(a.order?.until>now)&&!(a.turnOnArrival?.until>now)&&
        !this.story.host?.atHelm?.(s)&&!this.threat(s,now);
    },
    // One roster of substantial wrecks for all pilots. Keep references to
    // the moving bodies, never copies of their position or collision mesh.
    wreckShelters(now){
      if(now>=this.nextShelters){
        this.nextShelters=now+.4;this.shelters.length=0;
        const host=this.story.host,wrecks=host?.wreckage?.();
        if(wrecks)for(const w of wrecks)if(host.wreckCover(w)&&w.rad>=45)this.shelters.push(w);
      }
      return this.shelters;
    },
    // Pick a true shadow as viewed from the last observed position. Reject
    // approaches through the obstacle, long reversals and unsafe hot debris.
    // The traffic pilot still owns the final passage past a moving hull.
    findShelter(s,c,now){
      const a=s.ai,host=this.story.host,speed=Math.max(50,s.spd||40);
      const reach=clamp(speed*4.5,360,930),gap=distance(s,c);
      let best=reach,plan=null;
      const consider=(o,wreck)=>{
        let r=wreck?o.rad:o.r;
        if(r<45||r>600||Math.abs(o.x-s.x)>r+reach||Math.abs(o.z-s.z)>r+reach)return;
        let x=o.x,y=o.y,z=o.z;
        if(wreck){
          if(!host.wreckCover(o))return;
          const box=host.wreckBox(o);
          if(!box||box.o!==o||Math.abs(o.spin||0)*box.radius>speed*.55)return;
          // A severed hull's model origin can be well outside its remaining
          // metal. Use the surviving section's actual centre and envelope.
          const shift=box.keelOffset||0;
          x+=box.axes[0][0]*shift;y+=box.axes[0][1]*shift;z+=box.axes[0][2]*shift;
          r=length(...box.e);
          if(length(...box.velocity)>speed*.65)return;
        }
        const dx=x-c.x,dy=y-c.y,dz=z-c.z,n=length(dx,dy,dz),h=Math.hypot(dx,dz);
        if(n<r+radius(c)+120||n>gap+reach*.65||h<1)return;
        const arm=r+radius(s)+(wreck?80:136),k=arm/n;
        const px=x+dx*k,py=y+dy*k,pz=z+dz*k;
        const vx=px-s.x,vy=py-s.y,vz=pz-s.z,d=length(vx,vy,vz);
        if(d<65||d>reach||Math.abs(vy)>Math.max(95,d*.46))return;
        const ahead=(vx*Math.cos(s.yaw)+vz*Math.sin(s.yaw))/d;
        if(ahead<-.35)return;
        const u=clamp(((x-s.x)*vx+(y-s.y)*vy+(z-s.z)*vz)/(d*d));
        if(length(x-s.x-u*vx,y-s.y-u*vy,z-s.z-u*vz)<r+radius(s)+(wreck?25:75))return;
        const cost=d+(1-ahead)*110+Math.abs(vy)*.55;
        if(cost>=best||a.friends.some(f=>alive(f)&&f.ai?.shelter?.o===o&&now<f.ai.shelter.until))return;
        // Sweep out the far side of the obstacle. The exit stays on the
        // protected side of its tangent until the pilot has cleared the rim.
        const sign=Math.sign((x-s.x)*dz-(z-s.z)*dx)||a.orbit;
        const wing=sign*(arm+90)/h;
        best=cost;
        plan={o,wreck,target:c.id,origin:[o.x,o.y,o.z],goal:[px,py,pz],
          exit:[x+dx*k*.88+dz*wing,py,z+dz*k*.88-dx*wing],
          until:now+clamp(d/speed+2.5,3,7)};
      };
      if(this.field)for(const o of this.field.solids)consider(o,false);
      for(const o of this.wreckShelters(now))consider(o,true);
      return plan;
    },
    shelterPlan(s,c,now){
      const a=s.ai,sq=this.squads[s.squad];
      let trip=a.shelter;
      if(!trip){
        if(now<(a.shelterAt||0)||!c?.direct||c.casualtyReport||now-c.seen>1.25||
          !['ATTACK','FLANK','EVADE'].includes(a.action))return null;
        a.shelterAt=now+.8+(s.id%5)*.045;
        const pressed=a.pressure>1.15||sq?.lost>0||now-s.hurtT<3||s.hp<s.hpMax*.7;
        const hunter=a.profile.tactic==='ambush';
        if(!pressed&&!hunter&&!(now-s.lastFire<1.2))return null;
        if(surface(s,c)<380||this.story.stalled||!this.freePilot(s,now)||now<s.passUntil)return null;
        trip=this.findShelter(s,c,now);
        if(!trip)return null;
        a.shelter=trip;a.shelterAt=now+12;
      }
      const {o,wreck,origin,target}=trip,t=this.byId.get(target);
      const valid=wreck?this.story.host?.wreckCover?.(o)&&this.story.host.wreckBox(o)?.o===o:this.field?.solids.includes(o);
      if(!valid||!t||!alive(t)||t.cloaked||now>=trip.until||!this.freePilot(s,now)||now<s.passUntil||
        a.action==='RETREAT'||sq?.state==='routing'||sq?.rescue||sq?.fm?.call?.kind==='intercept'){
        a.shelter=null;return null;
      }
      // Losing sight behind the obstacle is expected. Only the cover moves
      // the waypoint after commitment. No live target coordinates are used.
      const dx=o.x-origin[0],dy=o.y-origin[1],dz=o.z-origin[2];
      const p=trip.goal;
      if(length(p[0]+dx-s.x,p[1]+dy-s.y,p[2]+dz-s.z)<Math.max(95,s.spd*.85))trip.turn=true;
      const point=trip.turn?trip.exit:p,goal=[point[0]+dx,point[1]+dy,point[2]+dz];
      if(trip.turn&&length(goal[0]-s.x,goal[1]-s.y,goal[2]-s.z)<100){a.shelter=null;return null;}
      const seen=a.contacts.get(target);
      return {goal:this.avoidField(s,goal),target:seen?.direct&&now-seen.seen<1.25?target:-1,
        mode:'FLANK',manoeuvre:trip.turn?'spring':'shelter',wide:true,boost:trip.turn?1.3:1.12,
        reason:trip.turn?'Sweeping around the far side of cover':wreck?'Breaking sight behind a drifting wreck':'Slipping behind terrain for another pass'};
    },
    coverFlight(sq,members,now){
      let runner=null;
      for(const m of members){
        const a=m.ai;
        if(!a)continue;
        if(a.screen){
          const ally=this.byId.get(a.screen.anchor);
          if(!ally||!alive(ally)||!ally.ai?.withdrawal||a.screen.until<=now)a.screen=null;
        }
        if(a.withdrawal&&now>=a.withdrawal.until)a.withdrawal=null;
        if(a.withdrawal)runner=m;
      }
      if(sq.state==='routing'||sq.rescue||sq.recovery)return;
      if(!runner){
        for(const m of members){
          if(m.hp>m.hpMax*.62||m.lastHit==null||now-(m.hurtT??-Infinity)>2.5||
             now<m.ai?.coverAfter||!this.freePilot(m,now)||!this.story.doctrine(m).retreat)continue;
          const c=m.ai.contacts.get(m.lastHit);
          if(!c||c.casualtyReport||now-c.seen>2||c.side===m.side)continue;
          if(!runner||m.hp/m.hpMax<runner.hp/runner.hpMax)runner=m;
        }
        if(!runner)return;
        const a=runner.ai,c=a.contacts.get(runner.lastHit);
        const dx=runner.x-c.x,dz=runner.z-c.z,n=Math.hypot(dx,dz);
        const ux=n>1?dx/n:(runner.side?1:-1),uz=n>1?dz/n:0;
        const reach=clamp((runner.spd||40)*5.5,320,1050),lane=a.orbit*reach*.4;
        const shelter=this.coverFor(runner,c,reach);
        // Commit to a fixed exit even after sight is lost. A hidden pursuer
        // cannot drag the pilot around by moving behind the rock.
        a.withdrawal={target:c.id,since:now,until:now+8,terrain:!!shelter,
          goal:shelter||[runner.x+ux*reach-uz*lane,runner.y+a.vertical*reach*.35,runner.z+uz*reach+ux*lane]};
        a.coverAfter=now+16;
      }
      const trip=runner.ai.withdrawal;
      const old=this.byId.get(trip.guard);
      if(old&&alive(old)&&old.ai?.screen?.anchor===runner.id)return;
      trip.guard=undefined;
      if(trip.returning||trip.until-now<2)return;
      const target=this.byId.get(trip.target);
      if(!target||!alive(target)||target.cloaked)return;
      let escort=null,best=Infinity;
      for(const m of members){
        if(m===runner||m.hp<m.hpMax*.65||!this.freePilot(m,now)||m.ai.fear>.65||
          m.ai.screen||this.story.doctrine(m).rescue<=0)continue;
        const c=m.ai.contacts.get(trip.target);
        if(!c?.direct||c.casualtyReport||now-c.seen>1.3)continue;
        const d=distance(m,runner);
        if(d>1250)continue;
        const cost=d+surface(m,c)*.4-250*m.ai.traits.cooperation;
        if(cost<best){escort=m;best=cost;}
      }
      if(escort){
        trip.guard=escort.id;
        escort.ai.screen={anchor:runner.id,target:trip.target,until:trip.until};
      }
    },
    coverPlan(s,now,warning){
      const a=s.ai,trip=a.withdrawal,guard=a.screen;
      if(warning||!this.freePilot(s,now)||this.squads[s.squad]?.state==='routing'){
        a.withdrawal=a.screen=null;return null;
      }
      if(guard){
        const ally=this.byId.get(guard.anchor),mark=a.contacts.get(guard.target),t=this.byId.get(guard.target);
        if(!ally||!alive(ally)||!ally.ai?.withdrawal||ally.ai.withdrawal.returning||
          !t||!alive(t)||t.cloaked||!mark?.direct||now-mark.seen>1.3||now>=guard.until||
          s.hp<s.hpMax*.5||a.fear>.72){a.screen=null;return null;}
        // Cross in front of the withdrawing pilot first, then pursue. If
        // already between them keep going instead of doubling back.
        const d=distance(ally,mark)||1,k=clamp(.48+distance(s,ally)/d*.45,.48,.92);
        const wide=surface(s,mark)>520&&distance(s,mark)>d*.58;
        const goal=[ally.x+(mark.x-ally.x)*k,ally.y+(mark.y-ally.y)*k+a.vertical*55,ally.z+(mark.z-ally.z)*k];
        return {goal:this.avoidField(s,goal),mode:'ATTACK',target:mark.id,anchor:ally.id,boost:1.28,
          manoeuvre:'screen',wide,reason:'Cutting off pursuit to cover a wounded wingmate'};
      }
      if(!trip||now>=trip.until){a.withdrawal=null;return null;}
      const c=a.contacts.get(a.target),t=this.byId.get(a.target);
      // A clear interval and an opening are both necessary. No repairs,
      // refreshed contacts or new ability to see through cover.
      if(now-trip.since>=3.6&&now-(s.hurtT??-Infinity)>3&&s.hp>s.hpMax*.25&&a.fear<.65&&
         c?.direct&&!c.casualtyReport&&now-c.seen<1.3&&t&&alive(t)&&!t.cloaked&&
         (a.pressure<=1.1||c.hp<c.hpMax*.4&&a.pressure<1.7)){
        if(!trip.returning){trip.returning=true;trip.until=now+3;}
        const lead=Math.min(1.8,surface(s,c)/Math.max(s.spd||40,40)*.35);
        const goal=[c.x+(c.vx||0)*lead,c.y+(c.vy||0)*lead,c.z+(c.vz||0)*lead];
        return {goal:this.avoidField(s,goal),mode:'ATTACK',target:c.id,anchor:trip.guard,boost:1.22,
          manoeuvre:'return',reason:'Turning back in while the squadron has the advantage'};
      }
      if(trip.returning){a.withdrawal=null;return null;}
      const pursuer=this.byId.get(trip.target),seen=a.contacts.get(trip.target);
      const target=pursuer&&alive(pursuer)&&!pursuer.cloaked&&seen&&now-seen.seen<1.3?trip.target:-1;
      return {goal:this.avoidField(s,trip.goal),mode:'RETREAT',target,anchor:trip.guard,boost:1.3,
        manoeuvre:'withdraw',station:trip.terrain,reason:trip.terrain?'Breaking contact behind cover':
          trip.guard!=null?'Breaking away under a wingmate’s cover':'Breaking away from pursuit'};
    },
    // A regular attack run needs confirmed sight in at least two cockpits.
    // Detached pairs leave the rest of the flight free. A swarm or a
    // formed advance can instead commit the whole local flight.
    convergence(sq,lead,now,old,closest){
      const fm=sq.fm,a=lead.ai;
      if(!fm.n||!(sq.tgt>=0)||!this.freePilot(lead,now))return;
      const held=old?.kind==='converge'&&old.lead===lead.id;
      if(!held&&fm.nextRun>now)return;
      let mark=a.contacts.get(held?old.target:sq.tgt);
      if(!held&&(!mark?.direct||now-mark.seen>1.25||surface(lead,mark)>1900))mark=closest;
      if(!mark?.direct||mark.casualtyReport||now-mark.seen>1.25)return;
      const t=this.byId.get(mark.id),gap=surface(lead,mark);
      // Leave station runs along a capital's surface to the hull pilot.
      if(!t||!alive(t)||t.cloaked||t.stations||gap>2100)return;
      if(held){
        if(now-old.since<8&&gap>50){
          for(const id of old.lanes.keys()){
            const f=this.byId.get(id),c=f?.ai?.contacts.get(mark.id);
            if(id!==lead.id&&fm.rank.has(id)&&f&&alive(f)&&c?.direct&&now-c.seen<1.25&&this.freePilot(f,now)){
              fm.call=old;break;
            }
          }
        }
        return;
      }
      if(gap<680||gap>1900||lead.hp<lead.hpMax*.5||a.fear>.65)return;
      const dx=mark.x-lead.x,dz=mark.z-lead.z,n=Math.hypot(dx,dz);
      const ux=n>1?dx/n:Math.cos(lead.yaw),uz=n>1?dz/n:Math.sin(lead.yaw);
      const lanes=new Map([[lead.id,0]]),h=this.hand(lead),kind=a.profile.tactic;
      const swarm=kind==='envelop',web=h.geometry==='web';
      const drilled=kind==='battery'||kind==='breach'&&h.row.tight>.8||lead.race===12;
      // A line can push through an opposing screen. Don't wheel the whole
      // formation around after an isolated fighter or a passing contact.
      const front=drilled&&dx*Math.cos(lead.yaw)+dz*Math.sin(lead.yaw)>n*.55&&
        (capital(mark)||Array.from(a.contacts.values()).some(c=>c.id!==mark.id&&c.direct&&!c.casualtyReport&&
          now-c.seen<1.25&&distance(mark,c)<900));
      let first;
      for(const id of fm.rank.keys()){
        const f=this.byId.get(id),c=f?.ai?.contacts.get(mark.id);
        if(!c?.direct||c.casualtyReport||now-c.seen>1.25||!this.freePilot(f,now)||
          f.hp<f.hpMax*.5||f.ai.fear>.65||distance(f,lead)>950||surface(f,c)<560)continue;
        first??=f;
        lanes.set(id,lanes.size);
        if(lanes.size===(swarm||front?8:kind==='shield'&&!web?2:4))break;
      }
      if(!first)return;
      const hand=Math.sign((first.x-lead.x)*uz-(first.z-lead.z)*ux)||a.orbit;
      fm.call={kind:'converge',target:mark.id,lead:lead.id,since:now,lanes,hand,ux,uz,
        swarm,web,front,release:520+360*(1-h.tight),width:clamp(fm.cruise*(3.1-.9*h.tight),170,410),
        rise:h.geometry==='dive'?.9:.48};
      fm.nextRun=now+13;
    },
    // Read the leader's local picture at the existing half-second muster.
    // Keep a bearing for the whole pass: a crossing target must not flip the
    // wings from port to starboard, or reset the second element's departure.
    flightCall(sq,lead,now){
      const fm=sq.fm,a=lead.ai,old=fm.call;
      fm.call=null;
      if(lead.gunboat||capital(lead)||lead.slen>=120||sq.state==='routing'||sq.rescue||sq.recovery||
        lead.vendetta||a.response||a.order&&a.order.until>now&&a.order.kind!=='GUARD')return;
      let friends=1,foes=0,anchor=null,mark=null,closest=null,best=Infinity;
      for(const ally of a.friends){
        if(!alive(ally))continue;
        const gap=surface(lead,ally);
        if(gap<1100)friends++;
        if(!fm.n||!capital(ally)||gap>2400||now-(ally.hurtT??-Infinity)>4||ally.lastHit==null)continue;
        const c=a.contacts.get(ally.lastHit);
        if(!c||c.casualtyReport||now-c.seen>1.6||c.side===lead.side||surface(lead,c)>2600)continue;
        if(!anchor||ally.hp/ally.hpMax<anchor.hp/anchor.hpMax){anchor=ally;mark=c;}
      }
      for(const c of a.contacts.values()){
        if(c.casualtyReport||now-c.seen>1.6||c.side===lead.side)continue;
        const t=this.byId.get(c.id);if(!t||!alive(t))continue;
        const gap=surface(lead,c);
        if(gap<1100)foes++;
        if(gap<best){best=gap;closest=c;}
      }
      // A battered remnant fights through the nearest part of the ring.
      // A single large foe or a rumour from a lost ship cannot start a stand.
      const own=this.story.sides[lead.side],enemy=this.story.sides[1-lead.side];
      const remnant=sq.lost>0&&own.center&&enemy.center&&own.center.n*2<=Math.min(own.alive0,enemy.center.n);
      const surrounded=foes>=Math.max(3,friends*2);
      const battered=sq.lost>0||now-(lead.hurtT??-Infinity)<4||a.pressure>1.5;
      const stand=(remnant&&best<1500)||(surrounded&&battered);
      const kind=stand?'stand':anchor?'intercept':null;
      if(!kind)return this.convergence(sq,lead,now,old,closest);
      if(stand){mark=closest;anchor=null;}
      // Finish a committed turn if another ship briefly edges closer or
      // several attackers trade hits on the same capital in quick succession.
      if(old&&old.kind===kind&&old.anchor===anchor?.id&&old.lead===lead.id&&now-old.since<3){
        const previous=a.contacts.get(old.target),t=this.byId.get(old.target);
        if(previous&&!previous.casualtyReport&&now-previous.seen<1.6&&t&&alive(t)&&surface(lead,previous)<surface(lead,mark)+350)mark=previous;
      }
      const target=this.byId.get(mark.id);
      if(!target||!alive(target))return;
      if(old&&old.kind===kind&&old.target===mark.id&&old.anchor===anchor?.id&&old.lead===lead.id){
        fm.call=old;return;
      }
      const h=this.hand(lead),dx=mark.x-lead.x,dz=mark.z-lead.z,n=Math.hypot(dx,dz)||1;
      fm.call={kind,target:mark.id,anchor:anchor?.id,lead:lead.id,since:now,
        ux:dx/n,uz:dz/n,hand:a.orbit,interval:1.3+h.react*1.5+.8*(1-h.tight),
        width:clamp(fm.cruise*1.8,120,340)*GEOMETRY[h.geometry].r,
        rise:h.geometry==='dive'?.85:h.geometry==='swarm'?.55:.28};
    },
    flightPlan(s,fm,now,current){
      if(s.gunboat||s.slen>=120||s.hp<s.hpMax*.3||s.id!==fm.lead&&!fm.rank.has(s.id))return null;
      const call=fm.call,a=s.ai,rank=s.id===fm.lead?0:1+fm.rank.get(s.id);
      const mark=a.contacts.get(call.target),target=this.byId.get(call.target);
      if(!mark||mark.casualtyReport||now-mark.seen>1.6||!target||!alive(target))return null;
      if(call.anchor!=null){
        const cap=this.byId.get(call.anchor);
        if(!cap||!alive(cap)||now-(cap.hurtT??-Infinity)>4)return null;
      }
      const gap=surface(s,mark);
      // Do not abandon a live pass for a distant call.
      if(current&&current.id!==mark.id&&now-current.seen<1.5&&surface(s,current)<650&&gap>850)return null;
      if(call.kind==='converge'){
        const index=call.lanes.get(s.id);
        if(index==null||!mark.direct||target.cloaked||now-mark.seen>1.25||!this.freePilot(s,now)||
          now<(s.passUntil||0)||a.action==='RETREAT'||a.fear>.72)return null;
        // Opposed bearings close smoothly into the normal final pass.
        // The second pair takes a higher arc instead of stacking behind it.
        const side=index%2?-call.hand:call.hand,wave=index>>1;
        if(call.swarm){
          const arc=this.combatPass(s,mark,now,false,call);
          return {goal:this.avoidField(s,arc?.goal||[mark.x,mark.y,mark.z]),target:mark.id,mode:arc?'FLANK':'ATTACK',
            manoeuvre:'envelop',tactic:'envelop',wide:!!arc,boost:1.3,breakSide:arc?.side||side,
            reason:arc?.reason||'Closing the ring around the target'};
        }
        if(call.front&&!call.released){
          const lead=this.byId.get(call.lead),contact=lead?.ai?.contacts.get(call.target);
          // The whole rank releases on the leader's range, so outer ships
          // cannot keep circling in formation after the point has passed.
          if(!lead||!alive(lead)||!contact?.direct||surface(lead,contact)<call.release||
            !this.freePilot(lead,now)||lead.ai.action==='RETREAT'||lead.ai.action==='EVADE'||
            (contact.x-lead.x)*call.ux+(contact.z-lead.z)*call.uz<0)call.released=true;
          else if(gap>420){
            const slot=index?this.slotFor(s,this.squads[s.squad],now):null;
            const t=now-mark.seen+Math.min(1.4,gap/Math.max(40,fm.cruise)*.2);
            const goal=slot?this.slotAround(s,slot,slot.goal):
              this.avoidField(s,[mark.x+(mark.vx||0)*t,mark.y+(mark.vy||0)*t,mark.z+(mark.vz||0)*t]);
            return {goal,target:mark.id,mode:'ATTACK',slot,boost:1.22,manoeuvre:'advance',wide:true,
              reason:index?'Holding station through the enemy screen':'Leading the formation through the enemy screen'};
          }
        }
        // Retain the pilot's own intercept or stalking geometry while
        // coming in as a pair. The lanes keep both wings off the same path.
        const kind=a.profile.tactic;
        const pass=kind==='predict'||kind==='ambush'||kind==='breach'||kind==='raid'?this.combatPass(s,mark,now,false):null;
        const spread=clamp((gap-470)/610),width=call.width*spread*(wave?1.25:1)*(pass ? .55 : 1);
        const age=now-mark.seen+Math.min(1.8,gap/Math.max(40,s.spdMax||s.spd)*.3);
        const goal=pass?.goal||[mark.x+(mark.vx||0)*age,mark.y+(mark.vy||0)*age,mark.z+(mark.vz||0)*age];
        if(call.web&&spread){
          // Opposite ends of a strand stay paired. The second strand
          // runs at right angles as both twist inward on the shared axis.
          const phase=(wave+clamp((1550-gap)/850))*Math.PI/2;
          const across=width*side*Math.cos(phase);
          goal[0]-=call.uz*across;goal[1]+=width*side*Math.sin(phase);goal[2]+=call.ux*across;
          return {goal:this.avoidField(s,goal),mode:'FLANK',target:mark.id,boost:wave?1.12:1.22,
            manoeuvre:'converge',tactic:'web',wave,wide:true,breakSide:side,
            reason:'Weaving an escort screen around the shared approach'};
        }
        goal[0]-=call.uz*width*side;goal[1]+=width*call.rise*(wave?1:-.55);goal[2]+=call.ux*width*side;
        return {goal:this.avoidField(s,goal),mode:spread?'FLANK':'ATTACK',target:mark.id,boost:pass?.boost||(wave?1.1:1.22),
          manoeuvre:'converge',tactic:pass?.tactic,wave,wide:spread,breakSide:side,
          reason:pass?.reason||(wave?'Banking high to join the first pair':'Closing on the same target from opposite sides')};
      }
      const stand=call.kind==='stand',wave=stand?0:rank>>1;
      const delay=wave*call.interval-(now-call.since);
      const wide=clamp(delay)*clamp((gap-850)/400);
      // A pair cuts in first while the next pair banks high around it.
      // Collapse each lane before the firing pocket; then the ordinary gun
      // pass and the ship's own helm take over on the shared contact.
      let side=call.hand;
      if(rank)side=Math.sign(fm.offsets[rank-1][2])||side;
      else if(stand&&fm.n)side=-Math.sign(fm.offsets[0][2])||side;
      const spread=clamp((gap-320)/700),lane=side*Math.min(fm.d*(rank===0?.25:1+.3*rank),gap*.24)*spread;
      const sweep=call.width*wide*call.hand+lane;
      const age=now-mark.seen+Math.min(1.6,gap/Math.max(40,s.spdMax||s.spd||40)*.32);
      const goal=[mark.x+(mark.vx||0)*age-call.uz*sweep,
        mark.y+(mark.vy||0)*age+call.width*call.rise*wide+lane*.25,
        mark.z+(mark.vz||0)*age+call.ux*sweep];
      return {goal:this.avoidField(s,goal),mode:wide?'FLANK':'ATTACK',target:mark.id,boost:stand?1.3:1.18,
        reason:stand?'Outnumbered. Breaking through together':wide?'Covering the first pair from above':'Intercepting the attack on a capital',
        manoeuvre:call.kind,wave,wide,breakSide:stand?side:0,slot:null,station:false,orbit:null};
    },
    formations(squads,now){
      const frame=Math.round(now*30);
      for(const sq of squads){
        if((frame+sq.id)%15!==0)continue;
        const members=[];for(const id of sq.mem){const m=this.byId.get(id);if(m&&alive(m)&&m.arr)members.push(m);}
        const fm=sq.fm||(sq.fm={phase:'FORM',since:now,calm:now,lead:-1,hdg:null});
        if(!members.length){fm.lead=-1;fm.call=null;continue;}
        this.coverFlight(sq,members,now);
        const busy=m=>m.reliefGoal||m.ai?.withdrawal||m.ai?.screen||m.ai?.turnOnArrival?.until>now||m.ai?.order&&now<m.ai.order.until&&SOLO_ORDERS.has(m.ai.order.kind);
        const available=members.filter(m=>!busy(m));
        if(!available.length){
          const phase=sq.state==='routing'?'BREAK':'REFORM';
          if(fm.phase!==phase){fm.phase=phase;fm.since=now;}
          fm.lead=-1;fm.calm=now;fm.call=null;continue;
        }
        // Elect in roster order on each muster. A ship that jumped in early should
        // yield to its designated flight leader once that leader reaches the line.
        const {lead,ranked,floor,ceiling}=formationRoster(available),h=this.hand(lead);
        const newLeader=lead.id!==fm.lead;
        if(newLeader){
          fm.lead=lead.id;fm.trail=null;fm.trailAt=null;fm.hdg=lead.yaw;fm.hdgAt=now;fm.scatteredAt=null;
          if(fm.phase==='CRUISE'){fm.phase='REFORM';fm.since=now;}
        }
        const n=ranked.length-1,slow=Math.min(...ranked.map(m=>m.spd||20));
        fm.cruise=Math.min(ceiling,Math.max(floor,slow));
        fm.gather=Math.min(ceiling,Math.max(floor,slow*.78));
        if(newLeader||!fm.rank||fm.n!==n||ranked.some((m,i)=>i&&fm.rank.get(m.id)!==i-1)){
          const lens=ranked.map(m=>m.slen||20).sort((x,y)=>x-y),L=lens[lens.length>>1];
          fm.shape=lead.gunboat||capital(lead)?'column':h.shape;
          fm.rank=new Map(ranked.slice(1).map((m,i)=>[m.id,i]));fm.n=n;
          fm.offsets=Array.from({length:n},(_,i)=>slotOffset(fm.shape,i,n));
          fm.d=formationSpacing(fm.shape,n,L,ranked.reduce((a,m)=>a+(m.slen||20),0)/ranked.length,capital(lead),h.tight);
          let lat=0,back=0;
          for(const o of fm.offsets){lat=Math.max(lat,Math.abs(o[2])*fm.d);back=Math.max(back,-o[0]*fm.d);}
          fm.back=back;
          fm.turnCap=clamp(.35*slow*.9/Math.max(40,lat),.05,.35);
          fm.span=Math.max(Math.max(42,lens[lens.length-1]*3)*(1+.5*ranked.length),back/1.2);
        }
        this.flightCall(sq,lead,now);
        // Only a fight at close quarters breaks a formation (or a rout): about half the squadron within
        // fighting range of its targets (the leader counts one and a half). Frigates fight as a line and do not break at all. A formation under long-range
        // fire keeps its shape; the pilot who is hit evades on their own and comes back.
        const routing=sq.state==='routing';let engaged=false;
        if(!lead.gunboat){
          // Close quarters means a dogfight: small craft within about 1.4 km of their marks. Frigates and
          // cruisers in a mixed squadron hold their line and do not count.
          const r=600*GEOMETRY[h.geometry].r;let k=0;
          for(const m of ranked){
            const a=m.ai;if(!a||m.gunboat||capital(m)||!['ATTACK','FLANK','STRIKE','EVADE'].includes(a.plan?.mode))continue;
            const c=a.contacts.get(a.plan.target);if(c&&now-c.seen<2&&surface(m,c)<r)k++;
          }
          engaged=k>=Math.ceil(ranked.length/2);
        }
        if(routing||engaged){if(fm.phase!=='BREAK'){fm.phase='BREAK';fm.since=now;}fm.calm=now;continue;}
        if(fm.phase==='BREAK'&&now-fm.calm>.8+1.6*(1-h.reform)){fm.phase='REFORM';fm.since=now;}
        if(fm.phase==='BREAK')continue;
        if(!n){fm.phase='FORM';fm.scatteredAt=null;continue;}
        let near=0;
        for(const m of ranked.slice(1)){
          const p=this.slotPoint(m,sq,now);
          if(p&&length(p[0]-m.x,p[1]-m.y,p[2]-m.z)<p[3]*1.2)near++;
        }
        if(near>=Math.ceil(n*.8)){
          if(fm.phase!=='CRUISE'){fm.phase='CRUISE';fm.since=now;}
          fm.scatteredAt=null;
        }else if(fm.phase==='CRUISE'&&near*2<n){
          fm.scatteredAt??=now;
          if(now-fm.scatteredAt>=2){fm.phase='REFORM';fm.since=now;}
        }else fm.scatteredAt=null;
      }
    },
    formed(s,now){
      if(s.reliefGoal)return false;
      const sq=this.squads[s.squad],fm=sq&&sq.fm;
      if(!fm||!fm.rank?.has(s.id)||!fm.d||sq.state==='routing')return false;
      const lead=this.byId.get(fm.lead);if(!lead||!alive(lead))return false;
      // A flight may be fighting at the front while its tail is still arriving.
      // Pilots on a gun pass have their own course. The others keep closing on the flight.
      if(fm.phase==='BREAK'){
        const a=s.ai,c=a?.contacts.get(a.target);
        if(c&&now-c.seen<2&&surface(s,c)<1250)return false;
      }
      return true;
    },
    // The leader's recent track, kept as breadcrumbs: slots are laid along it, not on a rigid plank.
    trail(fm,lead,now){
      if(fm.trailAt===now)return fm.trail;fm.trailAt=now;
      let T=fm.trail;const last=T&&T[T.length-1];
      if(!T||fm.trailLead!==lead.id){fm.trail=T=[[lead.x,lead.y,lead.z,0]];fm.trailLead=lead.id;return T;}
      const dd=length(lead.x-last[0],lead.y-last[1],lead.z-last[2]);
      if(dd>=4)T.push([lead.x,lead.y,lead.z,last[3]+dd]);
      const top=T[T.length-1][3],keep=(fm.back||0)+240;
      while(T.length>2&&top-T[1][3]>keep)T.shift();
      return T;
    },
    /* A wingman's slot: [x, y, z, spacing, tangent x, tangent z, lateral offset]. It sits on the leader's own track,
       set back by the slot's depth, and out to the side of the track's direction there, so in a turn
       the squadron flows round the curve like lanes on a road. With no track yet (just formed), it
       hangs off the leader's heading. */
    slotPoint(s,sq,now){
      const fm=sq.fm,lead=this.byId.get(fm.lead);if(!lead||!alive(lead)||!fm.d||!fm.rank||!fm.rank.has(s.id))return null;
      const h=this.hand(s),lh=this.hand(lead),d=fm.d*(1.08-.16*h.tight);
      if(fm.hdg==null)fm.hdg=lead.yaw;
      if(fm.hdgAt!==now){const dt=clamp(now-(fm.hdgAt??now),0,.1),cap=fm.turnCap||.35,turn=clamp(angle(lead.yaw-fm.hdg),-cap*dt,cap*dt);fm.hdg+=turn;fm.hdgAt=now;}
      const o=fm.offsets?.[fm.rank.get(s.id)]||slotOffset(fm.shape,fm.rank.get(s.id),fm.n),loose=1.25-lh.tight;
      // A living slot: each pilot's own offset, breathing slowly.
      const br=Math.sin(now*(.21+.1*h.breath)+h.ph[3])*h.breath*loose;
      const back=Math.max(0,(-o[0]+h.slot[0]*.18*loose+br)*d),up=(o[1]+h.slot[1]*.16)*d,side=(o[2]+h.slot[2]*.22*loose-br*.5)*d;
      const T=this.trail(fm,lead,now),last=T[T.length-1];
      const head=length(lead.x-last[0],lead.y-last[1],lead.z-last[2]),want=last[3]+head-back;
      let px,py,pz,tx,tz;
      if(want>=T[0][3]&&T.length>1){
        let j=T.length-1;
        if(want>=last[3]){const u=head>1e-6?(want-last[3])/head:0;px=last[0]+(lead.x-last[0])*u;py=last[1]+(lead.y-last[1])*u;pz=last[2]+(lead.z-last[2])*u;tx=lead.x-last[0];tz=lead.z-last[2];}
        else{while(j>0&&T[j-1][3]>want)j--;const A=T[Math.max(0,j-1)],B=T[j],span=Math.max(1e-6,B[3]-A[3]),u=clamp((want-A[3])/span);px=A[0]+(B[0]-A[0])*u;py=A[1]+(B[1]-A[1])*u;pz=A[2]+(B[2]-A[2])*u;tx=B[0]-A[0];tz=B[2]-A[2];}
        const tn=Math.hypot(tx,tz);if(tn<1e-6){tx=Math.cos(fm.hdg);tz=Math.sin(fm.hdg);}else{tx/=tn;tz/=tn;}
        /* A slot far back in time (a slow squadron, a long column) comes off the leader's old track
           toward the straight line from the leader: the tail follows where the leader is going, not
           the heading it had two minutes ago. Up to 6 s behind, pure track; by 16 s, pure line. */
        const w=clamp((back/Math.max(2,Math.abs(lead.v||0))-6)/10);
        if(w>0){let cx=lead.x-px,cz=lead.z-pz;const cn=Math.hypot(cx,cz);
          if(cn>1){cx/=cn;cz/=cn;px+=(lead.x-cx*back-px)*w;pz+=(lead.z-cz*back-pz)*w;py+=(lead.y-py)*w*.5;tx+=(cx-tx)*w;tz+=(cz-tz)*w;const t2=Math.hypot(tx,tz)||1;tx/=t2;tz/=t2;}}
      }else{tx=Math.cos(fm.hdg);tz=Math.sin(fm.hdg);px=lead.x-tx*back;py=lead.y;pz=lead.z-tz*back;}
      return [px-tz*side,py+up,pz+tx*side,d,tx,tz,side];
    },
    /* ----- the helm: pilot filter and physics limits ----- */
    // Reaction delay: the stick sees the demanded point late, by the pilot's own delay. Only ever
    // applied to an intent (a point in the world), never to an aim computed from the ship's own position.
    helmDelay(s,goal,urgent){const d=this.delayed(s,'helmBuf',goal);return urgent?goal:d;},
    delayed(s,key,p){
      const h=this.hand(s);let b=s[key];
      if(!b){b=s[key]=new Float64Array(97);for(let i=0;i<32;i++){b[i*3]=p[0];b[i*3+1]=p[1];b[i*3+2]=p[2];}b[96]=0;}
      const i=b[96]=(b[96]+1)&31;b[i*3]=p[0];b[i*3+1]=p[1];b[i*3+2]=p[2];
      const lag=Math.min(31,Math.round(h.react*30)),j=((i-lag)&31)*3;
      return [b[j],b[j+1],b[j+2]];
    },
    /* Stations never shuttle. Near a point it must hold, a pilot loiters: a
       fighter orbits it, a frigate flies a racetrack whose legs are many turning
       circles long and whose ends are wide banked arcs. The direction is chosen
       from how the ship is already moving, so arriving is never a reversal. */
    helmStation(s,goal,o){
      const h=this.hand(s),L=s.slen||20,w=this.turnLimit(s);
      // Sized from the hull and the loiter pace, never the current speed: a ship braking out of a
      // jump must not shrink its own circle and fall out of it.
      const v=(s.spd||20)*.8,rt=v/Math.max(.05,w);
      let ax=goal[0],ay=goal[1],az=goal[2],R;
      // A loiter is a lazy circle, not a pirouette: no faster than half a radian a second, and a
      // formation leader's slow enough (0.18 rad/s) for the squadron to hold its slots round it.
      const lead=this.leadsFormation(s),wmax=lead?Math.min(.18,lead.turnCap*.8):.5;
      if(o.orbit){ax=o.orbit.x;ay=o.orbit.y;az=o.orbit.z;R=Math.max(o.orbit.r,rt*(s.gunboat?1.6:1.3),v*.8/wmax);}
      else R=s.gunboat?Math.max(rt*1.6,L*1.1):Math.max(rt*2,v*.8/wmax,40);
      if(lead)R=Math.max(R,lead.span);
      const dx=s.x-ax,dz=s.z-az,d=Math.hypot(dx,dz),st=s.helmLoiter;
      // Close enough to count as arrived: a circle's width plus a little, never kilometres off for a big circle.
      const enter=o.orbit?R*1.5:Math.max(Math.min(R*2.2,R+600),rt*3),leave=enter*1.7;
      if(!st&&d>enter)return null;
      if(st&&(d>leave||Math.hypot(st.x-ax,st.z-az)>R*2.5)){s.helmLoiter=null;if(d>enter)return null;}
      let lo=s.helmLoiter;
      const vx=Math.cos(s.yaw),vz=Math.sin(s.yaw);
      if(!lo)lo=s.helmLoiter={dir:(dx*vz-dz*vx)>=0?1:-1,x:ax,z:az,u:null};
      lo.x=ax;lo.z=az;
      if(!s.gunboat||o.circle){
        const th=Math.atan2(dz,dx),lead=clamp(rt*1.5/Math.max(1,R),.35,1.1)*lo.dir;
        return {p:[ax+Math.cos(th+lead)*R,ay,az+Math.sin(th+lead)*R],R,loiter:true};
      }
      // Racetrack: long axis across the enemy's line (broadside to them), legs of several turning circles.
      let ux=o.axis?-o.axis[1]:Math.cos(s.yaw),uz=o.axis?o.axis[0]:Math.sin(s.yaw);const un=Math.hypot(ux,uz)||1;ux/=un;uz/=un;
      if(lo.u==null)lo.u=[ux,uz];else{const k=.02;lo.u=[lo.u[0]+(ux-lo.u[0])*k,lo.u[1]+(uz-lo.u[1])*k];const n2=Math.hypot(...lo.u)||1;lo.u=[lo.u[0]/n2,lo.u[1]/n2];}
      [ux,uz]=lo.u;
      const b=R,A=Math.max(rt*3,L*1.6,b*.9),P=4*A+2*Math.PI*b;
      // Local frame: x along the track's long axis, y across it.
      const lx=dx*ux+dz*uz,ly=-dx*uz+dz*ux;
      let t;
      if(Math.abs(lx)<=A)t=ly<0?lx+A:2*A+Math.PI*b+(A-lx);
      else if(lx>A)t=2*A+(Math.atan2(ly,lx-A)+Math.PI/2)*b;
      else{let ph=Math.atan2(ly,lx+A);if(ph<0)ph+=2*Math.PI;t=4*A+Math.PI*b+(ph-Math.PI/2)*b;}
      if(lo.dir0==null){ // run the track the way the ship already points
        const tp=this.trackPoint(t+1,A,b),tq=this.trackPoint(t,A,b),tx=(tp[0]-tq[0])*ux-(tp[1]-tq[1])*uz,tz=(tp[0]-tq[0])*uz+(tp[1]-tq[1])*ux;
        lo.dir0=tx*vx+tz*vz>=0?1:-1;
      }
      const look=Math.max(rt*1.4,L*.9,40),q=this.trackPoint(((t+lo.dir0*look)%P+P)%P,A,b);
      return {p:[ax+q[0]*ux-q[1]*uz,ay,az+q[0]*uz+q[1]*ux],R,loiter:true,track:true};
    },
    trackPoint(t,A,b){
      if(t<2*A)return [t-A,-b];t-=2*A;
      if(t<Math.PI*b){const ph=-Math.PI/2+t/b;return [A+Math.cos(ph)*b,Math.sin(ph)*b];}t-=Math.PI*b;
      if(t<2*A)return [A-t,b];t-=2*A;
      const ph=Math.PI/2+t/b;return [-A+Math.cos(ph)*b,Math.sin(ph)*b];
    },
    /* The stick: a heading error becomes a yaw rate through the pilot's own
       response time and damping, with the hull's angular acceleration and jerk
       limits, plus the pilot's weave. o.max is the rate the hull allows now. */
    helmTurn(s,err,dt,now,o){
      s.bodyQ??=this.bodyQuaternion(s);
      const h=this.hand(s),L=s.slen||20,w=this.turnLimit(s);
      /* Commitment: a pilot who has just swung through more than 100 degrees holds the new line for the
         rest of seven seconds; they may correct by a few tens of degrees but never swing back within 75
         degrees of where they started. Swinging straight back is the donkey. Lining up a shot, or a dogfight on a live mark, is exempt. */
      const hy=s.helmYaw||(s.helmYaw={u:s.yaw,last:s.yaw,buf:new Float64Array(58),t:new Float64Array(58).fill(-1e9),i:0,next:0});
      hy.u+=angle(s.yaw-hy.last);hy.last=s.yaw;
      if(now>=hy.next){hy.i=(hy.i+1)%58;hy.buf[hy.i]=hy.u;hy.t[hy.i]=now;hy.next=now+.125;}
      if(!o.lining&&!o.free){
        // The tightest limit: 75 degrees past every heading of the last 7 s that it has since swung 100 away from.
        let swing=0;for(let j=0;j<58;j++)if(now-hy.t[j]<=7){const d=hy.u-hy.buf[j];if(Math.abs(d)>Math.abs(swing))swing=d;}
        let dir=Math.sign(swing),lim=null,until=0;
        if(Math.abs(swing)>1.75)for(let j=0;j<58;j++)if(now-hy.t[j]<=7&&(hy.u-hy.buf[j])*dir>1.75){const l=hy.buf[j]+1.3*dir;if(lim==null||(l-lim)*dir>0){lim=l;until=hy.t[j]+7;}}
        // The limit holds until the heading it came from is seven seconds old, even once the pilot eases back under 100 degrees.
        if(hy.lim!=null&&now<hy.until&&(lim==null||(hy.dir===dir&&(hy.lim-lim)*dir>0))){lim=hy.lim;dir=hy.dir;until=hy.until;}
        if(lim!=null)err=dir>0?Math.max(err,lim-hy.u):Math.min(err,lim-hy.u);
        hy.lim=lim;hy.dir=dir;hy.until=until;
      }else hy.lim=null;
      // In a knife fight (lining up, or on a live mark close by) the pilot's hands are quicker.
      const tau=(.32+.5*h.smooth)*(1+Math.min(2.2,L/200))*(o.formed?1.1:1)*(o.cutting ? .40 : o.lining||o.free ? .55 : 1);
      const zeta=1.05-.35*h.overshoot,kp=1/(4*zeta*zeta*tau);
      let mx=Math.min(o.max,w*(o.boost||1));
      // A turning circle no tighter than the hull allows at any speed: a slow ship turns slowly
      // instead of pirouetting (0.8 of its length for light craft and heroes, 0.9 for slicer and
      // cutter craft, 1.4 for frigates). Fighters under 40 m are never held back by this.
      if(!o.capital&&L>=40)mx=Math.min(mx,Math.max(Math.abs(s.v||0),3)/((s.gunboat?1.4:s.midcraft?.9:.8)*L));
      // ...but even a fighter at a crawl circles no tighter than 30 m: tighter, and a furball pirouette crosses its own path every half-turn.
      else if(!o.capital)mx=Math.min(mx,Math.max(Math.abs(s.v||0),3)/30);
      // With independent attitude jets the helm points the bow while the
      // drive bends the wake. A conventional helm needs .6 lengths to turn.
      else if(o.capital)mx=Math.min(mx,o.bowRate||Math.max(Math.abs(s.v||0),1)/(.6*L));
      // A formation leader turns the squadron as one wide arc.
      {const lf=this.leadsFormation(s);if(lf)mx=Math.min(mx,lf.turnCap);}
      // Clawing off a rock, a hull may turn at up to 0.09 rad/s whatever its speed (a slow pivot, never a spin).
      if(o.escape)mx=Math.max(mx,Math.min(.085,w));
      let slowCap=null;
      if(L>=80){const vf=Math.abs(s.v||0)/Math.max(1,s.spdMax||s.spd||20);if(vf<.2)mx=Math.min(mx,slowCap=o.escape?.085:Math.max(.02,.08*vf/.2));}
      let cmd=clamp(err*kp,-mx,mx);
      if(!o.clean){
        const k=h.weave*w*.06*(o.formed?.6:1)*(L>=80?.35:1);
        cmd+=k*(Math.sin(now*h.weaveHz*6.283+h.ph[0])+.4*Math.sin(now*h.weaveHz*14.4+h.ph[1]));
      }
      if(o.jink)cmd+=o.jink;
      // The weave and a hurt pilot's jink ride on top, but never carry a committed pilot back past its limit.
      // Nothing 80 m or longer pivots at a crawl, weave and jink included.
      if(slowCap!=null)cmd=clamp(cmd,-slowCap,slowCap);
      if(o.escape&&L>=80)cmd=clamp(cmd,-.085,.085);
      if(hy.lim!=null){const back=Math.max(0,(hy.u-hy.lim)*hy.dir)/(tau*3);cmd=hy.dir>0?Math.max(cmd,-back):Math.min(cmd,back);}
      const amax=Math.max(.02,w)/(tau*1.1),jmax=amax/(tau*1.4);
      const want=clamp((cmd-(s.yawV||0))/tau,-amax,amax);
      s.yawA=(s.yawA||0)+clamp(want-(s.yawA||0),-jmax*dt,jmax*dt);
      s.yawV=clamp((s.yawV||0)+s.yawA*dt,-Math.max(mx,Math.abs(cmd))*1.05,Math.max(mx,Math.abs(cmd))*1.05);
      s.yaw+=s.yawV*dt;
      return Math.min(1,Math.abs(s.yawV)/Math.max(.05,w));
    },
    /* A pilot's own wake: nobody flies back through their own track head-on. Every 0.2 s the pilot
       notes where it was and which way it flew; if the next 0.5 to 2 s would bring it back across a
       point of the last 1 to 10 s flying the other way, it passes that point two and a half tolerances over or under
       it (on the side it would cross at), or (when the old track was steep) to the side it is already on. Returns [side, altitude, old altitude, tolerance] or null. */
    wake(s,now){
      const L=s.slen||20,tol=Math.max(20,L*.5),w=s.helmWake||(s.helmWake={b:new Float64Array(50*7),i:0,n:0,next:0,y:null,until:0});
      const v=Math.abs(s.v||0),vy=s.vy||0,sp=Math.hypot(v,vy);
      if(now>=w.next&&sp>.5){
        w.next=now+.2;const dx=(s.vx??Math.cos(s.yaw)*v)/sp,dy=vy/sp,dz=(s.vz??Math.sin(s.yaw)*v)/sp;
        const o=w.i*7;w.b[o]=s.x;w.b[o+1]=s.y;w.b[o+2]=s.z;w.b[o+3]=dx;w.b[o+4]=dy;w.b[o+5]=dz;w.b[o+6]=now;w.i=(w.i+1)%50;w.n=Math.min(50,w.n+1);
        const r=tol*1.8;
        // look ahead along the arc it is turning on, not the straight line: a pilot hauling round sees its old track coming
        const yv=clamp(s.yawV||0,-1.2,1.2);let qx=s.x,qy=s.y,qz=s.z,ahead=0,hx=dx,hz=dz;
        scan:while(ahead<2.5){
          ahead+=.25;const a=s.yaw+yv*ahead;hx=Math.cos(a)*v/sp;hz=Math.sin(a)*v/sp;qx+=hx*sp*.25;qy+=dy*sp*.25;qz+=hz*sp*.25;
          if(ahead<.5)continue;
          for(let j=0;j<w.n;j++){
            const e=j*7,age=now-w.b[e+6];if(age<1||age>10)continue;
            const ex=qx-w.b[e],ey=qy-w.b[e+1],ez=qz-w.b[e+2];if(ex*ex+ey*ey+ez*ez>r*r)continue;
            if(hx*w.b[e+3]+dy*w.b[e+4]+hz*w.b[e+5]>-.4)continue;
            // pass the old point two tolerances off, on the side the pilot is already on (perpendicular to the old track)
            const odx=w.b[e+3],ody=w.b[e+4],odz=w.b[e+5],al=ex*odx+ey*ody+ez*odz;
            let ux=ex-al*odx,uy=ey-al*ody,uz=ez-al*odz,un=Math.hypot(ux,uy,uz);
            if(un<1){ux=0;uy=s.y>=w.b[e+1]?1:-1;uz=0;un=1;}
            // a steep old track is passed to the side (a heading nudge), a level one over or under
            const steep=Math.abs(ody)>.7;
            // once it has picked over or under, it keeps to that side while the rule holds (and clears every point it has seen)
            const held=now<w.until&&w.p&&!w.p[0]&&w.side;let side=held?w.side:(qy>=w.b[e+1]?1:-1),ty=w.b[e+1]+side*tol*2.5;
            if(held)ty=side>0?Math.max(ty,w.p[1]):Math.min(ty,w.p[1]);
            if(!steep)w.side=side;
            w.p=[steep?Math.sign(Math.cos(s.yaw)*uz/un-Math.sin(s.yaw)*ux/un)||1:0,steep?s.y:ty,w.b[e+1],tol];w.until=now+1.5;break scan;
          }
        }
      }
      return now<w.until?w.p:null;
    },
    // Banking into the turn: a critically damped roll toward the pilot's own bank for this rate.
    helmBank(s,dt,now,o){
      const h=this.hand(s),L=s.slen||20,w=this.turnLimit(s);
      const size=L>=80?.45:1;
      const target=clamp(-h.bank*.8*size*(s.yawV||0)/Math.max(.15,w)+(o.extra||0),-.95,.95);
      const wn=(o.cutting?1.65:L>=80?.55:1)/(.26+.4*h.smooth);
      s.rollV=(s.rollV||0)+(wn*wn*(target-(s.roll||0))-2*wn*(s.rollV||0))*dt;
      s.roll=(s.roll||0)+s.rollV*dt;
    },
    // Climb: vertical speed and pitch through a second-order hand, never a snap.
    helmClimb(s,wv,dt,o){
      // A ship does not climb much steeper than it flies (about 30 degrees), and even when it must
      // (traffic about to hit, a shot to line up) no steeper than about 50: a hull that dives and climbs
      // back at 60 degrees retraces its own path.
      {const lim=o.urgent?Math.max(6,Math.abs(s.v||0)*1.2):Math.max(3,Math.abs(s.v||0)*.6);wv=clamp(wv,-lim,lim);}
      const h=this.hand(s),L=s.slen||20,wn=(L>=80?.9:1.6)/(.4+.5*h.smooth)*(o.fast?1.6:1);
      s.navVy??=s.vy||0;
      s.vyA=(s.vyA||0)+(wn*wn*(wv-s.navVy)-2*wn*(s.vyA||0))*dt;
      s.navVy+=s.vyA*dt;
      const pt=Math.atan2(s.vy||0,Math.max(18,Math.abs(s.v||0))),pn=wn*1.2;
      s.pitchV=(s.pitchV||0)+(pn*pn*(pt-(s.pitch||0))-2*pn*(s.pitchV||0))*dt;
      s.pitch=(s.pitch||0)+s.pitchV*dt;
    },
    // The throttle hand: each pilot's own rhythm, from the fleet's handling.
    rhythm(s,now){
      // The fleet's slow swell, plus a quicker touch of the hand (a 3-5 s beat of at least 8%), so no
      // pilot sits on one number: a live hand on a throttle is never perfectly still.
      const h=this.hand(s),f=h.rhythmHz*6.283,g=6.283/(3+2*h.breath/.2);
      // Centred on the demand: the hand breathes above and below it, it does not just hold back.
      return 1+h.rhythm*.5*Math.sin(now*f+h.ph[2])+Math.max(.08,h.rhythm*.6)*.5*Math.sin(now*g+h.ph[4]);
    },
    // Engines: spool by size, braking a little quicker, and a burn that builds rather than snaps.
    helmSpeed(s,want,dt,k=1,fullBurn=0){
      const L=s.slen||20,dash=Math.max(s.spdMax||(s.spd||20)*1.3,fullBurn),spool=L<60?1.5:L<180?4:Math.min(30,8+L/200);
      const acc=dash/spool*k,dec=acc*1.5,v=s.v||0;
      const wantA=clamp((want-v)*3,-dec,acc),jerk=(acc+dec)/Math.max(.2,spool*.3);
      s.vA=clamp((s.vA||0)+clamp(wantA-(s.vA||0),-jerk*dt,jerk*dt),-dec,acc);
      const nv=v+s.vA*dt;
      // Never burn through the demand: arriving at a speed ends the burn.
      if((s.vA>0&&nv>want&&v<=want)||(s.vA<0&&nv<want&&v>=want)){s.vA*=.5;return want;}
      return Math.max(0,nv);
    },
    // The formation this ship leads, if it is formed: its span for a loiter the wingmen can follow.
    leadsFormation(s){
      if(s.reliefGoal||s.ai?.plan?.recovering)return null;
      const sq=this.squads[s.squad],fm=sq&&sq.fm;
      if(!fm||fm.phase==='BREAK'||fm.lead!==s.id)return null;
      return fm.n>0?fm:null;
    },
    // A formation leader flies slow enough for the slowest wingman to hold station.
    leadCap(s,now){
      if(s.reliefGoal||s.ai?.plan?.recovering)return Infinity;
      const sq=this.squads[s.squad],fm=sq&&sq.fm;
      if(!fm||fm.phase==='BREAK'||fm.lead!==s.id)return Infinity;
      return fm.n ? (fm.phase==='CRUISE'?fm.cruise:fm.gather) : Infinity;
    },
    // How long a fixed-gun pilot extends past the target after a pass, by attack geometry.
    extendK(s){return (GEOMETRY[this.hand(s).geometry]||GEOMETRY.slash).extend;},
    // Avoidance blends in and out over time instead of switching each step.
    avoidBlend(s,active,brake,dt,light=false){
      // Blend in over 0.35 s. Light fighters rejoin after a crossing in 1.15 s, larger hulls in 4 s.
      const w=s.avW||0,target=active?1:0,rate=active?1/.35:light?1/1.15:1/4;
      s.avW=w+clamp(target-w,-rate*dt,rate*dt);
      const bt=active?brake:1;s.avBrake=(s.avBrake??1)+(bt-(s.avBrake??1))*Math.min(1,dt/.3);
      return s.avW;
    }
  });

  /* ------------------------------ speed probe ------------------------------
     How fast this machine runs the minds: a short, seeded synthetic battle
     of 240 ships through the real index / scan / think / destination code.
     Returns cycles per millisecond. The page divides by the score measured
     on the reference machine to scale its measured simulation costs. */
  function probe(now,budgetMs=120){
    const defs=PROFILES.map(()=>({hold:500,doct:{CHARGE:3,FLANK:2,HUNT:1}}));
    const m=new FleetMinds(defs),r=random(0xC0FFEE),ships=[];
    for(let i=0;i<240;i++){const side=i&1;ships.push({id:i,side,race:side?6:5,seed:(r()*4294967296)>>>0,x:(side?1:-1)*(300+r()*900),y:(r()-.5)*400,z:(r()-.5)*2400,yaw:side?Math.PI:0,v:40,vy:0,pitch:0,hp:10,hpMax:10,slen:i%12?24:260,spd:40,spdMax:60,turn:1,squad:-1,arr:true,grace:false,dead:false});}
    m.reset(7);for(const s of ships)m.equip(s);
    const start=now();let cycles=0,t=0;
    // Bounded: a frozen or coarse clock (headless harness, privacy timers) cannot hang it.
    while(now()-start<budgetMs&&cycles<400&&!(cycles>=2&&now()===start)){
      t+=.11;m.index(ships,t,[],[]);
      for(const s of ships){m.destination(s,t,false);s.x+=Math.cos(s.yaw)*.4;s.yaw+=.01;}
      cycles++;
    }
    return cycles/Math.max(1,now()-start);
  }

  return {FleetMinds,WarStory,PROFILES,TRAITS,DOCTRINE,PLANS,HANDLING,GEOMETRY,Attitude,slotOffset,formationSpacing,formationRoster,random,probe};
});
