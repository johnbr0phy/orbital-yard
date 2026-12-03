/* Total War uses individual ships in a bounded, camera-independent simulation.
   No renderer, DOM, shared memory, or legacy two-team battle is involved. */
(function(root){
  'use strict';
  const FLEET_COUNT=23,PER_FLEET=600,STRIDE=16,STEP=.05;
  const GRID=32,LAYERS=8,CELL=512,HALF=GRID*CELL/2,YHALF=LAYERS*CELL/2;
  const TARGET_LIMIT=72,COLLISION_LIMIT=16,HIT_CAPACITY=32768;
  const WEAPONS=['pulse','beam','cannon','artillery'];
  const SPEED=[228,102,43],TURN=[1.15,.38,.11],TURN_ACCEL=[3.4,.8,.2],ACCEL=[92,25,6.5],HOLD=[350,950,1700];
  const SIDE_THRUST=[.32,.24,.18],REVERSE_THRUST=[.48,.35,.26];
  const RANGE=[1250,1850,2450],ENGAGE=[1350,1950,3600],RELOAD=[1.25,1.8,2.7],SPOOL=[4,1.5,.6],DAMAGE=[12,26,62];
  const BEAM_FLEETS=new Set([10,11,12,18,19]);
  const clamp=(n,a,b)=>Math.max(a,Math.min(b,n));
  const wrap=a=>a>Math.PI?a-Math.PI*2:a<-Math.PI?a+Math.PI*2:a;
  function createBattle(options={}){
    const perFleet=options.perFleet==null?PER_FLEET:Math.floor(options.perFleet);
    if(!(perFleet>=1&&perFleet<=PER_FLEET))throw Error('perFleet must be between 1 and 600');
    if(options.fleets&&options.fleets.length!==FLEET_COUNT)throw Error('Total War requires all 23 fleets');
    const count=FLEET_COUNT*perFleet,seed=(options.seed==null?73013:options.seed)>>>0;
    const gcd=(a,b)=>{while(b){const r=a%b;a=b;b=r;}return a;};
    let gridStride=6199;while(gcd(gridStride,count)!==1)gridStride+=2;
    let randomState=seed||1,time=0,tick=0,winner=-1;
    const random=()=>{randomState=(Math.imul(randomState,1664525)+1013904223)>>>0;return randomState/4294967296;};
    const f32=()=>new Float32Array(count),i32=()=>new Int32Array(count);
    const x=f32(),y=f32(),z=f32(),vx=f32(),vy=f32(),vz=f32(),yaw=f32(),pitch=f32(),roll=f32();
    const hp=f32(),hpMax=f32(),length=f32(),throttle=f32(),hitTime=f32(),target=i32();target.fill(-1);hitTime.fill(-100);
    const fleet=new Uint8Array(count),kind=new Uint8Array(count),alive=new Uint8Array(count),squad=new Uint16Array(count);
    const yawRate=f32(),pitchRate=f32(),fireAt=f32(),heavyAt=f32(),phase=f32(),avoidX=f32(),avoidY=f32(),avoidZ=f32();
    const counts=new Uint16Array(FLEET_COUNT),kills=new Uint32Array(FLEET_COUNT),shotsByFleet=new Uint32Array(FLEET_COUNT);
    const head=new Int32Array(GRID*GRID*LAYERS),next=i32(),cellX=i32(),cellY=i32(),cellZ=i32();
    const anchor=new Int32Array(FLEET_COUNT),centerX=new Float32Array(FLEET_COUNT),centerY=new Float32Array(FLEET_COUNT),centerZ=new Float32Array(FLEET_COUNT);
    const stats={targetChecks:0,factionChecks:0,collisionChecks:0,targetDecisions:0,shotsTotal:0,hitsTotal:0,missesTotal:0,deathsTotal:0,
      queuedHits:0,peakQueuedHits:0,queueBackpressure:0,droppedVisualEvents:0,live:count,steps:0,
      snapshotBytes:count*STRIDE*4,targetLimit:TARGET_LIMIT,collisionLimit:COLLISION_LIMIT,hitCapacity:HIT_CAPACITY};
    const shotRecords=Array.from({length:FLEET_COUNT},()=>[]),shotCursor=new Uint8Array(FLEET_COUNT),deathRecords=[];
    const due=new Float64Array(HIT_CAPACITY),hitTarget=new Int32Array(HIT_CAPACITY),hitSource=new Int32Array(HIT_CAPACITY),hitDamage=new Float32Array(HIT_CAPACITY);
    const hitX=new Float32Array(HIT_CAPACITY),hitY=new Float32Array(HIT_CAPACITY),hitZ=new Float32Array(HIT_CAPACITY),hitRadius=new Float32Array(HIT_CAPACITY);
    const free=new Int32Array(HIT_CAPACITY),heap=new Int32Array(HIT_CAPACITY);let freeCount=HIT_CAPACITY,heapCount=0;
    for(let i=0;i<HIT_CAPACITY;i++)free[i]=HIT_CAPACITY-1-i;
    for(let f=0;f<FLEET_COUNT;f++){
      counts[f]=perFleet;
      const az=f*Math.PI*2/FLEET_COUNT,c=Math.cos(az),s=Math.sin(az);
      for(let j=0;j<perFleet;j++){
        const i=f*perFleet+j,k=j<Math.floor(perFleet*.70)?0:j<Math.floor(perFleet*.94)?1:2;
        fleet[i]=f;kind[i]=k;alive[i]=1;squad[i]=Math.floor(j/20);phase[i]=random()*Math.PI*2;
        // Each fleet owns a deep wedge, with small flight groups distributed through it.
        const tangent=(random()-.5)*1560,radial=(random()-.5)*1200+([0,100,300][k]);
        x[i]=c*(4300+radial)-s*tangent;z[i]=s*(4300+radial)+c*tangent;
        y[i]=(random()-.5)*1700;
        length[i]=[24,92,270][k]*(.84+random()*.32)*(1+(f%5)*.045);
        hpMax[i]=hp[i]=[220,1050,6200][k]*(.93+(f%7)*.025);
        yaw[i]=wrap(az+Math.PI);pitch[i]=0;roll[i]=0;
        const speed=[150,58,24][k];vx[i]=-c*speed;vz[i]=-s*speed;
        fireAt[i]=random()*1.4;heavyAt[i]=1+random()*7;
      }
    }
    function gridKey(gx,gy,gz){return (gy*GRID+gz)*GRID+gx;}
    function rebuildGrid(){
      head.fill(-1);anchor.fill(-1);centerX.fill(0);centerY.fill(0);centerZ.fill(0);
      // Rotate a coprime permutation instead of inserting in faction order. A
      // bounded dense-cell scan must not repeatedly select the highest fleet ID.
      for(let ordinal=0,i=(tick*733)%count;ordinal<count;ordinal++,i=(i+gridStride)%count)if(alive[i]){
        const a=cellX[i]=clamp(Math.floor((x[i]+HALF)/CELL),0,GRID-1),b=cellY[i]=clamp(Math.floor((y[i]+YHALF)/CELL),0,LAYERS-1),c=cellZ[i]=clamp(Math.floor((z[i]+HALF)/CELL),0,GRID-1);
        const key=gridKey(a,b,c);next[i]=head[key];head[key]=i;
        const f=fleet[i];anchor[f]=i;centerX[f]+=x[i];centerY[f]+=y[i];centerZ[f]+=z[i];
      }
      for(let f=0;f<FLEET_COUNT;f++)if(counts[f]){centerX[f]/=counts[f];centerY[f]/=counts[f];centerZ[f]/=counts[f];}
    }
    function chooseTarget(i){
      let best=-1,bestScore=Infinity,checks=0;
      const gx=cellX[i],gy=cellY[i],gz=cellZ[i],rotation=(tick+i)%27;
      for(let q=0;q<27&&checks<TARGET_LIMIT;q++){
        const p=(q+rotation)%27,dx=p%3-1,dy=Math.floor(p/9)-1,dz=Math.floor(p/3)%3-1;
        const a=gx+dx,b=gy+dy,c=gz+dz;if(a<0||a>=GRID||b<0||b>=LAYERS||c<0||c>=GRID)continue;
        let perCell=0;
        for(let j=head[gridKey(a,b,c)];j>=0&&checks<TARGET_LIMIT&&perCell<18;j=next[j]){
          checks++;perCell++;if(fleet[j]===fleet[i])continue;
          const xx=x[j]-x[i],yy=y[j]-y[i],zz=z[j]-z[i],distance=xx*xx+yy*yy+zz*zz;
          const score=distance*(kind[i]===2&&kind[j]>0?.7:1);
          if(score<bestScore){best=j;bestScore=score;}
        }
      }
      stats.targetChecks+=checks;stats.targetDecisions++;
      if(best<0){
        // Faction centroids are only a navigation fallback. Damage always has an individual target.
        let faction=-1,d=Infinity;
        for(let f=0;f<FLEET_COUNT;f++)if(f!==fleet[i]&&counts[f]){
          stats.factionChecks++;
          const xx=centerX[f]-x[i],yy=centerY[f]-y[i],zz=centerZ[f]-z[i],dd=xx*xx+yy*yy+zz*zz;
          if(dd<d){d=dd;faction=f;}
        }
        if(faction>=0)best=anchor[faction];
      }
      target[i]=best;
    }
    function avoidNeighbors(i){
      let ax=0,ay=0,az=0,checks=0;
      const gx=cellX[i],gy=cellY[i],gz=cellZ[i],radius=length[i]*.17+16;
      // Start in the local cell. Neighbor cells rotate so a dense cell cannot cause an unbounded scan.
      for(let q=0;q<27&&checks<COLLISION_LIMIT;q++){
        const p=q===0?13:(q+tick)%27,dx=p%3-1,dy=Math.floor(p/9)-1,dz=Math.floor(p/3)%3-1;
        const a=gx+dx,b=gy+dy,c=gz+dz;if(a<0||a>=GRID||b<0||b>=LAYERS||c<0||c>=GRID)continue;
        for(let j=head[gridKey(a,b,c)];j>=0&&checks<COLLISION_LIMIT;j=next[j]){
          if(j===i)continue;checks++;
          let xx=x[i]-x[j],yy=y[i]-y[j],zz=z[i]-z[j],d2=xx*xx+yy*yy+zz*zz;
          const r=radius+length[j]*.17+16;
          if(d2>r*r)continue;
          if(d2<.001){xx=((i*13+j*7)%19)-9;yy=((i+j*3)%7)-3;zz=((i*7+j*17)%19)-9;d2=xx*xx+yy*yy+zz*zz||1;}
          const d=Math.sqrt(d2),power=(1-d/r)*1.5;
          ax+=xx/d*power;ay+=yy/d*power;az+=zz/d*power;
        }
      }
      avoidX[i]=clamp(ax,-2,2);avoidY[i]=clamp(ay,-2,2);avoidZ[i]=clamp(az,-2,2);stats.collisionChecks+=checks;
    }
    function insertHit(source,targetId,damage,flight,px,py,pz,radius){
      if(!freeCount){stats.queueBackpressure++;return false;}
      const slot=free[--freeCount];due[slot]=time+flight;hitSource[slot]=source;hitTarget[slot]=targetId;hitDamage[slot]=damage;
      hitX[slot]=px;hitY[slot]=py;hitZ[slot]=pz;hitRadius[slot]=radius;
      let n=heapCount++;while(n>0){const p=(n-1)>>1;if(due[heap[p]]<=due[slot])break;heap[n]=heap[p];n=p;}heap[n]=slot;
      stats.queuedHits=heapCount;stats.peakQueuedHits=Math.max(stats.peakQueuedHits,heapCount);return true;
    }
    function recordShot(i,j,weapon,flight,from,to){
      const f=fleet[i],list=shotRecords[f],record={type:'shot',source:i,target:j,fleet:f,kind:kind[i],weapon:WEAPONS[weapon],weaponId:weapon,time,size:length[i],from,to,duration:flight};
      if(list.length<3)list.push(record);else{list[shotCursor[f]]=record;shotCursor[f]=(shotCursor[f]+1)%3;stats.droppedVisualEvents++;}
    }
    function fire(i,j,weapon,secondary=false){
      const xx=x[j]-x[i],yy=y[j]-y[i],zz=z[j]-z[i],distance=Math.hypot(xx,yy,zz),k=kind[i];
      const range=weapon===3?3500:RANGE[k];if(distance>range||distance<1)return false;
      const cy=Math.cos(yaw[i]),sy=Math.sin(yaw[i]),cp=Math.cos(pitch[i]),sp=Math.sin(pitch[i]);
      if(k===0&&(xx*cy*cp+yy*sp+zz*sy*cp)/distance<.48)return false;
      const speed=weapon===3?920:weapon===2?1950:weapon===1?12000:1650;
      const rx=vx[j]-vx[i],ry=vy[j]-vy[i],rz=vz[j]-vz[i],a=rx*rx+ry*ry+rz*rz-speed*speed,b=2*(xx*rx+yy*ry+zz*rz),c=distance*distance;
      const discriminant=b*b-4*a*c;
      let flight=distance/speed;
      if(discriminant>=0&&Math.abs(a)>1e-8){const u=(-b-Math.sqrt(discriminant))/(2*a),v=(-b+Math.sqrt(discriminant))/(2*a);if(u>0)flight=u;else if(v>0)flight=v;}
      flight=clamp(flight,weapon===1?.09:.04,5);
      const px=x[j]+vx[j]*flight,py=y[j]+vy[j]*flight,pz=z[j]+vz[j]*flight;
      const damage=weapon===3?110:(secondary?24:DAMAGE[k])*(.93+(fleet[i]%5)*.035);
      if(!insertHit(i,j,damage,flight,px,py,pz,Math.max(16,length[j]*.27)+(weapon===3?38:12)))return false;
      stats.shotsTotal++;shotsByFleet[fleet[i]]++;
      recordShot(i,j,weapon,flight,[x[i]+cy*cp*length[i]*.48,y[i]+sp*length[i]*.48,z[i]+sy*cp*length[i]*.48],[px,py,pz]);
      return true;
    }
    function resolveHits(){
      while(heapCount&&due[heap[0]]<=time){
        const slot=heap[0],last=heap[--heapCount];
        if(heapCount){let n=0;while(true){let ch=n*2+1;if(ch>=heapCount)break;if(ch+1<heapCount&&due[heap[ch+1]]<due[heap[ch]])ch++;if(due[last]<=due[heap[ch]])break;heap[n]=heap[ch];n=ch;}heap[n]=last;}
        const j=hitTarget[slot],source=hitSource[slot];
        if(alive[j]&&fleet[source]!==fleet[j]){
          const xx=x[j]-hitX[slot],yy=y[j]-hitY[slot],zz=z[j]-hitZ[slot],r=hitRadius[slot];
          if(xx*xx+yy*yy+zz*zz<=r*r){
            hp[j]-=hitDamage[slot];hitTime[j]=time;stats.hitsTotal++;
            if(hp[j]<=0){
              hp[j]=0;alive[j]=0;counts[fleet[j]]--;kills[fleet[source]]++;stats.deathsTotal++;stats.live--;
              const record={type:'death',source,target:j,fleet:fleet[j],kind:kind[j],time,size:length[j],from:[x[j],y[j],z[j]],to:[x[j],y[j],z[j]],velocity:[vx[j],vy[j],vz[j]],duration:kind[j]===2?3:1.4};
              if(deathRecords.length===48){deathRecords.shift();stats.droppedVisualEvents++;}deathRecords.push(record);
            }
          }else stats.missesTotal++;
        }
        free[freeCount++]=slot;
      }
      stats.queuedHits=heapCount;
    }
    function step(dt=STEP){
      if(!(dt>0&&dt<=.1)||!Number.isFinite(dt))throw Error('Simulation dt must be positive and at most 0.1 seconds');
      time+=dt;tick++;stats.steps=tick;stats.targetChecks=stats.factionChecks=stats.collisionChecks=stats.targetDecisions=0;
      rebuildGrid();
      for(let i=0;i<count;i++)if(alive[i]){
        if(((i+tick)&7)===0)chooseTarget(i);
        if(((i+tick)&3)===0)avoidNeighbors(i);
        const k=kind[i],j=target[i],hasTarget=j>=0&&alive[j]&&fleet[j]!==fleet[i];
        let dx,dy,dz,distance=Infinity;
        if(hasTarget){
          dx=x[j]-x[i];dy=y[j]-y[i];dz=z[j]-z[i];distance=Math.hypot(dx,dy,dz)||1;
          // Fighters make broad gun passes. Heavier hulls maintain a firing line.
          const hold=HOLD[k],tangent=(squad[i]&1)?1:-1;
          const radial=clamp((distance-hold)/hold,-.65,1),side=(distance<hold*1.8?.80:.12)*tangent;
          const ux=dx/distance,uz=dz/distance;
          dx=ux*radial-uz*side;dz=uz*radial+ux*side;dy=dy/distance*.8+Math.sin(phase[i])*.06;
        }else{
          const az=fleet[i]*Math.PI*2/FLEET_COUNT+(squad[i]%3-1)*.18;
          const gx=Math.cos(az)*600,gz=Math.sin(az)*600;
          dx=gx-x[i];dy=-y[i]*.3;dz=gz-z[i];const m=Math.hypot(dx,dy,dz)||1;dx/=m;dy/=m;dz/=m;
        }
        dx+=avoidX[i];dy+=avoidY[i];dz+=avoidZ[i];
        const radial=Math.hypot(x[i],z[i]);if(radial>6200){const pull=(radial-6200)/900;dx-=x[i]/radial*pull;dz-=z[i]/radial*pull;}
        if(Math.abs(y[i])>1450)dy-=Math.sign(y[i])*(Math.abs(y[i])-1450)/400;
        const n=Math.hypot(dx,dy,dz)||1;dx/=n;dy/=n;dz/=n;
        const speed=SPEED[k]*(.93+(fleet[i]%6)*.025),wantYaw=Math.atan2(dz,dx),wantPitch=Math.atan2(dy,Math.hypot(dx,dz));
        const turn=TURN[k],turnAccel=TURN_ACCEL[k];
        yawRate[i]+=clamp(clamp(wrap(wantYaw-yaw[i])*2.3,-turn,turn)-yawRate[i],-turnAccel*dt,turnAccel*dt);
        pitchRate[i]+=clamp(clamp((wantPitch-pitch[i])*1.8,-turn*.6,turn*.6)-pitchRate[i],-turnAccel*dt*.6,turnAccel*dt*.6);
        yaw[i]=wrap(yaw[i]+yawRate[i]*dt);pitch[i]=clamp(pitch[i]+pitchRate[i]*dt,-1.2,1.2);
        roll[i]+=(clamp(-yawRate[i]/turn*.55,-.55,.55)-roll[i])*Math.min(1,dt*(k===0?2.6:.8));
        const acceleration=ACCEL[k],maxDelta=acceleration*dt;
        const cp=Math.cos(pitch[i]),fx=Math.cos(yaw[i])*cp,fy=Math.sin(pitch[i]),fz=Math.sin(yaw[i])*cp;
        let ax=dx*speed-vx[i],ay=dy*speed-vy[i],az=dz*speed-vz[i];
        const forwardError=ax*fx+ay*fy+az*fz;
        const burn=clamp(forwardError/(acceleration*.5),0,1);
        throttle[i]+=(burn-throttle[i])*Math.min(1,dt*SPOOL[k]);
        // Main engines accelerate along the hull and take time to spool up.
        // Smaller maneuvering jets can trim drift, but cannot rotate velocity
        // instantly with the nose. Capitals consequently commit to broad turns.
        const forwardDelta=forwardError>0?Math.min(forwardError,maxDelta*throttle[i]):Math.max(forwardError,-maxDelta*REVERSE_THRUST[k]);
        ax-=fx*forwardError;ay-=fy*forwardError;az-=fz*forwardError;
        const lateralScale=Math.min(1,maxDelta*SIDE_THRUST[k]/(Math.hypot(ax,ay,az)||1));
        ax=ax*lateralScale+fx*forwardDelta;ay=ay*lateralScale+fy*forwardDelta;az=az*lateralScale+fz*forwardDelta;
        const scale=Math.min(1,maxDelta/(Math.hypot(ax,ay,az)||1));ax*=scale;ay*=scale;az*=scale;
        vx[i]+=ax;vy[i]+=ay;vz[i]+=az;x[i]+=vx[i]*dt;y[i]+=vy[i]*dt;z[i]+=vz[i]*dt;
        if(hasTarget&&distance<ENGAGE[k]){
          if(time>=fireAt[i]){
            const weapon=BEAM_FLEETS.has(fleet[i])?1:fleet[i]%3===0?2:0;
            if(fire(i,j,weapon))fireAt[i]=time+RELOAD[k]*(.85+random()*.3);
            else fireAt[i]=time+.12;
          }
          if(k>0&&time>=heavyAt[i]){
            if(fire(i,j,k===2?3:2,true))heavyAt[i]=time+(k===2?5.5:6.5)*(1+random()*.35);
            else heavyAt[i]=time+.2;
          }
        }
      }
      resolveHits();
      let survivors=0;winner=-1;for(let f=0;f<FLEET_COUNT;f++)if(counts[f]){survivors++;winner=f;}if(survivors!==1)winner=-1;
      return stats;
    }
    function writeSnapshot(out){
      if(!(out instanceof Float32Array)||out.length!==count*STRIDE)throw Error('Snapshot buffer has the wrong shape');
      for(let i=0,o=0;i<count;i++,o+=STRIDE){out[o]=x[i];out[o+1]=y[i];out[o+2]=z[i];out[o+3]=yaw[i];out[o+4]=pitch[i];out[o+5]=roll[i];out[o+6]=length[i];out[o+7]=hp[i]/hpMax[i];out[o+8]=fleet[i];out[o+9]=kind[i];out[o+10]=alive[i];out[o+11]=throttle[i];out[o+12]=vx[i];out[o+13]=vy[i];out[o+14]=vz[i];out[o+15]=time-hitTime[i];}
      return out;
    }
    function snapshot(){return writeSnapshot(new Float32Array(count*STRIDE));}
    function drainEvents(){
      const result=deathRecords.splice(0,deathRecords.length);
      // Rotate faction order to prevent downstream visual admission from always favoring fleet0.
      for(let offset=0;offset<FLEET_COUNT;offset++){
        const f=(offset+tick)%FLEET_COUNT;result.push(...shotRecords[f]);shotRecords[f].length=0;shotCursor[f]=0;
      }
      return result;
    }
    rebuildGrid();
    return {count,perFleet,fleetCount:FLEET_COUNT,seed,stride:STRIDE,x,y,z,vx,vy,vz,yaw,pitch,roll,hp,hpMax,alive,fleet,kind,length,target,throttle,counts,kills,shotsByFleet,stats,
      step,writeSnapshot,snapshot,drainEvents,get time(){return time;},get winner(){return winner;}};
  }
  const api={createBattle,FLEET_COUNT,PER_FLEET,STRIDE,STEP,TARGET_LIMIT,COLLISION_LIMIT,HIT_CAPACITY,WEAPONS};
  if(typeof module==='object'&&module.exports)module.exports=api;else root.ArmadaTotalWarSim=api;
})(typeof globalThis!=='undefined'?globalThis:this);
