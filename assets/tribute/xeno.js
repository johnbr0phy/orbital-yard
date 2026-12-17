/* Anatomical studies for non-humanoid crews. Each organism and
   its pressure saddle form one continuous assembly in pilot space. */
(function(root){
'use strict';
const {PI,sin,cos,abs,hypot}=Math, TAU=2*PI;
const add=(a,b,k=1)=>[a[0]+k*b[0],a[1]+k*b[1],a[2]+k*b[2]];
const sub=(a,b)=>add(a,b,-1);
const unit=a=>{const s=1/(hypot(...a)||1);return a.map(x=>x*s);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const C=c=>[c,'ceramic'], M=c=>[c,'metal'], L=c=>[c,'light'], G=c=>[c,'glass'];
const steel=M('#788c99'), seal=['#101720','rubber'], slate=M('#394758'),
      gold=M('#d7a358'), ivory=C('#eae1c5'), dark=M('#202637');
const palettes={
 // mantle, flank, spine, metal, luminescence, pupil
 1:['#58a696','#215e63','#a7d3ac','#d19679','#49ffcd','#ff9e26'],
 2:['#a29edb','#47316c','#d1c1f3','#bab6e2','#bf71ff','#72edff'],
 4:['#efe4bf','#364960','#fff5d5','#daa353','#ffb045','#87eeff'],
 8:['#413953','#221e35','#696386','#857693','#b153fa','#ff4132'],
 17:['#bf858e','#624267','#f4d1aa','#d1a26b','#ff9763','#ffe4a1'],
 21:['#873d56','#42223d','#ecdaa3','#ac8060','#c3fb37','#ffad23'],
 23:['#e3f4f1','#1b656b','#fafefd','#96ccd4','#26ffdc','#a4ffff'],
 24:['#ac5e36','#45201f','#e3b376','#b77941','#ff431c','#ffac31'],
 25:['#9853bd','#452454','#df9af1','#834496','#bbf733','#e9ff6d'],
 26:['#8c9464','#464e35','#c2b886','#cb9a32','#ebaa29','#ffdc72'],
 27:['#f1e7cf','#103d76','#fff8e6','#1373d1','#35efd9','#9beeff']
};
function PilotXeno(p){
 const r=p.race, mesh=[];
 // The renderer can pan the sense organs and their attached plates
 // without swinging the seat, dorsal fins or supporting limbs.
 let joint='body';
 if(!palettes[r])return mesh;
 const [a,b,c,d,e,f]=palettes[r], shell=C(a), flank=C(b), bone=C(c),
       trim=M(d), glow=L(e), iris=L(f), glass=G(b);
 const mark=i=>p.marks?.[i]??.5, sides=[-1,1];
 const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(TAU*i/n,i));
 function tri(a,b,c,m,flat=false){
   const face={v:[a,b,c],col:m[0],material:m[1],joint};
   if(flat){const n=unit(cross(sub(b,a),sub(c,a)));face.n=[n,n,n];}
   mesh.push(face);
 }
 function join(a,b,m,flat=false){
   for(let i=0;i<a.length;i++){
     const j=(i+1)%a.length, paint=typeof m==='function'?m(i):m;
     tri(a[i],a[j],b[j],paint,flat);tri(a[i],b[j],b[i],paint,flat);
   }
 }
 function cap(row,end,m,flat=false,reverse=false){
   row.forEach((v,i)=>{
     const next=row[(i+1)%row.length];
     if(reverse)tri(end,next,v,m,flat);else tri(end,v,next,m,flat);
   });
 }
 // Section planes track the spine. A transported normal keeps the
 // contrasting ridges on the same side around a bend.
 function sweep(pts,m,n=8,ratio=1,pattern=null,flat=false){
   let prev,u;
   pts.forEach(([x,y,z,w,col],i)=>{
     const o=[x,y,z],t=unit(sub(pts[Math.min(i+1,pts.length-1)],pts[Math.max(0,i-1)]));
     if(!u)u=abs(t[2])>.94?[0,1,0]:[0,0,1];
     const v=unit(cross(t,u));u=unit(cross(v,t));
     const row=ring(n,h=>add(add(o,u,w*ratio*cos(h)),v,w*sin(h)));
     if(!i)cap(row,o,m,flat,true);
     else join(prev,row,pattern?j=>pattern(j,col||m,i):col||m,flat);
     if(i===pts.length-1)cap(row,o,col||m,flat);
     prev=row;
   });
 }
 // Mantles and pressure rings are built from tilted horizontal sections.
 function mantle(rows,n=18,pattern=null,flat=false){
   let prev;
   rows.forEach(([y,w,h,z,m,tilt=0],i)=>{
     const row=ring(n,t=>[w*sin(t),y+tilt*cos(t),z+h*cos(t)]);
     if(!i)cap(row,[0,y,z],m,flat,true);
     else join(prev,row,pattern?j=>pattern(j,m,i):m,flat);
     if(i===rows.length-1)cap(row,[0,y,z],m,flat);
     prev=row;
   });
 }
 // Turned sockets wrap curved, reflective corneas. Recessed apertures
 // have a luminous iris and a narrow dark pupil optically in front.
 function eye(o,rx,ry,yaw,roll=0,n=16,style=0){
   const t=[sin(yaw),0,cos(yaw)],u=[cos(yaw),0,-sin(yaw)],v=[0,1,0];
   const point=(x,y,z)=>add(add(add(o,t,z),u,x*cos(roll)-y*sin(roll)),v,x*sin(roll)+y*cos(roll));
   const depth=Math.min(rx,ry);
   const profile=style===1?
     [[1.24,-1.25,seal],[1.12,-.02,trim],[.92,.09,flank],[.77,.22,glass],[.55,.33,glass],[.16,.39,iris]]:
     [[1.36,-.85,flank],[1.29,-.16,flank],[1.2,.02,shell],[1.12,.1,trim],
      [1.03,.1,seal],[.99,.14,glow],[.95,.16,seal],[.85,.31,glass],
      [.64,.45,glass],[.5,.51,glass],[.44,.53,iris],[.3,.55,iris],[.21,.57,seal]];
   let prev;
   for(const [w,z,m] of profile){
     const row=ring(n,h=>point(rx*w*cos(h),ry*w*sin(h),z*depth));
     if(prev)join(prev,row,m);
     else cap(row,point(0,0,z*depth),flank,false,true);
     prev=row;
   }
   cap(prev,point(0,0,(style===1?.41:.59)*depth),style===1?iris:glass);
 }
 function reflect(s){return list=>list.map(([x,...rest])=>[s*x,...rest]);}
 const ridge=(j,m)=>j===0?bone:j===7?trim:j===4?flank:m;
 const piping=(j,m)=>j===0?glow:j===5?steel:m;
 if(r===26){
   // A broad grey uniform with striped shoulder yokes and a numbered brass tab.
   const coat=['#39404b','cloth'],yellow=C('#f7b815'),hide=[a,'skin'],fold=[b,'skin'];
   mantle([[-151,92,48,-10,coat],[-91,96,51,-9,coat],[-66,88,43,-7,coat],
     [-51,68,37,-8,steel],[-50,63,36,-8,seal],[-45,58,35,-7,yellow],[-20,46,31,-8,coat]],24);
   for(const s of sides){
     const R=reflect(s);
     sweep(R([[6,-126,41,6],[20,-95,42,12],[46,-65,34,15],[64,-57,20,15],
       [87,-64,11,14],[96,-82,6,7]]),coat,8,.48,(j,m,i)=>i===2?steel:i>=4&&j%2?seal:yellow,true);
     sweep(R([[8,-137,43,2],[18,-105,45,4],[41,-76,41,4],[48,-70,36,2]]),slate,6,1,piping);
   }
   for(let i=0;i<3;i++)sweep([[42,-88-i*6,41,2],[69,-85-i*6,30,2]],i===0?yellow:steel,6);
   joint='head';
   const w=49+mark(1)*10,h=39+mark(2)*12,x=17+mark(3)*8;
   mantle([[-51,24,18,8,fold],[-45,41,32,8,hide],[-38,w-2,38,8,fold],
     [-29,w,40,7,hide],[-15,w+1,40,4,hide],[1,w-2,38,1,hide],[18,w-7,36,-1,hide],
     [h-7,36,30,-3,hide],[h,22,20,-5,hide],[h+2,8,9,-5,hide]],28);
   for(const s of sides){
     const R=reflect(s);
     eye([s*x,10,36],8,5,s*.27,s*.13,14);
     sweep(R([[3,14,39,5],[x-4,19,36,8],[x+8,19,33,9],[42,15,20,6],[w,9,3,2]]),hide,10,.85);
     sweep(R([[10,-5,39,4],[28,-8,35,10],[41,-15,26,12],[45,-29,22,9],[32,-41,20,2]]),hide,9);
     sweep(R([[2,-22,48,2],[14,-24,46,3],[29,-30,39,2],[38,-36,31,.6]]),seal,8);
     sweep(R([[0,-28,48,4],[13,-29,46,5],[28,-34,40,4],[36,-37,30,.4]]),fold,8);
     for(let k=0;k<3;k++)sweep(R([[0,26+5*k,35-2*k,1.5],[21,25+5*k,31-2*k,1.7],
       [30,23+4*k,24-2*k,.5]]),fold,6);
     sweep(R([[w-9,3,2,9],[w+2,6,4,7],[w+8,12,1,3],[w+6,-9,2,4],[w-4,-12,1,6]]),hide,8);
   }
   sweep([[0,22,31,6],[0,9,40,9],[0,-5,47,13+mark(5)*4],[0,-13,47,12],[0,-16,45,6]],hide,12);
   for(const s of sides)sweep([[s*6,-11,57,3],[s*9,-10,56,2]],fold,8);
   return mesh;
 }
 if(r===27){
   // A ceramic exchange collar carries light and tension signals on the same silk.
   mantle([[-139,65,41,-12,flank],[-88,70,36,-6,shell],[-77,68,35,-6,trim],
     [-72,67,35,-6,glow],[-68,60,34,-6,flank],[-54,45,31,-5,shell],
     [-48,36,29,-4,trim],[-44,30,26,-6,glow],[-24,23,18,-8,flank]],22);
   for(const s of sides){
     const R=reflect(s);
     for(let i=0;i<4;i++)sweep(R([[5,-125+i*12,35,1.5],[38,-103+i*10,33,1.6],
       [65,-77+i*6,15,2],[76,-33+i*5,-6,1]]),i===2?glow:shell,6);
     sweep(R([[48,-124,8,7],[68,-95,5,9],[77,-61,-6,7],[74,-23,-13,5],[60,4,-24,1]]),shell,8,1,piping);
   }
   if(p.species==='Human')return mesh; // The face uses the human expression rig.
   if(p.species==='Portiid'){
     const fur=C('#ad633b'),dark=C('#42291f'),tuft=C('#efd3a0'),w=43+mark(2)*6;
     for(const s of sides){
       const R=reflect(s);
       for(let k=0;k<4;k++){
         const y=37-k*24+mark(k+3)*10,x=64+k*13;
         sweep(R([[22,-26,-10,8],[46,-14-k*6,5,9],[x-5,y-8,7,7],[x,y,13,8,dark],
           [x+7,y-3,20,7,tuft],[x+22,y-26,32,5],[x+24,y-38,36,5,dark],
           [x+15,y-66,45,2],[x+8,y-71,47,.4]]),fur,8,1,(j,m)=>j===6?dark:m);
       }
     }
     joint='head';
     mantle([[-32,19,16,6,dark],[-24,35,25,4,fur],[-12,w,30,4,tuft],
       [11,w+1,36,1,dark],[24,w-4,33,-3,fur],[33,33,27,-6,tuft],[39,19,17,-8,fur]],22);
     for(const s of sides){
       const R=reflect(s);
       eye([s*16,7,38],15,15,s*.14,0,22);
       for(let k=0;k<3;k++)eye([s*(36+k*4),11+k*4,25-k*12],7-k*1.5,7-k*1.5,s*(.66+.3*k),0,12);
       sweep(R([[6,-7,29,7],[12,-18,32,10],[9,-30,37,6],[2,-34,41,.5]]),dark,9);
       sweep(R([[29,-12,13,5],[34,-25,25,8],[30,-32,38,9],[23,-26,48,10],[20,-20,51,5]]),tuft,10);
       for(let k=0;k<8;k++)sweep(R([[5+4*k,26,22-k,2],[7+4*k,35,14-k,2.5],[10+4*k,40+mark(k)*8,7-k,.4]]),k%2?fur:tuft,5);
     }
   }else if(p.species==='Octopus'){
     const coral=C('#d76e48'),shade=C('#793c4e'),peach=C('#ffb97c');
     for(const s of sides)for(let k=0;k<4;k++){
       const x=10+11*k,y=-98+9*k+mark(k)*8,z=33-k*6;
       sweep(reflect(s)([[x*.6,-3,z-12,12],[x,-27,z,12],[x+13,-45,z+8,10],
         [x+16+9*k,y+14,z+20,9],[x+7+11*k,y,z+24,7],[x-2+10*k,y+5,z+30,4],
         [x+10*k,y+14,z+31,.7]]),coral,10,.87,(j,m)=>j<2?peach:j===6?shade:m);
     }
     joint='head';
     const h=52+mark(1)*15;
     mantle([[-25,21,18,5,shade],[-11,36,29,4,coral],[4,43,32,0,coral],[21,40,34,-4,peach],
       [38,37,35,-11,coral],[h-5,28,25,-13,coral],[h,12,10,-14,peach]],28,(j,m,i)=>i>3&&j%5===1?shade:m);
     for(const s of sides){
       eye([s*31,5,26],12,10,.48*s,0,16);
       sweep(reflect(s)([[0,-10,34,2],[17,-13,33,3],[32,-10,22,2]]),glow,6);
     }
   }else{
     joint='head';
     const plumage=C('#213256'),ink=C('#12192c'),tip=68+mark(2)*13;
     mantle([[-63,23,22,-4,ink],[-40,26,26,-5,plumage],[-17,33,31,0,ink],
       [8,37,35,0,plumage],[29,33,30,-4,plumage],[46,22,20,-8,ink],[50,11,10,-9,plumage]],20);
     for(const s of sides){
       eye([s*23,12,29],8,8,s*.57,0,14);
       for(let i=0;i<7;i++){
         const x=5+4*i;
         sweep(reflect(s)([[x,-5,28-2*i,6],[x+2,-28,30-2*i,8],
           [x+5,-49,25-2*i,6],[x+14,-66+12*mark(i),20-2*i,.3]]),i%2?plumage:ink,7,.46);
       }
     }
     sweep([[0,2,22,16],[0,1,38,14],[0,-1,52,11],[0,-7,tip-5,6],[0,-16,tip,.5]],ink,9,.73);
     sweep([[0,-14,25,12],[0,-14,41,9],[0,-13,tip-5,1]],slate,9,.58);
   }
   return mesh;
 }
 if(r===23){
   // A suspended machine proxy. The optical band swivels inside a fixed cradle.
   const w=(p.bridgeDuty?43:35)+mark(1)*7;
   mantle([[-131,56,36,-9,flank],[-95,48,32,-8,trim],[-82,59,37,-6,shell],
     [-77,60,37,-6,glow],[-73,52,33,-6,flank],[-70,38,24,-6,glass]],24);
   for(const s of sides){
     const path=Array.from({length:20},(_,i)=>{
       const t=i*PI/20;
       return [s*(w+19)*sin(t),-73*cos(t),-12+s*cos(t)*19,1+5*sin(t)];
     });
     sweep(path,shell,8,1,(j,m)=>j===0?glow:j===7?flank:m);
     sweep(reflect(s)([[18,-86,22,2],[47,-75,14,3],[62,-54,-5,2.5],[69,-26,-17,.5]]),trim,6,.8,piping);
   }
   joint='head';
   mantle([[-40,7,7,0,glow],[-34,22,21,0,trim],[-24,w*.83,31,0,shell],
    [-12,w,35,0,shell],[-10,w+1,36,0,glow],[0,w+2,37,0,glass],
    [10,w+1,36,0,glass],[12,w,35,0,glow],[26,w*.8,29,0,shell],
    [34,22,17,0,shell],[37,12,11,0,trim],[38,6,5,0,glow]],28);
   eye([0,0,37],14,9,0,0,20);
   for(const s of sides){
     eye([s*29,0,31],5,5,s*.57,0,10,1);
     for(let i=0;i<3;i++){
       const x=13+i*7;
       sweep(reflect(s)([[x,16,30-i*3,.8],[x-4,24,25-i*3,1],[x-8,32,18-i*3,.4]]),flank,5);
     }
   }
   return mesh;
 }
 if(r===25){
   // An inflated mantle and a hanging skirt of eight arms. Only the upper
   // sense organs turn, leaving the tentacles free of the head pivot.
   const w=56+mark(2)*9;
   for(const s of sides){
     const R=reflect(s);
     for(let k=0;k<4;k++){
       const x=8+10*k,z=28-11*k,y=-114+7*k+mark(k+3)*13;
       sweep(R([[x,-8,z,10],[x+11,-29,z+4,11],[x+21+7*k,-50,z+14,9],
         [x+24+7*k,-66,z+22,8,trim],[x+22+7*k,-70,z+23,7,glow],
         [x+18+6*k,y+14,z+27,6],[x+4+5*k,y,z+34,4],[x-3+4*k,y+2,z+37,2],
         [x+4*k,y+11,z+38,.3]]),k%2?shell:flank,8,.9,ridge);
     }
   }
   joint='head';
   mantle([[-29,13,11,4,flank],[-19,37,29,1,flank],[-9,48,35,1,shell],
     [0,w*.91,39,0,trim],[8,w,43,-1,shell],[26,w,44,-4,shell],
     [45,w*.86,36,-8,shell],[59,w*.59,26,-11,shell],[66,19,14,-11,bone],
     [69,7,6,-11,flank]],32,(j,m,i)=>i>3&&j%4===0?bone:m);
   for(const s of sides){
     const R=reflect(s),x=w-8,y=7+mark(7)*12;
     sweep(R([[21,-11,19,9],[39,-6,33,7],[x,1,40,6],[x+2,y,42,8]]),shell,10,.9,ridge);
     eye([s*(x+2),y,47],12,11,.27*s,.15*s,16);
     for(let k=0;k<4;k++)eye([s*(5+8*k),7+2*k,42-1.3*k*k],2,2,s*k*.16,0,7,1);
     sweep(R([[0,-11,36,6],[14,-14,39,8],[12,-21,43,6],[3,-30,42,.5]]),ivory,8,.73,ridge);
   }
   return mesh;
 }
 // The seat coupling widens towards the shoulders. Ribbed suspension
 // lines enter below the occipital plates and terminate in the collar.
 const base=r===8?dark:flank;
 mantle([[-139,59,37,-13,seal],[-94,67,40,-12,base],[-78,64,36,-10,base],
   [-63,55,29,-9,slate,-6],[-59,52,29,-9,trim,-6],[-56,51,28,-9,seal,-6],
   [-53,51,28,-9,shell,-6],[-48,48,27,-9,shell,-5],[-46,43,27,-8,trim,-4],
   [-43,38,26,-6,seal,-4],[-32,30,24,-6,slate],[-13,24,21,-4,base]],14);
 // The front clasp closes the fork of the harness below the throat.
 sweep([[0,-133,19,8],[0,-108,27,14],[0,-95,29,16,trim],
   [0,-76,26,14],[0,-64,19,8,trim],[0,-57,12,5]],dark,8,.54,
   (j,m)=>j===0||j===7?base:m);
 eye([0,-86,34],7.3,8.4,0,0,8,1);
 for(const s of sides){
   const R=reflect(s);
   sweep(R([[8,-98,28,6],[36,-88,24,11],[57,-70,12,14],[62,-56,-1,11,trim],
     [56,-41,-11,8,base],[42,-31,-15,4]]),shell,8,.56,ridge);
   sweep(R([[7,-109,29,3],[31,-99,27,4],[58,-85,15,5],[69,-67,1,6],
     [63,-44,-16,4],[37,-30,-22,3]]),seal,6,1,piping);
 }
 joint='head';
 if(r===24){
   // The central casque projects past a pair of swept cheek plates.
   const h=51+12*mark(3),w=39+7*mark(2);
   mantle([[-43,16,17,3,flank],[-32,28,25,4,flank],[-15,38,32,5,shell],
    [3,w,35,3,shell],[17,w,35,0,flank],[34,w*.88,31,-4,shell],
    [h-8,22,20,-9,trim],[h,9,11,-10,bone]],12,null,true);
   sweep([[0,-35,40,1],[0,-17,43,8],[0,3,40,12],[0,25,34,10],[0,43,21,8],
     [0,h+4,-1,5],[0,h-1,-24,.5]],shell,8,.88,ridge,true);
   for(const s of sides){
     const R=reflect(s);
     eye([s*22,8,32],11,6,s*.38,.19*s,14);
     sweep(R([[4,19,35,5],[21,22,31,9],[38,26,17,11],[w+10,41,-1,6],
       [w+13,h-1,-18,.4]]),shell,8,.79,ridge,true);
     sweep(R([[36,-2,10,12],[34,-16,25,12],[25,-29,37,10],[10,-38,41,4],
       [6,-31,44,.5]]),flank,8,.84,ridge,true);
     for(let i=0;i<3;i++)sweep(R([[16,-5-i*7,36,3],[30,-4-i*6,30,5],
       [46,-9-i*7,13,4],[51,-20-i*7,0,.5]]),trim,6,.76,ridge,true);
     joint='body';
     for(let i=0;i<3;i++){
       sweep(R([[4,-69-i*16,34,5],[34,-57-i*15,29,9],[60,-45-i*14,23,15],
         [79,-42-i*12,6,13],[91,-46-i*10,-18,2]]),shell,8,.8,ridge,true);
     }
     joint='head';
   }
 }
 if(r===1){
   // Squid mantle. A nacreous central seam descends to the siphon.
   const rose=C('#a15568'),jade=C('#357e76');
   mantle([[-29,20,19,2,flank],[-20,33,31,3,jade],[-8,40,38,2,shell],
     [7,42,39,1,shell],[20,43,38,-2,shell],[37,39,34,-7,shell],
     [50,31,28,-12,shell],[58,21,19,-14,shell],[62,9,10,-17,bone]],24,
     (j,m,i)=>i>3&&[1,22,7,16].includes(j)?jade:i>3&&(j===0||j===23)?bone:m);
   sweep([[0,-13,35,7],[0,0,40,9],[0,15,39,6],[0,32,31,4],[0,48,19,2],[0,59,1,.4]],jade,8,.55,piping);
   for(const s of sides){
     const R=reflect(s);
     for(let k=0;k<3;k++){
       sweep(R([[30,15+k*9,-7,9],[47-k*2,20+k*8,-13,11],[56-k*3,31+k*8,-23,6],[60-k*4,45+k*7,-38,.5]]),k===1?rose:jade,8,.46,ridge);
     }
     eye([s*32,3,31],14,12,s*.65,s*.15,18);
     sweep(R([[5,6,39,2],[17,16,36,5],[31,20,28,5],[42,16,17,5],[46,6,6,2]]),shell,8,.75,ridge);
     for(let k=0;k<3;k++){
       const x=11+5*k;
       eye([s*x,24+k*2,34-k*2.7],2.1,2.1,s*.4,0,6,1);
     }
     for(let k=0;k<4;k++){
       const x=6+k*10,z=41-k*k*2.8,l=88+mark(1+k)*14-k*3;
       const path=R([[x,-10,z-12,9],[x+1,-21,z+3,9],[x+3,-32,z+8,8],
         [x+4,-36,z+9,8.4,trim],[x+5,-39,z+10,8.1,seal],[x+6,-41,z+10,8,trim],
         [x+5+k*3,-53,z+8,7],[x+4+k*4,-65,z+6,5.6],
         [x+1+k*4,-l+10,z+10,3.7],[x-3+k*4,-l,z+16,2],[x-6+k*3,-l+1,z+20,.35]]);
       sweep(path,k%2?jade:shell,8,1,(j,m,i)=>i>6&&j===1?rose:i>6&&j===0?bone:m);
     }
   }
   eye([0,-11,44],5.2,4,0,0,10,1);
   joint='body';
   for(const s of sides){
     sweep(reflect(s)([[30,-43,7,7],[37,-56,23,9],[29,-72,30,7],[9,-84,29,3]]),jade,6,.82,piping);
   }
 }
 if(r===2){
   // Cut prisms grow in opposing fans from a shared geode.
   const violet=C('#7853ae'),ice=C('#eee2ff');
   function prism(start,end,width,rotation,shade){
     const t=unit(sub(end,start)),h=unit(cross(t,[0,0,1])),v=cross(t,h);
     const point=u=>add(start,sub(end,start),u);
     let prev;
     const faces=[violet,shell,ice,shade,flank,shade];
     for(const [u,w,m] of [[0,.44,flank],[.18,1,dark],[.24,1.02,trim],[.27,1,glow],
       [.32,1,flank],[.72,.86,null],[.79,.74,shade]]){
       const row=ring(6,q=>add(add(point(u),h,cos(q+rotation)*width*w),v,sin(q+rotation)*width*w*.85));
       if(prev)join(prev,row,m||((j)=>faces[j]),true);
       else cap(row,start,flank,true,true);
       prev=row;
     }
     cap(prev,end,shade,true);
   }
   mantle([[-48,21,25,-3,flank],[-19,42,33,1,violet],[12,38,34,0,flank],[34,20,22,-3,shell]],8,null,true);
   prism([0,-8,6],[0,64,-10],21,.3,ice);
   for(const s of sides){
     const R=reflect(s);
     [[12,0,-9,30,52,-27,16],[24,-18,-8,57,31,-6,15],
      [29,-30,-7,71,5,-14,12],[8,-3,1,30,43,21,12],
      [16,5,7,57,-32,17,14],[3,-3,14,27,-55,27,13],
      [33,-87,6,74,-24,2,12],[16,-109,19,57,-46,26,10],
      [4,-101,24,28,-51,35,8]].forEach(([x,y,z,X,Y,Z,w],i)=>{
       joint=i<6?'head':'body';
       prism([s*x,y,z],[s*X,Y+mark(i)*5,s*2+Z],w,.16+i*.27,i%3===0?ice:shell);
     });
     joint='body';
     for(let i=0;i<3;i++){
       const x=51-i*13,y=-41-i*11;
       sweep(R([[5,-109+i*8,28,2],[x*.6,y-24,30,3.8],[x,y,21,3],
         [x+5,y+9,14,.5]]),trim,5,.72,piping,true);
     }
     joint='head';
     sweep(R([[0,-40,31,2],[16,-26,34,4],[33,-2,32,5],[20,20,32,4],[0,37,28,1]]),trim,6,.8,piping,true);
   }
   prism([0,-4,22],[0,-63,39],13,.18,ice);
   prism([0,-6,21],[0,42,34],12,.1,ice);
   for(const s of sides){
     const R=reflect(s);
     sweep(R([[4,-39,39,1],[23,-18,35,2.8],[32,1,34,3],[18,21,35,2],[4,32,36,.5]]),trim,6,.7,piping,true);
     for(let k=0;k<3;k++){
       const y=-18+k*11;
       prism([s*18,y,13],[s*(45-k*4),y+19,30-k],6,.55+k*.4,violet);
     }
   }
   eye([0,-3,39],19,14,0,PI/4,14);
   for(const s of sides)eye([s*27,-4,32],4,5,s*.5,0,8,1);
 }
 if(r===4){
   // Seven resonators spiral out of a pearl shell. A thin gold hoop
   // ties their roots together, behind the listening aperture.
   mantle([[-42,15,20,0,flank],[-27,32,32,0,flank],[-5,37,35,0,ivory],
    [15,32,31,0,ivory],[26,21,24,0,shell],[32,9,9,0,trim]],18);
   const hoop=Array.from({length:33},(_,i)=>[51*cos(i*PI/16),51*sin(i*PI/16)-5,-11,1.75]);
   sweep(hoop,gold,5);
   for(let i=0;i<7;i++){
     const angle=i*TAU/7+mark(1)*.25;
     const at=(d,twist,z,w,m)=>[1.14*d*cos(angle+twist),-6+.91*d*sin(angle+twist),z,w,m];
     const path=[at(20,-.2,6,8),at(30,-.13,6,12),at(40,0,6,14),at(44,.06,5,13,trim),
       at(51,.15,3,11),at(60,.24,-2,7),at(68,.29,-9,4),at(75,.3,-19,.35)];
     sweep(path,ivory,8,.53,(j,m)=>j===7?gold:j===0?flank:m);
     sweep([at(24,-.16,18,2),at(36,-.05,15,3),at(49,.13,11,1.7),at(59,.24,4,.4)],gold,5,1,piping);
     sweep([at(27,.15,-5,3),at(45,.44,-7,4),at(55,.55,-3,2),at(61,.57,3,.3)],trim,5);
     eye(at(32,-.1,19).slice(0,3),4.5,3.6,0,angle,7,1);
   }
   eye([0,-5,36],22,22,0,0,24);
   for(let i=0;i<21;i++){
     const q=i*TAU/21;
     sweep([[24*cos(q),-5+24*sin(q),38,1.1],[29*cos(q),-5+29*sin(q),32,1.8],
       [31*cos(q),-5+31*sin(q),23,.7]],i%3?trim:ivory,4);
   }
   joint='body';
   for(const s of sides){
     const R=reflect(s);
     for(let i=0;i<3;i++){
       sweep(R([[6,-80-i*9,28,3],[23+i*6,-71-i*8,24,5],
         [36+i*6,-51-i*8,17,4],[33+i*6,-35-i*8,6,1]]),i===1?trim:ivory,6,.78,ridge);
     }
   }
 }
 if(r===8){
   // Eight jointed feelers cradle the dark thorax. Ceramic greaves
   // alternate with polished tendon sheaths over the flexing joints.
   const obsidian=M('#252334'),edge=M('#655b77'),vein=C('#8b3a56');
   mantle([[-42,30,25,-7,flank],[-21,27,24,2,obsidian],[-7,32,32,4,dark],
     [5,42,37,2,flank],[23,44,36,-3,obsidian],[38,36,30,-10,shell],
     [48,23,22,-12,shell],[51,8,13,-12,edge]],18,
     (j,m,i)=>i>4&&(j===2||j===15)?edge:m);
   for(const s of sides){
     const R=reflect(s);
     joint='body';
     for(let k=0;k<4;k++){
       const x=53+k*13,y=32-k*20+mark(k)*7,z=-30+k*10;
       const path=R([[21,-10-k*11,-12,8],[x-9,y-7,z,5],[x,y,z,7,edge],
         [x+4,y-5,z+1,6,flank],[x+6,y-10,z+3,5,trim],
         [x+8,y-29,z+10,4],[x+7,y-63,z+21,3],[x+1,-109,z+34,.4]]);
       sweep(path,obsidian,6,.88,(j,m,i)=>j===0&&i<4?vein:j===5?edge:m,true);
       sweep(R([[26,-11-k*11,-10,2],[x-9,y-10,z+4,1.5],[x-5,y-9,z+5,.3]]),edge,4);
     }
     joint='head';
     for(let k=0;k<3;k++){
       const x=8+11*k;
       sweep(R([[x,24-k*3,21,5],[x+3,37-k*4,12,8],[x+7,47-k*4,-3,6],
         [x+10,60-k*6,-24,.4]]),obsidian,6,.78,(j,m)=>j===0?edge:m,true);
     }
     // The lid arches over clustered main and satellite eyes.
     sweep(R([[2,23,36,2],[14,29,31,5],[31,29,22,8],[42,23,12,7],[46,14,0,2]]),shell,8,.76,ridge);
     eye([s*13,10,38],10,9,s*.24,s*.24,14);
     eye([s*32,14,27],6,6,s*.72,0,12,1);
     eye([s*27,-1,30],4,4,s*.68,0,10,1);
     eye([s*37,3,21],3,3,s*.94,0,8,1);
     sweep(R([[22,-7,21,11],[26,-17,34,10],[22,-27,44,7,edge],
       [13,-34,51,4,bone],[5,-30,52,.3,bone]]),shell,8,.9,ridge);
     sweep(R([[26,-21,2,7],[45,-12,22,7],[50,-11,29,5,trim],
       [51,-12,34,5,seal],[47,-29,42,4],[36,-40,48,2],[31,-38,49,.35]]),obsidian,6,1,piping);
     joint='body';
     for(let i=0;i<4;i++){
       sweep(R([[7,-40-i*9,18,3],[23,-33-i*9,15,5],[36,-22-i*9,3,4],
         [35,-18-i*9,-8,2]]),i%2?edge:obsidian,6,.8);
     }
   }
   joint='head';
   sweep([[0,-23,26,4],[0,-12,37,9],[0,2,40,6],[0,24,35,4],[0,44,13,2]],shell,8,.7,piping);
 }
 if(r===17){
   // A tall translucent seed case cradled by nested pairs of vanes.
   const copper=M('#9a6056'),peach=C('#f0b28d'),plum=C('#784766');
   mantle([[-62,23,21,-7,plum],[-39,34,29,-5,plum],[-11,36,32,-2,shell],
     [17,30,28,-6,shell],[39,20,20,-14,bone],[54,7,9,-19,peach]],18,
     (j,m)=>j%3===0?copper:m);
   for(const s of sides){
     const R=reflect(s);
     joint='body';
     for(let i=0;i<4;i++){
       const x=39+i*13,y=56+8*mark(2+i)-13*i;
       sweep(R([[16,-55-i*4,-8,6],[27+i*4,-37-i*5,-12,11],[x-7,-1-i*9,-16,13],
         [x+3,20-i*10,-19,11],[x+4,y-13,-18,6],[x,y,-11,.35]]),
         i%2?peach:plum,8,.64,(j,m)=>j===0?bone:j===7?gold:j===1?copper:m);
       sweep(R([[17,-52-i*4,0,1],[27+i*4,-37-i*5,-2,2],[x-7,-1-i*9,-6,1.8],
         [x+3,20-i*10,-10,1.4],[x+4,y-13,-12,.35]]),glow,4);
       // Hooked upper filaments grow back towards the seed.
       sweep(R([[x-7,-1-i*9,-15,2],[x-3,18-i*10,-9,3],
         [x-6,y-20,1,1.5],[x-13,y-14,7,.3]]),trim,5);
     }
     for(let i=0;i<3;i++){
       const x=33+i*13;
       sweep(R([[4,-55-i*17,24,5],[x,-38-i*13,19,8],[x+14,-24-i*14,11,6],
         [x+17,-11-i*13,3,2],[x+15,-7-i*13,-5,.3]]),peach,8,.65,ridge);
     }
     joint='head';
     sweep(R([[2,-43,27,3],[18,-24,31,7],[23,0,27,7],
       [20,23,20,8],[10,47,6,5],[1,62,-4,.5]]),bone,8,.68,(j,m)=>j===0?trim:j===7?copper:m);
     for(let i=0;i<5;i++){
       const q=i*.51-1;
       eye([s*22*cos(q),31*sin(q),31.5-11*q*q],2.2,2.8,s*.31,0,6,1);
     }
   }
   eye([0,0,33],14,24,0,0,20);
   joint='body';
   for(let k=0;k<3;k++){
     const y=-39-k*14;
     eye([0,y,33],5-k,8-k,0,0,10,1);
     sweep([[0,y+7,26,3],[0,y,30,6],[0,y-10,27,3]],copper,6);
   }
 }
 if(r===21){
   // A deep crimson, ribbed mantle guards a pale insect head.
   const russet=C('#ab4146'),marrow=C('#bc9267'),wine=C('#612d48');
   mantle([[-48,17,19,9,flank],[-36,26,24,11,marrow],[-12,34,34,5,flank],
    [10,43,37,-2,wine],[32,44,35,-11,shell],[47,36,31,-22,shell],
    [54,17,18,-28,russet]],18);
   for(const s of sides){
     const R=reflect(s);
     joint='head';
     for(let k=0;k<4;k++){
       const y=13+k*9,z=35-12*k;
       sweep(R([[1,y,z,5],[14,y+7,z-1,9],[33,y+10,z-11,11],
        [45,y+4,z-25,8],[50,y-5,z-39,4],[47,y-12,z-48,.4]]),
        k%2?shell:wine,8,.95,(j,m)=>j===0?russet:j===4?flank:m);
     }
     sweep(R([[6,18,29,7],[15,17,35,7],[33,23,28,9],[44,34,11,6],[52,49+12*mark(4),-7,.35]]),marrow,8,.66,ridge);
     sweep(R([[28,23,18,4],[40,39,11,3],[55,51,20,2],[62+8*mark(2),53,34,1],[65+10*mark(2),45+10*mark(3),45,.35]]),flank,6,1,piping);
     eye([s*24,4,32],13,8,s*.57,s*.48,16);
     eye([s*35,-7,21],6,4,s*.8,s*.35,10,1);
     sweep(R([[13,-12,27,8],[28,-18,32,10],[40,-20,42,7],
       [43,-27,49,7,marrow],[36,-38,55,5,bone],[21,-45,59,3,bone],[11,-42,60,.3,bone]]),marrow,8,.88,ridge);
     sweep(R([[14,-12,37,6],[18,-21,43,6],[16,-29,47,5],[6,-35,51,.3]]),bone,6,.9);
     for(let k=0;k<4;k++){
       sweep(R([[30,-17-k*6,13,5],[35,-15-k*6,23,4],[31,-12-k*6,33,.4]]),k%2?bone:marrow,6,.68);
     }
     joint='body';
     // Paired wing covers sweep forward from the dorsal harness.
     sweep(R([[34,-83,-5,14],[61,-61,-7,17],[76,-36,2,12],[79,-9,8,8],[74,10,19,4],[64,18,27,.5]]),
       wine,8,.84,(j,m)=>j===0?russet:j===7?shell:j===5?bone:m);
     for(let k=0;k<4;k++){
       sweep(R([[5,-57-k*11,23,5],[31,-49-k*10,20,7],[48,-36-k*10,12,5],
         [54,-32-k*10,-2,.4]]),k%2?marrow:bone,6,.65);
     }
   }
   joint='head';
   sweep([[0,-32,36,3],[0,-19,41,9],[0,-5,41,13],[0,10,38,10],[0,27,28,6],[0,44,6,2]],bone,8,.76,
     (j,m)=>j===0?marrow:m);
   for(let k=0;k<3;k++){
     sweep([[0,12+k*13,32-k*10,6],[0,20+k*12,34-k*10,7],
       [0,30+k*10,26-k*10,4],[0,39+k*11,8-k*10,.5]],russet,6,.85);
   }
 }
 return mesh;
}
root.PilotXeno=PilotXeno;
if(typeof module==='object'&&module.exports)module.exports=PilotXeno;
})(globalThis);
