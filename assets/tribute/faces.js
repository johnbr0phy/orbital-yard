/* Bridge crew. All lengths are in pilot space, +Z forward. Each section
   describes one continuous surface round the head, including the nose. */
(function(root){
'use strict';
const {PI,sin,cos,abs,sqrt,exp,hypot,min,max}=Math;
const sides=[-1,1],range=(n,f)=>Array.from({length:n},(_,i)=>f(i));
const mix=(a,b,t)=>a+(b-a)*t, sat=x=>max(0,min(1,x)), bell=x=>exp(-x*x);
const unit=v=>{let r=hypot(...v)||1;return v.map(c=>c/r);};
const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
const tint=(a,b,t)=>'#'+[1,3,5].map(i=>Math.round(mix(parseInt(a.slice(i,i+2),16),parseInt(b.slice(i,i+2),16),t)).toString(16).padStart(2,'0')).join('');
function PilotFace(p){
 const mesh=[],s=p.species,r=p.race,m=p.marks;
 const rom=s==='Romulan',pointed=rom||s==='Vulcan'||p.substrate==='Vulcan',blue=s==='Andorian',rock=s==='Jem’Hadar',
       tails=s==="Twi'lek",mon=s==='Mon Calamari',sul=s==='Sullustan';
 const boneCrest=s==='Minbari',pale=s==='Engineer',cyborg=s==='Borg',warrior=s==='Klingon';
 const soft=m[5]>.54&&!rock&&!warrior&&!pale, firm=pointed||rock||warrior||pale||m[3]>.61;
 const older=sat((p.age-.61)/.31),stern=firm?.55+.45*m[3]:sat(m[3]*.99-.11);
 const skin=boneCrest?'#d5c0ad':pale?'#d3d9d5':cyborg?'#a8b2a7':warrior?'#a97458':
   blue?'#68badd':rock?'#a49e98':tails?['#84c083','#cc8166','#75bfc7'][p.seed%3]:
   mon?['#c47d55','#b85e47','#bd9971','#a16b57'][p.seed%4]:sul?tint(p.skin,'#c37c5a',.55):tint(p.skin,'#ffb38b',.11);
 const crease=tint(skin,'#3c1723',.47),shade=tint(skin,'#3b1625',.23),
   blush=tint(skin,'#a43440',.22),bone=tint(skin,'#efe2c7',.35),ink='#241721';
 const hair=blue?'#e3edf2':rom?'#242336':warrior?'#261b23':p.age>.8?'#aea496':p.hair>.87?'#d19b5a':
   p.hair>.73?'#9a492a':p.hair>.54?'#64402f':p.hair>.26?'#32232a':'#191925';
 const brow=pale?'#97a4a2':boneCrest?'#897068':cyborg?'#59605d':rock?'#514546':tint(hair,ink,blue?.16:.47),
   lights=tint(hair,'#ffd9ae',.17),iris=pale?'#243136':blue?'#69cbe6':warrior?'#ac7b42':p.iris;
 const tri=(a,b,c,col,material='skin')=>mesh.push({v:[a,b,c],col,material});
 function join(a,b,col,closed=false,mat){
   for(let i=0;i<a.length-(closed?0:1);i++){
     let j=(i+1)%a.length,k=typeof col==='function'?col(i):col;
     tri(a[i],a[j],b[j],k,mat);tri(a[i],b[j],b[i],k,mat);
   }
 }
 function cap(a,c,col,mat,flip=false){
   a.forEach((v,i)=>{let w=a[(i+1)%a.length];tri(c,flip?w:v,flip?v:w,col,mat);});
 }
 const circle=(n,fn)=>range(n,i=>fn(2*PI*i/n,i));
 function sweep(points,col,n=7,flat=1,mat='skin',streak=false){
   let old,u;
   points.forEach(([x,y,z,w],j)=>{
     let a=points[max(j-1,0)],b=points[min(j+1,points.length-1)],c=[x,y,z],
         d=unit(c.map((_,i)=>b[i]-a[i]));
     if(!u)u=abs(d[2])<.95?[0,0,1]:[0,1,0];
     const v=unit(cross(d,u));u=unit(cross(v,d));
     let row=circle(n,h=>c.map((q,i)=>q+w*(flat*u[i]*cos(h)+v[i]*sin(h))));
     if(old)join(old,row,streak?i=>i===0?lights:col:col,true,mat);
     else cap(row,c,col,mat,true);
     if(j===points.length-1)cap(row,c,col,mat);
     old=row;
   });
 }
 function oval(x,y,z,a,b,c,col,n=10,k=6,mat){
   let old;
   for(let j=1;j<k;j++){
     let h=PI*j/k,row=circle(n,t=>[x+a*sin(t)*sin(h),y-b*cos(h),z+c*cos(t)*sin(h)]);
     if(old)join(old,row,col,true,mat);else cap(row,[x,y-b,z],col,mat,true);
     if(j===k-1)cap(row,[x,y+b,z],col,mat);
     old=row;
   }
 }
 const jaw=(p.jaw-.94)*18+(soft?-2:1.6),chin=(p.chin-1)*7,cheek=(p.cheeks-1)*7;
 const eyeX=15.25+(p.eyeSpace-1)*7,eyeY=3.4+m[8]*2,eyeW=8.45+(p.eyes-1)*3,
   eyeH=3.18-.68*stern-.26*older+(soft?.35:0)+(p.eyes-1)*1.1,
   tilt=pointed?1.65:p.eyeTilt*7+.32+.65*stern;
 const noseY=-10.8-(p.noseLength-1)*5,noseW=4.3+2.65*(p.noseWidth-1),
   noseD=10.6+(p.noseBridge-1)*6+(soft?-1:1),mouthY=-23.1+(noseY+10)*.42,
   mouthW=14.1+(p.mouthWidth-1)*8,smile=mix(2.35+m[0]*2.25,-2.45,stern);
 // y, half breadth, depth at the temples, front and rear silhouettes.
 const cuts=[[-47,3,21,24,18],[-46,8+chin,19,29,12],[-43,15+chin,16,33,4],
   [-39,21+jaw*.8,11,34,-8],[-34,25+jaw,7,33,-17],[-30,27+jaw,4,32,-23],
   [-26,28+jaw,2,33,-28],[-23,29+jaw*.9,1,33.4,-30],[-20,30+jaw*.78,1,34,-32],
   [-17,31+jaw*.61,0,34.5,-34],[-15,31.7+jaw*.51,0,34.5,-35],[-13,32.4+jaw*.38+cheek*.31,0,34,-36],
   [-11,33+jaw*.19+cheek*.55,0,34,-37],[-9,33.8+cheek*.81,0,34,-38],[-6,34.5+cheek,0,34,-39],
   [-3,35+cheek,0,34,-40],[0,35+cheek*.7,0,34,-40],[3,35,0,34,-40],[6,34.7,0,34,-40],
   [9,34.5,0,34,-40],[12,35,0,34.6,-40],[15,35,0,35,-40],[19,35,0,35,-39],
   [24,34.7,0,34.5,-38],[30,34,0,33,-36],[36,32,0,30,-33],[41,29,0,26,-29],
   [46,23,0,20,-23],[49,17,0,14,-17],[51,10,0,8,-10],[52,2,0,1.5,-2]];
 function cut(y){
   let j=1;while(j<cuts.length-1&&cuts[j][0]<y)j++;
   const a=cuts[j-1],b=cuts[j],t=sat((y-a[0])/(b[0]-a[0]));
   return a.map((q,i)=>mix(q,b[i],t));
 }
 function front(x,y,c=cut(y)){
   const X=abs(x),u=X/c[1],a=sqrt(max(0,1-u*u));
   let z=mix(c[2],c[3],a);
   // The two broad-muzzled crews have lateral sockets and a continuous
   // bridge into the muzzle. Their eyes and mouth sit on separate lobes.
   if(mon||sul||y>42||y< -45)return z;
   const socket=bell((X-eyeX)/9.8),ny=y-noseY;
   z+=a*(
     2.3*bell((X-21)/9)*bell((y+5)/6)
     -1.8*bell((X-22)/8)*bell((y+19)/9)
     -4.2*socket*bell((y-eyeY)/5.8)
     +(soft?1.5:2.6)*socket*bell((y-13)/5)
     +1.7*bell((X-8)/8)*bell((y+21)/7)
     -1.1*bell((X-13)/3)*bell((y+21)/8)
     +1.3*bell(X/9)*bell((y+38)/6)
     +noseD*bell(X/noseW)*(.93*bell((ny-1.8)/4.1)+.58*bell((ny-10)/10.2))
     +4.4*bell((X-noseW*1.22)/2.65)*bell(ny/3.05)
     +1.55*bell((X-2.3)/1.65)*bell((ny+6)/3.6)
     +(rom?3.4*bell((y-16-X*.55)/3.4):0)
   );
   return z;
 }
 const section=(c,h,d=0)=>{
   const [y,w,z,,back]=c,x=w*sin(h);
   return [x+d*sin(h),y,(cos(h)>=0?front(x,y,c):mix(z,back,-cos(h)))+d*cos(h)];
 };
 // Closely spaced meridians through the glabella, septum and lips.
 const angles=range(34,i=>(i-17)*PI/34).concat(range(10,i=>PI/2+i*PI/10));
 let prev;
 for(const c of cuts){
   const row=angles.map(h=>section(c,h));
   if(prev)join(prev,row,skin,true);else cap(row,[0,-47.4,21],skin,undefined,true);
   prev=row;
 }
 cap(prev,[0,52.2,0],skin);
 sweep([[0,-79,-6,23],[0,-63,-6,20],[0,-45,-6,19],[0,-27,-7,22],[0,-15,-4,24]],shade,18,1.06);
 for(const side of sides){
   const sign=pts=>pts.map(([x,...rest])=>[side*x,...rest]);
   const ridge=(pts,col,flat=.55,n=6)=>sweep(pts.map(([x,y,w,d=.65])=>[side*x,y,front(x,y)+d,w]),col,n,flat);
   // The pinna folds in on itself from the helix to the concha.
   if(!mon&&!boneCrest&&!pale){
     const w=(.71+.32*p.earSize)*(sul?2.15:1),tip=pointed?20:0;
     const outline=[[30,3],[31,8],[35,11],[39,12],[42,9],[43,4],[42,-3],[40,-11],[38,-15],[34,-15],[32,-11],[32,-6]];
     let old;
     for(const [rad,depth,color] of [[.76,-4,shade],[1,0,skin],[.9,3.1,skin],[.64,3.5,skin],[.5,1.3,shade],[.26,1,crease]]){
       const row=outline.map(([x,y],i)=>{
         const t=i===4?1:i===3?.43:i===5?.23:0;
         return [side*(34+w*(2+(x-36)*rad)+tip*t*.43*rad),-3+(y+3)*rad*(sul?1.62:1)+tip*t*rad,depth+2-(x-36)*.39-tip*t*.3];
       });
       if(old)join(old,row,color,true);else cap(row,[side*35,0,-5],shade,undefined,true);
       old=row;
     }
     cap(old,[side*36,-3,1],crease);
     sweep(sign([[34,-9,5,1],[37,-4,5,1.5],[38,4,4,1],[36,7,5,.1]]),skin,5);
   }
   if(!mon&&!sul){
     const eyeStart=mesh.length;
     // The two lids share the same boundary as the cornea. A clipped iris
     // slips underneath both lids instead of protruding through the face.
     const h=eyeH*(1+side*(m[2]-.5)*.21);
     const eye=(t,u,d=0)=>{
       const x=eyeX+t*eyeW,y=eyeY+tilt*t+u,z=front(x,y)+.78+2.73*(1-t*t)-.096*u*u;
       return [side*x,y,z+d];
     };
     const bound=(t,up)=>h*max(0,1-t*t)*(up?1.11-.23*t:-.83-.18*t);
     const sclera=pale?'#243337':tint('#fff2d8',iris,.18);
     let last;
     for(let i=0;i<=4;i++){
       let row=range(17,j=>{
         let t=(j-8)/8.05;
         return eye(t,mix(bound(t,false),bound(t,true),i/4));
       });
       if(last)join(last,row,i===4&&!pale?'#c5b7ac':sclera);
       last=row;
     }
     const irisStart=mesh.length;
     let ring;
     const center=-.65+side*(m[0]-.5)*2.4;
     for(const [radius,d,color] of [[3.78,.24,ink],[3.25,.36,ink],[2.05,.57,iris],[1.5,.64,'#12141e']]){
       const row=circle(18,a=>{
         let t=(center+radius*cos(a))/eyeW;
         return eye(t,min(bound(t,true),max(bound(t,false),radius*sin(a)+.38)),d);
       });
       if(ring)join(ring,row,color,true);
       ring=row;
     }
     cap(ring,eye(center/eyeW,.4,.8),'#0b111c');
     const glint=eye((center-side*1.18)/eyeW,min(h*.51,1.26),1.03);
     oval(...glint,.92,.93,.35,'#c6efff',6,3,'light');
     for(let i=irisStart;i<mesh.length;i++)mesh[i].iris=true;
     const closeLine=x=>eyeY+tilt*(abs(x)-eyeX)/eyeW-.57;
     for(let i=eyeStart;i<mesh.length;i++)mesh[i].eyeY=mesh[i].v.map(v=>closeLine(v[0]));
     for(const upper of [true,false]){
       const first=mesh.length;
       let last;
       for(const [extra,depth,color] of [[0,.65,ink],[upper&&soft?1.14:.8,.86,upper?ink:shade],[1.7,.88,upper?shade:skin],[3.8,-.18,upper?shade:skin]]){
         const row=range(17,i=>{
           const t=(i-8)/8,boundY=bound(t,upper),v=boundY+(upper?1:-1)*extra*(1.1-.6*t*t);
           const a=eye(t,boundY),x=a[0];
           const y=eyeY+t*tilt+v,pt=[x,y,mix(a[2],front(x,y),extra/3.8)+depth];
           pt.close=mix(closeLine(x),y,extra/3.8);
           return pt;
         });
         if(last)join(last,row,color);last=row;
       }
       for(let i=first;i<mesh.length;i++)mesh[i].eyeY=mesh[i].v.map(v=>v.close);
     }
     const browStart=mesh.length;
     const rise=(pointed?5:.73+2*stern)+m[1]*1.8,lift=side*(m[7]-.5)*3.8,
       by=eyeY+7.8-2.6*stern+lift,w=(1.1+.88*p.brow)*(soft?.79:1);
     ridge([[5,by,.21],[7,by+.3,w],[11,by+.8,w*1.09],[16,by+rise*.68,w],
       [21,by+rise,w*.75],[25,by+rise-(pointed?-.6:1.1),w*.47],[29,by+rise-(pointed?-1.7:3.3),.09]],brow,.52,7);
     for(let i=browStart;i<mesh.length;i++)mesh[i].brow=true;
     if(p.age>.52)ridge([[9,eyeY-4,.08],[13,eyeY-5.3,.44],[19,eyeY-5,.43],[23,eyeY-3.7,.1]],shade,.34);
     if(p.age>.7&&!rock){
       ridge([[23,eyeY-.84,.08],[26,eyeY-.61,.46],[30,eyeY+.4,.12]],crease,.42);
       ridge([[9,noseY,.1],[12,noseY-4,.34],[14,noseY-9,.37],[16,noseY-15,.12]],shade,.29);
     }
     if(p.scar>.91&&side===(m[2]>.5?1:-1)&&!rock&&!cyborg){
       // A healed cut interrupts the brow, then reappears below the eye.
       const scar=tint(skin,bone,.84);
       ridge([[21,22,.12],[20,by+rise+1,.82,1.45],[19,by+rise-1,.84,1.65],[18,eyeY+4,.06]],scar,.35);
       ridge([[17,eyeY-4,.04],[16,-3,.77],[14,-8,.09]],scar,.31);
     }
     ridge([[noseW*.57,noseY-2.25,.12],[noseW*.95,noseY-1.4,.76],[noseW*1.3,noseY-1.3,.88],[noseW*1.62,noseY-2.1,.19]],'#44232a',.4);
   }
   if(rock){
     for(let j=0;j<5;j++){
       let y=26-10*j;
       sweep(sign([[18,y,23,2],[24,y-1,24,4],[30,y-2,21,3.6],[40+j*.75,y+1,15,.2]]),bone);
     }
   }
   if(blue)sweep(sign([[16,40,3,5],[19,53,5,4],[22,65,9,2.4],[24,70,13,4.1],[25,72,17,2.8]]),skin,9);
   if(tails)sweep(sign([[16,30,-12,17],[30,27,-18,18],[42,12,-22,16],[46,-6,-19,14],[48,-28,-11,11],[53,-48,0,8],[55,-65,12,4],[53,-75,18,.5]]),skin,12);
 }
 // Distribute the lip movement across the actual width of each mouth.
 // Wider species need an arc that extends to the edge of their muzzle.
 function mouthMotion(first,width,drop){
   for(let i=first;i<mesh.length;i++){
     mesh[i].mouth=mesh[i].v.map(v=>max(.65,drop)*sat(abs(v[0])/width)**2);
   }
 }
 // Cupid's bow and a separate lip roll over the groove above the chin.
 if(!mon&&!sul){
   const mouthStart=mesh.length;
   let last;
   const lip=1.74+p.lip*(soft?1.72:.95);
   for(const [k,d,color] of [[-1.4,-.21,skin],[-.65,2.85,blush],[-.19,2.5,blush],[.15,2.47,ink],[.49,3.1,crease],[1,.15,soft?blush:shade]]){
     const row=range(25,i=>{
       let t=(i-12)/12,x=t*mouthW,u=1-t*t,
         y=mouthY+t*t*smile+t*(m[4]-.5)*3.12-.43*bell(t/.19)+lip*k*(.1+u*.9)
           +max(k,0)*(.65*bell((abs(t)-.25)/.18)-.65*bell((abs(t)-.6)/.22));
       return [x,y,front(x,y)+.48+d*u];
     });
     if(last)join(last,row,color);last=row;
   }
   // Match movement to the resting expression. A stern officer already
   // has downturned lips and only needs to tense them slightly.
   mouthMotion(mouthStart,mouthW,smile+1.3);
 }
 if(rock)sweep([[0,42,18,3],[0,32,32,5],[0,23,35,5.6],[0,12,37,4],[0,1,39,2]],bone,9);
 // A fitted hairline rises over the temples and turns down behind the
 // ears. Each lock follows the actual profile, including the crown.
 if(!rock&&!tails&&!mon&&!sul&&!pale&&!boneCrest&&!cyborg){
   const clipped=r===14,cropped=!soft&&!blue&&!pointed&&!warrior&&(p.hair<.052||p.age>.92);
   const style=clipped||cropped?0:rom?4:warrior?3:p.hairStyle;
   const part=m[2]>.5?1:-1,volume=clipped||cropped?1.2:[2.2,9,7.5,5.8,4.5][style];
   function scalp(h,t){
     const face=cos(h),sine=sin(h),a=abs(Math.atan2(sine,face));
     const line=warrior?42:rom?22:cropped?45:style===4?26:clipped?34:31+older*4;
     let low=mix(line,-20,sat((a-.7)/1.25));
     low-=12*bell((a-1.22)/.109);
     low+=4.2*bell((a-1.55)/.17);
     low+=face>0?((style===4?-3:cropped?5:2)*bell((a-.42)/.27)-2*bell(a/.17)+
       (style===2?-part*sine*11:0)):0;
     const y=mix(low,52,t),v=section(cut(y),h);
     const f=sin(t*PI*.86),rise=sat((y-22)/30);
     const w=(.95+volume*(.20+.47*f))*(1-.62*rise**4);
     return [v[0]+sine*w+part*rise**2*(style===2?6:0),y+volume*rise,
       v[2]+face*w+(style===1?6*rise**2:0)];
   }
   let last;
   for(const t of [0,.055,.16,.32,.48,.65,.79,.89,.96,1]){
     const row=circle(32,h=>scalp(h,t));
     if(last)join(last,row,hair,true,'rubber');
     else join(row.map(([x,y,z])=>[x*.84,y+1,z*.86]),row,hair,true,'rubber');
     last=row;
   }
   cap(last,[part*(style===2?6:0),52.3+volume,style===1?6:0],hair,'rubber');
   if(!clipped&&!cropped){
     const count=style===0?11:style===3?15:17;
     for(let i=0;i<count;i++){
       const h=(i/(count-1)-.5)*3.7,rand=m[i%12],curl=style===2?1.02:style===1?.49:.19;
       const w=style===0?1.9:3.2+rand*1.44;
       const pts=[0,.14,.34,.55,.76,.91,.99].map((t,j)=>{
         const angle=h+part*curl*sin(t*1.8)+.085*sin(h*4+t*3);
         const [x,y,z]=scalp(angle,t);
         const bang=(r===3||warrior||style===0||abs(h)>1)?0:style===2?12:style===4?5:3;
         const puff=bell((t-.46)/.38)*bell(h/1.1);
         return [x+(style===2?5*part*puff:0),
           y-(1-t)**6*bang*(.25+rand)+puff*(style===1?8:0),z+(style===1?5*puff:0),
           w*[.06,.76,1,1.18,1,.6,.09][j]];
       });
       const col=abs(h)>1&&older>.25?tint(hair,'#beb6ac',older*.8):i%4===1?tint(hair,'#140e22',.22):hair;
       sweep(pts,col,6,.69,'rubber',i%3===1);
     }
     if(style===3||warrior){
       for(const a of sides)for(let i=0;i<3;i++){
         const x=29-i*6,z=-16-i*7;
         sweep([[a*(x-4),29,z,6],[a*x,10,z,10],[a*(x+2),-12,z,9],
           [a*(x+4),-34,z+5,8],[a*(x+5),-52,z+12,6],[a*(x+8),-65-i*4,z+15,.2]],hair,7,.91,'rubber',i===1);
       }
     }
   }
   if(!soft&&!rom&&(p.beard>.56||warrior)){
     const full=p.beard>.75||warrior,deep=tint(hair,ink,.22);
     if(full){
       let old;
       const length=warrior?9:2+m[6]*6;
       function beard(h,t){
         const a=abs(h),high=-29+23*sat((a-.31)/(warrior?.81:.96))+10*bell((a-1.39)/.16)
           +2.7*bell(h/.17)+.74*sin(h*27);
         const low=-46+14*a*a;
         const [x,y,z]=section(cut(mix(high,low,t)),h,1.14+t*(.83+length*.22));
         return [x,y-t*t*length,z];
       }
       for(const t of [0,.2,.5,.78,.93,1]){
         const row=range(35,i=>beard((i-17)*.087,t));
         if(old)join(old,row,deep);
         old=row;
       }
       cap(old,[0,-44,7],deep);
       // Tapered ribbons follow the surface so the whiskers share the
       // lighting of the jaw, including at the underside of the chin.
       for(let i=-5;i<=5;i++){
         const h=i*.197,rand=m[(i+5)%12],tone=tint(deep,lights,.22+.46*rand);
         let last;
         for(const t of [.02+.14*rand,.29,.53,.74,.87+.12*rand]){
           const row=sides.map(side=>{
             const angle=h*(1-.25*t)+.04*sin(2*t+rand*6)+side*(.026+.045*rand)*sin(t*PI);
             const [x,y,z]=beard(angle,t);
             return [x+.3*sin(angle),y,z+.49*cos(angle)];
           });
           if(last)join(last,row,tone,false,'cloth');
           last=row;
         }
       }
     }
     for(const a of sides){
       const row=range(8,i=>{
         const t=i/7,x=.15+t*(mouthW+1.5),y=mouthY+4.22-t*t*5;
         return [a*x,y,front(x,y)+1.52,[.66,1.92,2.49,2.55,2.4,2.2,1.96,full?1.79:.1][i]];
       });
       if(full)for(let j=1;j<=3;j++){
         const x=mouthW+1.66-j*j*.46,y=mouthY-1-j*2.94;
         row.push([a*x,y,front(x,y)+1.87,[0,2.27,2.78,.3][j]]);
       }
       sweep(row,deep,7,.69);
     }
   }
 }
 if(mon||sul){
   const scales=tint(skin,'#642722',.45);
   if(mon){
     const w=41+cheek,h=40+(p.forehead-1)*20;
     oval(0,24,-4,w,h,37,skin,20,11);
     for(let i=0;i<16;i++){
       let x=39*(m[i%12]-.5),y=34+21*m[(i+3)%12],z=37*sqrt(max(0,1-(x/w)**2-((y-24)/h)**2))-4;
       oval(x,y,z-.3,1+i%3*.62,1.3+i%2,1,scales,6,4);
     }
   }
   for(const side of sides){
     const x=((mon?33:18)+(p.eyeSpace-1)*10)*side,y=eyeY+2,z=mon?26:28;
     const a=(mon?18:14)+(p.eyes-1)*5,b=(mon?18:12)+(p.eyes-1)*6;
     oval(x,y,z,a,b,15,skin,14,8);
     const first=mesh.length;
     oval(x,y,z+10,a*.79,b*.77,8,scales,14,7);
     oval(x,y,z+12,a*.69,b*.68,8,mon?tint('#e2ae57',iris,.37):'#221e26',14,8);
     const irisStart=mesh.length;
     oval(x,y,z+19,(mon?4:6)+(p.brow-1),b*.5,2,'#11151c',10,6);
     oval(x-2,y+4,z+21,1.67,1.74,.72,'#d4f8ff',7,4,'light');
     for(let i=irisStart;i<mesh.length;i++)mesh[i].iris=true;
     for(let i=first;i<mesh.length;i++)mesh[i].eyeY=[y,y,y];
   }
   if(mon){
     oval(0,-21,25,29+jaw*.45,21+chin*.6,21,skin,16,9);
     const mouthStart=mesh.length;
     for(const [y,w,z,col] of [[-25,4,44,shade],[-27,2,46,ink],[-30,3,45,skin]]){
       sweep(range(11,i=>{let t=(i-5)/5;return [t*(10+mouthW),y+(2+smile)*t*t,z-10*t*t,w*(1.15-.78*t*t)];}),col);
     }
     mouthMotion(mouthStart,10+mouthW,3+smile);
   }else{
     oval(0,-20,32,19+jaw*.4,14,11,shade,14,8);
     const mouthStart=mesh.length;
     for(let j=0;j<4;j++)sweep(range(9,i=>{let t=(i-4)/4;return [t*(8+mouthW-j*1.4),-10-j*6+(3+smile)*t*t,43-12*t*t,3.7-1.5*t*t];}),j%2?shade:skin);
     mouthMotion(mouthStart,7+mouthW,4+smile);
     oval(0,-6,42,noseW+2.7,4,4,crease);
   }
 }
 return mesh;
}
root.PilotFace=PilotFace;
if(typeof module==='object')module.exports=PilotFace;
})(globalThis);
