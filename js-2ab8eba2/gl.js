// Small WebGL2 helpers: programs, textures, render targets, full-screen passes.

// Starts compiling; finish() may only be called once it is ready, or it blocks.
export function startProgram(gl, vertSrc, fragSrc) {
  const prog = gl.createProgram(), shaders = [[gl.VERTEX_SHADER, vertSrc], [gl.FRAGMENT_SHADER, fragSrc]].map(([type, src]) => {
    const sh = gl.createShader(type);
    gl.shaderSource(sh, src);
    gl.compileShader(sh);
    gl.attachShader(prog, sh);
    return sh;
  });
  gl.linkProgram(prog);
  return { prog, shaders };
}
function finish(gl, { prog, shaders }) {
  if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(shaders.map((s) => gl.getShaderInfoLog(s)).join('') || gl.getProgramInfoLog(prog) || 'link failed');
  return prog;
}
// Waits until the graphics card has done everything asked so far, without holding anything up.
// most: ms after which it goes on anyway.
export async function caughtUp(gl, most = Infinity) {
  const until = performance.now() + most;
  const sync = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
  gl.flush();
  while (sync && performance.now() < until && !gl.isContextLost() && gl.getSyncParameter(sync, gl.SYNC_STATUS) !== gl.SIGNALED) await new Promise((r) => setTimeout(r, 4));
  gl.deleteSync(sync);
}
// Waits until programs are compiled without holding anything up.
export async function compiled(gl, started, most) {
  const ext = gl.getExtension('KHR_parallel_shader_compile');
  await caughtUp(gl, most);                                   // even this question waits for all work before it
  for (const { prog } of started) while (ext && !gl.isContextLost() && !gl.getProgramParameter(prog, ext.COMPLETION_STATUS_KHR)) await new Promise((r) => setTimeout(r, 4));
  await caughtUp(gl, most);
}

// A picture to draw into: whole: numbers instead of colours.
export function createPicture(gl, w, h, whole) {
  const tex = gl.createTexture(), fbo = gl.createFramebuffer();
  gl.bindTexture(gl.TEXTURE_2D, tex);
  if (whole) gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA32UI, w, h);
  else gl.texStorage2D(gl.TEXTURE_2D, 1, gl.RGBA8, w, h);
  const filter = whole ? gl.NEAREST : gl.LINEAR;
  for (const f of [gl.TEXTURE_MIN_FILTER, gl.TEXTURE_MAG_FILTER]) gl.texParameteri(gl.TEXTURE_2D, f, filter);
  for (const f of [gl.TEXTURE_WRAP_S, gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D, f, gl.CLAMP_TO_EDGE);
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  return { tex, fbo, w, h, free() { gl.deleteTexture(tex); gl.deleteFramebuffer(fbo); } };
}

// A program for drawing models. use(values): sets its uniforms from an object that has them
// under their GLSL names (others are ignored). Creates nothing, so it can run every frame.
export function makeProgram(gl, started) {
  const prog = finish(gl, started), uniforms = [];
  let units = 0;
  for (let i = 0, n = gl.getProgramParameter(prog, gl.ACTIVE_UNIFORMS); i < n; i++) {
    const u = gl.getActiveUniform(prog, i), name = u.name.replace('[0]', '');
    uniforms.push({ name, type: u.type, loc: gl.getUniformLocation(prog, name), unit: u.type === gl.SAMPLER_2D || u.type === gl.SAMPLER_2D_ARRAY || u.type === gl.UNSIGNED_INT_SAMPLER_2D ? units++ : 0 });
  }
  return {
    use(values) {
      gl.useProgram(prog);
      for (const { name, type, loc, unit } of uniforms) {
        const v = values[name];
        switch (type) {
          case gl.SAMPLER_2D: case gl.UNSIGNED_INT_SAMPLER_2D: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D, v); gl.uniform1i(loc, unit); break;
          case gl.SAMPLER_2D_ARRAY: gl.activeTexture(gl.TEXTURE0 + unit); gl.bindTexture(gl.TEXTURE_2D_ARRAY, v); gl.uniform1i(loc, unit); break;
          case gl.FLOAT: typeof v === 'number' ? gl.uniform1f(loc, v) : gl.uniform1fv(loc, v); break;
          case gl.INT: case gl.BOOL: gl.uniform1i(loc, v); break;
          case gl.FLOAT_VEC2: gl.uniform2fv(loc, v); break;
          case gl.FLOAT_VEC3: gl.uniform3fv(loc, v); break;
          case gl.FLOAT_VEC4: gl.uniform4fv(loc, v); break;
          case gl.FLOAT_MAT3: gl.uniformMatrix3fv(loc, false, v); break;
        }
      }
    },
  };
}

// A model: points of 3 x 4 numbers (floats, or 16 bit ones that stand for -1..1), drawn
// `copies` times.
export function makeModel(gl, { points, triangles }, copies) {
  const vao = gl.createVertexArray(), [type, size] = points instanceof Float32Array ? [gl.FLOAT, 4] : [gl.SHORT, 2];
  gl.bindVertexArray(vao);
  gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ARRAY_BUFFER, points, gl.STATIC_DRAW);
  for (let i = 0; i < 3; i++) { gl.enableVertexAttribArray(i); gl.vertexAttribPointer(i, 4, type, true, 12 * size, 4 * size * i); }
  gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, gl.createBuffer());
  gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, triangles, gl.STATIC_DRAW);
  gl.bindVertexArray(null);
  return {
    draw(from = 0, to = triangles.length, times = copies) {   // all of it, or only these corners
      gl.bindVertexArray(vao);
      gl.drawElementsInstanced(gl.TRIANGLES, to - from, gl.UNSIGNED_SHORT, from * 2, times);
      gl.bindVertexArray(null);
    },
  };
}
