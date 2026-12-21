/* Near-world cumulus. March only the visible part of the curved cloud shell.
   A separate, resolution-limited pass keeps the cost independent of hull count
   and lets the crisp terrain and cockpit depth-test against the cloud base. */
window.TributeClouds = (() => {
  'use strict';
  const {sub, mul, dot, norm, cross, len} = window.ArmadaUniverse.v;
  const HEIGHT = .0055;
  const vertex = `#version 300 es
  out vec2 uv;
  void main(){
    uv = vec2((gl_VertexID<<1)&2, gl_VertexID&2);
    gl_Position = vec4(uv*2.-1.,0.,1.);
  }`;
  const shared = `#version 300 es
  precision highp float;
  in vec2 uv;
  out vec4 frag;
  uniform mat3 rays;
  uniform vec3 eye;
  uniform float height;
  const float R=1./.0055;
  // Distances are in cloud heights. The near and far sides of the globe
  // must stay separate when looking down through a break in the weather.
  vec2 interval(vec3 d) {
    float b=dot(eye,d), a=dot(eye,eye);
    float top=R+1.86, base=R+.34;
    float outer=b*b-a+top*top, inner=b*b-a+base*base;
    if(outer<0.)return vec2(0.);
    float from=max(.025,-b-sqrt(outer)), to=min(23.,-b+sqrt(outer));
    if(inner>0.) {
      float nearBase=-b-sqrt(inner), farBase=-b+sqrt(inner);
      if(a<base*base) from=farBase;
      // A grazing ray can dip under the cloud base then emerge in a
      // second bank on the horizon. Terminate only on solid ground.
      else if(nearBase>0. && b*b-a+R*R>0.) to=min(to,nearBase);
    }
    return vec2(from,to);
  }
  `;
  const clouds = shared + `
  uniform highp sampler3D noiseMap;
  uniform vec3 sun, sunColor, skylight, offset;
  uniform vec4 lightning;
  uniform float wet, steps, fade;
  // A low-frequency weather map, billows and wind-driven erosion. The same
  // noise field is used for visibility and for tracing light back to the star.
  float shape(vec3 p,float h) {
    vec3 q=p*.087+offset;
    vec3 n=textureLod(noiseMap,q,0.).rgb;
    float shelf=.13*abs(h-.82)+.27*max(0.,h-1.04);
    float plume=.68*(n.x-.5)+.32*(n.y-.5);
    float layer=plume+.086+wet-shelf-.34*max(0.,.77-h);
    return min(layer,.42*min(h-.34,1.86-h));
  }
  float field(vec3 p,float h) {
    float base=shape(p,h);
    if(base<-.1) return 0.;
    vec3 q=p.zxy*.39+offset;
    vec3 n=textureLod(noiseMap,q,0.).rgb;
    vec3 curl=textureLod(noiseMap,q.yzx*3.05+n*.14,0.).rgb;
    float edge=(n.r-.5)*.32+(n.g-.5)*.15+(curl.x-.5)*.18+(curl.z-.5)*.065;
    return clamp((base+edge-.029)*7.,0.,1.)*smoothstep(.34,.53,h);
  }
  float occluder(vec3 p) {
    return clamp(shape(p,length(p)-R)*6.,0.,1.);
  }
  void main(){
    vec3 d=normalize(rays*vec3(uv*2.-1.,1.));
    vec2 limits=interval(d);
    if(limits.y<=limits.x){frag=vec4(0.);return;}
    // Stable grain avoids both moving noise and the repeating interference
    // patterns of a regular sample grid when the lens crosses the cloud base.
    vec3 seed=fract(gl_FragCoord.xyx*vec3(.1031,.11369,.13787));
    seed+=dot(seed,seed.yzx+19.19);
    float jitter=fract((seed.x+seed.y)*seed.z);
    float mu=dot(d,sun),phase=1./(1.+9.*(1.-mu));
    float halo=1./(1.+67.*(1.-mu));
    float daylight=smoothstep(-.12,.065,dot(normalize(eye),sun));
    vec3 sunlight=sunColor*daylight;
    vec3 horizon=mix(vec3(.18,.21,.34),vec3(1.,.52,.32),phase)*(.18+.82*daylight);
    float tau=1.;
    vec3 rgb=vec3(0.);
    float span=limits.y-limits.x;
    float closeStep=mix(.12,.4,smoothstep(.05,1.5,limits.x));
    for(int i=0;i<48;i++) {
      if(float(i)>=steps||tau<.015)break;
      float f=(float(i)+jitter)/steps;
      jitter=fract(jitter+.61803399);
      float t=limits.x+span*f*(closeStep+(1.-closeStep)*f);
      float dt=span*(closeStep+2.*(1.-closeStep)*f)/steps;
      vec3 p=eye+t*d;
      float h=length(p)-R;
      float rho=field(p,h);
      if(rho<=.001)continue;
      float a=1.-exp(-rho*dt*6.4);
      vec3 lit=p+sun*.14;
      float o1=steps<24.?occluder(lit):field(lit,length(lit)-R);
      float o2=occluder(p+sun*.46),o3=occluder(p+sun*1.23);
      float shadow=1.25*o1+2.2*o2+2.7*o3;
      float key=exp(-shadow);
      float fringe=clamp(.53+(rho-o1)*1.6,0.,1.);
      float rise=smoothstep(.4,1.58,h);
      vec3 ambient=skylight*(.079+.85*rise)*(.15+.85*daylight);
      vec3 indirect=vec3(.36,.13,.12)*daylight*(.026+.33*exp(-shadow*.53));
      float glow=(.58+phase*1.11+halo*1.6)*key*(.19+1.33*fringe);
      vec3 light=ambient+indirect+sunlight*glow;
      vec3 dl=p-lightning.xyz;
      light+=lightning.w*vec3(.28,.62,1.2)/(1.+2.3*dot(dl,dl));
      float haze=1.-exp(-t*.018);
      light=mix(light,horizon*.42,haze);
      rgb+=light*(tau*a);
      tau*=1.-a;
    }
    // Keep the disk visible through ice haze in the star's forward lobe.
    float lobe=1.-smoothstep(.001,.015,1.-mu);
    float opacity=(1.-tau)*fade*(1.-.84*lobe*daylight);
    // The host HDR framebuffer carries display-encoded colour. Store the
    // premultiplied result at half intensity to retain highlights in RGBA8.
    vec3 c=pow(max(rgb/max(.0001,1.-tau),vec3(0.)),vec3(1./2.2));
    frag=vec4(c*opacity*.5,opacity);
  }`;
  const blit = shared + `
  uniform sampler2D layer;
  void main(){
    // A symmetric subpixel tent integrates the interleaved march offsets.
    vec2 s=.72/vec2(textureSize(layer,0));
    vec4 c=.28*texture(layer,uv)+.18*(texture(layer,uv+s)+texture(layer,uv-s)
      +texture(layer,uv+vec2(s.x,-s.y))+texture(layer,uv-vec2(s.x,-s.y)));
    if(c.a<.002)discard;
    vec3 v=rays*vec3(uv*2.-1.,1.);
    float z=interval(normalize(v)).x*height/length(v);
    gl_FragDepth=1.-.6/max(z,88.);
    frag=vec4(c.rgb*2.,c.a);
  }`;

  // A tile of periodic fractal noise. Bake the low harmonics once so tracing
  // a shadow takes just one filtered sample per step, even on phone GPUs.
  function volume() {
    const rand=window.ArmadaUniverse.random(523941);
    const tile=new Uint8Array(64**3*3);
    const grid=Float32Array.from({length:64**3},()=>rand()-.5);
    function noise(x,y,z,N) {
      const i=x|0,j=y|0,k=z|0;
      let a=x-i,b=y-j,c=z-k;
      a=a*a*(3-2*a);b=b*b*(3-2*b);c=c*c*(3-2*c);
      const mask=N-1,l=(i+1)&mask,m=(j+1)&mask;
      const A=k*N*N,B=((k+1)&mask)*N*N;
      const u=j*N,v=m*N;
      return (1-c)*((1-b)*((1-a)*grid[A+u+i]+a*grid[A+u+l])+b*((1-a)*grid[A+v+i]+a*grid[A+v+l]))+
        c*((1-b)*((1-a)*grid[B+u+i]+a*grid[B+u+l])+b*((1-a)*grid[B+v+i]+a*grid[B+v+l]));
    }
    let at=0;
    for(let k=0;k<64;k++)for(let j=0;j<64;j++)for(let i=0;i<64;i++) {
      const a=noise(i/8,j/8,k/8,8),b=noise(i/4,j/4,k/4,16),c=noise(i/2,j/2,k/2,32),d=grid[at/3];
      tile[at++]=128+253*(.55*a+.26*b+.13*c+.06*d);
      tile[at++]=128+253*(.53*b+.32*c+.15*d);
      tile[at++]=128+253*(.67*c+.33*d);
    }
    return tile;
  }

  function create(gl) {
    let pass,copy,map,layer,fb,vao,width=0,height=0,failed=false;
    function program(fs) {
      const p=gl.createProgram();
      for(const [type,source] of [[gl.VERTEX_SHADER,vertex],[gl.FRAGMENT_SHADER,fs]]) {
        const shader=gl.createShader(type);
        gl.shaderSource(shader,source);gl.compileShader(shader);
        gl.attachShader(p,shader);gl.deleteShader(shader);
        if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(shader));
      }
      gl.linkProgram(p);
      if(!gl.getProgramParameter(p,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(p));
      const u={};
      for(let i=0;i<gl.getProgramParameter(p,gl.ACTIVE_UNIFORMS);i++){
        const key=gl.getActiveUniform(p,i).name;u[key]=gl.getUniformLocation(p,key);
      }
      return {p,u};
    }
    function init() {
      pass=program(clouds);copy=program(blit);
      vao=gl.createVertexArray();fb=gl.createFramebuffer();
      map=gl.createTexture();gl.bindTexture(gl.TEXTURE_3D,map);
      gl.texImage3D(gl.TEXTURE_3D,0,gl.RGB8,64,64,64,0,gl.RGB,gl.UNSIGNED_BYTE,volume());
      gl.texParameteri(gl.TEXTURE_3D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      layer=gl.createTexture();gl.bindTexture(gl.TEXTURE_2D,layer);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_S,gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_WRAP_T,gl.CLAMP_TO_EDGE);
    }
    function draw(state) {
      if(failed)return false;
      const {system,eye,center,vp,quality,time}=state,b=system.biome;
      const H=system.R*HEIGHT,radial=sub(eye,center),alt=len(radial)/system.R-1;
      if(!b.cloudAmt||!b.atmoK||alt>=.037)return true;
      const up=window.TributeSurface.landing(system),right=norm(cross(system.sunDir,up)),east=cross(up,right);
      const local=v=>[dot(v,right),dot(v,up),dot(v,east)];
      const camera=local(mul(radial,1/H));
      const col=i=>[vp[i],vp[i+4],vp[i+8]],axis=v=>local(mul(v,1/dot(v,v)));
      const rays=[...axis(col(0)),...axis(col(1)),...local(col(3))];
      const sun=local(system.sunDir);
      const day=Math.min(1,Math.max(0,(dot(norm(radial),system.sunDir)-.075)*6));
      const sunColor=system.sunCol.map((n,i)=>n*([1,.345,.14][i]*(1-day)+day));
      const flash=state.lightning?.position;
      const strike=flash?local(mul(sub(flash,center),1/H)):[0,0,0];
      const get=x=>gl.getParameter(x);
      const old=get(gl.DRAW_FRAMEBUFFER_BINDING),viewport=get(gl.VIEWPORT),prev=get(gl.CURRENT_PROGRAM);
      const vertexArray=get(gl.VERTEX_ARRAY_BINDING),tex=get(gl.TEXTURE_BINDING_2D),t3=get(gl.TEXTURE_BINDING_3D);
      const unit=get(gl.ACTIVE_TEXTURE)-gl.TEXTURE0,depthWrite=get(gl.DEPTH_WRITEMASK);
      const blend=gl.isEnabled(gl.BLEND),depth=gl.isEnabled(gl.DEPTH_TEST),cull=gl.isEnabled(gl.CULL_FACE);
      const factors=[get(gl.BLEND_SRC_RGB),get(gl.BLEND_DST_RGB),get(gl.BLEND_SRC_ALPHA),get(gl.BLEND_DST_ALPHA)];
      try{
        if(!pass)init();
        const low=quality==='low',med=quality==='medium';
        const scale=Math.min(.82,Math.sqrt((low?40000:med?98000:215000)/(viewport[2]*viewport[3])));
        const w=Math.max(1,Math.round(viewport[2]*scale)),h=Math.max(1,Math.round(viewport[3]*scale));
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,fb);
        if(w!==width||h!==height){
          width=w;height=h;
          gl.bindTexture(gl.TEXTURE_2D,layer);
          gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA8,w,h,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
          gl.framebufferTexture2D(gl.DRAW_FRAMEBUFFER,gl.COLOR_ATTACHMENT0,gl.TEXTURE_2D,layer,0);
          if(gl.checkFramebufferStatus(gl.DRAW_FRAMEBUFFER)!==gl.FRAMEBUFFER_COMPLETE)throw Error('Cloud target unavailable');
        }
        gl.viewport(0,0,w,h);gl.bindVertexArray(vao);
        gl.disable(gl.BLEND);gl.disable(gl.CULL_FACE);gl.disable(gl.DEPTH_TEST);gl.depthMask(false);
        gl.bindTexture(gl.TEXTURE_3D,map);gl.useProgram(pass.p);
        const {u}=pass;
        gl.uniform1i(u.noiseMap,unit);gl.uniformMatrix3fv(u.rays,false,rays);gl.uniform3fv(u.eye,camera);
        gl.uniform3fv(u.sun,sun);gl.uniform3fv(u.sunColor,sunColor);
        gl.uniform3fv(u.skylight,b.atmo.map((a,i)=>a*.19+[.035,.041,.082][i]));
        gl.uniform3f(u.offset,(system.i-6)*.135+(time||0)*.00064,-.15,(system.i-6)*.467);
        gl.uniform4f(u.lightning,...strike,flash?(state.flash||0):0);
        gl.uniform1f(u.steps,low?22:med?32:44);
        gl.uniform1f(u.wet,(b.cloudAmt-.6)*.28);
        const f=Math.max(0,Math.min(1,(alt-.006)/.031));
        gl.uniform1f(u.fade,1-f*f*(3-2*f));
        gl.drawArrays(gl.TRIANGLES,0,3);
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,old);gl.viewport(...viewport);
        gl.enable(gl.DEPTH_TEST);gl.enable(gl.BLEND);gl.blendFunc(gl.ONE,gl.ONE_MINUS_SRC_ALPHA);
        gl.useProgram(copy.p);gl.bindTexture(gl.TEXTURE_2D,layer);
        gl.uniform1i(copy.u.layer,unit);gl.uniform1f(copy.u.height,H);
        gl.uniformMatrix3fv(copy.u.rays,false,rays);gl.uniform3fv(copy.u.eye,camera);
        gl.drawArrays(gl.TRIANGLES,0,3);
        return true;
      } catch(err) {
        failed=true;console.warn('Cloud layer using splat fallback',err);
        return false;
      } finally {
        gl.bindFramebuffer(gl.DRAW_FRAMEBUFFER,old);gl.viewport(...viewport);
        gl.bindTexture(gl.TEXTURE_3D,t3);gl.bindTexture(gl.TEXTURE_2D,tex);
        gl.bindVertexArray(vertexArray);gl.useProgram(prev);gl.depthMask(depthWrite);
        gl.blendFuncSeparate(...factors);
        if(!blend)gl.disable(gl.BLEND);if(cull)gl.enable(gl.CULL_FACE);if(!depth)gl.disable(gl.DEPTH_TEST);
      }
    }
    function dispose() {
      if(pass)gl.deleteProgram(pass.p);
      if(copy)gl.deleteProgram(copy.p);
      if(map)gl.deleteTexture(map);
      if(layer)gl.deleteTexture(layer);
      if(vao)gl.deleteVertexArray(vao);
      if(fb)gl.deleteFramebuffer(fb);
      pass=copy=map=layer=fb=vao=null;
      width=height=0;
    }
    return {draw,dispose};
  }
  return {create};
})();
