/* Planet-fixed atmospheric fighter sorties. Every pass, shot and fragment
   is sampled from the war clock so seeking or pausing leaves no stale trails. */
window.TributeRaids=(()=>{
  "use strict";
  const U=window.ArmadaUniverse;
  const {add,sub,mul,cross,norm,len,dot}=U.v;
  const tau=Math.PI*2;
  const wrap=(x,n)=>x-Math.floor(x/n)*n;
  const clamp=(x,l,h)=>Math.min(h,Math.max(l,x));
  const blend=(a,b,t)=>add(a,mul(sub(b,a),t));
  const hot=[8,.44,.058], cold=[.14,3.7,7.5], flare=[11,4.4,.7];
  // Metres east, sunward and above the bay. Low runs use the gap between
  // towers. Other sections climb over the roofs, split and return uprange.
  // Each leader is followed around the circuit by an opposing interceptor.
  const passes=[
    // Seconds per waypoint, pursuit lag, seconds to first hit, course
    [1.18,.78,.28,[[-13,314,204],[-52,17,210],[-96,-350,245],[-183,-681,432],[-534,-746,552],
      [-850,-450,512],[-905,62,386],[-816,591,493],[-582,973,523],[-211,1170,498],[70,980,347],[65,646,232]]],
    [1.33,.71,.64,[[119,313,177],[142,636,219],[174,964,279],[251,1332,398],[483,1701,587],
      [874,1670,584],[1151,1205,515],[1073,764,457],[801,357,393],[614,-61,385],[270,-346,267],[38,-75,167]]],
    [1.48,.82,1.45,[[112,1085,304],[38,685,255],[21,318,253],[63,-9,272],[214,-291,355],
      [685,-459,500],[983,-41,431],[1273,440,402],[1265,1033,476],[932,1534,500],[462,1685,497],[201,1454,401]]],
    [1.22,.63,2.08,[[-24,102,172],[-45,375,173],[33,706,203],[201,1081,246],[202,1506,374],
      [-82,1750,484],[-545,1784,618],[-927,1531,483],[-1070,1018,439],[-688,511,456],[-459,82,387],[-236,-253,258]]],
    [1.36,.73,.48,[[-258,546,302],[148,571,295],[526,552,452],[829,774,498],[902,1220,593],
      [528,1598,536],[36,1734,496],[-483,1570,590],[-901,1255,469],[-1049,841,332],[-765,578,344]]],
    [1.16,.86,1.18,[[826,844,521],[437,774,449],[84,851,304],[-275,984,376],[-694,1116,564],
      [-918,1482,693],[-726,1887,611],[-295,2217,526],[218,2213,485],[628,2036,594],[992,1606,661],[1148,1158,549]]],
    [1.39,.69,2.63,[[889,1832,632],[600,1455,521],[219,1236,398],[-160,1215,424],[-583,1038,557],
      [-810,697,509],[-709,271,401],[-379,-103,475],[97,-106,554],[598,141,537],[1043,609,487],[1258,1130,595],[1214,1651,613]]],
    [1.43,.88,3.31,[[-1132,1756,625],[-681,1802,697],[-153,1791,614],[347,1889,634],[908,2137,761],
      [1325,2097,750],[1597,1651,531],[1505,1052,641],[1088,598,731],[555,303,592],[-42,189,421],[-542,398,404],[-1000,831,563],[-1261,1320,657]]],
    [1.58,.84,.72,[[-128,1869,497],[75,1483,427],[150,1056,366],[196,635,367],[6,228,384],
      [-437,-30,414],[-893,-60,395],[-1248,408,608],[-1290,986,537],[-1143,1615,706],[-742,2038,749]]],
    [1.27,.94,1.79,[[414,3588,1140],[337,3109,958],[133,2646,805],[57,2136,667],[233,1630,674],
      [652,1327,741],[1203,1486,793],[1611,1867,849],[1725,2423,724],[1448,3061,643],[1002,3496,825]]],
    [1.55,.97,1.01,[[465,-1178,429],[597,-689,376],[923,-303,433],[1175,201,584],[982,652,676],
      [422,897,627],[-89,791,481],[-174,251,338],[-342,-264,347],[-397,-792,440],[-249,-1303,587],[206,-1514,562]]],
    [1.33,.82,2.32,[[-552,-803,423],[-806,-417,490],[-682,-16,477],[-395,317,558],[30,546,494],
      [412,494,522],[691,59,418],[863,-413,361],[548,-796,533],[30,-1161,608]]]
  ];

  function spline(a,b,c,d,u){
    return b+.5*u*(c-a+u*(2*a-5*b+4*c-d+u*(3*(b-c)+d-a)));
  }
  function siteFrame(s,city){
    const up=city?city.dir:TributeSurface.landing(s);
    const right=norm(cross(s.sunDir,up)),toward=cross(up,right);
    return {up,right,toward,base:mul(up,s.R)};
  }
  // Pick a firing window on each half circuit. The pilot must be heading
  // straight at a gun and have an unobstructed view over intervening roofs.
  function strafe(s,up,base,guns,at,period){
    const runs=[];
    for(const start of [0,period/2]){
      let best=.74;
      let run;
      for(let q=start;q<start+period/2;q+=.27){
        const p=at(q),f=norm(sub(at(q+.1),p));
        for(const gun of guns){
          const aim=add(gun.pos,mul(up,4*gun.size)),d=sub(aim,p),range=len(d);
          if(range<280||range>1350||dot(d,up)>-65)continue;
          const score=dot(d,f)/range-.00012*Math.abs(670-range);
          if(score<best)continue;
          let clear=true;
          for(let i=1;i<9;i++){
            const a=blend(p,aim,i/9);
            if(dot(a,up)<TributeSurface.height(s,norm(add(base,a)))+2){clear=false;break;}
          }
          if(!clear)continue;
          best=score;
          run={launch:q,aim,travel:range/1100};
        }
      }
      if(run)runs.push(run);
    }
    return runs;
  }
  function plan(s,city){
    const {up,right,toward,base}=siteFrame(s,city);
    const guns=!city&&TributeSurface.batteries?.(s).guns;
    // For named cities, project the skyline into a coarse roof-height map.
    // This also leaves room for unfamiliar tower styles on other worlds.
    let roof,scale=1;
    if(city){
      scale=clamp(city.core/6500,.55,2.4);
      const data=U.skyline(city,s.def.arch,12000), grid=new Map();
      const key=(x,y)=>x+1024*y;
      for(let i=0;i<data.length;i+=9){
        const x=data[i],y=data[i+1],h=data[i+4],r=.53*Math.hypot(data[i+2],data[i+3])+35;
        for(let a=Math.floor((x-r)/128);a<=Math.floor((x+r)/128);a++)
          for(let b=Math.floor((y-r)/128);b<=Math.floor((y+r)/128);b++){
            const k=key(a,b);grid.set(k,Math.max(h,grid.get(k)||0));
          }
      }
      roof=p=>grid.get(key(Math.floor(dot(p,city.e)/128),Math.floor(dot(p,city.n)/128)))||0;
    }
    const tracks=passes.map(([step,lag,hit,course],id)=>{
      // Stagger flights throughout the wider sites on opposite sides of the
      // city. The bay always uses the same canyon and rail on takeoff.
      const span=city?city.core*.53:0;
      const az=id*2.4,dx=span*Math.cos(az),dy=span*Math.sin(az);
      function lateral(q){
        const i=Math.floor(q),u=q-i,n=course.length;
        const a=course[wrap(i-1,n)],b=course[wrap(i,n)],c=course[wrap(i+1,n)],d=course[wrap(i+2,n)];
        const value=j=>spline(a[j],b[j],c[j],d[j],u);
        return [dx+scale*value(0),dy+scale*(value(1)-(city?680:0)),value(2)];
      }
      // Survey the path once, then limit climb and descent rates in both
      // directions around the loop. Smooth the height envelope for banking.
      const samples=20, n=samples*course.length, points=[], heights=[];
      for(let i=0;i<n;i++){
        const [x,y,z]=lateral(i/samples);
        const p=add(mul(right,x),mul(toward,y));
        const floor=city?roof(p):TributeSurface.height(s,norm(add(base,p)));
        points.push(p);
        heights.push(Math.max(z,floor+(floor<136?48:84)));
      }
      const rise=step*154*scale/samples;
      for(let j=0;j<2*n;j++){
        const i=j%n;
        heights[i]=Math.max(heights[i],heights[(i+n-1)%n]-rise);
      }
      for(let j=2*n-1;j>=0;j--){
        const i=j%n;
        heights[i]=Math.max(heights[i],heights[(i+1)%n]-rise);
      }
      for(let i=0;i<n;i++){
        let h=0;
        for(let j=-4;j<=4;j++)h+=heights[wrap(i+j,n)]*(5-Math.abs(j));
        points[i]=add(points[i],mul(up,h/25));
      }
      const rate=samples/(step*Math.sqrt(scale)),period=n/rate;
      function at(t){
        const x=wrap(t*rate,n),i=Math.floor(x),u=x-i;
        const a=points[(i+n-1)%n],b=points[i],c=points[(i+1)%n],d=points[(i+2)%n];
        return [spline(a[0],b[0],c[0],d[0],u),spline(a[1],b[1],c[1],d[1],u),spline(a[2],b[2],c[2],d[2],u)];
      }
      const foe=id!==1&&id%4!==0;
      const runs=foe&&guns?.length?strafe(s,up,base,guns,at,period):[];
      return {id,lag,hit,at,period,foe,runs};
    });
    return {tracks,base,up};
  }

  function create(){
    let site,world,district;
    function draw(batch,view,interceptor){
      const {system:s,eye,center,vp,warTime:t,reduced}=view;
      if(!view.war||!Number.isFinite(t))return;
      const rel=sub(eye,center);
      let city=null,closest=len(sub(rel,mul(TributeSurface.landing(s),s.R)));
      for(const c of s.cities){
        const distance=len(sub(rel,mul(c.dir,s.R)));
        if(distance<closest){city=c;closest=distance;}
      }
      if(closest>(city?city.core+11500:13200))return;
      if(!site||s!==world||city!==district){
        site=plan(s,city);world=s;district=city;
      }
      const {tracks,up,base}=site,origin=add(center,base);
      const low=view.quality==="low",limit=low?9:tracks.length;
      const visible=(p,r)=>{
        const [x,y,z]=sub(p,eye),depth=vp[3]*x+vp[7]*y+vp[11]*z;
        return depth>-r&&depth<10400&&
          Math.abs(vp[0]*x+vp[4]*y+vp[8]*z)<depth+r*3.5&&
          Math.abs(vp[1]*x+vp[5]*y+vp[9]*z)<depth+r*3.5;
      };
      const ball=(p,r,rgb,alpha,seed)=>batch.add(p,[r,0,0],[0,r,0],[0,0,r],rgb,alpha,seed);
      // Stretch each Gaussian along the actual world-space trajectory.
      function streak(p,d,l,r,rgb,alpha){
        const side=norm(cross(d,up));
        batch.add(p,mul(d,l),mul(side,r),mul(cross(side,d),r),rgb,alpha);
      }
      function bolt(shooter,k,aim,progress){
        const muzzle=add(add(shooter.position,mul(shooter.forward,5.7)),mul(shooter.right,k%2?3.4:-3.4));
        const p=blend(muzzle,aim,progress);
        if(!visible(p,50))return;
        const direction=norm(sub(aim,muzzle)),rgb=shooter.enemy?hot:cold;
        const w=.39+.00068*len(sub(p,eye));
        streak(p,direction,10,w*2.5,rgb,.28);
        streak(p,direction,9,w,rgb,.97);
        streak(p,direction,6,w*.42,shooter.enemy?[11,2,.22]:[2,6,10],.92);
        if(!reduced&&progress<.34)ball(muzzle,2.3,rgb,.48-progress);
      }
      for(let j=0;j<limit;j++){
        const {id,at,lag,hit,period,foe,runs}=tracks[j];
        const position=(time,chase)=>{
          const offset=chase?lag:0;
          const p=add(origin,at(time-offset));
          if(!chase)return p;
          const wobble=tau*(time-lag)/period;
          return add(p,mul(up,17+11*Math.sin(4*wobble+id)));
        };
        function pose(time,chase){
          const p=position(time,chase),a=position(time-.15,chase),b=position(time+.15,chase);
          const f=norm(sub(b,a)),level=norm(cross(f,up));
          const turn=dot(sub(norm(sub(b,p)),norm(sub(p,a))),level);
          const bank=clamp(6*turn+.28*Math.sin(time*2+id+(chase?.6:0)),-1.24,1.24);
          const right=add(mul(level,Math.cos(bank)),mul(cross(level,f),-Math.sin(bank)));
          return {position:p,forward:f,right,up:cross(right,f),thrust:.89+.11*Math.sin(time*4+id),enemy:chase?!foe:foe};
        }

        const cycle=2.14+.117*(id%5);
        const age=wrap(t-hit,cycle);
        for(const chase of [false,true]){
          const p=position(t,chase);
          if(!visible(p,130))continue;
          const craft=pose(t,chase),distance=len(sub(p,eye));
          if(distance<3750&&visible(p,11))interceptor.draw(batch,view,craft);
          // A short curving wake gives the eye a measure of airspeed.
          const rgb=craft.enemy?hot:cold, w=.73+distance*.00052;
          const engine=add(p,mul(craft.forward,-7.7));
          if(distance>175)streak(engine,craft.forward,4.7,w,rgb,.66);
          if(distance>1700||reduced)continue;
          let a=engine;
          for(let k=1;k<=(low?4:9);k++){
            const b=position(t-.025-k*.062,chase);
            const d=sub(b,a),length=len(d);
            const damaged=!chase&&age<1.35&&k*.062<age;
            const color=damaged?[.025,.021,.019]:[.55,.7,.89];
            streak(blend(a,b,.5),norm(d),length*.55,1.1+.38*k,color,(1-k/10)*(damaged?.61:.20));
            a=b;
          }
        }

        // Each ground salvo converges on an actual defensive gun.
        for(const run of runs){
          const dt=wrap(t-run.launch,period);
          if(dt>run.travel+.9)continue;
          const target=add(origin,run.aim);
          for(let k=0;k<3;k++){
            const elapsed=dt-k*.14;
            if(elapsed<0)break;
            const age=elapsed-run.travel;
            if(age<0)bolt(pose(t-elapsed,false),k,target,elapsed/run.travel);
            else if(age<.53&&!reduced&&visible(target,45)){
              const pulse=1-age/.53;
              const p=add(target,mul(up,age*29));
              ball(p,5+age*22,flare,.91*pulse);
              ball(p,18+age*20,hot,.44*pulse);
            }
          }
        }

        // Paired bursts use the same path samples as the pilots. The last
        // shot catches a wing and throws fragments; the leader flies on.
        for(let k=0;k<4;k++){
          const dt=age-cycle+(3-k)*.153;
          const travel=lag*.36;
          if(dt>0||dt< -travel)continue;
          const hitTime=t-dt;
          const shooter=pose(hitTime-travel,true),target=pose(hitTime,false);
          const aim=add(target.position,mul(target.right,[16,-10,9,3.6][k]));
          bolt(shooter,k,aim,1+dt/travel);
        }
        if(age>1.5)continue;
        const impact=pose(t-age,false);
        const point=add(impact.position,mul(impact.right,3.6));
        if(!visible(point,155))continue;
        const drift=add(point,mul(impact.forward,31*age));
        if(age<.37&&!reduced){
          const pulse=1-age/.37;
          ball(drift,5+age*25,flare,.9*pulse);
          ball(drift,19+age*30,hot,.37*pulse);
          streak(drift,impact.right,26+age*65,1.25,flare,.56*pulse);
        }
        const rand=U.random(Math.imul(379,id+1)+Math.floor((t-hit)/cycle));
        for(let k=0;k<(low?7:18);k++){
          const d=norm([rand()-.5,rand()-.5,rand()-.5]),speed=40+rand()*95;
          const p=add(drift,mul(d,speed*age/(1+age)));
          const smoke=k%3===0;
          if(smoke){
            const r=2.5+age*13;
            ball(p,r,age<.18?[3,.48,.06]:[.045,.033,.028],.68*(1-age/1.5),low?undefined:k/19);
          }
          if(age<.73&&!reduced)streak(p,d,2.9-age*2,.62,flare,.93*(1-age/.73));
        }
      }
    }
    return {draw};
  }
  return {create};
})();
