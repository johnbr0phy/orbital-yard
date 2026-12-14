// Local site running at 127.0.0.1:3000. Bake the selector from the live models
// so visiting the roster only builds a single pilot on slower devices.
const {chromium}=require('playwright');
const fs=require('node:fs'),path=require('node:path');
(async()=>{
  const executablePath=process.env.CHROMIUM_PATH||(fs.existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined);
  const browser=await chromium.launch({executablePath,args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({reducedMotion:'reduce'});
    await page.goto('http://127.0.0.1:3000/tribute-new-crew.html');
    const data=await page.evaluate(()=>{
      const atlas=document.createElement('canvas'),c=document.createElement('canvas');
      const tile=document.createElement('canvas'),pilots=document.querySelectorAll('.pilot');
      if(pilots.length!==26)throw Error('Missing fleet portraits');
      atlas.width=4*260;atlas.height=Math.ceil(pilots.length/4)*150;
      const ctx=atlas.getContext('2d');
      ctx.imageSmoothingQuality='high';
      if(!window.PilotCanopy||!window.PilotFace||!window.PilotXeno||!c.getContext('webgl2'))throw Error('Check the pilot models and WebGL support');
      for(let i=0;i<pilots.length;i++){
        ArmadaCrew.draw(tile,ArmadaCrew.profile(Number(pilots[i].dataset.seed),i),{turn:.14,hull:1,speed:278},4);
        ctx.drawImage(tile,i%4*260,Math.floor(i/4)*150,260,150);
      }
      return atlas.toDataURL('image/webp',.91);
    });
    if(!data.startsWith('data:image/webp;'))throw Error('Expected a WebP atlas');
    fs.writeFileSync(path.join(__dirname,'../assets/tribute/roster.webp'),Buffer.from(data.split(',')[1],'base64'));
  }finally{await browser.close();}
})().catch(err=>{console.error(err);process.exitCode=1;});
