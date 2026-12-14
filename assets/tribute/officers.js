// Bridge fittings follow the face. The flight variant uses the sealed version
// in headgear.js. Coordinates and colours match armada-crew-new.js.
(function(root){
'use strict';
function OfficerFittings(p){
 const mesh=[];
 const steel='#455267',dark='#172333',bright='#9db5bf',brass='#bd8e56';
 const {cos,sin,PI}=Math;
 const ring=(n,fn)=>Array.from({length:n},(_,i)=>fn(i*PI*2/n,i));
 const tri=(a,b,c,col,material)=>mesh.push({v:[a,b,c],col,material});
 function skin(a,b,col,material='metal'){
   for(let i=0;i<a.length;i++){
     const j=(i+1)%a.length;
     tri(a[i],a[j],b[j],col,material);tri(b[j],b[i],a[i],col,material);
   }
 }
 // A profile revolved around the captain's optical axis.
 function lens(x,y,profile){
   let last;
   for(const [z,r,c,mat='metal'] of profile){
     const row=ring(16,a=>[x+cos(a)*r,y+sin(a)*r,z]);
     if(last)skin(last,row,c,mat);
     last=row;
   }
   const [z,,c,mat]=profile[profile.length-1];
   last.forEach((a,i)=>tri(a,last[(i+1)%last.length],[x,y,z+.8],c,mat));
 }
 if(p.race===7){
   // A single ridged bone fan swept around the nape, tapering at the ears.
   for(const sign of [-1,1]){
     const n=32;
     function edge(i,t,z){
       const a=1.85*i/n;
       const outer=15+p.crest*6+3*cos(a*32)*(p.seed%2);
       return [sign*sin(a)*(32+t*outer),cos(a)*(43+t*outer)+5,z+t*4+2*cos(a*16)];
     }
     for(let i=0;i<n;i++){
       const row=j=>[edge(j,0,-17),edge(j,.84,-17),edge(j,1,-11),edge(j,.84,-6),edge(j,0,-6)];
       skin(row(i),row(i+1),i%4<2?'#dac9ab':'#c0ae96','skin');
     }
   }
 }
 if(p.race===11||p.substrate==='Klingon'){
   // Descending chevrons over the bridge of the nose.
   for(let i=0;i<5;i++){
     const y=16+i*5.2,z=34.4-i*.68-i*i*.48;
     let prev=null;
     for(let j=-6;j<=6;j++){
       const t=j/6;
       const row=ring(7,a=>[t*(15-i),y+4*(1-Math.abs(t))+cos(a)*3.4,z-6*t*t+sin(a)*(5.4-t*t*3)]);
       if(prev)skin(prev,row,p.race===12?'#7d938d':p.skin,'skin');
       prev=row;
     }
   }
 }
 if(p.race===12){
   const x=-15.25-(p.eyeSpace-1)*7;
   lens(x,4,[[15,15,steel],[28,16,dark],[34,15,steel],[36,11,bright],[37,9,dark],[40,9,steel],
     [41,7,bright],[42,6,dark],[43,4,'#cc2336','glass'],[44,2,'#ff3017','light']]);
   lens(x-12,13,[[17,7,steel],[30,6,dark],[35,5,brass],[36,3,dark],[37,1.8,'#75ffd6','light']]);
   // Ribbed implant cable curves from sensor down to the jaw coupling.
   let prev;
   for(let j=0;j<=32;j++){
     const t=j/32,s=sin(PI*t);
     const row=ring(8,a=>[-24-17*s+(2.9+j%2*.5)*cos(a),2-37*t,27-13*t+3*sin(a)]);
     if(prev)skin(prev,row,j%3?dark:steel);
     prev=row;
   }
   lens(-25,-32,[[1,8,dark],[12,7,steel],[17,5,bright],[18,3,dark]]);
 }
 if(p.race===15){
   for(const s of [-1,1]){
     for(let i=0;i<3;i++){
       const y=-7-i*10;
       lens(s*(37-i*1.4),y,[[0,6.2,dark],[7,6.3,'#687874'],[9,4.3,'#a5bab4'],[10,3.3,dark]]);
     }
   }
 }
 return mesh;
}
root.OfficerFittings=OfficerFittings;
if(typeof module==='object'&&module.exports)module.exports=OfficerFittings;
})(globalThis);
