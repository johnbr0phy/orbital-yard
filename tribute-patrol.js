/* Orbital patrols. These six designs share a 100-unit keel, with the drive
   bell at -50 X and the bow at +50 X. All dimensions below are local.
   Static geometry stays on the GPU. Only visible poses stream per frame. */
window.TributePatrol = (() => {
  "use strict";
  const HULL=0, PLATE=1, KEEL=2, STRIPE=3, LAMP=4, WINDOWS=5, GLASS=6, JET=7, METAL=8, BAY=9, WING=10;
  const vertex = `#version 300 es
  layout(location=0) in vec4 vertex;
  layout(location=1) in vec4 pose;
  layout(location=2) in vec3 forward;
  layout(location=3) in vec3 up;
  layout(location=4) in vec3 right;
  uniform mat4 vp;
  out vec3 local, position, eye;
  flat out float paint;
  void main() {
    local=vertex.xyz;
    paint=vertex.w;
    position=mat3(forward,up,right)*local;
    eye=-(pose.xyz+position*pose.w*.01);
    gl_Position=vp*vec4(-eye,1.);
  }`;
  const fragment = `#version 300 es
  precision highp float;
  in vec3 local,position,eye;
  flat in float paint;
  uniform vec3 sun,sunColor;
  uniform float fleet,detail;
  out vec4 color;
  float hash(vec2 v){
    vec3 q=fract(v.xyx*vec3(.1031,.1030,.0973));q+=dot(q,q.yzx+33.33);
    return fract((q.x+q.y)*q.z);
  }
  void main(){
    bool ivory=fleet>.5;
    vec3 ion=ivory?vec3(.10,1.64,3.8):vec3(4.4,.075,.024);
    vec3 hull=ivory?vec3(.77,.83,.88):vec3(.12,.148,.184);
    vec3 panel=ivory?vec3(.27,.36,.46):vec3(.045,.062,.092);
    vec3 base=hull;
    if(paint==1.)base=panel;
    if(paint==2.||paint==9.)base=vec3(.012,.019,.035);
    float span=abs(local.z);
    bool bands=paint==10. && ((span>32. && span<37.) || (span>38. && span<39.2));
    if(paint==3. || bands)base=ivory?vec3(.018,.052,.15):vec3(.49,.021,.008);
    if(paint==6.)base=ivory?vec3(.013,.106,.22):vec3(.125,.008,.004);
    if(paint==8.)base=vec3(.22,.255,.29);
    vec3 v=normalize(eye);
    vec3 n=normalize(cross(dFdx(position),dFdy(position)));
    if(dot(n,v)<0.)n=-n;
    vec2 uv=vec2(local.x+.13*abs(local.z),abs(local.z)+local.y*.71);
    if(detail>1.5 && paint!=6.){
      // Vary plate finish across a staggered lattice. Fade the etched edges
      // with their projected pixel width before they can sparkle at distance.
      vec2 p=uv*vec2(.15,.37);
      p.x+=floor(p.y)*.39;
      vec2 d=abs(fract(p+.5)-.5)/max(fwidth(p),vec2(.0001));
      float fade=1.-smoothstep(.11,.64,length(fwidth(p)));
      float seam=1.-smoothstep(.08,.68,min(d.x,d.y));
      base*=1.+fade*(.23*hash(floor(p))-.11-.53*seam);
    }
    float key=max(dot(n,sun),0.),rim=pow(max(0.,1.-abs(dot(n,v))),3.);
    float spec=pow(max(dot(n,normalize(v+sun)),0.),paint==6.?110.:43.);
    vec3 fill=vec3(.135,.185,.30)*(.9+.42*n.y);
    vec3 rgb=base*(fill+1.12*key*sunColor)+sunColor*spec*(paint==6.?2.5:.54);
    rgb+=rim*(vec3(.095,.14,.24)+key*sunColor*.41);
    if(paint==6.){
      float reflection=pow(max(0.,1.-abs(local.x*.17-.75+span*.24)),4.);
      rgb+=ion*(.016+.20*rim)+vec3(.4,.65,1.)*(.15*reflection+.35*spec);
    }
    if(paint==4.)rgb=ion;
    if(paint==7.)rgb=ion*1.48+vec3(.39,.24,.12);
    if(paint==5.||paint==9.){
      float p=local.x*(paint==9.?.53:1.09);
      float windowLight=step(.47,fract(p))*step(.24,hash(vec2(floor(p),floor(local.y))));
      float windows=mix(windowLight,.32,smoothstep(.23,.92,fwidth(p)));
      if(paint==5.)rgb=base*.055+mix(ion,vec3(2.1,1.56,.91),.24)*windows;
      else rgb=rgb*.38+ion*.24*windows;
    }
    color=vec4(pow(max(rgb,vec3(0.)),vec3(1./2.2)),1.);
  }`;

  // Indexed plates, spars and tapered eight-sided fuselage sections. A
  // coarse cut retains the outer silhouette and omits individual fittings.
  function model(side, type, lod) {
    const fine=lod===2, tiny=lod===0, vertices=[], indices=[], cache=new Map();
    function vertex(p,m) {
      const key=p.join(',')+':'+m;
      if (!cache.has(key)) {
        cache.set(key,vertices.length/4);
        vertices.push(...p,m);
      }
      return cache.get(key);
    }
    function loft(rows,paint) {
      const rings=rows.map(row=>row.map(p=>vertex(p,paint)));
      for (let j=1;j<rings.length;j++) {
        const a=rings[j-1], b=rings[j];
        for(let k=0;k<a.length;k++){
          const n=(k+1)%a.length;
          indices.push(a[k],a[n],b[k],b[k],a[n],b[n]);
        }
      }
      for (const cap of [rings[0],rings.at(-1)]) {
        for(let k=2;k<cap.length;k++)indices.push(cap[0],cap[k-1],cap[k]);
      }
    }
    const cut=fine ? [[-.67,1],[.67,1],[1,.44],[1,-.44],[.67,-1],[-.67,-1],[-1,-.44],[-1,.44]]
      : [[-1,1],[1,1],[1,-1],[-1,-1]];
    function body(z,rows,m=HULL) {
      if(tiny && rows.length>3)rows=[rows[0],rows[rows.length>>1],rows.at(-1)];
      loft(rows.map(([x,y,w,h])=>cut.map(([i,j])=>[x,y+h*j,z+w*i])),m);
    }
    function box(x,y,z,a,b,c,m) {
      loft([x-a,x+a].map(t=>[[t,y-b,z-c],[t,y+b,z-c],[t,y+b,z+c],[t,y-b,z+c]]),m);
    }
    function wing(s,rows,m=HULL) {
      loft(rows.map(([z,y,a,b,h])=>[[a,y-h,z*s],[a,y+h,z*s],[b,y+h*.32,z*s],[b,y-h*.4,z*s]]),m);
    }
    function drive(x,y,z,r) {
      if(fine){
        body(z,[[x+.5,y,r*.86,r*.86],[x+2,y,r,r],[x+8,y,r*.85,r*.85]],KEEL);
        body(z,[[x+2,y,r*1.03,r*1.03],[x+3,y,r*1.03,r*1.03]],METAL);
        body(z,[[x,y,r*.7,r*.7],[x+.7,y,r*.74,r*.74]],JET);
      } else if(!tiny) box(x+.8,y,z,.8,r*.75,r*.75,JET);
    }
    function bridge(x,y,z,w) {
      body(z,[[x-7,y,w*.72,2],[x+2,y+.4,w,2.5],[x+6,y,w*.83,1.7]],PLATE);
      if(!fine)return;
      body(z,[[x-4,y+2,w*.8,.58],[x+5,y+2,w*.95,.58],[x+6,y+2,w*.84,.32]],WINDOWS);
      box(x+.6,y+3,z,4.6,.55,w*.93,HULL);
      for(const sign of [-1,1]) {
        box(x-4,y+5,z+w*.52*sign,.31,3.6,.3,METAL);
        box(x-4,y+8.65,z+w*.52*sign,.36,.27,.36,LAMP);
      }
    }
    const both=[-1,1];
    if (!side && type===0) {
      // Barb. A hooked leading edge and downturned wing claws.
      body(0,[[-46,0,8,6],[-16,1,14,9],[11,0,9,7],[50,-2,.8,.6]]);
      for (const s of both) {
        wing(s,[[6,0,-36,26,5],[31,2,-45,-2,2.2],[48,-6,-42,-27,1.3]],WING);
        if(tiny)continue;
        body(s*42,[[-44,-5,2.4,2.1],[-23,-5,2.1,1.7],[3,-8,.3,.4]],PLATE);
        wing(s,[[8,4,-43,-7,1.8],[14,19,-42,-31,.64]],PLATE);
        if(!fine)continue;
        wing(s,[[15,4,-33,15,2],[26,3,-39,3,.9]],PLATE);
        wing(s,[[21,4.85,-32,8,1.3],[24,4.55,-34,5,1.32]],STRIPE);
        box(-24,-4,s*42,8,.46,2.2,LAMP);
        body(10*s,[[-39,1,3,5],[-16,2,5,8],[18,0,2,3]],PLATE);
        for(let j=0;j<5;j++)box(-33+j*3,8.2,s*10,1,.8,2,METAL);
      }
      if(!tiny)body(0,[[-6,6,5,2],[3,8,5,5],[21,4,2,1]],GLASS);
      drive(-50,0,0,7);
    } else if (!side && type===1) {
      // Rake. Armoured split bow with a visible gap between the two rails.
      body(0,[[-46,0,8,5],[-26,0,12,7],[4,0,7,4],[13,0,3,2]],PLATE);
      for (const s of both) {
        body(s*7,[[-28,0,7,6],[-4,.5,5,5],[32,0,3.8,3],[50,-2,.9,.62]]);
        if(tiny)continue;
        wing(s,[[8,-1,-34,5,3],[25,1,-43,-28,1.2]],PLATE);
        body(15*s,[[-41,0,4,3],[-22,0,6,5],[-9,0,2,2]],STRIPE);
        drive(-45,0,s*15,3.6);
        box(15,.8,s*3.2,16,.55,.5,LAMP);
        if(!fine)continue;
        box(14,4.1,s*7,11,.54,2,PLATE);
        box(15,4.7,s*7,7,.28,.27,LAMP);
        for(let j=0;j<6;j++)box(-30+j*4,2.3,s*12,1.4,3.6,1.8,j===4?STRIPE:METAL);
        box(-21,1.1,s*20,5,.51,.6,WINDOWS);
        box(-9,5.6,s*4,4,1.2,1.7,KEEL);
        box(-2,6,s*4,5,.46,.47,METAL);
      }
      if(!tiny)bridge(-21,7,0,4);
      drive(-50,0,0,5.7);
    } else if(!side) {
      // Bastion. Tiered command pyramid and deep, slotted hangar sponsons.
      body(0,[[-44,0,14,6],[-25,0,20,9],[5,0,16,8],[39,0,9,7],[50,1,5,3]]);
      body(0,[[-37,7,10,3],[-26,9,8,6],[-12,9,5,2]],PLATE);
      for(const s of both){
        body(s*17,[[-40,0,7,7],[-17,0,8,7],[18,0,5,4],[32,1,1,1]],PLATE);
        if(tiny)continue;
        box(-15,0,24.8*s,19,3,.3,BAY);
        for(const k of both) box(-15,3.5*k,25*s,20,.61,.64,HULL);
        drive(-47,0,16*s,5.9);
        drive(-49,0,8*s,4.3);
        body(10*s,[[-19,7,6,2],[3,7,5,3],[34,4,2,2]],HULL);
        if(!fine)continue;
        for(let j=0;j<8;j++) {
          box(-33+j*5,0,s*25.4,.48,4,.7,METAL);
          box(-30+j*5,6.35,s*18,1.9,1.3,4,j===2?STRIPE:HULL);
          box(-30+j*5,7.72,s*19,1.4,.12,.38,WINDOWS);
        }
        for(let j=0;j<5;j++){
          const x=4+j*6;
          box(x,9-j*.41,s*7,2.3,1.8,2.8,PLATE);
          box(x+1.9,10-j*.41,s*7,2.8,.37,.85,METAL);
        }
        box(-17,3.4,s*25.75,14,.18,.19,LAMP);
        box(-15,10,s*8.5,9,.34,.6,WINDOWS);
        box(-31,-8,s*9,7,2,4,KEEL);
      }
      if(!tiny)bridge(-28,15,0,6);
      if(fine)body(0,[[-12,8,4,3],[27,7,4,2],[43,4,2,1]],STRIPE);
      drive(-50,0,0,5.4);
    } else if(type===0) {
      // Petrel. A cranked gull wing, nacelles and a blue bubble canopy.
      body(0,[[-46,0,5,5],[-18,1,9,8],[9,0,10,7],[38,-1,6,4],[50,-1,2,1.3]]);
      for(const s of both){
        wing(s,[[5,0,-24,18,3.6],[21,-5,-35,9,2.2],[45,5,-26,-8,1],[49,12,-29,-21,.6]],WING);
        body(18*s,[[-41,-2,5,4],[-17,-2,7,6],[11,-2,4,4],[26,-2,2,1]],tiny?PLATE:STRIPE);
        if(tiny)continue;
        drive(-45,-2,18*s,4);
        wing(s,[[15,.1,-39,-14,1.2],[17,16,-42,-35,.63]],HULL);
        if(!fine)continue;
        body(18*s,[[-38,1,3,2],[-16,2,5,3],[15,.7,3,1]],HULL);
        box(-10,4.8,18*s,9,.5,1.4,LAMP);
        body(45*s,[[-26,5,1.8,1.6],[-7,5,2,2],[8,5,.5,.4]],PLATE);
        box(-14,7,45*s,5,.33,.62,LAMP);
        wing(s,[[6,-.9,10,31,1.7],[18,-1.7,9,16,.5]],HULL);
      }
      if(!tiny)body(0,[[-8,6,6,1],[4,8,6,6],[19,7,5,4],[30,3,3,1]],GLASS);
      drive(-50,0,0,4.6);
    } else if(type===1) {
      // Meridian. A luminous segmented drive collar surrounds a thin spine.
      body(0,[[-46,0,6,5],[-29,0,8,6],[4,0,4,4],[27,1,9,6],[50,1,3,2]]);
      const segments=fine?24:tiny?8:12;
      function arc(i){
        const a=i*Math.PI*2/segments, c=Math.cos(a),s=Math.sin(a);
        return [[-25,15],[-24,19],[-18,19],[-17,15]].map(([x,r])=>[x,c*r,s*r]);
      }
      for(let j=0;j<segments;j++)loft([arc(j),arc(j+1)],j%6===0?STRIPE:j%6===1?LAMP:HULL);
      for(const s of both) {
        wing(s,[[3,0,-30,11,2],[20,0,-30,-12,1.5]],PLATE);
        body(19*s,[[-38,0,2,2],[-22,0,4,4],[8,0,1.3,1.5]],STRIPE);
        if(tiny)continue;
        drive(-40,0,19*s,2);
        box(24,2,7.8*s,9,.64,.48,WINDOWS);
        if(!fine)continue;
        for(let j=0;j<4;j++)box(-12+j*5,3.75,s*2,1.9,1,1.2,METAL);
        box(-19,4,19*s,6,.31,.4,LAMP);
        body(s*6,[[9,1,2,2],[24,3,3,2],[42,2,1,1]],PLATE);
      }
      if(!tiny)bridge(23,6.7,0,4);
      drive(-50,0,0,5);
    } else {
      // Catamaran carrier. Two launch lanes flank a raised axial citadel.
      body(0,[[-46,0,7,4],[-20,0,11,7],[17,1,8,6],[50,2,3,2]]);
      for(const s of both) {
        wing(s,[[4,-1,-34,32,3.5],[19,-2,-37,23,3]],PLATE);
        body(19*s,[[-42,0,6,3],[-25,0,8,5],[25,0,8,5],[43,0,5,3]]);
        if(tiny)continue;
        box(-1,5.2,19*s,36,.84,5.7,STRIPE);
        box(-1,0,27*s,23,1.3,.32,WINDOWS);
        for(const k of both)box(-1,6.21,19*s+k*5.4,35,.28,.22,LAMP);
        drive(-46,0,s*19,4.1);
        if(!fine)continue;
        for(let j=0;j<14;j++) {
          box(-33+j*5,6.22,19*s,1.32,.24,.31,HULL);
          box(-33+j*5,2.67,s*26.1,1.9,.86,1,PLATE);
        }
        for(let j=0;j<4;j++)box(14+j*4,7-j*.5,s*6,1.7,1.3,1.4,j===0?STRIPE:HULL);
        box(-8,6,s*7,10,.35,1,WINDOWS);
      }
      if(!tiny) {
        body(0,[[-29,6,6,1],[-13,8,5,5],[9,7,3,2]],STRIPE);
        bridge(-14,13,0,4.6);
      }
      drive(-50,0,0,5);
    }
    return {vertices:new Float32Array(vertices),indices:new Uint16Array(indices)};
  }

  const MAX=1200, STRIDE=13;
  function create(gl,compile) {
    const program=compile(vertex,fragment), vao=gl.createVertexArray();
    const points=gl.createBuffer(), triangles=gl.createBuffer(), stream=gl.createBuffer();
    const u={};
    for(const key of ["vp","sun","sunColor","fleet","detail"])u[key]=gl.getUniformLocation(program,key);
    const groups=[], vertices=[], indices=[];
    for(let fleet=0;fleet<2;fleet++)for(let type=0;type<3;type++)for(let lod=0;lod<3;lod++){
      const mesh=model(fleet,type,lod),base=vertices.length/4;
      groups.push({fleet,lod,start:indices.length*2,size:mesh.indices.length,members:[]});
      for(const i of mesh.indices) indices.push(base+i);
      vertices.push(...mesh.vertices);
    }
    const oldVao=gl.getParameter(gl.VERTEX_ARRAY_BINDING), oldBuffer=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER,points);
    gl.bufferData(gl.ARRAY_BUFFER,new Float32Array(vertices),gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0,4,gl.FLOAT,false,16,0);
    gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER,triangles);
    gl.bufferData(gl.ELEMENT_ARRAY_BUFFER,new Uint16Array(indices),gl.STATIC_DRAW);
    for(let k=1;k<=4;k++){
      gl.enableVertexAttribArray(k);
      gl.vertexAttribDivisor(k,1);
    }
    gl.bindVertexArray(oldVao);
    gl.bindBuffer(gl.ARRAY_BUFFER,oldBuffer);

    const poses=new Float64Array(MAX*STRIDE), upload=new Float32Array(MAX*STRIDE);
    const classes=new Uint8Array(MAX);
    let count=0;
    function add(side,type,position,forward,up,right,length) {
      if(count===MAX || !(length>0))return false;
      const i=count*STRIDE;
      classes[count++]=side*9+type*3;
      poses.set(position,i);
      poses[i+3]=length;
      poses.set(forward,i+4);poses.set(up,i+7);poses.set(right,i+10);
      return true;
    }
    function draw(view) {
      if(!count)return 0;
      const m=view.vp,e=view.eye;
      const sx=Math.hypot(m[0],m[4],m[8]),sy=Math.hypot(m[1],m[5],m[9]);
      const px=gl.getParameter(gl.VIEWPORT)[3]*sy*.5;
      const xEdge=Math.hypot(1,sx),yEdge=Math.hypot(1,sy);
      for(const g of groups)g.members.length=0;
      let visible=0;
      for(let i=0;i<count;i++){
        const j=i*STRIDE, x=poses[j]-e[0], y=poses[j+1]-e[1], z=poses[j+2]-e[2];
        const depth=x*m[3]+y*m[7]+z*m[11], length=poses[j+3], radius=.76*length;
        if(depth < -radius || Math.abs(x*m[0]+y*m[4]+z*m[8])>depth+radius*xEdge ||
          Math.abs(x*m[1]+y*m[5]+z*m[9])>depth+radius*yEdge)continue;
        const extent=px*length/Math.max(.1,depth);
        if (extent < .5) continue;
        const lod=extent<22?0:extent<78?1:2;
        groups[classes[i]+lod].members.push(j);
        visible++;
      }
      if(!visible)return 0;
      // Subtract the eye before quantising positions for the GPU. One
      // contiguous instance upload covers every model and level of detail.
      let cursor=0;
      for(const g of groups) {
        g.offset=cursor*4;
        for(const i of g.members){
          upload[cursor++]=poses[i]-e[0];
          upload[cursor++]=poses[i+1]-e[1];
          upload[cursor++]=poses[i+2]-e[2];
          for(let j=3;j<STRIDE;j++) upload[cursor++]=poses[i+j];
        }
      }
      const prev=gl.getParameter(gl.CURRENT_PROGRAM),v=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      const b=gl.getParameter(gl.ARRAY_BUFFER_BINDING),depth=gl.isEnabled(gl.DEPTH_TEST);
      const cull=gl.isEnabled(gl.CULL_FACE),blend=gl.isEnabled(gl.BLEND),mask=gl.getParameter(gl.DEPTH_WRITEMASK);
      gl.useProgram(program);gl.bindVertexArray(vao);
      gl.enable(gl.DEPTH_TEST);gl.depthMask(true);gl.disable(gl.CULL_FACE);gl.disable(gl.BLEND);
      gl.uniformMatrix4fv(u.vp,false,m);
      gl.uniform3fv(u.sun,view.system?.sunDir || [.43,.8,.42]);
      gl.uniform3fv(u.sunColor,view.system?.sunCol || [1,.92,.82]);
      gl.bindBuffer(gl.ARRAY_BUFFER,stream);
      gl.bufferData(gl.ARRAY_BUFFER,upload,gl.STREAM_DRAW,0,cursor);
      for(const g of groups) {
        if(!g.members.length) continue;
        gl.uniform1f(u.fleet,g.fleet);gl.uniform1f(u.detail,g.lod);
        gl.vertexAttribPointer(1,4,gl.FLOAT,false,STRIDE*4,g.offset);
        for(let i=0;i<3;i++)gl.vertexAttribPointer(i+2,3,gl.FLOAT,false,STRIDE*4,g.offset+16+i*12);
        gl.drawElementsInstanced(gl.TRIANGLES,g.size,gl.UNSIGNED_SHORT,g.start,g.members.length);
      }
      gl.bindVertexArray(v);gl.bindBuffer(gl.ARRAY_BUFFER,b);gl.useProgram(prev);
      if(cull)gl.enable(gl.CULL_FACE);
      if(blend)gl.enable(gl.BLEND);
      if(!depth)gl.disable(gl.DEPTH_TEST);
      gl.depthMask(mask);
      return visible;
    }
    return {begin(){count=0;},add,draw,dispose(){
      gl.deleteVertexArray(vao);gl.deleteProgram(program);
      gl.deleteBuffer(points);gl.deleteBuffer(triangles);gl.deleteBuffer(stream);
    }};
  }
  return {create};
})();
