// Procedural gas, impact dust and bell plumes in the battle's metre frame.
// Animation is a function of the render clock. Pausing or seeking does not
// leave particles behind, and drawing never advances a combat random stream.
(function (root) {
  "use strict";

  const TAU = Math.PI * 2;
  const quality = {
    low:    {gas: 384,  smoke: 256,  jets: 256,  samples: 24,  impacts: 96,  bolts: 96},
    medium: {gas: 1536, smoke: 864,  jets: 912,  samples: 64,  impacts: 240, bolts: 320},
    high:   {gas: 3328, smoke: 2048, jets: 2048, samples: 136, impacts: 512, bolts: 720}
  };
  const copper = [1,.28,.05], whiteBlue = [.24,.62,1], tungsten = [1,.62,.26];
  const clamp = x => Math.min(1, Math.max(0, x));
  const scale = (v, k) => [v[0]*k, v[1]*k, v[2]*k];
  const compareSize = (a, b) => b.score - a.score;
  function times(out, v, k) {
    out[0] = v[0]*k; out[1] = v[1]*k; out[2] = v[2]*k;
  }
  function random(seed) {
    let x = seed | 0 || 1;
    return () => {
      x ^= x << 13; x ^= x >>> 17; x ^= x << 5;
      return (x >>> 0) / 4294967296;
    };
  }

  // Thin, twisted filaments follow the same spines as the diffuse envelope.
  // Each successive detail band adds its own smaller octaves. Changing the
  // quality setting preserves the shape, extent, and position of the field.
  function buildGas(n, seed, count) {
    const rand = random(seed ^ 0x51b47ea);
    const angle = rand()*TAU, cos = Math.cos(angle), sin = Math.sin(angle);
    const gas = [], r = n.r, tint = n.tint;
    const rotate = (x, y, z) => [cos*x - sin*z, y, sin*x + cos*z];
    const scatter = () => rand() + rand() + rand() - 1.5;
    const spines = Array.from({length: 6}, (_, i) => ({
      y: .32*(rand() - .5), z: (i - 2.5)*.165,
      phase: TAU*rand(), bend: .25 + .28*rand(), shear: .32*(rand() - .5)
    }));
    for (let i = 0; i < count; i++) {
      const s = spines[i % spines.length];
      const t = 2*rand() - 1, f = t*3.8 + s.phase;
      const wisps = i >= 384, fine = i >= 1536, lane = i % 5 === 0;
      const grain = fine && (i*3)%10 < 3;
      const radius = i < 72 ? .095 : !wisps ? .043 : !fine ? .017 : grain ? .0019 : .0055;
      const width = (.7 + .62*rand()) * radius * r;
      const curl = t*12 + s.phase, spread = (grain ? .2 : .014) + 1.45*radius;
      const x = .83*t + spread*scatter();
      const y = s.y + t*s.shear + .083*Math.sin(f) + .028*Math.sin(curl)
        + spread*scatter() + (lane ? -.028 : .021);
      const z = s.z + s.bend*Math.sin(f*.62) + .05*Math.cos(curl) + spread*scatter();
      const p = rotate(x*r, y*r, z*r);
      p[0] += n.p[0]; p[1] += n.p[1]; p[2] += n.p[2];

      // Analytic tangent and two orthogonal transverse directions.
      const dy = s.shear + .3154*Math.cos(f) + .336*Math.cos(curl);
      const dz = 2.356*s.bend*Math.cos(f*.62) - .6*Math.sin(curl);
      const length = Math.hypot(.83, dy, dz), flat = Math.hypot(.83, dz);
      const stretch = width * (1.12 + rand()*(grain ? .3 : fine ? 5.8 : wisps ? 2.2 : .8));
      const a = scale(rotate(.83, dy, dz), stretch/length);
      const b = scale(rotate(-dz, 0, .83), width/flat);
      const c = scale(rotate(-.83*dy, flat*flat, -dz*dy), width*.68/(flat*length));

      // Dust cuts a dark seam beneath the lit rim. The hot knots share
      // their field's hue, with warmer reflected light on the shear line.
      const rim = Math.pow(.5 + .5*Math.sin(curl*.72 + .43), 3);
      const hot = fine && rand() < .12;
      const energy = lane ? .008 : (.18 + .55*rim + (hot ? 1.7 : 0))*(.75 + .5*rand());
      const warm = rim*(fine ? .61 : .19);
      const hue = [energy*(tint[0]**2 + warm), energy*(tint[1]**2 + .43*warm), energy*tint[2]**2];
      const alpha = (grain ? .41 : lane ? .108 : hot ? .23 : fine ? .115 : .043 + rim*.029)
        * (.88 + .12*rand()) * (1 - t*t*.78);
      gas.push({p, a, b, c, hue, alpha, stretch, width});
    }
    return gas;
  }

  // Sample the game's three brightest blast and beam lights. For beams
  // the nearest point slides continuously along the recorded segment.
  function illuminate(rgb, p, sigma, lights) {
    const {pos, col, span} = lights;
    for (let i = 0; i < 3; i++) {
      const j = i*4, radius = pos[j+3];
      if (!(radius > 0)) break;
      let x = p[0] - pos[j], y = p[1] - pos[j+1], z = p[2] - pos[j+2];
      if (span) {
        const t = clamp((span[j]*x + span[j+1]*y + span[j+2]*z)*span[j+3]);
        x -= t*span[j]; y -= t*span[j+1]; z -= t*span[j+2];
      }
      const reach = radius + sigma;
      const d2 = x*x + y*y + z*z;
      if (d2 >= reach*reach) continue;
      const k = 1 - d2/(reach*reach);
      const gain = k*k*radius/reach * (span ? 1.1 : .82);
      rgb[0] += col[i*3]*gain; rgb[1] += col[i*3+1]*gain; rgb[2] += col[i*3+2]*gain;
    }
  }

  function create() {
    // All temporary vectors are copied by splats.add into its upload buffer.
    const p = [0,0,0], a = [0,0,0], b = [0,0,0], c = [0,0,0], color = [0,0,0];
    const origin = [0,0,0];
    const dead = [], live = [], pool = [];
    let gas = [], lastField = null, lastSeed;
    function reset() {
      gas.length = pool.length = dead.length = live.length = 0;
      lastField = null;
    }

    function shade(s, sigma) {
      if (s.reducedMotion) return;
      if (s.hullLights.pos[3]) illuminate(color, p, sigma, s.hullLights);
      if (s.rayLights.pos[3]) illuminate(color, p, sigma, s.rayLights);
    }

    function emitGas(out, s, budget) {
      const n = s.starSystem?.field?.nebula;
      if (!n) return;
      const [x,y,z] = n.p, eye = s.eye;
      if (!s.sphereVis(s.FRP, x, y, z, n.r*2)) return;
      const dist = Math.hypot(x-eye[0], y-eye[1], z-eye[2]);
      const pixels = n.r*s.rtH/Math.max(1,dist);
      if (pixels < 2) return;
      if (n !== lastField || lastSeed !== s.starSystem.seed || gas.length !== budget.gas) {
        gas = buildGas(n, s.starSystem.seed, budget.gas);
        lastField = n; lastSeed = s.starSystem.seed;
      }
      const visible = clamp((pixels - 2)*.1);
      for (let i = 0; i < gas.length; i++) {
        if (out.count >= out.capacity) break;
        const g = gas[i], q = g.p;
        if (!s.sphereVis(s.FRP, q[0], q[1], q[2], 3*g.stretch)) continue;
        const dx = q[0]-eye[0], dy = q[1]-eye[1], dz = q[2]-eye[2];
        const d = Math.sqrt(dx*dx + dy*dy + dz*dz);
        // Keep ribbons transparent from within, and taper subpixel detail.
        const alpha = g.alpha * visible * clamp(d/g.stretch*.43 - .2)
          * clamp(g.width*s.rtH/Math.max(1,d)*2);
        if (alpha < .002) continue;
        p[0] = q[0]; p[1] = q[1]; p[2] = q[2];
        color[0] = g.hue[0]; color[1] = g.hue[1]; color[2] = g.hue[2];
        shade(s, g.width);
        out.add(p, g.a, g.b, g.c, color, alpha);
      }
    }

    // Keep the most prominent hulls first, independent of roster order.
    function collect(s) {
      dead.length = live.length = 0;
      let used = 0;
      for (const ship of s.ships) {
        if (!ship || ship.grace) continue;
        const age = s.now - ship.deadT;
        const size = ship.slen;
        const life = Math.min(23, 7 + Math.sqrt(size)*.55);
        if (ship.dead) {
          if (ship.destruction !== "catastrophic" || !(age >= 0 && age < life)) continue;
        } else if ((!ship.exhaust?.length && !ship.wakePort) || ship.id === s.pilotId || ship.abandoned ||
                   !s.driveVisible(ship, s.now)) continue;
        const center = ship.dead ? ship : s.driveCenter(ship, s.now);
        let {x,y,z} = center;
        // A destroyed hull's final position is retained in the roster.
        // Cull against its advected dust cloud, not the point of impact.
        if (ship.dead) {
          x += (ship.dvx || 0)*age*.55;
          y += (ship.dvy || 0)*age*.55;
          z += (ship.dvz || 0)*age*.55;
        }
        const scale = ship.dead ? 1 : ship.hullScale || 1;
        const radius = ship.dead ? (size + 30)*2.7 : size*scale*1.5;
        if (!s.sphereVis(s.FRP, x, y, z, radius)) continue;
        const dist = Math.hypot(x - s.eye[0], y - s.eye[1], z - s.eye[2]);
        const zoom = s.rtH/Math.max(1,dist);
        const score = size*scale*zoom;
        if (score < (ship.dead ? .28 : 1.45)) continue;
        const item = pool[used] || (pool[used] = {});
        used++;
        item.ship = ship; item.center = center; item.zoom = zoom;
        item.x = x; item.y = y; item.z = z;
        item.score = score; item.age = age; item.life = life;
        (ship.dead ? dead : live).push(item);
      }
      pool.length = used;
      dead.sort(compareSize); live.sort(compareSize);
    }

    function emitSmoke(out, s, budget) {
      const end = Math.min(out.capacity ?? Infinity, out.count + budget.smoke);
      for (const item of dead) {
        if (out.count >= end) break;
        const {ship, age, life, score} = item;
        const t = age/life;
        const seed = (s.starSystem?.seed || 0) ^ Math.imul(ship.id+1, 0x9e3779b1);
        const rand = random(seed);
        // Give a fighter's debris a wider spread than a capital's. The
        // bright fragments survive a wide shot even after the flash ends.
        const size = Math.min(1250, ship.slen*.65 + 17 + Math.min(65, 6/item.zoom));
        const fade = (1-t)*(1-.48*t)*clamp((score-.28)*1.4);
        const count = Math.min(budget.samples, Math.ceil(10 + score*.72));
        // Let the fast fragments coast as the heavier gas expands and cools.
        for (let i = 0; i < count && out.count < end; i++) {
          const phi = rand()*TAU, y = 2*rand()-1, flat = Math.sqrt(1-y*y);
          const dx = Math.cos(phi), dz = Math.sin(phi);
          const speed = .32 + .68*rand(), phase = rand();
          const ember = i%4 === 0 && !s.reducedMotion;
          const flight = ember ? .12 + t*2.5 : .06 + Math.sqrt(t)*.98;
          const r = size*speed*flight;
          p[0] = item.x + r*flat*dx;
          p[1] = item.y + r*y;
          p[2] = item.z + r*flat*dz;
          const hot = Math.exp(-t*(ember ? 2.9 + phase*2 : 9 + phase*14));
          const width = ember ? Math.max(size*(.0014 + phase*.002),Math.min(.37/item.zoom,size*.05))
            : size*(.016 + .114*Math.sqrt(t))*(.42 + phase);
          const length = width*(ember ? 1.5 + 4.5*clamp(score/80) : 1.45);
          a[0] = flat*dx*length; a[1] = y*length; a[2] = flat*dz*length;
          b[0] = -dz*width; b[1] = 0; b[2] = dx*width;
          c[0] = -y*dx*width; c[1] = flat*width; c[2] = -y*dz*width;
          const glow = hot*(ember ? 5.8 : 1.25*(1-phase))*(s.reducedMotion ? .36 : 1);
          color[0] = .011 + glow; color[1] = .014 + glow*hot*.55; color[2] = .022 + glow*hot*hot*.24;
          shade(s, width);
          out.add(p, a, b, c, color, fade*(ember ? .93 : .31),
            !ember && budget===quality.high && width*item.zoom>4 ? phase : undefined);
        }
      }
    }

    function emitJets(out, s, budget) {
      const end = Math.min(out.capacity ?? Infinity, out.count + budget.jets);
      // Allocate one small, resolved engine throat to each visible ship
      // before spending the rest of the budget on nearby turbulent plumes.
      for (const item of live) {
        if (out.count >= end) break;
        const {ship, center, zoom, score} = item;
        const ports = ship.exhaust;
        let port = ports?.[0] || ship.wakePort;
        if (ship.faultPort === port && ports?.length > 1) port = ports[1];
        const radius = port[3]*(ship.hullScale || 1);
        const drive = item.drive = s.driveIntensity(ship);
        const load = drive*s.outletPower(ship, port, s.now);
        const tint = item.tint = s.wakeColor(ship);
        const pose = item.pose = s.drivePose(ship, s.now, center);
        if (!(radius>0 && load>.06)) continue;
        s.writeDrivePoint(origin, 0, pose, port);
        s.liftDrivePoint(origin, 0, pose);
        const [nose, up, side] = pose.axes;
        const width = Math.max(.46/zoom,radius*.32);
        const length = width*(1.1 + 1.15*load);
        for (let k=0;k<3;k++) {
          p[k] = origin[k] - nose[k]*length*.81;
          color[k] = (.56 + 3.8*tint[k])*load;
        }
        times(a,nose,length); times(b,up,width); times(c,side,width);
        const gain = clamp((score-1.45)/3)*clamp(load+.12)*(s.reducedMotion ? .26 : .64);
        out.add(p,a,b,c,color,gain);
      }
      for (const {ship, zoom, score, pose, drive, tint} of live) {
        if (out.count >= end || score < 9) break;
        if (!ship.exhaust) continue;
        for (const port of ship.exhaust) {
          const radius = port[3]*(ship.hullScale || 1);
          const visibility = clamp(radius*zoom - .22);
          if (!visibility) continue;
          const load = drive*s.outletPower(ship, port, s.now);
          if (load < .08) continue;
          s.writeDrivePoint(origin, 0, pose, port);
          s.liftDrivePoint(origin, 0, pose);
          const [nose, up, side] = pose.axes;
          const reach = radius*(2 + load*7.5);
          const steps = s.reducedMotion ? 3 : radius*zoom > 2 ? 9 : 4;
          for (let i = 0; i < steps; i++) {
            if (out.count >= end) return;
            const f = (i+.5)/steps;
            const curl = (ship.wf || 0) + port[2] + 13*f - s.now*6;
            const sway = s.reducedMotion ? 0 : radius*f*f*.80;
            const du = Math.sin(curl)*sway, dv = Math.cos(curl)*sway;
            for (let k = 0; k < 3; k++)
              p[k] = origin[k] - nose[k]*reach*f + up[k]*du + side[k]*dv;
            const width = radius*(.44 + .62*f);
            times(a, nose, reach*.83/steps);
            times(b, up, width); times(c, side, width*.84);
            const heat = (1-f)**3;
            for (let k = 0; k < 3; k++) color[k] = load*(tint[k]*(2.26 - 1.02*f) + heat*.66);
            out.add(p, a, b, c, color, visibility*(1-f)*clamp(load)*.42);
          }
        }
      }
    }
    // Transform one Gaussian along a physical velocity or armour normal.
    // Resolve its circular cross section with a stable perpendicular pair.
    function along(x,y,z,length,width) {
      const m = Math.sqrt(x*x+y*y+z*z);
      if (m < 1e-5) { x=1; y=z=0; }
      else { x/=m; y/=m; z/=m; }
      const flat = Math.sqrt(x*x+z*z);
      const u = flat > .0001 ? x/flat : 1, v = flat > .0001 ? z/flat : 0;
      a[0]=x*length; a[1]=y*length; a[2]=z*length;
      b[0]=-v*width; b[1]=0; b[2]=u*width;
      c[0]=-y*u*width; c[1]=flat*width; c[2]=-y*v*width;
    }

    function emitImpacts(out,s,budget) {
      if (!s.flashes?.length || !s.flashPosition || !s.camBasis) return;
      const [forward,right,up] = s.camBasis();
      const end = Math.min(out.capacity ?? Infinity, out.count+budget.impacts);
      // The combat log stores future as well as past discharges. Emission
      // starts with a recorded muzzle, shield contact, breach or reactor.
      for (let i=s.flashes.length-1; i>=0 && out.count<end; i--) {
        const f=s.flashes[i], age=s.now-f.t0;
        const impact=f.c===16, shield=f.c===35, muzzle=f.c===17 || f.c===18;
        const life=impact?1.05:shield?.32:f.reactor?.5:f.c===17?.075:.2;
        if (age<0 || age>=life || (!impact && !shield && !muzzle && !f.reactor)) continue;
        const hull=s.ships[f.hull];
        if (hull && (hull.cloaked || hull.id===s.pilotId || (shield && hull.dead))) continue;
        const pos=s.flashPosition(f,s.now);
        // Match the visual exaggeration of far hulls, never moving the
        // actual contact or the projectile endpoints used for damage.
        if (hull && !hull.dead && f.local && hull.hullScale>1) {
          for (let k=0;k<3;k++) {
            const mid=k===0?hull.x:k===1?hull.y:hull.z;
            pos[k]=mid+(pos[k]-mid)*hull.hullScale;
          }
        }
        const dist=Math.hypot(pos[0]-s.eye[0],pos[1]-s.eye[1],pos[2]-s.eye[2]);
        const px=dist/s.rtH;
        if (px<.005 || px>230 || !s.sphereVis(s.FRP,...pos,Math.max(25,f.size))) continue;
        const t=age/life, power=clamp(f.size/px*4);
        const burst=(1-t)**2 * (impact?Math.exp(-age*8):1) * power;
        const ink=shield||f.reactor?whiteBlue:impact?copper:s.RACE_DEFS?.[hull?.race]?.beam || tungsten;
        const radius=Math.min(px*2.1,Math.max(px*.66,f.size*.086));
        if (burst>.015) {
          for (let k=0;k<3;k++) {
            p[k]=pos[k];
            color[k]=.82+ink[k]*(f.reactor?7:4.8);
          }
          times(a,right,radius*1.18); times(b,up,radius*.86); times(c,forward,radius*.8);
          out.add(p,a,b,c,color,.91*burst);
          if (out.count<end && (f.c!==17 || f.size>8)) {
            // A short optical flare only at the instant of ignition.
            times(a,right,radius*(f.reactor?8:4.2)); times(b,up,radius*.24);
            times(c,forward,radius*.24);
            out.add(p,a,b,c,color,.39*burst);
          }
        }
        if (!impact || !hull || hull.dead || t>.99 || power<.12) continue;
        // Small flecks spill out from a real strike. Recompute at render
        // time so the hull can roll beneath the strike in a slow replay.
        const dx=pos[0]-hull.x, dy=pos[1]-hull.y, dz=pos[2]-hull.z;
        const d=Math.hypot(dx,dy,dz) || 1;
        const rand=random(Math.imul(hull.id+1,0x7545a781) ^ Math.floor(f.t0*1000));
        const particles=budget===quality.high && f.size>px ? 6 : 3;
        for (let n=0;n<particles && out.count<end;n++) {
          const x=dx/d+rand()-.5, y=dy/d+rand()-.5, z=dz/d+rand()-.5;
          const ash=n%3===0;
          const travel=(ash?12:44)*(1+rand())*age;
          p[0]=pos[0]+x*travel; p[1]=pos[1]+y*travel; p[2]=pos[2]+z*travel;
          const w=ash?f.size*(.18+.75*t):Math.max(.16,Math.min(px*.36,1.3));
          along(x,y,z,w*(ash?1.8:3.2),w);
          const heat=ash?.22*(1-t)**3:3.8*(1-t);
          color[0]=.024+heat; color[1]=.026+.39*heat; color[2]=.037+.072*heat;
          if (ash) shade(s,w);
          out.add(p,a,b,c,color,(ash?.24:.85)*power*(1-t));
        }
      }
    }

    // Subpixel bolts get a luminous tip along the actual motion vector.
    // At close range the existing weapon shaders already resolve the cores.
    function emitRounds(out,s,budget) {
      const end=Math.min(out.capacity ?? Infinity,out.count+budget.bolts);
      for (const rounds of [s.missiles,s.plasmas,s.tracers]) {
        if (!rounds?.length) continue;
        const missile=rounds===s.missiles, tracer=rounds===s.tracers;
        for (const shot of rounds) {
          if (out.count>=end) return;
          const age=s.now-shot.t0;
          if (shot.pending || shot.dead || shot.launch || age<0 || age>=(shot.life || 8)) continue;
          const {x,y,z,vx,vy,vz}=shot;
          if (!s.sphereVis(s.FRP,x,y,z,24)) continue;
          const px=Math.hypot(x-s.eye[0],y-s.eye[1],z-s.eye[2])/s.rtH;
          const width=shot.width || (tracer?1:3);
          if (px<width*.5 || px>150) continue;
          const gain=clamp(2-width/px)*clamp(width*26/px)*clamp(age*38);
          const kinetic=tracer && !shot.energy;
          const tint=missile?copper:kinetic?tungsten:shot.col || s.RACE_DEFS?.[shot.race]?.beam || whiteBlue;
          const sigma=px*(missile?.68:kinetic?.43:.56);
          const speed=Math.sqrt(vx*vx+vy*vy+vz*vz);
          if (!(speed>0)) continue;
          const length=sigma*(missile?2.5:1.7);
          const lag=missile?(width+length)/speed:0;
          p[0]=x-vx*lag; p[1]=y-vy*lag; p[2]=z-vz*lag;
          along(vx,vy,vz,length,sigma);
          for (let k=0;k<3;k++) color[k]=.5+3.1*tint[k];
          out.add(p,a,b,c,color,gain*(kinetic?.41:.72));
        }
      }
    }
    function emit(out, s) {
      const start = out.count;
      const budget = quality[s.qualityTier] || quality.high;
      emitGas(out, s, budget);
      if (out.count < (out.capacity ?? Infinity)) {
        collect(s);
        emitSmoke(out, s, budget);
        emitJets(out, s, budget);
        if (!s.reducedMotion) {
          emitImpacts(out,s,budget);
          emitRounds(out,s,budget);
        }
      }
      return out.count - start;
    }
    return {emit, reset};
  }
  root.TributeBattleFX = {create};
})(window);
