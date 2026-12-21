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
    uniform vec3 sun,sunColor,flashDir,skyUp;
    uniform float flash,air;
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
      float horizon=dot(skyUp,n);
      vec3 sky=mix(vec3(.035,.06,.11),vec3(.31,.42,.59),.5+.5*horizon);
      vec3 key=mix(sunColor,sunColor*vec3(1.3,.69,.37),air);
      vec3 rgb=base*(mix(vec3(.08,.11,.16),sky,air)+key*(1.32*light))
        +key*(.52*spec+pow(edge,3.)*(.18+light*.8));
      // Lightning illuminates the side facing the active channel, with a
      // cooler diffuse bounce from the cloud deck on the opposite side.
      rgb+=flash*vec3(.45,.72,1.15)*(base*(.33+2.*max(dot(n,flashDir),0.))
        +1.3*pow(max(0.,dot(n,normalize(v+flashDir))),24.)+.39*edge*edge);
      if(max(tint.r,tint.b)>1.)rgb=tint;
      color=vec4(pow(rgb,vec3(1./2.2)),1.);
    }`;
  function geometry(enemy) {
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
    if(enemy){
      body(0,[[-5,.15,1,.6],[-3,0,2,1.4],[2,.1,1.29,.94],[7,0,.16,.15]],
        (i,j)=>i===2&&j%3===0?paint:steel,8);
    }else{
      body(0,[[-5.9,.04,.81,.52],[-4.5,.04,1.29,.84],[-2,.05,1.66,1.12],[.4,0,1.56,1],[3,0,1.19,.89],[6,-.1,.69,.47],[8,-.18,.16,.17]],
        (i,j)=>i===0?steel:j>=3&&j<=6?grey:i===2&&j%3===0?paint:ivory);
    }
    body(0,[[.4,.86,.48,.26],[1.3,.89,.76,.66],[3.1,.73,.62,.52],[4.8,.46,.31,.14]],glass);
    body(0,[[-4.2,.8,.26,.17],[-1,.97,.41,.24],[.95,.83,.35,.3]],grey);
    body(0,[[-6,.09,.64,.3],[-5.84,.09,.68,.3]],coal);
    for(const side of [-1,1]){
      // A double-taper wing with recessed spars and red recognition bands.
      function foil(rows,col) {
        loft(rows.map(([z,y,a,b,h])=>[[a,y,z*side],[a+.12,y+h,z*side],[b,y+.04,z*side],
          [b-.05,y-h*.6,z*side],[a,y-h*.6,z*side]]),col);
      }
      if(enemy){
        // Forward-swept attack wings and two broken dorsal fins.
        const z=2.15*side;
        foil([[.75,0,-4.6,3,.87],[3.8,.37,-4,.82,.54],[6.8,-.84,.2,5.6,.22],
          [7.15,-1.1,1.3,6,.16],[7.9,-1.6,4,7.3,.08]],(i,j)=>i===3?paint:j===1?steel:coal);
        foil([[2.2,.3,-4,1,.34],[3.7,2.6,-6,-3,.21],[3.9,3.25,-6.6,-4.8,.06]],i=>i===2?paint:coal);
        body(z,[[-6.26,.05,.72],[-4,.05,1.24],[-1,.05,1.1],[2.2,.05,.32]],steel,7);
        body(z,[[-6.32,.05,.54],[-6.25,.05,.56]],[4,.23,.06],8);
        continue;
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
    const prog=compile(vert,frag), vao=gl.createVertexArray(),bo=gl.createBuffer();
    const lead=geometry(false),raider=geometry(true);
    const u=name=>gl.getUniformLocation(prog,name);
    const vp=u("vp"),axes=u("axes"),offset=u("offset"),sun=u("sun"),sunColor=u("sunColor");
    const flash=u("flash"),flashDir=u("flashDir"),skyUp=u("skyUp"),air=u("air");
    const previous=gl.getParameter(gl.VERTEX_ARRAY_BINDING),buf=gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(vao);gl.bindBuffer(gl.ARRAY_BUFFER,bo);
    gl.bufferData(gl.ARRAY_BUFFER,lead.byteLength+raider.byteLength,gl.STATIC_DRAW);
    gl.bufferSubData(gl.ARRAY_BUFFER,0,lead);gl.bufferSubData(gl.ARRAY_BUFFER,lead.byteLength,raider);
    for(let k=0;k<3;k++){
      gl.enableVertexAttribArray(k);gl.vertexAttribPointer(k,3,gl.FLOAT,false,36,k*12);
    }
    gl.bindVertexArray(previous);gl.bindBuffer(gl.ARRAY_BUFFER,buf);
    function draw(batch,view,{position,forward:f,up,right,thrust,enemy=false}) {
      const {add,sub,mul,norm}=ArmadaUniverse.v;
      const prev=gl.getParameter(gl.CURRENT_PROGRAM),v=gl.getParameter(gl.VERTEX_ARRAY_BINDING);
      gl.useProgram(prog);gl.bindVertexArray(vao);
      gl.uniformMatrix4fv(vp,false,view.vp);
      gl.uniformMatrix3fv(axes,false,[...f,...up,...right]);
      gl.uniform3fv(offset,sub(position,view.eye));
      gl.uniform3fv(sun,view.system.sunDir);gl.uniform3fv(sunColor,view.system.sunCol);
      const radial=sub(view.eye,view.center);
      const atmosphere=Math.min(1,Math.max(0,1-(Math.hypot(...radial)/view.system.R-1)*32));
      gl.uniform3fv(skyUp,norm(radial));gl.uniform1f(air,atmosphere);
      gl.uniform1f(flash,view.flash||0);
      gl.uniform3fv(flashDir,view.lightning?norm(sub(view.lightning.position,position)):view.system.sunDir);
      gl.drawArrays(gl.TRIANGLES,enemy?lead.length/9:0,(enemy?raider:lead).length/9);
      gl.bindVertexArray(v);gl.useProgram(prev);
      if(!batch)return;
      for(const z of [-2.15,2.15]){
        const base=add(add(position,mul(right,z)),mul(up,.04));
        const power=thrust*(.95+.05*Math.sin(view.time*51+z));
        const jet=(x,w,l,rgb,alpha)=>batch.add(add(base,mul(f,-6.38-x)),mul(f,l),mul(up,w),mul(right,w),
          enemy?[rgb[2],rgb[1]*.39,rgb[0]*.39]:rgb,alpha);
        jet(.5,1.25,.83,[.03,.36,1.7],.37);
        jet(.6,.46,1.22,[.56,1.9,3.9],.9);
        jet(1.4+power,.34,2.1+power*2,[.13,.72,3.6],.67);
        jet(3+power*2,.55,1.1+power*3,[.16,.29,1.99],.29);
        jet(.03,1.95,.38,[.09,.38,1.9],.14+.15*power);
        jet(.15,.35,.64,[1.26,2.3,4.5],.91);
        if(enemy)continue;
        const tip=add(add(position,mul(right,Math.sign(z)*6.66)),mul(up,.6));
        const marker=z<0?[3,.072,.018]:[.08,2.4,1.8];
        batch.add(add(tip,mul(f,-6.1)),mul(f,.18),mul(up,.19),mul(right,.31),marker,.94);
        // Thin condensation at the wingtips, fading above the atmosphere.
        const vapour=atmosphere*power*power;
        if(vapour>.06 && view.quality!=="low")for(let i=0;i<6;i++){
          const w=.05+i*.033;
          const p=add(add(tip,mul(f,-7.3-i*2.7)),mul(up,-.035*i*i));
          batch.add(p,mul(f,1.48),mul(up,w),mul(right,w),[.61,.77,.99],vapour*(.29-.043*i));
        }
      }
    }
    function formation(batch,view,[f,r,v],aspect) {
      const {add,mul,cross}=ArmadaUniverse.v;
      const turn=(a,b,q)=>add(mul(a,Math.cos(q)),mul(b,Math.sin(q)));
      const ease=x=>(x=Math.min(1,Math.max(0,x)),x*x*(3-2*x));
      const portrait=ease((1-aspect)/.56),u=view.escortProgress;
      // Two pilots join from behind, then bank away ahead of the flagship.
      // A longer depth stagger keeps the three silhouettes apart on phones.
      for(const side of [-1,1]){
        const t=u-(side>0?.052:0);
        if(t<.025||t>.70)continue;
        const approach=1-ease((t-.025)/.15),split=ease((t-.52)/.18);
        const depth=88+side*10+portrait*54+split*60-approach*48+6*Math.sin(t*13);
        const span=depth*Math.min(aspect,2.1)*(.146+.41*approach+.55*split);
        const climb=depth*(.036+portrait*.105+side*.035+.026*Math.sin(t*11)+split*.25);
        const position=add(view.eye,add(mul(f,depth),add(mul(r,side*span),mul(v,climb))));
        const yaw=side*(.78*split-.19*approach-.045);
        const forward=turn(turn(f,r,yaw),v,.105+.28*split+.014*Math.cos(t*18));
        const lateral=turn(r,f,-yaw),bank=side*(.94*split-.48*approach-.13)+.12*Math.sin(t*13);
        const right=turn(lateral,cross(lateral,forward),-bank);
        draw(batch,view,{position,forward,right,up:cross(right,forward),thrust:.68+.32*Math.max(approach,split)});
      }
    }
    return {draw,formation,dispose(){gl.deleteProgram(prog);gl.deleteBuffer(bo);gl.deleteVertexArray(vao);}};
  }
  return {create};
})();
