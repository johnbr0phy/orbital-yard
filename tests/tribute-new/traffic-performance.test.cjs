const test=require('node:test'),assert=require('node:assert/strict'),{loadBattle}=require('./headless-battle.cjs');
test('direct collision bases match rendered rigid poses across yaw, roll and pitch',()=>{const b=loadBattle();const error=b.run(`(()=>{let error=0;for(let i=0;i<100;i++){const s={id:i,race:5,x:180,y:20,z:-30,yaw:i*.17,roll:Math.sin(i)*.7,pitch:Math.cos(i)*.4,slen:200,exL:100,exY:15,exZ:40};const box=trafficBox(s,12);for(let j=0;j<3;j++){const basis=[0,0,0];basis[j]=1;const expected=V.norm(V.sub(gunWorld(s,basis,12,true),[s.x,s.y,s.z]));for(let k=0;k<3;k++)error=Math.max(error,Math.abs(expected[k]-box.axes[j][k]));}}return error;})()`);assert.ok(error<1e-9,error);});
test('thin capital bounds exclude distant side traffic while retaining hull contacts',()=>{const b=loadBattle();const r=b.run(`(()=>{const hull={id:1,x:0,y:0,z:0,yaw:0,roll:0,pitch:0,race:5,slen:4000,exL:2000,exY:40,exZ:90};const box=trafficBox(hull,0),index=new WeaponSpatialIndex();index.build([hull],()=>trafficBounds(box));return [index.query([1000,0,20],[1100,0,20],5).length,index.query([0,900,0],[50,900,0],5).length];})()`);assert.deepEqual(Array.from(r),[1,0]);});

test('swept queries retain roster order for capitals, counter-moving hulls and changing rosters',()=>{
  const b=loadBattle();
  const checked=b.run(`(()=>{
    const index=new SweptIndex(),random=mulberry32(54);
    const roster=Array.from({length:180},(_,id)=>({id,
      x:random()*12000-6000,y:random()*2000-1000,z:random()*3000-1500}));
    const boxes=new Map(roster.map(o=>[o.id,{
      velocity:[(random()-.5)*900,(random()-.5)*80,(random()-.5)*350],
      radius:o.id%30===0?2500:random()*70
    }]));
    let count=0;
    for(const objects of [roster,roster.slice(10,100),roster.slice().reverse(),roster]){
      for(const horizon of [5,16]){
        const slack=11;
        index.build(objects,boxes,horizon,slack);
        for(const origin of [roster[7],roster[139],{x:0,y:0,z:0}]){
          const lo=[origin.x-600,origin.y-500,origin.z-300],hi=[origin.x+500,origin.y+100,origin.z+350];
          const expected=objects.filter(o=>{
            const {velocity,radius}=boxes.get(o.id),pad=radius+10+slack;
            return [o.x,o.y,o.z].every((start,i)=>{
              const end=start+velocity[i]*horizon;
              return Math.min(start,end)-pad<=hi[i]&&Math.max(start,end)+pad>=lo[i];
            });
          });
          const got=index.query(lo,hi);
          if(got.length!==expected.length||got.some((o,i)=>o!==expected[i]))return -1;
          count++;
        }
      }
    }
    return count;
  })()`);
  assert.equal(checked,24);
});
