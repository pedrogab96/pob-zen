'use strict';
// Tree part 4: the video card (WebGL 2). It keeps the images and the shapes in the card's memory, in the tree's own coordinates,
// so moving or zooming only sends three numbers (x, y, k). It knows nothing about passives: canvas.js says what to draw.
// Three kinds of piece: sprites (a part of an image), shapes (disc, circle, glow, diamond, jewel band) and lines.
// Sizes marked "px" are in screen pixels and do not follow the zoom; the others are in tree units.
const TreeGl = (() => {
  const SHAPE = { disc: 0, ring: 1, glow: 2, diamond: 3, diamondEdge: 4, jewelBand: 5 };

  const HEAD = `#version 300 es
    precision highp float;
    uniform vec3 view;      // x, y, zoom
    uniform vec2 screen;    // size in CSS pixels
    uniform float pixel;    // one real pixel, in CSS pixels: the width of the soft edge
    `;
  const HELPERS = `
    vec4 place(vec2 p) { return vec4(p.x / screen.x * 2. - 1., 1. - p.y / screen.y * 2., 0, 1); }
    vec2 corner() { return vec2(gl_VertexID & 1, gl_VertexID >> 1) * 2. - 1.; }
    const vec4 HIDDEN = vec4(2, 2, 2, 1);
    `;

  // "fields" are the numbers of each piece, in order.
  const KINDS = {
    sprite: {
      fields: [4, 4, 4, 3],
      vertex: `
        layout(location = 0) in vec4 box;    // centre, half size
        layout(location = 1) in vec4 source; // corners in the image, 0 to 1
        layout(location = 2) in vec4 tint;   // colour multiplied, and 1 to turn grey
        layout(location = 3) in vec3 extra;  // angle, radius of the round cut (0 = none), smallest width that shows (px)
        out vec2 at; out vec2 uv; flat out vec4 color; flat out float cut; flat out float halfWidth;
        void main() {
          vec2 q = corner(), d = q * box.zw;
          float s = sin(extra.x), c = cos(extra.x);
          at = q; uv = mix(source.xy, source.zw, q * .5 + .5); color = tint; cut = extra.y; halfWidth = box.z * view.z;
          gl_Position = halfWidth * 2. < extra.z ? HIDDEN : place((box.xy + vec2(d.x * c - d.y * s, d.x * s + d.y * c)) * view.z + view.xy);
        }`,
      fragment: `
        in vec2 at; in vec2 uv; flat in vec4 color; flat in float cut; flat in float halfWidth;
        uniform sampler2D image; out vec4 result;
        void main() {
          result = texture(image, uv, -.5);   // a little sharper than the default when the art is small
          if (color.a > .5) result.rgb = vec3(dot(result.rgb, vec3(.2126, .7152, .0722)));
          result.rgb *= color.rgb;
          if (cut > 0.) result *= clamp((cut - length(at)) * halfWidth / pixel + .5, 0., 1.);
        }`,
    },
    shape: {
      fields: [4, 4, 1, 4],
      vertex: `
        layout(location = 0) in vec4 a;      // centre, radius, smallest radius (px)
        layout(location = 1) in vec4 b;      // added radius (px), stroke width or inner radius, smallest stroke (px), smallest radius that shows (px)
        layout(location = 2) in float shape;
        layout(location = 3) in vec4 paint;
        out vec2 d; flat out float r; flat out float w; flat out int kind; flat out vec4 color;
        void main() {
          r = max(a.z * view.z, a.w) + b.x; w = max(b.y * view.z, b.z); kind = int(shape); color = paint;
          d = corner() * (r + (kind == 1 || kind == 4 ? w : 0.) + 1.);
          gl_Position = a.z * view.z < b.w ? HIDDEN : place(a.xy * view.z + view.xy + d);
        }`,
      fragment: `
        in vec2 d; flat in float r; flat in float w; flat in int kind; flat in vec4 color; out vec4 result;
        float fill(float away) { return clamp(.5 - away / pixel, 0., 1.); }
        void main() {
          float far = length(d), edge = (abs(d.x) + abs(d.y) - r) * .70710678;
          vec4 c = color;
          if (kind == 0) c.a *= fill(far - r);
          else if (kind == 1) c.a *= fill(abs(far - r) - w * .5);
          else if (kind == 2) {               // glow: full inside w, under half at 55% of the way, nothing at the edge
            float t = clamp((far - w) / (r - w), 0., 1.);
            c.a *= t < .55 ? mix(1., .45, t / .55) : mix(.45, 0., (t - .55) / .45);
          }
          else if (kind == 3) c.a *= fill(edge);
          else if (kind == 4) c.a *= fill(abs(edge) - w * .5);
          else {                              // jewel band: brighter toward the edge
            float t = (far - w) / (r - w);
            const vec3 low = vec3(120, 180, 255) / 255., mid = vec3(150, 200, 255) / 255., high = vec3(190, 225, 255) / 255.;
            c = t < 0. ? vec4(0) : t < .6 ? vec4(low, .16 * t / .6)
              : t < .92 ? mix(vec4(low, .16), vec4(mid, .34), (t - .6) / .32) : mix(vec4(mid, .34), vec4(high, .6), min((t - .92) / .08, 1.));
            c.a *= fill(far - r);
          }
          result = vec4(c.rgb * c.a, c.a);
        }`,
    },
    line: {
      fields: [4, 2, 4],
      vertex: `
        layout(location = 0) in vec4 ends;
        layout(location = 1) in vec2 width;  // in the tree, smallest (px)
        layout(location = 2) in vec4 paint;
        out float off; flat out float w; flat out vec4 color;
        void main() {
          vec2 a = ends.xy * view.z + view.xy, b = ends.zw * view.z + view.xy, along = b - a, q = corner();
          along = length(along) > 0. ? normalize(along) : vec2(1, 0);
          w = max(width.x * view.z, width.y); color = paint; off = q.x * (w * .5 + 1.);
          gl_Position = place((q.y < 0. ? a : b) + vec2(-along.y, along.x) * off);
        }`,
      fragment: `
        in float off; flat in float w; flat in vec4 color; out vec4 result;
        void main() { float a = color.a * clamp((w * .5 - abs(off)) / pixel + .5, 0., 1.); result = vec4(color.rgb * a, a); }`,
    },
  };

  let gl = null, programs = {}, textures = new Map();

  function compile({ vertex, fragment }) {
    const program = gl.createProgram();
    for (const [type, source] of [[gl.VERTEX_SHADER, HEAD + HELPERS + vertex], [gl.FRAGMENT_SHADER, HEAD + fragment]]) {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, source);
      gl.compileShader(shader);
      gl.attachShader(program, shader);
    }
    gl.linkProgram(program);
    if (!gl.getProgramParameter(program, gl.LINK_STATUS) && !gl.isContextLost())
      throw new Error(gl.getAttachedShaders(program).map(s => gl.getShaderInfoLog(s)).join('\n') + gl.getProgramInfoLog(program));
    return { program, uniforms: Object.fromEntries(['view', 'screen', 'pixel'].map(name => [name, gl.getUniformLocation(program, name)])) };
  }

  // Prepares the card. Called again after the card restarts (driver update, sleep), when everything it kept is gone.
  // Returns false when this computer has no WebGL 2.
  function init(canvas) {
    gl = canvas.getContext('webgl2', { antialias: false, depth: false });
    if (!gl) return false;
    textures = new Map();
    programs = Object.fromEntries(Object.entries(KINDS).map(([kind, source]) => [kind, compile(source)]));
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
    return true;
  }

  // An image of art.js in the card's memory. It is sent once, and then the copy in normal memory is freed.
  function texture(image) {
    if (!textures.has(image)) {
      const t = gl.createTexture();
      gl.bindTexture(gl.TEXTURE_2D, t);
      gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, image.bitmap);
      gl.generateMipmap(gl.TEXTURE_2D);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
      gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
      image.bitmap.close();
      textures.set(image, t);
    }
    return textures.get(image);
  }

  // A list of pieces of one kind, drawn together. `set` replaces the pieces: plain numbers, one piece after the other.
  function batch(kind, image = null) {
    const { fields } = KINDS[kind], size = fields.reduce((a, b) => a + b);
    const vao = gl.createVertexArray(), buffer = gl.createBuffer();
    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    fields.reduce((offset, count, i) => {
      gl.enableVertexAttribArray(i);
      gl.vertexAttribPointer(i, count, gl.FLOAT, false, size * 4, offset * 4);
      gl.vertexAttribDivisor(i, 1);
      return offset + count;
    }, 0);
    const self = {
      kind, vao, count: 0, texture: image && texture(image),
      set(numbers) {
        self.count = numbers.length / size;
        gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(numbers), gl.DYNAMIC_DRAW);
        return self;
      },
      free() { gl.deleteVertexArray(vao); gl.deleteBuffer(buffer); },
    };
    return self;
  }

  // Draws the batches, the first at the bottom.
  function draw(batches, { x, y, k, width, height }, dpr) {
    gl.viewport(0, 0, gl.drawingBufferWidth, gl.drawingBufferHeight);
    gl.clear(gl.COLOR_BUFFER_BIT);
    for (const { program, uniforms } of Object.values(programs)) {
      gl.useProgram(program);
      gl.uniform3f(uniforms.view, x, y, k);
      gl.uniform2f(uniforms.screen, width, height);
      gl.uniform1f(uniforms.pixel, 1 / dpr);
    }
    for (const b of batches) {
      if (!b.count) continue;
      gl.useProgram(programs[b.kind].program);
      if (b.texture) gl.bindTexture(gl.TEXTURE_2D, b.texture);
      gl.bindVertexArray(b.vao);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
    }
  }

  return { SHAPE, init, batch, draw };
})();
