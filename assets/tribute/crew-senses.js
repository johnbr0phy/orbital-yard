// Read the same view as mat() at the interior's 15 Hz cadence. Each shot
// owns its previous result. No observer state is stored on a ship or effect.
(function(root){
  'use strict';
  const slope=Math.tan(.44), white=[1,1,1], warm=[1,.51,.19];
  const colors={
    2:warm,3:warm,4:[.35,.82,1],5:[1,.68,.12],6:[.12,.92,.72],
    7:[.32,1,.28],8:[1,.22,.08],9:[.55,.82,1],10:[1,.27,.07],
    11:[.16,.48,1],12:[.59,.21,.83],13:[.18,.91,.23],14:[.28,.62,.9],
    16:[1,.43,.09],17:[1,.72,.4],18:warm,30:[1,.93,.82],35:[.45,.75,1]
  };
  const glints=[warm,[.2,.73,1],[1,.21,.055],[1,.66,.08]];
  const dot=(v,x,y,z)=>v[0]*x+v[1]*y+v[2]*z;
  const unit=x=>Math.min(1,Math.max(0,x));
  const mix=(a,b,t)=>a+(b-a)*t;
  function beamLife(b){
    return b.life||(b.coherent?.5:b.ion?(b.fo?2.15:1.55):b.fo?(b.arc?1.4:1.8):
      b.rail?.38:b.arc?.22:b.stun?.45:b.phaser?.5:b.cut?.55:b.turbo?.38:b.pulse?.18:b.heavy?.62:.16);
  }

  // Clip a beam in camera space, including the near plane. Both endpoints
  // can be outside the frame. Return the midpoint of the *projected* span.
  function beamPoint(ax,ay,az,bx,by,bz){
    let lo=0,hi=1;
    for(let i=0;i<5;i++){
      const a=az+(i===0?-.6:i===1?ax:i===2?-ax:i===3?ay:-ay);
      const b=bz+(i===0?-.6:i===1?bx:i===2?-bx:i===3?by:-by);
      if(a<0&&b<0)return -1;
      if(a<0)lo=Math.max(lo,a/(a-b));
      if(b<0)hi=Math.min(hi,a/(a-b));
      if(hi<=lo)return -1;
    }
    const left=mix(az,bz,lo),right=mix(az,bz,hi);
    return (lo*right+hi*left)/(left+right);
  }

  function sample({now,subject,cam,basis,aspect=1,warT0=-Infinity,ships,flashes,beams,tracers,
                   races,beamColors,flashPosition,previous}={}){
    const result={light:null,attention:null};
    if(!subject||subject.dead||subject.cloaked||!cam||!basis?.[2]||!(aspect>0)||!Number.isFinite(now))return result;
    // Object.assign(state,result) transfers only the two public channels.
    Object.defineProperty(result,'at',{value:now});
    Object.defineProperty(result,'subjectId',{value:subject.id});
    const dt=now-previous?.at;
    if(!(dt>=0&&dt<1)||previous.subjectId!==subject.id)previous=null;
    const f=basis[0],r=basis[1],u=basis[2],sx=slope*aspect;
    const range=Math.max(2200,Math.min(9000,(subject.slen||20)*4));
    let gx=0,gy=0,strength=0;
    // Stratify very large fleets so both sides have a chance to be seen.
    const n=ships?.length||0,count=Math.min(n,768);
    for(let i=0;i<count;i++){
      const s=ships[Math.floor(i*n/count)];
      if(!s||s===subject||s.id===subject.id||!s.vao||!s.arr||s.dead||s.grace||
         s.cloaked||s.cloakAmt>.05||s.reliefPending)continue;
      const age=now-warT0-(s.delay||0);
      if(age<0)continue;
      const slide=age<2?320*Math.exp(-age*3.4):0;
      const x=s.x-cam.ex-(slide&&slide*Math.cos(s.yaw||0)),y=s.y-cam.ey,z=s.z-cam.ez-(slide&&slide*Math.sin(s.yaw||0));
      const d=dot(f,x,y,z);
      if(!(d>=.6&&d<range))continue;
      const px=dot(r,x,y,z)/(d*sx),py=dot(u,x,y,z)/(d*slope);
      if(!(Math.abs(px)<=1&&Math.abs(py)<=1))continue;
      const distance=Math.sqrt(x*x+y*y+z*z);
      const size=Math.min(1200,120+6*(s.slen||20));
      const score=(1-distance/range)*size/(size+distance)*(s.side===subject.side?.72:1)*(s.id===subject.mark?1.25:1);
      if(score>strength){strength=score;gx=px;gy=py;}
    }
    if(strength>0){
      const old=previous?.attention,t=old?1-Math.exp(-dt*8):1;
      result.attention={x:old?mix(old.x,gx,t):gx,y:old?mix(old.y,gy,t):gy,
        strength:old?mix(old.strength,unit(strength),t):unit(strength)};
    }

    let lx=0,ly=0,power=.012,color=null;
    function offer(x,y,z,radius,gain,hue){
      const d=dot(f,x,y,z);
      if(!(d>=.6&&radius>0&&gain>power))return;
      const px=dot(r,x,y,z)/(d*sx),py=dot(u,x,y,z)/(d*slope);
      if(!(Math.abs(px)<=1&&Math.abs(py)<=1))return;
      const score=gain*radius/(radius+Math.max(12,Math.sqrt(x*x+y*y+z*z)));
      if(score>power){power=score;lx=px;ly=py;color=hue||white;}
    }
    // Only short-lived luminous events. Ignore engine sprites, jump gates,
    // future chain reactions, tactical markers and non-luminous fragments.
    for(let i=Math.min(flashes?.length||0,320)-1;i>=0;i--){
      const q=flashes[i];
      if(!q||q.dead||q.pending||!(q.size>0))continue;
      const c=q.c,hue=c<2?beamColors?.[c]||white:c===18?glints[q.seed]||warm:colors[c];
      if(!hue)continue;
      const age=now-q.t0,life=c===18?.2:c===17?.075:c===16?1.05:c===35?.55:c===30?.7:c>=10?1.35:c>=3?2.15:c===2?1.25:.8;
      if(!(age>=0&&age<life))continue;
      const gain=(1-age/life)**(c<2?5:3);
      if(gain<=power)continue;
      const p=q.hull!=null&&q.local&&flashPosition?flashPosition(q,now,ships):null;
      offer((p?p[0]:q.x+(q.vx||0)*age)-cam.ex,(p?p[1]:q.y+(q.vy||0)*age)-cam.ey,
        (p?p[2]:q.z+(q.vz||0)*age)-cam.ez,q.size*9,gain,hue);
    }
    for(let i=beams?.length||0,end=Math.max(0,i-512);i>end;){
      const b=beams[--i];
      if(!b?.a||!b.b||b.spark||b.ejecta||b.dead||b.pending)continue;
      const age=now-b.t0,life=beamLife(b);
      if(!(age>=0&&age<life))continue;
      const x=b.a[0]-cam.ex,y=b.a[1]-cam.ey,z=b.a[2]-cam.ez;
      const X=b.b[0]-cam.ex,Y=b.b[1]-cam.ey,Z=b.b[2]-cam.ez;
      if(x===X&&y===Y&&z===Z)continue;
      const k=beamPoint(dot(r,x,y,z)/sx,dot(u,x,y,z)/slope,dot(f,x,y,z),
                        dot(r,X,Y,Z)/sx,dot(u,X,Y,Z)/slope,dot(f,X,Y,Z));
      if(!(k>=0))continue;
      const fleet=races?.[b.race],hue=b.col||(b.rail?white:b.ion||b.stun?fleet?.ion:fleet?.beam);
      const width=b.wid||(b.ion?36:b.heavy||b.turbo||b.cut?8:2);
      offer(mix(x,X,k),mix(y,Y,k),mix(z,Z,k),width*38,b.coherent?.82:.9*(1-age/life),hue);
    }
    for(let i=tracers?.length||0,end=Math.max(0,i-384);i>end;){
      const tr=tracers[--i];
      if(!tr||tr.pending||tr.dead||!(now>=tr.t0&&now-tr.t0<(tr.life||1.4)))continue;
      offer(tr.x-cam.ex,tr.y-cam.ey,tr.z-cam.ez,(tr.width||1)*20,tr.energy?.65:.35,tr.col||races?.[tr.race]?.beam);
    }
    if(color){
      const old=previous?.light,t=old?1-Math.exp(-dt*(power>old.power?30:13)):1;
      const rgb=[0,0,0];
      for(let i=0;i<3;i++){
        const v=unit(color[i]||0);
        rgb[i]=old?mix(old.color[i],v,t):v;
      }
      result.light={x:old?mix(old.x,lx,t):lx,y:old?mix(old.y,ly,t):ly,
        power:old?mix(old.power,power,t):power,color:rgb};
    }
    return result;
  }
  const api={sample};
  if(typeof module!=='undefined'&&module.exports)module.exports=api;
  else root.CrewSenses=api;
})(globalThis);
