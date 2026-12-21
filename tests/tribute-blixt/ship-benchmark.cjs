// Start node tribute-server.mjs in the repo root, then run
// CHROMIUM_PATH=/usr/bin/chromium node tests/tribute-blixt/ship-benchmark.cjs
// Requires Playwright. Defaults to reproducible SwiftShader software GL.
// Use NATIVE_GL=1 to request the browser's default renderer and check the
// printed renderer. SAMPLES controls iterations. Optional CAPTURE_DIR.
// SAMPLES=0 skips timing and reports silhouette comparisons alone.
//
// Isolate the two distant hull passes. No combat simulation, culling, clouds,
// postprocess, GUI or VSync. Each draw includes posing, uploads and submission.
// A pixel read then forces completion. That wall time is NOT a GPU timer or
// a prediction of game FPS. The empty pass measures synchronization overhead.
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const path = require('node:path');
const fs = require('node:fs');

async function main() {
  const samples = Number(process.env.SAMPLES || 7);
  if (!Number.isInteger(samples) || samples < 0) throw Error('Invalid SAMPLES');
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: process.env.NATIVE_GL ? [] : ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
  });
  try {
    const page = await browser.newPage({viewport:{width:1280,height:720}});
    page.on('pageerror', error => console.error(error.message));
    const url = new URL('armada-war-tribute-blixt.html',process.env.TRIBUTE_URL || 'http://127.0.0.1:3000/');
    await page.route(/^https?:/, route => new URL(route.request().url()).origin === url.origin
      ? route.continue() : route.abort());
    await page.addInitScript(() => {
      const raf = window.requestAnimationFrame.bind(window);
      window.requestAnimationFrame = fn => fn.name === 'frame' ? 0 : raf(fn);
    });
    await page.goto(url.href + '?bench=1&cosmos=0&post=0&sound=off', {waitUntil:'domcontentloaded'});
    const info = await page.evaluate(setup);
    console.log(JSON.stringify({...info, samples}));
    const runs = [
      {fleet:'mixed', n:1024, pixels:12, levels:[8,16,32]},
      {fleet:'mixed', n:512, pixels:24, levels:[8,32,64]},
      {fleet:'mixed', n:256, pixels:36, levels:[32,128]},
      {fleet:'lattice', n:1024, pixels:12, levels:[8,32]},
      {fleet:'yard', n:1024, pixels:12, levels:[8,32]}
    ];
    for (const run of runs) {
      const {rows, images} = await page.evaluate(cfg => window.measureHulls(cfg),
        {...run, samples, capture:!!process.env.CAPTURE_DIR});
      console.log(JSON.stringify({...run, rows}));
      for (const [mode, data] of Object.entries(images)) {
        const filename = [run.fleet,run.n,mode].join('-') + '.png';
        fs.writeFileSync(path.join(process.env.CAPTURE_DIR, filename), Buffer.from(data,'base64'));
      }
    }
  } finally { await browser.close(); }
}

// Everything below runs in the real page, using its unmodified GL programs.
async function setup() {
  const width = 1280, height = 720;
  // First three distinct normal classes per side from muster(race,42,10).
  // Both fleets are rigid. The Yard has denser meshes than the Lattice.
  const jobs = [[0,1401782681,2],[0,125012741,0],[0,1011065403,0],
    [2,40915520,2],[2,1256293858,0],[2,2113121113,0]]
    .map(([f,seed,band],id) => ({id,f,seed,band,hulls:0}));
  ensureWorkers();
  const records = await new Promise((resolve,reject) => {
    const out = [], worker = workers[0];
    worker.onerror = e => reject(Error(e.message));
    worker.onmessage = e => {
      out.push(...e.data.out);
      if (!e.data.more) resolve(out);
    };
    worker.postMessage({kind:'batch',genId:1,jobs});
  });
  workers.forEach(w => w.terminate());

  // Fit genuine 3D ellipsoids to the same hull surfaces. Use deterministic
  // area-proportional triangle samples, split on the widest dimension and
  // factor the local covariance. Fitting, like initial mesh upload, is untimed.
  // These are inexpensive opaque-colour proxies, without view-dependent lights,
  // mesh self-occlusion, texture, skinning, damage effects or depth writes.
  function fit({v,i}, length, seed) {
    const random = mulberry32(seed), areas = [];
    let total = 0;
    const point = k => Array.from(v.subarray(i[k]*3, i[k]*3+3));
    for (let k = 0; k < i.length; k+=3) {
      const p = point(k);
      total += V.len(V.cross(V.sub(point(k+1),p), V.sub(point(k+2),p)));
      areas.push(total);
    }
    const points = [];
    for (let j = 0, tri = 0; j < 4096; j++) {
      const t = (j+random()) * total / 4096;
      while (areas[tri] < t) tri++;
      const k = tri*3, a = point(k), b = point(k+1), c = point(k+2);
      points.push(V.lerp(a, V.lerp(b,c,random()), Math.sqrt(random())));
    }
    const levels = {};
    function split(group, n) {
      const center = V.mul(group.reduce(V.add,[0,0,0]), 1/group.length);
      const floor = (length*.004)**2;
      const C = (a,b) => group.reduce((s,p) => s+(p[a]-center[a])*(p[b]-center[b]),0)/group.length;
      const variance = [C(0,0),C(1,1),C(2,2)];
      if (n >= 8) {
        const a = Math.sqrt(variance[0]+floor), b=C(1,0)/a, c=C(2,0)/a;
        const d = Math.sqrt(variance[1]+floor-b*b), e=(C(2,1)-b*c)/d;
        const f = Math.sqrt(variance[2]+floor-c*c-e*e);
        (levels[n] ||= []).push([center,[a,b,c],[0,d,e],[0,0,f]]);
      }
      if (n < 128) {
        const axis = variance.indexOf(Math.max(...variance));
        group.sort((a,b) => a[axis]-b[axis]);
        split(group.slice(0,group.length/2),n*2);
        split(group.slice(group.length/2),n*2);
      }
    }
    split(points,1);
    return levels;
  }
  const models = records.map(({id,meta,seed,low}) => {
    const s = {id,meta,seed,race:jobs[id].f,slen:meta.length};
    registerDistantHull(s,low);
    s.finish = hullFinish(s);
    s.linear = s.finish.color.map(v => v**2.2);
    s.levels = fit(low,s.slen,seed);
    return s;
  });
  if (new Set(models.map(s=>s.farHull)).size!==jobs.length) throw Error('Expected distinct hulls');
  const far = distantShips(), batch = TributeSplats.create(gl);
  const eye = [0,0,0], forward = [0,0,-1], focal = 1/Math.tan(.44);
  const vp = new Float32Array([focal*height/width,0,0,0, 0,focal,0,0, 0,0,-1,-1, 0,0,-1.2,0]);
  Object.assign(cam,{ex:0,ey:0,ez:0,yaw:-Math.PI/2,pitch:0});
  gl.bindFramebuffer(gl.FRAMEBUFFER, gl.createFramebuffer());
  for (const [slot, format] of [[gl.COLOR_ATTACHMENT0, gl.RGBA8],[gl.DEPTH_ATTACHMENT,gl.DEPTH_COMPONENT24]]) {
    gl.bindRenderbuffer(gl.RENDERBUFFER, gl.createRenderbuffer());
    gl.renderbufferStorage(gl.RENDERBUFFER, format, width, height);
    gl.framebufferRenderbuffer(gl.FRAMEBUFFER,slot,gl.RENDERBUFFER,gl.getParameter(gl.RENDERBUFFER_BINDING));
  }
  if (gl.checkFramebufferStatus(gl.FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE) throw Error('Incomplete FBO');
  gl.viewport(0,0,width,height);
  gl.enable(gl.DEPTH_TEST);
  gl.depthMask(true);
  gl.disable(gl.CULL_FACE);
  gl.disable(gl.BLEND);
  gl.clearColor(0,0,0,0);
  const read = new Uint8Array(4);
  const clear = () => gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
  const sync = () => gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,read);
  const round = v => +v.toFixed(3);
  function median(a) {
    a.sort((a,b)=>a-b);
    return round((a[Math.floor(a.length/2)]+a[Math.floor((a.length-1)/2)])/2);
  }
  function rotate(out, axes, p, scale) {
    for (let k=0;k<3;k++) out[k] = (p[0]*axes[0][k]+p[1]*axes[1][k]+p[2]*axes[2][k])*scale;
  }

  window.measureHulls = ({fleet,n,pixels,levels,samples,capture}) => {
    const choices = models.filter(s => fleet==='mixed' || s.race===(fleet==='yard'?0:2));
    const rng = mulberry32(3427), cols = Math.ceil(Math.sqrt(n*width/height)), rows = Math.ceil(n/cols);
    // Same moving, all-visible grid for every pass. Normalise apparent length
    // to control screen coverage and select a real distant level per ship.
    const formation = Array.from({length:n},(_,id)=>{
      const model = choices[id % choices.length], depth = 900+rng()*600;
      const unit = 2*depth/(height*focal);
      return {...model,id,base:(width*((id%cols+.5)/cols-.5))*unit,
        y:height*(.5-(Math.floor(id/cols)+.5)/rows)*unit,z:-depth,
        slen:pixels*unit, yaw0:rng()*.8-.4,roll:rng()*1.2-.6,pitch:rng()*.6-.3};
    });
    const p=[], x=[], y=[], z=[];
    function render(mode, t) {
      if (mode==='empty') return;
      if (mode==='mesh') {
        far.count=0;
        for (const pass of far.batches) for (const b of pass) b.members.length=0;
        for (const s of formation) queueDistantHull(s,far,pixels,false);
        drawDistantShips(vp,t);
      } else {
        batch.begin();
        for (const s of formation) {
          const axes = hullAxes(s,xPose(s,t)), center = driveCenter(s,t);
          const scale = s.slen/s.farHull.length;
          for (const g of s.levels[mode]) {
            rotate(p,axes,g[0],scale); rotate(x,axes,g[1],scale);
            rotate(y,axes,g[2],scale); rotate(z,axes,g[3],scale);
            p[0]+=center.x; p[1]+=center.y; p[2]+=center.z;
            batch.add(p,x,y,z,s.linear,.995);
          }
        }
        if (batch.draw(vp,eye,forward,vp)!==mode*n) throw Error('Splat count mismatch');
      }
    }
    const modes = ['empty','mesh',...levels], stats = new Map(), images={};
    const pose = tick => {
      for (const s of formation) {
        s.yaw = s.yaw0 + tick*.012;
        s.x = s.base + .05*s.slen*Math.sin(tick*.1+s.id);
      }
    };
    // Validate actual framebuffer occupancy. Soft IoU = alpha intersection
    // over union against the mesh reference. Measures silhouette loss only.
    pose(0);
    let reference, comparison;
    for (const mode of modes) {
      clear(); render(mode,40);
      const data = new Uint8Array(width*height*4);
      gl.readPixels(0,0,width,height,gl.RGBA,gl.UNSIGNED_BYTE,data);
      if (mode==='mesh') reference=data;
      let covered=0,inter=0,union=0;
      for (let i=3;i<data.length;i+=4) {
        const a = data[i], b = reference ? reference[i] : 0;
        covered+=a; inter+=Math.min(a,b); union+=Math.max(a,b);
      }
      if (mode!=='empty' && !covered) throw Error('Empty hull pass');
      const groups = far.batches[0].filter(b=>b.members.length);
      const triangles = groups.reduce((v,b) => v+b.members.length*b.mesh.indices/3,0);
      const info = mode==='empty' ? {} : mode==='mesh' ?
        {triangles, draws:groups.length, uploadBytes:64*n} :
        {splats:mode*n, draws:1, uploadBytes:68*mode*n};
      stats.set(mode,{mode,...info,alphaPixels:Math.round(covered/255),
        silhouetteIoU:union ? round(inter/union) : null, cpu:[],wall:[]});
      if (capture && mode!=='empty') {
        // Draw a crop directly from the framebuffer, on black. Nearest-neighbour
        // zoom keeps the comparison faithful to individual rendered pixels.
        const crop=document.createElement('canvas');
        crop.width=Math.round(width*6/cols);
        crop.height=Math.floor(height/rows);
        const slotHeight=crop.height*4+12;
        if (!comparison) {
          comparison=document.createElement('canvas');
          comparison.width=184+crop.width*4;comparison.height=70+slotHeight*(levels.length+1);
          const ctx=comparison.getContext('2d');
          ctx.fillStyle='#090d14';ctx.fillRect(0,0,comparison.width,comparison.height);
          ctx.font='600 22px sans-serif';ctx.fillStyle='#f1f4fc';
          ctx.fillText(n+' ships   /   '+pixels+' px hull length   /   4× detail',28,42);
        }
        const y=70+slotHeight*(modes.indexOf(mode)-1), ctx=comparison.getContext('2d');
        ctx.fillStyle='#d5dfea';ctx.font='600 18px sans-serif';
        ctx.fillText(mode==='mesh'?'Mesh':mode+' splats',28,y+slotHeight/2);
        for (let j=0;j<crop.height;j++) {
          const row=new Uint8ClampedArray(data.buffer,4*width*(height-1-j),crop.width*4).slice();
          for(let i=3;i<row.length;i+=4) row[i]=255;
          crop.getContext('2d').putImageData(new ImageData(row,crop.width,1),0,j);
        }
        ctx.imageSmoothingEnabled=false;
        ctx.drawImage(crop,156,y,crop.width*4,crop.height*4);
      }
    }
    if (comparison) images.comparison=comparison.toDataURL().split(',')[1];
    // Rotate order within every round. Drain the queue after every sample.
    for (let tick=samples ? -2 : 0;tick<samples;tick++) {
      pose(tick);
      for (let k=0;k<modes.length;k++) {
        const mode=modes[(k+tick+modes.length)%modes.length];
        const start=performance.now();
        clear();
        render(mode,40+tick/60);
        const submitted=performance.now();
        sync();
        const end=performance.now();
        const err=gl.getError();
        if (err) throw Error('WebGL error '+err);
        if (tick>=0) {
          stats.get(mode).cpu.push(submitted-start);
          stats.get(mode).wall.push(end-start);
        }
      }
    }
    return {images,rows:Array.from(stats.values(),({cpu,wall,...s})=>!samples ? s : ({
      ...s,cpuMedianMs:median(cpu),wallMedianMs:median(wall),
      wallP90Ms:round(wall[Math.floor(.9*wall.length)])
    }))};
  };
  const dbg=gl.getExtension('WEBGL_debug_renderer_info');
  return {renderer:gl.getParameter(dbg?dbg.UNMASKED_RENDERER_WEBGL:gl.RENDERER),
    platform:navigator.userAgent,width,height,
    templates:models.map(s=>({klass:s.meta.klass,mid:s.farHull.indices/3,far:s.farHull.farIndices/3}))};
}

main().catch(error => {console.error(error);process.exitCode=1;});
