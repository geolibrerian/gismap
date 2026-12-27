// Draws splats with WebGPU: a depth pass, then every splat near the front surface blended by its
// weight, then light. No sorting, and nothing beyond what every WebGPU browser has.
export const KIND = Object.freeze({ measured: 0, estimated: 1, survey: 2 });
export const MODES = Object.freeze(["photo", "shaded", "height", "source"]);
const STRIDE = 24;

const SHADER = /* wgsl */`
struct Frame { matrix: mat4x4f, eye: vec3f, mode: f32, low: f32, high: f32, showSurvey: f32, showEstimated: f32, size: vec2f, tilt: f32, minimum: f32 };
@group(0) @binding(0) var<uniform> frame: Frame;
struct Splat { @location(0) place: vec4f, @location(1) normal: vec4f, @location(2) color: vec4f };
struct Out { @builtin(position) at: vec4f, @location(0) disc: vec2f, @location(1) @interpolate(flat) color: vec3f, @location(2) @interpolate(flat) normal: vec4f };

fn ramp(t: f32) -> vec3f {
  let stops = array<vec3f, 5>(vec3f(0.16, 0.30, 0.42), vec3f(0.20, 0.53, 0.50), vec3f(0.56, 0.70, 0.42), vec3f(0.88, 0.76, 0.45), vec3f(0.96, 0.93, 0.86));
  let x = clamp(t, 0.0, 1.0) * 4.0; let i = min(u32(x), 3u);
  return mix(stops[i], stops[i + 1u], x - f32(i));
}

fn place(splat: Splat, corner: u32, push: f32) -> Out {
  var out: Out;
  let kind = u32(round(splat.color.a * 255.0));
  let c = vec2f(f32(corner & 1u) * 2.0 - 1.0, f32(corner >> 1u) * 2.0 - 1.0);
  let toEye = frame.eye - splat.place.xyz; let away = length(toEye); let look = toEye / max(away, 1e-4);
  // Survey points face the eye; the ground's splats lie in the ground. Neither shrinks below about a pixel.
  let n = select(splat.normal.xyz, look, kind == 2u);
  // A point has no size of its own, so close to the eye it stays a small dot.
  let radius = max(select(splat.place.w, min(splat.place.w, away * frame.minimum * 7.0), kind == 2u), away * frame.minimum);
  let side = normalize(cross(select(vec3f(0.0, 0.0, 1.0), vec3f(0.0, 1.0, 0.0), abs(n.z) > 0.9), n));
  let world = splat.place.xyz + (side * c.x + cross(n, side) * c.y) * radius - look * push * splat.place.w;
  out.at = frame.matrix * vec4f(world, 1.0);
  out.disc = c;
  if ((kind == 2u && frame.showSurvey < 0.5) || (kind == 1u && frame.showEstimated < 0.5)) { out.at = vec4f(0.0, 0.0, -1.0, 1.0); }
  out.normal = vec4f(select(splat.normal.xyz, vec3f(0.0), kind == 2u), f32(kind == 1u));
  var color = splat.color.rgb;
  if (frame.mode == 1.0) { color = select(vec3f(0.80, 0.77, 0.70), vec3f(0.45, 0.52, 0.47), kind == 2u); }
  if (frame.mode == 2.0) { color = ramp((splat.place.z - frame.low) / max(frame.high - frame.low, 0.01)); }
  if (frame.mode == 3.0) { color = select(select(vec3f(0.16, 0.50, 0.42), vec3f(0.85, 0.58, 0.12), kind == 1u), vec3f(0.62, 0.66, 0.64), kind == 2u); }
  out.color = color;
  return out;
}

@vertex fn depthVertex(splat: Splat, @builtin(vertex_index) corner: u32) -> Out { return place(splat, corner, 0.8); }
@fragment fn depthFragment(in: Out) { if (dot(in.disc, in.disc) > 1.0) { discard; } }
@vertex fn blendVertex(splat: Splat, @builtin(vertex_index) corner: u32) -> Out { return place(splat, corner, 0.0); }
struct Sums { @location(0) color: vec4f, @location(1) normal: vec4f };
@fragment fn blendFragment(in: Out) -> Sums {
  let far = dot(in.disc, in.disc);
  if (far > 1.0) { discard; }
  let w = exp(-4.0 * far);
  return Sums(vec4f(in.color * w, w), in.normal * w);
}

@group(0) @binding(1) var colors: texture_2d<f32>;
@group(0) @binding(2) var normals: texture_2d<f32>;
@vertex fn screenVertex(@builtin(vertex_index) i: u32) -> @builtin(position) vec4f { return vec4f(f32(i & 1u) * 4.0 - 1.0, f32(i >> 1u) * 4.0 - 1.0, 0.0, 1.0); }
@fragment fn screenFragment(@builtin(position) at: vec4f) -> @location(0) vec4f {
  let pixel = vec2i(at.xy); let sum = textureLoad(colors, pixel, 0);
  let height = 1.0 - at.y / frame.size.y;
  if (sum.a < 1e-4) { return vec4f(mix(vec3f(0.90, 0.90, 0.86), vec3f(0.68, 0.78, 0.82), clamp(height + (frame.tilt - 80.0) / 60.0, 0.0, 1.0)), 1.0); }
  let n = textureLoad(normals, pixel, 0) / sum.a;
  var color = sum.rgb / sum.a;
  let ground = clamp(length(n.xyz), 0.0, 1.0);
  let light = 0.45 + 0.72 * max(dot(n.xyz / max(ground, 1e-3), normalize(vec3f(-0.5, 0.45, 0.72))), 0.0);
  // Photo colours carry their own light, so they get only a little more.
  color *= mix(1.0, light, ground * select(0.85, 0.3, frame.mode == 0.0));
  // Estimated ground is hatched in every colouring.
  let stripe = step(0.5, fract((at.x + at.y) / 14.0));
  color = mix(color, vec3f(0.90, 0.58, 0.10), clamp(n.a, 0.0, 1.0) * (0.18 + 0.42 * stripe));
  return vec4f(color, 1.0);
}`;

/** One buffer of splats: the ground's and, behind a switch, the survey's other points as they were measured. */
export function packSplats(splats, others, { hasColor = true, surveyRadius = 0.16 } = {}) {
  const count = splats.count + others.count, buffer = new ArrayBuffer(count * STRIDE), view = new DataView(buffer);
  const write = (i, [x, y, z], radius, normal, color, kind) => {
    const at = i * STRIDE;
    view.setFloat32(at, x, true); view.setFloat32(at + 4, y, true); view.setFloat32(at + 8, z, true); view.setFloat32(at + 12, radius, true);
    normal.forEach((value, c) => view.setInt8(at + 16 + c, Math.round(value * 127)));
    color.forEach((value, c) => view.setUint8(at + 20 + c, Math.round(Math.min(1, Math.max(0, hasColor ? value : 0.6)) * 255)));
    view.setUint8(at + 23, kind);
  };
  for (let i = 0; i < splats.count; i++) write(i, splats.positions.subarray(i * 3, i * 3 + 3), splats.radii[i], [splats.normals[i * 3], splats.normals[i * 3 + 1], splats.normals[i * 3 + 2]], [splats.colors[i * 3], splats.colors[i * 3 + 1], splats.colors[i * 3 + 2]], splats.levels[i] ? KIND.estimated : KIND.measured);
  for (let i = 0; i < others.count; i++) write(splats.count + i, others.positions.subarray(i * 3, i * 3 + 3), surveyRadius, [0, 0, 0], [others.colors[i * 3], others.colors[i * 3 + 1], others.colors[i * 3 + 2]], KIND.survey);
  return { count, buffer };
}

export async function createRenderer(canvas, { onLost = () => {} } = {}) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error("World needs WebGPU. Use a current desktop Chrome, Edge or Safari with graphics acceleration on.");
  const timed = adapter.features.has("timestamp-query");
  const device = await adapter.requestDevice({ requiredFeatures: timed ? ["timestamp-query"] : [], requiredLimits: { maxBufferSize: Math.min(adapter.limits.maxBufferSize, 1 << 30) } });
  let closed = false;
  void device.lost.then((info) => { if (!closed) onLost(info.message); });
  const context = canvas.getContext("webgpu"), format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });
  const module = device.createShaderModule({ code: SHADER });
  const problems = (await module.getCompilationInfo()).messages.filter(({ type }) => type === "error");
  if (problems.length) throw new Error(`The drawing code did not compile: ${problems[0].message} (line ${problems[0].lineNum}).`);

  const buffers = [{ arrayStride: STRIDE, stepMode: "instance", attributes: [{ shaderLocation: 0, offset: 0, format: "float32x4" }, { shaderLocation: 1, offset: 16, format: "snorm8x4" }, { shaderLocation: 2, offset: 20, format: "unorm8x4" }] }];
  const add = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } };
  const frameLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }] });
  const screenLayout = device.createBindGroupLayout({ entries: [{ binding: 0, visibility: GPUShaderStage.VERTEX | GPUShaderStage.FRAGMENT, buffer: {} }, ...[1, 2].map((binding) => ({ binding, visibility: GPUShaderStage.FRAGMENT, texture: { sampleType: "unfilterable-float" } }))] });
  const pipeline = (layout, options) => device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [layout] }), ...options });
  const [depthPipeline, blendPipeline, screenPipeline] = await Promise.all([
    pipeline(frameLayout, { vertex: { module, entryPoint: "depthVertex", buffers }, fragment: { module, entryPoint: "depthFragment", targets: [] }, primitive: { topology: "triangle-strip" }, depthStencil: { format: "depth32float", depthWriteEnabled: true, depthCompare: "greater" } }),
    pipeline(frameLayout, { vertex: { module, entryPoint: "blendVertex", buffers }, fragment: { module, entryPoint: "blendFragment", targets: [{ format: "rgba16float", blend: add }, { format: "rgba16float", blend: add }] }, primitive: { topology: "triangle-strip" }, depthStencil: { format: "depth32float", depthWriteEnabled: false, depthCompare: "greater" } }),
    pipeline(screenLayout, { vertex: { module, entryPoint: "screenVertex" }, fragment: { module, entryPoint: "screenFragment", targets: [{ format }] }, primitive: { topology: "triangle-list" } }),
  ]);
  const uniforms = device.createBuffer({ size: 112, usage: GPUBufferUsage.UNIFORM | GPUBufferUsage.COPY_DST });
  const frameGroup = device.createBindGroup({ layout: frameLayout, entries: [{ binding: 0, resource: { buffer: uniforms } }] });
  const queries = timed ? device.createQuerySet({ type: "timestamp", count: 2 }) : null;
  const resolved = timed ? device.createBuffer({ size: 16, usage: GPUBufferUsage.QUERY_RESOLVE | GPUBufferUsage.COPY_SRC }) : null;
  let targets = null, splats = null, count = 0;

  function sized() {
    const { width, height } = canvas;
    if (targets?.width === width && targets.height === height) return;
    targets?.all.forEach((texture) => texture.destroy());
    const make = (textureFormat, usage = 0) => device.createTexture({ size: [width, height], format: textureFormat, usage: GPUTextureUsage.RENDER_ATTACHMENT | usage });
    const color = make("rgba16float", GPUTextureUsage.TEXTURE_BINDING), normal = make("rgba16float", GPUTextureUsage.TEXTURE_BINDING), depth = make("depth32float");
    targets = { width, height, all: [color, normal, depth], color: color.createView(), normal: normal.createView(), depth: depth.createView() };
    targets.group = device.createBindGroup({ layout: screenLayout, entries: [{ binding: 0, resource: { buffer: uniforms } }, { binding: 1, resource: targets.color }, { binding: 2, resource: targets.normal }] });
  }

  return {
    device,
    get bytes() { return count * STRIDE + (targets ? targets.width * targets.height * 20 : 0); },
    set(packed) {
      splats?.destroy();
      count = packed.count;
      splats = device.createBuffer({ size: Math.max(STRIDE, packed.buffer.byteLength), usage: GPUBufferUsage.VERTEX | GPUBufferUsage.COPY_DST });
      device.queue.writeBuffer(splats, 0, packed.buffer);
    },
    draw(view, { mode = "photo", low = 0, high = 1, survey = true, estimated = true, time = false } = {}) {
      if (!splats) return null;
      sized();
      const { width, height } = canvas, eye = view.eye;
      const data = new Float32Array(28);
      data.set(view.matrix(width / height)); data.set([...eye, MODES.indexOf(mode), low, high, survey ? 1 : 0, estimated ? 1 : 0, width, height, view.tilt, (0.75 * 2 * Math.tan(0.3217505543966422)) / height], 16);
      device.queue.writeBuffer(uniforms, 0, data);
      const encoder = device.createCommandEncoder(), stamps = time && timed;
      const splatPass = (pipelineToUse, descriptor) => { const pass = encoder.beginRenderPass(descriptor); pass.setPipeline(pipelineToUse); pass.setBindGroup(0, frameGroup); pass.setVertexBuffer(0, splats); pass.draw(4, count); pass.end(); };
      splatPass(depthPipeline, { colorAttachments: [], depthStencilAttachment: { view: targets.depth, depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" }, ...(stamps ? { timestampWrites: { querySet: queries, beginningOfPassWriteIndex: 0 } } : {}) });
      const clear = (target) => ({ view: target, clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" });
      splatPass(blendPipeline, { colorAttachments: [clear(targets.color), clear(targets.normal)], depthStencilAttachment: { view: targets.depth, depthLoadOp: "load", depthStoreOp: "store" } });
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }], ...(stamps ? { timestampWrites: { querySet: queries, endOfPassWriteIndex: 1 } } : {}) });
      pass.setPipeline(screenPipeline); pass.setBindGroup(0, targets.group); pass.draw(3); pass.end();
      const read = stamps ? device.createBuffer({ size: 16, usage: GPUBufferUsage.COPY_DST | GPUBufferUsage.MAP_READ }) : null;
      if (read) { encoder.resolveQuerySet(queries, 0, 2, resolved, 0); encoder.copyBufferToBuffer(resolved, 0, read, 0, 16); }
      device.queue.submit([encoder.finish()]);
      // Milliseconds on the graphics card, when asked for and the browser can say.
      return read ? read.mapAsync(GPUMapMode.READ).then(() => { const [from, to] = new BigUint64Array(read.getMappedRange()); const ms = Number(to - from) / 1e6; read.destroy(); return ms; }) : null;
    },
    close() { closed = true; device.destroy(); },
  };
}
