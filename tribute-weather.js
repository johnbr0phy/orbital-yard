/* Local weather for Tribute's planetary flights. The distant globe owns the
   orbital cloud texture. This layer gives the clouds depth at close range. */
window.TributeWeather = (function () {
  "use strict";
  const U = window.ArmadaUniverse;
  const {add, sub, mul, dot, norm, cross} = U.v;
  const HEIGHT = .0055; // In planet radii, matching the shell in armada-cosmos-new.js.
  const smooth = (a,b,x) => {
    x = Math.max(0,Math.min(1,(x-a)/(b-a)));
    return x*x*(3-2*x);
  };
  const mix = (a,b,k) => a + (b-a)*k;
  const length = a => Math.sqrt(dot(a,a));

  // The side planes of the camera-relative frustum. Weather is generated
  // only for visible banks. Coordinates here are in cloud heights.
  function sides(vp) {
    const planes = [];
    for (const axis of [0,1]) for (const sign of [1,-1]) {
      planes.push(norm([vp[3]+sign*vp[axis], vp[7]+sign*vp[axis+4], vp[11]+sign*vp[axis+8]]));
    }
    return planes;
  }

  // Cloud bases see diffuse light from the ground and sky. At twilight,
  // sunlight reaching the crests is warm even over cool, shadowed water.
  // The long slant path through the air also softens distant silhouettes.
  function light(system, up, view, range, altitude) {
    const b = system.biome, sun = system.sunDir;
    const mu = dot(up,sun), dawn = smooth(-.105,.04,mu), day = smooth(.05,.38,mu);
    const toward = Math.max(0,dot(view,sun));
    const phase = toward**15;
    const haze = 1-Math.exp(-range*.044*b.atmoK*Math.exp(-Math.max(0,altitude)*33));
    const amber = [1,.31,.085], shade = [.016,.01,.032];
    const direct = [], ambient = [];
    for (let k=0;k<3;k++) {
      const sunLight = system.sunCol[k]*mix(amber[k],1,day)*dawn;
      const sky = b.atmo[k]*(.003+dawn*(.018+.13*day)) + shade[k]*dawn;
      const scatter = sky + sunLight*(.12+.63*phase);
      ambient[k] = mix(sky*b.cloud[k],scatter,haze);
      direct[k] = sunLight*b.cloud[k]*(.64+.36*day)*(1-.72*haze);
    }
    return {ambient,direct,phase,dawn};
  }

  // Smaller, wind-sheared rolls over the sunward bay. These stay fixed to
  // the coast during a dive or climb, passing on both sides of the lens.
  function seaBreeze(splats,state,H,alt,fade) {
    const {system,eye,center,forward,time,quality} = state;
    const up = window.TributeSurface?.landing(system);
    if (!up) return 0;
    const side = norm(cross(system.sunDir,up)), out = cross(up,side);
    const bay = add(center,mul(up,system.R+H));
    const distance = length(sub(bay,eye))/H;
    const intensity = fade*(1-smooth(3,7,distance))*(.22+.55*system.biome.cloudAmt);
    if (intensity<.005) return 0;
    const {direct,ambient} = light(system,up,out,distance,alt);
    const random = U.random(Math.floor(system.seed*33554432));
    const low = quality==="low", drift = Math.sin((time||0)*.017)*.32;
    let count = 0;
    for (let i=0;i<4;i++) for (let j=-4;j<=4;j++) {
      const x = .36*j + drift, y = Math.sin(x*3+i)*.085+.07*(random()-.5);
      const z = i*.88+.27*Math.cos(2*x-i);
      for (let n=0;n<10;n++) {
        const w = .052+.09*random(), h = .29*(random()-.5);
        const a = x+.39*(random()-.5), b = y+h, c = z+.52*(random()-.5);
        if (low && n>=4) continue;
        const position = add(bay,mul(add(mul(side,a),add(mul(up,b),mul(out,c))),H));
        const v = sub(position,eye), depth = dot(v,forward)/H;
        const density = intensity*smooth(1.35,3.8,depth/w);
        if (density<.01 || depth<.7*length(v)/H-w*2) continue;
        const key = smooth(-.035,.16,b+.32*(c-z));
        const tint = add(ambient,mul(direct,.035+key*1.65));
        splats.add(position,mul(side,w*H*1.28),mul(up,w*H*.68),mul(out,w*H),tint,
          density*(low?.97:.79),low ? undefined : Math.abs(a%1));
        count++;
      }
    }
    return count;
  }

  // Forward scattering through the veiled sun. This light sits within
  // the weather, so nearby cloud banks and solid objects can eclipse it.
  function aureole(splats,state,H,alt,fade) {
    const {system,eye,center,forward} = state;
    const up = norm(sub(eye,center));
    const sun = norm(sub(sub(system.pos,system.planet),sub(eye,center)));
    const mu = dot(up,sun);
    const gain = smooth(.005,.053,mu)*(1-smooth(.09,.34,mu))*
      (1-smooth(.002,.008,alt))*fade*system.biome.atmoK;
    if (gain<.01 || dot(sun,forward)<.3) return 0;
    const side = norm(cross(sun,up)), vertical = cross(side,sun);
    const distance = H*2.45, position = add(eye,mul(sun,distance));
    const tint = mul([1,.52,.21],2);
    const scatter = (w,h,opacity) => splats.add(position,mul(side,w*distance),mul(vertical,h*distance),
      mul(sun,.005*distance),tint,opacity*gain);
    scatter(.106,.054,.19);
    scatter(.017,.017,.86);
    return 2;
  }

  // Branch in three dimensions so the hot channel remains anchored to the
  // storm as the fighter flies past. All lengths and radii below are in
  // battle-space metres. Build one immutable path per discharge.
  function strike(state,seed,grounded) {
    const {system,eye,center,vp,forward} = state;
    const random = U.random(seed), H = system.R*HEIGHT;
    const up = norm(sub(eye,center));
    const right = norm(cross(forward,up));
    const out = cross(up,right);
    const tanX = 1/Math.hypot(vp[0],vp[4],vp[8]);
    const city = system.def?.biome==="city";
    const distance = H*(grounded && !city ? 3.65 : 2.28);
    const width = Math.min(.85,tanX)*distance;
    // On city worlds the open sky is between the high-rise districts.
    const horizontal = grounded ? (city ? .29 : .47) : -.52;
    const place = (x,y,z) => {
      const tangent = add(mul(out,distance+z*H),mul(right,x*width));
      const radial = norm(add(mul(up,system.R),tangent));
      return add(center,mul(radial,system.R+y*H));
    };
    const position = place(horizontal,.77,0);
    const ground = place(grounded ? horizontal*.78 : horizontal,0,.05);
    const end = grounded ? ground : place(.095,.59,-.19);
    const segments = [], tips = [];
    const jitter = () => 2*random()-1;
    function channel(a,b,depth,power,start,span) {
      const delta = sub(b,a), size = length(delta);
      const mid = mul(add(a,b),.5);
      if (depth>0) {
        const step = mul([jitter(),jitter(),jitter()],size*.135);
        const node = add(mid,step);
        channel(a,node,depth-1,power,start,span/2);
        const forkHere = !grounded && depth===4 && power===1 && (start===.25 || start===.75);
        if (depth>=3 && depth<=5 && power>.45 && (random()<.43 || forkHere)) {
          // Short side leaders curl away from the main trunk and die in
          // the air. Their narrow tips take a little longer to light.
          const side = grounded ? right : up;
          const fork = add(mul(delta,.66),add(mul(side,size*(random()<.5 ? -.74 : .74)),mul(out,size*.5*jitter())));
          channel(node,add(node,fork),depth-1,power*.55,start+span/2,span*.68);
        }
        channel(node,b,depth-1,power,start+span/2,span/2);
      } else {
        const side = norm(cross(delta,Math.abs(dot(delta,out))<size*.98 ? out : right));
        const radius = distance*(grounded ? .00125 : .0015)*power;
        const axis = mul(delta,.41);
        segments.push({mid,axis,x:mul(side,radius),y:mul(norm(cross(delta,side)),radius),power,start});
        if (power===1 && start>.08 && start<.92 && random()<.085) tips.push(mid);
      }
    }
    channel(position,end,6,1,0,1);
    return {position,ground,grounded,end,seed,segments,tips,up,out,right,H,distance,horizontal};
  }

  function discharge(splats,state) {
    const bolt = state.lightning;
    if (!bolt) return 0;
    const {intensity,age,position,end,right,up,out,H,grounded} = bolt;
    let n = 0;
    const core = [9,13,22], corona = [1.2,2.8,8.4];
    const low = state.quality==="low";
    for (const {mid,axis,x,y,power,start} of bolt.segments) {
      const hot = intensity*smooth(start*.115,start*.115+.035,age);
      if (hot<.005) continue;
      if (!low || power===1) {
        splats.add(mid,mul(axis,1.45),mul(x,5.5),mul(y,5.5),corona,hot*power*.24);
        n++;
      }
      splats.add(mid,axis,x,y,core,hot*power);
      n++;
    }
    // Scattering pockets are local volumes. The terrain and the clouds
    // between the observer and the channel still occlude them.
    const glow = (p,r,k) => {
      splats.add(p,mul(right,H*r),mul(up,H*r*.77),mul(out,H*r),corona,k*intensity);
      n++;
    };
    glow(position,.22,.27);
    glow(position,.075,.61);
    glow(end,grounded ? .048 : .15,.37);
    for (const p of bolt.tips) glow(p,.057,.15);
    return n;
  }

  function storm(state,last) {
    const {system,flightKind,time,reduced} = state;
    if (reduced || !system?.biome.atmoK || system.biome.cloudAmt<.2) return null;
    const altitude = length(sub(state.eye,state.center))/system.R-1;
    if (altitude>=.016) return null;
    let age,index;
    const launch = flightKind==="launch";
    if (launch) {
      const u = state.escortProgress ?? state.progress;
      index = u<.18 ? 0 : 1;
      age = (u-(index===0 ? .1 : .257))*17+.17;
    } else {
      const period = 21-11*system.biome.cloudAmt;
      const t = (time||0)+system.seed%period;
      index = 2+Math.floor(t/period);
      age = t%period;
    }
    if (!(age>0 && age<.86)) return null;
    const seed = Math.floor(system.seed*16777216)^Math.imul(index+1,2246822519);
    const bolt = last?.seed===seed ? last : strike(state,seed,index%2===0);
    // A single rounded pulse with a long tail, never a train of strobes.
    bolt.age = age;
    bolt.intensity = smooth(0,.145,age)*(1-smooth(.2,.86,age))**2*(1-smooth(.006,.016,altitude));
    return bolt;
  }

  function emit(splats,state,clouds) {
    if (!state?.system) return;
    const {system,center,eye,forward,vp,time,quality} = state;
    const b = system.biome, R = system.R;
    if (!b.cloudAmt || !b.atmoK) return;
    const rel = sub(eye,center), alt = length(rel)/R-1;
    // Exact complement of cfade on the globe. Also keeps orbit free of
    // procedural generation work, even at the lowest battle altitude.
    const fade = 1-smooth(.006,.037,alt);
    if (fade <= 0) return;
    const H = HEIGHT*R, shell = 1/HEIGHT+1;
    const volumetric = clouds?.draw(state);
    let count = discharge(splats,state);
    if (volumetric) return;
    const camera = mul(rel,1/H), planes = sides(vp);
    const low = quality==="low", medium = quality==="medium";
    const budget = low ? 1800 : medium ? 4200 : 8800;
    const reach = low ? 14 : 18, pitch = 2;
    const skySeed = Math.floor(system.seed*16777216);
    const sun = system.sunDir;

    // Advect a sparse lattice through the spherical shell. The shell's
    // radial weight fades cells in and out. Integer addresses are stable
    // across camera moves, replays, the poles and longitude seams.
    const wind = mul([.77,.14,-.55],(time||0)*32/H);
    const cell = sub(camera,wind).map(v=>Math.round(v/pitch));
    const radius = Math.ceil(reach/pitch)+2;
    count += seaBreeze(splats,state,H,alt,fade)+aureole(splats,state,H,alt,fade);
    for (let i=cell[0]-radius; i<=cell[0]+radius; i++)
    for (let j=cell[1]-radius; j<=cell[1]+radius; j++)
    for (let k=cell[2]-radius; k<=cell[2]+radius; k++) {
      const x = i*pitch+wind[0], y = j*pitch+wind[1], z = k*pitch+wind[2];
      const d2 = x*x+y*y+z*z;
      if (Math.abs(d2-shell*shell) > shell*8) continue;
      const random = U.random(skySeed ^ Math.imul(i,73856093) ^ Math.imul(j,19349663) ^ Math.imul(k,83492791));
      const cellPoint = [x+random()*1.7-.85,y+random()*1.7-.85,z+random()*1.7-.85];
      const d = length(cellPoint), radial = 1-smooth(.6,1.7,Math.abs(d-shell));
      if (radial<=0) continue;
      const up = mul(cellPoint,1/d), p = mul(up,shell), v = sub(p,camera);
      const dist = length(v);
      if (dist>=reach || dot(v,forward)<-2.2 || planes.some(plane=>dot(v,plane)<-3)) continue;
      const humidity = .2+.63*b.cloudAmt+.2*Math.sin(.42*x+.19*z+system.seed);
      const wet = smooth(-.08,.22,humidity-random());
      const density = wet*fade*radial*(1-smooth(.7*reach,reach,dist));
      if (density<.008) continue;
      const along = norm(cross(up,Math.abs(up[0])<.95 ? [1,.18,-.42] : [0,0,1]));
      const across = cross(up,along);
      const view = norm(v);
      const {direct,ambient,phase,dawn} = light(system,up,view,dist,alt);
      const lit = level => [
        ambient[0]+level*direct[0],ambient[1]+level*direct[1],ambient[2]+level*direct[2]
      ];
      const size = .73+random()*.48;
      const stretch = size*(.76+random()*.47);
      const height = .74+random()*.72;
      const bank = add(center,mul(p,H));

      function puff(a,h,c,w,r,t,level,opacity) {
        const alpha = density*opacity;
        if (alpha<.005 || count>=budget) return;
        const position = add(bank,mul(add(mul(along,a),add(mul(up,h),mul(across,c))),H));
        // Thin out near-eye billboards before they can fill the entire
        // viewport. Smaller wisps take over during the actual crossing.
        const offset = sub(position,eye), depth = dot(offset,forward)/H;
        const near = smooth(.5,2.1,depth/Math.max(w,r,t));
        if (alpha*near<.005) return;
        const range = length(offset)/H;
        const cosine = Math.max(0,Math.min(1,dot(offset,sun)/(range*H)));
        const silver = 1/(1+(1-cosine)/(.005+.92*(Math.max(w,r,t)/range)**2));
        const seed = Math.abs((i*.317+j*.611+k*.741+a*.18+c*.8+h*3)%1);
        splats.add(position,mul(along,w*H),mul(up,r*H),mul(across,t*H),
          lit(level+silver*silver*(2.8+level)),alpha*near*(1-.89*silver),low ? undefined : seed);
        count++;
      }

      // Low stratus shelf, detached cirrus and cumulus above. Keep angular
      // size and optical thickness similar when the small lobes fade.
      puff(0,-.11,0,stretch,.078,.54*size,.008+.015*phase,.61);
      puff(0,.035,0,.64*stretch,.17*height,.4*size,.18+.39*phase,.53);
      if (random()<.32) puff(.27,.5+random()*.5,-.4,1.32,.036,.19,.95+.68*phase,.25);
      const detail = low ? 0 : 1-smooth(medium?3:6,medium?8:13,dist);
      const lobes = low ? 4 : 8;
      for (let n=0;n<lobes;n++) {
        const a = (random()-.5)*2.35, c = random()-.5;
        const h = height*(random()*.35-.08-.06*Math.abs(a));
        const r = (.12+random()*.14)*size;
        const slope = a*dot(along,sun)+2*c*dot(across,sun);
        const key = smooth(-.24,.94,h*2.3+slope*.55);
        const level = .01 + key*(.88+1.94*phase) + phase*.025;
        puff(a*stretch,h,c*size,r*1.35,r*.78,r,level,low?.87:.73);
        if (low) continue;
        // Small curls cluster around each parent, with the exposed outer
        // rim catching extra light. Always consume the same samples so
        // the larger billows never reshuffle when detail changes.
        for (let q=0;q<4;q++) {
          const dx = random()*3-1.5, dz = random()*2.4-1.2;
          const dy = random()*1.6-.48, w = r*(.28+.34*random());
          if (!detail) continue;
          const highlight = smooth(-.5,1.2,dy+dx*dot(along,sun)+dz*dot(across,sun));
          puff(a*stretch+r*dx,h+r*dy,c*size+r*dz,w*1.35,w*.78,w,
            level*(.24+highlight*1.3)+highlight*(.15+.42*phase),detail*.69);
        }
      }
      // Sun shafts only below the deck. A ray's long axis points directly
      // at the star and its width axes lie perpendicular to it.
      if (!low && count<budget && alt<HEIGHT && dawn>0 && random()<.38 && dist>2) {
        const side = norm(cross(up,sun)), vertical = cross(sun,side);
        const span = Math.min(1.4,.34/Math.max(.08,dot(up,sun)));
        const edge = add(bank,mul(side,H*size*(random()<.5?-.91:.91)));
        const alpha = .095*density*dawn*(1-smooth(.002,HEIGHT,alt));
        if (alpha>.005) {
          splats.add(sub(edge,mul(sun,H*span)),mul(side,H*.12),mul(vertical,H*.13),
            mul(sun,H*span*.62),lit(1.4+phase),alpha);
          count++;
        }
      }
      if (count>=budget) return;
    }
  }

  // A short pressure crack followed by a diffuse, lower rumble. The
  // distance delay is compressed like the scale of the planets.
  function thunder(bus,noise,bolt) {
    const ctx = bus.context;
    const delay = Math.min(.8,.27+bolt.distance/45000);
    const onset = ctx.currentTime+Math.max(0,delay+.12-bolt.age);
    const pan = ctx.createStereoPanner?.();
    if (pan) {
      pan.pan.value = bolt.horizontal*.85;
      pan.connect(bus);
    }
    const voices = [];
    function roll(rate,hz,offset,duration,strength) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      const level = ctx.createGain(), t = onset+offset;
      source.buffer = noise;
      source.playbackRate.value = rate;
      source.connect(filter).connect(level).connect(pan||bus);
      filter.type = "lowpass";
      filter.Q.value = 3;
      filter.frequency.setValueAtTime(hz,t);
      filter.frequency.exponentialRampToValueAtTime(68,t+duration);
      level.gain.value = 0;
      level.gain.setValueAtTime(0,t);
      level.gain.linearRampToValueAtTime(strength,t+.035);
      level.gain.exponentialRampToValueAtTime(.001,t+duration);
      source.start(t,offset);
      source.stop(t+duration+.02);
      voices.push({source,level});
    }
    roll(1.21,1250,0,.42,.35);
    roll(.34,240,.026,2.13,.76);
    roll(.45,130,.29,1.6,.31);
    return () => {
      const t = ctx.currentTime;
      for (const {source,level} of voices) {
        level.gain.cancelScheduledValues(t);
        level.gain.setTargetAtTime(0,t,.026);
        source.stop(t+.16);
      }
    };
  }

  // Reuse the wind buffer at independent rates and offsets. A low growl
  // travels with the fighter while a higher resonance sweeps past the
  // listener. The third layer is distant fire from the live engagement.
  function launchSound(bus,noise) {
    const ctx = bus.context;
    const pan = ctx.createStereoPanner?.();
    if (pan) pan.connect(bus);
    function layer(kind,q,offset,output=bus) {
      const source = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
      const level = ctx.createGain();
      source.buffer = noise;
      source.loop = true;
      filter.type = kind;
      filter.Q.value = q;
      level.gain.value = 0;
      source.connect(filter).connect(level).connect(output);
      source.start(ctx.currentTime,offset);
      return {
        tune(t,rate,hz,gain,lag=.075) {
          source.playbackRate.setTargetAtTime(rate,t,lag*1.5);
          filter.frequency.setTargetAtTime(hz,t,lag*1.25);
          level.gain.setTargetAtTime(gain,t,lag);
        },
        stop(t) {
          level.gain.setTargetAtTime(0,t,.065);
          source.stop(t+.48);
        }
      };
    }
    const thrust = layer("lowpass",3,.46);
    const rush = layer("bandpass",.87,1.5,pan||bus);
    const rumble = layer("lowpass",4,2.7);
    const salvos = [.26,.54,2.88,3.09,3.38,4.03,5.44,5.62];
    return {
      update(state,altitude) {
        const t = ctx.currentTime;
        const progress = state.progress||0;
        const u = state.escortProgress ?? progress;
        const burn = smooth(.12,.35,u);
        const boost = burn*(1-smooth(.38,.54,u));
        const orbit = smooth(.008,.03,altitude);
        const pass = state.escort ? smooth(.7,.78,u)*(1-smooth(.795,.915,u)) : 0;
        const recede = smooth(.78,.865,u);
        const jet = 1-smooth(.76,.92,u);
        const flutter = .92+.08*Math.sin(18*t+Math.sin(7*t));
        thrust.tune(t,.46+.56*burn-.4*recede,125+210*boost+88*pass,
          (.19+.37*boost+.14*pass)*jet*flutter);

        // Over a live war, the two pilots enter from opposite sides,
        // .052 of the escort track apart. Distant batteries fire in short
        // volleys beneath them, using the same voices as the orbital mix.
        if (state.war && u<6/17) {
          const side = u<.087 ? -1 : 1;
          const entry = u-(side===1 ? .052 : 0);
          const flyby = smooth(.028,.056,entry)*(1-smooth(.058,.092,entry));
          const shift = smooth(.044,.084,entry);
          if (pan) pan.pan.setTargetAtTime(side*(.88-.52*shift),t,.075);
          rush.tune(t,1.35-.69*shift,1250-930*shift,.25*flyby,.036);
          let shell = 0;
          for (const shot of salvos) {
            const d = 17*u-shot;
            if (d>0) shell += smooth(0,.036,d)*Math.exp(-d/.17);
          }
          rumble.tune(t,.28+.24*shell,121+258*shell,.35*shell,.029);
          return;
        }

        // The hiss of the air falls away at altitude. The pitched engine
        // wash continues, then drops and pans with the escort's break.
        const position = state.escort?.position;
        if (pan) {
          let side = 0;
          if (position && state.vp) {
            const right = norm([state.vp[0],state.vp[4],state.vp[8]]);
            side = dot(norm(sub(position,state.eye)),right);
          }
          pan.pan.setTargetAtTime(.95*side,t,.07);
        }
        const sweep = orbit*(1-smooth(.49,.7,u));
        rush.tune(t,.85+.8*sweep-.38*recede,240+1050*sweep+pass*(1280-1040*recede),
          .24*sweep+.39*pass);

        // The battle's origin is in metres. A remote launch, an empty sky
        // or a lull in the exchange produces no bass layer. Give the live
        // weapons and flybys room as the battle camera takes over.
        const approach = (1-smooth(6000,75000,length(state.eye)))*smooth(.32,.61,progress);
        const fire = Math.sqrt(Math.max(0,Math.min(1,state.combat||0)))*approach;
        const pulse = .74+.17*Math.sin(9*t)+.09*Math.sin(17*t+Math.sin(5*t));
        rumble.tune(t,.29+fire*.08,83+105*fire,.34*fire*pulse*(1-smooth(.86,1,progress)));
      },
      stop() {
        for (const voice of [thrust,rush,rumble]) voice.stop(ctx.currentTime);
      }
    };
  }

  // A rolling stereo gust and two engine harmonics. Route them through
  // the existing ambience bus so pause, engine level, ducking and master
  // mute work exactly as they do for the fleet. No new AudioContext.
  function airSound(bus) {
    const ctx = bus.context;
    const wind = ctx.createBufferSource(), filter = ctx.createBiquadFilter();
    const noise = ctx.createBuffer(2,Math.floor(ctx.sampleRate*3.7),ctx.sampleRate);
    const random = U.random(0x453dcf1);
    for (let i=0;i<2;i++) {
      const data = noise.getChannelData(i);
      let drift = 0;
      for (let j=0;j<data.length;j++) {
        const s = random()*2-1;
        drift = drift*.95+s*.05;
        data[j] = drift+.19*s;
      }
    }
    wind.buffer = noise;
    wind.loop = true;
    filter.type = "lowpass";
    filter.Q.value = .55;
    const air = ctx.createGain(), drive = ctx.createGain();
    air.gain.value = drive.gain.value = 0;
    wind.connect(filter).connect(air).connect(bus);
    const low = ctx.createOscillator(), high = ctx.createOscillator();
    low.type = "triangle";
    low.frequency.value = 58;
    high.frequency.value = 117;
    low.connect(drive);
    high.connect(drive);
    drive.connect(bus);
    const voices = [wind, low, high];
    voices.forEach(v=>v.start());
    let launch,heard,quietThunder;
    return {
      bus,
      update(state,altitude) {
        const t = ctx.currentTime;
        const bolt = state.lightning;
        if (bolt && bolt!==heard && bolt.intensity>.06) {
          heard = bolt;
          quietThunder = thunder(bus,noise,bolt);
        }
        const speed = Math.max(0,state.speed||0), time = state.time||0;
        const thrust = smooth(0,1,Math.log1p(speed/55)/5);
        const gust = .8+.11*Math.sin(time*1.73)+.09*Math.sin(time*3.02);
        const airMass = 1-smooth(.001,.032,altitude);
        const proximity = 1-smooth(.018,.05,altitude);
        let pitch = 58+59*thrust+3*gust;
        let power = .027*thrust*proximity;
        if (state.flightKind==="launch") {
          if (!launch) launch = launchSound(bus,noise);
          launch.update(state,altitude);
          const u = state.escortProgress ?? state.progress ?? 0;
          const load = state.escort?.thrust ?? thrust;
          const boost = smooth(.24,.36,u)*(1-smooth(.37,.51,u));
          const departure = smooth(.78,.875,u);
          pitch = 47+34*load+37*boost+12*smooth(.7,.78,u)-39*departure+3*gust;
          power = (.012+.014*load+.011*boost)*(1-smooth(.78,.91,u));
        } else if (launch) {
          launch.stop();
          launch = null;
        }
        low.frequency.setTargetAtTime(pitch,t,.2);
        high.frequency.setTargetAtTime(2*pitch+1.9,t,.23);
        filter.frequency.setTargetAtTime(280+2600*thrust*gust,t,.25);
        air.gain.setTargetAtTime((.06+.53*thrust)*airMass*gust,t,.13);
        drive.gain.setTargetAtTime(power,t,.18);
      },
      stop() {
        const t = ctx.currentTime;
        quietThunder?.();
        launch?.stop();
        air.gain.setTargetAtTime(0,t,.045);
        drive.gain.setTargetAtTime(0,t,.045);
        voices.forEach(v=>v.stop(t+.35));
      }
    };
  }
  function create(gl) {
    let sound,bolt,clouds;
    function stopSound() {
      if (sound) sound.stop();
      sound = null;
    }
    function dispose() {
      stopSound();
      clouds?.dispose?.();
      clouds = bolt = null;
    }
    function flash(state) {
      bolt = storm(state,bolt);
      state.lightning = bolt;
      return bolt?.intensity || 0;
    }
    function ambience(audio,state) {
      if (!audio?.unlocked || !state?.system) return stopSound();
      const alt = length(sub(state.eye,state.center))/state.system.R-1;
      if (state.flightKind!=="launch" && (alt>=.05 || !state.system.biome.atmoK)) return stopSound();
      const bus = audio.ambienceBus || audio._debug?.graph?.()?.B?.ambience;
      if (!bus?.context?.createOscillator || bus.context.state==="closed") return stopSound();
      if (sound?.bus!==bus) {
        stopSound();
        sound = airSound(bus);
      }
      sound.update(state,alt);
    }
    function draw(splats,state) {
      if (!clouds && gl && window.TributeClouds) clouds = window.TributeClouds.create(gl);
      emit(splats,state,clouds);
    }
    return {emit:draw,flash,ambience,dispose};
  }
  return {create};
})();
