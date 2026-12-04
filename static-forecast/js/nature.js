// The outdoors kit: faceted terrain, grass that moves in the wind, low-poly pines,
// layered ridges on the horizon, faceted water, glows and chimney smoke.
// Everything is generated, so the game runs with no art files at all; assets.js lets an
// artist's models replace any of it.
import { THREE, canvasTex } from './gfx.js';
import { mergeGeometries } from '../../vendor/addons/BufferGeometryUtils.js';
import { rng } from './engine.js';

// Shared by every swaying thing. natureTick() advances it once a frame.
export const WIND = { uTime: { value: 0 }, uWind: { value: 0.25 }, uWindDir: { value: new THREE.Vector2(1, 0.3) } };
export function natureTick(t) { WIND.uTime.value = t; }
export function setWind(strength, bearingDeg = 270) {
  WIND.uWind.value = strength;
  // wind FROM a bearing blows toward the opposite side
  const b = (bearingDeg + 180) * Math.PI / 180;
  WIND.uWindDir.value.set(Math.sin(b), -Math.cos(b));
}

// ---------------------------------------------------------------- noise
function hash2(x, z, seed) { const h = Math.sin(x * 127.1 + z * 311.7 + seed * 74.7) * 43758.5453; return h - Math.floor(h); }
export function vnoise(x, z, seed = 0) {
  const xi = Math.floor(x), zi = Math.floor(z), xf = x - xi, zf = z - zi;
  const u = xf * xf * (3 - 2 * xf), v = zf * zf * (3 - 2 * zf);
  const a = hash2(xi, zi, seed), b = hash2(xi + 1, zi, seed), c = hash2(xi, zi + 1, seed), d = hash2(xi + 1, zi + 1, seed);
  return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
}
export const fbm = (x, z, seed = 0) => vnoise(x, z, seed) * 0.55 + vnoise(x * 2.1, z * 2.1, seed + 9) * 0.3 + vnoise(x * 4.3, z * 4.3, seed + 17) * 0.15;

const col = (c) => new THREE.Color(c);

// ---------------------------------------------------------------- terrain
// A faceted heightfield. colorAt(x, y, z, flatness, n) returns a THREE.Color for each triangle.
export function terrain({ size = 120, seg = 120, cx = 0, cz = 0, heightAt, colorAt }) {
  let g = new THREE.PlaneGeometry(size, size, seg, seg);
  g.rotateX(-Math.PI / 2);
  g = g.toNonIndexed();
  const p = g.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) + cx, z = p.getZ(i) + cz;
    p.setXYZ(i, x, heightAt(x, z), z);
  }
  const colors = new Float32Array(p.count * 3);
  const a = new THREE.Vector3(), b = new THREE.Vector3(), c = new THREE.Vector3(), n = new THREE.Vector3();
  for (let i = 0; i < p.count; i += 3) {
    a.fromBufferAttribute(p, i); b.fromBufferAttribute(p, i + 1); c.fromBufferAttribute(p, i + 2);
    n.subVectors(c, b).cross(a.clone().sub(b)).normalize();
    const mx = (a.x + b.x + c.x) / 3, my = (a.y + b.y + c.y) / 3, mz = (a.z + b.z + c.z) / 3;
    const k = colorAt(mx, my, mz, Math.abs(n.y), fbm(mx * 0.15, mz * 0.15, 3));
    for (let j = 0; j < 3; j++) { colors[(i + j) * 3] = k.r; colors[(i + j) * 3 + 1] = k.g; colors[(i + j) * 3 + 2] = k.b; }
  }
  g.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  g.computeVertexNormals();
  const m = new THREE.Mesh(g, new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }));
  m.userData.castShadow = false;
  return m;
}

// ---------------------------------------------------------------- swaying (grass, trees)
function sway(material, amount = 1) {
  material.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WIND);
    sh.uniforms.uSwayAmt = { value: amount };
    sh.vertexShader = 'uniform float uTime; uniform float uWind; uniform vec2 uWindDir; uniform float uSwayAmt;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      {
        #ifdef USE_INSTANCING
          vec3 wp = (instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
        #else
          vec3 wp = vec3(0.0);
        #endif
        float h = max(position.y, 0.0) * uSwayAmt;
        float w = sin(uTime * 1.9 + wp.x * 0.45 + wp.z * 0.35) * 0.6 + sin(uTime * 3.7 + wp.x * 1.3) * 0.25 + 0.6;
        #ifdef USE_INSTANCING
          vec3 dl = (inverse(mat3(instanceMatrix)) * vec3(uWindDir.x, 0.0, uWindDir.y));
        #else
          vec3 dl = vec3(uWindDir.x, 0.0, uWindDir.y);
        #endif
        transformed += normalize(dl) * h * h * uWind * w;
      }`);
  };
  material.customProgramCacheKey = () => 'sway' + amount;
  return material;
}

// A tuft: five blades, dark at the root and light at the tip.
function tuftGeometry() {
  const pos = [], colr = [];
  const r = rng(4);
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + r() * 0.6, w = 0.03 + r() * 0.02, h = 0.2 + r() * 0.2, lean = 0.05 + r() * 0.08;
    const ca = Math.cos(a), sa = Math.sin(a), ox = ca * 0.05, oz = sa * 0.05;
    pos.push(ox - sa * w, 0, oz + ca * w, ox + sa * w, 0, oz - ca * w, ox + ca * lean, h, oz + sa * lean);
    colr.push(0.6, 0.6, 0.55, 0.6, 0.6, 0.55, 1.2, 1.2, 1.08);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.Float32BufferAttribute(colr, 3));
  g.computeVertexNormals();
  // point the normals up so blades are lit like the ground they grow from
  const nn = g.attributes.normal; for (let i = 0; i < nn.count; i++) nn.setXYZ(i, 0, 1, 0);
  return g;
}

// points: [[x, y, z, scale, colour], ...]
export function grass(points) {
  const m = sway(new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide }), 1.6);
  const mesh = new THREE.InstancedMesh(tuftGeometry(), m, points.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  points.forEach(([x, y, z, s, k], i) => {
    o.position.set(x, y, z); o.rotation.set(0, (i * 2.399) % (Math.PI * 2), 0); o.scale.setScalar(s); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set(k));
  });
  mesh.userData.castShadow = false;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------------------------------------------------------------- pines
let pineGeo = null;
function pineGeometry() {
  if (pineGeo) return pineGeo;
  const parts = [];
  const paint = (g, c) => { g = g.toNonIndexed(); const k = col(c), n = g.attributes.position.count, a = new Float32Array(n * 3); for (let i = 0; i < n; i++) { a[i * 3] = k.r; a[i * 3 + 1] = k.g; a[i * 3 + 2] = k.b; } g.setAttribute('color', new THREE.BufferAttribute(a, 3)); g.deleteAttribute('uv'); return g; };
  const trunk = new THREE.CylinderGeometry(0.09, 0.16, 1.4, 5); trunk.translate(0, 0.7, 0); parts.push(paint(trunk, '#4a3426'));
  const tiers = [[1.25, 1.7, 0.9], [1.0, 1.5, 1.8], [0.75, 1.3, 2.6], [0.45, 1.1, 3.3]];
  tiers.forEach(([r, h, y], i) => { const cone = new THREE.ConeGeometry(r, h, 7); cone.rotateY(i * 0.7); cone.translate(0, y + h / 2 - 0.2, 0); parts.push(paint(cone, ['#3a5a3c', '#41643f', '#4a6e44', '#557a4a'][i])); });
  pineGeo = mergeGeometries(parts);
  pineGeo.computeVertexNormals();
  return pineGeo;
}
// spots: [[x, y, z, scale, tint], ...] — one draw call for the lot.
export function pines(spots) {
  const m = sway(new THREE.MeshLambertMaterial({ vertexColors: true, flatShading: true }), 0.12);
  const mesh = new THREE.InstancedMesh(pineGeometry(), m, spots.length);
  const o = new THREE.Object3D(), c = new THREE.Color();
  spots.forEach(([x, y, z, s, k], i) => {
    o.position.set(x, y, z); o.rotation.set(0, i * 1.7, 0); o.scale.set(s, s * (0.9 + ((i * 37) % 10) / 30), s); o.updateMatrix();
    mesh.setMatrixAt(i, o.matrix); mesh.setColorAt(i, c.set(k || '#ffffff'));
  });
  return mesh;
}

// ---------------------------------------------------------------- the far horizon
// A ring of ridges, with a ragged treeline along the top. The post-process fog does the rest.
export function ridges({ radius = 240, seg = 160, hMin = 15, hMax = 60, seed = 1, color = '#2a2a34', trees = true, gaps = [] }) {
  const group = new THREE.Group();
  const pos = [], tops = [];
  const H = (a) => {
    const t = a / (Math.PI * 2) * 12;
    let h = fbm(t, seed * 3.7, seed);
    for (const [ga, gw] of gaps) { const d = Math.abs(((a - ga + Math.PI * 3) % (Math.PI * 2)) - Math.PI); if (d < gw) h *= d / gw; }
    return hMin + (hMax - hMin) * h;
  };
  for (let i = 0; i < seg; i++) {
    const a0 = (i / seg) * Math.PI * 2, a1 = ((i + 1) / seg) * Math.PI * 2;
    const r0 = radius * (0.92 + vnoise(i * 0.3, seed, seed) * 0.16), r1 = radius * (0.92 + vnoise((i + 1) * 0.3, seed, seed) * 0.16);
    const x0 = Math.cos(a0) * r0, z0 = Math.sin(a0) * r0, x1 = Math.cos(a1) * r1, z1 = Math.sin(a1) * r1;
    const h0 = H(a0), h1 = H(a1);
    pos.push(x0, -4, z0, x1, -4, z1, x1, h1, z1, x0, -4, z0, x1, h1, z1, x0, h0, z0);
    tops.push([x0, h0, z0]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.computeVertexNormals();
  const mesh = new THREE.Mesh(g, new THREE.MeshBasicMaterial({ color, side: THREE.DoubleSide }));
  mesh.userData.noShadow = true;
  group.add(mesh);
  if (trees) {
    const r = rng(seed * 13), cone = new THREE.ConeGeometry(1, 1, 5);
    const n = tops.length * 3;
    const inst = new THREE.InstancedMesh(cone, new THREE.MeshBasicMaterial({ color }), n);
    const o = new THREE.Object3D();
    for (let i = 0; i < n; i++) {
      const [x, h, z] = tops[Math.floor(i / 3)];
      const s = radius / 240;
      o.position.set(x + (r() - 0.5) * 4 * s, h + 2 * s, z + (r() - 0.5) * 4 * s);
      o.scale.set((1.2 + r()) * s, (5 + r() * 6) * s, (1.2 + r()) * s);
      o.updateMatrix(); inst.setMatrixAt(i, o.matrix);
    }
    inst.userData.noShadow = true;
    group.add(inst);
  }
  return group;
}

// ---------------------------------------------------------------- water
// Faceted, gently heaving, catching the light of whatever is low in the sky.
export function water({ size = 900, seg = 90, color = '#1d3a4a', glint = '#ffb070', opacity = 0.86, amp = 0.12 }) {
  const g = new THREE.PlaneGeometry(size, size, seg, seg);
  const m = new THREE.MeshPhongMaterial({ color, specular: glint, shininess: 26, flatShading: true, transparent: opacity < 1, opacity, depthWrite: true });
  m.onBeforeCompile = (sh) => {
    Object.assign(sh.uniforms, WIND);
    sh.uniforms.uAmp = { value: amp };
    sh.vertexShader = 'uniform float uTime; uniform float uAmp;\n' + sh.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>
      float dd = length(position.xy);
      float fade = smoothstep(${(size * 0.5).toFixed(1)}, 20.0, dd);
      transformed.z += (sin(position.x * 0.35 + uTime * 1.1) * 0.5 + sin(position.y * 0.27 - uTime * 0.8) * 0.5 + sin((position.x + position.y) * 0.9 + uTime * 1.7) * 0.25) * uAmp * fade;`);
  };
  m.customProgramCacheKey = () => 'water';
  const mesh = new THREE.Mesh(g, m);
  mesh.rotation.x = -Math.PI / 2;
  mesh.userData.noShadow = true;
  return mesh;
}

// ---------------------------------------------------------------- light glows and smoke
let glowTex = null;
function glowTexture() {
  if (glowTex) return glowTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.25, 'rgba(255,255,255,0.45)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  glowTex = canvasTex(c);
  return glowTex;
}
export function halo(color, size = 1, opacity = 0.7) {
  const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: glowTexture(), color, transparent: true, opacity, blending: THREE.AdditiveBlending, depthWrite: false, fog: false }));
  s.scale.setScalar(size);
  s.userData.noShadow = true;
  return s;
}

let puffTex = null;
function puffTexture() {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d'), gr = g.createRadialGradient(32, 32, 4, 32, 32, 30);
  gr.addColorStop(0, 'rgba(255,255,255,0.9)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
  puffTex = canvasTex(c);
  return puffTex;
}
// Smoke from a chimney. Call .tick(dt) each frame.
export function smoke(color = '#c8c0b8', n = 10) {
  const grp = new THREE.Group(), puffs = [];
  for (let i = 0; i < n; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puffTexture(), color, transparent: true, opacity: 0, depthWrite: false }));
    s.userData.t = i / n; grp.add(s); puffs.push(s);
  }
  grp.tick = (dt, wx = 0.4, wz = 0) => {
    for (const s of puffs) {
      s.userData.t = (s.userData.t + dt * 0.12) % 1;
      const t = s.userData.t;
      s.position.set(wx * t * 3.5, t * 3.2, wz * t * 3.5);
      s.scale.setScalar(0.35 + t * 1.6);
      s.material.opacity = Math.sin(t * Math.PI) * 0.45;
    }
  };
  return grp;
}
