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

  function emit(splats,state) {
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
    let count = seaBreeze(splats,state,H,alt,fade)+aureole(splats,state,H,alt,fade);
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
    return {
      bus,
      update(speed,altitude,time) {
        const t = ctx.currentTime;
        const thrust = smooth(0,1,Math.log1p(speed/55)/5);
        const gust = .8+.11*Math.sin(time*1.73)+.09*Math.sin(time*3.02);
        const airMass = 1-smooth(.001,.032,altitude);
        const proximity = 1-smooth(.018,.05,altitude);
        const pitch = 58+59*thrust+3*gust;
        low.frequency.setTargetAtTime(pitch,t,.2);
        high.frequency.setTargetAtTime(2*pitch+1.9,t,.23);
        filter.frequency.setTargetAtTime(280+2600*thrust*gust,t,.25);
        air.gain.setTargetAtTime((.06+.53*thrust)*airMass*gust,t,.13);
        drive.gain.setTargetAtTime(.027*thrust*proximity,t,.18);
      },
      stop() {
        const t = ctx.currentTime;
        air.gain.setTargetAtTime(0,t,.045);
        drive.gain.setTargetAtTime(0,t,.045);
        voices.forEach(v=>v.stop(t+.35));
      }
    };
  }
  function create() {
    let sound;
    function dispose() {
      if (sound) sound.stop();
      sound = null;
    }
    function ambience(audio,state) {
      if (!audio?.unlocked || !state?.system) return dispose();
      const alt = length(sub(state.eye,state.center))/state.system.R-1;
      if (alt>=.05 || !state.system.biome.atmoK) return dispose();
      const bus = audio.ambienceBus || audio._debug?.graph?.()?.B?.ambience;
      if (!bus?.context?.createOscillator || bus.context.state==="closed") return dispose();
      if (sound?.bus!==bus) {
        dispose();
        sound = airSound(bus);
      }
      sound.update(Math.max(0,state.speed||0),alt,state.time||0);
    }
    return {emit,ambience,dispose};
  }
  return {create};
})();
