/* Pressure helmet for the crew camera. All distances are in crew head space.
   The visor, seals and painted trim follow the same compound curvature. */
(function (root) {
  'use strict';
  const {cos, sin, PI, abs, sqrt, max} = Math;
  const lerp = (a, b, t) => a + (b - a) * t;
  const sub = (a, b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const cross = (a, b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit = a => {const k=1/Math.hypot(...a);return [a[0]*k,a[1]*k,a[2]*k];};
  const ceramic = c => [c,'ceramic'], metal = c => [c,'metal'];
  const gasket = ['#131d26','rubber'], recess = ['#070f18','rubber'];
  const steel = metal('#475464'), edge = metal('#a1b0b6'), gunmetal = metal('#263340');
  const brass = metal('#d0a465'), ice = ['#89edff','light'], amber = ['#ff9652','light'];
  // Paint, identification band, graphite composite, optical coating.
  const paint = {
     0:['#dedfd7','#138699','#364d58','#153047'],
     3:['#ddc9a5','#e56926','#5b524a','#583622'],
     5:['#4e5f6b','#c74031','#263441','#192936'],
     6:['#efe1c5','#c53b22','#635245','#62402d'],
     7:['#97cccf','#326787','#315364','#133a52'],
     9:['#94a8b9','#efb44e','#364a66','#173752'],
    10:['#e2e5db','#345f9a','#38496a','#234962'],
    11:['#874536','#d3a04f','#413839','#49251f'],
    12:['#526260','#a0e881','#283634','#17382e'],
    13:['#cc994a','#f3e6cd','#56453f','#442a3a'],
    14:['#86886a','#e8af36','#39473c','#344335'],
    15:['#c3c7ba','#687f77','#405055','#203944'],
    16:['#927655','#d46639','#3d3939','#492e1c'],
    18:['#497e68','#c2cc9a','#253f3e','#153532'],
    19:['#827da8','#d6b6ec','#423e62','#32284a'],
    20:['#406392','#d8ae67','#25395a','#172439'],
    22:['#e6e7e8','#bd2b43','#3e4755','#18202e']
  };
  function PilotHelmet(p={}) {
    const mesh = [], [bodyColor, bandColor, plateColor, glassColor] = paint[p.race] || paint[0];
    const shell = ceramic(bodyColor), band = ceramic(bandColor), composite = ceramic(plateColor);
    const optic = [glassColor,'visor'];
    const seed = ((p.seed || 0) ^ Math.imul(p.race+1, 0x75e13fa5)) >>> 0;
    const mark = i => p.marks?.[i] ?? ((seed >>> (i*3)) & 31)/32;
    const hand = (seed&1) ? 1 : -1, trim = mark(1)>.45 ? brass : edge;
    const version = (seed>>>1)%3;
    const compact = [5,11,12,14,16,20].includes(p.race), survey = [3,13,15,22].includes(p.race);
    const rails = [6,7,9,18,19].includes(p.race);

    function tri(a,b,c,m,flip=false,n) {
      const f = {v:flip?[a,c,b]:[a,b,c], col:m[0], material:m[1]};
      if (n) f.n = flip?[n[0],n[2],n[1]]:n;
      mesh.push(f);
    }
    function quad(a,b,c,d,m,flip=false) {
      tri(a,b,c,m,flip); tri(a,c,d,m,flip);
    }
    // For two CCW sections, increasing depth moves towards the outside.
    function join(a,b,m,flip=false) {
      for (let i=0; i<a.length; i++) {
        const j=(i+1)%a.length;
        quad(a[i],a[j],b[j],b[i],m,flip);
      }
    }
    function cap(r,o,m,flip=false) {
      for(let i=0;i<r.length;i++) tri(o,r[i],r[(i+1)%r.length],m,flip);
    }
    function perimeter(rows) {
      const n=rows.length-1,m=rows[0].length-1;
      return [...rows[0].slice(0,m), ...rows.slice(0,n).map(row=>row[m]),
        ...rows[n].slice(1).reverse(), ...rows.slice(1).reverse().map(row=>row[0])];
    }
    // A convex control polygon and a local (u,v,depth) frame describe the
    // machined fittings. The same routine works on flat and curved surfaces.
    function panel(frame,poly,z0,z1,m,bevel=.11,side=steel) {
      let x=0,y=0,signed=0;
      for(let i=0;i<poly.length;i++){
        const a=poly[i],b=poly[(i+1)%poly.length];
        x+=a[0]; y+=a[1]; signed+=a[0]*b[1]-a[1]*b[0];
      }
      x/=poly.length; y/=poly.length;
      const o=frame(x,y,z0), top=frame(x,y,z1);
      const flip = signed * dot(cross(sub(frame(x+.01,y,z0),o),sub(frame(x,y+.01,z0),o)),sub(top,o))<0;
      const loop = (z,r) => poly.map(([u,v])=>frame(lerp(x,u,r),lerp(y,v,r),z));
      const a=loop(z0,1), b=loop(z1,1-bevel);
      join(a,b,side,flip); cap(b,top,m,flip); cap(a,o,gasket,!flip);
    }
    const rect=(x,y,w,h,s=0)=>[[x-w-s,y-h],[x+w-s,y-h],[x+w+s,y+h],[x-w+s,y+h]];
    const disk=(x,y,r,n=8)=>Array.from({length:n},(_,i)=>[x+r*cos(i*2*PI/n),y+r*sin(i*2*PI/n)]);

    // Common manufacturing primitives for the other pressure hulls. Axis D
    // runs out of the mounting face. A stack can turn a corner or undercut
    // a flange without losing the normal on a mirrored fitting.
    const front=(x,y,d)=>[x,y,d], back=(x,y,d)=>[-x,y,-d];
    const sideFrame=s=>(x,y,d)=>[-s*d,y,x];
    const jade=['#64f29b','light'],ruby=['#fa5230','light'],white=ceramic('#ebede7');
    function stack(frame,x,y,steps,n=16) {
      const o=frame(x,y,0), flip=dot(cross(sub(frame(x+1,y,0),o),
        sub(frame(x,y+1,0),o)),sub(frame(x,y,1),o))<0;
      let last;
      for(const [z,r,m] of steps){
        const loop=disk(x,y,r,n).map(([x,y])=>frame(x,y,z));
        if(last)join(last,loop,m,flip);
        else cap(loop,frame(x,y,z),gasket,!flip);
        last=loop;
      }
      const top=steps[steps.length-1];
      cap(last,frame(x,y,top[0]),top[2],flip);
    }
    // Circular sections mapped through a local optical prescription. The
    // same construction supports inclined, square-cut and swept ports.
    function port(frame,rise,lip,finish=optic,aspect=1,n=32) {
      const ring=(r,z)=>Array.from({length:n},(_,i)=>{
        const a=2*PI*i/n;
        const k=1/Math.pow(abs(cos(a))**(2/aspect)+abs(sin(a))**(2/aspect),aspect/2);
        return frame(r*cos(a)*k,r*sin(a)*k,z);
      });
      let prev=ring(1.04,-19);
      cap(prev,frame(0,0,-19),gasket,true);
      for(const [r,z,m] of [[1.12,-3,gunmetal],[1.115,.6,lip],[1.067,1.6,lip],
        [1.045,1.55,edge],[1.01,1.1,gasket],[1,0,recess]]){
        const next=ring(r,z); join(prev,next,m); prev=next;
      }
      const steps=rise>18 ? 14 : 7;
      for(let i=1;i<steps;i++){
        const a=PI*.5*i/steps, next=ring(cos(a),rise*sin(a));
        join(prev,next,finish);prev=next;
      }
      cap(prev,frame(0,0,rise),finish);
    }
    // Continuous pressure vessel, with an octagonal section on the cast
    // masks and a spun shell on the deep-field observation helmets.
    function vessel(profile,polygonal=false){
      const crossSection=(rx,rz)=>{
        if(polygonal)return [[-.59*rx,rz],[.59*rx,rz],[rx,.53*rz],[rx,-.53*rz],
          [.62*rx,-rz],[-.62*rx,-rz],[-rx,-.53*rz],[-rx,.53*rz]];
        return Array.from({length:32},(_,i)=>[rx*sin(PI*i/16),rz*cos(PI*i/16)]);
      };
      let last;
      for(const [y,x,z,off,m] of profile){
        const row=crossSection(x,z).map(([u,v])=>[u,y,v+off]);
        if(!last)cap(row,[0,y,off],gasket,true);
        else join(last,row,m);
        last=row;
      }
      const [y,,,off,m]=profile[profile.length-1];
      cap(last,[0,y,off],m);
    }
    function pressureRing(rx,rz) {
      const row=(y,r,m)=>[y,rx*r,rz*r,-1,m];
      vessel([row(-54,.68,gasket),row(-50,.8,gasket),row(-48,.86,edge),
        row(-45,.88,gunmetal),row(-44,.94,steel),row(-41,.94,composite),
        row(-39,.92,gasket),row(-36,.99,brass),row(-33,1,gunmetal),row(-29,.94,shell)]);
    }
    if([5,12,16,20].includes(p.race)){
      const rigid=p.race===5, array=p.race===12, bronze=p.race===16, heavy=p.race===20;
      const lamp=array?jade:bronze?amber:heavy?ice:ruby;
      const bevel=bronze||heavy?brass:edge, w=heavy?47:bronze?41:44;
      const h=(rigid?50:heavy?54:48)+2*mark(3);
      pressureRing(41,43);
      vessel([[-45,29,30,0,gasket],[-38,w-7,38,-2,steel],[-12,w-3,42,-2,composite],
        [17,w,41,-2,gunmetal],[20,w+1,42,-2,steel],[22,w,42,-2,gasket],
        [h-13,w-4,38,-4,shell],[h-4,w-13,31,-4,shell],[h,w-20,22,-5,composite]],true);
      const brow=(x,y,d)=>[x,y,d-.44*max(0,y-25)-.63*max(0,abs(x)-23)];
      const face=(x,y,d)=>[x,y,d-.64*max(0,abs(x)-20)];
      const lower=(x,y,d)=>[x,y,d-.51*max(0,abs(x)-20)+.14*(y+20)];
      // Interlocking temple castings with countersunk bridge fasteners.
      for(const s of [-1,1]){
        const side=sideFrame(s);
        panel(side,[[-35,-18],[-36,19],[-18,38],[12,36],[36,16],[39,-9],[17,-31],[-19,-31]],
          25,w+1,composite,.13,gasket);
        panel(side,[[-29,5],[-24,26],[1,33],[30,19],[31,11],[15,6],[-19,-3]],
          w-1,w+5,shell,.13,steel);
        panel(side,[[-30,-16],[-28,1],[-14,-3],[19,3],[31,-5],[14,-26],[-17,-27]],
          w-2,w+5,rigid?gunmetal:shell,.08,gasket);
        panel(side,rect(-6,15,14,3,-3),w+4,w+5.5,band,.12,gunmetal);
        for(let j=0;j<3;j++)panel(side,rect(-15+j*6,-13,1.7,7,2),w+4.5,w+6,recess,.05,steel);
        stack(side,19,10,[[w+3,9],[w+6,10,steel],[w+7,8,gunmetal],[w+8,5,bevel],[w+8.6,3,recess]],8);
        panel(side,rect(17,-12,6,1.5,.7),w+4,w+6,lamp,.2,gunmetal);
        const shield=(x,y,d)=>face(s*x,y,d);
        panel(shield,[[21,-33],[25,-10],[38,3],[47,-5],[46,-20],[35,-35]],
          24,52,shell,.1,steel);
        panel(shield,[[26,-26],[30,-11],[42,-5],[41,-18],[33,-27]],
          51,54,composite,.1,gunmetal);
        for(let j=0;j<3;j++)panel(shield,rect(31.3+j*2.9,-18+j*2,1,4,1),53,55,bevel,.1,gasket);
        stack(back,s*23,-6,[[29,9],[43,10,gunmetal],[45,8,bevel],[46,6,steel],[47,4,recess]],10);
      }
      panel(back,[[-18,-27],[-20,20],[-14,38],[14,38],[20,20],[18,-27]],26,48,composite,.1,steel);
      for(let j=0;j<6;j++)panel(back,rect(0,-20+6*j,13,1.75),47,51,j===5?lamp:steel,.12,gasket);
      // Four structurally different sight systems attach to the same hard
      // points. The high brow on the first encloses a single ribbon of glass.
      if(rigid){
        panel(brow,[[-47,19],[-42,38],[-28,h],[28,h],[42,38],[47,19],[24,14],[-24,14]],
          22,56,shell,.1,gunmetal);
        panel(brow,[[-43,20],[-38,28],[38,28],[43,20],[26,16],[-26,16]],55,59,composite,.06,steel);
        for(let i=0;i<3;i++)panel(brow,rect(hand*(8+5*i),38,1.65,10,4),55,57,band,.03,band);
        port((x,y,d)=>[43*x,7+(6.2+mark(5))*y+3*x*x,51-20*x*x+d],5,steel,optic,.29,48);
        panel(face,rect(0,7,12,.68),56,56.7,ruby,.04,gunmetal);
        for(const s of [-1,1]){
          panel(sideFrame(s),[[-22,-16],[-22,14],[5,24],[10,14],[5,-20]],w+4,w+9,gunmetal,.13,steel);
          for(let k=0;k<4;k++)panel(sideFrame(s),rect(-6,-12+6*k,7,1.1),w+8,w+9.6,k===3?ruby:edge,.08,gasket);
        }
      }else if(array){
        panel(brow,[[-42,19],[-38,41],[-27,h],[15,h],[33,42],[42,25],[27,17],[-20,14]],25,49,composite,.08,steel);
        for(let j=0;j<7;j++){
          const x=(j-3)*8;
          panel(brow,rect(x,35,3.1,14-abs(x)*.19,1.8),45,54,j===2?band:shell,.08,gunmetal);
          panel(brow,rect(x,25,1.7,1.2),53,55,j%3===0?lamp:recess,.1,gasket);
        }
        for(const [x,y,r] of [[-18,6,15.5],[15,7,10.5],[32,8,5.5]]){
          const z=abs(x)>28?38:47;
          stack(front,x,y,[[24,r],[z,r+2,gunmetal],[z+3,r+2,edge],[z+3.5,r,composite],[z+5,r*.8,jade],[z+6,r*.75,recess]],16);
          port((u,v,d)=>[x+u*r*.65,y+v*r*.65,z+7+d],r*.35,steel,['#168155','visor'],1,24);
          stack(front,x,y,[[z+6,r*.14],[z+8+r*.35,r*.14,jade]],10);
        }
        for(let j=0;j<3;j++)panel(sideFrame(-1),rect(-15+j*8,35,2.5,14+j*3,-3),31,44,steel,.1,gunmetal);
      }else if(bronze){
        // Overlapping, swept lamellae. Each carries a separate rolled lip
        // and two anchor pins, so the steps read against the lit canopy.
        for(let i=0;i<4;i++){
          const y=13+i*8,w=42-i*5,d=57-i*2;
          const scale=(x,v,z)=>brow(x,y+v+.0046*x*x,z-.005*x*x);
          panel(scale,[[-w,0],[-w*.53,-1],[0,-3],[w*.53,-1],[w,0],[w-8,11],[0,13],[8-w,11]],
            22,d,i%2?metal('#ab8052'):shell,.07,gunmetal);
          for(const s of [-1,1]){
            const half=(x,v,z)=>scale(s*x,v,z);
            panel(half,[[1,-2],[w*.54,-.3],[w-1,1],[w-4,3],[w*.54,2],[1,.2]],d-.8,d+1.3,brass,.08,steel);
            panel(half,disk(w-9,5,2.2),d-.8,d+1.5,steel,.13,gunmetal);
            panel(half,disk(w-9,5,1.1,6),d+1,d+2,brass,.12,gunmetal);
          }
        }
        panel(brow,[[0,16],[-7,31],[-5,43],[0,47],[5,43],[7,31]],40,59,gunmetal,.14,brass);
        for(let j=0;j<3;j++)panel(brow,rect(0,27+5*j,2+j*.65,1.1),58,60,j===0?amber:band,.08,steel);
        for(const s of [-1,1]){
          port((u,v,d)=>[s*22+16*u,5+7*v+s*9*u,48-11*s*u+d],3.5,brass,['#ae4a16','visor'],.58);
          panel(face,rect(s*22,4,1.8,4,s*.7),51,54,lamp,.09,gunmetal);
        }
        panel(front,[[0,-26],[-7,7],[0,17],[7,7]],44,61,brass,.15,steel);
      }else{
        panel(brow,[[-46,17],[-44,39],[-27,h],[27,h],[44,39],[46,17],[0,21]],
          20,53,shell,.09,gunmetal);
        for(const s of [-1,1]){
          const browSide=(x,y,d)=>brow(x*s,y,d);
          panel(browSide,[[9,22],[17,46],[34,45],[45,27],[36,21]],52,57,composite,.1,brass);
          panel(browSide,rect(23,32,8,2,-3),56,57.8,band,.07,steel);
          port((u,v,d)=>[s*22+17*u,7+9*v+s*3*u,49-s*10*u+d],4,band,['#195b98','visor'],.34);
          panel(browSide,rect(22,8,7,1,1.5),52,54,ice,.06,gunmetal);
        }
        panel(brow,[[-11,24],[-8,51],[0,57],[8,51],[11,24],[0,14]],32,58,band,.15,steel);
        stack(front,0,30,[[42,7],[58,7,gunmetal],[59,5,brass],[60,3,ice]],8);
      }
      // Offset collector boxes, fluted intakes and the deep front plenum.
      panel(lower,[[-25,-42],[-33,-20],[-27,-6],[0,0],[27,-6],[33,-20],[25,-42],[0,-48]],
        25,53,composite,.07,steel);
      if(rigid || bronze){
        const vent=bronze?[[-11,-44],[-23,-18],[0,-8],[23,-18],[11,-44]]:
          [[-26,-34],[-26,-16],[-17,-9],[17,-9],[26,-16],[26,-34],[16,-41],[-16,-41]];
        panel(lower,vent,51,60,recess,.12,bevel);
        if(rigid)for(let j=0;j<5;j++)panel(lower,rect(0,-35+j*5,21-abs(j-2)*2,1.4),59,63,steel,.11,gunmetal);
        else for(let j=-3;j<=3;j++)panel(lower,rect(j*4,-26,1.36,14-abs(j)*1.75,j*.99),59,63,brass,.12,gunmetal);
      }else{
        for(const s of [-1,1]){
          const x=s*(heavy?20:23),r=heavy?15:10;
          stack(front,x,-26,[[29,r],[49,r+1,gunmetal],[53,r+1,shell],[54,r,bevel],[56,r-1,composite],
            [57,r-3,steel],[58,r-4,recess]],heavy?8:14);
          for(let j=-1;j<=1;j++)panel(front,rect(x,-26+j*4,r-5-abs(j),.87),57,59,edge,.1,steel);
        }
        for(let j=0;j<6;j++)panel(lower,rect(0,-39+j*5.5,heavy?6:11,1.9),52,59,j===5?lamp:steel,.06,gasket);
      }
      return mesh;
    }

    if([7,11,13,15,22].includes(p.race)){
      const crest=p.race===7, ridged=p.race===11, orb=p.race===13, ivory=p.race===15;
      const bronze=metal('#8f613e'), bone=ceramic('#d8ddd1'), jadeGlass=['#10434b','visor'];
      // Sweep a tapered spine through a sequence of 3D cross-sections.
      function rib(path,m,n=8) {
        let last,normal;
        path.forEach(([x,y,z,r],i)=>{
          const t=unit(sub(path[Math.min(i+1,path.length-1)],path[max(0,i-1)]));
          if(!normal)normal=abs(t[2])<.92?[0,0,1]:[0,1,0];
          const b=unit(cross(t,normal));
          normal=cross(b,t);
          const ring=Array.from({length:n},(_,j)=>{
            const a=PI*2*j/n,u=r*cos(a),v=r*sin(a);
            return [x+normal[0]*u+b[0]*v,y+normal[1]*u+b[1]*v,z+normal[2]*u+b[2]*v];
          });
          if(last)join(last,ring,m);
          else cap(ring,[x,y,z],m,true);
          last=ring;
        });
        cap(last,path[path.length-1].slice(0,3),m);
      }
      const radius=crest?41:ridged?45:orb?49:ivory?42:46;
      const depth=orb?47:ivory?41:44, rise=ivory?58:orb?56:54;
      const dome=[];
      for(let j=-6;j<=11;j++){
        const a=j*PI/24;
        dome.push([5+rise*sin(a),radius*cos(a),depth*cos(a),-5,
          j<-4?gunmetal:j<-3?steel:j<-2?composite:ivory?bone:orb?bronze:shell]);
      }
      vessel(dome);
      pressureRing(radius-4,44);
      // The back of the dome carries the hinge and an inset return valve.
      const pivot=orb?brass:ridged?bronze:ivory?bone:steel;
      stack(back,0,3,[[25,23],[depth+4,23,composite],[depth+7,21,pivot],
        [depth+8,17,gunmetal],[depth+9,14,shell],[depth+10,10,composite]],24);
      for(let j=0;j<3;j++)panel(back,rect(0,-1+4*j,6,.95),depth+9,depth+11,j===2?ice:steel,.1,gasket);
      for(const s of [-1,1]){
        const ear=orb?(x,y,d)=>[-s*(d-2),y,x]:sideFrame(s);
        if(!ivory)stack(ear,-8,1,[[25,16],[radius,19,gunmetal],[radius+2,19,shell],
          [radius+3,17,pivot],[radius+5,14,composite],[radius+6,12,edge],[radius+7,10,shell],
          [radius+8,5,gunmetal],[radius+8.5,3,orb||ridged?amber:ice]],20);
        // Segmented collar follows the skull into the mechanical neck seal.
        const returnLine=[];
        for(let j=0;j<=10;j++){
          const t=j*PI/10;
          returnLine.push([s*(radius-5)*sin(t),-29+10*sin(t),-4+(depth-4)*cos(t),j===0||j===10?2:3.2]);
        }
        rib(returnLine,ivory?bone:orb?brass:composite);
      }
      if(crest){
        // Tapered central window under a pair of sweeping ceramic leaves.
        const width=29+mark(4)*2;
        port((u,v,d)=>[u*width*(1+.29*v),7+44*v,28-8*v*v+d],37,brass,jadeGlass,.8,48);
        for(const s of [-1,1]){
          for(let i=0;i<3;i++){
            rib([[s*2,54-i*2,11,1.5],[s*14,52-i*2,17+i*3,3],
              [s*(28+i),40-i*1.5,21+i*3,4],[s*(37+i),27-i*2,19+i*3,4],
              [s*(40+i),3-i*3,13+i*3,3.5],[s*(36+i),-14-i*3,14+i*3,4],
              [s*(23+i),-30-i*2,23+i*3,4.4],[s*(8+i),-40-i,30+i*3,2]],
              i===1?band:i===2?bone:shell,10);
          }
          const cheek=(x,y,d)=>[s*x,y,d-.69*(x-24)];
          panel(cheek,[[4,-43],[13,-35],[32,-19],[30,-34],[15,-45]],20,36,shell,.15,brass);
          panel(cheek,rect(21,-34,1.5,5,5),35,37,ice,.07,steel);
        }
        stack(front,0,51,[[13,7],[25,7,brass],[27,5,band],[29,3,ice]],8);
      }else if(ridged){
        // Wide oxblood brow over a concave amber viewing arc. Bronze
        // vanes curl around the central breathing valve from either side.
        const sweep=19+2*mark(1);
        port((u,v,d)=>[39*u,6+sweep*v+9*abs(u),43-23*u*u-6*v*v+d],
          17,bronze,['#713c21','visor'],.66,48);
        for(const s of [-1,1]){
          for(let i=0;i<3;i++){
            const h=i*5;
            rib([[s*2,27+h,44-h*.45,1.3],[s*16,31+h,38-h*.55,4],
              [s*29,32+h*.7,31-h*.57,4],[s*41,23+h,16-h*.5,4],
              [s*46,12,1-h*.6,2.4]],i===1?band:shell);
          }
          for(let j=0;j<4;j++){
            const o=j*6;
            rib([[s*43,-1-o*.5,6,2],[s*38,-8-o*.5,21,5],[s*27,-12-o*.82,35,5],
              [s*14,-15-o,47,4],[s*5,-9-o,51,1.7]],j%2?shell:bronze,10);
          }
          rib([[s*27,-27,32,4],[s*20,-37,33,5],[s*10,-43,40,4],[0,-44,40,3]],brass);
        }
        const plate=(x,y,d)=>[x,y,d+.28*(y+25)];
        panel(plate,[[0,2],[-12,-19],[-10,-40],[0,-46],[10,-40],[12,-19]],23,57,shell,.13,brass);
        for(let j=0;j<5;j++)panel(plate,rect(0,-36+5*j,7-abs(j-2),1.5),56,59,j===4?amber:recess,.12,bronze);
      }else if(orb){
        // A large brass observation port seated in a fluted spherical bell.
        const r=35+1.6*mark(2);
        stack(front,0,6,[[0,46],[17,49,bronze],[23,48,shell],[25,47,bronze],
          [25,44,brass],[27,43,gunmetal],[28,41,brass]],48);
        port((u,v,d)=>[r*u,6+r*v,30+d],30,brass,['#553644','visor'],1,48);
        for(let j=0;j<12;j++){
          const a=j*PI/6;
          stack(front,42*cos(a),6+42*sin(a),[[24,3.2],[28,3.2,gunmetal],[29,2.4,brass],
            [30,1.55,j%3===0?amber:bronze]],8);
        }
        for(let j=-4;j<=4;j++){
          const a=j*.29;
          const path=[];
          for(let k=0;k<=11;k++){
            const t=1.08+k*.169;
            path.push([52*sin(a)*sin(t),5+56.8*cos(a)*sin(t),-1+51*cos(t),k===0||k===11?1.2:3]);
          }
          rib(path,j%2?shell:brass);
        }
      }else if(ivory){
        // Two droplet-shaped panes embedded into the pale skull. Each
        // window has its own thick, continuous ivory orbital moulding.
        for(const s of [-1,1]){
          const orbit=(u,v,d)=>[s*(18+4*v)+(13+mark(3))*u*(1+.28*v),5+31*v,
            37-7*s*u-12*v*v+d];
          port(orbit,15,bone,['#081923','visor'],1,36);
          for(let j=0;j<3;j++){
            const a=j*4;
            rib([[0,60-a*.2,9+a,1.5],[s*(15+a),53-a*.6,10+a,3.2],
              [s*(30+a),38-a,10+a,3.4],[s*(38+a),12-a,11+a,3],
              [s*(36+a),-10-a,17+a,3.2],[s*(26+a),-26-a,25+a,3],
              [s*(6+a),-39,33+a,2.5]],j===1?composite:bone);
          }
          rib([[s*4,54,19,2],[s*6,40,29,4],[s*4,17,36,3],
            [s*3,0,40,3],[s*4,-19,38,3],[s*12,-36,37,3]],bone,10);
        }
        for(let j=0;j<4;j++)panel(front,rect(0,-28-j*3.5,3+j,.81),30,41,j===0?ice:gasket,.12,edge);
      }else{
        // An uninterrupted smoked bubble. Its rim lies behind the optical
        // equator and the white shell only rises under the chin.
        port((u,v,d)=>[47*u,6+50*v,6+d],51+4*mark(6),white,['#131f30','visor'],1,64);
        for(const s of [-1,1]){
          rib([[s*48,17,-2,2.5],[s*49,1,7,4],[s*45,-15,14,4.6],[s*37,-29,21,5],
            [s*22,-39,23,5.6],[0,-42,26,5]],white,12);
          const ear=sideFrame(s);
          panel(ear,rect(-19,0,2.7,10,2),50,54.5,s===hand?band:steel,.12,steel);
        }
        panel(front,[[-12,-40],[-6,-34],[6,-34],[12,-40],[8,-48],[-8,-48]],11,37,white,.18,steel);
        panel(front,rect(0,-41,4,.8),36,38,band,.05,band);
      }
      return mesh;
    }

    // Closed pressure vessel. The lower hemisphere is cut back for the neck
    // bearing. The upper dome and its fairing share an ellipsoidal profile.
    const circle = (y,rx,rz,z) => Array.from({length:32},(_,i)=>{
      const t=i*2*PI/32;return [rx*sin(t),y,z+rz*cos(t)];
    });
    let prev = circle(-54,26,28,1);
    cap(prev,[0,-54,1],gasket,true);
    for(const [y,x,z,off,m] of [
      [-51,30,32,1,steel],[-46,32,34,2,gasket],[-41,36,39,3,gunmetal],
      [-39,37,40,2,steel],[-37,37.4,41,2,gasket],[-35,38.5,42,2,steel],
      [-28,40,44,1,composite],[-12,43,46,-1,composite],[6,44,46,-2,shell]
    ]){
      const ring=circle(y,x,z,off); join(prev,ring,m); prev=ring;
    }
    for(let i=1;i<=8;i++){
      const t=i*PI/18,ring=circle(6+54*sin(t),44*cos(t),46*cos(t),-2);
      join(prev,ring,shell);prev=ring;
    }
    cap(prev,[0,60,-2],shell);

    // A ribbed flight cap with inlaid, off-centre identification bands.
    // u moves over the crown from port to starboard. v runs from brow to nape.
    function crown(u,v,d) {
      return [(44+d)*sin(u),6+(54+d)*cos(u)*sin(v),-2+(46+d)*cos(u)*cos(v)];
    }
    const capWidth = (compact ? .80 : survey ? .62 : .68) + .13*mark(2);
    const stripe = hand*(.15+.126*mark(3)), width = .074 + mark(4)*.072;
    const tracks = [-capWidth,-capWidth+.038,-capWidth+.063,-capWidth+.112,
      stripe-width, stripe+width, stripe+hand*(width+.04), stripe+hand*(width+.077),
      capWidth-.112,capWidth-.063,capWidth-.038,capWidth].sort((a,b)=>a-b);
    for(let i=1;i<tracks.length;i++){
      const gap=tracks[i]-tracks[i-1], count=Math.ceil(gap/.152);
      if(count>1)tracks.splice(i,0,...Array.from({length:count-1},(_,j)=>tracks[i-1]+gap*(j+1)/count));
    }
    const capSections = tracks.map((u,i) => {
      const dist = Math.min(i,tracks.length-1-i);
      const d = [-.7,1.8,2.4,2.7][Math.min(3,dist)], a=abs(u)/capWidth;
      const start=.394-.12*a*a, end=3.48+.25*a;
      return Array.from({length:21},(_,j)=> {
        const t=lerp(start,end,max(0,Math.min(1,(j-1)/18)));
        return crown(u,t,j===0||j===20?-1.4:d);
      });
    });
    for(let i=1;i<tracks.length;i++){
      const a=capSections[i-1], b=capSections[i], l=abs((tracks[i]+tracks[i-1])*.5-stripe);
      const s=Math.min(i,tracks.length-i);
      const color=s===1?gasket:s===2?steel:l<width || (l>width+.04&&l<width+.077)?band:
        compact && (tracks[i]+tracks[i-1])*hand < -.84 ? composite:shell;
      for(let j=1;j<a.length;j++) quad(a[j-1],b[j-1],b[j],a[j],color);
    }
    cap(perimeter(capSections),[0,6,-2],gasket);
    // Inlaid serials, read from outside on both faces of the cap. Broken
    // stencil strokes keep their relief and colour as the head rotates.
    const ink=compact?ceramic('#d6d4bd'):ceramic('#45505a');
    function serial(frame) {
      const digits=[63,6,91,79,102,109,125,7,127,111];
      const stroke=[[0,4,2.2,.55],[2,2,.55,1.58],[2,-2,.55,1.58],[0,-4,2.2,.55],
        [-2,-2,.55,1.58],[-2,2,.55,1.58],[0,0,2.2,.55]];
      for(let j=0;j<2;j++) {
        const mask=digits[Math.floor(seed / (j===0?10:1))%10];
        stroke.forEach(([x,y,w,h],i)=>{
          if(mask&(1<<i))panel(frame,rect(x+(j-.5)*6.8,y,w,h),2.1,2.9,ink,.04,ink);
        });
      }
      for(let j=0;j<4;j++)panel(frame,rect(-4.6+j*2.85,-6.5,j?1:.54,.55),2.1,2.9,ink,.04,ink);
    }
    const labelAngle=compact ? .714 : survey ? .93 : .845;
    serial((x,y,d)=>crown(-hand*.235+(x+y*.09)/46,labelAngle+y/55,d));
    serial((x,y,d)=>crown(-hand*.235-x/46,2.61-y/54,d));

    // The raised longitudinal ventilation rails and the slimmer flush seams
    // use the same mounting points on the outer shell.
    for(const s of [-1,1]) {
      const anchor=capWidth-(rails ? .09 : .146), offset=rails ? .09 : .014;
      const frame=(x,t,d)=>crown((anchor+x*offset)*s,t,d);
      const rows=[];
      for(let i=0;i<=15;i++){
        const t=lerp(rails ? .49 : .7,2.97,i/15),lift=rails?Math.min(1,i*.6,(15-i)*.5):0;
        const row=[frame(-1,t,1.5),frame(-.6,t,2.94+lift*5),
          frame(.6,t,2.94+lift*5),frame(1,t,1.5)];
        const prev=rows[i-1];
        if(prev)for(let k=0;k<3;k++){
          const m=rails?(k===1?(i<4?band:shell):gunmetal):steel;
          quad(prev[k],prev[k+1],row[k+1],row[k],m,s<0);
        }
        rows.push(row);
      }
      cap(perimeter(rows),[s*15,6,-2],gunmetal,s>0);
      for(let i=0;i<4;i++)panel(crown,rect(s*(anchor-.095),1.61+.086*i,.045,.018,.009),2.1,3.08,gunmetal,.04,steel);
    }

    // Wraparound optical shield. All vertex normals come from the uncut
    // optical surface, including where the outline turns around the cheeks.
    const span=(compact?1.17:survey?1.01:1.105)+.115*mark(5);
    const height=(compact?19.6:survey?29:24.6)+3.65*mark(6);
    function lens(u,v,pad=0,d=0) {
      const b=v*v, arc=u*(1-.058*b-.048*b*b*b),a=arc*arc,corner=a*a*a*a;
      const theta = (span+pad/46)*arc;
      const y = 4 + v*(height+pad-(compact?6:11)*a-5*corner) + (version===1?2:-1)*a
              + (compact?2.8*b*(1-Math.exp(-8*a)):0)
              + (v<0 ? (version===2?6:3)*b*Math.exp(-19*a) : 0);
      const r=sqrt(1-((y-4)/70)**2);
      return [(48+d)*sin(theta)*r,y,1.5+(57+d)*cos(theta)*r];
    }
    const U=24,V=12;
    const pane = Array.from({length:V+1},(_,j)=>Array.from({length:U+1},(_,i)=>{
      const u=i*2/U-1,v=j*2/V-1,pt=lens(u,v);
      return {u,v,pt,n:unit([pt[0]/(48*48),(pt[1]-4)/(70*70),(pt[2]-1.5)/(57*57)])};
    }));
    const opticalTri=(a,b,c)=>tri(a.pt,b.pt,c.pt,optic,false,[a.n,b.n,c.n]);
    for(let j=0;j<V;j++)for(let i=0;i<U;i++){
      const a=pane[j][i],b=pane[j][i+1],c=pane[j+1][i+1],d=pane[j+1][i];
      opticalTri(a,b,c);opticalTri(a,c,d);
    }
    const outline = perimeter(pane);
    let border=outline.map(k=>k.pt);
    for (const [pad,depth,m] of [[.8,.1,recess],[1.7,1.1,gasket],[2,1.8,trim],[2.8,1.9,trim],
      [3.5,1.4,gunmetal],[5.5,1.3,shell],[6.5,.45,edge],[7.2,-5,composite],[7.6,-19,gasket]]) {
      const next=outline.map(({u,v})=>lens(u,v,pad,depth));
      join(next,border,m);border=next;
    }
    cap(border,[0,4,0],gasket,true);
    if(compact || rails){
      // Cantilevered sun shade. It tracks the top edge of the shield even
      // on helmets with a shallow, upswept field of view.
      const rows=[];
      for(let i=-12;i<=12;i++){
        const u=i/12, d=(compact?6.5:3.5)*(1-u*u);
        const row=[[3,1],[3.6,1.8+d],[5.4,1.9+d],[9,.6],[11,-12]]
          .map(([pad,depth])=>lens(u,1,pad,depth));
        const last=rows[rows.length-1];
        if(last)for(let j=0;j<4;j++)quad(last[j],row[j],row[j+1],last[j+1],
          [gasket,trim,shell,composite][j]);
        rows.push(row);
      }
      cap(perimeter(rows),[0,20,15],gasket);
    }

    // Underslung chin guard. Its cheek plates rise to meet the ear bearings.
    const jaw = (u,v,d) => {
      const a=u/47, k=(v+45)/26;
      return [(37+7*k+d)*sin(a),v+8*a*a+(compact?6:survey?-2:0)*k,4+(41+9*k+d)*cos(a)];
    };
    const jawRows = [[-48,-11],[-48,-2],[-45,1],[-42,1],[-40,2.1],[-26,2.1],[-23,1],[-21,-14]];
    const jawSkin = jawRows.map(([v,d]) => Array.from({length:29},(_,i)=>jaw((i-14)*5.3,v,d)));
    for(let j=1;j<jawSkin.length;j++)for(let i=1;i<jawSkin[j].length;i++){
      const a=jawSkin[j-1],b=jawSkin[j];
      quad(a[i-1],a[i],b[i],b[i-1],[null,gasket,steel,gunmetal,edge,shell,shell,gasket][j]);
    }
    cap(perimeter(jawSkin),[0,-32,1],gasket,true);
    panel(jaw,[[-14,-40],[-9,-24],[9,-24],[14,-40],[10,-45],[-10,-45]],.1,4.4,composite,.17,gunmetal);
    panel(jaw,[[-10,-38],[-7,-27],[7,-27],[10,-38],[8,-41],[-8,-41]],4.2,5.1,recess,.07,trim);
    for(let i=0;i<3;i++)panel(jaw,rect(0,-37.8+i*3.5,7.2-i*.9,.65),5,5.9,steel,.14,gunmetal);
    panel(jaw,rect(0,-28.7,3,.52),5,5.8,ice,.06,steel);

    for(const sign of [-1,1]) {
      const cheek = (x,y,d)=>jaw(sign*x,y,d);
      panel(cheek,[[15,-38],[20,-26],[47,-26],[57,-33],[48,-41],[21,-41]],.8,3.7,version===1?band:composite,.10,steel);
      panel(cheek,[[19,-37],[23,-28],[40,-28],[36,-38]],3.5,4.1,recess,.03,gunmetal);
      for(let i=0;i<4;i++)panel(cheek,rect(23+i*3.9,-33,.85,4,1.6),4,5.4,edge,.09,steel);
      panel(cheek,disk(45,-34,3.6),3.1,4.7,gunmetal,.16,edge);
      panel(cheek,disk(45,-34,1.7,6),4.6,5.3,trim,.1,steel);

      // Ear cups and the cantilevered visor pivot. Local x points towards
      // the front of the ship. Left and right cups are mirrored in depth.
      const ear=(x,y,d)=>[sign*d,y,x-4];
      const port=sign===hand, r=19+2*mark(7);
      panel(ear,[[-28,-13],[-26,13],[-15,25],[8,24],[24,10],[22,-15],[9,-26],[-16,-25]],30,45,composite,.14,gunmetal);
      panel(ear,[[1,-32],[8,-10],[19,-4],[31,-11],[23,-24],[13,-33]],32,44,shell,.12,steel);
      panel(ear,[[7,-30],[10,-21],[22,-16],[20,-24],[14,-30]],43.6,45,gunmetal,.15,steel);
      panel(ear,disk(14,-24.5,2.8,8),44.7,46,trim,.18,steel);
      panel(ear,disk(14,-24.5,1.3,6),46,46.4,gasket,.08,gunmetal);
      if(port){
        // Replaceable one-sided radio pack with a protected blade antenna.
        const tip=compact?44:32+mark(8)*9;
        panel(ear,[[-30,-6],[-30,14],[-25,22],[-19,22],[-16,14],[-17,-10],[-25,-14]],37,50,steel,.13,gunmetal);
        panel(ear,[[-28,-6],[-28,14],[-25,18],[-21,18],[-20,-8]],49,52,composite,.11,edge);
        panel(ear,[[-28,14],[-29,tip-1],[-25,tip],[-21,14]],43,47,gunmetal,.11,steel);
        panel(ear,rect(-26.7,tip-3,2.2,1.15),42.7,47.5,band,.1,band);
        panel(ear,rect(-24,7,1.35,5.8),52,52.6,ice,.1,steel);
        for(let j=0;j<3;j++)panel(ear,rect(-24.1,-j*2.3-1,2.5,.52),51.6,52.6,recess,.05,gunmetal);
      }
      let last;
      for (const [z,rad,m] of [[38,r,gasket],[45,r+1.8,gasket],[47,r+1.7,edge],[48,r,steel],
        [48,r-1.5,gunmetal],[49,r-2,trim],[51,r-2,shell],[52,r-3,shell],[52,r-6,shell],
        [51,r-7,gunmetal],[51,r-9,recess],[53,r-10,steel],[54,r-11,composite]]) {
        const loop=disk(0,0,rad,20).map(([x,y])=>ear(x,y,z));
        if(last)join(last,loop,m,sign>0);
        else cap(loop,ear(0,0,z),gasket,sign<0);
        last=loop;
      }
      cap(last,ear(0,0,54),composite,sign>0);
      panel(ear,disk(0,0,6,8),53.8,55,gunmetal,.13,trim);
      panel(ear,rect(0,0,3.3,.9,.4),55,55.5,port?ice:amber,.06,steel);
      for(let i=0;i<6;i++){
        const t=(i+.5)*PI/3;
        panel(ear,disk((r-4.5)*cos(t),(r-4.5)*sin(t),1.15,6),51.7,52.5,steel,.23,gunmetal);
      }
      panel(ear,[[12,11],[18,20],[24,17],[27,1],[22,-10],[17,-9]],39,49,band,.1,gunmetal);
      panel(ear,disk(20,8,4),48.9,50,steel,.18,edge);
      panel(ear,disk(20,8,1.9,6),50,50.6,recess,.13,gunmetal);
      // A downturned lamp bracket next to the visor latch.
      const lamp=(u,y,d)=>[sign*(47.2+u*.48+d*.88),y,17.5-u*.88+d*.48];
      panel(lamp,rect(0,0,3.6,8,-.65),-5,1.6,gunmetal,.16,steel);
      for(let i=0;i<3;i++)panel(lamp,rect(0,i*3.6-3.6,1.6,1.1,-.12),1.5,2.2,i===2&&port?amber:ice,.12,steel);
    }
    // Rear service plate, data bus and two staggered banks of heat fins.
    const rear = (x,y,d)=>[x,y,-48-d+(6-y)*.12];
    panel(rear,[[-27,-12],[-25,6],[-17,14],[17,14],[25,6],[27,-12],[20,-22],[-20,-22]],-13,5,composite,.13,gunmetal);
    panel(rear,rect(0,1,18,6),4.4,6.2,gunmetal,.1,edge);
    for(let i=-2;i<=2;i++)panel(rear,rect(i*6,1,2.6,1.2),6.1,6.7,i===hand*2?amber:ice,.05,steel);
    for(const s of [-1,1]) for(let i=0;i<4;i++){
      panel(rear,rect(s*11,-7-i*3,8-i*.6,.8),4.3,6.6,steel,.06,recess);
    }
    return mesh;
  }
  PilotHelmet.paint = paint;
  root.PilotHelmet = PilotHelmet;
  if(typeof module==='object' && module.exports)module.exports=PilotHelmet;
})(globalThis);
