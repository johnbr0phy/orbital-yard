/* A small, twin-boom atmospheric interceptor. Local +X points forward.
   Its geometry is purely visual, separate from the simulation's hull roster. */
window.TributeInterceptor=(()=>{
  "use strict";
  const vert=`#version 300 es
    layout(location=0) in vec3 vertex;
    layout(location=1) in vec3 normal;
    layout(location=2) in vec3 paint;
    uniform mat4 vp;
    uniform mat3 axes;
    uniform vec3 offset;
    out vec3 point,N,tint,local;
    void main(){
      local=vertex;
      point=offset+axes*vertex;
      N=axes*normal;
      tint=paint;
      gl_Position=vp*vec4(point,1.);
    }`;
  const frag=`#version 300 es
    precision highp float;
    uniform vec3 sun,sunColor;
    in vec3 point,N,tint,local;
    out vec4 color;
    void main(){
      vec3 v=normalize(-point);
      vec3 n=normalize(N);
      if(dot(v,n)<0.)n=-n;
      float light=max(dot(n,sun),0.),edge=1.-max(0.,dot(n,v));
      vec3 h=normalize(v+sun);
      // Shallow service-panel seams, with derivatives for distant pilots.
      vec2 p=vec2(local.x*.78+abs(local.z)*.21,abs(local.z)*1.32+local.y*.68);
      vec2 d=abs(fract(p+.5)-.5)/max(fwidth(p),vec2(.0001));
      float seams=(1.-smoothstep(.05,.52,min(d.x,d.y)))*(1.-smoothstep(.2,.8,length(fwidth(p))));
      float spec=pow(max(dot(n,h),0.),54.);
      vec3 base=tint*(1.-.42*seams);
      vec3 rgb=base*(vec3(.17,.22,.29)+sunColor*(1.32*light))
        +sunColor*(.52*spec+pow(edge,3.)*(.13+light*.8));
      if(tint.b>1.)rgb=tint;
      color=vec4(pow(rgb,vec3(1./2.2)),1.);
    }`;
  function geometry() {
    const {cross,sub,norm}=ArmadaUniverse.v, buffer=[];
    const ivory=[.71,.69,.61],grey=[.32,.37,.4],steel=[.11,.14,.17],coal=[.036,.046,.059],
      paint=[.76,.075,.028],glass=[.014,.107,.174],ion=[.32,1.9,4.1];
    const tri=(a,b,c,k)=>{
      const n=norm(cross(sub(b,a),sub(c,a)));
      for(const p of [a,b,c])buffer.push(...p,...n,...k);
    };
    function loft(rings,col) {
      for(let i=1;i<rings.length;i++) {
        const a=rings[i-1],b=rings[i];
        for(let j=0;j<a.length;j++){
          const k=(j+1)%a.length,c=typeof col==="function"?col(i,j):col;
          tri(a[j],a[k],b[k],c);tri(a[j],b[k],b[j],c);
        }
      }
      for(const face of [rings[0],rings.at(-1)])for(let j=2;j<face.length;j++)
        tri(face[0],face[j-1],face[j],typeof col==="function"?col(0,j):col);
    }
    function body(z,sections,col,sides=10) {
      loft(sections.map(([x,y,w,h=w])=>Array.from({length:sides},(_,i)=>{
        const a=(i+.5)*2*Math.PI/sides;return [x,y+h*Math.cos(a),z+w*Math.sin(a)];
      })),col);
    }
    body(0,[[-5.9,.04,.81,.52],[-4.5,.04,1.29,.84],[-2,.05,1.66,1.12],[.4,0,1.56,1],[3,0,1.19,.89],[6,-.1,.69,.47],[8,-.18,.16,.17]],
      (i,j)=>i===0?steel:j>=3&&j<=6?grey:i===2&&j%3===0?paint:ivory);
    body(0,[[.4,.86,.48,.26],[1.3,.89,.76,.66],[3.1,.73,.62,.52],[4.8,.46,.31,.14]],glass);
    body(0,[[-4.2,.8,.26,.17],[-1,.97,.41,.24],[.95,.83,.35,.3]],grey);
    body(0,[[-6,.09,.64,.3],[-5.84,.09,.68,.3]],coal);
    for(const side of [-1,1]){
      // A double-taper wing with recessed spars and red recognition bands.
      function foil(rows,col) {
        loft(rows.map(([z,y,a,b,h])=>[[a,y,z*side],[a+.12,y+h,z*side],[b,y+.04,z*side],
          [b-.05,y-h*.6,z*side],[a,y-h*.6,z*side]]),col);
      }
      foil([[.9,0,-4,4,.55],[2.7,.08,-5.3,1.4,.36],[4.45,.27,-5.25,-.8,.2],
        [5,.31,-5.32,-1.56,.16],[6.7,.6,-5.8,-3.83,.08]],(i,j)=>j===0?coal:i===3?paint:i===2?grey:ivory);
      foil([[2.48,.43,-5.6,.6,.23],[3.43,2.31,-5.95,-3.7,.09],[3.53,2.51,-5.99,-4.13,.05]],
        i=>i===2?paint:grey);
      const z=side*2.15;
      body(z,[[-6.22,.04,.68],[-5.64,.04,.91],[-4.35,.04,1.02],[-1.5,.04,1.06],[1.1,.1,.88],[2.86,.04,.48]],
        (i,j)=>i<2?coal:i===2?steel:i===3&&j%4===0?paint:i===4?ivory:grey,14);
      for(let i=0;i<4;i++){
        const x=-5.68+.26*i,r=.94+.025*i;
        body(z,[[x,.04,r],[x+.09,.04,r]],i===3?ivory:grey,14);
      }
      body(z,[[-6.3,.04,.53],[-6.23,.04,.56]],ion,16);
      body(side*6.66,[[-6,.6,.13],[-3.62,.6,.18],[-1,.6,.054]],steel);
      body(side*6.66,[[-6.04,.60,.09],[-5.98,.60,.09]],ion);
    }
    return new Float32Array(buffer);
  }
  function create(gl,compile) {
    const prog=compile(vert,frag), vao=gl.createVertexArray(),bo=gl.createBuffer(),mesh=geometry();
    const u=name=>gl.getUniformLocation(prog,name);
    const vp=u("vp"),axes=u("axes"),offset=u("offset"),sun=u("sun"),sunColor=u("sunColor");
    const previous=gl.getParameter(gl.VERTEX_ARRAY_BINDING),buf=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,bo);
    gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
    for(let k=0;k<3;k++){
      gl.enableVertexAttribArray(k);gl.vertexAttribPointer(k,3,gl.FLOAT,false,36,k*12);
    }
    gl.bindVertexArray(previous);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    function draw(batch,view,{position,forward:f,up,right,thrust}) {
      const {add,sub,mul}=ArmadaUniverse.v;
      const prev=gl.getParameter(gl.CURRENT_PROGRAM),v=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      gl.useProgram(prog);gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(vp,false,view.vp);
      gl.uniformMatrix3fv(axes,false,[...f,...up,...right]);
      gl.uniform3fv(offset,sub(position,view.eye));
      gl.uniform3fv(sun,view.system.sunDir);gl.uniform3fv(sunColor,view.system.sunCol);
      gl.drawArrays(gl.TRIANGLES,0,mesh.length/9);
      gl.bindVertexArray(v);gl.useProgram(prev);
      if(!batch)return;
      for(const z of [-2.15,2.15]){
        const base=add(add(position,mul(right,z)),mul(up,.04));
        const power=thrust*(.95+.05*Math.sin(view.time*51+z));
        const jet=(x,w,l,rgb,alpha)=>batch.add(add(base,mul(f,-6.38-x)),mul(f,l),mul(up,w),mul(right,w),rgb,alpha);
        jet(.5,1.25,.83,[.03,.36,1.7],.37);
        jet(.6,.46,1.22,[.56,1.9,3.9],.9);
        jet(1.4+power,.34,2.1+power*2,[.13,.72,3.6],.67);
        jet(3+power*2,.55,1.1+power*3,[.16,.29,1.99],.29);
      }
    }
    return {draw,dispose(){gl.deleteProgram(prog);gl.deleteBuffer(bo);gl.deleteVertexArray(vao);}};
  }
  return {create};
})();
