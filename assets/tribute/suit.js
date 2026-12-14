// Flight pressure suit. Dimensions are in the helmet's local coordinate system.
// The neck bearing stays on the torso when the pilot looks around.
(function(root) {
  'use strict';
  const commonJS = typeof module === 'object' && module.exports;
  const helmet = commonJS && typeof require === 'function' ? require('./helmet.js') : null;

  function PilotSuit(p = {},open = false) {
    const faces = [];
    const { sin, cos, PI } = Math;
    const mix = (a,b,t) => '#' + [1,3,5].map(i => Math.round(
      parseInt(a.slice(i,i+2),16)*(1-t) + parseInt(b.slice(i,i+2),16)*t
    ).toString(16).padStart(2,'0')).join('');
    const id = (p.seed ^ Math.imul(p.race+1, 0x9e3779b9)) >>> 0;
    const fleet = /^#[\da-f]{6}$/i.test(p.color) ? p.color : '#76b9c4';
    const paint = (helmet || root.PilotHelmet)?.paint;
    const [enamel, stripe, composite] = paint?.[p.race] || paint?.[0] || ['#dedfd7','#138699','#364d58'];
    const shell = mix(enamel,fleet,.04+(id%7)*.012);
    const cloth = mix('#202b37',fleet,.12+((id>>>4)%7)*.018);
    const trim = mix(composite,fleet,.12), graphite = '#232c37', seal = '#111923';
    const steel = '#97aab5', brass = '#d0a465', lamp = '#89edff', amber = '#ffad48';
    const rubber = 'rubber', metal = 'metal', ceramic = 'ceramic';
    const ring = (n,fn) => Array.from({length:n},(_,i) => fn(i*2*PI/n,i));
    function tri(a,b,c,col,material,reverse) {
      faces.push({v:reverse ? [a,c,b] : [a,b,c],col,material});
    }
    function bridge(a,b,col,mat,reverse) {
      for (let i=0; i<a.length; ++i) {
        const j = (i+1)%a.length;
        const color = typeof col === 'function' ? col(i) : col;
        tri(a[i],a[j],b[j],color,mat,reverse);
        tri(a[i],b[j],b[i],color,mat,reverse);
      }
    }
    function cap(a,col,mat,reverse) {
      for (let j=2; j<a.length; ++j) tri(a[0],a[j-1],a[j],col,mat,reverse);
    }
    // An inset perimeter leaves a distinct bevel without rounding the broad faces.
    // 'map' is a local mounting surface, so panels can follow curved fabric.
    function panel(map,outline,z,depth,col,mat=metal,bevel=0,back=false) {
      const count = outline.length;
      const area=outline.reduce((sum,[x,y],i)=>{
        const [a,b]=outline[(i+1)%count];
        return sum+x*b-y*a;
      },0);
      if(area<0) outline=outline.slice().reverse();
      const center = i => outline.reduce((sum,v)=>sum+v[i],0)/count;
      const x0 = center(0), y0 = center(1);
      const section = (h,k=1) => outline.map(([x,y])=>map(x0+(x-x0)*k,y0+(y-y0)*k,h));
      const base = section(z-depth), top = section(z,1-bevel);
      if (back) cap(base,graphite,mat,!map.flip);
      if (depth) {
        const rim = bevel ? section(z-Math.min(depth*.65,1.6)) : top;
        bridge(base,rim,mix(col,seal,.45),mat,map.flip);
        if (bevel) bridge(rim,top,mix(col,steel,.25),mat,map.flip);
      }
      cap(top,col,mat,map.flip);
    }
    function rect(map,x,y,z,w,h,d,col,mat=metal,cut=0) {
      const a=w/2,b=h/2,c=cut;
      const pts = cut ? [[-a+c,-b],[a-c,-b],[a,-b+c],[a,b-c],[a-c,b],[-a+c,b],[-a,b-c],[-a,-b+c]]
                      : [[-a,-b],[a,-b],[a,b],[-a,b]];
      panel(map,pts.map(([u,v])=>[u+x,v+y]),z,d,col,mat,cut ? .1 : 0);
    }
    function mount(side,facing,surface) {
      const map=(x,y,z)=>[side*x,y,facing*(surface(x,y)+z)];
      map.flip=side*facing<0;
      return map;
    }
    const flat=mount(1,1,()=>0), rear=mount(1,-1,()=>0);
    const chestZ=(x,y)=>45-.0034*x*x-.002*(y+110)**2;

    const signedPow = (v,k) => Math.sign(v)*Math.abs(v)**k;
    const unit=a=>{const l=Math.hypot(...a);return a.map(k=>k/l);};
    const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];
    const fleetId=p.race, hand=(id&1)?1:-1, rank=2+((id>>>8)%3);
    const textile='cloth', glow='light', ivory='#e8dfc7';
    const sides=[-1,1], front=mount(1,1,chestZ);
    const chest=s=>mount(s,1,chestZ);
    const disk=(map,x,y,z,r,d,col,mat=metal,n=10)=>panel(map,
      ring(n,t=>[x+cos(t)*r,y+sin(t)*r]),z,d,col,mat,.12);
    // Sections run from high to low. Each may be displaced independently from
    // the spine, with a different outside drop and a different forward rake.
    function loft(rows,side=1,n=20,curve=1,warp=null) {
      let prev;
      for(const [y,w,d,c,m=textile,x=0,z=0,drop=0,rake=0] of rows) {
        const row=ring(n,t=>{
          const a=signedPow(cos(t),curve), b=signedPow(sin(t),curve);
          return [side*(x+w*a),y-drop*a-rake*b+(warp?warp(y,a,b):0),z+d*b];
        });
        if(prev) bridge(prev,row,c,m,side<0);
        else cap(row,c,m,side>0);
        prev=row;
      }
      cap(prev,graphite,textile,side<0);
    }
    // Underlayers below the mobile head. The unsealed version leaves room for
    // a moving chin, with a lower cut at the throat.
    function neck(c,binding,high=0) {
      if(open) loft([
        [-46-high,22,22,c,textile,0,0,0,4],[-48-high,25,24,binding,textile,0,0,0,4],
        [-56,27,26,c,textile,0,0,0,6],[-59,28,27,c,textile,0,0,0,6],
        [-63,29,28,binding,textile,0,0,0,6],[-69,28,27,c]
      ]);
      else loft([
        [-44,29,27,seal,rubber],[-48,34,32,graphite,rubber],[-50,35,33,binding,metal],
        [-54,35,33,c,metal],[-57,34,32,seal,rubber],[-63,39,36,c,metal]
      ]);
    }
    function sleeves(c,edge,width=23,x=73,top=-69,fold=1) {
      for(const s of sides) loft([
        [top,8,12,c,textile,x-9,0,1],[top-5,width*.69,20,c,textile,x-5,0,3],
        [top-15,width*.92,25,c,textile,x-1,0,4],[-99,width,28,c,textile,x,1,4],
        [-104,width,28,edge,textile,x+1,1,4],[-112,width,28,c,textile,x+1,2,3],
        [-126,width-1,27,c,textile,x+3,3,2],[-137,width-2,25,c,textile,x+4,4],
        [-141,width-1,26,c,textile,x+4,5],[-145,width-3,24,c,textile,x+4,5],
        [-154,width-2,25,c,textile,x+4,6],[-170,width-3,24,c,textile,x+5,8]
      ],s,16,.96,(y,a,b)=>y<-111&&y>-168?fold*(2*a*b+sin(y*.3+b*3+s)):0);
    }
    function under(c,edge,x=73,width=23,top=-69) {
      loft([[-57,32,29,c],[-64,58,33,c],[-77,68,37,c],[-98,68,41,c],
        [-129,62,40,c],[-152,58,37,c],[-170,56,35,c]],1,24,.75);
      sleeves(c,edge,width,x,top);
    }
    // A flexible ribbon hugging the chest. Cross sections follow the run
    // from top to bottom, with raised bound edges.
    function ribbon(s,route,w,c,border,mat=textile) {
      let prev;
      for(const [x,y,z] of route) {
        const row=[[-w,-6],[w,-6],[w,0],[w-1.8,1.3],[1.8-w,1.3],[-w,0]]
          .map(([u,v])=>[s*(x+u),y,z+v-.006*x*u]);
        if(prev) bridge(prev,row,i=>i===3?c:border,mat,s<0);
        prev=row;
      }
      cap(prev,border,mat,s<0);
    }

    // Four tailored cuts. The colour boundary follows the woven yoke around
    // the shoulders instead of ending abruptly at the front of the tunic.
    function bridgeUniform() {
      const blue=fleetId===9, dress=fleetId===10, wing=fleetId===18;
      const mantle=blue?'#273d60':dress?['#b13339','#23887c','#c18930'][(id>>>3)%3]:
        wing?'#549078':'#674d8a';
      const coat=blue?'#324e77':dress?'#17212d':wing?'#1e3838':'#332c4c';
      const piping=blue?'#c2a06b':dress?'#202938':wing?'#adca9c':'#bfa4d4';
      const pin=wing||(!dress&&!blue)?'#ccd6db':brass;
      const reach=wing?91:blue?79:dress?73:83;
      const seam=blue?-73:dress?-80:wing?-70:-78;
      const cut=(y,a,b)=>{
        const hem=blue?-5*Math.abs(a):dress?-7*Math.abs(b):wing?12*Math.abs(a)-15*Math.abs(b):14*a-6;
        return y===seam||y===seam-2?hem:y===-65?hem*.6:0;
      };
      sleeves(coat,blue?mantle:coat,19,67,dress?-79:-73,.42);
      loft([
        [-57,open?24:35,open?24:31,mantle],[-65,reach*.83,32,mantle],
        [seam,reach,37,mantle],[seam-2,reach,37,piping],
        [-100,72,40,coat],[-121,64,40,coat],[-150,57,38,coat],[-170,55,35,coat]
      ],1,32,wing ? .60 : .78,cut);
      neck(blue?coat:graphite,dress?mantle:piping,wing?3:0);
      const lapel=mount(1,1,(x,y)=>40.8-.0022*x*x-.0019*(y+110)**2);
      if(blue) {
        // Navy double-breasted wrap, gold-edged shoulder boards and earned bars.
        panel(lapel,[[-28,-87],[17,-150],[25,-150],[25,-76],[12,-66]],1.2,8,coat,textile,.04);
        for(const s of sides) {
          const board=(x,y,z)=>[s*(54+x),-67+y-.23*x,31-.35*x-.75*y+z];
          board.flip=s<0;
          rect(board,0,0,5,35,10,13,piping,metal,2);
          rect(board,0,0,6,31,7,2,graphite,textile);
          for(let i=0;i<rank;++i) rect(board,10-i*4,0,7,2,6,2,pin);
          disk(board,-11,0,7.5,2.2,2,pin);
          for(let i=0;i<4;i++) disk(lapel,s*18,-92-16*i,3,2.5,4,brass);
        }
        rect(lapel,-39,-85,4,22,6,6,graphite);
        for(let i=0;i<5;i++) rect(lapel,-47+4*i,-85,5,3,4,2,[stripe,steel,'#be483c'][i%3]);
      } else if(dress) {
        // Rounded tunic and recessed placket. Three folded leaves form a pin.
        ribbon(1,[[0,-72,37],[0,-92,39],[0,-124,40],[0,-153,38],[0,-169,35]],2,graphite,seal);
        for(const s of sides) panel(chest(s),[[0,-82],[28,-61],[21,-56],[0,-67]],-1,15,graphite,textile,.05);
        const badge=mount(hand,1,(x,y)=>42-.003*x*x-.002*(y+110)**2);
        disk(badge,38,-84,3,9,6,seal);
        for(let i=0;i<3;i++) {
          const a=i*PI*2/3;
          panel(badge,[[0,0],[4,6],[1,12],[-2,5]].map(([x,y])=>
            [38+x*cos(a)-y*sin(a),-84+x*sin(a)+y*cos(a)]),5,3,brass,metal,.12);
        }
        disk(badge,38,-84,6,2.4,3,ivory,glow);
        for(let i=0;i<rank;i++) disk(badge,-24-i*5,-70,2.5,1.9,5,pin);
      } else if(wing) {
        // Folded angular shoulders and a left-over-right diagonal closure.
        for(const s of sides) {
          const collar=mount(s,1,(x,y)=>49-.29*x);
          panel(collar,[[13,-85],[51,-89],[96,-63],[89,-51],[51,-60],[24,-63]],0,35,mantle,textile,.12,true);
          panel(collar,[[31,-83],[53,-85],[91,-62],[88,-59],[47,-78]],2.5,6,coat,textile);
          for(let i=0;i<rank;i++) {
            const x=59+i*7;
            panel(collar,[[x,-71+i*3],[x+4,-69+i*3],[x+3,-62+i*3],[x-1,-64+i*3]],4,6,pin);
          }
        }
        ribbon(-1,[[-35,-63,44],[-12,-78,46],[13,-97,44],[33,-115,41],[55,-136,32]],6,graphite,piping);
        panel(lapel,[[-53,-90],[-34,-80],[-41,-69],[-47,-78]],8,12,steel,metal,.12);
      } else {
        // Raised asymmetrical collar and folded violet sash.
        for(const s of sides) panel(chest(s),[[3,-84],[40,-67],[34,-46],[25,-53],[18,-69]],-1,31,mantle,textile,.14,true);
        ribbon(1,[[41,-63,36],[15,-77,42],[-10,-91,44],[-44,-111,39],[-56,-122,33]],11,mantle,piping);
        for(let i=0;i<rank;i++) {
          const x=-50+6*i;
          panel(lapel,[[x,-81],[x+2,-82],[x+4,-74],[x,-72]],4,7,steel);
        }
        panel(lapel,[[21,-92],[29,-78],[21,-65],[13,-78]],7,12,pin,metal,.18);
        panel(lapel,[[21,-87],[26,-78],[21,-69],[16,-78]],9,3,'#885fb4',ceramic,.12);
      }
    }

    // The salvager's inflation rolls ride high above the shoulder line.
    function flotationVest() {
      const base='#96552d',puff='#ffac37',accent='#ffe2a7',tape='#363842';
      under(base,accent,72,22);
      neck(tape,accent);
      for(const s of sides) {
        loft([
          [-42,6,11,puff,textile,43,-4],[-45,13,21,puff,textile,43,0,3],
          [-53,18,29,puff,textile,43,5,4],[-61,20,32,puff,textile,42,11,3],
          [-76,19,29,puff,textile,41,20,3],[-80,18,27,tape,textile,40,22,3],
          [-85,18,27,puff,textile,39,23,3],[-94,20,24,puff,textile,38,26,2],
          [-105,18,20,puff,textile,35,28],[-108,17,19,tape,textile,35,28],
          [-119,18,19,puff,textile,33,27],[-128,14,15,puff,textile,33,25],
          [-132,11,10,tape,textile,33,24]
        ],s,20,.88);
        const x=s===hand?47:45;
        ribbon(s,[[x+5,-55,20],[x+4,-64,41],[x+2,-77,51],
          [x,-94,52],[x-4,-115,49],[x-7,-132,44],[x-12,-170,38]],6,tape,steel);
        const buckle=mount(s,1,()=>52);
        rect(buckle,x+1,-78,3,18,13,7,steel,metal,2);
        rect(buckle,x+1,-78,4,13,8,2,tape,rubber);
        rect(buckle,x+1,-78,5,13,3,1.5,accent);
        rect(buckle,32,-90,-.2,11,13,5,accent,textile,2);
        for(let i=0;i<rank;i++) rect(buckle,32,-86-i*2.6,.4,8,1,2,tape,textile);
        disk(chest(s),16,-121,4,8,10,trim);
        disk(chest(s),16,-121,6,5,4,brass);
      }
      ribbon(1,[[0,-58,30],[0,-77,37],[0,-99,41],[0,-130,40],[0,-170,35]],3,tape,graphite);
      for(let i=0;i<3;i++) {
        rect(front,0,-71-i*14,2,33,5,8,tape,textile);
        rect(front,0,-71-i*14,4,10,5.5,4,brass);
      }
    }

    // An orange rescue jacket. A quilted shawl wraps the neck in three soft
    // ridges, dropping into a deep V above the zip. No shoulder harness.
    function rescueJacket() {
      const orange=['#d94926','#d65d2c','#cc4226'][(id>>>5)%3], seam='#982f21';
      const ecru='#f2dfbc', shade='#bba88a';
      under(orange,ecru,71,23);
      neck(seam,graphite);
      loft([
        [-45,24,25,shade],[-46,30,29,ecru],[-48,33,33,ecru],
        [-51,35,34,shade],[-52,39,36,ecru],[-55,43,39,ecru],
        [-57,44,40,shade],[-58,48,42,ecru],[-61,51,43,ecru],
        [-65,52,43,ecru],[-67,51,42,shade],[-70,48,36,seam]
      ],1,36,.90,(y,a,b)=>b>0?-(1-Math.abs(a))*(8-.44*(y+45)):0);
      ribbon(1,[[0,-74,39],[0,-89,41],[0,-108,41],[0,-129,40],[0,-169,35]],3,seam,graphite);
      rect(front,0,-88,3,7,11,8,steel,metal,1.5);
      rect(front,0,-88,4,3,6,2,seal);
      for(const s of sides) {
        // Contrasting diamond patches conform to the curve of each sleeve.
        const arm=(u,v,z)=>{
          const a=1-u*.042;
          return [s*(71-v*.16+(23+z-v*.23)*cos(a)),-90+v,(26+z-v*.23)*sin(a)];
        };
        arm.flip=s<0;
        panel(arm,[[0,-11],[12,0],[0,12],[-12,0]],2.5,8,ecru,textile,.09);
        panel(arm,[[0,-7],[8,0],[0,8],[-8,0]],3.5,3,seam,textile);
        for(let j=0;j<rank;j++) rect(arm,0,-3+j*2,4.3,5,1,1,ivory,textile);
        const coat=chest(s);
        rect(coat,30,-132,1,42,25,12,orange,textile,4);
        rect(coat,30,-123,2,40,4,2,seam,textile);
        rect(coat,14,-125,3,5,8,2,steel);
      }
      // A single tilted telemetry unit opposite the stitched callsign strip.
      const panelMap=(x,y,z)=>[hand*(31+x-y*.12),-93+y+x*.12,43+z-.18*x];
      panelMap.flip=hand<0;
      rect(panelMap,0,0,3,40,32,15,ecru,ceramic,4);
      rect(panelMap,0,0,5,34,26,4,graphite,rubber,3);
      for(let i=0;i<3;i++) rect(panelMap,-8,6-i*6,6,12,3,2,i===0?lamp:steel,i===0?glow:metal);
      for(let i=0;i<3;i++) rect(panelMap,3+i*5,0,7,3,16,4,i===rank%3?orange:ivory,ceramic);
      const tag=chest(-hand);
      rect(tag,33,-86,2,30,10,10,seam,textile,2);
      rect(tag,33,-86,3,26,6,2,ivory,textile);
      for(let j=0;j<5;j++) rect(tag,25+4*j,-86,4,2,1+((id>>>j)%4),2,graphite,textile);
    }

    // A broad field tunic with square shoulder tabs, a radio and a diagonal
    // utility sling. The pockets sit directly on the lower vest.
    function fieldVest() {
      const base='#4c573e', canvas='#829051', lining='#373d29', tab='#eabe4a';
      under(base,tab,80,25);
      neck(lining,tab,2);
      loft([[-54,30,26,base],[-57,35,31,canvas],[-65,59,36,canvas],
        [-77,65,39,canvas],[-84,65,40,lining],[-113,61,43,base],
        [-144,56,40,base],[-148,56,40,lining],[-168,54,36,canvas]],1,20,.58);
      for(const s of sides) {
        loft([[-56,17,19,lining,textile,63,0,3],[-58,24,25,canvas,textile,65,0,5],
          [-63,26,27,canvas,textile,65,0,5],[-68,26,28,lining,textile,65,0,5],
          [-76,27,28,base,textile,67,0,5],[-83,24,25,lining,textile,68,0,5]
        ],s,12,.49);
        const shoulder=mount(s,1,(x,y)=>30-.18*(x-64));
        for(let i=0;i<rank;i++) rect(shoulder,66+i*5,-65-i,1,3,9,9,tab,textile);
        const pocket=mount(s,1,(x,y)=>46-.005*(x-26)**2);
        rect(pocket,31,-117,5,38,38,20,base,textile,4);
        rect(pocket,31,-105,8,39,14,8,canvas,textile,3);
        rect(pocket,31,-113,10,10,14,4,lining,textile);
        disk(pocket,31,-116,11,2,2,steel);
      }
      ribbon(hand,[[-53,-56,28],[-43,-63,38],[-22,-76,43],[11,-94,51],
        [31,-112,57],[49,-128,52],[56,-140,33]],13,lining,base);
      const slide=(u,v,z)=>[hand*(u*.64-v*.77-20),-77+v*.64+u*.77,45+z-v*.33];
      slide.flip=hand<0;
      rect(slide,0,0,3,21,15,8,steel,metal,2);
      rect(slide,0,0,4,15,9,2,lining,rubber);
      rect(slide,0,0,5,14,3,2,tab);
      const radio=mount(hand,1,()=>40);
      rect(radio,43,-78,4,21,31,22,graphite,metal,3);
      rect(radio,43,-73,6,15,6,3,seal,rubber);
      rect(radio,43,-73,7,9,2,2,lamp,glow);
      for(let i=0;i<4;i++) rect(radio,43,-80-i*3,6,14,1.5,3,trim,metal);
      rect(radio,49,-49,-3,3,32,5,graphite,rubber);
      rect(radio,49,-61,-2,6,9,7,steel);
      rect(radio,49,-36,-2,4,5,6,lining,rubber);
    }

    // Three hard-shell builds. Shoulder volume, gorget height, and plumbing
    // are coordinated with the breathing unit on each pressure vessel.
    function armor() {
      const heavy=fleetId===20, linked=fleetId===12;
      const coat=heavy?'#284d7c':linked?'#384440':'#202832';
      const edge=heavy?'#d3a35a':linked?'#608577':'#687988';
      const signal=heavy?'#f7c76b':linked?'#95ff9a':'#ff5b48';
      under(graphite,seal,81,25);
      neck(steel,edge);
      loft([
        [-47,37,34,trim,metal,0,0,0,6],[-45,52,41,edge,metal,0,0,0,11],
        [-48,53,42,steel,metal,0,0,0,11],[-62,60,46,coat,metal,0,0,0,9],
        [-67,60,46,seal,rubber,0,0,0,9],[-76,56,43,trim,metal,0,0,0,6]
      ],1,heavy?18:12,.68);
      for(const s of sides) {
        const side=chest(s);
        if(heavy) {
          // Deep dished shoulders with an articulated gilded rim and radial bosses.
          const lift=hand===s?3:0;
          loft([
            [-42+lift,13,13,coat,metal,71],[-45+lift,26,27,coat,metal,73],
            [-52+lift,35,34,coat,metal,76],[-64,40,40,coat,metal,79,0,2],
            [-82,42,43,coat,metal,81,0,5],[-84,43,44,brass,metal,81,0,5],
            [-92,43,44,edge,metal,81,0,5],[-94,42,43,brass,metal,81,0,5],
            [-100,39,40,seal,rubber,81,0,6],[-109,35,35,coat,metal,81,0,6]
          ],s,20,.88);
          const shoulder=mount(s,1,(x,y)=>44-.014*(x-80)**2-.012*(y+82)**2);
          for(let i=-2;i<=2;i++) disk(shoulder,81+i*13,-88-i*1.5,1.4,2.6,7,brass,metal,8);
          if(s===hand) {
            disk(shoulder,80,-67,2,13,10,edge);
            disk(shoulder,80,-67,3,10,3,seal);
            for(let i=0;i<6;i++){
              const a=i*PI/3;
              panel(shoulder,[[0,1],[2,6],[0,10],[-2,6]].map(([x,y])=>
                [80+cos(a)*x-sin(a)*y,-67+sin(a)*x+cos(a)*y]),5,3,brass);
            }
          } else for(let i=0;i<rank;i++) {
            const x=66+i*8;
            panel(shoulder,[[x,-76],[x+4,-76],[x+12,-56],[x+8,-56]],1.4,8,edge);
          }
        } else if(linked) {
          // Offset vertical power cells. A bundle of rigid conduits terminates
          // on the luminous central coupling.
          for(let i=0;i<3;i++){
            const x=56+i*18, y=-31-(s===hand?0:19)-i*9-((id>>>(i+3))%6);
            loft([[y,7,12,steel,metal,x],[y-3,11,17,coat,metal,x],
              [y-9,11,17,seal,rubber,x],[y-12,11,17,signal,glow,x],
              [y-15,11,17,graphite,metal,x],[-99,12,20,coat,metal,x]],s,10,.63);
          }
          for(let i=0;i<3;i++) {
            const x=56+17*i;
            const y=-58-i*6-(s===hand?0:9);
            hose(s,1,[[x,y,12,6],[x,y,20,6,trim,metal],[x,y-2,26,4],
              [x-4,y-6,34,4],[x-13,y-9,39,4,edge,metal],[x-22,y-11,43,4],
              [22,y-14,50,4],[13,y-14,50,4,steel,metal]]);
          }
        } else {
          // Upswept pentagonal shoulder armour overlaps the clavicle.
          const shield=mount(s,1,(x,y)=>47-.24*x);
          panel(shield,[[42,-86],[80,-101],[111,-79],[98,-47],[61,-54],[41,-64]],1,54,coat,metal,.13,true);
          panel(shield,[[51,-63],[91,-58],[87,-66],[51,-70]],3,5,edge,metal,.08);
          panel(shield,[[91,-58],[104,-76],[101,-79],[87,-66]],3,5,edge,metal,.08);
          for(let i=0;i<rank;i++) {
            const x=66+6*i;
            panel(shield,[[x,-88],[x+3,-89],[x+7,-74],[x+4,-74]],4,5,i===0?signal:steel,i===0?glow:metal);
          }
          panel(shield,[[63,-109],[89,-116],[110,-94],[108,-83],[73,-101]],-3,51,trim,metal,.09,true);
          const cheek=(u,v,z)=>[s*(105.4-.406*v+z),-65+v,-4-u];
          cheek.flip=s<0;
          rect(cheek,0,0,1.5,34,15,8,trim,metal,3);
          rect(cheek,0,0,3,29,10,4,seal,rubber);
          for(let i=0;i<4;i++) rect(cheek,-10+i*7,0,4,3,7,2,i===rank-1?signal:steel,i===rank-1?glow:metal);
        }
        for(let i=0;i<(linked?5:3);i++) {
          if(linked) {
            const y=-82-i*15;
            panel(side,[[3,y-18],[20,y-22],[58,y-5],[54,y+7],[19,y-9],[3,y-5]],3,14,coat,metal,.1);
            rect(side,17,y-13,4,12,2,4,i===rank?signal:edge,i===rank?glow:metal);
            continue;
          }
          const y=-75-24*i;
          panel(side,[[2,y-28],[20,y-34],[54,y-17],[55,y+7],[26,y+2],[2,y-4]],
            3-i,15,i%2?trim:coat,metal,.11);
        }
        if(!linked) {
          panel(side,[[12,-101],[50,-84],[48,-79],[12,-92]],7,9,edge,metal,.11);
          for(let j=0;j<rank;j++) disk(side,30+j*5,-72,6,1.6,8,j===0?signal:steel,j===0?glow:metal);
        }
      }
      if(linked||heavy){
        disk(flat,0,-77,52,22,15,edge,metal,heavy?8:12);
        disk(flat,0,-77,55,18,6,graphite);
        disk(flat,0,-77,56,14,4,signal,glow);
        disk(flat,0,-77,58,11,4,seal,rubber);
        for(let i=-2;i<=2;i++) rect(flat,0,-77+i*3.5,60,17-3*Math.abs(i),2,3,i===0?signal:steel,i===0?glow:metal);
      } else {
        panel(flat,[[-14,-91],[14,-91],[23,-64],[17,-56],[-17,-56],[-23,-64]],52,18,edge,metal,.12);
        panel(flat,[[-11,-87],[11,-87],[19,-62],[-19,-62]],54,4,seal,rubber,.08);
        for(let i=0;i<5;i++) rect(flat,0,-65-i*4.5,56,29-2.3*i,2,3,i===0?signal:steel,i===0?glow:metal);
      }
      rect(rear,0,-100,50,65,79,24,coat,metal,12);
      for(let i=0;i<6;i++) rect(rear,0,-81-i*7,52,46,4,5,i===0?signal:seal,i===0?glow:rubber);
    }

    // Ceremonial pieces are layered from the bottom up so their raised
    // edges and shadows remain legible when the camera swings around them.
    function mantle() {
      const fan=fleetId===7, bronze=fleetId===13, ribbed=fleetId===15, hunter=fleetId===16;
      const base=fan?'#304d70':bronze?'#67422b':ribbed?'#29373b':hunter?'#604737':'#71342a';
      const binding=fan?'#a7dfdc':bronze?'#d9ac63':ribbed?'#a3afa8':hunter?'#b69365':'#a94a31';
      const jewel=fan?'#70dffc':bronze?'#80dfaa':ribbed?'#ecf9da':hunter?'#f8b245':'#ff7953';
      const metalwork=fan||ribbed?steel:brass;
      if(bronze) {
        loft([[-57,31,27,base],[-80,54,30,base],[-120,63,36,base],
          [-147,61,37,base],[-170,58,36,base]],1,20,.76);
        sleeves(base,binding,19,68,-82);
      } else if(ribbed) under(base,base,69,21,-78);
      else under(base,binding,fan?67:78,fan?19:24);
      neck(base,metalwork);
      if(bronze) {
        // Vary the centres of successive shell courses. The broadest tier
        // projects out over both arms, like a bell.
        for(let i=0;i<6;i++){
          const y=-46-i*15, w=[48,72,98,105,99,92][i], d=40+i*2;
          loft([
            [y+4,w*.65,d-9,base,metal],[y,w*.88,d-4,binding,metal],
            [y-7,w,d,i%2?'#9d6f3c':'#bd8946',metal],[y-10,w+1,d+1,binding,metal],
            [y-14,w*.96,d-1,base,metal],[y-17,w*.92,d-3,graphite,rubber]
          ],1,24,.83,(h,a,b)=>-12*Math.abs(a)-6*b);
        }
        for(const s of sides) {
          const inlay=mount(s,1,(x,y)=>49-.0027*x*x-.18*(y+90));
          for(let i=0;i<rank;i++) {
            const x=42+i*11;
            panel(inlay,[[x,-104],[x+5,-96],[x,-80],[x-5,-96]],2,14,brass,metal,.16);
          }
        }
      } else if(fan) {
        // Pearlescent collar fans, with a long folded silk stole.
        for(const s of sides) {
          for(let i=0;i<5;i++) {
            const x=49+i*11, y=-22-i*10-(id%4);
            const color=i%2?'#729eb5':binding;
            loft([[y,1.2,3,ivory,ceramic,x,-8],
              [y-8,4,9,ivory,ceramic,x,-7,-2],
              [y-15,7,15,color,ceramic,x-1,-5,-3],
              [y-24,9,19,color,ceramic,x-4,0,-4],
              [-89-i*3,15,21,color,ceramic,32+i*9,11,-6],
              [-102-i*2,14,15,'#517d95',ceramic,30+i*5,14,-4],
              [-113,7,10,base,ceramic,30+i*3,13]
            ],s,10,.78);
          }
          ribbon(s,[[35,-58,32],[31,-72,42],[21,-93,46],[18,-117,43],[27,-170,37]],10,'#37618e',binding);
        }
      } else if(ribbed) {
        // A pale rib cage grows out of the dark undersuit. Each rib curves
        // over a shoulder and seats close to the sternum.
        for(const s of sides) {
          for(let i=0;i<8;i++){
            const x=41+Math.min(i,5)*10, y=-46-i*10;
            hose(s,1,[[x-12,y-18,-25,6],[x-3,y-3,-15,8,binding,ceramic],
              [x,y,0,9,binding,ceramic],[x-2,y-3,15,8,binding,ceramic],
              [x-12,y-10,30,7,binding,ceramic],[x*.57,y-16,39,5.6,binding,ceramic],
              [13,y-25,44,4,binding,ceramic],[5,y-26,39,3,base,rubber]]);
          }
        }
        for(let i=0;i<8;i++) {
          disk(front,0,-76-11*i,3,7,10,i%2?base:trim,ceramic);
          disk(front,0,-76-11*i,4,2.5,3,i===rank-2?jewel:steel,i===rank-2?glow:metal,8);
        }
      } else {
        // Heavy overlapping scales. A segmented sash crosses the red mantle,
        // while the leather rig carries a one-sided raised shoulder guard.
        for(const s of sides) {
          const scale=mount(s,1,(x,y)=>46-.0029*x*x-.0013*(y+105)**2);
          for(let j=3;j>=0;j--) for(let i=0;i<5;i++){
            const x=14+i*16+(j%2)*6, y=-63-j*16-i*3;
            const c=(j+i+id)%4===0?binding:mix(base,binding,.32+.12*((i+j)%3));
            panel(scale,[[x,y-24],[x+11,y-14],[x+10,y],[x-10,y+3],[x-12,y-12]],
              6-j*2,14,c,hunter?textile:metal,.16);
            disk(scale,x,y-7,7-j*2,1.8,4,metalwork,metal,6);
          }
          if(!hunter||s===hand) {
            const shoulder=mount(s,1,(x,y)=>43-.16*x);
            for(let i=0;i<3;i++){
              const x=61+i*17,y=-34-i*9-(hunter?4:0);
              panel(shoulder,[[x-22,y-37],[x-3,y-55],[x+15,y-30],[x+8,y],[x-15,y-13]],
                -3*i,53,i%2?base:binding,hunter?ceramic:metal,.2,true);
              panel(shoulder,[[x-7,y-16],[x+6,y-5],[x+7,y-12],[x-10,y-27]],2-3*i,6,metalwork);
            }
            const boss=(u,v,z)=>[s*(106.4-.233*v+z),(hunter?-70:-66)+v,-3-u];
            boss.flip=s<0;
            disk(boss,0,0,1.5,11,8,metalwork);
            disk(boss,0,0,3,8,4,base);
            disk(boss,0,0,4.5,4.5,3,hunter?jewel:metalwork,hunter?glow:metal,6);
          }
        }
        if(hunter) {
          for(const s of sides) ribbon(s,[[48,-61,38],[38,-76,47],[29,-106,49],[16,-136,47],[7,-170,42]],6,'#2f2726',brass);
          for(let i=0;i<7;i++){
            const x=(i-3)*11,y=-83+Math.abs(i-3)*6;
            panel(flat,[[x,y-16],[x+4,y],[x-4,y]],53,10,ivory,ceramic,.17);
          }
        } else {
          ribbon(hand,[[52,-55,36],[38,-70,49],[8,-94,55],[-28,-128,51],[-52,-154,40]],12,'#352c2e',brass);
          for(let i=0;i<8;i++){
            const x=41-i*11,y=-68-i*10;
            const sash=mount(hand,1,(x,y)=>54-.0036*x*x);
            panel(sash,[[x+3,y-11],[x+10,y-5],[x-4,y+10],[x-11,y+4]],3,7,i%2?brass:steel,metal,.14);
          }
        }
      }
      if(fan||bronze||hunter){
        const y=bronze?-76:fan?-84:-92;
        const z=bronze?51:fan?46:55;
        panel(flat,[[0,y-25],[14,y],[0,y+21],[-14,y]],z,17,metalwork,metal,.17);
        panel(flat,[[0,y-16],[9,y],[0,y+13],[-9,y]],z+2,4,base,ceramic,.15);
        panel(flat,[[0,y-9],[5,y],[0,y+8],[-5,y]],z+4,4,jewel,glow,.12);
      }
    }

    function pressureShell() {
      const white='#e2e7e8';
      neck(white,graphite);
      sleeves(white,white,19,67,-68,.15);
      loft([
        [-48,33,33,graphite,rubber],[-51,35,34,seal,rubber],[-52,37,35,stripe,ceramic],
        [-57,43,37,white,ceramic],[-63,63,38,white,ceramic],[-71,79,38,white,ceramic],
        [-81,85,39,white,ceramic],[-86,84,40,graphite,rubber],
        [-88,82,41,stripe,ceramic],[-103,73,42,white,ceramic],[-128,61,42,white,ceramic],
        [-149,56,39,white,ceramic],[-170,54,37,white,ceramic]
      ],1,32,.81,(y,a,b)=>y>-100?-Math.abs(a)*6+Math.min(1,(-y-44)/30)*8*b:0);
      for(const s of sides) {
        const chestMap=mount(s,1,(x,y)=>43-.0024*x*x-.0015*(y+105)**2);
        panel(chestMap,[[27,-133],[47,-104],[76,-85],[69,-111],[44,-149]],0,15,graphite,rubber,.1);
        panel(chestMap,[[28,-132],[50,-105],[68,-93],[50,-110]],2,6,stripe,ceramic);
      }
      rect(flat,0,-67,41,22,4,7,graphite,rubber,1.4);
      rect(flat,0,-67,42,6+rank*2,1.8,2,lamp,glow);
      disk(chest(hand),27,-98,1,8,8,steel);
      disk(chest(hand),27,-98,3,6,4,graphite);
      rect(chest(hand),27,-98,4,7,2,2,stripe);
    }

    if([9,10,18,19].includes(fleetId)) { bridgeUniform(); return faces; }
    if(fleetId===3) { flotationVest(); return faces; }
    if(fleetId===6) { rescueJacket(); return faces; }
    if(fleetId===14) { fieldVest(); return faces; }
    if([5,12,20].includes(fleetId)) { armor(); return faces; }
    if([7,11,13,15,16].includes(fleetId)) { mantle(); return faces; }
    if(fleetId===22) { pressureShell(); return faces; }

    // Yard pilots wear the original technical suit with a pressure bearing.
    let last;
    for (const [y,w,d] of [[-54,32,28],[-61,52,32],[-71,65,36],[-87,69,40],
                           [-117,65,42],[-137,61,40],[-149,58,38],[-153,60,39],[-170,55,36]]) {
      const row=ring(20,t=>[w*signedPow(cos(t),.73),y,d*signedPow(sin(t),.73)]);
      if (last) bridge(last,row,cloth,'cloth');
      last=row;
    }
    cap(last,graphite,'cloth');

    // Ribbed neck bellows, steel pressure bearing and a canted porcelain lock ring.
    // The front drops under the moving chin seal.
    last=null;
    for (const [y,w,d,col,mat,tilt] of [
      [-44,30,28,seal,rubber,0],[-46,34,31,graphite,rubber,1],
      [-49,35,32,seal,rubber,1],[-50,38,35,steel,metal,2],
      [-53,38,35,trim,metal,2],[-54,36,34,seal,rubber,2],
      [-56,40,37,graphite,rubber,3],[-57,44,40,steel,metal,4],
      [-59,46,42,shell,ceramic,4],[-64,48,44,shell,ceramic,5],
      [-65,48,44,stripe,ceramic,5],[-67,47,43,seal,rubber,5],
      [-70,43,40,trim,metal,5],[-72,39,35,graphite,rubber,5]
    ]) {
      const row=ring(24,t=>[w*cos(t),y-tilt*sin(t),d*sin(t)]);
      if (last) bridge(last,row,col,mat);
      else cap(row,seal,rubber,true);
      last=row;
    }
    rect(flat,0,-66,46,21,10,6,trim,metal,2);
    rect(flat,0,-66,47.5,12,6,2,seal,rubber);
    rect(flat,0,-65.6,48,8,2,1,lamp,'light');

    for (const side of [-1,1]) {
      const lock=mount(side,1,(x,y)=>49.4-.47*x-.21*(y+65));
      rect(lock,20,-65,1,8,7,5,trim,metal,1.1);
      rect(lock,20,-65,2,4,5,1.5,steel);
      rect(lock,20,-64.8,2.4,3,1.5,1,brass);

      // Sleeve folds gather under the shoulder shell and at the elbow. Shift the
      // ridges around the arm so they don't read as stacked rigid rings.
      let sleeve;
      for (const [y,x,w,d,skew,fold] of [
        [-69,70,11,15,0,0],[-84,75,22,26,0,0],[-106,78,23,26,4,0],
        [-114,79,22,25,4,0],[-119,80,23,27,3,.5],[-122,81,23,26,2,1],
        [-129,81,24,27,1,1],[-143,82,23,26,2,0],[-149,83,21,24,2,1],
        [-153,83,23,26,1,1],[-158,84,20,23,0,1],[-163,84,21,24,0,1],
        [-170,84,20,23,0,0]
      ]) {
        const row=ring(14,t=>{
          const r=fold*Math.sin(3*t+.22*y+side);
          return [side*(x+(w+r)*cos(t)),y-skew*cos(t)+fold*sin(2*t+side), (d+r)*sin(t)+(-y-80)*.1];
        });
        if(sleeve) bridge(sleeve,row,y===-119 || y===-153?trim:y===-122?graphite:cloth,'cloth',side<0);
        sleeve=row;
      }
      cap(sleeve,graphite,'cloth',side<0);

      // Clamshell shoulder guards cant outwards over the deltoid.
      let shoulder;
      for (const [y,x,w,d,drop,col,mat] of [
        [-62,66,7,10,1,shell,ceramic],[-64,68,15,18,3,shell,ceramic],
        [-70,71,22,26,5,shell,ceramic],[-79,74,26,32,7,shell,ceramic],
        [-88,76,28,33,8,shell,ceramic],[-93,77,28,33,8,stripe,ceramic],
        [-95,77,28,33,8,shell,ceramic],[-101,78,28,32,8,shell,ceramic],
        [-103,78,28,32,8,steel,metal],[-105,78,27,31,8,trim,metal],
        [-109,78,27,31,8,seal,rubber],[-109,78,22,25,8,graphite,rubber]
      ]) {
        const row=ring(16,t=>[side*(x+w*cos(t)),y-drop*cos(t),d*sin(t)+1]);
        if (shoulder) bridge(shoulder,row,col,mat,side<0);
        else cap(row,col,mat,side>0);
        shoulder=row;
      }

      // Recessed signal strip at the leading edge of each guard. The two sides
      // encode the pilot's group and grade with a different number of ticks.
      const shoulderMap=(u,v,z)=>[side*(76+u-v*.24),-82+v-u*.27,
        33.9-.023*u*u-.035*Math.max(0,v)**2+z];
      shoulderMap.flip=side<0;
      rect(shoulderMap,0,0,1.4,22,7,4,trim,metal,1.5);
      rect(shoulderMap,0,0,2,17,4,1.5,seal,rubber);
      rect(shoulderMap,-3,0,2.5,8,1.8,1,lamp,'light');
      const ticks=1+((id>>>(side<0?3:7))%3);
      for(let i=0;i<ticks;++i) rect(shoulderMap,3+i*2,0,2.5,1,2,1,brass);
      for(const u of [-7,-3,1]) panel(shoulderMap,
        [[u,-18],[u+1.9,-18],[u+4,-14],[u+2.1,-14]],1.4,5,trim,ceramic);

      const port=(u,v,z)=>[side*(101-.35*v-.014*u*u+z),-86+v,2-u];
      port.flip=side<0;
      panel(port,ring(10,t=>[7*cos(t),7*sin(t)]),1.6,6,trim,metal,.14);
      panel(port,ring(10,t=>[4.5*cos(t),4.5*sin(t)]),2.1,2,seal,rubber);
      panel(port,ring(6,t=>[3*cos(t),3*sin(t)]),2.8,1.3,steel);
      rect(port,0,0,3.1,3.8,1,1,graphite);

      // Embroidered squadron shield and split chevron on the upper sleeve.
      const patch=(u,v,z)=>{
        const a=.72-u*.038;
        return [side*(82+(24+z)*cos(a)),-135+v,5+(27+z)*sin(a)];
      };
      patch.flip=side<0;
      const badge=[[-10,-5],[0,-12],[10,-5],[10,9],[7,12],[-7,12],[-10,9]];
      panel(patch,badge,.5,5,brass,'cloth',.05);
      panel(patch,badge.map(([x,y])=>[x*.88,y*.88]),1.3,1,graphite,'cloth');
      for (const s of [-1,1]) {
        const half=(x,y,z)=>patch(s*x,y,z);
        half.flip=s*side<0;
        panel(half,[[1,-4],[7,0],[7,4],[1,1]],2.3,1.3,fleet,'cloth');
      }
      rect(patch,0,6,2.6,8,1.6,1.5,stripe,'cloth');

      // Two independently fitted pectoral shields and articulated lower plates.
      const front=mount(side,1,chestZ);
      panel(front,[[3,-109],[13,-117],[36,-109],[48,-87],[43,-72],[31,-67],[3,-77]],2,11,shell,ceramic,.10);
      panel(front,[[3,-128],[13,-136],[33,-126],[37,-112],[12,-120],[3,-113]],1,9,trim,metal,.11);
      panel(front,[[3,-149],[14,-155],[36,-143],[34,-130],[12,-140],[3,-133]],0,8,graphite,rubber,.08);
      panel(front,[[6,-86],[32,-75],[31,-72],[6,-82]],3,3,stripe,ceramic);

      // A continuous webbing loop travels over the shoulder. Its dark gussets
      // surround a broad woven centre with bright stitched selvages.
      let strap;
      for (const [x,y,z,ny,nz] of [
        [35,-170,-33,0,-1],[39,-132,-41,0,-1],[46,-95,-40,0,-1],
        [51,-76,-36,.5,-.87],[53,-64,-25,.82,-.57],[54,-59,-13,.98,-.2],
        [54,-58,1,1,0],[54,-60,16,.94,.34],[53,-67,29,.69,.72],
        [50,-80,39,.42,.91],[45,-96,44,.12,.99],[39,-119,46,0,1],
        [33,-138,43,-.15,.99],[26,-158,40,-.1,1],[24,-170,39,0,1]
      ]) {
        const row=[[-9,-5],[9,-5],[9,0],[7,2],[5.7,2],[-5.7,2],[-7,2],[-9,0]]
          .map(([u,v])=>[side*(x+u),y+ny*v,z+nz*v-u*.19*nz]);
        if (strap) bridge(strap,row,i=>i===4?trim:i===3||i===5?steel:graphite,'cloth',side<0);
        strap=row;
      }
      // Locking slide buckle. A short tab exits under the crossbar.
      const buckle=(u,v,h)=>[side*(43+u+v*.29),-104+v-u*.29,46-.19*u-.10*v+h];
      buckle.flip=side<0;
      rect(buckle,0,0,2,22,18,6,steel,metal,3);
      rect(buckle,0,0,2.6,15,13,1,seal,rubber);
      rect(buckle,0,-4,3.6,12,11,1.5,trim,'cloth');
      rect(buckle,0,1,5,18,3.8,3,brass);
      rect(buckle,0,-6,4,9,1.4,1,stripe,ceramic);

      // Stitched keeper and pull loop above the slide.
      const keeper=(u,v,z)=>[side*(51+u+v*.29),-77+v-u*.28,38+z-v*.65-u*.18];
      keeper.flip=side<0;
      rect(keeper,0,0,4,19,8,7,graphite,'cloth');
      rect(keeper,0,0,5,15,3,1.5,stripe,'cloth');
      rect(keeper,0,0,6,6,4,2,steel);

      // Low transverse strap mates with the rotary quick release.
      const web=mount(side,1,(x,y)=>47-.0026*x*x);
      panel(web,[[0,-157],[36,-147],[37,-135],[0,-144]],0,6,trim,'cloth');
      for(const y of [-156,-146])
        panel(web,[[1,y],[34,y+9],[34,y+10],[1,y+1]],.5,1,steel,'cloth');
      rect(web,30,-142,2,5,17,5,graphite,rubber);
      rect(web,30,-141,3,2,12,2,steel);

      // Rear umbilical retaining brackets.
      const bracket=mount(side,-1,(x,y)=>42-.2*(x-45));
      rect(bracket,44,-104,1,20,13,6,trim,metal,2);
      rect(bracket,44,-104,2,15,5,2,steel);
      rect(bracket,44,-104,3,9,3,1.5,seal,rubber);
    }

    panel(flat,ring(12,t=>[15*cos(t),-150+15*sin(t)]),49,9,steel,metal,.13);
    panel(flat,ring(12,t=>[11*cos(t),-150+11*sin(t)]),50,2,seal,rubber);
    panel(flat,ring(8,t=>[8*cos(t),-150+8*sin(t)]),52,3,stripe,ceramic,.17);
    rect(flat,0,-150,54,12,3,3,brass);

    // Sternum instrument on the side opposite the supply hose.
    const supply=(id&1)?1:-1;
    const consoleMap=mount(-supply,1,chestZ);
    rect(consoleMap,19,-98,5,26,19,7,trim,metal,3);
    rect(consoleMap,19,-98,6,22,15,2,seal,rubber);
    rect(consoleMap,16,-94,7,11,2,1.5,lamp,'light');
    rect(consoleMap,25,-94,7,3,2,1.5,amber,'light');
    for(let i=0;i<3;i++) rect(consoleMap,13+i*6,-101,8,4,5,3,i===0?stripe:steel,ceramic);

    // Life-support cassette on the spine. Deep chamfers keep the side profile
    // compact, with room above it for both feed lines.
    panel(rear,[[-30,-144],[-20,-156],[20,-156],[30,-144],[35,-89],[26,-72],[-26,-72],[-35,-89]],56,25,trim,metal,.13,true);
    rect(rear,0,-108,59,50,56,5,shell,ceramic,7);
    rect(rear,0,-109,61,38,34,3,graphite,rubber,4);
    for(let i=0;i<5;i++) rect(rear,0,-99-i*5,63,31,2,2.5,trim,metal);
    rect(rear,0,-86,60,24,4,3,seal,rubber);
    rect(rear,-3,-86,61,13,1.8,1.5,lamp,'light');
    rect(rear,7,-86,61,3,1.8,1.5,amber,'light');
    for (const s of [-1,1]) {
      rect(rear,s*14,-133,60,11,5,2,trim);
      rect(rear,s*14,-133,61,7,3,2,stripe,ceramic);
    }

    // Transport a circular section along each hose. Ferrules are part of the
    // sweep so their ends stay seated on bends.
    function hose(s,f,path) {
      let prev, u=[1,0,0];
      path.forEach(([x,y,z,r,col=graphite,mat=rubber],i)=>{
        const a=path[Math.max(0,i-1)],b=path[Math.min(path.length-1,i+1)];
        const t=unit([s*(b[0]-a[0]),b[1]-a[1],f*(b[2]-a[2])]);
        const v=unit(cross(t,u));
        u=cross(v,t);
        const row=ring(8,angle=>[s*x,y,f*z].map((k,j)=>k+r*(u[j]*cos(angle)+v[j]*sin(angle))));
        if(prev) bridge(prev,row,col,mat);
        prev=row;
      });
    }
    hose(supply,1,[
      [31,-61,23,8],[35,-62,31,8,trim,metal],[36,-63,33,8,steel,metal],
      [37,-64,36,7,brass,metal],[38,-65,38,5,seal],[39,-68,43,5],
      [39,-72,47,5],[38,-77,50,5],[36,-81,52,5,trim,metal],
      [35,-83,53,5,steel,metal],
      ...Array.from({length:20},(_,i)=>{
        const t=(i+1)/21;
        return [35-14*t-1.6*sin(t*PI),-83-26*t,53+2*t+2*sin(t*PI),
          i%2?5.15:4.25,i%2?graphite:seal];
      }),
      [21,-109,55,5],
      [20,-112,54,6,steel,metal],[19,-115,52,6,brass,metal],
      [18,-118,49,8,trim,metal],[18,-120,45,8,steel,metal],[18,-122,39,8,seal]
    ]);
    for(const s of [-1,1]) hose(s,-1,[
      [23,-60,28,6],[25,-59,37,6,trim,metal],[26,-59,40,6,steel,metal],
      [27,-60,43,4],[28,-62,47,4],[28,-65,49,4],[28,-69,50,4],
      [27,-74,50,5,brass,metal],[26,-78,50,5,trim,metal],[25,-83,49,5,seal]
    ]);
    return faces;
  }
  root.PilotSuit = PilotSuit;
  if (commonJS) module.exports = PilotSuit;
})(globalThis);
