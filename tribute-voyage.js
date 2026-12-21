/* The exploration camera, local environments and collaborative tools share one
   floating origin. Only the host owns battle time, targeting and ship motion. */
window.TributeVoyage = (() => {
  "use strict";
  const el = id => document.getElementById(id);
  const visible = (id, value) => { el(id).hidden = !value; };
  function field(id, value) {
    if (el(id).textContent !== value) el(id).textContent = value;
  }
  const smooth = t => (t=Math.max(0,Math.min(1,t)), t*t*(3-2*t));
  const profiles = [[.08,1.3,.77],[2,.44,.08],[1.3,.39,1.1],[.12,.68,2]];
  const U = window.ArmadaUniverse;

  function create(host) {
    const {gl,cam,cosmos,V,toast,camBasis}=host;
    const {norm,add,sub,mul,cross,dot,len,lerp}=V;
    const systems=U.galaxy().systems;
    const eye=()=>[cam.ex,cam.ey,cam.ez];
    const globalEye=()=>add(eye(),cosmos.debug().origin);
    const flight=TributeFlight.create({...host,done(kind) {
      if(kind==="launch" && cosmos.site===cosmos.near?.i) handoff=true;
    }});
    let surface,splats,interceptor,battleFX,weather,raids,fronts,view,course,pending=false,handoff=false,failed=false;
    let opening=false;
    let lastRoomUpdate=0,roomName="",layers=[],instances=0,active=true;

    function init() {
      if(interceptor||failed)return;
      try {
        weather=TributeWeather.create(gl);
        raids=TributeRaids.create();
        fronts=TributeFronts.create(gl,host.compile);
        battleFX=TributeBattleFX.create();
        splats=TributeSplats.create(gl);
        surface=TributeSurface.create(gl);
        interceptor=TributeInterceptor.create(gl,host.compile);
      } catch(error) {
        console.error("Exploration shaders unavailable",error);
        failed=true;
        surface?.dispose(); splats?.dispose(); weather?.dispose();
        el("splatsEnabled").disabled=true;
        el("splatsEnabled").checked=active=false;
        toast("Using basic graphics on this device");
      }
    }

    // Join a room only on an explicit invitation or the player's own action.
    const room=TributeRoom.create({
      onStatus:(mode,error)=>roomInfo(mode,error),
      onEdits(items) {
        const existing=new Map(layers.map(layer=>[layer.id,layer]));
        layers=items.map(item=>existing.get(item.id)||stroke(item));
        field("editStatus",items.length+" cloud"+(items.length===1?"":"s")+
          (roomName?" in this room":" saved on this device"));
      }
    });
    function roomInfo(mode,error) {
      const count=room.peers().length+1;
      const status={private:"Private flight",connecting:"Connecting…",local:"Local browser tabs",
        online:"Connected",offline:"Offline"};
      field("roomState",error || status[mode]+(roomName?" · "+roomName+" · "+count+" pilot"+(count>1?"s":""):""));
      visible("shareRoom",!!roomName);
      visible("meetPilot",count>1);
      visible("roomForm",!roomName);
    }
    function join(name) {
      roomName=/^[a-z0-9_-]{1,32}$/i.test(name)?name.toLowerCase():"";
      room.join(roomName,"galaxy-1");
      const url=new URL(location.href);
      if(roomName)url.searchParams.set("room",roomName);
      else url.searchParams.delete("room");
      if(url.href!==location.href && location.protocol!=="file:")history.replaceState(null,"",url);
    }
    join(new URL(location.href).searchParams.get("room")||"");
    el("roomForm").onsubmit=e=>{
      e.preventDefault();
      join(el("roomName").value.trim());
    };
    el("leaveRoom").onclick=()=>join("");
    el("meetPilot").onclick=()=>{
      const here=globalEye();
      const pilot=room.peers().sort((a,b)=>len(sub(a.p,here))-len(sub(b.p,here)))[0];
      if(!pilot)return toast("Pilot out of contact");
      manual();
      const target=sub(pilot.p,cosmos.debug().origin);
      const world=systems.reduce((a,b)=>len(sub(a.planet,pilot.p))<len(sub(b.planet,pilot.p))?a:b);
      const up=norm(sub(pilot.p,world.planet));
      const position=add(sub(target,mul(pilot.f,56)),mul(up,11));
      [cam.ex,cam.ey,cam.ez]=position;
      // COSMOS sets the camera's local tangent frame at the new position.
      cosmos.update(performance.now()/1000,0);
      clearance();
      const direction=sub(target,eye()),F=host.state().frame;
      const local=F?[0,1,2].map(i=>F[i]*direction[0]+F[i+3]*direction[1]+F[i+6]*direction[2]):direction;
      cam.yaw=Math.atan2(local[2],local[0]);
      cam.pitch=Math.atan2(local[1],Math.hypot(local[0],local[2]));
    };
    el("invite").onclick=async()=>{
      const url=new URL(location.href),d=host.state().deal;
      for(const k of ["flight","home","follow","crew"])url.searchParams.delete(k);
      if(d) url.searchParams.set("battle",[d.seed>>>0,d.size,...d.main,...d.allies,d.world].join(","));
      try { await navigator.clipboard.writeText(url.href); toast("Room link copied"); }
      catch { window.prompt("Copy this room link",url.href); }
    };

    // Cache each mark in local coordinates. All pilots reconstruct the same
    // twisted filaments from a short record instead of exchanging GPU buffers.
    function stroke({id,p,r,seed,kind}) {
      const rand=host.mulberry32(seed),points=[],rgb=profiles[kind%profiles.length];
      const a=norm([rand()-.5,rand()-.5,rand()-.5]);
      const b=norm(cross(a,Math.abs(a[0])<.9?[1,0,0]:[0,1,0])),c=cross(a,b);
      for(let i=0;i<60;i++) {
        const t=2*rand()-1,j=rand()-.5,s=.055+.22*rand();
        const offset=add(mul(a,t),add(mul(b,.3*Math.sin(t*4)+j*.4),mul(c,.22*Math.cos(t*6)+rand()*.25)));
        const center=add(p,mul(offset,r)),color=mul(rgb,1.35-.7*Math.abs(t));
        points.push([center,mul(a,r*s),mul(b,r*s*.44),mul(c,r*s*.63),color,.05+.14*rand()]);
      }
      return {id,p,r,points};
    }
    el("place").onclick=()=>{
      if(failed)return toast("This browser is using basic graphics");
      active=el("splatsEnabled").checked=true;
      const r=+el("radius").value;
      const ok=room.add({p:add(globalEye(),mul(camBasis()[0],5*r)),r,kind:el("brush").selectedIndex,
        seed:crypto.getRandomValues(new Uint32Array(1))[0]});
      if(!ok) toast("Cloud could not be placed");
    };
    el("undo").onclick=()=>room.undo();
    el("splatsEnabled").onchange=e=>{ active=e.target.checked; };
    function visitors(batch) {
      const {origin,eye,forward,system}=view;
      room.pose(add(origin,eye),forward);
      if(batch) for(const {p,r,points} of layers) {
        const v=sub(sub(p,origin),eye);
        if(dot(v,forward)<-r*2 || len(v)>r*900) continue;
        for(const [center,x,y,z,rgb,o] of points) batch.add(sub(center,origin),x,y,z,rgb,o);
      }
      for(const peer of room.peers()) {
        const position=sub(peer.p,origin),rel=sub(position,eye),d=len(rel);
        if(d<5||d>80000||dot(rel,forward)<0)continue;
        const right=norm(cross(peer.f,Math.abs(peer.f[1])>.99?[1,0,0]:[0,1,0]));
        if(d<4200)interceptor.draw(batch,view,{position,forward:peer.f,right,up:cross(right,peer.f),thrust:.36});
        if(batch) {
          const s=Math.max(1,d*.0025);
          batch.add(add(position,mul(norm(sub(position,view.center)),s*4)),[s,0,0],[0,s,0],[0,0,s],[.1,2,1.7],.83);
        }
      }
    }

    let arrived=null,listed=null;
    function sectors(state) {
      return active&&state.war&&!state.replay&&cosmos.near?.i===cosmos.site&&fronts?.sectors?.length
        ?fronts.sectors:null;
    }
    function showSectors(state) {
      const choices=sectors(state),select=el("sector");
      visible("fronts",!!choices);
      if(!choices){listed=null;return;}
      if(listed!==choices){
        select.replaceChildren(...choices.map((s,i)=>new Option(s.name,i)));
        listed=choices;
      }
      const sector=choices[select.selectedIndex];
      if(!sector)return;
      const live=[0,0];
      for(const s of sector.ships)if(s.hp>0)live[s.side]++;
      field("sectorStatus",live[0]+" attackers · "+live[1]+" defenders · "+(sector.losses[0]+sector.losses[1])+" lost");
    }
    function visitSector() {
      const sector=sectors(host.state())?.[el("sector").selectedIndex];
      if(!sector)return toast("This battle is no longer active");
      const initial=camBasis()[0],from=cosmos.near;
      cancel(); close(); host.free();
      const center=sub(from.planet,cosmos.debug().origin),start=eye(),target=sector.pos;
      const {up,along,across,span}=sector;
      // Enter from the near side of the battle so the fleet stays ahead
      // of the lens. Sweep toward a broadside as we reach the formation.
      const offset=sub(start,target),x=dot(offset,across),y=dot(offset,along);
      const heading=Math.atan2(y,x),side=x<0?Math.PI:0;
      const turn=Math.atan2(Math.sin(side-heading),Math.cos(side-heading));
      const sweep=turn+(turn>=0?1:-1)*.55;
      const range=3350*span*Math.max(1,Math.min(2,.86/host.aspect()));
      const arc=u=>{
        const angle=heading+u*sweep;
        const dir=add(mul(across,Math.cos(angle)),mul(along,Math.sin(angle)));
        return add(target,add(mul(dir,(1.85-.85*u)*range),mul(up,(1950-1070*u)*span)));
      };
      const entry=arc(0),distance=len(sub(entry,start));
      const transit=Math.min(7.5,2.5+Math.log1p(distance/18000));
      course={from,to:from,start,center,up:norm(sub(start,center)),radial:norm(sub(entry,center)),
        entry,sector,arc,initial,time:0,transit,duration:transit+4.5,target,
        lift:Math.min(from.R*.12,distance*.12)};
    }

    // Smoothly cross interstellar distances. The middle leg covers most of
    // the distance, preserving several seconds of motion near either world.
    function travel(to) {
      cancel(); close(); host.free();
      const from=cosmos.near, start=globalEye(),target=to.planet;
      const delta=sub(target,start),v=norm(delta);
      const up=norm(sub(start,from.planet));
      // When leaving from the far hemisphere, arc to the limb before
      // accelerating. The line out must not pass through the planet.
      const tangential=sub(up,mul(v,dot(up,v)));
      const flank=len(tangential)<1e-6?U.tangent(v)[0]:norm(tangential);
      const exit=dot(up,v)<.1?norm(add(flank,mul(v,.22))):norm(add(up,mul(v,.4)));
      const radial=norm(add(mul(to.sunDir,.58),[-v[0],.36-v[1],-v[2]]));
      // A portrait viewport needs additional stand-off for a full globe.
      const orbitR=to.R*Math.max(2.85,2.65/host.aspect());
      const end=add(target,mul(radial,orbitR));
      const a=add(from.planet,mul(exit,Math.max(len(sub(start,from.planet)),from.R*5)));
      const b=add(target,mul(radial,Math.max(orbitR*1.5,to.R*7)));
      course={from,to,start,up,exit,a,b,end,radial,initial:camBasis()[0],time:0,
        duration:to===from?4:9,target};
    }
    function advance(dt) {
      const q=course;
      q.time+=dt;
      const t=Math.min(1,q.time/q.duration);
      const {from,to,up,start,a,b,end,radial,target}=q;
      const orbital=(dir,dest,v,center,r0,r1)=>{
        // Spherical interpolation also handles diametrically opposite sites.
        const theta=Math.acos(Math.min(1,Math.max(-1,dot(dir,dest))));
        let axis=sub(dest,mul(dir,dot(dir,dest)));
        if(len(axis)<1e-6)axis=U.tangent(dir)[0];
        const n=add(mul(dir,Math.cos(theta*v)),mul(norm(axis),Math.sin(theta*v)));
        return add(center,mul(n,r0+(r1-r0)*v));
      };
      let p;
      if(q.sector) {
        // Same-world travel uses the battle origin throughout. Gain height
        // over the limb instead of travelling along a chord through terrain.
        const v=smooth(q.time/q.transit);
        p=q.time<q.transit
          ?orbital(up,radial,v,q.center,len(sub(start,q.center)),len(sub(q.entry,q.center)))
          :q.arc(smooth((q.time-q.transit)/4.5));
        const normal=norm(sub(p,q.center));
        p=add(p,mul(normal,4*v*(1-v)*q.lift));
        [cam.ex,cam.ey,cam.ez]=p;
        // The destination may be below the horizon for most of the trip.
        // Keep the limb in view until there is a direct sightline.
        const look=sub(target,p),h=dot(look,normal),flat=sub(look,mul(normal,h));
        const dip=Math.acos(Math.min(1,from.R/len(sub(p,q.center))));
        const floor=-len(flat)*Math.tan(Math.min(1.12,dip+.14));
        q.aim=norm(add(flat,mul(normal,Math.max(h,floor))));
        q.blend=smooth(q.time/2.5);
        q.progress=t;
        return;
      }
      if(from===to) p=orbital(up,radial,smooth(t),target,len(sub(start,target)),len(sub(end,target)));
      else if(t<.24)p=orbital(up,q.exit,smooth(t/.24),from.planet,len(sub(start,from.planet)),len(sub(a,from.planet)));
      else if(t<.64) {
        const u=(t-.24)/.4,h=Math.pow(u,5),j=Math.pow(1-u,5);
        p=lerp(a,b,h/(h+j));
      } else p=lerp(b,end,smooth((t-.64)/.36));
      [cam.ex,cam.ey,cam.ez]=sub(p,cosmos.debug().origin);
      q.aim=norm(sub(target,p));
      q.blend=smooth(t/.22);
      q.progress=t;
    }
    function aim() {
      if(!course)return;
      const {initial,aim,blend,progress}=course;
      const F=host.state().frame;
      const local=v=>F?[0,1,2].map(i=>F[i]*v[0]+F[i+3]*v[1]+F[i+6]*v[2]):v;
      const a=local(initial),b=local(aim);
      const yaw=Math.atan2(a[2],a[0]),d=Math.atan2(b[2],b[0])-yaw;
      // Unwrap heading across the ±π seam while the local frame turns.
      const last=course.turn||0;
      course.turn=last+Math.atan2(Math.sin(d-last),Math.cos(d-last));
      cam.yaw=yaw+blend*course.turn;
      const pitch=v=>Math.atan2(v[1],Math.hypot(v[0],v[2]));
      cam.pitch=pitch(a)*(1-blend)+pitch(b)*blend;
      if(progress>=1){arrived=course.sector;course=null;}
    }

    function close() {
      visible("voyage",false);
      el("flightMenu").setAttribute("aria-expanded","false");
    }
    function open(){
      host.closeOptions(); host.cancelBattleInput();
      visible("voyage",true);
      showSectors(host.state());
      if(cosmos.near)field("voyageWorld",cosmos.near.name+" · "+U.fmtDist(Math.max(0,cosmos.debug().nearAlt)));
      el("flightMenu").setAttribute("aria-expanded","true");
      el("flightClose").focus();
    }
    function cancel() {
      course=null; arrived=null; handoff=false; opening=false;
      flight.cancel();
    }
    function reset() {
      close(); cancel(); pending=false;
      weather?.dispose(); battleFX?.reset(); fronts?.reset();
      visible("courseControls",false); visible("altimeter",false);
      document.body.classList.remove("travelling");
    }
    const launchFleet=el("launchFleet");
    const requested=new URLSearchParams(location.search).get("size");
    const launchSize=/^\d+$/.test(requested)?Math.max(1,Math.min(+requested,600)):host.launchSize;
    if(![...launchFleet.options].some(o=>+o.value===launchSize)){
      launchFleet.add(new Option(launchSize,launchSize));
    }
    launchFleet.value=launchSize;
    function start(deal) {
      host.playDeal(deal||host.readDeal("12,"+launchFleet.value+",5,6,-1,-1,6"));
      field("musterHint","Open Explore during the battle to fly to another front.");
      pending=true;
    }
    function ready() {
      if(!pending) return;
      pending=false;
      opening=flight.start("launch",systems[cosmos.site]);
    }
    function watch() { close(); cancel(); host.battle(); }
    function manual() { close(); cancel(); host.free(); }
    function begin(kind) {
      if(!cosmos.near)return;
      cancel(); close();
      if(!flight.start(kind,cosmos.near))toast("Flight unavailable here");
    }
    // The system index is the native fleet index. A new launch puts the
    // local faction on defence. Travelling instead preserves the live war.
    function home(i) {
      const deal=host.readDeal("12,"+launchFleet.value+","+(i===6?5:i===5?6:-1)+","+i+",-1,-1,"+i);
      start(deal);
    }
    const atlas=el("atlas"),worldGrid=el("worldGrid");
    let chosen=6;
    function choose(i) {
      chosen=i;
      const s=systems[i];
      for(const b of worldGrid.children)b.setAttribute("aria-pressed",String(+b.value===i));
      field("atlasWorld",s.name+" · "+host.fleetName(i));
      field("atlasCapital",s.def.capital+" · "+s.star+" system");
    }
    for(const s of systems) {
      const i=s.i,b=document.createElement("button");
      b.type="button";b.value=i;
      const face=document.createElement("span");
      face.className="planet";
      face.style.backgroundPosition=(i%7/6*100)+"% "+(Math.floor(i/7)/3*100)+"%";
      const label=document.createElement("strong"),fleet=document.createElement("small");
      label.textContent=s.name;fleet.textContent=host.fleetName(i);
      b.append(face,label,fleet);
      b.onclick=()=>choose(i);
      worldGrid.append(b);
    }
    function browse(title) {
      close(); host.cancelBattleInput();
      choose(title?chosen:(cosmos.near?.i??cosmos.site));
      visible("warp",!title);
      field("atlasLaunch",title?"Launch from surface":"New battle here");
      field("atlasSubtitle",title?"Choose a planet to join its defending fleet.":"Fly to another planet or start a new battle over its surface.");
      atlas.showModal();
      worldGrid.children[chosen].focus({preventScroll:true});
      worldGrid.children[chosen].scrollIntoView({block:"nearest"});
    }
    el("menuAtlas").onclick=()=>browse(true);
    el("browseWorlds").onclick=()=>browse(false);
    el("atlasClose").onclick=()=>atlas.close();
    el("atlasLaunch").onclick=()=>{atlas.close();home(chosen);};
    el("warp").onclick=()=>{atlas.close();travel(systems[chosen]);};
    el("menuLaunch").onclick=()=>home(6);
    el("flightMenu").onclick=()=>el("voyage").hidden?open():close();
    el("flightClose").onclick=()=>{close(); el("flightMenu").focus();};
    el("manual").onclick=el("takeStick").onclick=manual;
    el("return").onclick=el("toBattle").onclick=watch;
    el("launch").onclick=()=>begin("launch");
    el("descend").onclick=()=>begin("descend");
    el("goSector").onclick=visitSector;
    el("flightHome").onclick=()=>host.showWarMenu();
    document.addEventListener("pointerdown",e=>{
      if(!el("voyage").hidden&&!e.target.closest("#voyage,#flightMenu"))close();
    },true);
    function key(k,e) {
      if(k==="escape"&&!el("voyage").hidden){ close(); return true; }
      if(e.target.closest?.("input,textarea,select")||host.state().menu||e.altKey||e.ctrlKey||e.metaKey)return false;
      if(k==="j"&&!e.repeat&&!host.state().replay&&host.state().view!=="fly"){el("flightMenu").click();return true;}
      if(!course&&!flight.active)return false;
      if(k==="escape"){manual();return true;}
      if(["w","a","s","d","q","e","h","b","r"].includes(k))cancel();
      return false;
    }

    function update(dt) {
      const state=host.state();
      if(state.replay||!state.ready) { cancel(); return false; }
      if(handoff) {watch();return false;}
      if(course?.sector&&!sectors(state))cancel();
      if(arrived&&(!sectors(state)||state.view!=="free"||len(sub(eye(),arrived.pos))>12000*arrived.span))arrived=null;
      if(state.view!=="free" && (flight.active||course))cancel();
      if(state.paused||state.menu)dt=0;
      if(course) {advance(dt);return true;}
      // A slow GPU can otherwise fly us straight past an empty muster.
      // Ease the ascent until both fleets have had time to jump in. Keep
      // moving even at the lowest simulation speed and leave re-launches alone.
      if(opening && state.age<10) {
        const lead=flight.duration*flight.progress-1.35*state.age;
        dt*=1-.7*smooth((lead-.6)/2.8);
      }
      return flight.update(dt);
    }
    function clearance() {
      const s=cosmos.near,state=host.state();
      if(!s||state.replay||state.selected||state.view!=="free")return;
      const center=sub(s.planet,cosmos.debug().origin),v=sub(eye(),center);
      const h=len(v)-s.R;
      if(h>2200)return;
      const up=norm(v),low=TributeSurface.height(s,up)+40;
      if(h<low) [cam.ex,cam.ey,cam.ez]=add(center,mul(up,s.R+low));
    }
    function hud(state,h) {
      const here=view.system.name, height=U.fmtDist(Math.max(0,h));
      const mode=flight.active||!!course;
      const free=state.view==="free"&&!state.selected&&!state.replay;
      document.body.classList.toggle("travelling",free);
      visible("altimeter",free);visible("courseControls",free);
      visible("takeStick",!!mode);visible("altTrack",!!mode);
      if(free) {
        field("altWorld",here);field("altHeight",height);
        const launch=opening&&active&&fronts?.sectors.length&&flight.escortProgress>.36&&flight.progress<=.52
          ?fronts.sectors.length+" orbital battles":"Ascent";
        const stage=course?.sector?(course.time<course.transit?"Approach · ":"Flyby · ")+course.sector.name:
          course?"In transit · "+course.to.name:flight.kind==="launch"?launch:
          flight.kind==="descend"?"Descent":arrived?"Free flight · "+arrived.name:"Free flight";
        const contact=opening&&flight.progress>.52&&state.combat>0;
        field("altPhase",mode&&state.paused?"Paused":contact?"Main fleet · "+state.fleet+" ships":stage);
        el("altTrack").firstElementChild.style.transform="scaleX("+(course?.progress??flight.progress)+")";
      }
      if(!el("voyage").hidden) {
        showSectors(state);
        field("voyageWorld",here+" · "+height);
        if(performance.now()-lastRoomUpdate>1200) { roomInfo(room.mode);lastRoomUpdate=performance.now(); }
      }
    }
    function opaque(eye,vp,time) {
      const state=host.state(), {origin,speed}=cosmos.debug();
      const system=state.replay?systems[cosmos.site]:cosmos.near;
      if(!system){view=null;return;}
      init();
      const center=sub(system.planet,origin),forward=camBasis()[0];
      const h=len(sub(eye,center))-system.R;
      view={system,origin,center,eye,forward,vp,time,quality:state.quality,speed:flight.active?flight.speed:speed,
        audio:state.view==="free"&&!state.paused?state.sound:null,
        war:state.war&&!state.replay&&system.i===cosmos.site,warTime:Math.max(0,state.age),seed:state.deal?.seed,
        reduced:state.reduced,flightKind:flight.kind,progress:flight.progress,escortProgress:flight.escortProgress,
        escort:flight.escort,combat:system.i===cosmos.site?state.combat:0};
      hud(state,h);
      if(failed){view=null;return;}
      splats.begin();
      const batch=active?splats:null;
      view.flash=active?weather.flash(view):0;
      if(h<.05*system.R)surface.draw(batch,view);
      if(view.war&&batch){
        if(h<.05*system.R)raids.draw(batch,view,interceptor);
        fronts.draw(batch,view);
      }
      if(flight.escort){
        interceptor.draw(batch,view,flight.escort);
        if(flight.kind==="launch")interceptor.formation(batch,view,camBasis(),host.aspect());
      }
      if(!state.replay)visitors(batch);
      weather.ambience(state.sound,state.view==="free"&&!state.paused&&!state.replay?view:null);
    }
    function transparent(m,scene) {
      if(!active||!view){instances=0;return false;}
      weather.emit(splats,view);
      battleFX.emit(splats,scene);
      instances=splats.draw(m,view.eye,view.forward,view.vp);
      return true;
    }
    return {opaque,transparent,update,aim,clearance,reset,ready,close,cancel,key,start,home,
      flight,room,get fronts(){return fronts;},get opening(){return opening;},
      get instances(){return instances;},get course(){return course;}};
  }
  return {create};
})();
