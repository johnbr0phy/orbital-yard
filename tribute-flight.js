/* A continuous trip between the coast and a live fleet. All positions are
   battle-relative metres. Camera motion runs in wall time and neither reads
   combat randomness nor moves any of the ships being photographed. */
window.TributeFlight = (() => {
  "use strict";
  const Y=[0,1,0], PI=Math.PI;
  const clamp=(x,lo=0,hi=1)=>Math.max(lo,Math.min(hi,x));
  const mix=(a,b,u)=>a+(b-a)*u;
  const turn=a=>Math.atan2(Math.sin(a),Math.cos(a));
  const pan=(a,b,u)=>a+turn(b-a)*u;
  function smooth(a,b,t) {
    const u=clamp((t-a)/(b-a));
    return u*u*(3-2*u);
  }
  // Cubic interpolation with monotone tangents. Altitude must never dip
  // below the lower endpoint, even on the steep leg through the clouds.
  function curve(t,keys) {
    const last=keys.length-2;
    let i=0;
    while(i<last-2 && t>keys[i+2]) i+=2;
    const slope=k=>(keys[k+3]-keys[k+1])/(keys[k+2]-keys[k]);
    function tangent(k) {
      if(k===0||k===last)return 0;
      const a=slope(k-2),b=slope(k);
      return a*b>0 ? 2*a*b/(a+b) : 0;
    }
    const h=keys[i+2]-keys[i],u=clamp((t-keys[i])/h);
    return mix(keys[i+1],keys[i+3],u*u*(3-2*u))+
      h*u*(1-u)*((1-u)*tangent(i)-u*tangent(i+2));
  }

  function create(host) {
    const {cam,cosmos}=host,U=window.ArmadaUniverse;
    const {add,sub,mul,dot,len,norm,cross}=U.v;
    const planar=(v,n)=>sub(v,mul(n,dot(v,n)));
    const combine=(a,b,angle)=>add(mul(a,Math.cos(angle)),mul(b,Math.sin(angle)));
    const eye=()=>[cam.ex,cam.ey,cam.ez];
    const aspect=()=>host.aspect?.()||16/9;
    let path=null,progress=0,speed=0,escort=null;

    // Match the local vertical used by ArmadaCosmos.locate. The camera stores
    // yaw/pitch in that frame while the escort needs a world-space pose.
    function frame(n,altRatio) {
      const k=norm(cross(Y,n)),w=1-smooth(.3,1.4,altRatio);
      const tilt=Math.max(0,Math.acos(clamp(n[1],-1,1))*w-.02);
      return (v,inverse=false)=>{
        if(tilt===0)return v;
        const c=Math.cos(tilt),s=Math.sin(inverse?-tilt:tilt);
        return add(add(mul(v,c),mul(cross(k,v),s)),mul(k,dot(k,v)*(1-c)));
      };
    }

    // Approach from the dark side of a large hull so the parent star
    // passes behind it. Prefer the near edge of the formation.
    function chooseHull(sun) {
      let best=null,score=-Infinity;
      for(const s of host.ships()) {
        if(!s.vao||s.dead||s.reliefPending||!Number.isFinite(s.x+s.y+s.z))continue;
        const size=Math.max(s.slen||20,s.meta?.height||0,s.meta?.beam||0);
        // Photographing a 17 km flagship at the same framing distance as
        // a cruiser would put the whole battle out of sight. Favour the
        // large ships among the fleet over isolated giants.
        const sizeFit=Math.log(Math.min(size,2100))-Math.max(0,Math.log(size/2100));
        const rank=sizeFit-clamp(dot([s.x,s.y,s.z],sun)/7200,-.75,.75)-
          Math.abs(s.y)/8000-(s.arr===false ? .25 : 0);
        if(rank>score){best={ship:s,size};score=rank;}
      }
      return best;
    }

    function start(kind,system=cosmos?.near||U.galaxy().systems[cosmos?.site]) {
      if(!cosmos||cosmos.site==null||!['descend','launch'].includes(kind))return false;
      if(!system)return false;
      const {R,sunDir:sun}=system,center=sub(system.planet,cosmos.debug().origin);
      const e=eye(),radial=sub(e,center),h=len(radial)-R;
      const down=kind==='descend',resume=!down&&h<R*.03;
      const coast=window.TributeSurface?.landing(system)||
        norm(sub(Y,mul(sun,sun[1]-.06)));
      const ground=resume?norm(radial):coast;
      const east=norm(planar(sun,ground));
      const line=len(east)>.5?east:U.tangent(ground)[0];
      const minimum=window.TributeSurface?.height(system,ground)||0;
      const remote=system.i!==cosmos.site;
      const nearby=down&&len(sub(radial,mul(coast,R+180)))<1500;
      const localLine=frame(ground,0)(line,true);
      path={
        kind,down,resume,remote,nearby,site:cosmos.site,system,R,sun,center,
        duration:nearby?3:(down?15:17)+(remote?3:0),
        ground,line,side:cross(line,ground),low:resume?h:Math.max(180,minimum+65),
        baseYaw:Math.atan2(localLine[2],localLine[0]),
        startEye:e,yaw:cam.yaw,pitch:cam.pitch,hull:down||remote?null:chooseHull(sun)
      };
      progress=speed=0;
      host.free();
      pose(0);
      return true;
    }

    function destination(p) {
      if(p.down)return {end:p.startEye};
      if(p.remote) {
        const sunward=norm(planar(p.sun,Y)),side=cross(Y,sunward);
        const radial=norm(add(add(mul(sunward,.47),mul(side,.75)),mul(Y,.55)));
        return {end:add(p.center,mul(radial,p.R*2.8)),radial};
      }
      const s=p.hull?.ship;
      const hero=s?[s.x,s.y,s.z]:[0,0,0];
      const range=s?Math.max(870,p.hull.size*1.85):8300;
      const right=norm(cross(p.sun,Y));
      const end=sub(hero,mul(p.sun,range));
      const offset=mix(.025,.14,smooth(.48,.95,aspect()));
      const aim=add(hero,add(mul(right,-offset*range),mul(Y,-.09*range)));
      return {end,aim};
    }

    // Pass below the field on approach. Ease into the detour before the
    // camera reaches the rock, leaving room for the fighter to bank away.
    function avoidField(p,t,e) {
      if(p.remote||!host.obstacles||len(e)>30000)return;
      const weight=p.down?smooth(1,.94,t):1;
      const obstacles=host.obstacles(),side=p.down&&p.startEye[1]>0?1:-1;
      for(const {center,radius} of obstacles) {
        const r=radius*1.15+125;
        const d=Math.hypot(center[0]-e[0],center[2]-e[2])/r;
        if(d>=3)continue;
        const clearance=(e[1]-center[1])*side;
        if(clearance>=r||clearance < -3*r)continue;
        e[1]+=side*(r-clearance)*smooth(3,1,d)*smooth(-3,-1,clearance/r)*weight;
      }
      // A manually initiated descent can start beside an asteroid, leaving
      // no room for the lead-in. Slide along its surface in that case.
      for(const {center,radius} of obstacles) {
        const v=sub(e,center),d=len(v),r=radius+45;
        if(d>=r)continue;
        const offset=d>0?mul(v,r/d):mul(Y,side*r);
        for(let i=0;i<3;i++)e[i]=center[i]+offset[i];
      }
    }

    // 't' increases with altitude, so the two routes share the same timing
    // landmarks. On arrival spiral around to approach the coast sunward.
    function position(p,t,end) {
      const {ground,line,side,R,center,low,system,down}=p;
      const orbit=sub(end,center),n=norm(orbit),high=len(orbit)-R;
      const arc=Math.atan2(len(cross(n,ground)),dot(n,ground))*R;
      const bearing=Math.atan2(dot(n,side),dot(n,line));
      const az=pan((down?PI:0)+.14,bearing,down?smooth(.16,.73,t):smooth(.14,.54,t));
      // Reserve the upper part of a long orbit for the rapid pull-back.
      // This keeps the speed through the clouds comparable on every world.
      const near=Math.min(arc,.24*R);
      const orbitLeg=curve(t,[0,0,.45,0,.53,.025,.63,.16,.78,.73,.96,.995,1,1]);
      const d=(arc-near)*orbitLeg+curve(t,[
        0,0,.10,Math.min(305,near*.025),.21,Math.min(930,near*.05),
        .28,Math.min(2800,near*.083),.35,Math.min(.012*R,near*.14),
        .48,.29*near,.61,.62*near,.72,.88*near,.84,.979*near,.92,.995*near,1,near
      ]);
      const up=combine(ground,combine(line,side,az),d/R);
      const ceiling=clamp(high,.04*R,.14*R);
      const climb=curve(t,[
        0,0,.15,72,.22,189,.28,.0014*R,.35,.0053*R,
        .48,.028*R,.60,.028*R+.58*(ceiling-.028*R),
        .73,ceiling-.002*R,.84,ceiling,1,ceiling
      ])/ceiling;
      const alt=mix(low,Math.min(high,ceiling),climb)+Math.max(0,high-ceiling)*orbitLeg;
      // Keep the rail clear of ridges, including free-flight departures.
      const floor=alt<2200?(window.TributeSurface?.height(system,up)||0)+55:0;
      const height=Math.max(floor,alt);
      const eye=add(center,mul(up,R+height));
      avoidField(p,t,eye);
      return {eye,up,height,az};
    }

    function pose(u) {
      const p=path,t=p.down?1-u:u,{end,aim,radial}=destination(p);
      const shot=position(p,t,end);
      const local=frame(shot.up,shot.height/p.R);
      let yaw=p.baseYaw+shot.az+(p.down?PI:0);
      let pitch=p.down?
        curve(t,[0,-.085,.18,-.16,.34,-.37,.55,-.78,.8,-.71,1,-.52]):
        curve(t,[0,-.135,.14,-.08,.25,.055,.35,.28,.42,.22,.56,-.16,.72,-.28,1,-.1]);
      if(radial) {
        const pull=smooth(.54,.94,t);
        yaw=pan(yaw,Math.atan2(-radial[2],-radial[0]),pull);
        pitch=curve(t,[0,-.135,.14,-.08,.25,.055,.35,.28,.42,.22,
          .56,-.16,.72,-1.05,.96,-Math.asin(radial[1]),1,-Math.asin(radial[1])]);
      } else if(aim) {
        const target=local(sub(aim,shot.eye),true),lock=smooth(.54,.75,t);
        yaw=pan(yaw,Math.atan2(target[2],target[0]),lock);
        pitch=mix(pitch,Math.atan2(target[1],Math.hypot(target[0],target[2])),lock);
      }
      if(p.nearby) {
        yaw=pan(p.yaw,p.baseYaw+.14,smooth(0,1,u));
        pitch=mix(p.pitch,-.085,smooth(0,1,u));
      } else if(p.down||p.resume) {
        const blend=smooth(0,p.down ? .27 : .14,u);
        yaw+=turn(p.yaw-yaw)*(1-blend);
        pitch=mix(p.pitch,pitch,blend);
      }
      [cam.ex,cam.ey,cam.ez]=shot.eye;
      cam.yaw=yaw;cam.pitch=pitch;
      const forward=local(combine([Math.cos(yaw),0,Math.sin(yaw)],Y,pitch));
      const right=local([-Math.sin(yaw),0,Math.cos(yaw)]);
      const up=cross(right,forward);
      escort=p.nearby?null:wingman(shot.eye,forward,right,up,u,p.down);
    }

    // The fighter pitches up ahead of its chase camera, then breaks away
    // across the frame. Nothing is inserted into the simulation or replay.
    function wingman(e,f,r,v,u,down) {
      const arrival=down?smooth(.025,.2,u):1;
      const exit=smooth(down ? .78 : .74,down ? .965 : .93,u);
      if(arrival===0||exit===1)return null;
      // The game fixes vertical FOV. In portrait the lateral room for the
      // fighter's 13 m wingspan shrinks, especially when banking.
      const ar=aspect(),portrait=smooth(.9,.48,ar);
      const lead=Math.max(43+6*Math.cos(8*u)+11*portrait,22/ar)+70*exit;
      const room=Math.max(0,(lead-7.5)*Math.tan(.44)*ar-7);
      const drift=(-4+5*Math.sin(9*u))*clamp(room/9);
      const lateral=drift+lead*Math.min(1,ar)*(1.45*exit-1.5*(1-arrival));
      const rise=-6-1.6*Math.sin(14*u)+lead*(.39*exit+.23*(1-arrival));
      const position=add(e,add(mul(f,lead),add(mul(r,lateral),mul(v,rise))));
      const heading=.055*Math.cos(9*u)+.66*(exit+1-arrival);
      const pitch=(down?-.10:.12)+.27*exit;
      const forward=combine(combine(f,r,heading),v,pitch);
      const lateralAxis=combine(r,f,-heading);
      const bank=.22*Math.sin(12*u)+.87*(exit+1-arrival);
      const right=combine(lateralAxis,cross(lateralAxis,forward),-bank);
      return {position,forward,right,up:cross(right,forward),
        thrust:down ? .3+.6*exit : .45+.5*smooth(.12,.34,u)};
    }

    function cancel(){path=escort=null;speed=0;}
    function seek(u) {
      if(!path||!Number.isFinite(u))return false;
      progress=clamp(u);
      pose(progress);
      return true;
    }
    function update(dt) {
      if(!path)return false;
      if(cosmos.site!==path.site){cancel();return false;}
      const old=eye(),kind=path.kind;
      seek(progress+Math.max(0,dt)/path.duration);
      speed=dt>0?len(sub(eye(),old))/dt:0;
      if(progress===1){cancel();host.done?.(kind);}
      return true;
    }
    return {start,update,cancel,seek,
      get active(){return !!path;}, get kind(){return path?.kind;},
      get duration(){return path?.duration||0;}, get progress(){return progress;},
      get speed(){return speed;}, get escort(){return escort;}
    };
  }
  return {create};
})();
