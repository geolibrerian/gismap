// One shader for every point cloud. Colours, class filters and elevation cuts are uniforms, so a
// style change redraws at once without touching the points.
import { ELEVATION_RAMP, RETURN_COLORS, classTexels, rgbOf } from "../../pointcloud-color.js?v=0.108.0-captures";

const MODES = { rgb: 0, classification: 1, elevation: 2, intensity: 3, returns: 4 };
const FAR = 1e9;

const VERTEX = `
attribute vec4 aColor;   // red, green, blue, class
attribute vec4 aDetail;  // intensity high and low byte, return number, number of returns
uniform float uSize, uReveal, uLift;
uniform int uMode;
uniform vec2 uRange, uCut;
uniform vec3 uRamp[7], uReturns[4];
uniform sampler2D uClasses;
varying vec3 vColor;

vec3 ramp(float t) {
  float at = clamp(t, 0.0, 1.0) * 6.0;
  int i = int(min(floor(at), 5.0));
  return mix(uRamp[i], uRamp[i + 1], at - float(i));
}

void main() {
  vec4 kind = texture2D(uClasses, vec2((aColor.a * 255.0 + 0.5) / 256.0, 0.5));
  float z = position.z;
  if (kind.a < 0.5 || z < uCut.x || z > uCut.y || z > uReveal) { gl_Position = vec4(2.0, 2.0, 2.0, 1.0); gl_PointSize = 1.0; vColor = vec3(0.0); return; }
  float span = max(uRange.y - uRange.x, 1e-6);
  if (uMode == 0) vColor = aColor.rgb;
  else if (uMode == 1) vColor = kind.rgb;
  else if (uMode == 2) vColor = ramp((z - uRange.x) / span);
  else if (uMode == 3) vColor = vec3(0.15 + 0.85 * clamp(((aDetail.x * 256.0 + aDetail.y) * 255.0 - uRange.x) / span, 0.0, 1.0));
  else {
    float number = floor(aDetail.z * 255.0 + 0.5), total = floor(aDetail.w * 255.0 + 0.5);
    vColor = total <= 1.0 ? uReturns[0] : number <= 1.0 ? uReturns[1] : number < total ? uReturns[2] : uReturns[3];
  }
  gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  // Ground points lie on the terrain surface: a small nudge towards the viewer keeps them from flickering through it.
  gl_Position.z -= uLift * gl_Position.w;
  gl_PointSize = uSize;
}`;

const FRAGMENT = `
uniform float uOpacity;
uniform bool uRound;
varying vec3 vColor;
void main() {
  if (uRound) { vec2 at = gl_PointCoord - 0.5; if (dot(at, at) > 0.25) discard; }
  gl_FragColor = vec4(vColor * uOpacity, uOpacity);
}`;

/** { material, apply(options, mode, range), dispose } for one point cloud layer. */
export function createPointMaterial(THREE) {
  const classes = new THREE.DataTexture(classTexels(), 256, 1);
  classes.needsUpdate = true;
  const colors = (list) => list.map((hex) => new THREE.Vector3(...rgbOf(hex)));
  const material = new THREE.ShaderMaterial({
    vertexShader: VERTEX, fragmentShader: FRAGMENT, transparent: true, premultipliedAlpha: true,
    uniforms: {
      uSize: { value: 2 }, uReveal: { value: FAR }, uLift: { value: 0 }, uMode: { value: 2 }, uRound: { value: false }, uOpacity: { value: 1 },
      uRange: { value: new THREE.Vector2(0, 1) }, uCut: { value: new THREE.Vector2(-FAR, FAR) },
      uRamp: { value: colors(ELEVATION_RAMP) }, uReturns: { value: colors(RETURN_COLORS.map(([, color]) => color)) }, uClasses: { value: classes },
    },
  });
  const { uniforms } = material;
  return {
    material,
    apply(options, mode, range) {
      uniforms.uSize.value = options.pointSize;
      uniforms.uRound.value = options.pointShape === "circle";
      uniforms.uMode.value = MODES[mode] ?? MODES.elevation;
      uniforms.uRange.value.set(...range);
      uniforms.uCut.value.set(options.elevationRange?.[0] ?? -FAR, options.elevationRange?.[1] ?? FAR);
      classes.image.data.set(classTexels(options));
      classes.needsUpdate = true;
    },
    dispose() { classes.dispose(); material.dispose(); },
  };
}

/** A placed chunk (js/pointcloud-read.js placePoints) as three.js points. */
export function pointsObject(THREE, chunk, material) {
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(chunk.positions, 3));
  geometry.setAttribute("aColor", new THREE.BufferAttribute(chunk.colors, 4, true));
  geometry.setAttribute("aDetail", new THREE.BufferAttribute(chunk.details, 4, true));
  const points = new THREE.Points(geometry, material);
  // The map decides what is in view (js/pointcloud-octree.js); three.js has no camera position here.
  points.frustumCulled = false;
  return points;
}
