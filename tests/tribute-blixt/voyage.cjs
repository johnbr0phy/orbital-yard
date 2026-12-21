// Run node tribute-server.mjs, then node tests/tribute-blixt/voyage.cjs.
// Step the real render loop explicitly for reproducible flights on software GL.
const {chromium}=require("playwright");
const assert=require("node:assert/strict");
const base=process.env.TRIBUTE_URL||"http://127.0.0.1:3000/";
const captures=process.env.CAPTURE_DIR;
(async()=>{
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH,
    args:["--enable-unsafe-swiftshader","--use-angle=swiftshader"]});
  const errors=[];
  try {
    const p=await browser.newPage({viewport:{width:1280,height:800}});
    p.setDefaultTimeout(60000);
    p.on("console",m=>{
      if(m.type()==="error"&&!m.text().includes("Failed to load resource")){
        console.error(m.text());errors.push(m.text());
      }
    });
    p.on("pageerror",e=>{console.error(e);errors.push(e.message)});
    p.on("response",r=>{if(r.status()>=400) errors.push(r.status()+" "+r.url())});
    await p.route("https://fonts.**",r=>r.abort());
    await p.addInitScript(()=>{
      const request=requestAnimationFrame.bind(window);
      window.requestAnimationFrame=fn=>fn.name==="frame"?(window.tick=fn,0):request(fn);
    });
    const shot=async name=>{if(captures)await p.screenshot({path:captures+"/"+name+".png"})};
    const click=async id=>p.locator("#"+id).click();
    await p.goto(new URL("armada-war-tribute-blixt.html?quality=low&sound=off",base).href,
      {waitUntil:"domcontentloaded"});
    await shot("title");
    await click("menuAtlas");
    assert.equal(await p.locator("#worldGrid button").count(),28);
    await shot("atlas");
    await p.setViewportSize({width:390,height:844});
    await shot("mobile-atlas");
    assert.ok(await p.evaluate(()=>{
      const grid=document.getElementById("worldGrid");
      return grid.scrollHeight>grid.clientHeight && [...grid.children].every(b=>{
        const last=b.lastElementChild.getBoundingClientRect(),parent=b.getBoundingClientRect();
        return last.bottom<=parent.bottom+1;
      });
    }),"Homeworld names should fit within their buttons");
    await click("atlasClose");
    await shot("mobile-title");
    await click("menuAtlas");
    await p.locator('#worldGrid button[value="6"]').click();
    await click("atlasLaunch");
    await p.waitForFunction("voyage.flight.active");
    assert.deepEqual(await p.evaluate(()=>[COSMOS.site,sideRace[1]]),[6,6]);
    const frame=async (name,seek=null)=>{
      const data=await p.evaluate(progress=>{
        if(progress!==null)voyage.flight.seek(progress);
        lastT=100;tick(100016);
        return {world:COSMOS.near.name,alt:Math.round(COSMOS.debug().nearAlt),
          glError:gl.getError(),count:voyage.instances,broken:COSMOS.debug().broken,mode:watchMode};
      },seek);
      console.log(name,data);
      assert.equal(data.glError,0);assert.equal(data.broken,false);
      await shot(name);
      return data;
    };
    assert.ok((await frame("launch",0)).count>0);
    await click("flightMenu");await shot("mobile-menu");
    assert.match(await p.locator("#voyageWorld").innerText(),/Yavin 4/i);
    await click("flightClose");
    await p.setViewportSize({width:720,height:420});
    // The resize handler can clear a manually stepped frame after it renders.
    await p.waitForFunction(()=>cvs.style.width==="720px"&&cvs.style.height==="420px");
    await frame("clouds",.35);
    await frame("orbit",.62);
    await click("flightMenu");
    const sectors=await p.locator("#sector option").allTextContents();
    assert.ok(sectors.length>=20);
    await p.locator("#sector").selectOption({index:sectors.length-1});
    await click("goSector");
    await frame("sector-trip");
    assert.ok((await p.locator("#altPhase").textContent()).includes(sectors.at(-1)));
    await p.evaluate(()=>{
      const target=voyage.course.sector;
      for(let i=0;i<135 && voyage.course;i++) {
        voyage.update(.1);COSMOS.update(110+i*.1,.1);voyage.aim();voyage.clearance();
        if(COSMOS.debug().nearAlt<0)throw Error("underground during sector transfer");
      }
      const delta=V.sub(target.pos,[cam.ex,cam.ey,cam.ez]);
      if(voyage.course||V.len(delta)>target.span*7000||V.dot(camBasis()[0],V.norm(delta))<.999)
        throw Error("sector arrival failed");
    });
    assert.equal((await frame("sector-arrival")).mode,"free");
    assert.ok((await p.locator("#altPhase").textContent()).includes(sectors.at(-1)));
    assert.ok(await p.evaluate(()=>voyage.fronts.drawn>0));
    await click("flightMenu");
    await p.locator("#sector").selectOption({index:0});
    await click("goSector");
    await frame("sector-return");
    await click("takeStick");
    assert.equal(await p.evaluate(()=>voyage.course),null);
    await click("flightMenu");
    await click("browseWorlds");
    await p.locator('#worldGrid button[value="10"]').click();
    await click("warp");
    await p.evaluate(()=>{for(let i=0;i<94;i++){
      voyage.update(.1);COSMOS.update(120+i*.1,.1);voyage.aim();voyage.clearance();
      if(COSMOS.debug().nearAlt<0)throw Error("underground during transit");
    }});
    assert.equal((await frame("earth")).world,"Earth");
    assert.equal(await p.evaluate(()=>COSMOS.site),6);
    await click("flightMenu");
    assert.ok(await p.locator("#fronts").isHidden());
    await click("descend");
    assert.ok((await frame("descent",.97)).alt<1500);
    await click("takeStick");
    await click("flightMenu");
    await p.locator("#studio summary").click();await click("place");
    await p.waitForFunction("voyage.room.edits.length===1");
    await frame("edit");
    await click("undo");
    await p.waitForFunction("voyage.room.edits.length===0");
    await click("splatsEnabled");
    assert.equal((await frame("basic")).count,0);
    await click("splatsEnabled");
    await click("return");
    assert.equal((await frame("battle")).mode,"action");
    await click("flightMenu");await click("flightHome");await click("menuCurate");
    await click("pickBack");
    assert.ok(await p.locator("#menuLaunch").isVisible());
    assert.deepEqual(errors,[]);
    console.log("Voyage passed");
  } finally {await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
