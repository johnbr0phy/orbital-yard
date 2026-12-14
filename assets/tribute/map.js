// A tactical projection of the current fight. Read-only and only drawn while open.
(function(root){
  const ready=s=>!!(s&&s.arr&&s.vao&&!s.dead&&!s.reliefPending&&!s.cloaked);
  function project(ships,objective,flags,width,height){
    const live=ships.filter(ready);
    let left=-2400,right=2400,top=-1350,bottom=1350;
    function include(x,z,r=0){
      left=Math.min(left,x-r);right=Math.max(right,x+r);
      top=Math.min(top,z-r);bottom=Math.max(bottom,z+r);
    }
    for(const s of live)include(s.x,s.z);
    const p=objective.point;
    if(p)include(p[0],p[2],objective.kind==="STATION"?2600:400);
    const scale=Math.min((width-62)/(right-left),(height-62)/(bottom-top));
    const cx=(width-scale*(left+right))/2,cy=(height-scale*(top+bottom))/2;
    const dots=live.map(s=>({id:s.id,side:s.side,x:cx+s.x*scale,y:cy+s.z*scale,
      big:s.slen>=180||s.hulls>0,convoy:!!s.convoy,flag:flags[s.side]===s.id}));
    const point=p?{x:cx+p[0]*scale,y:cy+p[2]*scale}:null;
    return {dots,point,cx,cy,scale};
  }
  // Keep a finger-sized hit radius across pixel densities and prefer a marked
  // ship when its escort is almost exactly on top of it.
  function pick(dots,x,y,pixels){
    let id=null,best=Infinity;
    for(const d of dots){
      const offset=Math.hypot(d.x-x,d.y-y)/pixels;
      if(offset>22)continue;
      const score=offset-(d.convoy||d.flag?5:0);
      if(score<best){id=d.id;best=score;}
    }
    return id;
  }
  function draw(canvas,ships,o,flags,colors,selected){
    const w=canvas.width,h=canvas.height,ctx=canvas.getContext("2d");
    if(!ctx)return [];
    const {dots,point,cx,cy,scale}=project(ships,o,flags,w,h);
    ctx.clearRect(0,0,w,h);
    ctx.save();
    function circle(x,y,r,stroke,fill){
      ctx.beginPath();ctx.arc(x,y,r,0,2*Math.PI);
      if(fill){ctx.fillStyle=fill;ctx.fill();}
      if(stroke){ctx.strokeStyle=stroke;ctx.stroke();}
    }
    const gold="#ffd38a",ink="#061322";
    ctx.lineWidth=1;
    const step=Math.pow(2,Math.ceil(Math.log2(44/scale)))*scale;
    ctx.strokeStyle="#96c8f025";ctx.beginPath();
    for(let x=cx%step;x<w;x+=step){ctx.moveTo(x,0);ctx.lineTo(x,h);}
    for(let y=cy%step;y<h;y+=step){ctx.moveTo(0,y);ctx.lineTo(w,y);}
    ctx.stroke();
    ctx.font="600 23px system-ui";ctx.textAlign="center";
    if(point){
      const {x,y}=point;
      ctx.lineWidth=2;ctx.setLineDash([8,7]);
      if(o.kind==="STATION"){
        const color=o.holder>=0?colors[o.holder]:gold;
        circle(x,y,2600*scale,color,"#eed08d10");
      }else{
        ctx.strokeStyle="#efc584a8";ctx.beginPath();
        for(const d of dots)if(d.convoy){ctx.moveTo(d.x,d.y);ctx.lineTo(x,y);}
        ctx.stroke();
      }
      ctx.setLineDash([]);
    }
    // Draw small groups in batches. Paint markers last so a fleet can't bury its objective.
    const radius=dots.length>300?5:dots.length>100?6:8;
    for(const side of [0,1]){
      ctx.fillStyle=colors[side];ctx.beginPath();
      for(const d of dots)if(d.side===side){
        const {x,y}=d,r=d.big?radius+3:radius;
        ctx.moveTo(x,y-r);
        if(side){ctx.lineTo(x+r,y);ctx.lineTo(x,y+r);ctx.lineTo(x-r,y);}
        else{ctx.lineTo(x+r,y+r*.8);ctx.lineTo(x-r,y+r*.8);}
        ctx.closePath();
      }
      ctx.fill();
    }
    ctx.lineWidth=3;
    for(const d of dots){
      if(d.convoy){ctx.strokeStyle=gold;ctx.strokeRect(d.x-13,d.y-13,26,26);}
      if(d.flag){
        circle(d.x,d.y,16,colors[d.side],ink);
        ctx.fillStyle="white";ctx.fillText(d.side?"◆":"▲",d.x,d.y+8);
      }
    }
    if(point){
      const {x,y}=point;
      circle(x,y,13,gold,ink);circle(x,y,5,null,gold);
      const title=o.kind==="STATION"?"STATION":"JUMP",ty=y<48?y+40:y-22,tx=Math.min(w-55,Math.max(55,x));
      ctx.lineWidth=7;ctx.strokeStyle=ink;ctx.fillStyle=gold;
      ctx.strokeText(title,tx,ty);ctx.fillText(title,tx,ty);
    }
    // A tracked ship may be directly under a cluster or near the jump point.
    const tracked=selected==null?null:dots.find(d=>d.id===selected);
    if(tracked){
      ctx.lineWidth=6;circle(tracked.x,tracked.y,23,ink);
      ctx.lineWidth=3;circle(tracked.x,tracked.y,23,"white");
    }
    if(!dots.length){ctx.fillStyle="#bed0e2";ctx.fillText("Waiting for ships to arrive",w/2,h-24);}
    ctx.restore();return dots;
  }
  const api={ready,project,pick,draw};
  if(typeof module!=="undefined"&&module.exports)module.exports=api;
  else root.FleetPlot=api;
})(globalThis);
