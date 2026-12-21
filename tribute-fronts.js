/* Satellite engagements use a separate combat clock and a much cheaper
   targeting model than the main battle. Their positions stay anchored to
   the planet even if the camera is visiting the opposite hemisphere. */
window.TributeFronts=(()=>{
  "use strict";
  const U=window.ArmadaUniverse;
  const {add,sub,norm,len,cross,mul,dot}=U.v;
  const TAU=Math.PI*2,clamp=x=>Math.max(0,Math.min(1,x));
  const mix=(a,b,t)=>add(mul(a,1-t),mul(b,t));
  const plane=(a,n)=>sub(a,mul(n,dot(a,n)));
  const rotate=(a,b,t)=>add(mul(a,Math.cos(t)),mul(b,Math.sin(t)));
  const hot=[[5,.15,.026],[.12,1.92,4.8]],white=[[6,1.9,.46],[.9,3.3,6]];
  const metal=[[.105,.108,.145],[.38,.46,.63]];

  function sector(name,pos,center,span,rng) {
    const up=norm(sub(pos,center)),[a,b]=U.tangent(up);
    const along=rotate(a,b,rng()*TAU),across=cross(along,up),ships=[];
    const count=14+Math.floor(rng()*9);
    for(let side=0;side<2;side++)for(let i=0;i<count;i++){
      const type=i===0?2:i<5?1:0;
      const phase=rng()*TAU;
      const length=[34,147,623][type]*(.72+.56*rng())*span;
      const hp=[3,9,36][type];
      ships.push({side,type,phase,hp,maxHP:hp,length,sign:side===0?1:-1,
        offset:850*(rng()-.5),lane:3000*(rng()-.5),tilt:rng()*TAU,
        speed:[.24,.076,.021][type]*(.77+.42*rng()),
        fire:rng()*1.4,returnAt:0});
    }
    return {name,pos,up,along,across,span,ships,count,rng,bursts:[],losses:[0,0]};
  }
  function deployments(view) {
    const {system,center}=view,R=system.R;
    const random=U.random(0x5ac1ff^view.seed^Math.floor(system.seed*1e7));
    const sectors=[];
    const deploy=(name,n,h,scale)=>sectors.push(sector(name,add(center,mul(n,R+h)),center,scale,random));
    // The corridor from the launch port to the main fleet crosses a
    // low interception line, a second picket, then the high blockade.
    const pole=[0,1,0],coast=TributeSurface.landing(system);
    const tangent=plane(coast,pole),distance=len(tangent);
    const back=distance<1e-7?[1,0,0]:norm(tangent),lateral=cross(back,pole);
    const local=(name,arc,side,height,scale)=>{
      const radial=norm(add(rotate(pole,back,arc),mul(lateral,side/R)));
      deploy(name,radial,height,scale);
    };
    const route=Math.min(.24,Math.acos(Math.max(-1,Math.min(1,coast[1]))));
    const port=Math.atan2(distance,coast[1]);
    const h0=Math.min(.053*R,len(center)-R);
    const size=Math.min(1.5,Math.max(.75,R/860000));
    const level=t=>Math.max(5100,t*h0);
    local("Lower picket",port-.2*route-.009,-3100*size,level(.24),.84*size);
    local("Interceptor line",port-.24*route-.016,4600*size,level(.39),1.24*size);
    local("High blockade",port-.32*route-.011,-3700*size,level(.54),1.06*size);
    local("Supply convoy",port-.49*route-.009,5600*size,level(.69),1.44*size);
    local("Inner screen",port-.53*route-.014,-6100*size,level(.83),1.12*size);
    local("Starward flank",-.021,12900,level(.94),1.4);
    local("Far flank",-.036,-14800,level(1.08),1.5);
    local("Reserve fleet",-.052,1700,level(1.12),1.7);
    // Multiple simultaneous engagements, including named population
    // centres and a staggered lattice of front lines in both hemispheres.
    for(const city of system.cities.slice(1))deploy(city.name,city.dir,R*(.054+random()*.025),1.5+random());
    for(let i=0;i<12;i++){
      const y=1-(2*i+1)/12,az=i*2.399963,s=Math.sqrt(1-y*y);
      deploy((y>0?"Northern":"Southern")+" patrol "+(i%6+1),
        [Math.cos(az)*s,y,Math.sin(az)*s],R*(.06+random()*.06),1.9+random());
    }
    return sectors;
  }

  // Patrols cross on distinct elliptical runs. Their derivatives supply the
  // ship axes and bank. Cruisers hold the flanks while fighters sweep through.
  function pose(q,s,time) {
    const a=s.phase+time*s.speed,sa=Math.sin(a),ca=Math.cos(a);
    const x=s.sign*([1870,870,410][s.type]*sa-[0,770,1670][s.type]);
    const y=s.offset+310*Math.sin(2*a+s.tilt),z=s.lane+720*ca;
    return add(q.pos,mul(add(mul(q.along,x),add(mul(q.up,y),mul(q.across,z))),q.span));
  }
  function engage(q,t){
    let i=0;
    for(const b of q.bursts){
      if(!b.resolved&&t>=b.end){
        b.resolved=true;
        const s=b.target;
        if(b.hit&&s.hp>0){
          s.hp=Math.max(0,s.hp-b.power);
          if(s.hp===0){
            q.losses[s.side]++;
            b.kill=true;
            s.returnAt=t+5+q.rng()*7;
          }
        }
      }
      if(t<b.end+(b.kill?2.4:.55))q.bursts[i++]=b;
    }
    q.bursts.length=i;
    for(const s of q.ships){
      if(s.hp<=0){
        if(t<s.returnAt)continue;
        s.hp=s.maxHP;
        s.fire=t+.4;
      }
      if(t<s.fire)continue;
      s.fire=t+(.72+q.rng()*2.2)/(1+s.type*.42);
      const base=(1-s.side)*q.count;
      let target=null,best=Infinity;
      const from=pose(q,s,t);
      for(let n=0;n<3;n++){
        const candidate=q.ships[base+Math.floor(q.rng()*q.count)];
        if(!candidate.hp)continue;
        const d=len(sub(pose(q,candidate,t),from));
        if(d<best){target=candidate;best=d;}
      }
      if(!target)continue;
      const end=t+.14+best/(5400*q.span);
      const to=pose(q,target,end),hit=q.rng()<.31+target.type*.18;
      if(!hit){
        const miss=mul(q.up,(q.rng()>.5?1:-1)*(target.length*.45+80*q.span));
        for(let j=0;j<3;j++)to[j]+=miss[j];
      }
      q.bursts.push({from,to,side:s.side,target,end,start:t,hit,power:s.type===2?2:1});
    }
  }

  function create(gl,compile) {
    const patrol=TributePatrol.create(gl,compile);
    let sectors=[],tick=0,drawn=0,visible=0,lastSound=-1;
    function reset(){sectors=[];tick=0;drawn=visible=0;lastSound=-1;}
    function draw(batch,view){
      if(!sectors.length)sectors=deployments(view);
      const {warTime:t,eye,forward,vp,center,system}=view;
      // Run off-camera battles too. Coarse combat ticks keep CPU work
      // independent of screen refresh. Long absences skip obsolete volleys.
      const target=Math.floor(t*6);
      if(target-tick>30)tick=target-30;
      for(;tick<=target;tick++)for(const q of sectors)engage(q,tick/6);
      const height=gl.drawingBufferHeight,low=view.quality==="low";
      const radial=sub(eye,center),R=system.R;
      // Throttle the additional positional voices and never replay old
      // shots when returning to a front after a long flight.
      const audible=view.audio&&t>lastSound;
      let shot,loss;
      const horizon=Math.sqrt(Math.max(0,dot(radial,radial)-R*R));
      const proj=(v,i)=>vp[i]*v[0]+vp[i+4]*v[1]+vp[i+8]*v[2];
      const onScreen=(v,r,d)=>d>-r&&Math.abs(proj(v,0))<d+3*r&&Math.abs(proj(v,1))<d+3*r;
      patrol.begin();drawn=visible=0;
      for(const q of sectors) {
        const rel=sub(q.pos,eye),depth=dot(rel,forward),range=len(rel),radius=q.span*3600;
        if(!onScreen(rel,radius,depth))continue;
        const altitude=len(sub(q.pos,center))-R;
        const limb=horizon+Math.sqrt(altitude*(2*R+altitude));
        if(range>limb+radius)continue;
        const overview=range>q.span*150000;
        const far=clamp((range/q.span-13000)/55000);
        const lift=1-.67*far;
        if(audible&&range<12000*q.span)for(const b of q.bursts){
          if(b.start>lastSound&&t-b.start<.19&&(!shot||b.power>shot.power))shot=b;
          if(b.kill&&b.end>lastSound&&t-b.end<.25)loss=b;
        }
        const px=Math.max(.01,depth*.942/height);
        const glow=(p,w,rgb,opacity)=>batch.add(p,[w,0,0],[0,w,0],[0,0,w],rgb,opacity);
        visible++;
        for(const s of q.ships){
          if(!s.hp||(overview&&s.type<2))continue;
          const p=pose(q,s,t),v=sub(p,eye),z=dot(v,forward);
          if(!onScreen(v,s.length,z))continue;
          const pixel=Math.max(.01,z*.942/height),apparent=s.length/pixel;
          const weight=clamp(apparent*.62+.18)*lift;
          const a=s.phase+t*s.speed;
          const f=norm(add(mul(q.along,s.sign*[1870,870,410][s.type]*Math.cos(a)),
            add(mul(q.up,620*Math.cos(2*a+s.tilt)),mul(q.across,-720*Math.sin(a)))));
          const flat=norm(cross(f,q.up)),right=rotate(flat,cross(flat,f),Math.sin(a)*.53/(1+s.type));
          const up=cross(right,f),L=s.length;
          // At a few pixels use an elongated fuselage, wing and drive splats.
          // The renderer switches to a solid detailed model for close passes.
          if(apparent>(low?12:8))patrol.add(s.side,s.type,p,f,up,right,L);
          else if(!overview){
            const w=Math.max(pixel*.47,L*.096),k=Math.max(L*.29,pixel*.85);
            batch.add(p,mul(f,k),mul(up,w),mul(right,w*1.38),metal[s.side],.98*weight);
            if(apparent>2)batch.add(add(p,mul(f,-.15*L)),mul(f,w),mul(up,w*.68),
              mul(right,k*.96),metal[s.side],.85);
          }
          const drive=add(p,mul(f,-.51*L)),w=Math.max(.65*pixel,.054*L);
          batch.add(drive,mul(f,w*2.1),mul(up,w),mul(right,w),hot[s.side],overview?.19:.79*weight);
          if(apparent>4)glow(drive,w*2.1,hot[s.side],.25);
          if(s.returnAt>0&&t-s.returnAt<.75)glow(p,L*.66,white[s.side],.68*(1-(t-s.returnAt)/.75));
          drawn++;
        }
        for(const b of q.bursts){
          const u=(t-b.start)/(b.end-b.start),age=t-b.end;
          if(u<1&&!overview){
            const delta=sub(b.to,b.from),w=Math.max(q.span*1.45,px*.49);
            const p=mix(b.from,b.to,u);
            const length=mul(delta,b.power>1?.109:.046);
            batch.add(p,length,mul(q.up,w),mul(q.across,w),white[b.side],.99*lift);
            if(!low)batch.add(p,length,mul(q.along,2.4*w),mul(q.up,2.4*w),hot[b.side],.37*lift);
            if(u<.16)glow(b.from,w*4,white[b.side],.67*(1-u/.16));
          }else if(age>=0&&b.hit&&(!overview||b.kill||age<.07)){
            const k=clamp(1-age/(b.kill?2.4:.42));
            const w=Math.max(px*.7,q.span*(b.kill?68:15))*(1.5-k*.62);
            glow(b.to,w,b.kill?[6,1.15,.16]:white[b.side],k*.93*lift);
            if(!overview&&k>.18)glow(b.to,w*2.3,b.kill?[2.6,.31,.035]:hot[b.side],k*.36*lift);
            if(b.kill&&!overview&&!view.reduced){
              for(let j=0;j<8;j++){
                const ray=rotate(q.across,rotate(q.along,q.up,j),j*2.4);
                const p=add(b.to,mul(ray,w*(1-k)*4));
                batch.add(p,mul(ray,.31*w),mul(q.up,.1*w),mul(q.across,.1*w),[4,1,.14],k);
              }
            }
          }
        }
      }
      patrol.draw(view);
      if(shot)view.audio.weapon?.(shot.power>1?"rail":"laser",...shot.from,.62);
      if(loss)view.audio.explosion?.(loss.target.type,...loss.to);
      lastSound=t;
    }
    return {draw,reset,get sectors(){return sectors;},get visible(){return visible;},get drawn(){return drawn;}};
  }
  return {create};
})();
