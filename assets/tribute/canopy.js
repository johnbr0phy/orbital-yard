/* Cockpit and bridge interiors. The big window is clear in flight.
   Only the small, self-contained communications feed includes a sky. */
(function (root) {
  'use strict';
  const plates = new WeakMap();
  const clamp = (x, lo=0, hi=1) => Math.max(lo, Math.min(hi,x));
  const tau = Math.PI * 2;

  function tools(c) {
    function stops(g, colors) {
      if (!g || !g.addColorStop) return colors[0];
      colors.forEach((color,i) => g.addColorStop(i/(colors.length-1), color));
      return g;
    }
    function linear(x,y,u,v,...colors) {
      return stops(c.createLinearGradient?.(x,y,u,v), colors);
    }
    function glow(x,y,r,core,mid='#88bdff10',sy=1) {
      if (!c.createRadialGradient) return;
      c.save();
      c.translate(x,y);
      c.scale(1,sy);
      c.fillStyle=stops(c.createRadialGradient(0,0,0,0,0,r),[core,mid,'transparent']);
      c.fillRect(-r,-r,2*r,2*r);
      c.restore();
    }
    function path(a) {
      c.beginPath();
      c.moveTo(a[0],a[1]);
      for(let i=2;i<a.length;){
        if (Array.isArray(a[i])) c.bezierCurveTo(...a[i++]);
        else { c.lineTo(a[i],a[i+1]); i+=2; }
      }
    }
    function poly(a,col) {path(a); c.closePath(); c.fillStyle=col; c.fill();}
    function line(a,col,n=1) {path(a); c.strokeStyle=col; c.lineWidth=n; c.stroke();}
    function rect(x,y,w,h,col) {c.fillStyle=col; c.fillRect(x,y,w,h);}
    function dot(x,y,r,col) {c.fillStyle=col; c.beginPath(); c.arc(x,y,r,0,tau); c.fill();}
    function bolt(x,y,r) {
      dot(x,y+.23*r,r*1.06,'#a9c2cf68');
      dot(x,y,r,'#03070c');
      dot(x,y,r*.67,linear(x,y-r,x,y+r,'#a3b2b8','#253443','#0d131d'));
      line([x-.35*r,y+.15*r,x+.35*r,y-.15*r],'#030810',.34*r);
    }
    return {c,linear,glow,path,poly,line,rect,dot,bolt,stops};
  }

  // Fleet-specific lighting for the small camera feed. In flight the view
  // through the windows always comes from the live battle.
  function cabin(race) {
    if ([3,6,9,10,14,18,19,23].includes(race)) return 'bridge';
    if ([1,4,8,17,21,25,27].includes(race)) return 'organic';
    if (race===2) return 'crystal';
    return 'flight';
  }
  function randomStream(p) {
    let seed=(p.seed|0)^Math.imul(p.race+1,381625);
    return () => ((seed=Math.imul(seed,1664525)+1013904223|0)>>>0)/4294967296;
  }

  function sky({c,linear,glow,dot,rect,stops},opt) {
    const {p,room}=opt,random=randomStream(p);
    const warm=[3,6,11,13,14,20,24,26].includes(p.race);
    const light=warm?'#e9a876':p.color;
    rect(0,0,520,300,linear(0,0,135,240,'#030819',warm?'#261d2a':'#0b1934','#435b78'));
    glow(390,118,172,light+'60','#3d507728',.74);
    // Backlit wisps with a soft focal plane behind the seat.
    c.save(); c.translate(235,103); c.rotate(-.24);
    for(let i=0;i<110;i++){
      let x=random()*550-260, y=(random()+random()-1)*80;
      glow(x,y,5+random()*75,i%3?'#a4bdd317':'#2d30521a','#7da3bb0a',.15+random()*.55);
    }
    c.restore();
    for(let i=0;i<180;i++) {
      const x=random()*520,y=random()*190,r=.14+Math.pow(random(),5)*1.08;
      if (r>.85) glow(x,y,r*6,'#e0f1ffb6','#a8dfff29');
      dot(x,y,r,'#dce9ff6c');
    }
    // Fading atmospheric bands follow the curvature of the planet.
    const x=65+random()*370,y=776,r=635+random()*62;
    const limb=stops(c.createRadialGradient?.(x,y,r-80,x,y,r+18),[
      '#050d19','#09182a','#122843','#24425e','#32617c','#47809b','#6da6bd','#a0deff','#629acf60','#689bef00']);
    rect(0,0,520,300,limb);
    glow(405,121,163,light+'8a',warm?'#e4935e3b':'#578ee44c');
    glow(372,122,79,'#d5f7ff63','#66aaf822',.48);
    const sx=78+random()*87,sy=40+random()*60;
    glow(sx,sy,134,warm?'#ffd6ac9e':'#bdd0e579',warm?'#ef764025':'#618bd927');
    if(room==='flight') glow(sx,sy,48,warm?'#efceb590':'#b7d6ec69',light+'2d',.74);
    glow(277,71,135,p.color+'59','#50648f29',1.3);
    rect(0,0,520,300,linear(0,0,0,243,'#04081733','#0308164a','#070b13c7'));
  }

  // Wide observation windows and a second row of stations well behind
  // the officer. Soft indicator lights keep the depth of field on the face.
  function bridge({c,linear,glow,rect,poly,line,dot},opt) {
    const {p,color}=opt,random=randomStream(p);
    const brass=[3,6,14].includes(p.race);
    const lamp=brass?'#ffb475':'#a2ddf2';
    const slant=[9,18,19].includes(p.race)?-40:41;
    const roof=24+random()*20, horizon=135+random()*20;
    for(const i of [0,1]) {
      c.save(); c.translate(i*520,0); c.scale(i?-1:1,1);
      const offset=45+random()*30;
      // Recessed window mullion and its reflection.
      poly([offset,0,offset+45,0,offset+slant+21,horizon,offset+slant,horizon],
        linear(offset,0,offset+slant,horizon,'#c3e8ff18','#c0ffff03'));
      const pillar=[offset,5,offset+slant,horizon];
      line(pillar,'#334756',21);
      line(pillar,'#070e18',19);
      line(pillar,'#192431',12);
      line(pillar,'#0b1421',9);
      line([offset+7,4,offset+slant+8,horizon],lamp+'4d',1.4);
      glow(offset+slant+8,horizon,66,color+'54',color+'1e',.55);
      const top=[-2,roof,170,roof-13,262,roof-13];
      poly([...top,262,-1,-2,-1],linear(0,0,0,roof,'#090e15','#1a2634','#030910'));
      line(top,'#060c14',10);
      line(top,'#314154',3);
      line([4,roof-9,97,roof-16],lamp+'85',3.5);
      glow(46,roof-11,95,lamp+'42',lamp+'17',.28);
      // Sloped workstations under a waist-high sill.
      const sill=[-2,horizon+6,202,horizon-8,261,horizon-8];
      poly([...sill,261,301,-2,301],linear(0,horizon,0,242,'#192535','#070f19','#1e2835','#080e15'));
      line(sill,'#040912',9);
      line(sill,'#a7ceec48',2);
      line([-1,horizon+18,174,horizon+7],color+'45',2.4);
      c.translate(-12,183+random()*15); c.transform(1,-.06,.24,1,0,0);
      poly([0,-7,133,-7,151,50,136,70,0,70],
        linear(0,-7,0,71,'#2c3842','#0a1018','#0b1520','#03080e'));
      rect(1,0,129,40,'#050f19');
      for(let k=0;k<29;k++) {
        const x=random()*108+9,y=4+random()*30,col=k%4?color:lamp;
        if(k%5===0) rect(x,y,3+random()*9,1.5,col+'5a');
        else dot(x,y,1+random()*1.5,col+'53');
        glow(x,y,6+random()*9,col+'3d',col+'09',.7);
      }
      glow(54,16,95,color+'30',color+'11',.7);
      c.restore();
    }
    rect(0,175,520,125,linear(0,175,0,300,'#03081300','#04091348','#02050be8'));
    glow(260,174,174,'#060b12ee','#0c101f8c',1.15);
  }

  // A scalloped membrane surrounds the organic crews. The bays are lit
  // through their tissue, with no metal window seal or artificial seat.
  function organicBay({c,linear,glow,rect,poly,line,dot},opt) {
    const {p}=opt,random=randomStream(p);
    const [tint,lumen,branches,slope]=({
      1:['#1d6665','#78dbbb',4,55],4:['#99602c','#fed381',7,0],8:['#52325b','#c48ab5',8,-44],
      17:['#3e426d','#c7acff',3,-65],21:['#6a2e3a','#e18a70',5,48],25:['#613184','#ceff54',6,-28],
      27:['#0c51ae','#46ffe6',5,36]
    })[p.race];
    rect(0,0,520,300,linear(0,0,0,300,'#070b14','#091622','#02050b'));
    for(const i of [0,1]) {
      c.save(); c.translate(520*i,0); c.scale(i?-1:1,1);
      const bow=16+random()*54;
      glow(147,119,190,tint+'ac',tint+'57',.94);
      glow(161,89,117,lumen+'52',tint+'4a',1.27);
      for(let k=0;k<60;k++){
        const x=33+random()*182, y=18+random()*209;
        const r=.24+random()**4*3.1;
        dot(x,y,r,lumen+'33');
        if(r>1.45) glow(x,y,r*5,lumen+'36',tint+'11');
      }
      // Curved webs branch away from the load-bearing outer shell.
      for(let k=0;k<4;k++) {
        const a=bow+80+k*21;
        const rib=[a,-9,[a-131,46,51+k*10,186,122+k*14,315]];
        poly([...rib,94+k*17,315,[34+k*8,201,a-111,77,a-9,-9]],tint+'1b');
        line(rib,'#060d1a42',5-k);
        line(rib,lumen+'32',.8);
      }
      const root=[bow+123,-22,[20,21,15,163,146,303]];
      poly([...root,-5,303,-5,-2],
        linear(0,0,103,44,'#0c1320','#030710',tint+'87','#0b131c'));
      line(root,'#080d1a',23);
      line(root,linear(0,5,4,280,tint+'35',lumen+'45','#080d1a'),16);
      line(root,'#09131c',10);
      // Taper from a rounded base to a transparent filament.
      for(let k=0;k<branches;k++) {
        const y=(k+.31)*297/branches;
        const tip=80+Math.abs(y-137)*.23+random()*14;
        const bend=11+random()*16, end=y+slope+random()*18;
        const back=[-12,y-bend,[25,y+1,47,y+4,tip,end]];
        const cuticle=linear(-7,y-14,tip,end,'#050913','#0c1820','#07111bf2',tint+'18');
        poly([...back,[45,y+18,27,y+27,-12,y+14]],cuticle);
        line(back,linear(-7,y,tip,end,tint+'38',lumen+'39',lumen+'00'),1.2);
        const edge=[-8,y-bend*.57,[22,y+8,43,y+12,tip,end]];
        line(edge,linear(-6,y,tip,end,'#050911',tint+'69',tint+'00'),6);
        line(edge,linear(-6,y,tip,end,tint+'11',lumen+'44',lumen+'00'),1.2);
        const x=18+random()*13;
        glow(x,y+2,24,lumen+'67',tint+'37',.58);
        dot(x,y+2,1.15+random(),lumen+'84');
      }
      if(p.race===27){
        // Radial suspension cables and finer cross strands behind the crew.
        const strand=(r,k)=>[28+r*Math.cos(k*.39-1.17),128+r*Math.sin(k*.39-1.17)];
        for(let k=0;k<=6;k++){
          line([28,128,...strand(235,k)],'#fff3d065',1.5);
          for(let r=36;r<225&&k;r+=34){
            const [x,y]=strand(r,k),[a,b]=strand(r,k-1);
            line([a,b,[a-5,b,x-5,y,x,y]],lumen+'66',.9);
            dot(x,y,1.65,'#e4fff7');
          }
        }
      }
      glow(71,94,61,tint+'4a',lumen+'0d',1.42);
      c.restore();
    }
    glow(259,160,170,'#050913de','#070b14a3',1.23);
    rect(0,143,520,157,linear(0,143,0,301,'#03050a00','#05081632','#040610de'));
  }

  // Crystal facets continue behind the pilot, with progressively softer,
  // more distant planes nearer the centre of the image.
  function crystalBay({c,linear,glow,poly,line,rect},opt) {
    const random=randomStream(opt.p);
    rect(0,0,520,300,linear(0,0,0,300,'#151226','#1f3553','#090919'));
    for(const side of [0,1]) {
      c.save(); c.translate(520*side,0); c.scale(side?-1:1,1);
      const tint=side?'#70cbff':'#bf9fff';
      glow(137,83,160,tint+'90',tint+'2a');
      for(let k=0;k<4;k++) {
        const x=122-k*43,y=35+random()*146;
        const up=x+70+random()*46,down=x+31+random()*70;
        const edge=[up,-6,x,y,down,306];
        poly([...edge,-6,306,-6,-6],linear(0,y,x,y+32,'#11152c','#070b18','#19213a'));
        poly([up,-6,x,y,x-43,y+20],linear(x-34,y,up,-6,'#322d4b','#101325',tint+'77'));
        poly([x,y,x-43,y+20,down,306],linear(x,y,down,306,tint+'47','#080919'));
        line(edge,tint+'79',1);
        line([x-46,y+21,x,y,x+49,y-23],tint+'5c',.7);
        glow(x,y,40,tint+'68',tint+'0c');
      }
      c.restore();
    }
    glow(268,132,184,'#050817d9','#0e152780',1.18);
    rect(0,162,520,138,linear(0,162,0,300,'#04091800','#030617cc'));
  }

  function seat({c,linear,poly,line,rect,bolt,glow},x,y,size,color) {
    c.save(); c.translate(x,y); c.scale(size,size);
    glow(0,64,132,'#030912ee','#0710199e',1.26);
    for(let i of [-1,1]) {
      c.save(); c.scale(i,1);
      poly([-1,2,59,2,79,13,98,65,110,74,122,189,119,375,-1,375],
        linear(58,13,108,59,'#1c2f40','#030916','#4e6473','#0c131b'));
      const edge=[20,2,59,2,79,13,98,65,110,74,122,189];
      line(edge,linear(0,2,0,158,'#131f2e',i<0?'#957256':'#496884','#384d5f','#0b111b'),4);
      line(edge,linear(0,3,0,181,'#192633',i<0?'#ebbf94':'#9dcff3','#506d8590','#091020'),1.35);
      poly([-1,6,59,6,75,16,91,66,89,85,100,176,-1,176],
        linear(0,18,92,12,'#05090f','#111c27','#26313a','#060c13'));
      for(let j=0;j<7;j++) {
        const yy=24+j*6,xx=77+j*1.96;
        line([xx,yy,xx-5,yy+2,xx-23,yy-1],'#020810',3);
        line([xx,yy+1.4,xx-5,yy+3.4,xx-16,yy+1.8],'#becbd53e',.72);
      }
      bolt(95,73,3.5);
      poly([96,107,104,104,112,169,103,184,98,180],
        linear(92,122,112,120,'#060912','#4a5461','#112030','#141d24'));
      rect(98,84,3,18,color);
      glow(99,89,19,color+'65',color+'17');
      c.restore();
    }
    c.restore();
  }

  // Reuse these contours for the specular response to exterior light.
  function arch({w,h,feed,small,mode,p}) {
    const rail=feed?1:small?1.02:1.64;
    const j=h/rail, half=w/(rail*2);
    const v=feed?1.52:small?.78:1;
    const u=89*v*(mode==='cockpit'?1.4:1);
    const angular=feed&&[5,11,12,16,20,24,26].includes(p.race);
    const rim=angular?[half+1,6,139,6,48,70,37,151,89,j]:
      [half+1,6,[half*.61,6,u,10,60*v,31],[22*v,49,13*v,j*.3,15*v,j*.52],[16*v,j*.71,23*v,j*.75,83*v,j*.93]];
    const brace=!feed&&!small&&mode==='cockpit'?[u*1.57,-10,[u*.96,31,67,89,31,j*.77]]:null;
    return {rail,j,half,v,u,rim,brace};
  }

  // The outer pane catches a displaced reflection of the overhead lights.
  // Only the shallow viewing angles near the seal show fine surface wear.
  function glass({c,linear,glow,line,rect,dot},opt,side,shine,random) {
    const {j,v,rim}=opt.arch;
    c.save();
    c.translate(17*v,14*v);
    line(rim,linear(0,0,0,j*.78,shine+'24','#90cdff19','#d8f4ff04','#83d6fe11'),3*v);
    c.translate(8*v,4*v);
    line(rim,linear(0,0,0,j*.55,shine+'48','#98dcff12','#8dd7ff00'),.86);
    c.restore();
    c.save(); c.scale(v,v); c.translate(65,52); c.rotate(-.29);
    for(let k=0;k<6;k++) {
      const x=k*7;
      if(k!==4) rect(x,-k*.25,5,3,shine+'48');
    }
    glow(16,0,61,side>0?'#82c7ff32':'#ff99532a',shine+'08',.34);
    c.restore();
    for(let i=0;i<115;i++) {
      const x=(28+random()**3*49)*v,y=j*(.1+random()*.61);
      if(i%9===0) line([x,y,x+random()*4,y-2-random()*9],'#cae4ff2e',.56);
      else dot(x,y,.14+random()**3*.94,i%3?'#b1ddff32':'#09172c65');
    }
  }

  // A small, stable fan of fractures spreads from a chipped edge. Keep the
  // cuts on the glass behind the struts, clear of the centre and readouts.
  function chip({c,line,poly,linear,dot},x,y,size,random) {
    c.save(); c.translate(x,y); c.scale(size,size);
    for(let i=0;i<9;i++) {
      c.save(); c.rotate((i-4)*.47+random()*.32);
      const end=17+random()*62, crack=[0,0];
      let dy=0;
      for(let k=1;k<=7;k++) {
        const dx=end*k*k/49;
        dy+=(random()-.5)*(2+k);
        crack.push(dx,dy);
        if(k===4||k===6) {
          const d=random()>.5?1:-1;
          line([dx,dy,dx+4,dy+d*6,dx+7+random()*9,dy+d*10],'#c8e9ff52',.74);
        }
      }
      line(crack,linear(0,0,end,0,'#02081d99','#02081d58','#02081d00'),2.1);
      line(crack,linear(0,0,end,0,'#f2ffffdc','#addfff8a','#cadeff00'),1.05);
      poly([0,0,crack[4],crack[5],crack[6],crack[7],3,2],'#bee8ff44');
      c.restore();
    }
    for(let i=0;i<55;i++) {
      const a=random()*tau,r=2+random()**2*24;
      dot(Math.cos(a)*r,Math.sin(a)*r,.32+random()*.86,'#d4f3ff86');
    }
    c.restore();
  }

  function frame(g,opt) {
    const {c,linear,glow,poly,line,bolt,rect}=g;
    const {w,feed,organic,color,damage}=opt;
    const {rail,j,half,v,u,rim,brace}=opt.arch;
    const random=randomStream(opt.p);
    for(const side of [-1,1]) {
      const cold=side===1;
      c.save(); c.translate(cold?w:0,0); c.scale(cold?-rail:rail,rail);
      const shine=feed?(cold?'#6995ad':'#a27a52'):(cold?'#d0f1ff':'#ffdcad');
      const metal=cold?'#6b92b3':'#b38565';
      if(!feed) {
        glass(g,opt,side,shine,random);
        const fractures=randomStream({...opt.p,seed:opt.p.seed^side});
        if(damage>=(cold?1:2)) chip(g,30*v,j*((cold?.34:.41)+fractures()*.06),cold?1:.8,fractures);
        if(damage===3&&cold) chip(g,38*v,j*.57,.62,fractures);
      }
      // Gasket, anodized lip, and rolled front edge.
      poly([...rim,0,j,-10,j,-10,-12,half+1,-12],
        linear(0,0,41*v,19,'#24313e','#0a101a','#040810','#172431'));
      c.lineJoin='round';
      const layers=feed?[[19,'#03070b'],[14,'#1a2635'],[7,'#070d16']]:
        [[21,'#03070b'],[16,metal],[15,'#141f2b'],[12,'#030811'],[7,'#1b2732'],[5,'#060e17'],[1.2,'#738395']];
      for(const [thick,col] of layers){
        line(rim,col,thick*v);
      }
      c.save(); c.translate(10*v,9*v);
      line(rim,linear(2,6,20,j*.8,'#788b99',shine,'#57708b65','#101a2e',metal),1.1);
      c.restore();
      // Reflections in the side windows disappear toward the centre.
      poly([29*v,j*.49,33*v,j*.31,[44*v,43,88*v,26,u*1.4,22],u*1.8,24,[67*v,47,45*v,54,29*v,j*.49]],
        linear(0,20,126*v,95,'#c0e9ff38','#7cc4ff0a','#92d7ff00'));
      line([38*v,76,[67*v,35,89*v,34,half,23]],'#acd6e71c',1.7);
      glow(31*v,73,63*v,cold?'#629ede4e':'#c77d533c','#4c89da08',1.6);

      // Tension members and cables, with braid on the inner conduit.
      const spine=[8,-4,[11,70,1,j*.32,9,j*.62],[14,j*.79,56*v,j*.84,67*v,j]];
      for(let k=0;k<3;k++) {
        c.save(); c.translate((k-1)*5.5,0);
        line(spine,'#02060d',6);
        line(spine,k===1?metal:'#415266',2.8);
        line(spine,'#0b111c',1.5);
        if(k===2 && c.setLineDash) {c.setLineDash([.8,1.3]); line(spine,'#9fb6cd70',3.4);}
        c.restore();
      }
      for(const yy of [j*.28,j*.53]) {
        if(!feed) {
          // A latch grips the braided cables. Inset ceramic markers catch
          // the cabin lighting along the machined bevel.
          c.save(); c.translate(0,yy);
          poly([-3,-22,14,-24,22,-19,24,22,17,28,-3,29],
            linear(-1,0,23,0,'#46596c','#101b27','#263848','#030914','#91aabc'));
          line([-3,-21,14,-23,21,-18,22,21,17,27,-3,28],'#96b4ca90',.95);
          rect(2,-17,14,13,'#050a12');
          for(let k=0;k<3;k++) rect(4,-15+k*3.6,10,1.65,k===0?shine:'#41576c');
          bolt(11,19,3.3);
          glow(8,-14,21,shine+'5c',shine+'0a',.54);
          c.restore();
        }
        poly([-1,yy,16,yy-3,20,yy-1,21,yy+10,0,yy+12],
          linear(0,yy-3,0,yy+12,'#9eacb9','#344556','#121c28','#050a0d','#3a4b57'));
        bolt(14,yy+4,2.8);
      }

      // Overhead coupler and recessed light strip.
      c.save(); c.scale(v,v);
      poly([-4,-4,107,-4,95,10,53,24,24,48,17,78,-4,88],
        linear(17,-4,47,34,'#384554','#121923','#070a0f','#293641','#101823'));
      line([28,43,53,23,94,9],'#6e8292',1);
      poly([-4,11,28,6,35,15,31,25,12,41,-3,48],
        linear(0,2,23,32,'#536678','#101c2b','#2e3b45','#060810'));
      bolt(24,18,4);
      bolt(7,33,3);
      c.translate(48,20); c.rotate(-.36);
      rect(-4,-6,44,7,'#04070a');
      for(let t=0;t<6;t++) rect(t*6.2,-4,4.3,2.85,t===4?'#374a5a':shine);
      if(feed) glow(17,-2,45,color+'42',color+'15',.63);
      else glow(17,-2,45,cold?'#8bd8ff90':'#ff965b86',cold?'#4d9bed54':'#ff682b36',.63);
      c.restore();
      if (organic && !feed) {
        for (let b=0;b<3;b++) {
          const stalk=[(110+b*28)*v,-8,[19*v,57+b*6,(17+b*4)*v,j*.47,(48+b*6)*v,j*.84]];
          line(stalk,'#060f1a',8-b*1.5);
          line(stalk,color+'88',4-b);
          line(stalk,'#061223',2.2-b*.7);
        }
      }
      if (brace) {
        line(brace,'#020813',12);
        line(brace,linear(0,0,0,j*.75,'#354254',shine,'#425668','#121e2d','#7896a8'),8);
        line(brace,'#131f2d',6);
        line(brace,'#020a10',2);
        c.save(); c.setLineDash?.([1.6,1.6,1.6,27]);
        line(brace,'#b1cde543',4);
        c.restore();
      }
      c.restore();
    }
    // Centre latch joins the two extrusions above the glazing.
    c.save(); c.translate(w/2,0); c.scale(rail,rail);
    poly([-45,-2,-34,13,-17,19,17,19,34,13,45,-2],
      linear(0,-3,0,19,'#425464','#151f2b','#091019','#02060c'));
    line([-34,12,-17,18,17,18,34,12],'#72889e',.7);
    for(const i of [-1,1]) bolt(i*27,7,2.8);
    rect(-18,3,36,9,'#030911');
    for(let i=-3;i<=3;i++) rect(i*4-1,4,1.6,7,'#36465a');
    c.restore();
  }

  function dashboard({w,h,feed,small}) {
    const s=feed?1:small?1.3:1.8;
    const y=feed?h*.85:small?h*.86:h*.88;
    const lip=[-10,y-62*s,[w*.19,y+3*s,w*.31,y+7*s,w*.52,y+5*s],[w*.79,y+2*s,w*.91,y-22*s,w+5,y-64*s]];
    const d=s*(small?.68:1);
    const opening=[0,y-78*s,40*d,y-59*s,145*d,y-23*s,181*d,y+18*s,
      w-181*d,y+18*s,w-145*d,y-23*s,w-40*d,y-59*s,w,y-78*s,w,0,0,0];
    return {s,y,lip,opening};
  }

  function consoleDeck(g,opt) {
    const {c,linear,glow,poly,line,rect,bolt}=g;
    const {w,h,feed,small,color}=opt;
    const {s,y,lip}=opt.deck;
    poly([...lip,w+6,h+2,-10,h+2],linear(0,y-25*s,0,h,'#1d2b39','#182330','#02060d','#111924'));
    for(const [n,col] of [[17,'#020710'],[15,'#304455'],[12,'#101620'],[5,'#030912'],[1,'#6f8794']]) line(lip,col,n*s);
    for(const side of [-1,1]) {
      c.save(); c.translate(side<0?0:w,y); c.scale(side<0?s:-s,s);
      const dim=small?.68:1;
      c.scale(dim,1);
      // Cast console housing with louvres in the base.
      poly([-10,-79,40,-59,145,-23,181,18,180,157,-10,158],
        linear(8,-64,3,81,'#283a4a','#121c28','#344354','#0d141f','#020709','#0d111a'));
      line([0,-78,40,-59,145,-23,181,18],'#6f8492',1.2);
      line([0,-74,38,-55,132,-23],'#03060a',4);
      if(!feed) {
        const led=side<0?'#ffc185':'#9cdcff';
        poly([-1,-69,41,-50,78,-38,81,-12,70,-2,-1,-4],
          linear(0,-57,18,-4,'#475768','#152534','#030812','#0c1521'));
        line([0,-7,68,-5,77,-13,74,-36],'#7f99ab',.65);
        bolt(9,-16,3.9); bolt(65,-16,3.5);
        c.save(); c.translate(9,-53); c.rotate(.39);
        rect(-4,-6,62,15,'#050911');
        line([-4,10,59,10],'#8da6b9',.7);
        for(let i=0;i<8;i++) {
          const x=i*7.25,lit=i<3||i===6;
          rect(x,-3,4.6,9,lit?led:'#2a3e51');
          rect(x,-3,4.6,2,lit?'#fff4d4':'#536c7f');
        }
        glow(10,0,44,led+'68',led+'17',.56);
        c.restore();
      }
      for(let i=0;i<7;i++) {
        let n=i%3;
        line([14+i*12,10,24+i*12,36],'#00050a',9);
        line([12+i*12,10,22+i*12,36],n===1?'#39485b':'#1b2a31',2.6);
      }
      bolt(132,22,5);
      for(let j=0;j<6;j++) {
        const x=7+j*15,y=47+j*.72;
        rect(x,y,12,8,'#050810'); rect(x+1,y+1,10,4,j<2?'#f8ae68':j<4?color:'#304450');
        if(j<4) glow(x+7,y+3,16,j<2?'#ff772938':color+'26','#7ca5bd11');
      }
      c.restore();
    }
    if (!feed) {
      // The displays sit on a common articulated pedestal. Its side faces
      // remain visible between the housings and the lip of the dashboard.
      const m=opt.panelScale;
      c.save();
      c.translate(small?w-66*m:w*.763,h*opt.panelY);
      c.scale(m,m);
      const a=small?54:112,b=small?-113:-30;
      const d=h*(1-opt.panelY)/m;
      poly([-a+13,b,a-12,b,a,b+12,a,d,-a-18,d,-a,16,-a,b+12],
        linear(-a-12,0,a+1,13,'#0c1520','#273541','#192736','#0a111a','#334451'));
      poly([-a,32,a,27,a,44,-a,49],
        linear(0,27,1,48,'#020710','#03060b','#15212b','#41505e'));
      line([-a-12,d,-a+1,32],'#607186',1.6);
      for(let i=0;i<9;i++) {
        const x=(i-4)*a*.18,y=52-.045*x;
        rect(x-4,y,9,6,'#02070b');
        rect(x-3,y+1,7,3,i===0?'#ffb961':i<=4?'#354755':color);
        if(i>4) glow(x,y,14,color+'55',color+'14');
      }
      if(small) {
        // The pedestal is exposed below the stacked phone displays.
        c.transform(1,-.045,-.046,1,-1,66);
        poly([-48,7,-40,0,39,0,48,9,48,79,40,87,-40,87,-48,79],
          linear(0,0,0,88,'#627887','#243142','#0f1c2b','#1b2b3c','#060b12'));
        poly([-39,14,-34,8,32,8,40,14,40,57,-39,57],'#050b12');
        for(let i=0;i<6;i++) {
          const y=12+7*i;
          rect(-32,y,64,4,linear(0,y,0,y+4,'#617489','#203043','#091422'));
        }
        for(let i of [-1,1]) bolt(i*37,72,4);
        rect(-26,64,52,17,'#030914');
        rect(-21,67,42,10,linear(0,66,0,76,'#bd7540','#7e3e23','#311b1b'));
        for(let i=-2;i<=2;i++) line([i*8-2,76,i*8+2,67],'#1e1920',3.5);
        for(let i=-1;i<=1;i++) {
          const x=i*29;
          rect(x-7,91,14,9,'#020812');
          line([x,97,x,119,[x,143,x-16,166,x-12,d]],'#01050c',11);
          line([x,97,x,119,[x,143,x-16,166,x-12,d]],i?'#2e3b49':'#916048',4);
        }
        glow(13,-11,64,color+'32',color+'15',.64);
      }
      c.restore();
    }
  }

  // Coordinates for both the static display housing and its live contents.
  function mount(g,opt,side,draw) {
    const {c}=g, {w,h,small,feed}=opt;
    c.save();
    if (feed) {
      const inset=58;
      c.translate(side<0?inset:w-inset,227);
      c.scale(opt.panelScale,opt.panelScale);
      c.transform(1,-.115*side,.06*side,1,0,0);
    } else if (small) {
      const s=opt.panelScale;
      c.translate(w-66*s,h*opt.panelY+(side<0?-78:0)*s);
      c.transform(s,-.07*s,.05*s,s,0,0);
    } else {
      const s=opt.panelScale;
      c.translate(w*.763+side*61*s,h*.832);
      c.transform(s,-.043*s,.092*s,s,0,-2.6*side*s);
    }
    draw();
    c.restore();
  }
  function panel(g,opt,side) {
    const {linear,poly,line,rect,bolt,glow}=g;
    const casePath=[-60,-26,-51,-36,49,-36,59,-26,59,30,51,39,-52,39,-60,29];
    poly(casePath,linear(-15,-35,-11,39,'#728a9a','#273747','#060b12','#101a25','#02060b'));
    line([-60,-26,-51,-36,49,-36,59,-26],'#99adbd',.94);
    poly([-58,-25,-49,-32,47,-32,56,-24,56,25,48,34,-51,34,-58,26],
      linear(-24,-36,9,36,'#273644','#0a111b','#1b2b38'));
    for(let x of [-52,51]) for(let y of [-26,27]) bolt(x,y,2.6);
    poly([-48,-21,-42,-27,43,-27,48,-21,48,21,42,27,-42,27,-48,21],'#02060c');
    rect(-45,-24,90,48,linear(0,-24,0,24,'#0e2334','#071320','#0c2631'));
    for(let i=-22;i<23;i+=3) rect(-45,i,90,.42,'#a4eaff14');
    poly([-45,-24,33,-24,2,1,-45,10],linear(-14,-27,1,0,'#b8edff19','#baeaff03'));
    line([-46,19,-41,25,43,25,46,19],'#73c9e065',.7);
    glow(3,0,73,side===1?'#94fff910':'#61b7fb14','#80d9fb0a',.72);
    if(!opt.feed) {
      line([-41,-33,14,-33],linear(-41,0,14,0,'#e9f9ffcc','#9ddfff00'),1.2);
      for(let x of [-54,53]) {
        rect(x-2,-16,5,32,'#060b14');
        for(let k=-3;k<=3;k++) rect(x-1,k*4,3,1.2,'#3f5466');
      }
    }
  }

  function plate(g,opt) {
    const {w,h,feed,small,room,color}=opt;
    if (room==='organic') return organicBay(g,opt);
    if (room==='crystal') return crystalBay(g,opt);
    if (feed) sky(g,opt);
    if (room==='bridge') return bridge(g,opt);
    const edge=Math.min(w,h);
    g.glow(0,h*.51,edge*.44,'#09132291','#07122432',1.5);
    g.glow(w,h*.67,edge*.43,'#0712207e','#0d1a2f23',1.4);
    frame(g,opt);
    if(opt.p.race===26){
      for(const edge of [0,w]){
        g.c.save();g.c.translate(edge,0);g.c.scale(edge?-1:1,1);
        for(let k=0;k<6;k++){
          const y=h*.33+k*13;
          g.poly([1,y,15,y-9,15,y-2,1,y+7],'#efb721');
        }
        g.c.restore();
      }
    }
    consoleDeck(g,opt);
    for (const side of [-1,1]) mount(g,opt,side,()=>panel(g,opt,side));
    if (feed || opt.mode==='captain') {
      seat(g,feed?255:small?w*.36:w*.25,feed?69:small?h*.57:h*.47,
        feed?1.18:Math.min(h*(small?.00225:.0033),w*(small?.0026:.0018)),color);
    }
    if(feed) g.rect(0,0,w,h,g.linear(0,0,0,h,'#03081126','#02071a0a','#02081177'));
  }

  // Project the strongest nearby flash onto the existing metal edges.
  // A narrow glint sits inside a wider, coloured reflection on the pane.
  function spill(g,opt,light) {
    if(!light?.color||!(light.power>.006)) return;
    const {c,linear,glow,path,line,stops}=g,{w,h,small}=opt;
    const {rail,j,v,rim,brace}=opt.arch,{lip,s,opening}=opt.deck;
    const x=clamp(light.x||0,-1,1),y=clamp(light.y||0,-1,1);
    const power=clamp(light.power);
    const tint=[0,1,2].map(i=>Math.round(255*clamp(light.color[i]||0))).join(',');
    const rgb=a=>'rgba('+tint+','+a+')';
    const dark=rgb(0);
    const at=w*(.5+.45*x);
    c.save(); c.globalCompositeOperation='lighter';
    // The displays stand in front of the sill. Mask their footprint before
    // adding the reflected line, then highlight their separate top bevels.
    const m=opt.panelScale;
    const x0=small?w-132*m:w*.763-125*m;
    const x1=small?w:Math.min(w,w*.763+125*m);
    const y0=h*opt.panelY-m*(small?120:43);
    c.save();
    path([0,0,w,0,w,h,x1,h,x1,y0,x0,y0,x0,h,0,h]); c.clip();
    path(opening); c.clip();
    c.save();
    path([...lip,w+5,-5,-10,-5]); c.clip();
    for(const side of [-1,1]) {
      const strength=power*(.53+.47*side*x);
      if(strength<.015) continue;
      c.save();
      c.translate(side>0?w:0,0); c.scale(-side*rail,rail);
      const yy=j*(.39-.34*y), r=Math.min(j*.49,205);
      const band=stops(c.createRadialGradient(30*v,yy,0,30*v,yy,r),[rgb(.94),rgb(.53),rgb(.18),dark]);
      c.globalAlpha=strength*.36;
      line(rim,band,18*v);
      if(brace) line(brace,band,10);
      c.globalAlpha=strength;
      c.translate(9*v,9*v);
      line(rim,band,2*v);
      c.translate(-6*v,-7*v);
      line(rim,band,.96);
      if(brace) line(brace,band,1.3);
      glow(25*v,yy,79*v,rgb(.48),rgb(.12),1.8);
      glow(27*v,yy,91*v,rgb(.31),rgb(.045),.073);
      c.restore();
    }
    c.globalAlpha=power*(.52+.38*y);
    glow(at,17,Math.min(210,w*.22),rgb(.38),rgb(.09),.43);
    c.restore();
    c.globalAlpha=power*(.48-.33*y);
    const reflected=linear(at-w*.39,0,at+w*.39,0,dark,rgb(.31),rgb(.94),rgb(.31),dark);
    line(lip,reflected,s*1.6);
    c.restore();
    c.globalAlpha=power*(.57+.43*x);
    for(const side of [-1,1]) mount(g,opt,side,()=>{
      line([-60,-26,-51,-36,49,-36,59,-26],rgb(.86),1.4);
      line([-53,-29,-49,-32,47,-32,53,-27],rgb(.32),3.6);
    });
    c.restore();
  }

  function instruments(g,opt,state,time) {
    const {c,rect,line,glow,poly,dot}=g;
    const level=clamp(state.hull??1),turn=clamp((state.turn||0)*2.6,-1,1);
    const ok='#a7f1f1',warn='#ffc277',hot='#ff755d';
    const hullTint=level<.28?hot:level<.55?warn:ok;
    function label(text,x,y,size,col,width) {
      c.font='600 '+size+'px monospace'; c.fillStyle=col;
      c.fillText(text,x,y,width);
    }
    c.save(); c.textAlign='left'; c.textBaseline='alphabetic';
    if (opt.feed) c.globalAlpha=.43;
    if (opt.room==='flight') mount(g,opt,-1,()=>{
      label(Number.isFinite(state.speed)?String(Math.round(state.speed)):'–',-39,1,21,'#d8f3ff',47);
      label('m/s',12,0,12,'#92d4f3',27);
      line([-38,13,38,13],'#6d99b2',.65);
      for(let i=-5;i<=5;i++) rect(i*7.5-.55,9,1.1,i%5===0?8:4,'#81bed7');
      const t=turn*36;
      poly([t-4,19,t,10,t+4,19],warn);
      glow(t,16,12,'#f3a74a77','#efaf5a24');
    });
    if (opt.room==='flight') mount(g,opt,1,()=>{
      label('HULL',-39,-7,10,'#9ac2d1',25);
      // Match the ship card so a live ship never reads as zero percent.
      label((opt.feed?Math.round(level*100):Math.ceil(level*100))+'%',-7,-6,15,hullTint,47);
      for(let i=0;i<16;i++) rect(-39+i*4.95,-1,3.67,5,i<Math.round(level*16)?hullTint:'#294255');
      const lit=state.firing||level===0||state.hit>.4;
      const status=level===0?'OFFLINE':state.hit>.4?'IMPACT':state.firing?'FIRING':'LINK';
      if(lit) glow(-33,14,22,'#ff703484','#ff783b2e');
      dot(-34,14,2.25,lit?warn:ok);
      label(status,-25,18,10,lit?warn:'#84c2cd',54);
      for(let i=0;i<3;i++) rect(25+i*5,11-i,2.3,5+i,state.firing?warn:'#609ab2');
    });
    c.restore();
    const {w,h,feed,small,color}=opt;
    const hit=clamp(state.hit||0);
    const alarm=clamp((.36-level)*2.4)*(.75+.22*Math.sin(time*4));
    const fire=state.firing?.63+.22*Math.cos(time*12):0;
    const r=Math.min(w,h);
    c.save(); c.globalCompositeOperation='lighter';
    c.globalAlpha=.54+.11*Math.cos(time*1.3);
    glow(feed?68:w*.72,h*.91,r*.42,color+'32','#487ede0e',.67);
    if (hit+alarm>0) {
      c.globalAlpha=clamp(hit+alarm)*(feed?.58:.68);
      glow(w*.035,h*.15,r*(feed?.73:.49),'#ff5836a3','#d425191e');
      glow(w*.97,h*.75,r*(feed?.48:.29),'#e83a2176','#f23e1c22');
    }
    if(fire>0){
      c.globalAlpha=fire*(feed?.52:.62);
      glow(w*.965,h*.27,r*(feed?.54:.34),'#ffc27c8a','#ed6e3426');
      if(!feed) glow(w*.985,h*.28,r*.35,'#ffe7c975','#fd7c4422',.046);
    }
    if (Math.abs(turn)>.015) {
      c.globalAlpha=Math.abs(turn)*.48;
      glow(w*(turn<0?.09:.91),h*(small?.32:.18),r*.28,'#bdefff66','#80e6ff19',1.3);
    }
    c.restore();
  }

  function PilotCanopy(ctx,width,height,p={},state={},time=0,mode='portrait') {
    if (!ctx || !(width>0&&height>0)) return;
    const feed=mode==='portrait',small=!feed&&width<height;
    const w=feed?520:small?540:1100,h=feed?300:w*height/width;
    const color=/^#[a-f0-9]{6}$/i.test(p.color)?p.color:'#7ec5ed';
    // Repaint the glass only when crossing a damage threshold. Moving
    // reflections and changing readouts never invalidate the static plate.
    const hull=state.hull??1;
    const damage=feed?0:hull<.17?3:hull<.3?2:hull<.5?1:0;
    const key=[width,height,mode,p.seed,p.race,color,damage].join('/');
    if(!feed) ctx.clearRect(0,0,width,height);
    ctx.save();
    let cache=plates.get(ctx);
    let opt=cache?.opt;
    if (cache?.key!==key) {
      const panelScale=feed?.81:small?Math.min(1.12,h/750):Math.min(1.73,h/332);
      opt={w,h,feed,small,mode,damage,p:{seed:p.seed,race:p.race,color},color,panelScale,panelY:small?.712:.83,
        room:feed?cabin(p.race):'flight',organic:[1,2,4,8,15,17,21,25,27].includes(p.race)};
      opt.arch=arch(opt); opt.deck=dashboard(opt);
      if (typeof document!=='undefined' && ctx.drawImage) {
        const canvas=cache?.canvas||document.createElement('canvas');
        canvas.width=width; canvas.height=height;
        const target=canvas.getContext('2d');
        if (target) {
          target.scale(width/w,height/h);
          plate(tools(target),opt);
          cache={key,canvas,opt}; plates.set(ctx,cache);
        }
      }
    }
    if (cache?.key===key) ctx.drawImage(cache.canvas,0,0);
    ctx.scale(width/w,height/h);
    const g=tools(ctx);
    if (cache?.key!==key) plate(g,opt);
    // The interior renderer supplies zero time for reduced motion.
    if(!feed&&time) spill(g,opt,state.light);
    instruments(g,opt,state,time);
    ctx.restore();
  }
  root.PilotCanopy=PilotCanopy;
  if (typeof module==='object') module.exports=PilotCanopy;
})(globalThis);
