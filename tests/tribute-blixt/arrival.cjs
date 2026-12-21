// Compare actual drawn hull counts at fixed points along a fresh launch.
// Requires a local tribute-server.mjs and Playwright, as in voyage.cjs.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const base=process.env.TRIBUTE_URL||"http://127.0.0.1:3000/";
const captures=process.env.CAPTURE_DIR;
const phone=!!process.env.PHONE;
const home=process.env.HOMEWORLD||"6";
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
  try {
    const p=await browser.newPage({viewport:phone?{width:390,height:844}:{width:1024,height:576},hasTouch:phone});
    const errors=[];
    p.setDefaultTimeout(150000);
    p.on("pageerror",e=>{console.error(e);errors.push(e.message)});
    p.on("console",m=>{if(m.type()==="error"&&!m.text().includes("Failed to load resource"))errors.push(m.text())});
    await p.route("https://fonts.**",r=>r.abort());
    await p.addInitScript(()=>{
      const request=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==="frame"?(window.tick=fn,0):request(fn);
    });
    const began=Date.now();
    const url=new URL("armada-war-tribute-blixt.html?quality="+(phone?"low":"high")+"&sound=off&perf=1&home="+home,base);
    await p.goto(url.href,{waitUntil:"domcontentloaded"});
    await p.waitForFunction("typeof voyage!=='undefined' && voyage?.flight.active");
    await p.addStyleTag({content:"#perfOverlay{display:none!important}"});
    const mission=await p.evaluate(()=>({size:currentDeal.size,total:ships.length,seconds:voyage.flight.duration}));
    console.log({mission,loadMs:Date.now()-began});
    const samples=[];
    for(const time of [.1,1.7,4.37,6,7.5,8.6,9.7,10.9,12,14,17,19,20.9]){
      if(time>mission.seconds)continue;
      const frame=await p.evaluate(time=>{
        const t=performance.now();
        while(battleTime+1/60<time){
          capturePrevious();
          battleTime+=1/30;
          simStep(battleTime,1/30);
        }
        const simMs=Math.round(performance.now()-t);
        voyage.flight.seek(time/voyage.flight.duration);
        lastT=100;tick(100001);
        const {near,middle,far}=perf.lod;
        const bySide=[0,0],m=mat(frameVP);
        for(const s of ships){
          if(!s.vao||s.dead||s.delay>battleTime-warT0||s.cloakAmt>=.98)continue;
          const {x,y,z}=driveCenter(s,battleTime);
          const at=i=>m[i]*x+m[4+i]*y+m[8+i]*z+m[12+i];
          if(Math.max(Math.abs(at(0)),Math.abs(at(1)))<at(3))bySide[s.side]++;
        }
        return {time,simMs,drawn:near+middle+far,bySide,tracers:tracers.length,beams:beams.length,
          otherFronts:voyage.fronts.visible,patrol:voyage.fronts.drawn,altitude:Math.round(COSMOS.debug().nearAlt),splats:voyage.instances,glError:gl.getError()};
      },time);
      console.log(JSON.stringify(frame));samples.push(frame);
      assert.equal(frame.glError,0);
      if(captures)await p.screenshot({path:captures+"/launch-"+home+"-"+time+".png"});
    }
    assert.deepEqual(errors,[]);
    assert.ok(samples.some(f=>f.otherFronts>=2&&f.patrol>=20),"Several fronts visible at once");
    assert.ok(samples.every(f=>f.splats>0),"The effect pass should run throughout launch");
    assert.equal(mission.size,phone?150:250);
    if(home==="6")assert.ok(samples.some(f=>f.drawn>=(phone?90:200)&&Math.min(...f.bySide)>=20&&f.tracers>60),
      "Both fighting fleets should fill the orbital arrival");
    assert.equal(await p.evaluate(()=>{lastT=100;tick(100150);tick(100170);return watchMode}),"action");
  }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
