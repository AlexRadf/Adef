// three.js helpers: flat-shaded low-poly materials, text labels, sky, water, rocks, particles.
// The look is painterly and soft: gradient skies, heavy coloured fog, warm interior light.
import * as THREE from '../../vendor/three.module.js';
import { rng } from './engine.js';

export { THREE };

const mats = new Map();
export function mat(color, opts = {}) {
  const key = color + JSON.stringify(opts);
  if (!opts.unique && mats.has(key)) return mats.get(key);
  const m = opts.basic
    ? new THREE.MeshBasicMaterial({ color, transparent: !!opts.opacity, opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide, fog: opts.fog ?? true, depthWrite: opts.depthWrite ?? true })
    : new THREE.MeshLambertMaterial({ color, flatShading: true, emissive: opts.emissive ?? 0x000000, emissiveIntensity: opts.ei ?? 1, transparent: !!opts.opacity, opacity: opts.opacity ?? 1, side: opts.side ?? THREE.FrontSide });
  m.userData.shared = !opts.unique;
  if (!opts.unique) mats.set(key, m);
  return m;
}

export function box(w, h, d, color, opts) {
  const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), typeof color === 'object' && color.isMaterial ? color : mat(color, opts));
  return m;
}
// A box whose bottom sits at y (handier for building).
export function block(x, y, z, w, h, d, color, opts) {
  const m = box(w, h, d, color, opts);
  m.position.set(x, y + h / 2, z);
  return m;
}

export function textCanvas(lines, { w = 512, h = 128, fg = '#ff3fd0', bg = '#1b1b1b', font = 'bold 40px "Courier New", monospace', border = fg, align = 'center', pad = 16 } = {}) {
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const g = c.getContext('2d');
  if (bg) { g.fillStyle = bg; g.fillRect(0, 0, w, h); }
  if (border) { g.strokeStyle = border; g.lineWidth = 6; g.strokeRect(3, 3, w - 6, h - 6); }
  g.fillStyle = fg; g.font = font; g.textAlign = align; g.textBaseline = 'middle';
  const arr = Array.isArray(lines) ? lines : [lines];
  const lh = h / (arr.length + 0.5);
  arr.forEach((l, i) => g.fillText(l, align === 'center' ? w / 2 : pad, lh * (i + 0.75), w - pad * 2));
  return c;
}
export function canvasTex(c) {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// A flat sign: a plane with text. Double-sided unless told otherwise.
export function sign(lines, w, h, opts = {}) {
  const px = opts.px || 160;
  const c = textCanvas(lines, { w: Math.round(w * px), h: Math.round(h * px), ...opts });
  const m = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: !opts.bg && opts.bg !== undefined, side: opts.side ?? THREE.DoubleSide, fog: opts.fog ?? true }));
  m.userData.canvas = c;
  return m;
}

// A solid debug label: a dark box with its text on every side.
export function labelBox(text, w, h, d, { fg = '#ff3fd0', bg = '#1b1b1b' } = {}) {
  const side = (a, b) => {
    const c = textCanvas(text, { w: Math.max(64, Math.round(a * 128)), h: Math.max(32, Math.round(b * 128)), fg, bg, border: fg, font: `bold ${Math.round(Math.min(b * 128 * 0.5, (a * 128 * 1.6) / Math.max(4, text.length)))}px "Courier New", monospace` });
    return new THREE.MeshBasicMaterial({ map: canvasTex(c) });
  };
  const sx = side(d, h), sz = side(w, h), sy = side(w, d);
  return new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [sx, sx, sy, sy, sz, sz]);
}

export function skyDome() {
  const geo = new THREE.SphereGeometry(500, 32, 16);
  const m = new THREE.ShaderMaterial({
    side: THREE.BackSide, depthWrite: false, fog: false,
    uniforms: { top: { value: new THREE.Color() }, horizon: { value: new THREE.Color() }, bottom: { value: new THREE.Color() }, seams: { value: 0 } },
    vertexShader: 'varying vec3 vP; void main(){ vP = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }',
    fragmentShader: `uniform vec3 top; uniform vec3 horizon; uniform vec3 bottom; uniform float seams; varying vec3 vP;
      void main(){
        float h = vP.y;
        vec3 c = h > 0.0 ? mix(horizon, top, pow(smoothstep(0.0, 0.55, h), 0.8)) : mix(horizon, bottom, smoothstep(0.0, 0.2, -h));
        float a = atan(vP.z, vP.x);
        float s = smoothstep(0.995, 1.0, abs(sin(a * 6.0))) * smoothstep(0.02, 0.3, h) * seams;
        gl_FragColor = vec4(c + s * vec3(0.25), 1.0);
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geo, m);
  mesh.renderOrder = -10;
  mesh.frustumCulled = false;
  return mesh;
}
export function setSky(dome, top, horizon, bottom, seams = 0) {
  const u = dome.material.uniforms;
  u.top.value.set(top); u.horizon.value.set(horizon); u.bottom.value.set(bottom); u.seams.value = seams;
}

export function stars(seed = 3, n = 500) {
  const r = rng(seed), pos = [];
  for (let i = 0; i < n; i++) {
    const a = r() * Math.PI * 2, y = 0.15 + r() * 0.85, rr = Math.sqrt(1 - y * y);
    pos.push(Math.cos(a) * rr * 450, y * 450, Math.sin(a) * rr * 450);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  const p = new THREE.Points(g, new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, fog: false, transparent: true, opacity: 0.85 }));
  p.frustumCulled = false;
  return p;
}

export function rock(radius, color, seed, squash = 1) {
  const g = new THREE.DodecahedronGeometry(radius, 0);
  const r = rng(seed);
  const p = g.attributes.position;
  const seen = new Map();
  for (let i = 0; i < p.count; i++) {
    const k = `${p.getX(i).toFixed(3)},${p.getY(i).toFixed(3)},${p.getZ(i).toFixed(3)}`;
    if (!seen.has(k)) seen.set(k, 0.75 + r() * 0.5);
    const s = seen.get(k);
    p.setXYZ(i, p.getX(i) * s, p.getY(i) * s * squash, p.getZ(i) * s);
  }
  g.computeVertexNormals();
  return new THREE.Mesh(g, mat(color));
}

// A falling-particle field that follows the camera (rain, snow, gale streaks).
export function particles(n = 1400) {
  const g = new THREE.BufferGeometry();
  const pos = new Float32Array(n * 3);
  const r = rng(11);
  for (let i = 0; i < n; i++) { pos[i * 3] = (r() - 0.5) * 40; pos[i * 3 + 1] = r() * 20; pos[i * 3 + 2] = (r() - 0.5) * 40; }
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  const m = new THREE.PointsMaterial({ color: 0xcfe0ff, size: 0.08, transparent: true, opacity: 0.7, depthWrite: false });
  const pts = new THREE.Points(g, m);
  pts.frustumCulled = false;
  pts.userData.kind = null;
  return pts;
}
export function tickParticles(pts, kind, cam, dt, windX = 0, windZ = 0) {
  pts.visible = !!kind;
  if (!kind) return;
  const p = pts.geometry.attributes.position, a = p.array;
  const fall = kind === 'snow' ? 1.2 : kind === 'gale' ? 0.5 : kind === 'storm' ? 22 : 14;
  const drift = kind === 'gale' ? 18 : kind === 'storm' ? 6 : kind === 'snow' ? 0.6 : 1;
  pts.material.size = kind === 'snow' ? 0.12 : kind === 'gale' ? 0.05 : 0.06;
  pts.material.color.set(kind === 'snow' ? 0xffffff : 0xb8cce8);
  for (let i = 0; i < a.length; i += 3) {
    a[i + 1] -= fall * dt;
    a[i] += (windX * drift + Math.sin(a[i + 1] + i) * (kind === 'snow' ? 0.4 : 0)) * dt;
    a[i + 2] += windZ * drift * dt;
    if (a[i + 1] < -2) a[i + 1] += 22;
    if (a[i] > 20) a[i] -= 40; if (a[i] < -20) a[i] += 40;
    if (a[i + 2] > 20) a[i + 2] -= 40; if (a[i + 2] < -20) a[i + 2] += 40;
  }
  p.needsUpdate = true;
  pts.position.set(cam.position.x, cam.position.y - 6, cam.position.z);
}

// Free everything a level built, except shared materials.
export function dispose(obj) {
  obj.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    const ms = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    for (const m of ms) {
      if (m.userData && m.userData.shared) continue;
      if (m.map) m.map.dispose();
      m.dispose();
    }
  });
}
