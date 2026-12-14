/* Flight gear in local head space. All attachments ride the head bearing,
   including both ends of each flexible air return. */
(function (root) {
  'use strict';
  const {sin,cos,PI,hypot} = Math;
  const ceramic = col => [col,'ceramic'], metal = col => [col,'metal'];
  const black = ['#111a21','rubber'], iron = metal('#354454'), steel = metal('#7c94a1');
  const silver = metal('#cad4cf'), brass = metal('#d6a160'), bronze = metal('#886039');
  const pearl = ceramic('#ece4cf'), blue = ceramic('#365893'), rust = ceramic('#ae3925');
  const cyan = ['#55deff','light'], amber = ['#ff9033','light'], green = ['#57fa8a','light'];
  const sub = (a,b) => [a[0]-b[0],a[1]-b[1],a[2]-b[2]];
  const cross = (a,b) => [a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
  const dot = (a,b) => a[0]*b[0]+a[1]*b[1]+a[2]*b[2];
  const unit = a => { const r=hypot(...a); return a.map(x=>x/r); };

  function PilotHeadgear(p={},open=false) {
    const mesh=[];
    if(!open && p.species==='Human')return mesh;
    const variant=((p.seed||0)>>>0)%7;
    const spread=variant-3;
    function tri(a,b,c,m) { mesh.push({v:[a,b,c],col:m[0],material:m[1]}); }
    function join(a,b,m) {
      for(let i=0;i<a.length;i++){
        const j=(i+1)%a.length;
        tri(a[i],a[j],b[j],m); tri(a[i],b[j],b[i],m);
      }
    }
    function cap(loop,m) {
      for(let i=2;i<loop.length;i++)tri(loop[0],loop[i-1],loop[i],m);
    }
    // Each section gives its centre, radius and finish on the incoming
    // segment. Carry the radial frame around bends to keep the ribs aligned.
    function conduit(path,n=10,axis) {
      let prev,u;
      for(let i=0;i<path.length;i++){
        const [x,y,z,r,m]=path[i];
        const t=axis||unit(sub(path[Math.min(i+1,path.length-1)],path[Math.max(i-1,0)]));
        if(!u)u=Math.abs(t[0])<.8?[1,0,0]:[0,1,0];
        const v=unit(cross(t,u));
        u=cross(v,t);
        const loop=Array.from({length:n},(_,j)=>{
          const a=2*PI*j/n,c=r*cos(a),s=r*sin(a);
          return [x+u[0]*c+v[0]*s,y+u[1]*c+v[1]*s,z+u[2]*c+v[2]*s];
        });
        if(prev)join(prev,loop,m);
        else cap(loop.slice().reverse(),black);
        prev=loop;
      }
      cap(prev,path[path.length-1][4]);
    }
    // Extrude and chamfer an outline. The mounting frame can be sloped to
    // follow the temples, or swept aft to continue the curve of the skull.
    function plate(frame,outline,depth,face,lip=steel,wall=iron) {
      const avg=j=>outline.reduce((s,k)=>s+k[j],0)/outline.length;
      const x=avg(0), y=avg(1);
      const ring=(z,k)=>outline.map(([a,b])=>frame(x+(a-x)*k,y+(b-y)*k,z));
      const bottom=ring(0,1),rim=ring(depth*.75,1),top=ring(depth,.86);
      let area=0;
      for(let i=0;i<bottom.length;i++){
        const a=bottom[i],b=bottom[(i+1)%bottom.length];
        area+=dot(cross(a,b),sub(top[0],bottom[0]));
      }
      if(area<0){bottom.reverse();rim.reverse();top.reverse();}
      join(bottom,rim,wall);join(rim,top,lip);
      cap(top,face);cap(bottom.reverse(),wall);
    }
    const front=(x,y,z,rings,n=12)=>conduit(rings.map(([d,r,m])=>[x,y,z+d,r,m]),n,[0,0,1]);
    const pin=(x,y,z,r,lamp)=>front(x,y,z,[[0,r],[2,r,iron],[3,r*.71,steel],[3.3,r*.48,lamp]],8);
    // An open flight deck exposes the hairline, ears and face. Keep the
    // smaller fittings independent of the much wider pressure shell.
    if(open){
      const navy=ceramic('#344968'), saffron=ceramic('#ecab36');
      const walnut=['#64432d','rubber'], orange=ceramic('#dc6028');
      const olive=['#777b57','cloth'], fatigue=['#434e3d','cloth'];
      const sides=[-1,1];
      // Elliptical sections on a local axis, used for optics, cushions and
      // ear receivers. Mirror the sections as a unit on the opposite side.
      function bezel(map,rings,flip,n=16) {
        let prev;
        for(const [d,w,h,finish] of rings){
          const loop=Array.from({length:n},(_,i)=>{
            const a=2*PI*i/n;
            return map(w*cos(a),h*sin(a),d);
          });
          if(flip)loop.reverse();
          if(prev)join(prev,loop,finish);
          else cap(loop.slice().reverse(),black);
          prev=loop;
        }
        cap(prev,rings[rings.length-1][3]);
      }
      // Straps are closed ribbons. Following the full arc keeps them fitted
      // to the back of the skull in profile and when turning.
      function strap(map,segments,width,thick,finish,edge){
        let prev;
        for(let i=0;i<=segments;i++){
          const pt=(w,d)=>map(i/segments,w,d);
          const row=[pt(-width,0),pt(width,0),pt(width,thick),pt(-width,thick)];
          if(prev)for(let k=0;k<4;k++){
            const j=(k+1)%4,m=k===2?finish:k===0?black:edge;
            tri(prev[k],prev[j],row[j],m);tri(prev[k],row[j],row[k],m);
          }
          else cap(row.slice().reverse(),edge);
          prev=row;
        }
        cap(prev,edge);
      }
      switch(p.race){
        case 3: {
          // Salvage goggles sit tilted against the forehead, their two
          // differently angled windows meeting at a hinged brass bridge.
          strap((t,w,d)=>{
            const a=.56+t*(2*PI-1.12);
            return [(37+d)*sin(a),23+10*cos(a)+w,-3+(36+d)*cos(a)];
          },24,4.2,2.1,walnut,bronze);
          const lens=[variant%2?'#184452':'#633b26','glass'];
          for(const s of sides){
            const glass=(u,v,d)=>[s*(13.65+.955*u-.09*v+.28*d),
              33.8+.948*v+.318*d,31.8-.295*u-.304*v+.905*d];
            bezel(glass,[[-10,13,10.4],[-3,13.5,11,walnut],[-1,13.7,11.4,black],
              [1.1,13.4,11.1,bronze],[2,13,10.8,orange],[4,12.7,10.5,brass],
              [4.3,11.2,9.2,iron],[4.4,10.4,8.4,black],[5.9,8.1,6.5,lens],
              [6.7,4,3.2,lens]],s<0,16);
            plate(glass,[[10,-3],[16,-4],[19,-1],[18,4],[11,4]],3.3,brass,bronze,walnut);
            const [x,y,z]=glass(14,0,2);
            pin(x,y,z,1.85,iron);
          }
          conduit([[-6,34,35,2],[-3,35,38,2.1,bronze],[0,35,39,1.9,brass],
            [3,35,38,2.1,brass],[6,34,35,2,bronze]],8);
          break;
        }
        case 6: {
          // Paired ceramic receivers hang from a padded rear yoke. A pair
          // of striped hinges leaves the crown free for hair or head tails.
          const wide=p.species==='Sullustan', high=p.species==='Mon Calamari';
          const x=wide?44:39,y=wide?-11:high?-6:-2;
          strap((t,w,d)=>{
            const a=PI*(.5+t);
            return [(x+d)*sin(a),y-4-9*cos(a)+w,-1+(38+d)*cos(a)];
          },18,3,2.6,pearl,rust);
          for(const s of sides){
            const cup=(u,v,d)=>[s*(x+d),y+v,u-1];
            bezel(cup,[[-9,9,12],[-3,11,15,black],[1,11.5,15.1,walnut],
              [2,11,14.8,steel],[4,10.8,14,pearl],[5,10.4,13.8,rust],
              [7,10.3,13.4,pearl],[8,9,12,pearl],[8.6,7.5,10,bronze],
              [8.8,6.6,9,black],[10,5.4,7,rust]],s>0,14);
            plate(cup,[[6,-6],[12,-4],[12,5],[8,11],[4,9]],5,pearl,bronze);
            pin(s*(x+3),y,10,2.3,amber);
            conduit([[s*(x+6),y+3,-5,2.7],[s*(x+5),y+11,-6,2.6,iron],
              [s*(x+2),y+15,-5,2.4,rust],[s*(x-2),y+17,-4,2.4,pearl],
              [s*(x-9),y+18,-4,2.5,walnut]],8);
          }
          break;
        }
        case 9: {
          // Navy flight headset. The boom curves below the cheek, ending off
          // centre to leave the lips and expression readable in three-quarter view.
          const rise=[47,54,52,51,49][p.hairStyle]||50;
          strap((t,w,d)=>{
            const a=PI*t;
            return [-(40+d)*cos(a),7+(rise+d)*sin(a),-2-w];
          },24,4.5,2.4,navy,steel);
          for(const s of sides){
            const ear=(z,y,d)=>[s*(38+d),y,z];
            bezel(ear,[[-7,8,11],[0,10,14,black],[3,9,13,iron],[6,8,12,navy],
              [6.6,7.6,11,saffron],[7.4,6,10,navy]],s>0,12);
            plate(ear,[[-8,-4],[-6,-10],[3,-9],[8,0],[5,15],[-3,19],[-7,11]],9,navy,steel);
            for(let j=0;j<3;j++){
              const h=j*4-3;
              plate((u,v,d)=>ear(u,v,d+8.8),[[-4,h],[4,h+1],[4,h+2.6],[-4,h+1.6]],.9,j===2?saffron:black,iron);
            }
            pin(s*42,5,8,2.1,cyan);
          }
          conduit([[-44,-4,4,2.7],[-44,-6,11,2.8,steel],[-42,-8,15,2,brass],
            [-37,-15,23,1.55,black],[-32,-20,29,1.55,iron],[-28,-23,33,1.45,iron],
            [-26,-24,35,1.8,saffron],[-24,-25,36,3,black],[-19,-26,38,3.1,black],
            [-17.5,-26,38.5,2.4,iron]],10);
          pin(-21.5,-25.5,39,1.35,amber);
          break;
        }
        case 10: {
          // A single enamel comm link hugs the front of the left ear. The
          // curved silver return is tucked behind the helix on pointed ears.
          const pointed=p.species==='Vulcan';
          const link=(u,v,d)=>[-(33+.63*u+.78*d),v,12-.78*u+.63*d];
          conduit([[-31,6,11,2.4],[-35,9,10,2.3,steel],[-38,10,6,2.1,silver],
            [-39,pointed?6:10,0,1.7,silver],[-39,4,-5,1.6,blue],[-36,-5,-5,1.9,iron]],8);
          plate(link,[[-6,0],[-4,-5],[4,-9],[7,0],[4,8],[-4,6]],5.6,pearl,silver,iron);
          plate((u,v,d)=>link(u,v,d+5.4),[[-4,2],[3,-6],[5,1],[1,5]],1.2,blue,brass,iron);
          const [x,y,z]=link(-1,1,5.6);
          pin(x,y,z,1.85,cyan);
          break;
        }
        case 14: {
          // Field cap. Its lower seam follows the hairline down behind the
          // ears, while the flattened crown and rolled peak slope forwards.
          let prev;
          const rim=(w,z,y,tilt)=>Array.from({length:28},(_,i)=>{
            const a=i*2*PI/28;
            return [w*sin(a),y+tilt*cos(a),-3+z*cos(a)];
          });
          for(const [w,z,y,tilt,m] of [[33,33,18,8],[39,40,18,8,black],
            [39.5,40.5,20,8,fatigue],[39.7,40.6,24,8,fatigue],[40,41,25,8,olive],
            [39.3,41,27,8,fatigue],[39,40.6,33,7,olive],[36.5,38,44,4,olive],
            [34.4,36,49,2,olive],[33,35,50.5,2,fatigue],[32,34,51,2,olive],
            [30,32,54,1,olive],[23,25,56,1,olive],[11,12,56.8,0,olive]]){
            const row=rim(w,z,y,tilt);
            if(prev)join(prev,row,m);
            prev=row;
          }
          cap(prev,olive);
          // Broad fabric bill with a dark underside and rolled piping.
          strap((t,w,d)=>{
            const a=(2*t-1)*1.25;
            const u=(1-w)*.5;
            return [(37+u*6)*sin(a),17+9*cos(a)-u*(1+3.5*cos(a))+d,
              -3+(36+u*19)*cos(a)];
          },20,1,2.9,olive,fatigue);
          const badge=(x,y,d)=>[x,y,38-.23*(y-38)+d];
          plate(badge,[[-8,38],[0,33],[8,38],[7,44],[-7,44]],1.5,fatigue,bronze,black);
          for(const s of sides){
            plate((x,y,d)=>badge(s*x,y,d+1.35),[[0,35],[6,39],[6,42],[0,39]],.85,saffron,brass,bronze);
            const tab=(z,y,d)=>[s*(37+d),y,z];
            plate(tab,[[-10,20],[9,20],[10,26],[-9,26]],3.6,fatigue,bronze,black);
          }
          break;
        }
        case 18: {
          // Inlaid jade ear combs. A narrow gold edge follows each temple
          // without covering the high, swept tips of the ears.
          const jade=ceramic('#32765b');
          for(const s of sides){
            const comb=(u,v,d)=>[s*(32+.53*u+.85*d),v,13-.85*u+.53*d];
            plate(comb,[[-6,14],[0,-7],[6,-11],[8,1],[5,11],[-4,19]],4,jade,brass,bronze);
            plate((u,v,d)=>comb(u,v,d+3.7),[[-3,12],[2,-3],[5,1],[3,9],[-2,16]],1.1,brass,bronze);
            const [x,y,z]=comb(2,3,4.3);
            pin(x,y,z,2.15,green);
          }
          break;
        }
        case 19: {
          // A violet ceramic receiver is suspended from a scalloped cuff.
          const violet=ceramic('#70668f'), amethyst=['#bb8dff','light'];
          const cuff=(u,v,d)=>[-(34+.5*u+.865*d),v,10-.865*u+.5*d];
          plate(cuff,[[-5,4],[-2,-11],[3,-15],[9,-4],[8,5],[1,11]],6,violet,silver,iron);
          for(let i=0;i<3;i++){
            const y=6-i*5;
            plate((u,v,d)=>cuff(u,v,d+5.6),[[-3,y-2],[2,y-4],[8,y+1],[0,y+1]],1.7,pearl,steel,iron);
          }
          conduit([[-37,-8,7,2.9],[-39,-12,7,2.7,iron],[-39,-15,8,2.4,silver],
            [-38,-18,10,2.3,violet],[-37,-20,12,2,amethyst],[-36,-22,14,1.45,steel]],10);
          break;
        }
      }
      return mesh;
    }
    for(const side of [-1,1]){
      const X=x=>side*x;
      const mount=(z,slope=0,tilt=0)=>(x,y,h)=>[X(x),y,z+slope*(x-43)+tilt*y+h];
      const duct=(path,n)=>conduit(path.map(([x,...rest])=>[X(x),...rest]),n);
      switch(p.race){
        case 6: {
          if(p.species==='Mon Calamari'){
            // Lateral windows with double compression seals.
            front(X(49),9,4,[[0,13],[10,15,iron],[12,15,rust],[18,14,pearl],
              [19,12,brass],[20,11,black],[24,10,['#574328','glass']],
              [26,7,['#574328','glass']],[27,3,['#574328','glass']]],16);
            pin(X(51),-9,14,3,amber);
          }else if(p.species==='Sullustan'){
            plate(mount(0,-.52,.1),[[37,-17],[54,-24],[67,-13],[69,9],[60,26],[45,31],[36,19]],14,pearl,brass);
            plate(mount(13,-.52,.1),[[46,-14],[57,-15],[63,-6],[62,13],[53,23],[44,16]],4,rust,iron);
            for(let j=0;j<3;j++)pin(X(55),-6+j*7,10+j*.7,2.6,j===2?amber:steel);
          }else{
            // Paired flexible channels leave the dome and fold under the ear.
            duct([[23,35,-14,12],[34,43,-18,15,iron],[42,43,-19,16,brass],
              [52,39,-21,16,pearl],[59,32,-22,16,rust],[63,26,-22,16,pearl],
              [66,20,-23,16,rust],[69,10,-24,15,pearl],[70,-5,-24,14,pearl],
              [70,-12,-23,14,rust],[69,-17,-21,13,pearl],[68,-22,-18,13,rust],
              [65,-30,-13,12,pearl],[59,-37,-6,11,pearl],[53,-40,1,10,brass],
              [43,-38,10,8,iron],[34,-30,16,7,black]],12);
            front(X(65),-29,-11,[[0,4],[9,4,iron],[10,3,steel],[10.5,2,amber]],8);
          }
          break;
        }
        case 7: {
          // A swept fan of overlapping ceramic leaves around the nape.
          for(let j=0;j<5;j++){
            const a=(28+j*14)*PI/180,c=cos(a),s=sin(a);
            const reach=68+spread*.6+(j%2?-4:0);
            const fan=(w,r,h)=>[X(s*r+c*w),c*r-s*w+5,-31+(r-40)*.21+h];
            plate(fan,[[-7,27],[7,27],[11,reach-14],[5,reach],[-4,reach-4],[-11,reach-17]],9,pearl,brass,iron);
            plate((w,r,h)=>fan(w,r,h+8.5),[[-3,39],[4,39],[4,reach-13],[2,reach-7],[-2,reach-14]],2,ceramic('#2e828c'),silver);
          }
          duct([[28,33,11,5],[38,30,12,5,brass],[45,24,11,5,pearl],
            [51,16,8,4,pearl],[54,10,5,3,iron]]);
          pin(X(47),23,13,4.5,cyan);
          break;
        }
        case 10: {
          if(p.species==='Andorian'){
            duct([[23,39,-4,7],[29,47,-6,7,blue],[32,50,-7,6,silver],
              [35,53,-8,4,iron],[39,59,-8,3,steel],[43,64,-5,3,steel],
              [46,66,-1,4,blue],[48,66,2,4,cyan],[50,66,5,3,silver]]);
          }else{
            const tip=71+spread;
            plate(mount(7,-1.12),[[40,-10],[55,-10],[tip,36],[tip-2,42],[45,22]],10,pearl,silver,iron);
            plate(mount(16.5,-1.12),[[47,-4],[54,0],[tip-4,33],[48,17]],2.5,blue,steel);
            plate(mount(19,-1.12),[[49,10],[52,7],[tip-9,24],[53,17]],1.4,cyan,steel);
            pin(X(53),1,8,4,brass);
          }
          break;
        }
        case 11: {
          // Overlapping brow ridges converge along the crown seam.
          const red=ceramic('#803532');
          for(let j=0;j<4;j++){
            const t=.79+.24*j;
            const row=[0,10,19,28,34].map((x,k)=>{
              const a=t+.055*k,r=Math.sqrt(1-(x/48)**2);
              return [x,6+59*r*sin(a),-2+51*r*cos(a),[5.8,5.6,4.8,3.3,1.3][k],k===4?brass:j%2?bronze:red];
            });
            if(side===1)conduit([...row.slice(1).reverse().map(([x,...v])=>[-x,...v]),...row],8);
          }
          plate(mount(9,-.51),[[41,-10],[56,-25],[62,-21],[59,15],[51,24],[38,24]],9,red,bronze);
          pin(X(55),7,11,5,amber);
          break;
        }
        case 12: {
          if(side===-1){
            const lens=['#157143','glass'];
            // Offset a single layered optical barrel from the port bearing.
            plate(mount(4,-.15),[[34,3],[45,-13],[70,-12],[76,11],[64,27],[36,23]],19,iron,steel);
            front(-59,9,10,[[0,18],[11,19,black],[15,19,steel],[17,18,iron],
              [25,18,iron],[26,18,green],[29,18,black],[32,16,steel],[33,12,iron],
              [33.5,11,green],[33.6,9.5,black],[36,8,lens],[37,5,lens],[38,3.6,green]],20);
            duct([[51,16,13,4],[54,29,7,4,black],[48,40,5,4,steel],[38,46,5,4,black],[27,43,6,4,iron]],8);
            duct([[48,-2,17,4],[54,-12,13,4,black],[51,-23,12,4,steel],[44,-29,16,4,black],[34,-29,22,4,iron]],8);
          }else{
            plate(mount(7,-.8),[[42,-12],[55,-16],[59,10],[52,23],[40,19]],8,iron);
            for(let j=0;j<3;j++)pin(53,-6+6*j,6.5,2.7,green);
          }
          break;
        }
        case 13: {
          // Layered brass gorget with an articulated hinge on each side.
          const large=p.species!=='Mangalore',w=large?68:57;
          plate(mount(11,-.52),[[31,-35],[w-10,-43],[w,-28],[w,3],[48,23],[37,11]],14,bronze,brass);
          for(let i=0;i<(large?4:3);i++){
            const y=-9-i*8;
            plate(mount(24,-.52),[[37,y-6],[w-7,y-9],[w-3,y-2],[39,y+1]],6,brass,pearl,iron);
          }
          front(X(50),6,12,[[0,12],[9,12,bronze],[11,10,brass],[12,7,black],[13,5,amber]],12);
          break;
        }
        case 15: {
          // Thin ivory return arches rise behind the ear and wrap the cheek.
          const bone=ceramic('#d6dfd7');
          for(let i=0;i<3;i++){
            const d=i*5.5;
            duct([[23,41,-d,3],[34,39,2-d,3,bone],[44,30,4-d,3,bone],
              [51+d*.6,17,4-d,3,bone],[55+d*.6,1,3-d,3,bone],
              [54+d*.65,-13,4-d,3,bone],[47,-29,9-d,3,bone],[33,-39,17-d,3,iron]],8);
          }
          plate(mount(21,-1.02),[[25,-43],[38,-45],[56,-20],[51,1],[43,-7],[30,-29]],9,bone,silver);
          plate(mount(29.7,-1.02),[[34,-38],[41,-34],[52,-16],[49,-8],[42,-19]],2.4,cyan,iron);
          break;
        }
        case 16: {
          // Armoured lower seal with throttled air lines behind the hinges.
          const ochre=metal('#aa894e');
          plate(mount(24,-.92),[[17,-43],[36,-48],[56,-27],[52,-5],[38,-16],[24,-32]],10,ochre,brass);
          plate(mount(33,-.92),[[24,-40],[35,-42],[50,-25],[48,-15],[39,-24]],5,iron,bronze);
          pin(X(42),-26,38,5,amber);
          for(let i=0;i<2;i++){
            const d=i*8;
            duct([[37,16,-21,5],[49,16,-21-d,6,ochre],[57+d,10,-21-d,5,black],
              [60+d,3,-21-d,5,steel],[62+d,-4,-20-d,5,black],[62+d,-9,-17-d,5,bronze],
              [62+d,-17,-13-d,5,black],[61+d,-23,-8-d,5,steel],[59+d,-30,-2-d,5,black],
              [55+d,-35,4-d,5,bronze],[50+d,-38,9-d,5,black],[44,-36,16,6,ochre],
              [36,-32,24,6,black]],8);
          }
          break;
        }
        case 18: {
          const jade=ceramic('#337868'),tip=75+spread;
          plate(mount(6,-.82),[[38,3],[55,-10],[tip,46],[55,35],[42,23]],10,jade,brass);
          plate(mount(15,-.82),[[48,4],[55,1],[tip-6,36],[51,21]],4,iron,steel);
          plate(mount(18.8,-.82),[[52,8],[55,6],[tip-9,30],[57,19]],1.7,green,jade);
          plate(mount(5,-.85),[[43,-14],[56,-20],[69,14],[46,4]],9,jade,steel);
          pin(X(54),1,9,4,green);
          break;
        }
        case 19: {
          const slate=metal('#746881');
          for(let j=0;j<5;j++){
            const y=32-j*11,x=33+Math.min(10,j*6),w=22+(j%2?5:0)+spread;
            const base=mount(11-j,-.76);
            plate(base,[[x-5,y-9],[x+10,y-14],[x+w,y+4],[x+w-5,y+8],[x,y+4]],8,slate,silver);
            plate(mount(18.5-j,-.76),[[x+4,y-6],[x+10,y-6],[x+w-5,y+3],[x+6,y]],2,iron,steel);
          }
          duct([[19,46,14,5],[30,41,17,5,slate],[39,32,16,4,silver],[43,21,12,4,slate]],8);
          pin(X(43),24,17,3.5,['#b794ff','light']);
          break;
        }
      }
    }
    return mesh;
  }

  root.PilotHeadgear=PilotHeadgear;
  if(typeof module==='object' && module.exports)module.exports=PilotHeadgear;
})(globalThis);
