/* The universe the Tribute War is fought in: one galaxy, one homeworld per
   fleet. Pure data and arithmetic, no drawing. Positions are galaxy metres in
   float64; the page draws everything relative to the camera, so the numbers
   can be as large as they like. armada-cosmos-new.js renders it. */
(function(root){
 const LY=1e9;                 // one displayed light-year, in galaxy metres
 const ALT=.14;                // nominal high orbit above the capital, in planet radii
 const ATMO=.05;               // atmosphere depth, in planet radii
 function random(seed){return()=>{seed|=0;seed=seed+0x6d2b79f5|0;let t=Math.imul(seed^seed>>>15,1|seed);t=t+Math.imul(t^t>>>7,61|t)^t;return((t^t>>>14)>>>0)/4294967296;};}
 const add=(a,b)=>[a[0]+b[0],a[1]+b[1],a[2]+b[2]],sub=(a,b)=>[a[0]-b[0],a[1]-b[1],a[2]-b[2]],mul=(a,k)=>[a[0]*k,a[1]*k,a[2]*k];
 const dot=(a,b)=>a[0]*b[0]+a[1]*b[1]+a[2]*b[2],len=a=>Math.hypot(a[0],a[1],a[2]),norm=a=>{const l=len(a)||1;return [a[0]/l,a[1]/l,a[2]/l];};
 const cross=(a,b)=>[a[1]*b[2]-a[2]*b[1],a[2]*b[0]-a[0]*b[2],a[0]*b[1]-a[1]*b[0]];

 /* Biomes: colours are display-space, like the rest of the page.
    sea/l1/l2/l3: water, lowland, upland, peaks. level: how much is sea.
    glow: light the ground makes by itself (lava, the Link, machine seams).
    sprawl: how much of the land is city even away from the named ones. */
 const BIOME={
  terra:{sea:[.02,.07,.17],l1:[.10,.19,.08],l2:[.27,.24,.14],l3:[.46,.44,.41],ice:[.86,.90,.95],iceAmt:.5,level:.52,cloud:[1,1,1],cloudAmt:.52,atmo:[.22,.46,1],atmoK:1,glow:[0,0,0],glowAmt:0,sprawl:.12,rough:1,gas:0},
  ocean:{sea:[.015,.09,.20],l1:[.12,.24,.12],l2:[.30,.30,.18],l3:[.5,.5,.46],ice:[.85,.92,.96],iceAmt:.3,level:.66,cloud:[1,1,1],cloudAmt:.62,atmo:[.2,.5,1],atmoK:1.1,glow:[0,0,0],glowAmt:0,sprawl:.05,rough:.8,gas:0},
  jungle:{sea:[.03,.10,.12],l1:[.05,.17,.05],l2:[.11,.23,.07],l3:[.30,.31,.20],ice:[.8,.86,.8],iceAmt:.05,level:.36,cloud:[.95,1,.95],cloudAmt:.6,atmo:[.25,.55,.85],atmoK:1.2,glow:[0,0,0],glowAmt:0,sprawl:.04,rough:1.1,gas:0},
  desert:{sea:[.20,.13,.07],l1:[.45,.31,.17],l2:[.58,.42,.24],l3:[.70,.58,.40],ice:[.9,.86,.78],iceAmt:.12,level:.30,cloud:[1,.93,.82],cloudAmt:.18,atmo:[.75,.5,.3],atmoK:.8,glow:[0,0,0],glowAmt:0,sprawl:.06,rough:1.3,gas:0},
  mars:{sea:[.22,.09,.05],l1:[.44,.20,.11],l2:[.56,.29,.16],l3:[.66,.44,.30],ice:[.92,.90,.88],iceAmt:.35,level:.24,cloud:[.95,.8,.7],cloudAmt:.12,atmo:[.85,.5,.32],atmoK:.55,glow:[0,0,0],glowAmt:0,sprawl:.05,rough:1.4,gas:0},
  ice:{sea:[.10,.20,.30],l1:[.50,.60,.68],l2:[.68,.76,.82],l3:[.9,.94,.97],ice:[.95,.97,1],iceAmt:.9,level:.34,cloud:[1,1,1],cloudAmt:.35,atmo:[.4,.62,1],atmoK:.9,glow:[.3,.7,1],glowAmt:.12,sprawl:.05,rough:1.2,gas:0},
  city:{sea:[.03,.04,.07],l1:[.13,.14,.17],l2:[.19,.20,.24],l3:[.28,.28,.33],ice:[.7,.72,.76],iceAmt:.08,level:.10,cloud:[.9,.92,1],cloudAmt:.32,atmo:[.32,.48,.95],atmoK:1,glow:[0,0,0],glowAmt:0,sprawl:1,rough:.6,gas:0},
  dead:{sea:[.035,.03,.035],l1:[.09,.08,.08],l2:[.15,.13,.12],l3:[.24,.21,.19],ice:[.3,.28,.3],iceAmt:.05,level:.22,cloud:[.3,.26,.3],cloudAmt:.38,atmo:[.42,.28,.5],atmoK:.7,glow:[.55,.2,.9],glowAmt:.22,sprawl:.02,rough:1.5,gas:0},
  lava:{sea:[.05,.03,.03],l1:[.12,.09,.08],l2:[.20,.15,.12],l3:[.32,.26,.22],ice:[.4,.36,.33],iceAmt:.03,level:.18,cloud:[.36,.30,.27],cloudAmt:.42,atmo:[.8,.4,.22],atmoK:1,glow:[1,.34,.06],glowAmt:.6,sprawl:.04,rough:1.6,gas:0},
  storm:{sea:[.07,.08,.09],l1:[.16,.17,.18],l2:[.24,.25,.26],l3:[.36,.37,.38],ice:[.6,.62,.64],iceAmt:.15,level:.20,cloud:[.55,.58,.62],cloudAmt:.85,atmo:[.45,.52,.62],atmoK:1.5,glow:[0,0,0],glowAmt:0,sprawl:.01,rough:1.5,gas:0},
  machine:{sea:[.015,.02,.02],l1:[.05,.065,.06],l2:[.085,.10,.095],l3:[.14,.16,.15],ice:[.2,.24,.22],iceAmt:.02,level:.06,cloud:[.2,.3,.24],cloudAmt:.12,atmo:[.2,.8,.4],atmoK:.5,glow:[.25,1,.35],glowAmt:.5,sprawl:1,rough:.5,gas:0},
  link:{sea:[.50,.33,.09],l1:[.26,.20,.13],l2:[.36,.29,.20],l3:[.5,.44,.34],ice:[.8,.74,.6],iceAmt:.04,level:.80,cloud:[1,.9,.7],cloudAmt:.3,atmo:[.9,.62,.3],atmoK:1,glow:[1,.7,.25],glowAmt:.3,sprawl:.02,rough:.7,gas:0},
  hive:{sea:[.10,.04,.09],l1:[.22,.10,.16],l2:[.32,.16,.20],l3:[.46,.30,.30],ice:[.6,.5,.55],iceAmt:.04,level:.34,cloud:[.6,.45,.55],cloudAmt:.5,atmo:[.7,.3,.6],atmoK:1.3,glow:[.7,1,.25],glowAmt:.35,sprawl:.3,rough:1.3,gas:0},
  gold:{sea:[.20,.16,.10],l1:[.44,.38,.24],l2:[.60,.53,.36],l3:[.8,.76,.62],ice:[.95,.93,.86],iceAmt:.2,level:.34,cloud:[1,.96,.86],cloudAmt:.66,atmo:[.9,.75,.5],atmoK:1.2,glow:[0,0,0],glowAmt:0,sprawl:.08,rough:.8,gas:0},
  forge:{sea:[.05,.05,.06],l1:[.20,.15,.12],l2:[.30,.22,.16],l3:[.42,.34,.28],ice:[.6,.58,.56],iceAmt:.1,level:.26,cloud:[.6,.55,.5],cloudAmt:.4,atmo:[.6,.5,.45],atmoK:1.1,glow:[1,.5,.15],glowAmt:.3,sprawl:.5,rough:1.2,gas:0},
  gasRed:{sea:[.42,.20,.10],l1:[.62,.34,.16],l2:[.78,.52,.28],l3:[.88,.72,.5],ice:[.8,.6,.4],iceAmt:0,level:0,cloud:[1,.8,.6],cloudAmt:0,atmo:[.9,.55,.3],atmoK:.8,glow:[0,0,0],glowAmt:0,sprawl:0,rough:0,gas:1},
  gasBlue:{sea:[.10,.20,.42],l1:[.18,.34,.60],l2:[.36,.55,.76],l3:[.7,.82,.92],ice:[.8,.9,1],iceAmt:0,level:0,cloud:[1,1,1],cloudAmt:0,atmo:[.3,.55,1],atmoK:.8,glow:[0,0,0],glowAmt:0,sprawl:0,rough:0,gas:1},
  moon:{sea:[.16,.16,.16],l1:[.28,.27,.26],l2:[.38,.37,.35],l3:[.5,.49,.47],ice:[.6,.6,.6],iceAmt:0,level:.2,cloud:[1,1,1],cloudAmt:0,atmo:[.5,.5,.5],atmoK:0,glow:[0,0,0],glowAmt:0,sprawl:0,rough:2,gas:0}
 };
 /* Architecture: style 0 glass towers, 1 spires, 2 ziggurats, 3 cubes,
    4 grown spines, 5 crystal. h scales height, col is the facade. */
 const A=(style,col,h=1,lean=0,density=0)=>({style,col,h,lean,density});
 // One entry per fleet, in RACE_DEFS order. Names are fan shorthand, like the fleets.
 const WORLDS=[
  {world:"The Yard",star:"Slipway",sun:[1,.86,.62],biome:"forge",R:9e5,light:[1,.74,.4],arch:A(0,[.34,.30,.27],1.1),capital:"Drydock One",cities:["Keel Row","Slag Harbour","Rivet","Gantry Nine","Plate Town","Ballast"],pop:"41 billion",blurb:"Every hull in the yard fleet was laid down here. The sky is scaffolding."},
  {world:"The Brine",star:"Lantern",sun:[.8,.92,1],biome:"ocean",R:1.25e6,light:[.3,1,.8],arch:A(4,[.14,.26,.26],.8,.25),capital:"Spawning Reef",cities:["The Trench","Kelp Spire","Tide Mother","Brood Shelf","Gill"],pop:"900 billion spawn",blurb:"A drowned world. The cities are reefs that learned to glow."},
  {world:"Tessera",star:"Vertex",sun:[.8,.8,1],biome:"ice",R:8e5,light:[.75,.6,1],arch:A(5,[.45,.42,.62],1.2),capital:"Prime Node",cities:["Facet","Lemma","Axiom","Tiling Seven","Edge"],pop:"6 billion minds",blurb:"Cut, not built. Every street is a proof."},
  {world:"Caravanserai",star:"Ember Road",sun:[1,.7,.4],biome:"desert",R:1.1e6,light:[1,.8,.45],arch:A(2,[.52,.40,.26],.7),capital:"The Long Market",cities:["Well of Nine","Dune Gate","Saltpan","Windbreak","Last Water","Tarp City"],pop:"12 billion, mostly passing through",blurb:"Nobody is from here. Everybody comes back."},
  {world:"Cantata",star:"The Tonic",sun:[1,.95,.8],biome:"gold",R:1.05e6,light:[1,.93,.7],arch:A(1,[.74,.68,.52],1.3),capital:"High Chancel",cities:["Antiphon","Vesper","Descant","Plainsong","Matins"],pop:"3 billion voices",blurb:"The towers are tuned. On a still day the whole city holds one note."},
  {world:"Coruscant",star:"Coruscant Prime",sun:[1,.95,.88],biome:"city",R:1.3e6,light:[1,.78,.42],arch:A(1,[.27,.28,.32],1.6,0,1),capital:"Imperial Center",cities:["The Works","Senate District","CoCo Town","Uscru","Level 1313","Fobosi","Sah'c Town","Monument Plaza"],pop:"1 trillion",blurb:"One city, the size of a planet, five thousand levels deep."},
  {world:"Yavin 4",cityScale:.28,star:"Yavin",sun:[1,.9,.7],biome:"jungle",R:7.5e5,light:[1,.85,.55],arch:A(2,[.36,.34,.28],.75),capital:"Great Temple",cities:["Massassi Station","Palace of the Woolamander","Temple of the Blueleaf","Wetyin's Colony","Base One Landing"],pop:"40 thousand, all of them wanted",blurb:"A jungle moon under a red giant. The temples were here first.",extras:[{name:"Yavin",biome:"gasRed",R:9e6,d:3.4e7,az:2.2,el:.22}]},
  {world:"Minbar",star:"Chi Draconis",sun:[.86,.92,1],biome:"ice",R:1e6,light:[.6,.85,1],arch:A(5,[.50,.62,.74],1.5),capital:"Yedor",cities:["Tuzanor","Shir'shen","Kor'alain","Drala Fi","Tredomo","Valen's Rest"],pop:"4 billion",blurb:"A quarter of the world is crystal. They carved the cities out of it."},
  {world:"Z'ha'dum",star:"Alpha Omega",sun:[.9,.5,.4],biome:"dead",R:9.5e5,light:[.7,.3,1],arch:A(4,[.07,.06,.09],1.4,.35),capital:"The Pit",cities:["Eye Chamber","Black Spine","The Sleepers","Silence","Thorn"],pop:"unknown",blurb:"If you go to Z'ha'dum, you will die."},
  {world:"Mars",star:"Sol",sun:[1,.95,.85],biome:"mars",R:7e5,light:[1,.7,.4],arch:A(0,[.42,.34,.30],.8),capital:"Mars Dome One",cities:["Syria Planum","New Vegas","Olympus Base","Xanthe Terra","Phobos Station Landing","Solis"],pop:"2 million",blurb:"EarthForce built its yards where nobody could hear them. Mars heard.",extras:[{name:"Phobos",biome:"moon",R:6e4,d:2.4e6,az:1.1,el:.35}]},
  {world:"Earth",star:"Sol",sun:[1,.96,.88],biome:"terra",R:1.2e6,light:[1,.85,.55],arch:A(0,[.50,.54,.60],1.2),capital:"San Francisco",cities:["Paris","Tokyo","New Berlin","Lagos","Mumbai","São Paulo","Sydney","Cairo"],pop:"9 billion",blurb:"Paradise, they keep saying. Starfleet Command, by the bay.",extras:[{name:"Luna",biome:"moon",R:3.2e5,d:9e6,az:.6,el:.3}]},
  {world:"Qo'noS",star:"Klingon",sun:[1,.8,.55],biome:"lava",R:1.1e6,light:[1,.42,.2],arch:A(2,[.26,.17,.14],1.2),capital:"First City",cities:["Quin'lat","Tong Vey","Ketha Lowlands","Krennla","Ty'Gokor Gate","Mekro'vak"],pop:"13 billion",blurb:"Green storms, red cities. Today is a good day to defend it.",extras:[{name:"Praxis",biome:"moon",R:2.4e5,d:6e6,az:4,el:.4}]},
  {world:"Unicomplex",star:"Grid 001",sun:[.6,1,.7],biome:"machine",R:1.15e6,light:[.3,1,.4],arch:A(3,[.07,.09,.08],1),capital:"Unimatrix 01",cities:["Trimatrix 2","Grid 986","Subjunction 12","Central Plexus","Unimatrix 325","Junction 9"],pop:"3 trillion drones",blurb:"Not a city. One machine, and it is listening."},
  {world:"Mondoshawa",star:"Mul",sun:[1,.85,.6],biome:"desert",R:1e6,light:[1,.7,.3],arch:A(2,[.52,.38,.20],1.1),capital:"The Bronze Temple",cities:["Keeper's Rest","Four Stones","Elder Vault","Sandwatch","Fifth Gate"],pop:"800 million, very patient",blurb:"They have guarded one secret for five thousand years, slowly."},
  {world:"LV-426",cityScale:.20,star:"Zeta² Reticuli",sun:[1,.9,.8],biome:"storm",R:6e5,light:[1,.8,.5],arch:A(0,[.30,.31,.31],.55),capital:"Hadley's Hope",cities:["Atmosphere Processor","Landing Field","Med Lab Annex","Derelict Site","Relay Tower"],pop:"158 colonists",blurb:"Acheron. One colony, one processor, and something in the vents.",extras:[{name:"Calpamos",biome:"gasBlue",R:8e6,d:3e7,az:5.2,el:.2}]},
  {world:"Paradise",star:"Origae",sun:[.9,.95,1],biome:"terra",R:1e6,light:[.7,.85,1],arch:A(2,[.34,.36,.36],1.5),capital:"The Citadel",cities:["Plaza of the Dead","Hall of Heads","Juggernaut Dock","Cathedral","Orrery"],pop:"none living",blurb:"The Engineers' garden. The plaza is still full of them."},
  {world:"Yautja Prime",star:"Twin Hunters",sun:[1,.72,.4],biome:"lava",R:1.2e6,light:[1,.5,.2],arch:A(2,[.30,.24,.18],1.3),capital:"Elder's Seat",cities:["Trophy Hall","Blooding Ground","Kehrite","Clan Forge","Hunt Moon Gate"],pop:"clans, not census",blurb:"Twin suns, hot jungle, and a pyramid for every skull worth keeping."},
  {world:"Sigma 957",star:"Sigma",sun:[.8,.7,1],biome:"gold",R:1.4e6,light:[.95,.85,1],arch:A(5,[.72,.66,.86],2.2),capital:"The Walkers' Gate",cities:["First Thought","The Long Quiet","Lorien's Step","Old Light"],pop:"a few. They are enough",blurb:"The First Ones do not live here. They merely have not left."},
  {world:"Romulus",star:"Eisn",sun:[1,.9,.75],biome:"terra",R:1.1e6,light:[.5,1,.6],arch:A(1,[.30,.36,.32],1.3),capital:"Ki Baratan",cities:["Dartha","Val'danadex","Krocton Segment","Mhiessan","Apnex Sea Port"],pop:"18 billion",blurb:"Green skies and a senate with long knives. Remus rises in the dusk.",extras:[{name:"Remus",biome:"dead",R:8e5,d:7e6,az:.9,el:.18}]},
  {world:"The Great Link",star:"Omarion",sun:[1,.8,.5],biome:"link",R:9e5,light:[1,.75,.3],arch:A(4,[.5,.38,.2],.9,.15),capital:"The Founders' Rock",cities:["Vorta Landing","Jem'Hadar Hatchery","Drop of the Ocean","Second Rock"],pop:"one, in many drops",blurb:"The drop becomes the ocean. The ocean has a navy."},
  {world:"Macragge",star:"Ultramar",sun:[1,.97,.9],biome:"terra",R:1.3e6,light:[1,.86,.5],arch:A(1,[.34,.40,.56],1.7),capital:"Magna Macragge Civitas",cities:["Fortress of Hera","Hera's Falls","Port Illyrium","Crown Mountains Keep","Laponis","Valley of Illyrium"],pop:"400 million, 1 Chapter",blurb:"Marble, mountains and a fortress you can see from orbit. Courage and honour."},
  {world:"Tyran",star:"Tyran Primus",sun:[.9,.7,1],biome:"hive",R:1e6,light:[.7,1,.3],arch:A(4,[.34,.14,.22],1.6,.45),capital:"The Digestion Pools",cities:["Capillary Tower Alpha","Spore Chimney","Brood Nest","Reclamation Pit","Norn Hollow"],pop:"biomass, rising",blurb:"The first world they ate. They kept it, to remember the taste."},
  {world:"Terafactory",star:"Coil",sun:[.7,.9,1],biome:"terra",R:9e5,light:[.35,.85,1],arch:A(0,[.56,.60,.64],1.4),capital:"Line One",cities:["Megapack Fields","Cell Works","Dojo","Stamping Hall","Supercharger Row","Launch Complex 4680"],pop:"11 million, 4 billion robots",blurb:"The whole night side is one charging light."},
  {world:"Kitefall",star:"Afterthought",sun:[.82,1,.98],biome:"ocean",R:1.18e6,light:[.32,1,.93],arch:A(0,[.67,.81,.81],1.3,.28),capital:"The Open Quay",cities:["Contact House","Six Quiet Islands","Landing Optional","Pearl Strand","Distant Choir"],pop:"18 million guests",blurb:"Contact chose this sea for a rendezvous. The first ship arrived early and built a beach."},
  {world:"Idir",star:"The Witness",sun:[1,.67,.48],biome:"desert",R:1.55e6,light:[1,.38,.15],arch:A(2,[.50,.27,.14],1.7),capital:"Hall of the Vow",cities:["Ember Court","Three Gates","The Bronze March","The First Vault","Sunward Citadel"],pop:"6 billion",blurb:"Three roads climb from the parade ground to the temple. Every column marches up in silence."},
  {world:"Hunting Weather",star:"Bellow",sun:[.86,.72,1],biome:"storm",R:8e5,light:[.73,1,.22],arch:A(4,[.39,.21,.53],1.5,.3),capital:"The Grand Blind",cities:["Trophy Hall","Long Whistle","Cloud Kennels","The Last Fence","Gale Moor"],pop:"73 million hunters",blurb:"The Affront keep lodges on the storm peaks. A change of wind starts the hunt.",extras:[{name:"The Preserve",biome:"gasBlue",R:7e6,d:2.8e7,az:1.8,el:.32}]},
  {world:"Vogsphere",star:"Vogsol",sun:[1,.83,.52],biome:"forge",R:1.12e6,light:[1,.76,.09],arch:A(3,[.42,.34,.18],1.15,0,.68),capital:"Central Works",cities:["Planning Annex","Notice Hall","Bypass Junction","Public Enquiries","The Outer Queue","Archive B"],pop:"8 billion applicants",blurb:"The queue for a demolition permit circles the equator. The queue itself was cleared for demolition last Tuesday."},
  {world:"Kern's World",star:"The Weaver",sun:[.93,.97,1],biome:"jungle",R:1.04e6,light:[.15,.88,1],arch:A(4,[.74,.76,.72],1.3,.27),capital:"Great Nest",cities:["Tidal Exchange","Silk Harbour","The Listening Grove","Paired Roosts","Sky Loom","Low Water"],pop:"A thousand linked communities",blurb:"At high tide the harbour web dips into the sea. A single question travels up the strands in colour, vibration, speech and song."}
 ];
 /* The planet shader's continent noise, ported: the same hash on the same
    lattice, so "is this land?" has one answer on the CPU and on the GPU.
    Cities are founded with it, on dry ground. */
 const fr=x=>x-Math.floor(x);
 function hash3(x,y,z){x=fr(x*.1031);y=fr(y*.1031);z=fr(z*.1031);const d=x*(y+33.33)+y*(z+33.33)+z*(x+33.33);x+=d;y+=d;z+=d;return fr((x+y)*z);}
 function noise3(x,y,z){const X=Math.floor(x),Y=Math.floor(y),Z=Math.floor(z);let u=x-X,v=y-Y,w=z-Z;u=u*u*(3-2*u);v=v*v*(3-2*v);w=w*w*(3-2*w);
  const L=(a,b,t)=>a+(b-a)*t;
  return L(L(L(hash3(X,Y,Z),hash3(X+1,Y,Z),u),L(hash3(X,Y+1,Z),hash3(X+1,Y+1,Z),u),v),L(L(hash3(X,Y,Z+1),hash3(X+1,Y,Z+1),u),L(hash3(X,Y+1,Z+1),hash3(X+1,Y+1,Z+1),u),v),w);}
 function continent(dir,seed){let x=dir[0]*1.7+seed,y=dir[1]*1.7+seed,z=dir[2]*1.7+seed,s=0,a=.5;for(let i=0;i<5;i++){s+=a*noise3(x,y,z);x=x*2.03+17.1;y=y*2.03+9.2;z=z*2.03+3.3;a*=.5;}return s;}
 const dry=(dir,seed,level)=>continent(dir,seed)*.84-level;
 /* Fleets that share a sky sit together along two spiral arms. */
 const ARM_ORDER=[5,6,10,11,18,19,12,9,7,8,17,14,15,16,13,20,21,22,0,1,2,3,4,23,24,25,26,27];
 const SPAN=6.2e10;            // galaxy radius
 function tangent(dir){const ref=Math.abs(dir[1])>.9?[1,0,0]:[0,1,0],e=norm(cross(ref,dir));return [e,cross(dir,e)];}

 let cached=null;
 function galaxy(){
  if(cached)return cached;
  const R=random(0x7B1B07E),systems=[];
  ARM_ORDER.forEach((race,k)=>{
   const arm=k%2,t=(k>>1)/11,ang=arm*Math.PI+t*3.3+.5+(R()-.5)*.35,rad=SPAN*(.20+t*.76)*(.92+R()*.16);
   systems[race]={race,pos:[Math.cos(ang)*rad,(R()-.5)*SPAN*.07,Math.sin(ang)*rad]};
  });
  // Nothing closer than seven light-years to anything else.
  for(let pass=0;pass<40;pass++)for(let i=0;i<systems.length;i++)for(let j=i+1;j<systems.length;j++){
   const a=systems[i],b=systems[j],v=sub(b.pos,a.pos),d=len(v),need=7*LY;
   if(d<need){const k=(need-d)/2/(d||1);a.pos=sub(a.pos,mul(v,k));b.pos=add(b.pos,mul(v,k));}
  }
  for(const s of systems){
   const def=WORLDS[s.race],Rr=random((s.race+1)*0x9E3779B1),biome={...BIOME[def.biome]};
   const az=Rr()*6.283,el=.12+Rr()*.10,sunDir=[Math.cos(az)*Math.cos(el),Math.sin(el),Math.sin(az)*Math.cos(el)];
   const orbit=4e8*(.85+Rr()*.4),sunR=orbit*.03;
   // Turn the world until the capital, on the pole, stands on dry lowland.
   let seed=Rr()*97,bestSeed=seed,bestFit=-9;
   for(let tries=0;tries<400;tries++){const m=dry([0,1,0],seed,biome.level),fit=m>.03&&m<.13?1:-Math.abs(m-.08);if(fit>bestFit){bestFit=fit;bestSeed=seed;}if(fit===1)break;seed=Rr()*97;}
   seed=bestSeed;
   Object.assign(s,{i:s.race,def,name:def.world,star:def.star,R:def.R,biome,sunDir,sunR,sunCol:def.sun,seed,
    planet:sub(s.pos,mul(sunDir,orbit))});
   s.site=add(s.planet,[0,def.R*(1+ALT),0]);
   // The capital sits under the battle, on the pole; the rest scatter over the day and night sides.
   const cityScale=def.cityScale||1;
   const cities=[{name:def.capital,dir:[0,1,0],r:(30000+Rr()*12000)*cityScale/def.R,core:21000*cityScale,scale:cityScale,capital:true}];
   for(const name of def.cities)for(let tries=0;tries<240;tries++){
    const th=(cities.length<4?.10+Rr()*.26:.22+Rr()*1.6),ph=Rr()*6.283,dir=[Math.sin(th)*Math.cos(ph),Math.cos(th),Math.sin(th)*Math.sin(ph)];
    if(cities.some(c=>Math.acos(Math.min(1,dot(c.dir,dir)))<.11))continue;
    if(tries<200&&dry(dir,seed,biome.level)<.025)continue;
    cities.push({name,dir,r:(11000+Rr()*12000)*cityScale/def.R,core:9000*cityScale,scale:cityScale,capital:false});break;
   }
   for(const c of cities){const [e,n]=tangent(c.dir);c.e=e;c.n=n;c.seed=(Rr()*4294967296)>>>0;}
   s.cities=cities;
   s.extras=(def.extras||[]).map(x=>({name:x.name,R:x.R,biome:{...BIOME[x.biome]},seed:Rr()*97,
    pos:add(s.planet,mul([Math.cos(x.az)*Math.cos(x.el),Math.sin(x.el),Math.sin(x.az)*Math.cos(x.el)],x.d))}));
  }
  return cached={systems,span:SPAN,dust:null};
 }

 /* Every solid thing in the galaxy, placed relative to one battle site, in
    the shape the war engine already collides against. */
 function battleOrigin(siteIndex,seed){
  const s=galaxy().systems[siteIndex];
  // Sample the altitude independently of fleet composition and AI dice.
  // A low orbit still starts above the air. A dive may cross the limb.
  if(seed!=null&&s.biome.atmoK>0){
   const r=random(seed^0x37b9ae61);
   if(r()<.36)return add(s.planet,[0,s.R*(1+ATMO)+1600+4200*r(),0]);
  }
  return s.site.slice();
 }
 function bodies(siteIndex,sceneR,origin){
  const G=galaxy(),o=origin||G.systems[siteIndex].site,out=[];
  for(const s of G.systems){
   const put=(center,radius,name,kind,base,role,atmoK=0)=>{const c=sub(center,o);out.push({kind,center:c,radius,name,base,accent:base,p:c.map(v=>v/sceneR),phase:0,bands:4,cosmos:true,sys:s.i,role,atmoK});};
   put(s.planet,s.R,s.name,2,s.biome.l1,"home",s.biome.atmoK);
   put(s.pos,s.sunR,s.star,5,s.sunCol,"sun");
   for(const x of s.extras)put(x.pos,x.R,x.name,x.biome.gas?0:1,x.biome.l1,"extra",x.biome.atmoK);
  }
  return out;
 }
 /* The star system the war engine is told it is fighting in. The engine draws
    none of these bodies itself; it lights hulls by the sun and eclipses them
    behind the world. */
 function engineSystem(siteIndex,sceneR,battlefield,origin){
  const s=galaxy().systems[siteIndex],all=bodies(siteIndex,sceneR,origin),here=all.filter(b=>b.sys===siteIndex);
  const sun=here.find(b=>b.role==="sun"),R=random((siteIndex+11)*0x51ED27);
  const style=siteIndex%8;
  return {seed:(siteIndex+1)*7919,style,name:s.name,bodies:here,light:sun.p.slice(),starCount:2400,starTint:[.84,.9,1],
   field:battlefield?battlefield(R,style):{rocks:[],nebula:null,moon:null,kinds:[]},worlds:all,site:siteIndex};
 }
 /* Free flight: slow among ships, slow near a surface, and faster and faster
    with nothing nearby, so a planet is a minute away and a star is too. */
 function flightSpeed(surface,fromBattle,boost,inBattle=9000,base=3240){
  const free=Math.max(0,fromBattle-inBattle),open=Math.min(surface,free);
  return Math.max(fromBattle<inBattle+3000?base:25,open*(boost?2.4:.9));
 }
 function fmtDist(m){
  if(m<1e4)return Math.round(m)+" m";
  if(m<1e6)return (m/1000).toFixed(m<1e5?1:0)+" km";
  if(m<LY*.05)return Math.round(m/1000).toLocaleString("en-US")+" km";
  return (m/LY).toFixed(m<LY*10?2:1)+" ly";
 }
 function fmtSpeed(v){return v<1e4?Math.round(v)+" m/s":v<3e8?Math.round(v/1000).toLocaleString("en-US")+" km/s":(v/2.998e8).toFixed(v<3e9?1:0)+" c";}
 /* Who holds what. owners[world]=race. A fleet fights for the world it was
    sent to, or else attacks a world its enemy holds. */
 function freshOwners(){return WORLDS.map((w,i)=>i);}
 function siteFor(owners,attacker,defender,pending=null){
  if(pending!=null&&pending>=0&&pending<WORLDS.length)return pending;
  if(owners[defender]===defender)return defender;
  const held=owners.findIndex(o=>o===defender);
  return held>=0?held:defender;
 }
 function conquer(owners,world,race){const next=owners.slice();next[world]=race;return next;}
 function holdings(owners){const n=WORLDS.map(()=>0);for(const o of owners)n[o]++;return n;}
 /* A planted transit corridor splits the old town from a newer, angled grid.
    The terrain shader uses the same centreline and street coordinates. */
 function transitOffset(x,core){return core*(-.18+.13*Math.sin(x/core*4.8+.4))+.17*x;}
 /* Buildings share a street plan and remain complete as distance changes.
    Each group contains a whole building, including its podium and roof. */
 function skyline(city,arch,max=16000){
  const R=random(city.seed),core=city.core,block=500,n=Math.ceil(core/block),groups=[];
  const size=(city.capital?1:.62)*(city.scale||1),style=arch.style,density=arch.density||0;
  let parts=[];
  function part(x,y,w,d,h,angle,taper,seed,landmark=0){
   parts.push([x,y,w,d,Math.max(20,h),angle,taper,seed,landmark]);
  }
  function finish(){
   if(!parts.length)return;
   const height=Math.max(...parts.map(p=>p[4]));
   groups.push({parts,height});parts=[];
  }
  function building(x,y,w,d,h,angle,seed,landmark=0){
   const tier=(scale,top,taper,dx=0,dy=0)=>part(x+dx,y+dy,w*scale,d*scale,h*top,angle,taper,seed,landmark);
   switch(style){
    case 2:
     tier(1,.28,.97);tier(.78,.58,.95);tier(.52,1,.88);break;
    case 3:
     tier(1,1,1);if(h>450)tier(1.30,.25,1);break;
    case 4: case 5:
     tier(1,1,style===4?.14:.07);
     if(h>500){tier(.48,.62,.16,w*.38,d*.3);tier(.38,.40,.12,-w*.35,-d*.24);}break;
    default:
   if(h<280){
      const wing=(dx,dz,ww,dd,hh)=>part(x+Math.cos(angle)*dx-Math.sin(angle)*dz,
        y+Math.sin(angle)*dx+Math.cos(angle)*dz,ww,dd,hh,angle,.99,seed,landmark);
      if(seed<22&&w>280&&d>250){
       // Four occupied wings surround an open courtyard.
       wing(-w*.36,0,w*.22,d,h);wing(w*.36,0,w*.22,d,h*.88);
       wing(0,-d*.39,w*.52,d*.20,h*.66);wing(0,d*.39,w*.52,d*.20,h*.66);
      }else if(seed<47){
       // Two apartment slabs share a low entrance hall.
       wing(-w*.28,0,w*.36,d,h);wing(w*.28,d*.08,w*.36,d*.84,h*.75);
       wing(0,-d*.32,w*.28,d*.25,h*.25);
      }else{
       tier(1,1,.99);
       if(seed>72)tier(.38,1.18,.98,w*.12,-d*.13);
      }
      break;
     }
     if(seed<28){tier(1,.18,.99);tier(.58,1,.99);break;}
     tier(1,.20,.99);
     tier(.74,seed>66?.82:1,style===1?.80:.97);
     if(seed>66)tier(.47,1,style===1?.42:.94);
     if(style===1&&h>750&&seed>45)tier(.06,1.16,.45);
   }
   finish();
  }
  const seatWidth=(style===3?1700:1050)*size;
  const seatHeight=(style===3?2200:2100*arch.h)*size*(.92+R()*.16);
  if(style===0){
   // Broad civic halls and an offset tower, with a stepped lower neighbour.
   part(0,0,seatWidth*2.7,seatWidth*.94,seatHeight*.13,0,.98,12,1);finish();
   building(-seatWidth*.57,0,seatWidth*.61,seatWidth*.80,seatHeight,0,37,1);
   building(seatWidth*.81,0,seatWidth*.72,seatWidth*.65,seatHeight*.54,0,88,1);
  }else if(style===1){
   part(0,0,seatWidth*1.9,seatWidth*1.6,seatHeight*.12,Math.PI/4,.92,65,1);
   part(0,0,seatWidth*.78,seatWidth*.90,seatHeight*.82,Math.PI/4,.70,65,1);
   part(0,0,seatWidth*.44,seatWidth*.49,seatHeight,Math.PI/4,.08,65,1);
   for(const x of [-1,1])part(x*seatWidth*.6,seatWidth*.24,seatWidth*.28,seatWidth*.34,seatHeight*.51,Math.PI/4,.12,71,1);
   finish();
  }else building(0,0,seatWidth*1.35,seatWidth,seatHeight,0,79,1);
  const rotated=Math.atan(.5),cs=Math.cos(rotated),sn=Math.sin(rotated);
  for(let bank=0;bank<2;bank++)for(let bx=-n;bx<n;bx++)for(let by=-n;by<n;by++){
   const gx=(bx+.5)*block,gy=(by+.5)*block,x=bank?cs*gx-sn*gy:gx,y=bank?sn*gx+cs*gy:gy;
   const u=x/core,v=y/core,r=Math.hypot(u,v),offset=y-transitOffset(x,core);
   if(r>1||(bank?offset>=-core*.038:offset<=core*.038))continue;
   if(Math.abs(x)<seatWidth*1.45&&Math.abs(y)<seatWidth*.95)continue;
   // Two continuous park parcels, not random holes in otherwise occupied blocks.
   const park=Math.min(Math.hypot((u+.46)/.12,(v-.06)/.21),Math.hypot((u-.36)/.16,(v-.48)/.09));
   if(density<.5&&park<1)continue;
   const centre=Math.max(0,1-Math.hypot(u*2.4,v*2.8));
   const secondary=Math.max(0,1-Math.hypot((u+.44)*4.2,(v-.22)*5.4),1-Math.hypot((u-.36)*4,(v+.36)*5));
   const hub=Math.max(centre,.78*secondary),district=(Math.sin(bx*.19+city.seed%27)+Math.cos(by*.17))*.5;
   const industrial=district<-.32&&hub<.30;
   if(R()>.98+.10*hub-r*.025+density*.04)continue;
   const angle=bank*rotated,seed=R()*100,lot=R();
   let w=365+R()*85,d=355+R()*90,h=(65+R()*R()*200+density*(100+R()*220))*arch.h*size;
   if(!industrial&&lot<.10+hub*.42+density*.22){
    w=210+R()*125;d=205+R()*130;h+=(200+R()*1250)*(hub+density*.17)*arch.h*size;
   }else if(industrial){w=410+R()*40;d=350+R()*85;h=(45+R()*80+density*110)*arch.h*size;}
   else if(lot>.78&&density<.5){w=380+R()*60;d=185+R()*75;h*=.72;}
   if(style===3)h=w*(.5+hub*(.5+R()));
   if(style===2)h*=.68;
   const jitterX=(R()-.5)*34,jitterY=(R()-.5)*34;
   building(x+jitterX,y+jitterY,w,d,Math.max(35,h),style>=4?angle+R()*.65:angle,seed);
   if(lot>.78&&!industrial&&density<.5&&style<3){
    const along=110+d*.25,dx=-Math.sin(angle)*along,dy=Math.cos(angle)*along;
    building(x+dx,y+dy,w*.88,55,Math.max(30,h*.75),angle,seed+1);
   }
  }
  groups.sort((a,b)=>b.height-a.height);
  const selected=[];let count=0;
  for(const group of groups){if(count+group.parts.length>max)continue;selected.push(group);count+=group.parts.length;}
  const out=new Float32Array(count*9),ends=[];let row=0;
  for(const group of selected){
   for(const p of group.parts){out.set(p,row*9);row++;}
   ends.push(row);
  }
  out.groups=Uint32Array.from(ends);
  return out;
 }
 function skylineCount(data,wanted){
  const ends=data.groups;
  if(!ends||!ends.length)return Math.min(data.length/9,Math.max(0,wanted));
  let lo=0,hi=ends.length;
  while(lo<hi){const mid=(lo+hi)>>>1;if(ends[mid]<=wanted)lo=mid+1;else hi=mid;}
  return ends[Math.max(0,lo-1)];
 }
 // The same tapered footprints used by the vertex shader, indexed once per city.
 function cityCollisionIndex(data,radius,style,lean=0){
  const cells=new Map(),shapes=[],cellSize=1000;
  const ring=[[-1,-2],[1,-2],[2,-1],[2,1],[1,2],[-1,2],[-2,1],[-2,-1]];
  for(let i=0;i<data.length;i+=9){
   const [x,z,w,d,h,angle,taper,seed]=data.subarray(i,i+9),c=Math.cos(angle),s=Math.sin(angle);
   const corner=style<.5?.34+.08*(seed-Math.floor(seed)):style<1.5?.21:style<3.5?.45:style<4.5?.20:.12;
   const points=ring.map(([a,b])=>[Math.sign(a)*(Math.abs(a)===2?.5:corner)*w,Math.sign(b)*(Math.abs(b)===2?.5:corner)*d]);
   const base=-(x*x+z*z)/(2*radius)-10,planes=[],center=[x,base,z];
   const vertical=norm([x/radius,1,z/radius]);
   const east=norm([c,-(x*c+z*s)/radius,s]),north=cross(east,vertical);
   for(let k=0;k<8;k++){
    const a=points[k],b=points[(k+1)%8],dx=b[0]-a[0],dz=b[1]-a[1],length=Math.hypot(dx,dz);
    const nx=dz/length,nz=-dx/length,bound=nx*a[0]+nz*a[1],ny=bound*(1-taper)/h;
    // Growing structures can bend. A convex envelope includes their full lean.
    const expansion=Math.abs(lean)*h*1.02;
    const mag=Math.hypot(nx,ny,nz),normal=mul(add(add(mul(east,nx),mul(vertical,ny)),mul(north,nz)),1/mag);
    planes.push({normal,bound:(bound+expansion)/mag+dot(normal,center)});
   }
   planes.push({normal:vertical,bound:dot(vertical,center)+h},{normal:mul(vertical,-1),bound:-dot(vertical,center)});
   const id=shapes.length;shapes.push(planes);
   const reach=Math.hypot(w,d)*.5+Math.abs(lean)*h*1.02+h*Math.hypot(x,z)/radius;
   for(let gx=Math.floor((x-reach)/cellSize);gx<=Math.floor((x+reach)/cellSize);gx++){
    for(let gz=Math.floor((z-reach)/cellSize);gz<=Math.floor((z+reach)/cellSize);gz++){
     const key=gx+':'+gz;if(!cells.has(key))cells.set(key,[]);cells.get(key).push(id);
    }
   }
  }
  return {cells,shapes,cellSize};
 }
 function cityMove(index,from,to,radius=3){
  let position=from.slice(),remaining=sub(to,from),hit=false;
  for(let pass=0;pass<4;pass++){
   const end=add(position,remaining),candidates=new Set(),margin=radius+1;
   const loX=Math.floor((Math.min(position[0],end[0])-margin)/index.cellSize),hiX=Math.floor((Math.max(position[0],end[0])+margin)/index.cellSize);
   const loZ=Math.floor((Math.min(position[2],end[2])-margin)/index.cellSize),hiZ=Math.floor((Math.max(position[2],end[2])+margin)/index.cellSize);
   for(let x=loX;x<=hiX;x++)for(let z=loZ;z<=hiZ;z++)for(const id of index.cells.get(x+':'+z)||[])candidates.add(id);
   let best=null;
   for(const id of candidates){
    let enter=0,exit=1,normal=null,inside=true,depth=Infinity,push=null,rejected=false;
    for(const plane of index.shapes[id]){
     const start=dot(plane.normal,position)-plane.bound-radius,change=dot(plane.normal,remaining);
     if(start>0)inside=false;
     if(-start<depth){depth=-start;push=plane.normal;}
     if(Math.abs(change)<1e-10){if(start>0){rejected=true;break;}continue;}
     const t=-start/change;
     if(change<0){if(t>enter){enter=t;normal=plane.normal;}}
     else exit=Math.min(exit,t);
     if(enter>exit){rejected=true;break;}
    }
    if(rejected||enter>1||exit<0)continue;
    const contact=inside?{time:0,normal:push,depth}:{time:enter,normal,depth:0};
    if(contact.normal&&(!best||contact.time<best.time))best=contact;
   }
   if(!best)return {position:add(position,remaining),hit};
   hit=true;
   position=add(add(position,mul(remaining,Math.max(0,best.time-1e-6))),mul(best.normal,best.depth+.05));
   remaining=mul(remaining,1-best.time);
   const into=dot(remaining,best.normal);if(into<0)remaining=sub(remaining,mul(best.normal,into));
   if(len(remaining)<.001)break;
  }
  return {position,hit};
 }
 const api={continent,dry,LY,ALT,ATMO,WORLDS,BIOME,SPAN,galaxy,battleOrigin,bodies,engineSystem,flightSpeed,fmtDist,fmtSpeed,freshOwners,siteFor,conquer,holdings,skyline,skylineCount,cityCollisionIndex,cityMove,tangent,random,
  v:{add,sub,mul,dot,len,norm,cross}};
 if(typeof module==='object')module.exports=api;else root.ArmadaUniverse=api;
})(typeof window==='object'?window:globalThis);
