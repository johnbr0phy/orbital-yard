/* Oriented 3D Gaussian splats for Tribute. No extensions or external assets.
   Queue all emitters in a single batch so smoke, dust and exhaust interleave.
   Inputs use metres, one standard deviation per axis, and linear HDR RGB.
   The optional seventh add() argument is a stable [0,1] cloud detail seed. */
(function (root) {
  "use strict";
  const CAPACITY = 32768, STRIDE = 17;

  const vertex = `#version 300 es
  precision highp float;
  layout(location=0) in vec3 center;
  layout(location=1) in vec3 axisX;
  layout(location=2) in vec3 axisY;
  layout(location=3) in vec3 axisZ;
  layout(location=4) in vec4 color;
  layout(location=5) in float detailSeed;
  uniform mat4 vp;
  uniform vec2 pixel;
  out vec2 uv;
  flat out vec4 tint;
  out vec4 weather;

  void main() {
    vec4 p = vp * vec4(center, 1.);
    gl_Position = vec4(0., 0., 2., 1.);
    if (p.w <= 0. || p.z < -p.w) return;

    // Rows of the perspective-divide Jacobian times the three world axes.
    // The screen covariance is (J A)(J A)^T. Include the depth derivatives
    // so radially oriented splats foreshorten correctly away from frame centre.
    mat3 toSplat = transpose(mat3(axisX, axisY, axisZ));
    vec3 dw = toSplat * vec3(vp[0].w, vp[1].w, vp[2].w);
    vec3 dx = (toSplat * vec3(vp[0].x, vp[1].x, vp[2].x) - dw * (p.x / p.w)) / p.w;
    vec3 dy = (toSplat * vec3(vp[0].y, vp[1].y, vp[2].y) - dw * (p.y / p.w)) / p.w;
    float xx = dot(dx, dx), yy = dot(dy, dy), xy = dot(dx, dy);

    // A billboard is a poor approximation once the lens enters its volume.
    // Thin it smoothly to avoid both a flash and excessive near-field overdraw.
    float fade = smoothstep(.08, 1.1, p.w / max(length(dw), 1.e-6));
    fade *= 1. - smoothstep(.7, 2., sqrt(max(xx, yy)));
    if (fade <= 0.) return;

    // Convolve with a subpixel filter, preserving integrated brightness.
    // Compute the determinant as a squared area to avoid catastrophic
    // cancellation on very long, thin engine plumes.
    vec3 area = cross(dx, dy);
    float det = dot(area, area);
    vec2 blur = .16 * pixel * pixel;
    float filtered = det + (xx + blur.x) * blur.y + yy * blur.x;
    float opacity = color.a * fade * sqrt(det / filtered);
    if (opacity < .00024) return;

    // Cholesky factor of the filtered covariance maps the unit disk to
    // exactly the projected ellipse. Four vertices cover three sigmas.
    float a = sqrt(xx + blur.x);
    float b = xy / a, c = sqrt(filtered) / a;
    mat2 ellipse = mat2(a, b, 0., c);
    uv = vec2(gl_VertexID & 1, gl_VertexID >> 1) * 6. - 3.;
    gl_Position = vec4(p.xy + p.w * (ellipse * uv), p.zw);
    weather = vec4(0.);
    if (detailSeed >= 0.) {
      // Recover the corresponding point on the ellipsoid's central slice.
      // Keeping the noise in this local 3D frame anchors it during turns.
      vec3 u = dx / a, v = (dy - b * u) / c;
      weather.xyz = (u * uv.x + v * uv.y) * .115 + detailSeed * vec3(1., 2.73, 5.19);
      weather.w = 1.;
    }
    // Tribute's HDR scene target is display encoded. Its composite decodes.
    tint = vec4(pow(max(color.rgb, vec3(0.)), vec3(1./2.2)), opacity);
  }`;

  const fragment = `#version 300 es
  precision highp float;
  in vec2 uv;
  flat in vec4 tint;
  in vec4 weather;
  uniform highp sampler3D eddies;
  out vec4 outColor;
  void main() {
    float r2 = dot(uv, uv);
    if (r2 > 9.) discard;
    float alpha = tint.a * exp(-.5 * r2) * (1. - smoothstep(7., 9., r2));
    vec3 rgb = tint.rgb;
    if (weather.w > .5) {
      vec3 p = weather.xyz;
      vec3 low = texture(eddies, p).rgb - .5;
      vec3 mid = texture(eddies, p * 2.53 + low * .079).rgb - .5;
      float fine = texture(eddies, p * 6.81 + mid * .057).r - .5;
      float billow = clamp(low.x * 1.9 + mid.y * 1.5 + fine * 1.1, -1., 1.);
      alpha = min(1., alpha * (1. + .68 * billow));
      rgb *= 1. + .23 * billow;
    }
    outColor = vec4(rgb * alpha, alpha);
  }`;

  function link(gl) {
    const program = gl.createProgram();
    try {
      for (const [type, source] of [[gl.VERTEX_SHADER, vertex], [gl.FRAGMENT_SHADER, fragment]]) {
        const shader = gl.createShader(type);
        gl.shaderSource(shader, source);
        gl.compileShader(shader);
        gl.attachShader(program, shader);
        gl.deleteShader(shader);
        if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(shader));
      }
      gl.linkProgram(program);
      if (!gl.getProgramParameter(program, gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
      return program;
    } catch (err) {
      gl.deleteProgram(program);
      throw err;
    }
  }

  function create(gl) {
    const program = link(gl);
    const vp = gl.getUniformLocation(program, "vp"), pixel = gl.getUniformLocation(program, "pixel");
    const eddies = gl.getUniformLocation(program, "eddies");
    // One tile of trilinear noise, sampled at three scales by cloud banks.
    const volume = gl.createTexture(), field = new Uint32Array(32 ** 3);
    let seed = 0xb71c0d;
    for (let i = 0; i < field.length; i++) {
      seed ^= seed << 13; seed ^= seed >>> 17; seed ^= seed << 5;
      field[i] = seed;
    }
    const lastTex = gl.getParameter(gl.TEXTURE_BINDING_3D);
    gl.bindTexture(gl.TEXTURE_3D, volume);
    gl.texImage3D(gl.TEXTURE_3D, 0, gl.RGBA8, 32, 32, 32, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(field.buffer));
    gl.texParameteri(gl.TEXTURE_3D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_NEAREST);
    gl.generateMipmap(gl.TEXTURE_3D);
    gl.bindTexture(gl.TEXTURE_3D, lastTex);
    const vao = gl.createVertexArray(), vbo = gl.createBuffer();
    const lastVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), lastVbo = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
    gl.bufferData(gl.ARRAY_BUFFER, CAPACITY * STRIDE * 4, gl.STREAM_DRAW);
    const components = [3, 3, 3, 3, 4, 1];
    for (let i = 0, start = 0; i < components.length; i++) {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, components[i], gl.FLOAT, false, STRIDE * 4, start * 4);
      gl.vertexAttribDivisor(i, 1);
      start += components[i];
    }
    gl.bindVertexArray(lastVao);
    gl.bindBuffer(gl.ARRAY_BUFFER, lastVbo);

    // Keep the position in double precision until after subtracting the eye.
    const centers = new Float64Array(CAPACITY * 3);
    const axesColors = new Float32Array(CAPACITY * 14);
    const stream = new Float32Array(CAPACITY * STRIDE);
    const depth = new Float32Array(CAPACITY), bits = new Uint32Array(depth.buffer);
    const order = new Uint16Array(CAPACITY), scratch = new Uint16Array(CAPACITY);
    const bins = new Uint32Array(256);
    let count = 0;

    function add(center, x, y, z, rgb, opacity, detailSeed = -1) {
      if (count >= CAPACITY || !(opacity >= .00024)) return false;
      const p = count * 3, a = count * 14;
      centers[p] = center[0]; centers[p+1] = center[1]; centers[p+2] = center[2];
      axesColors[a] = x[0]; axesColors[a+1] = x[1]; axesColors[a+2] = x[2];
      axesColors[a+3] = y[0]; axesColors[a+4] = y[1]; axesColors[a+5] = y[2];
      axesColors[a+6] = z[0]; axesColors[a+7] = z[1]; axesColors[a+8] = z[2];
      axesColors[a+9] = rgb[0]; axesColors[a+10] = rgb[1]; axesColors[a+11] = rgb[2];
      axesColors[a+12] = Math.min(1, opacity);
      axesColors[a+13] = detailSeed;
      count++;
      return true;
    }

    function prepare(eye, forward, relative) {
      let n = 0;
      for (let i = 0, p = 0; i < count; i++, p += 3) {
        const d = (centers[p] - eye[0]) * forward[0] + (centers[p+1] - eye[1]) * forward[1]
          + (centers[p+2] - eye[2]) * forward[2];
        if (d > 0 && Number.isFinite(d)) {
          depth[i] = d;
          order[n++] = i;
        }
      }
      // Positive IEEE-754 floats have monotonic bit patterns. Stable radix
      // sorting keeps equal-depth particles in emission order without GC.
      let src = order, dst = scratch;
      for (let shift = 0; n > 1 && shift < 32; shift += 8) {
        bins.fill(0);
        for (let i = 0; i < n; i++) bins[(bits[src[i]] >>> shift) & 255]++;
        for (let j = 255, total = 0; j >= 0; j--) {
          const size = bins[j];
          bins[j] = total;
          total += size;
        }
        for (let i = 0; i < n; i++) {
          const id = src[i];
          dst[bins[(bits[id] >>> shift) & 255]++] = id;
        }
        const swap = src; src = dst; dst = swap;
      }
      for (let i = 0, out = 0; i < n; i++, out += STRIDE) {
        const id = order[i], p = id * 3, a = id * 14;
        stream[out]   = centers[p]   - (relative ? eye[0] : 0);
        stream[out+1] = centers[p+1] - (relative ? eye[1] : 0);
        stream[out+2] = centers[p+2] - (relative ? eye[2] : 0);
        for (let j = 0; j < 14; j++) stream[out+3+j] = axesColors[a+j];
      }
      return n;
    }

    // Pass the game's optional eye-at-origin matrix when travelling far from
    // the battle. In either case the centres submitted to add are world space.
    function draw(viewProjection, eye, forward, relativeVP) {
      if (!count) return 0;
      const n = prepare(eye, forward, !!relativeVP);
      if (!n) return 0;
      const view = gl.getParameter(gl.VIEWPORT);
      const oldVao = gl.getParameter(gl.VERTEX_ARRAY_BINDING), oldVbo = gl.getParameter(gl.ARRAY_BUFFER_BINDING);
      const oldProgram = gl.getParameter(gl.CURRENT_PROGRAM), write = gl.getParameter(gl.DEPTH_WRITEMASK);
      const depthFunc = gl.getParameter(gl.DEPTH_FUNC);
      const texture = gl.getParameter(gl.TEXTURE_BINDING_3D), unit = gl.getParameter(gl.ACTIVE_TEXTURE);
      const depthTest = gl.isEnabled(gl.DEPTH_TEST), blend = gl.isEnabled(gl.BLEND), cull = gl.isEnabled(gl.CULL_FACE);
      const srcRGB = gl.getParameter(gl.BLEND_SRC_RGB), dstRGB = gl.getParameter(gl.BLEND_DST_RGB);
      const srcAlpha = gl.getParameter(gl.BLEND_SRC_ALPHA), dstAlpha = gl.getParameter(gl.BLEND_DST_ALPHA);
      const eqRGB = gl.getParameter(gl.BLEND_EQUATION_RGB), eqAlpha = gl.getParameter(gl.BLEND_EQUATION_ALPHA);
      try {
        gl.useProgram(program);
        gl.uniformMatrix4fv(vp, false, relativeVP || viewProjection);
        gl.uniform2f(pixel, 2 / view[2], 2 / view[3]);
        gl.bindTexture(gl.TEXTURE_3D, volume);
        gl.uniform1i(eddies, unit - gl.TEXTURE0);
        gl.bindVertexArray(vao);
        gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
        gl.bufferSubData(gl.ARRAY_BUFFER, 0, stream, 0, n * STRIDE);
        gl.disable(gl.CULL_FACE);
        gl.enable(gl.DEPTH_TEST);
        gl.depthFunc(gl.LEQUAL);
        gl.depthMask(false);
        gl.enable(gl.BLEND);
        gl.blendEquation(gl.FUNC_ADD);
        gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
        gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, n);
      } finally {
        gl.blendFuncSeparate(srcRGB, dstRGB, srcAlpha, dstAlpha);
        gl.blendEquationSeparate(eqRGB, eqAlpha);
        if (!blend) gl.disable(gl.BLEND);
        if (!depthTest) gl.disable(gl.DEPTH_TEST);
        if (cull) gl.enable(gl.CULL_FACE);
        gl.depthFunc(depthFunc);
        gl.depthMask(write);
        gl.bindTexture(gl.TEXTURE_3D, texture);
        gl.bindVertexArray(oldVao);
        gl.bindBuffer(gl.ARRAY_BUFFER, oldVbo);
        gl.useProgram(oldProgram);
      }
      return n;
    }

    return {
      begin() { count = 0; }, add, draw,
      get count() { return count; },
      capacity: CAPACITY,
      dispose() {
        gl.deleteTexture(volume);
        gl.deleteBuffer(vbo);
        gl.deleteVertexArray(vao);
        gl.deleteProgram(program);
      }
    };
  }

  // Common little-endian .splat layout: centre, scale, RGBA8, quaternion
  // (w,x,y,z) mapped from bytes around 128. Decode only the requested chunk.
  function decodeSplat(buffer) {
    const data = ArrayBuffer.isView(buffer)
      ? new DataView(buffer.buffer, buffer.byteOffset, buffer.byteLength) : new DataView(buffer);
    if (data.byteLength % 32) throw new RangeError("Incomplete 32-byte .splat record");
    const count = data.byteLength / 32;
    function emit(batch, offset = [0, 0, 0], scale = 1, first = 0, amount = count) {
      if (!Number.isSafeInteger(first) || first < 0 || !Number.isSafeInteger(amount) || amount < 0)
        throw new RangeError("Invalid .splat record range");
      const start = batch.count, end = Math.min(count, first + amount);
      const center = [], a = [], b = [], c = [], rgb = [];
      for (let i = first; i < end && batch.count < batch.capacity; i++) {
        const p = i * 32;
        const sx = data.getFloat32(p+12, true) * scale;
        const sy = data.getFloat32(p+16, true) * scale;
        const sz = data.getFloat32(p+20, true) * scale;
        if (!Number.isFinite(sx + sy + sz) || !(sx > 0 && sy > 0 && sz > 0)) continue;
        for (let j = 0; j < 3; j++) {
          center[j] = offset[j] + data.getFloat32(p+j*4, true) * scale;
          rgb[j] = (data.getUint8(p+24+j) / 255) ** 2.2;
        }
        if (!Number.isFinite(center[0] + center[1] + center[2])) continue;
        const w = data.getUint8(p+28) - 128, x = data.getUint8(p+29) - 128;
        const y = data.getUint8(p+30) - 128, z = data.getUint8(p+31) - 128;
        const k = 2 / (w*w + x*x + y*y + z*z || 1);
        a[0] = sx*(1-k*(y*y+z*z)); a[1] = sx*k*(x*y+w*z); a[2] = sx*k*(x*z-w*y);
        b[0] = sy*k*(x*y-w*z); b[1] = sy*(1-k*(x*x+z*z)); b[2] = sy*k*(y*z+w*x);
        c[0] = sz*k*(x*z+w*y); c[1] = sz*k*(y*z-w*x); c[2] = sz*(1-k*(x*x+y*y));
        batch.add(center, a, b, c, rgb, data.getUint8(p+27) / 255);
      }
      return batch.count - start;
    }
    return {count, emit};
  }
  root.TributeSplats = {create, decodeSplat};
})(globalThis);
