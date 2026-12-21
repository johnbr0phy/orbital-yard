// Run with Playwright available: node tests/tribute-blixt/splats.cjs
// Set CHROMIUM_PATH to use a system browser instead of the Playwright binary.
const path = require('node:path');
const {chromium} = require(process.env.PLAYWRIGHT_PATH || 'playwright');

async function main() {
  const browser = await chromium.launch({
    executablePath: process.env.CHROMIUM_PATH || undefined,
    args: ['--enable-unsafe-swiftshader', '--use-angle=swiftshader']
  });
  try {
    const page = await browser.newPage();
    await page.addScriptTag({path: path.resolve(__dirname, '../../tribute-splats.js')});
    const result = await page.evaluate(() => {
      function check(value, message) {
        if (!value) throw new Error(message);
      }
      // Odd dimensions put a pixel centre exactly on the camera's axis.
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 127;
      const gl = canvas.getContext('webgl2', {antialias: false});
      check(gl, 'WebGL2 is required');
      const eye = [0,0,0], forward = [0,0,-1];
      const vp = [1,0,0,0, 0,1,0,0, 0,0,-1,-1, 0,0,-1.2,0];
      const vao = gl.createVertexArray(), vbo = gl.createBuffer();
      gl.bindVertexArray(vao);
      gl.bindBuffer(gl.ARRAY_BUFFER, vbo);
      const texture = gl.createTexture();
      gl.activeTexture(gl.TEXTURE3);
      gl.bindTexture(gl.TEXTURE_3D, texture);
      gl.enable(gl.CULL_FACE);
      gl.depthFunc(gl.ALWAYS);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
      gl.blendEquation(gl.FUNC_SUBTRACT);
      const batch = TributeSplats.create(gl);

      function pixel(x = 63, y = 63) {
        const p = new Uint8Array(4);
        gl.readPixels(x, y, 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, p);
        return Array.from(p);
      }
      function reset(depth = 1) {
        gl.clearDepth(depth);
        gl.clear(gl.DEPTH_BUFFER_BIT | gl.COLOR_BUFFER_BIT);
        batch.begin();
      }
      function checkState() {
        const err = gl.getError();
        check(!err, 'GL error ' + err);
        check(gl.isEnabled(gl.CULL_FACE) && !gl.isEnabled(gl.BLEND) &&
          !gl.isEnabled(gl.DEPTH_TEST), 'Leaked enable flags');
        check(gl.getParameter(gl.DEPTH_FUNC) === gl.ALWAYS &&
          gl.getParameter(gl.DEPTH_WRITEMASK), 'Leaked depth state');
        check(gl.getParameter(gl.BLEND_SRC_RGB) === gl.SRC_ALPHA &&
          gl.getParameter(gl.BLEND_EQUATION_RGB) === gl.FUNC_SUBTRACT, 'Leaked blend state');
        check(gl.getParameter(gl.ARRAY_BUFFER_BINDING) === vbo &&
          gl.getParameter(gl.VERTEX_ARRAY_BINDING) === vao &&
          gl.getParameter(gl.CURRENT_PROGRAM) === null, 'Leaked GL bindings');
        check(gl.getParameter(gl.ACTIVE_TEXTURE) === gl.TEXTURE3 &&
          gl.getParameter(gl.TEXTURE_BINDING_3D) === texture, 'Leaked texture state');
      }
      const add = (z, color) => batch.add([0,0,z], [1,0,0], [0,1,0], [0,0,1], color, .5);
      checkState();
      reset();
      // Deliberately submit the near splat first. Only half the blue should
      // remain after the red splat. The green splat is behind the eye.
      add(-8, [1,0,0]);
      add(-16, [0,0,1]);
      add(8, [0,1,0]);
      check(batch.draw(vp, eye, forward) === 2, 'Incorrect behind-eye rejection');
      checkState();
      const sorted = pixel();
      check(Math.abs(sorted[0] - 127) < 3 && Math.abs(sorted[2] - 64) < 3 &&
        !sorted[1], 'Incorrect depth ordering ' + sorted);
      batch.begin();
      add(-24, [0,1,0]);
      batch.draw(vp, eye, forward);
      check(pixel()[1] > 120, 'Transparent splats wrote depth');
      reset(.5);
      add(-8, [1,0,0]);
      batch.draw(vp, eye, forward);
      checkState();
      check(pixel()[0] === 0, 'Opaque geometry failed to occlude a splat');

      // Away from the optical axis, a long Z axis enlarges the ellipse
      // horizontally via the perspective divide. A flat sprite misses it.
      reset();
      batch.add([4,0,-8], [.2,0,0], [0,.2,0], [0,0,2.5], [1,0,0], 1);
      batch.draw(vp, eye, forward);
      check(pixel(102,63)[0] > 150 && pixel(95,70)[0] === 0, 'Missing perspective term');
      reset();
      batch.add([0,0,-1], [5,0,0], [0,5,0], [0,0,5], [1,1,1], 1);
      batch.draw(vp, eye, forward);
      check(pixel()[0] === 0, 'Near-camera splat filled the frame');

      // One 45-degree ellipse at a galactic coordinate. Losing low bits of
      // the position or decoding quaternion axes incorrectly breaks this.
      reset();
      const data = new ArrayBuffer(32), values = new DataView(data);
      [0,0,-8,2,.4,1].forEach((v, i) => values.setFloat32(i*4, v, true));
      [255,0,128,255,246,128,128,177].forEach((v, i) => values.setUint8(24+i, v));
      const model = TributeSplats.decodeSplat(data);
      check(model.count === 1 && model.emit(batch, [1e11,0,0]) === 1, 'Incorrect .splat count');
      batch.draw(vp, [1e11,0,0], forward, vp);
      checkState();
      const center = pixel(), major = pixel(71,71), minor = pixel(55,71);
      check(center[0] > 245 && Math.abs(center[2] - 128) < 5, 'Incorrect centre ' + center);
      check(major[0] > 150 && minor[0] < 5, 'Incorrect axes ' + major + ' / ' + minor);

      // Optional noise changes opacity within a cloud. Identical seeds
      // reproduce identical structure across independent frames.
      function cloud(seed) {
        reset();
        batch.add([0,0,-8], [3,0,0], [0,3,0], [0,0,1], [1,1,1], .5, seed);
        batch.draw(vp, eye, forward);
        const row = new Uint8Array(128);
        gl.readPixels(47, 63, 32, 1, gl.RGBA, gl.UNSIGNED_BYTE, row);
        return row;
      }
      const base = cloud(), noisy = cloud(.136), repeat = cloud(.136);
      check(noisy.some((v, i) => Math.abs(v - base[i]) > 10), 'No cloud detail');
      check(noisy.every((v, i) => v === repeat[i]), 'Unstable cloud detail');
      checkState();

      reset();
      for (let i = 0; i < 33000; i++) add(-5000-i, [1,0,0]);
      check(batch.count === 32768, 'Unexpected capacity');
      const submitted = batch.draw(vp, eye, forward);
      check(submitted === batch.count, 'Full batch was truncated');
      batch.dispose();
      checkState();
      return {sorted, center, major, minor, submitted};
    });
    console.log('Splat renderer passed', result);
  } finally {
    await browser.close();
  }
}

main().catch(error => {
  console.error(error);
  process.exitCode = 1;
});
