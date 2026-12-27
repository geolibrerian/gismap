// Draws World with WebGPU: ground tiles, solids, LiDAR points, survey-ground splats and lines, then
// shadows, air and sky. It keeps nothing about the world itself; world.js says what to draw.
import { groundFaces } from "./ground-grid.js";
import { DOTS, FINISH, GROUND, HALVE, LINES, PICK, SKY, SOLID, SPLATS } from "./shaders.js";
import { lens } from "./camera.js";
import { cross, dot, sub, unit } from "./globe.js";

const FRAME_BYTES = 1392, SLOT = 256, NEAR = 0.2, SHADOW = 2048, SPLAT = 24, LINE = 40;
export const NO_WEBGPU = "World needs WebGPU. Use a current desktop Chrome, Edge, Safari or Firefox with graphics acceleration on.";

/** Splats for the survey ground: place and radius, normal, colour, and whether the ground was estimated. */
export function packSplats(splats, { hasColor = true } = {}) {
  const buffer = new ArrayBuffer(splats.count * SPLAT), view = new DataView(buffer);
  for (let i = 0; i < splats.count; i++) {
    const at = i * SPLAT;
    for (let c = 0; c < 3; c++) {
      view.setFloat32(at + c * 4, splats.positions[i * 3 + c], true); view.setInt8(at + 16 + c, Math.round(splats.normals[i * 3 + c] * 127));
      view.setUint8(at + 20 + c, Math.round(Math.min(1, Math.max(0, hasColor ? splats.colors[i * 3 + c] : 0.6)) * 255));
    }
    view.setFloat32(at + 12, splats.radii[i], true); view.setUint8(at + 23, splats.levels[i] ? 1 : 0);
  }
  return { count: splats.count, buffer };
}

/** The sun's view of a ball around `center`: a matrix for points counted from the eye, and the size of one shadow pixel. Moves in whole pixels, so shadow edges hold still. */
export function shadowView(sun, center, radius, eye, size = SHADOW) {
  const x = unit(cross(Math.abs(sun[2]) < 0.95 ? [0, 0, 1] : [1, 0, 0], sun)), y = cross(sun, x), texel = (2 * radius) / size, deep = Math.max(radius * 2, 4000);
  const snap = (axis) => Math.round(dot(axis, center) / texel) * texel, from = [snap(x) - dot(x, eye), snap(y) - dot(y, eye), dot(sun, center) - dot(sun, eye)];
  const m = new Float32Array(16);
  for (let i = 0; i < 3; i++) { m[i * 4] = x[i] / radius; m[i * 4 + 1] = y[i] / radius; m[i * 4 + 2] = -sun[i] / (2 * deep); }
  m[12] = -from[0] / radius; m[13] = -from[1] / radius; m[14] = 0.5 + from[2] / (2 * deep); m[15] = 1;
  return { matrix: m, texel, key: [snap(x), snap(y), radius, ...sun].map((value) => value.toFixed(3)).join() };
}

export async function createRenderer(canvas, { onLost = () => {} } = {}) {
  const adapter = await navigator.gpu?.requestAdapter({ powerPreference: "high-performance" });
  if (!adapter) throw new Error(NO_WEBGPU);
  const timed = adapter.features.has("timestamp-query");
  const device = await adapter.requestDevice({ requiredFeatures: timed ? ["timestamp-query"] : [], requiredLimits: { maxBufferSize: Math.min(adapter.limits.maxBufferSize, 1 << 30) } });
  let closed = false, held = 0;
  const problems = [];
  void device.lost.then((info) => { if (!closed) onLost(info.message); });
  device.addEventListener?.("uncapturederror", ({ error }) => { if (problems.length < 20) problems.push(error.message); console.error("World graphics:", error.message); });
  const context = canvas.getContext("webgpu"), format = navigator.gpu.getPreferredCanvasFormat();
  context.configure({ device, format, alphaMode: "opaque" });
  const load = async (code) => { const module = device.createShaderModule({ code: code.replaceAll("f32(SHADOW)", `${SHADOW}.0`) }); const bad = (await module.getCompilationInfo()).messages.find(({ type }) => type === "error"); if (bad) throw new Error(`The drawing code did not compile: ${bad.message} (line ${bad.lineNum}).`); return module; };
  const [ground, solid, dots, lines, splats, sky, finish, pick, halve] = await Promise.all([GROUND, SOLID, DOTS, LINES, SPLATS, SKY, FINISH, PICK, HALVE].map(load));

  /* ---------------- Layouts and pipelines ---------------- */
  const { VERTEX: V, FRAGMENT: F, COMPUTE: C } = GPUShaderStage, B = GPUBufferUsage, T = GPUTextureUsage;
  const layoutOf = (...entries) => device.createBindGroupLayout({ entries: entries.map((entry, binding) => ({ binding, ...entry })) });
  const frameOnly = layoutOf({ visibility: V | F, buffer: {} });
  const frameLit = layoutOf({ visibility: V | F, buffer: {} }, { visibility: V | F, texture: { sampleType: "depth" } }, { visibility: V | F, sampler: { type: "comparison" } }, { visibility: F, sampler: {} }, { visibility: F, texture: { sampleType: "unfilterable-float" } });
  const thing = layoutOf({ visibility: V | F, buffer: { hasDynamicOffset: true, minBindingSize: 32 } }), pictureLayout = layoutOf({ visibility: F, texture: {} });
  const sums = layoutOf({ visibility: F, texture: { sampleType: "unfilterable-float" } }, { visibility: F, texture: { sampleType: "unfilterable-float" } }, { visibility: F, texture: { sampleType: "depth" } });
  const last = layoutOf({ visibility: F, texture: {} }, { visibility: F, texture: { sampleType: "depth" } }, { visibility: F, texture: {} }, { visibility: F, sampler: {} });
  const pickLayout = layoutOf({ visibility: C, texture: { sampleType: "unfilterable-float" } }, { visibility: C, texture: { sampleType: "depth" } }, { visibility: C, buffer: {} }, { visibility: C, buffer: { type: "storage" } });
  const halveLayout = layoutOf({ visibility: F, texture: {} }, { visibility: F, sampler: {} });
  const attributes = (...list) => list.map(([format_, offset], shaderLocation) => ({ format: format_, offset, shaderLocation }));
  const groundBuffers = [{ arrayStride: 24, attributes: attributes(["float32x4", 0], ["unorm16x2", 16], ["snorm8x4", 20]) }];
  const solidBuffers = [{ arrayStride: 24, attributes: attributes(["float32x4", 0], ["snorm8x4", 16], ["unorm8x4", 20]) }];
  const dotBuffers = [{ arrayStride: 24, stepMode: "instance", attributes: attributes(["float32x4", 0], ["unorm8x4", 16], ["uint16x2", 20]) }];
  const splatBuffers = [{ arrayStride: SPLAT, stepMode: "instance", attributes: attributes(["float32x4", 0], ["snorm8x4", 16], ["unorm8x4", 20]) }];
  const lineBuffers = [{ arrayStride: LINE, stepMode: "instance", attributes: attributes(["float32x4", 0], ["float32x4", 16], ["unorm8x4", 32], ["float32", 36]) }];
  const HDR = "rgba16float", DEPTH = "depth32float", nearer = { format: DEPTH, depthWriteEnabled: true, depthCompare: "greater" }, casting = { format: DEPTH, depthWriteEnabled: true, depthCompare: "less", depthBias: 2, depthBiasSlopeScale: 2.5 };
  const strip = { topology: "triangle-strip" }, add = { color: { srcFactor: "one", dstFactor: "one" }, alpha: { srcFactor: "one", dstFactor: "one" } };
  const pipe = (groups, module, vertex, fragment, options) => device.createRenderPipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: groups }), vertex: { module, entryPoint: vertex, buffers: options.buffers || [] }, ...(fragment ? { fragment: { module, entryPoint: fragment, targets: options.targets || [{ format: HDR }] } } : {}), primitive: options.primitive || { topology: "triangle-list" }, ...(options.depth ? { depthStencil: options.depth } : {}) });
  const [groundPipe, solidPipe, dotPipe, linePipe, topLinePipe, splatDepth, splatBlend, splatSet, groundCast, solidCast, dotCast, skyPipe, finishPipe, halvePipe, pickPipe] = await Promise.all([
    pipe([frameLit, thing, pictureLayout], ground, "vertex", "fragment", { buffers: groundBuffers, depth: nearer }),
    pipe([frameLit, thing], solid, "vertex", "fragment", { buffers: solidBuffers, depth: nearer }),
    pipe([frameLit, thing], dots, "vertex", "fragment", { buffers: dotBuffers, primitive: strip, depth: nearer }),
    pipe([frameOnly, thing], lines, "vertex", "fragment", { buffers: lineBuffers, primitive: strip, depth: nearer }),
    pipe([frameOnly, thing], lines, "vertex", "fragment", { buffers: lineBuffers, primitive: strip, depth: { ...nearer, depthCompare: "always" } }),
    pipe([frameLit], splats, "depthVertex", "depthFragment", { buffers: splatBuffers, primitive: strip, targets: [], depth: nearer }),
    pipe([frameLit], splats, "blendVertex", "blendFragment", { buffers: splatBuffers, primitive: strip, targets: [{ format: HDR, blend: add }, { format: HDR, blend: add }], depth: { ...nearer, depthWriteEnabled: false } }),
    pipe([frameLit, sums], splats, "screenVertex", "setFragment", { depth: nearer }),
    pipe([frameOnly, thing], ground, "shadowVertex", null, { buffers: groundBuffers, depth: casting }),
    pipe([frameOnly, thing], solid, "shadowVertex", null, { buffers: solidBuffers, depth: casting }),
    pipe([frameOnly, thing], dots, "shadowVertex", "shadowFragment", { buffers: dotBuffers, primitive: strip, targets: [], depth: casting }),
    pipe([frameOnly], sky, "screenVertex", "skyFragment", {}),
    pipe([frameOnly, last], finish, "screenVertex", "finishFragment", { targets: [{ format }] }),
    pipe([halveLayout], halve, "vertex", "fragment", { targets: [{ format: "rgba8unorm-srgb" }] }),
    device.createComputePipelineAsync({ layout: device.createPipelineLayout({ bindGroupLayouts: [pickLayout] }), compute: { module: pick, entryPoint: "pick" } }),
  ]);

  /* ---------------- What stays the same ---------------- */
  const buffer = (data, usage) => { const made = device.createBuffer({ size: Math.max(16, (data.byteLength + 3) & ~3), usage: usage | B.COPY_DST }); device.queue.writeBuffer(made, 0, data); return made; };
  const uniforms = device.createBuffer({ size: FRAME_BYTES, usage: B.UNIFORM | B.COPY_DST }), faces = groundFaces(), faceBuffer = buffer(faces, B.INDEX);
  const soft = device.createSampler({ magFilter: "linear", minFilter: "linear", mipmapFilter: "linear", maxAnisotropy: 8 }), plain = device.createSampler({ magFilter: "linear", minFilter: "linear" });
  const compare = device.createSampler({ compare: "less", magFilter: "linear", minFilter: "linear" });
  const shadowTexture = device.createTexture({ size: [SHADOW, SHADOW], format: DEPTH, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING }), shadowMap = shadowTexture.createView();
  const emptyMask = device.createTexture({ size: [1, 1], format: "r8unorm", usage: T.TEXTURE_BINDING | T.COPY_DST });
  const frameGroup = device.createBindGroup({ layout: frameOnly, entries: [{ binding: 0, resource: { buffer: uniforms } }] });
  const litGroup = (mask) => device.createBindGroup({ layout: frameLit, entries: [{ buffer: uniforms }, shadowMap, compare, soft, mask.createView()].map((resource, binding) => ({ binding, resource })) });
  let lightGroup = litGroup(emptyMask), site = null;
  let slots = null, slotCount = 0, slotGroup = null, slotData = null;
  function roomFor(count) {
    if (count <= slotCount) return;
    slots?.destroy(); slotCount = Math.max(256, count * 2); slotData = new Float32Array((slotCount * SLOT) / 4);
    slots = device.createBuffer({ size: slotCount * SLOT, usage: B.UNIFORM | B.COPY_DST }); slotGroup = device.createBindGroup({ layout: thing, entries: [{ binding: 0, resource: { buffer: slots, size: 32 } }] });
  }
  const pickPixel = device.createBuffer({ size: 16, usage: B.UNIFORM | B.COPY_DST }), pickOut = device.createBuffer({ size: 16, usage: B.STORAGE | B.COPY_SRC });
  const queries = timed ? device.createQuerySet({ type: "timestamp", count: 2 }) : null, resolved = timed ? device.createBuffer({ size: 16, usage: B.QUERY_RESOLVE | B.COPY_SRC }) : null;

  let targets = null, scale = 1, shadowKey = "", lastPose = null;
  function sized() {
    const width = Math.max(4, Math.round(canvas.width * scale)), height = Math.max(4, Math.round(canvas.height * scale));
    if (targets?.width === width && targets.height === height) return;
    targets?.all.forEach((texture) => texture.destroy());
    const make = (textureFormat, w = width, h = height) => device.createTexture({ size: [w, h], format: textureFormat, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING });
    const all = [make(HDR), make(DEPTH), make(HDR, Math.ceil(width / 4), Math.ceil(height / 4))];
    const [color, depth, air] = all.map((texture) => texture.createView());
    targets = { width, height, all, color, depth, air, splats: null };
    targets.finish = device.createBindGroup({ layout: last, entries: [color, depth, air, plain].map((resource, binding) => ({ binding, resource })) });
    targets.pick = device.createBindGroup({ layout: pickLayout, entries: [color, depth, { buffer: pickPixel }, { buffer: pickOut }].map((resource, binding) => ({ binding, resource })) });
  }
  function splatTargets() {
    if (targets.splats) return targets.splats;
    const make = (textureFormat) => { const texture = device.createTexture({ size: [targets.width, targets.height], format: textureFormat, usage: T.RENDER_ATTACHMENT | T.TEXTURE_BINDING }); targets.all.push(texture); return texture.createView(); };
    const [color, normal, depth] = [make(HDR), make(HDR), make(DEPTH)];
    return (targets.splats = { color, normal, depth, group: device.createBindGroup({ layout: sums, entries: [color, normal, depth].map((resource, binding) => ({ binding, resource })) }) });
  }
  function shrunk(image) {
    const size = image.width, levels = Math.floor(Math.log2(size)) + 1, texture = device.createTexture({ size: [size, size], format: "rgba8unorm-srgb", mipLevelCount: levels, usage: T.TEXTURE_BINDING | T.COPY_DST | T.RENDER_ATTACHMENT });
    device.queue.copyExternalImageToTexture({ source: image }, { texture }, [size, size]);
    const encoder = device.createCommandEncoder();
    for (let level = 1; level < levels; level++) {
      const pass = encoder.beginRenderPass({ colorAttachments: [{ view: texture.createView({ baseMipLevel: level, mipLevelCount: 1 }), loadOp: "clear", storeOp: "store" }] });
      pass.setPipeline(halvePipe); pass.setBindGroup(0, device.createBindGroup({ layout: halveLayout, entries: [{ binding: 0, resource: texture.createView({ baseMipLevel: level - 1, mipLevelCount: 1 }) }, { binding: 1, resource: plain }] })); pass.draw(3); pass.end();
    }
    device.queue.submit([encoder.finish()]);
    return { texture, bytes: Math.round(size * size * 4 * 1.34) };
  }
  const keep = (made) => { held += made.bytes; return made; };

  return {
    device, problems,
    get bytes() { return held + (targets ? targets.width * targets.height * (12 + (targets.splats ? 20 : 0)) : 0) + SHADOW * SHADOW * 4; },
    get scale() { return scale; }, set scale(value) { scale = value; },
    ground({ corners, image, center }) { const { texture, bytes } = shrunk(image); image.close?.(); return keep({ center, corners: buffer(corners, B.VERTEX), texture, group: device.createBindGroup({ layout: pictureLayout, entries: [{ binding: 0, resource: texture.createView() }] }), bytes: bytes + corners.byteLength }); },
    solid({ corners, faces: list, center }) { return keep({ center, corners: buffer(corners, B.VERTEX), faces: buffer(list, B.INDEX), count: list.length, bytes: corners.byteLength + list.byteLength }); },
    dots({ dots: data, count, center }) { return keep({ center, corners: buffer(data, B.VERTEX), count, bytes: data.byteLength }); },
    /** Lines and round dots of a fixed width on screen: [{ a, b, width, color, height }], ends in metres from the Earth's centre. */
    lines(list, center) {
      const data = new ArrayBuffer(Math.max(1, list.length) * LINE), view = new DataView(data);
      list.forEach(({ a, b, width, color, height = 0, heightB = height }, i) => { const at = i * LINE, p = sub(a, center), q = sub(b, center); [...p, width, ...q, height].forEach((value, c) => view.setFloat32(at + c * 4, value, true)); color.forEach((value, c) => view.setUint8(at + 32 + c, value)); view.setFloat32(at + 36, heightB, true); });
      return keep({ center, corners: buffer(data, B.VERTEX), count: list.length, bytes: data.byteLength });
    },
    free(item) { if (!item || item.gone) return; item.gone = true; held -= item.bytes; item.corners?.destroy(); item.faces?.destroy(); item.texture?.destroy(); },
    /** A survey ground in place of the terrain: { packed, center, east, north, height, half, mask: { wide, data } }, or null for none. */
    setSite(made) {
      if (site) { held -= site.bytes; site.corners.destroy(); site.mask.destroy(); site = null; }
      if (made) {
        const mask = device.createTexture({ size: [made.mask.wide, made.mask.wide], format: "r8unorm", usage: T.TEXTURE_BINDING | T.COPY_DST });
        device.queue.writeTexture({ texture: mask }, made.mask.data, { bytesPerRow: made.mask.wide }, [made.mask.wide, made.mask.wide]);
        site = { ...made, corners: buffer(made.packed.buffer, B.VERTEX), count: made.packed.count, mask, bytes: made.packed.buffer.byteLength + made.mask.data.byteLength }; held += site.bytes;
      }
      lightGroup = litGroup(site?.mask || emptyMask); shadowKey = "";
    },

    /**
     * Draws one frame. `scene`: { pose, radius, sun, grounds, solids, dots: [{ item, count, radius }],
     * lines, marks, shadow: { center, radius, key } or null, look: {…} }.
     */
    draw(scene, { time = false } = {}) {
      sized();
      const { pose, look } = scene, { width, height } = targets, aspect = canvas.width / canvas.height, eye = pose.eye, tan = Math.tan(0.6435011087932844 / 2);
      const showSite = site && scene.site !== false, shade = scene.shadow ? shadowView(scene.sun, scene.shadow.center, scene.shadow.radius, eye) : null;
      const data = new Float32Array(FRAME_BYTES / 4), put = (at, ...values) => data.set(values, at / 4);
      data.set(lens(pose, aspect, NEAR), 0); if (shade) data.set(shade.matrix, 16);
      put(128, ...pose.right.map((value) => value * tan * aspect), 0); put(144, ...pose.up.map((value) => value * tan), 0); put(160, ...pose.forward, 0);
      put(176, ...scene.sun, shade ? 1 : 0); put(192, ...eye, scene.radius); put(208, width, height, NEAR, (2 * tan) / height);
      put(224, look.ground, look.points, look.buildings, look.size); put(240, look.low, look.high, look.over, look.exaggeration);
      put(256, shade?.texel || 1, look.relief, look.haze, look.yield); put(272, look.dim, look.bright, look.markAssumed ? 1 : 0, look.showEstimated ? 1 : 0);
      if (showSite) { put(288, ...sub(site.center, eye), site.half); put(304, ...site.east, site.height); put(320, ...site.north, 0); }
      new Uint8Array(data.buffer, 336, 1024).set(look.classes);
      device.queue.writeBuffer(uniforms, 0, data);

      const { grounds = [], solids = [], dots: clouds = [], lines: lineItems = [], marks = [] } = scene, total = grounds.length + solids.length + clouds.length + lineItems.length + marks.length;
      roomFor(total);
      let slot = 0;
      const seat = (item, w = 0, x = 0) => { const at = (slot * SLOT) / 4; slotData[at] = item.center[0] - eye[0]; slotData[at + 1] = item.center[1] - eye[1]; slotData[at + 2] = item.center[2] - eye[2]; slotData[at + 3] = w; slotData[at + 4] = x; return slot++ * SLOT; };
      const seats = { grounds: grounds.map((tile) => seat(tile, 0, tile.yields ? 1 : 0)), solids: solids.map((item) => seat(item)), dots: clouds.map(({ item, radius, widest = 14 }) => seat(item, radius, widest)), lines: lineItems.map((item) => seat(item)), marks: marks.map((item) => seat(item)) };
      if (total) device.queue.writeBuffer(slots, 0, slotData, 0, (slot * SLOT) / 4);
      const encoder = device.createCommandEncoder(), stamps = time && timed;

      const groundsIn = (pass, cast) => { pass.setIndexBuffer(faceBuffer, "uint16"); grounds.forEach((tile, i) => { pass.setBindGroup(1, slotGroup, [seats.grounds[i]]); if (!cast) pass.setBindGroup(2, tile.group); pass.setVertexBuffer(0, tile.corners); pass.drawIndexed(faces.length); }); };
      const solidsIn = (pass) => solids.forEach((item, i) => { if (!item.count) return; pass.setBindGroup(1, slotGroup, [seats.solids[i]]); pass.setVertexBuffer(0, item.corners); pass.setIndexBuffer(item.faces, "uint32"); pass.drawIndexed(item.count); });
      const dotsIn = (pass) => clouds.forEach(({ item, count }, i) => { pass.setBindGroup(1, slotGroup, [seats.dots[i]]); pass.setVertexBuffer(0, item.corners); pass.draw(4, count); });
      if (shade && `${shade.key}|${scene.shadow.key}` !== shadowKey) {
        shadowKey = `${shade.key}|${scene.shadow.key}`;
        const pass = encoder.beginRenderPass({ colorAttachments: [], depthStencilAttachment: { view: shadowMap, depthClearValue: 1, depthLoadOp: "clear", depthStoreOp: "store" } });
        pass.setBindGroup(0, frameGroup); pass.setPipeline(groundCast); groundsIn(pass, true); pass.setPipeline(solidCast); solidsIn(pass); pass.setPipeline(dotCast); dotsIn(pass); pass.end();
      }
      if (showSite) {
        const into = splatTargets(), clear = (view) => ({ view, clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" });
        const run = (pipeline, descriptor) => { const pass = encoder.beginRenderPass(descriptor); pass.setPipeline(pipeline); pass.setBindGroup(0, lightGroup); pass.setVertexBuffer(0, site.corners); pass.draw(4, site.count); pass.end(); };
        run(splatDepth, { colorAttachments: [], depthStencilAttachment: { view: into.depth, depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" } });
        run(splatBlend, { colorAttachments: [clear(into.color), clear(into.normal)], depthStencilAttachment: { view: into.depth, depthLoadOp: "load", depthStoreOp: "store" } });
      }
      const main = encoder.beginRenderPass({ colorAttachments: [{ view: targets.color, clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" }], depthStencilAttachment: { view: targets.depth, depthClearValue: 0, depthLoadOp: "clear", depthStoreOp: "store" }, ...(stamps ? { timestampWrites: { querySet: queries, beginningOfPassWriteIndex: 0 } } : {}) });
      main.setBindGroup(0, lightGroup);
      if (showSite) { main.setPipeline(splatSet); main.setBindGroup(1, targets.splats.group); main.draw(3); }
      main.setPipeline(solidPipe); solidsIn(main); main.setPipeline(dotPipe); dotsIn(main); main.setPipeline(groundPipe); groundsIn(main, false);
      main.setBindGroup(0, frameGroup);
      const linesIn = (items, places, pipeline) => { if (!items.length) return; main.setPipeline(pipeline); items.forEach((item, i) => { if (!item.count) return; main.setBindGroup(1, slotGroup, [places[i]]); main.setVertexBuffer(0, item.corners); main.draw(4, item.count); }); };
      linesIn(lineItems, seats.lines, linePipe); linesIn(marks, seats.marks, topLinePipe); main.end();
      const air = encoder.beginRenderPass({ colorAttachments: [{ view: targets.air, clearValue: [0, 0, 0, 0], loadOp: "clear", storeOp: "store" }] });
      air.setPipeline(skyPipe); air.setBindGroup(0, frameGroup); air.draw(3); air.end();
      device.queue.submit([encoder.finish()]);

      // The last step reads the canvas's own size where the scene kept its colouring.
      const end = device.createCommandEncoder(); device.queue.writeBuffer(uniforms, 224, new Float32Array([canvas.width, canvas.height]));
      const pass = end.beginRenderPass({ colorAttachments: [{ view: context.getCurrentTexture().createView(), loadOp: "clear", storeOp: "store" }], ...(stamps ? { timestampWrites: { querySet: queries, endOfPassWriteIndex: 1 } } : {}) });
      pass.setPipeline(finishPipe); pass.setBindGroup(0, frameGroup); pass.setBindGroup(1, targets.finish); pass.draw(3); pass.end();
      const read = stamps ? device.createBuffer({ size: 16, usage: B.COPY_DST | B.MAP_READ }) : null;
      if (read) { end.resolveQuerySet(queries, 0, 2, resolved, 0); end.copyBufferToBuffer(resolved, 0, read, 0, 16); }
      device.queue.submit([end.finish()]);
      lastPose = pose;
      // Milliseconds on the graphics card, when asked for and the browser can say.
      return read ? read.mapAsync(GPUMapMode.READ).then(() => { const [from, to] = new BigUint64Array(read.getMappedRange()); const ms = Number(to - from) / 1e6; read.destroy(); return ms; }) : null;
    },

    /** What is drawn at a point of the picture (0 to 1 across and down): { place, kind } with the place in metres from the Earth's centre, or null for sky. */
    async pick(x, y) {
      if (!targets || !lastPose) return null;
      const pose = lastPose, aspect = canvas.width / canvas.height, tan = Math.tan(0.6435011087932844 / 2);
      device.queue.writeBuffer(pickPixel, 0, new Uint32Array([Math.floor(x * targets.width), Math.floor(y * targets.height), 0, 0]));
      const encoder = device.createCommandEncoder(), pass = encoder.beginComputePass(), read = device.createBuffer({ size: 16, usage: B.COPY_DST | B.MAP_READ });
      pass.setPipeline(pickPipe); pass.setBindGroup(0, targets.pick); pass.dispatchWorkgroups(1); pass.end(); encoder.copyBufferToBuffer(pickOut, 0, read, 0, 16); device.queue.submit([encoder.finish()]);
      try { await read.mapAsync(GPUMapMode.READ); } catch { return null; }
      const [depth, kind] = new Float32Array(read.getMappedRange()); read.destroy();
      if (!(depth > 0)) return null;
      const d = NEAR / depth, u = (x * 2 - 1) * tan * aspect, v = (1 - y * 2) * tan;
      return { kind: Math.round(kind), place: pose.eye.map((value, i) => value + (pose.forward[i] + pose.right[i] * u + pose.up[i] * v) * d) };
    },
    close() { closed = true; device.destroy(); },
  };
}
