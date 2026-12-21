#!/usr/bin/env node
/* Regenerate the destination picker icons with the actual globe shaders.
   node scripts/blixt-worlds.cjs (Playwright and Chromium, no network). */
const { chromium } = require(process.env.PLAYWRIGHT_PATH || 'playwright');
const { writeFileSync, existsSync } = require('node:fs');
const path = require('node:path');
const root = path.resolve(__dirname, '..');

async function render() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
    args: ['--enable-unsafe-swiftshader']
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({path:path.join(root, 'armada-universe-new.js')});
    // Expose just the featured system to the sky pass. Adjacent moons and
    // background stars would otherwise become part of the transparent tile.
    await page.evaluate(() => {
      const galaxy = ArmadaUniverse.galaxy();
      window.worlds = galaxy.systems;
      window.frame = {systems:[]};
      window.ArmadaUniverse = {...ArmadaUniverse, galaxy:()=>window.frame};
    });
    await page.addScriptTag({path:path.join(root, 'armada-cosmos-new.js')});
    const source = await page.evaluate(() => {
      const tile = 192, cols = 7, rows = 4, size = tile*2;
      const atlas = document.createElement('canvas'), globe = document.createElement('canvas');
      atlas.width=cols*tile; atlas.height=rows*tile;
      globe.width=globe.height=size;
      const context=atlas.getContext('2d');
      context.imageSmoothingQuality='high';
      context.filter='brightness(115%) saturate(118%)';
      const gl=globe.getContext('webgl2',{alpha:true,antialias:true,preserveDrawingBuffer:true});
      if (!gl || window.worlds.length!==cols*rows) throw Error('Check WebGL 2 support and atlas dimensions');
      function compile(vs,fs) {
        const p=gl.createProgram();
        for(const [kind,code] of [[gl.VERTEX_SHADER,vs],[gl.FRAGMENT_SHADER,fs]]) {
          const sh=gl.createShader(kind);
          gl.shaderSource(sh,code);
          gl.compileShader(sh);
          if(!gl.getShaderParameter(sh,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(sh));
          gl.attachShader(p,sh);
          gl.deleteShader(sh);
        }
        gl.linkProgram(p);
        if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
        return p;
      }
      const {norm,add,mul,cross}=ArmadaUniverse.v;
      const cam={}, state=()=>({rtH:size,rtW:size,quality:'high'});
      let basis=[];
      ArmadaCosmos.init({gl,cam,cvs:globe,compile,state,camBasis:()=>basis,battleOnly:true});
      const focal=1/Math.tan(.44), distance=Math.hypot(1,focal/.82);
      for(const s of window.worlds) {
        window.frame.systems[0]={...s,extras:[]};
        // Keep three quarters of each disk sunlit and the light high left.
        const [e,n]=ArmadaUniverse.tangent(s.sunDir);
        const theta=2.39996*s.i;
        const side=add(mul(e,Math.sin(theta)),mul(n,Math.cos(theta)));
        const axis=norm(add(mul(s.sunDir,.5),mul(side,Math.sqrt(.75))));
        const f=mul(axis,-1), r0=norm(cross(f,s.sunDir)), t0=cross(r0,f);
        const r=add(mul(r0,.8),mul(t0,-.6)), t=cross(r,f);
        basis=[f,r,t];
        [cam.ex,cam.ey,cam.ez]=add(s.planet,mul(axis,distance*s.R));
        const vp=new Float32Array([0,1,2].flatMap(i=>[r[i]*focal,t[i]*focal,f[i],f[i]]).concat([0,0,-1.2,0]));
        gl.clear(gl.COLOR_BUFFER_BIT|gl.DEPTH_BUFFER_BIT);
        ArmadaCosmos.drawOpaque(vp,0);
        ArmadaCosmos.drawTransparent(vp);
        const info=ArmadaCosmos.debug();
        if(info.broken || info.homeworldDraws!==s.i+1 || gl.getError())throw Error('Could not draw '+s.name);
        context.drawImage(globe,s.i%cols*tile,Math.floor(s.i/cols)*tile,tile,tile);
      }
      return atlas.toDataURL('image/webp',.94);
    });
    if(!source.startsWith('data:image/webp;base64,'))throw Error('WebP encoding unavailable');
    const atlas=Buffer.from(source.split(',')[1],'base64');
    writeFileSync(path.join(root,'assets/tribute/blixt-worlds.webp'),atlas);
    console.log('Rendered 28 homeworlds in',atlas.length,'bytes');
  } finally {
    await browser.close();
  }
}
render().catch(error=>{console.error(error);process.exitCode=1;});
