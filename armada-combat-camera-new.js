/* A small camera mount with inertia. Observes combat; never changes a ship or
   consumes simulation randomness. Sound may be muted without changing it. */
(function(root){
  'use strict';
  const clamp=(x,lo,hi)=>Math.max(lo,Math.min(hi,x));
  const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  function create(){
    let yaw=0,pitch=0,yv=0,pv=0,clock=0,lastPass=-10,epoch=null,eyePrev=null,mounted=null;
    let passes=0,near=new Map();
    function reset(){yaw=pitch=yv=pv=0;eyePrev=mounted=null;near.clear();lastPass=clock-10;}
    function impulse(y,p){yv=clamp(yv+y,-.36,.36);pv=clamp(pv+p,-.30,.30);}
    function impact(position,radius,eye,right,up){
      const rel=position.map((v,i)=>v-eye[i]),distance=Math.hypot(...rel);
      const amount=Math.min(.026,Math.max(0,radius)/Math.max(40,distance)*.05);
      if(amount<.0004)return;
      const side=dot(rel,right)/Math.max(1,distance),height=dot(rel,up)/Math.max(1,distance);
      impulse(amount*17*(Math.abs(side)>.12?-side:.35),amount*14*(Math.abs(height)>.12?-height:.55));
    }
    // Exact damped-spring integration keeps the same response at 30 or 120 Hz.
    function spring(x,v,target,dt){
      const omega=21,damping=.68,wd=omega*Math.sqrt(1-damping*damping),decay=Math.exp(-damping*omega*dt);
      const c=Math.cos(wd*dt),s=Math.sin(wd*dt),offset=x-target;
      return [target+decay*(offset*c+(v+damping*omega*offset)*s/wd),
        decay*(v*c-(damping*omega*v+omega*omega*offset)*s/wd)];
    }
    function step(dt,view,ships,options={}){
      clock+=Math.max(0,Math.min(.2,dt||0));
      const eye=view.eye,forward=view.forward,right=view.right,up=view.up;
      if(options.enabled===false||!(dt>0&&dt<=.2)){reset();epoch=options.epoch;return {yaw:0,pitch:0};}
      const changed=epoch!==options.epoch;
      const cut=eyePrev&&Math.hypot(eye[0]-eyePrev[0],eye[1]-eyePrev[1],eye[2]-eyePrev[2])>Math.max(140,1800*dt);
      if(changed||cut)reset();
      epoch=options.epoch;eyePrev=eye.slice();
      const velocity=options.velocity||((s)=>[s.vx||0,s.vy||0,s.vz||0]);
      let targetYaw=0,targetPitch=0;
      const subject=options.mounted;
      if(subject&&!subject.dead){
        const vel=velocity(subject);
        if(mounted?.ship===subject){
          const accel=vel.map((v,i)=>(v-mounted.velocity[i])/dt);
          targetYaw=clamp(-dot(accel,right)*.000025,-.006,.006);
          targetPitch=clamp(-dot(accel,forward)*.00004,-.009,.009);
        }
        mounted={ship:subject,velocity:vel.slice()};
      }else mounted=null;
      // Only actual near crossings can kick the lens. A pan across parked
      // ships, a camera cut, a hovering escort and a distant battle cannot.
      for(const s of ships){
        if(s.dead||s.arr===false||s.reliefPending||s.grace||s===subject)continue;
        const rx=s.x-eye[0],ry=s.y-eye[1],rz=s.z-eye[2],range=clamp((s.slen||20)*1.15,28,210);
        if(rx*rx+ry*ry+rz*rz>(range+500)*(range+500)){near.delete(s);continue;}
        const prev=near.get(s);
        if(!prev){if(near.size<128)near.set(s,{x:rx,y:ry,z:rz,at:clock,pass:-10});continue;}
        const dx=rx-prev.x,dy=ry-prev.y,dz=rz-prev.z,dd=dx*dx+dy*dy+dz*dz;
        const span=clock-prev.at,along=prev.x*dx+prev.y*dy+prev.z*dz;
        if(!cut&&span>0&&span<=.2&&dd>0&&clock-prev.pass>6&&clock-lastPass>.4){
          const fraction=-along/dd,speed=Math.sqrt(dd)/span,vel=velocity(s),ownSpeed=Math.hypot(...vel);
          if(fraction>=0&&fraction<=1&&speed>100&&speed<3500&&ownSpeed>65){
            const closest=[prev.x+dx*fraction,prev.y+dy*fraction,prev.z+dz*fraction],miss=Math.hypot(...closest);
            if(miss<range){
              const amount=.11*Math.pow(1-miss/range,1.4)*clamp(speed/500,.18,1.4);
              const side=dot(closest,right),height=dot(closest,up),sign=side===0?((s.id||0)%2?1:-1):Math.sign(side);
              impulse(-sign*amount,amount*(Math.abs(height)>1?-Math.sign(height)*.55:.35));
              prev.pass=lastPass=clock;passes++;
            }
          }
        }
        prev.x=rx;prev.y=ry;prev.z=rz;prev.at=clock;
      }
      for(const [s,previous] of near)if(s.dead||clock-previous.at>.3)near.delete(s);
      [yaw,yv]=spring(yaw,yv,targetYaw,dt);[pitch,pv]=spring(pitch,pv,targetPitch,dt);
      yaw=clamp(yaw,-.018,.018);pitch=clamp(pitch,-.015,.015);
      return {yaw,pitch};
    }
    return {step,impact,reset,snapshot:()=>({yaw,pitch,yv,pv,passes,tracked:near.size})};
  }
  const api={create};if(typeof module==='object'&&module.exports)module.exports=api;else root.ArmadaCombatCamera=api;
})(typeof globalThis!=='undefined'?globalThis:this);
