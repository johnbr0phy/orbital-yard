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

    // Size the approach from the core of each fleet. Give the two sides
    // equal weight, excluding giants and stragglers from the camera fit.
    function fleetPlan(sun) {
      const wings=[[],[]];
      const signX=sun[0]>0?-1:1,signZ=sun[2]>0?1:-1;
      let keel=0,beam=0;
      for(const s of host.ships()) {
        if(!s.vao||s.dead||s.reliefPending||s.cloaked||
           !Number.isFinite(s.x+s.y+s.z))continue;
        if(s.slen>5000) {
          if(signX*s.x>0) {
            keel=Math.max(keel,-s.y+(s.exY||s.slen*.1));
            beam=Math.max(beam,signZ*s.z+(s.exZ||s.slen*.15));
          }
          continue;
        }
        wings[s.side]?.push(s);
      }
      if(wings.some(w=>w.length<3))return null;
      const center=[],radii=[];
      for(const axis of ["x","y","z"]) {
        const spans=wings.map(w=>{
          const q=w.map(s=>s[axis]).sort((a,b)=>a-b);
          const lo=q[Math.floor(q.length*.08)],hi=q[Math.floor(q.length*.92)];
          return [(lo+hi)/2,(hi-lo)/2];
        });
        center.push((spans[0][0]+spans[1][0])/2);
        radii.push((spans[0][1]+spans[1][1]+Math.abs(spans[0][0]-spans[1][0]))/2);
      }
      // Shoot along the opposing lines on desktop, sweeping around to
      // show the narrow axis of the formation on a portrait display.
      const ar=aspect(),portrait=smooth(1.12,.52,ar);
      const [width,height,depth]=radii;
      const tx=Math.tan(.44)*Math.max(.32,ar);
      const wide=Math.max(depth/tx,height/.47,width*1.35);
      const tall=Math.max(width/tx,height/.47,depth*1.45);
      const distance=clamp(mix(wide,tall,portrait)*1.14,2600,16000);
      const angle=mix(clamp(1.03-Math.abs(Math.asin(sun[2])),.28,.95),1.42,portrait);
      return {center,distance,angle,signX,signZ,keel,beam};
    }

    // A flight path through moving cruisers needs more precision than a
    // collision sphere around the long axis. Check the nearest point of
    // the oriented hull box and keep the camera outside its safety margin.
    function avoidHulls(e) {
      for(const s of host.ships()) {
        if(!s.vao||s.dead||s.reliefPending||s.arr===false)continue;
        const length=s.slen||20;
        const dx=e[0]-s.x,dy=e[1]-s.y,dz=e[2]-s.z;
        const bound=Math.max(length,s.meta?.beam||0,s.meta?.height||0)+420;
        if(dx*dx+dy*dy+dz*dz>bound*bound)continue;
        const axes=host.axes?.(s)||[[1,0,0],Y,[0,0,1]];
        const ext=[s.exL||length*.5,s.exY||length*.18,s.exZ||length*.3];
        const rel=[dx,dy,dz],margin=clamp(length*.18,32,380);
        const q=axes.map(axis=>dot(axis,rel));
        const gap=q.map((v,i)=>v-clamp(v,-ext[i],ext[i]));
        const d=len(gap);
        if(d>margin*2)continue;
        if(d<.01) {
          let k=0;
          for(let i=1;i<3;i++)if(ext[i]-Math.abs(q[i])<ext[k]-Math.abs(q[k]))k=i;
          const slide=(q[k]<0?-1:1)*(ext[k]+margin)-q[k];
          for(let i=0;i<3;i++)e[i]+=axes[k][i]*slide;
        } else {
          const shift=(2*margin-d)**2/(4*margin*d);
          for(let i=0;i<3;i++)for(let j=0;j<3;j++)e[j]+=axes[i][j]*gap[i]*shift;
        }
      }
    }

    // Bank around the approaching edge of the capital line, then stay on
    // the exchange for the last five seconds as the lens climbs past it.
    function approach(p,shot,seconds) {
      if(!p.plan && seconds>=9)p.plan=fleetPlan(p.sun)||p.fleet;
      const plan=p.plan||p.fleet;
      const {center,distance:d,angle,signX,signZ,beam,keel}=plan;
      const clearSun=clamp(.98-Math.abs(Math.asin(p.sun[2])),.5,.95);
      const bank=curve(seconds,[0,0,10,0,12,.23,14,Math.max(.54,clearSun*.82),
        16,Math.max(clearSun,angle*.6),18,angle,21,angle+.19]);
      const range=curve(seconds,[0,21000,10,16000,12,11200,14,7900,16,5900,18,4350,21,3280]);
      const zoom=mix(1,d/4300,smooth(11,17,seconds));
      const height=curve(seconds,[0,-15500,10,-11100,12,-7200,14,-3400,16,-1250,18,-480,21,840]);
      const goal=add(center,[signX*range*zoom*Math.cos(bank),height*zoom,signZ*range*zoom*Math.sin(bank)]);
      // The longest ships span much of an approach. Bank below their
      // keels, then round the outer wing before climbing above the deck.
      const pass=smooth(10,12.4,seconds)*smooth(16,13,seconds);
      goal[1]-=pass*clamp(keel-5400,0,6000);
      goal[2]+=pass*signZ*clamp((beam-2450)*1.65,0,8000);
      const blend=smooth(9,12.5,seconds);
      if(p.ground[1]<.75&&blend>0&&blend<1) {
        // A free pilot can start on the other hemisphere. Follow the
        // sphere around to the battle rather than cutting through it.
        const finish=sub(goal,p.center),n=norm(finish);
        let tangent=norm(planar(n,shot.up));
        if(!len(tangent))tangent=U.tangent(shot.up)[0];
        const arc=Math.acos(clamp(dot(shot.up,n),-1,1));
        shot.eye=add(p.center,mul(combine(shot.up,tangent,arc*blend),
          mix(p.R+shot.height,len(finish),blend)));
      } else {
        for(let i=0;i<3;i++)shot.eye[i]=mix(shot.eye[i],goal[i],blend);
      }
      if(seconds>9) {
        avoidHulls(shot.eye);
        avoidField(p,1,shot.eye);
        const relative=sub(shot.eye,p.center);
        shot.up=norm(relative);
        shot.height=len(relative)-p.R;
      }
      return center;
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
      const fleet=!down&&!remote&&fleetPlan(sun);
      path={
        kind,down,resume,remote,nearby,site:cosmos.site,system,R,sun,center,
        duration:fleet?21:nearby?3:(down?15:17)+(remote?3:0),
        ground,line,side:cross(line,ground),low:resume?h:Math.max(180,minimum+65),
        baseYaw:Math.atan2(localLine[2],localLine[0]),
        startEye:e,yaw:cam.yaw,pitch:cam.pitch,fleet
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
      return {end:p.fleet?[0,0,0]:mul(p.sun,-6500)};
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
      if(!p.fleet)avoidField(p,t,eye);
      return {eye,up,height,az};
    }

    function pose(u) {
      const p=path,seconds=u*p.duration,{end,radial}=destination(p);
      const chase=p.fleet?clamp(seconds/17):u;
      const t=p.down?1-u:chase;
      const shot=position(p,t,end);
      const aim=p.fleet?approach(p,shot,seconds):!p.down&&!p.remote?[0,0,0]:null;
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
        const target=local(sub(aim,shot.eye),true),lock=smooth(.50,.69,t);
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
      escort=p.nearby?null:wingman(shot.eye,forward,right,up,chase,p.down);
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
      get escortProgress(){return path?.fleet?clamp(progress*path.duration/17):progress;},
      get speed(){return speed;}, get escort(){return escort;}
    };
  }
  return {create};
})();
