// Every first-person space. A level is
// { id, group, solids, things, gdir, spawn:{x,y,z,yaw}, sky, fog, heightAt?, ladder?, update(G,dt) }.
// Units are metres. North is -z, east is +x. yaw 0 faces north.
import { THREE, mat, box, block, sign, labelBox, rock, textCanvas, canvasTex } from './gfx.js';
import { solid, solidAt } from './physics3d.js';
import { rng, hashStr, clamp } from './engine.js';
import { morseLampAt } from './browser.js';
import { terrain, grass, pines, ridges, water, halo, smoke, fbm, setWind } from './nature.js';
import { slot, instancedSlot } from './assets.js';
import { NIGHTS, NOTES, CREDIT_LINES } from './data.js';

const PI = Math.PI, D2R = PI / 180;
export const yawFor = (bearing) => -bearing * D2R;
export const nightData = (G) => NIGHTS[clamp(G.save.night, 1, 5) - 1];
const smooth = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const hex = (a) => '#' + a.map((v) => v.toString(16).padStart(2, '0')).join('');
const mix = (a, b, t) => { const c = new THREE.Color(a).lerp(new THREE.Color(b), t); return '#' + c.getHexString(); };

function base(id, o = {}) {
  return {
    id, group: new THREE.Group(), solids: [], things: [], gdir: 1,
    spawn: { x: 0, y: 0, z: 0, yaw: 0 },
    sky: { top: '#202030', horizon: '#404050', bottom: '#101018', seams: 0 },
    fog: { color: '#404050', near: 10, far: 120 },
    hemi: ['#8090b0', '#302820', 1.4], moon: ['#c8d4ff', 0.9, [-30, 40, 20]], stars: false, weather: null,
    ...o,
  };
}
const add = (L, m) => { L.group.add(m); return m; };
// a solid block with a mesh
function wall(L, x, y, z, w, h, d, color, so = {}, mo) {
  const m = add(L, block(x, y, z, w, h, d, color, mo));
  const s = solidAt(x, y, z, w, h, d, so);
  s.mesh = m;
  L.solids.push(s);
  return s;
}
// Everything added to the level since `mark` becomes a replaceable slot (see assets.js).
// Lights and anything marked keep stay visible when a model takes over.
const mark = (L) => L.group.children.length;
function toSlot(L, m, id, at = [0, 0, 0], rotY = 0) {
  const moved = L.group.children.slice(m);
  const g = slot(L.group, id, { at, rotY });
  for (const o of moved) { if (o.isLight) o.userData.keep = true; g.add(o); }
  return g;
}
function thing(L, min, max, prompt, act, when) {
  const t = { min, max, prompt, act, when };
  L.things.push(t);
  return t;
}
// A paper note you can read. It's a small white sheet with scribbled lines.
function note(L, x, y, z, title, text, { rotY = 0, flat = false, act } = {}) {
  const c = document.createElement('canvas'); c.width = 64; c.height = 80;
  const g = c.getContext('2d'); g.fillStyle = '#efe6cf'; g.fillRect(0, 0, 64, 80); g.fillStyle = '#4a4a6a';
  for (let i = 0; i < 9; i++) g.fillRect(6, 8 + i * 7, 30 + ((i * 37) % 22), 2);
  const m = new THREE.Mesh(new THREE.PlaneGeometry(0.32, 0.4), new THREE.MeshBasicMaterial({ map: canvasTex(c), side: THREE.DoubleSide }));
  m.position.set(x, y, z);
  if (flat) m.rotation.x = -PI / 2; else m.rotation.y = rotY;
  add(L, m);
  return thing(L, [x - 0.45, y - 0.45, z - 0.45], [x + 0.45, y + 0.45, z + 0.45], 'Read the note',
    act || ((G) => G.ui.card({ title, lines: [typeof text === 'function' ? text(G) : text] })));
}
function light(L, color, intensity, dist, x, y, z) {
  const l = new THREE.PointLight(color, intensity, dist, 1.6);
  l.position.set(x, y, z);
  add(L, l);
  return l;
}
function figure(color = '#7a8aa0', opacity = 1) {
  const g = new THREE.Group();
  const m = new THREE.MeshLambertMaterial({ color, flatShading: true, transparent: opacity < 1, opacity });
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.24, 0.7, 6), m); body.position.y = 0.85;
  const head = new THREE.Mesh(new THREE.IcosahedronGeometry(0.14, 0), new THREE.MeshLambertMaterial({ color: '#e8c39e', flatShading: true, transparent: opacity < 1, opacity })); head.position.y = 1.35;
  const legs = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.5, 0.22), m); legs.position.y = 0.3;
  g.add(body, head, legs);
  const sl = slot(g, 'operator', { tint: color, opacity });
  for (const c of [body, head, legs]) sl.add(c);
  return g;
}
function screenTex(lines, w = 256, h = 192) {
  const c = textCanvas(lines, { w, h, fg: '#7fff9f', bg: '#031008', border: null, font: 'bold 22px "Courier New", monospace', align: 'left', pad: 14 });
  return c;
}
function checkerTex(a = '#8c8c8c', b = '#a3a3a3', n = 2) {
  const c = document.createElement('canvas'); c.width = c.height = 64;
  const g = c.getContext('2d');
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) { g.fillStyle = (x + y) % 2 ? a : b; g.fillRect(x * 64 / n, y * 64 / n, 64 / n, 64 / n); }
  const t = canvasTex(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.magFilter = THREE.NearestFilter;
  return t;
}

// ================================================================== Kelda Rock
const HORIZON = ['#d9875f', '#6fa3a0', '#8fa070', '#b0608a', '#5a6670'];
// Each night has its own light: where the low sun (or moon) sits, what colour it glows,
// and a colour grade over the whole picture.
const NIGHT_LOOK = [
  { glow: ['#ffb070', 1.0], grade: '#fff0e2', sun: [-40, 13, 24], sunCol: '#ffc890', sunI: 1.7 },
  { glow: ['#c8f0e0', 0.6], grade: '#f2fff9', sun: [-34, 18, -30], sunCol: '#d8f0ff', sunI: 1.4 },
  { glow: ['#f0e8a0', 0.65], grade: '#fbffea', sun: [32, 15, -34], sunCol: '#f8f0c0', sunI: 1.5 },
  { glow: ['#ff9ac0', 0.9], grade: '#fff0f6', sun: [40, 11, 20], sunCol: '#ffb8d0', sunI: 1.5 },
  { glow: ['#a0b0c0', 0.25], grade: '#eef2f6', sun: [-20, 40, 10], sunCol: '#b0c0d8', sunI: 0.6 },
];

export function island(G) {
  const s = G.save, night = s.night, wx = s.weather, nd = nightData(G), rebuild = !!G.rebuild;
  const top = rebuild ? '#3a2050' : hex(nd.sky);
  const hor = rebuild ? '#c05080' : HORIZON[night - 1];
  const L = base('island', {
    spawn: { x: 0, y: 0, z: 4.6, yaw: 0 },
    sky: { top, horizon: hor, bottom: mix(top, '#000000', 0.5), seams: wx === 'Clear' ? 1 : 0 },
    fog: { color: mix(hor, top, 0.55), near: 10, far: wx === 'Fog' ? 60 : 105 },
    hemi: [mix(hor, '#ffffff', 0.25), mix(top, '#000000', 0.2), night === 5 ? 0.8 : 1.05],
    moon: [rebuild ? '#ff90c0' : NIGHT_LOOK[night - 1].sunCol, NIGHT_LOOK[night - 1].sunI * (wx === 'Fog' ? 0.6 : 1), NIGHT_LOOK[night - 1].sun],
    stars: wx === 'Clear' || wx === 'Calm',
  });
  const NL = NIGHT_LOOK[night - 1];
  L.sky.glow = rebuild ? ['#ff60a0', 0.8] : [NL.glow[0], NL.glow[1] * (wx === 'Fog' ? 0.5 : 1)];
  L.look = { fogMax: wx === 'Fog' ? 1 : 0.97, fogBase: 0, fogFalloff: night === 5 || wx === 'Fog' ? 0.012 : 0.03, grade: rebuild ? '#ffe8f4' : NL.grade, sat: 1.1, contrast: 1.05, vignette: 0.55 };
  setWind(night === 5 ? 0.9 : wx === 'Gale' ? 1.0 : wx === 'Calm' ? 0.06 : 0.22, nd.wind);
  L.weather = night === 5 && !rebuild ? 'storm' : wx === 'Rain' ? 'rain' : wx === 'Showers' ? 'rain' : wx === 'Snow' ? 'snow' : wx === 'Gale' ? 'gale' : null;
  let fogR = night >= 3 ? 38 : 44;
  if (wx === 'Fog') fogR -= 4;
  if (wx === 'Clear') fogR += 4;
  if (s.settings.fogDistance === 'near') fogR -= 6;
  L.fogR = fogR;
  const plankLoose = night >= 2 && !rebuild;
  const hillAt = (x, z) => { const d = Math.hypot(x - 11, z + 7); return d < 7 ? 0.9 * smooth(1 - d / 7) : 0; };
  // gentle lumps in the turf, kept flat around the hut, the instruments and the mast
  const lumps = (x, z, r) => {
    const keep = Math.min(smooth((r - 9) / 4), smooth((Math.hypot(x - 11, z + 7) - 2) / 3), smooth((Math.hypot(x - 6, z - 9) - 1.5) / 2));
    return (fbm(x * 0.18, z * 0.18, 7) - 0.45) * 0.7 * keep;
  };
  L.heightAt = (x, z) => {
    if (x < -21 && x > -40 && Math.abs(z) < 4.5) return -6;
    const r = Math.hypot(x, z);
    if (r > 23) return -1.2 - smooth((r - 23) / 30) * 0.6 + (fbm(x * 0.07, z * 0.07, 2) - 0.5) * 0.5 * smooth((r - 26) / 10);
    return (r < 18 ? 0 : -1.2 * smooth((r - 18) / 5)) + hillAt(x, z) + lumps(x, z, r);
  };

  const col = (c) => new THREE.Color(c);
  const C = { rock: '#4b4652', grass: rebuild ? '#6a4a7a' : night === 3 ? '#56664a' : '#5a6a48', sand: '#6d6656', wall: rebuild ? '#b89ac8' : '#cdbd9d', roof: '#8a3a2a', wood: '#6b4a32', dark: '#2e2a28', metal: '#9aa0a8' };

  // ---- the rock, the flats, the sea
  const snow = wx === 'Snow';
  const pal = {
    grass: col(C.grass), grass2: col(rebuild ? '#8a5a9a' : night === 3 ? '#6e7a4c' : '#76824e'), heather: col('#6a4a62'),
    rock: col(C.rock), sand: col('#8a7d62'), wet: col('#4d4a40'), snow: col('#dde4ec'),
  };
  L.terrain = add(L, terrain({
    size: 140, seg: 140, heightAt: L.heightAt,
    colorAt: (x, y, z, flat, n) => {
      const r = Math.hypot(x, z);
      let c;
      if (flat < 0.82) c = pal.rock.clone().lerp(pal.wet, n * 0.4);
      else if (r > 19.5 || y < -0.5) c = pal.sand.clone().lerp(pal.wet, smooth((r - 21) / 6) * 0.8 + (n - 0.5) * 0.3);
      else {
        c = pal.grass.clone().lerp(pal.grass2, smooth((n - 0.35) * 3));
        if (n > 0.66 && r > 6) c.lerp(pal.heather, smooth((n - 0.66) * 8) * 0.8);
      }
      if (snow && y > -0.9) c.lerp(pal.snow, flat > 0.82 ? 0.85 : 0.5);
      return c.multiplyScalar(0.92 + n * 0.16);
    },
  }));
  const chan = new THREE.Mesh(new THREE.PlaneGeometry(19, 9), mat('#05080c')); chan.rotation.x = -PI / 2; chan.position.set(-30.5, -1.2, 0); add(L, chan);
  const seaCol = rebuild ? '#5a2a4a' : snow ? '#7a8a98' : mix(top, '#1d3a4a', 0.6);
  L.sea = add(L, water({ color: seaCol, glint: rebuild ? '#ff80c0' : NL.glow[0], amp: night === 5 ? 0.35 : wx === 'Calm' ? 0.03 : 0.1 }));
  L.sea.position.y = -1.1;
  // the far coast, in layers; the post-process fog does the rest
  const ridgeCol = mix(top, '#000000', 0.45);
  add(L, ridges({ radius: 230, hMin: 8, hMax: 34, seed: 3, color: mix(ridgeCol, hor, 0.15), gaps: [[nd.wind * D2R - PI / 2, 0.25]] }));
  add(L, ridges({ radius: 380, hMin: 30, hMax: 95, seed: 7, color: mix(ridgeCol, hor, 0.3) }));
  add(L, ridges({ radius: 560, hMin: 70, hMax: 170, seed: 11, color: mix(ridgeCol, hor, 0.45), trees: false }));
  // distant sea stacks in the fog
  { const r = rng(21); for (let i = 0; i < 9; i++) { const a = r() * PI * 2, d = 90 + r() * 80; const st = rock(6 + r() * 6, '#2c2a30', 30 + i, 2.2); st.position.set(Math.cos(a) * d, 4, Math.sin(a) * d); st.userData.noShadow = true; add(L, st); } }
  // shore rocks
  { const r = rng(9); for (let i = 0; i < 46; i++) { const a = r() * PI * 2, d = 17 + r() * 6; const x = Math.cos(a) * d, z = Math.sin(a) * d; if (x < -16 && Math.abs(z) < 3) continue; const rk = rock(0.4 + r() * 1.0, i % 3 ? C.rock : '#5a5560', 100 + i, 0.7); rk.position.set(x, L.heightAt(x, z) + 0.1, z); rk.rotation.y = r() * 6; add(L, rk); } }
  // grass and heather
  {
    const r = rng(31), pts = [];
    const clear = (x, z) => (Math.abs(x) < 4.4 && Math.abs(z) < 3.4) || (x < -15 && Math.abs(z) < 2.2) || Math.hypot(x + 7, z - 5) < 0.7 || Math.hypot(x + 4.5, z - 7) < 0.5 || Math.hypot(x - 5.5, z + 1.1) < 1.1 || (Math.abs(x) < 0.8 && z > 2.8 && z < 5.5);
    const gc = snow ? '#c8d0c8' : rebuild ? '#b080c0' : mix(C.grass, '#c8c080', 0.25);
    const hc = snow ? '#d0d0d8' : '#8a5a7a';
    for (let i = 0; i < 9000; i++) {
      const a = r() * PI * 2, d = Math.sqrt(r()) * 19.5, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (clear(x, z)) continue;
      const n = fbm(x * 0.15, z * 0.15, 3);
      if (d > 18.5 && r() < 0.6) continue;
      pts.push([x, L.heightAt(x, z) - 0.02, z, 0.55 + r() * 0.5 + n * 0.35, n > 0.66 && d > 6 ? hc : mix(gc, '#3a4a2a', r() * 0.35)]);
    }
    L.grass = add(L, instancedSlot(grass(pts), 'grass_tuft', true));
  }
  // a windbreak of pines the first keeper planted, north-west of the hut, and a few to the east
  {
    const r = rng(44), spots = [];
    const tryAt = (cx, cz, rad, n) => {
      for (let i = 0; i < n * 4 && n > 0; i++) {
        const a = r() * PI * 2, d = Math.sqrt(r()) * rad, x = cx + Math.cos(a) * d, z = cz + Math.sin(a) * d;
        if (Math.hypot(x, z) > 16.5 || spots.some((p) => Math.hypot(p[0] - x, p[2] - z) < 1.8)) continue;
        spots.push([x, L.heightAt(x, z) - 0.05, z, 0.8 + r() * 0.7, mix('#ffffff', snow ? '#e0e8f0' : '#c8d8b8', r() * 0.6)]); n--;
      }
    };
    tryAt(-11, -10, 4.5, 14); tryAt(14.5, 5, 2.5, 5); tryAt(-13, 9, 2.2, 3);
    const pm = add(L, instancedSlot(pines(spots), 'pine', true));
    pm.userData.castShadow = true;
    for (const [x, y, z, sc] of spots) L.solids.push(solidAt(x, y, z, 0.35 * sc, 3.5 * sc, 0.35 * sc));
  }
  // standing stone and fence posts along the path to the mast
  { const st = rock(0.7, '#5a5560', 77, 2.6); st.position.set(6, 1.2, 9); add(L, st); L.solids.push(solidAt(6, 0, 9, 1.1, 2.6, 1.1)); }
  for (let i = 0; i < 6; i++) { const x = 4.5 + i * 1.3, z = 2.5 - i * 1.6; add(L, block(x, L.heightAt(x, z), z, 0.12, 1.0, 0.12, C.wood)); }

  // ---- the dock (and the plank that stops being solid)
  let mk = mark(L);
  for (let x = -36; x < -18; x++) {
    const loose = x === -29 || x === -28;
    const so = loose ? { active: () => !plankLoose } : {};
    wall(L, x + 0.5, -0.12, 0, 0.94, 0.12, 1.8, loose && plankLoose ? '#7a5a3a' : C.wood, so);
  }
  for (let x = -36; x <= -18; x += 3) for (const z of [-0.95, 0.95]) add(L, block(x, -3, z, 0.18, 3.1, 0.18, '#3a2a20'));
  toSlot(L, mk, 'dock', [-27, 0, 0]);
  // boat
  L.boat = new THREE.Group();
  const boatSlot = slot(L.boat, 'boat');
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 1.1), mat('#5a3a24')); hull.position.y = 0.2; boatSlot.add(hull);
  const seat = block(0, 0.3, 0, 0.3, 0.1, 1.0, '#7a5a3a'); boatSlot.add(seat);
  L.oars = new THREE.Group(); slot(L.oars, 'oars').add(block(-0.3, 0.45, 0.6, 1.8, 0.05, 0.08, '#c9a26a'), block(-0.3, 0.45, -0.6, 1.8, 0.05, 0.08, '#c9a26a'));
  L.oars.visible = !!s.flags.quiet; L.boat.add(L.oars);
  L.boat.position.set(-37.6, -1.25, 1.7); add(L, L.boat);
  thing(L, [-37, -0.5, 0.2], [-35, 1.5, 3.2], 'Boat', (g) => g.useBoat(), () => !rebuild);

  // ---- the station hut
  mk = mark(L);
  wall(L, 0, 0, -2.9, 8, 2.6, 0.2, C.wall);
  wall(L, -2.3, 0, 2.9, 3.4, 2.6, 0.2, C.wall); wall(L, 2.3, 0, 2.9, 3.4, 2.6, 0.2, C.wall); wall(L, 0, 2.0, 2.9, 1.2, 0.6, 0.2, C.wall);
  wall(L, -3.9, 0, 0, 0.2, 2.6, 5.6, C.wall); wall(L, 3.9, 0, 0, 0.2, 2.6, 5.6, C.wall);
  wall(L, 0, 2.6, 0, 8.4, 0.15, 6.4, '#6a4c36');
  for (let x = -3.5; x <= 3.5; x += 1.75) add(L, block(x, 2.45, 0, 0.14, 0.15, 5.6, '#4a3424'));
  add(L, block(0, 0.001, 0, 7.6, 0.04, 5.6, '#7a5a40'));
  for (const sd of [-1, 1]) { const r = box(8.8, 0.15, 3.6, C.roof); r.position.set(0, 3.15, sd * 1.6); r.rotation.x = sd * 0.32; add(L, r); }
  add(L, block(0, 2.1, -0.02, 1.3, 0.02, 0.1, '#ffdd99', { emissive: '#ffaa55' })).position.z = 3.02;
  const win = add(L, box(0.05, 0.8, 1.2, '#ffc070', { emissive: '#ff9a40', ei: 0.8 })); win.position.set(4.01, 1.5, -0.5);
  // chimney over the stove
  add(L, block(-3.3, 2.7, -2.3, 0.45, 1.3, 0.45, '#7a6a5a')); add(L, block(-3.3, 4.0, -2.3, 0.55, 0.1, 0.55, '#5a4a3a'));
  toSlot(L, mk, 'hut');
  L.smoke = add(L, smoke(mix(hor, '#d0c8c0', 0.6))); L.smoke.position.set(-3.3, 4.1, -2.3);
  add(L, halo('#ffb060', 1.6, 0.55)).position.set(0, 2.18, 3.15);
  add(L, halo('#ff9a40', 2.2, 0.35)).position.set(4.15, 1.5, -0.5);
  L.lampIn = light(L, '#ffa050', 2.2, 7, 1.4, 1.6, -2.0);
  light(L, '#ffb070', 1.2, 6, 0, 2.3, 3.7);
  // barometer
  mk = mark(L);
  const baro = new THREE.Group();
  baro.add(new THREE.Mesh(new THREE.CylinderGeometry(0.22, 0.22, 0.06, 20), mat('#8a6a3a')));
  const face = new THREE.Mesh(new THREE.CylinderGeometry(0.18, 0.18, 0.07, 20), mat('#e8e0c8')); baro.add(face);
  L.needle = block(0, 0.04, 0.06, 0.02, 0.02, 0.14, '#222'); baro.add(L.needle);
  baro.rotation.x = PI / 2; baro.position.set(-2.6, 1.5, -2.76); add(L, baro);
  { const nh = new THREE.Group(); nh.rotation.copy(baro.rotation); nh.position.copy(baro.position); nh.add(L.needle); nh.userData.keep = true; add(L, nh); }
  toSlot(L, mk, 'barometer', [-2.6, 1.5, -2.76]);
  L.needle.rotation.y = ((nd.baro - 1000) / 25) * PI;
  thing(L, [-3, 1.1, -2.9], [-2.2, 1.9, -2.5], rebuild ? 'Read the barometre' : 'Read the barometer', (g) => g.readInstrument('baro', `Barometer: ${nd.baro} mb`));
  // bunk, stove and kettle
  mk = mark(L);
  wall(L, -3.3, 0, 1.1, 1.0, 0.45, 2.2, C.wood);
  add(L, block(-3.3, 0.45, 1.1, 0.95, 0.12, 2.1, '#8a8aa0')); add(L, block(-3.3, 0.57, 0.25, 0.6, 0.1, 0.35, '#ddd'));
  toSlot(L, mk, 'bunk', [-3.3, 0, 1.1]);
  thing(L, [-3.9, 0, 0], [-2.7, 1.0, 2.3], 'Sleep', (g) => g.sleep());
  mk = mark(L);
  wall(L, -3.3, 0, -2.3, 0.8, 0.8, 0.8, '#3a3a3a');
  add(L, block(-3.3, 0.8, -2.3, 0.25, 0.22, 0.25, '#a0a8b0'));
  toSlot(L, mk, 'stove', [-3.3, 0, -2.3]);
  add(L, halo('#ff7a30', 0.9, 0.35)).position.set(-3.3, 0.45, -1.88);
  // desk, terminal
  mk = mark(L);
  wall(L, 1.2, 0, -2.45, 2.0, 0.75, 0.7, C.wood);
  add(L, block(1.0, 0.75, -2.6, 0.6, 0.48, 0.48, '#c8c0a8'));
  L.screenCanvas = screenTex(['KELDA ROCK AWS', '', 'READY_']);
  L.screen = new THREE.Mesh(new THREE.PlaneGeometry(0.46, 0.34), new THREE.MeshBasicMaterial({ map: canvasTex(L.screenCanvas) }));
  L.screen.position.set(1.0, 1.0, -2.355); add(L, L.screen); L.screen.userData.keep = true;
  add(L, halo('#7fff9f', 0.9, 0.18)).position.set(1.0, 1.0, -2.3);
  add(L, block(1.0, 0.75, -2.2, 0.5, 0.03, 0.18, '#d8d0b8'));
  add(L, block(1.2, 0, -1.6, 0.45, 0.45, 0.45, '#5a4030'));
  toSlot(L, mk, 'desk', [1.2, 0, -2.45]);
  thing(L, [0.5, 0.7, -2.9], [1.5, 1.35, -2.1], 'Use the terminal', (g) => g.openTerminal());
  // the radio
  mk = mark(L);
  wall(L, 3.1, 0, -2.4, 0.9, 0.8, 0.8, C.wood);
  add(L, block(3.1, 0.8, -2.5, 0.6, 0.32, 0.36, '#3a3a3a'));
  add(L, block(3.0, 0.88, -2.31, 0.24, 0.16, 0.02, '#111'));
  add(L, block(3.3, 0.95, -2.31, 0.05, 0.05, 0.02, '#ff3030', { emissive: '#ff2020' }));
  add(L, block(3.3, 1.12, -2.55, 0.02, 0.6, 0.02, '#aaa'));
  toSlot(L, mk, 'radio', [3.1, 0, -2.4]);
  thing(L, [2.6, 0.75, -2.9], [3.6, 1.3, -2.0], 'Listen to the radio', (g) => g.useRadio());
  // the second operator, when there are two
  L.ghost = figure('#8a9ab8', 0.38); L.ghost.position.set(1.2, -0.3, -1.65); L.ghost.rotation.y = PI; add(L, L.ghost);

  // ---- outside instruments
  const sv = new THREE.Group();
  sv.add(block(0, 1.0, 0, 0.7, 0.6, 0.5, '#ecece4'));
  for (let i = 0; i < 4; i++) sv.add(block(0, 1.05 + i * 0.13, 0.26, 0.66, 0.04, 0.02, '#c8c8c0'));
  for (const [a, b] of [[-0.3, -0.2], [0.3, -0.2], [-0.3, 0.2], [0.3, 0.2]]) sv.add(block(a, 0, b, 0.05, 1.0, 0.05, '#999'));
  sv.position.set(-7, 0, 5); slot(L.group, 'stevenson_screen', { at: [-7, 0, 5] }).add(sv); L.solids.push(solidAt(-7, 0, 5, 0.75, 1.6, 0.55));
  thing(L, [-7.5, 0.8, 4.6], [-6.5, 1.8, 5.6], 'Read the thermometer', (g) => g.readInstrument('temp', `Thermometer: ${nd.temp}°C`));
  mk = mark(L);
  const gauge = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.5, 12), mat(C.metal)); gauge.position.set(-4.5, 0.25, 7); add(L, gauge);
  add(L, new THREE.Mesh(new THREE.CylinderGeometry(0.14, 0.1, 0.08, 12), mat('#b0b5bf'))).position.set(-4.5, 0.52, 7);
  toSlot(L, mk, 'rain_gauge', [-4.5, 0, 7]);
  thing(L, [-4.9, 0, 6.6], [-4.1, 0.9, 7.4], 'Read the rain gauge', (g) => g.readInstrument('rain', `Rain gauge: ${nd.rain.toFixed(1)} mm`));
  mk = mark(L);
  add(L, block(5.5, 0, -1.5, 0.6, 0.9, 0.6, '#7a3a2a')); add(L, block(5.5, 0, -0.7, 0.6, 0.9, 0.6, '#3a5a6a'));
  toSlot(L, mk, 'drums', [5.5, 0, -1.1]);
  L.solids.push(solidAt(5.5, 0, -1.1, 0.6, 0.9, 1.4));

  // ---- the mast
  const mb = L.heightAt(11, -7);
  L.mastBase = mb;
  mk = mark(L);
  add(L, block(11, mb, -7, 0.25, 14, 0.25, C.metal));
  for (let y = 0.4; y < 14; y += 0.35) add(L, block(11, mb + y, -6.82, 0.5, 0.04, 0.04, '#888'));
  for (const sx of [-0.25, 0.25]) add(L, block(11 + sx, mb, -6.82, 0.04, 14, 0.04, '#777'));
  toSlot(L, mk, 'mast', [11, mb, -7]);
  L.solids.push(solidAt(11, mb, -7, 0.3, 14, 0.3));
  L.ladder = { min: [10.5, mb - 0.2, -6.85], max: [11.5, mb + 18, -6.1], face: 'n' };
  L.cups = new THREE.Group();
  const cupSlot = slot(L.cups, 'anemometer');
  for (let i = 0; i < 3; i++) { const a = (i * 2 * PI) / 3; const arm = block(Math.cos(a) * 0.3, 0, Math.sin(a) * 0.3, 0.6, 0.03, 0.03, '#ddd'); arm.rotation.y = -a; cupSlot.add(arm); const cup = new THREE.Mesh(new THREE.SphereGeometry(0.08, 6, 4), mat('#eee')); cup.position.set(Math.cos(a) * 0.6, 0, Math.sin(a) * 0.6); cupSlot.add(cup); }
  L.cups.position.set(11, mb + 14.1, -7); add(L, L.cups);
  thing(L, [10.2, mb + 13, -7.8], [11.8, mb + 14.8, -6.2], 'Read the anemometer', (g) => g.readInstrument('wind', `Anemometer: wind from ${nd.wind}°, ${nd.knots} kn`));
  L.lamp = new THREE.Mesh(new THREE.SphereGeometry(0.16, 8, 6), mat('#554', { emissive: '#ffe680', ei: 0, unique: true }));
  L.lamp.position.set(11, mb + 14.45, -7); add(L, L.lamp);
  L.lampLight = light(L, '#ffe680', 0, 30, 11, mb + 14.6, -6.6);
  L.lampHalo = add(L, halo('#ffe680', 3, 0)); L.lampHalo.position.set(11, mb + 14.45, -7);
  for (const [ax, az] of [[17, -11], [5, -11], [11, -1]]) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(11, mb + 12, -7), new THREE.Vector3(ax, L.heightAt(ax, az), az)]);
    add(L, new THREE.Line(geo, new THREE.LineBasicMaterial({ color: '#777' })));
  }

  // ---- the fog wall
  const fc = document.createElement('canvas'); fc.width = 4; fc.height = 64;
  { const g = fc.getContext('2d'); const gr = g.createLinearGradient(0, 0, 0, 64); gr.addColorStop(0, 'rgba(255,255,255,0)'); gr.addColorStop(0.4, 'rgba(255,255,255,0.3)'); gr.addColorStop(0.75, 'rgba(255,255,255,0.9)'); gr.addColorStop(0.9, 'rgba(255,255,255,0.6)'); gr.addColorStop(1, 'rgba(255,255,255,0)'); g.fillStyle = gr; g.fillRect(0, 0, 4, 64); }
  const fogMat = new THREE.MeshBasicMaterial({ color: mix(L.fog.color, '#ffffff', 0.25), map: canvasTex(fc), transparent: true, opacity: wx === 'Fog' ? 0.8 : 0.5, side: THREE.DoubleSide, depthWrite: false, fog: false });
  for (const k of [0, 2, 4]) { const ring = new THREE.Mesh(new THREE.CylinderGeometry(fogR + k, fogR + k, 20, 64, 1, true), fogMat); ring.position.y = 7.6; add(L, ring); }

  L.update = (g, dt) => {
    const p = g.body, t = g.time;
    L.cups.rotation.y += dt * (night === 4 ? -9 : 2 + nd.knots / 8);
    const on = night === 5 ? morseLampAt(t) : Math.floor(t) % 4 === 0;
    L.lamp.material.emissiveIntensity = on ? 2 : 0; L.lampLight.intensity = on ? 12 : 0; L.lampHalo.material.opacity = on ? 0.9 : 0;
    L.smoke.tick(dt, Math.sin((nd.wind + 180) * D2R) * 0.5, -Math.cos((nd.wind + 180) * D2R) * 0.5);
    L.boat.position.y = -1.25 + Math.sin(t * 1.3) * 0.05; L.boat.rotation.z = Math.sin(t * 0.9) * 0.04;
    L.oars.visible = !!g.save.flags.quiet;
    L.ghost.visible = g.save.settings.operators === 2 && !g.broadcastSent;
    L.sea.position.y = -1.1 + Math.sin(t * 0.6) * 0.03;
    const key = `${g.broadcastSent}|${Math.floor(t * 2) % 2}`;
    if (key !== L.screenKey) {
      L.screenKey = key;
      const last = g.save.forecasts[g.save.forecasts.length - 1];
      const lines = g.broadcastSent ? ['KELDA ROCK AWS', `NIGHT ${night}`, 'SENT 00:00', `${last ? last.word.toUpperCase() : ''}`] : ['KELDA ROCK AWS', `NIGHT ${rebuild ? '?' : night}`, 'FORECAST DUE 00:00', Math.floor(t * 2) % 2 ? '>_' : '>'];
      const c = screenTex(lines); L.screenCanvas.getContext('2d').drawImage(c, 0, 0); L.screen.material.map.needsUpdate = true;
    }
    if (!p) return;
    // climbing past the top of the mast, on a clear night
    if (p.climb) {
      const cap = g.save.weather === 'Clear' && !rebuild ? mb + 17 : mb + 12.6;
      if (p.y > cap) p.y = cap;
      if (p.y > mb + 16.5) { g.go('sky', { msg: 'Past the top of the mast, the sky is a painted board, and there is a gap in it.' }); return; }
    }
    // the fog: walk out on tonight's wind bearing
    const r = Math.hypot(p.x, p.z);
    if (r > L.fogR && !rebuild) {
      const sp = Math.hypot(p.vx, p.vz);
      const heading = sp > 0.5 ? ((Math.atan2(p.vx, -p.vz) / D2R) + 360) % 360 : g.bearing();
      const want = nd.wind % 360;
      const diff = Math.abs(((heading - want + 540) % 360) - 180);
      if (diff <= 12) { g.go('foggap', { from: 'island' }); return; }
      const a = Math.atan2(p.z, p.x), rr = L.fogR - 14;
      p.x = Math.cos(a) * rr; p.z = Math.sin(a) * rr; p.y = L.heightAt(p.x, p.z) + 0.05; p.vx = p.vz = 0;
      g.yaw = Math.atan2(p.x, p.z); // face the island
      g.msg('You lose the path. The fog turns you round and walks you back.');
    } else if (r > L.fogR) { p.x *= 0.98; p.z *= 0.98; }
    // the sea, and the plank
    if (p.y < -2.6) {
      if (plankLoose && p.x > -30.1 && p.x < -26.9) { g.go('under', { msg: 'You fall through the plank. Under the island, the sea is the wrong way up.' }); return; }
      p.x = -17; p.y = 0.05; p.z = 0; p.vx = p.vy = p.vz = 0;
      g.msg('You haul yourself out of the channel, soaked.');
    }
    if (p.onGround) g.footprint(p.x, p.z);
  };
  return L;
}

// ================================================================== the Fog Gap
export function foggap(G) {
  const F = G.save.flags, wx = G.save.weather, nd = nightData(G);
  F.fogGapEntries = (F.fogGapEntries || 0) + 1;
  const entry = F.fogGapEntries;
  const L = base('foggap', {
    spawn: { x: -4, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#2b2b30', horizon: '#46464e', bottom: '#202024', seams: wx === 'Clear' ? 1 : 0 },
    fog: { color: '#3a3a40', near: 18, far: 90 },
    hemi: ['#c8c8d0', '#404048', 1.8], moon: ['#ffffff', 0.8, [20, 40, 10]],
  });
  L.weather = wx === 'Snow' ? 'snow' : wx === 'Rain' ? 'rain' : wx === 'Gale' ? 'gale' : null;
  L.snowT = wx === 'Snow' ? 60 : 0;
  if (wx === 'Gale') { const b = nd.wind * D2R; L.wind = [-Math.sin(b) * 5, Math.cos(b) * 5]; }
  const floorTex = checkerTex(); floorTex.repeat.set(20, 3);
  const floorMat = new THREE.MeshLambertMaterial({ map: floorTex });
  const floor = (x0, x1, z0, z1, top = 0) => {
    const w = x1 - x0, d = z1 - z0;
    const t = floorTex.clone(); t.needsUpdate = true; t.repeat.set(w / 2, d / 2);
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, 1, d), new THREE.MeshLambertMaterial({ map: t }));
    m.position.set((x0 + x1) / 2, top - 0.5, (z0 + z1) / 2); add(L, m);
    const s = solid(x0, top - 1, z0, x1, top, z1, { floor: true }); L.solids.push(s); return s;
  };
  void floorMat;
  floor(-6, 28, -5, 5); floor(28, 32, -1, 5); floor(28, 32, -5, -1, -0.8); floor(32, 38, -5, 5); floor(50, 82, -5, 5);
  // a fog curtain behind you: the way back
  add(L, block(-6.2, -1, 0, 0.1, 10, 10, '#c8ccd0', { basic: true, opacity: 0.85 }));

  const label = (text, x, y, z, w, h, d, so = {}) => {
    const m = labelBox(text, w, h, d); m.position.set(x, y + h / 2, z); add(L, m);
    const s = solidAt(x, y, z, w, h, d, so); s.mesh = m; L.solids.push(s); return s;
  };
  label('TODO: rocks', 4, 0, -3.5, 2, 0.8, 1);
  label('placeholder_sky', 6, 3.2, 3, 3, 0.6, 0.6);
  label(`sky_color = ${hex(nd.sky).toUpperCase()}`, 9, 2.4, -4.6, 4.4, 0.8, 0.4);

  // ---- Collision: On
  const wallS = wall(L, 16, 0, 0, 0.4, 8, 10, '#6c6c74', { active: () => !F.wallOff });
  const wallMat = wallS.mesh.material = new THREE.MeshLambertMaterial({ color: '#6c6c74', transparent: true, opacity: 1 });
  const push = label(F.wallOff ? 'collision: off' : 'collision: on', F.wallOff ? 15.0 : 11, 0, 0, 1.6, 0.6, 1.2);
  const setWall = () => { wallMat.opacity = F.wallOff ? 0.12 : 1; wallMat.wireframe = !!F.wallOff; };
  setWall();
  push.push = (axis, d) => {
    if (axis !== 'x' || F.wallOff) return false;
    const nx = clamp(push.min[0] + d, -4, 15.2);
    const dd = nx - push.min[0];
    push.min[0] += dd; push.max[0] += dd; push.mesh.position.x += dd;
    if (push.max[0] >= 15.85) {
      F.wallOff = true; G.persist(); setWall();
      L.group.remove(push.mesh); const m = labelBox('collision: off', 1.6, 0.6, 1.2); m.position.copy(push.mesh.position); push.mesh = m; add(L, m);
      G.audio.blip(880, 0.25, 'triangle'); G.msg('The label slides into the wall. The wall stops being a wall.');
    }
    return Math.abs(dd) > 1e-6;
  };

  // ---- the half-built station
  for (const [x, z] of [[18.2, -4.8], [25.8, -4.8], [18.2, -1.2], [25.8, -1.2]]) wall(L, x, 0, z, 0.2, 2.6, 0.2, '#9a8a70');
  wall(L, 22, 0, -4.9, 7.4, 1.2, 0.15, '#cdbd9d');
  wall(L, 20, 2.6, -3, 4, 0.15, 3.8, '#8a3a2a');
  wall(L, 22, 0, -4.3, 1.6, 0.75, 0.6, '#6b4a32');
  add(L, block(22, 0.75, -4.4, 0.55, 0.45, 0.45, '#c8c0a8'));
  const sc = screenTex(['STATION_02', '', entry > (F.halfSeenEntry || 1e9) ? 'TIDEWATER' : '...']);
  const scr = new THREE.Mesh(new THREE.PlaneGeometry(0.42, 0.32), new THREE.MeshBasicMaterial({ map: canvasTex(sc) })); scr.position.set(22, 0.98, -4.17); add(L, scr);
  light(L, '#7fff9f', 2, 4, 22, 1.2, -3.6);
  const lbl = sign('station_02 (incomplete)', 3, 0.35, { fg: '#ff3fd0', bg: null, border: null, font: 'bold 40px "Courier New", monospace' }); lbl.position.set(22, 3.2, -1.1); add(L, lbl);
  thing(L, [21.5, 0.7, -4.8], [22.5, 1.3, -3.9], 'Use the half-built terminal', (g) => {
    if (!F.halfSeenEntry) { F.halfSeenEntry = entry; g.persist(); g.ui.card({ title: 'Station 2', lines: [NOTES.halfStation] }); }
    else if (entry > F.halfSeenEntry) g.startTidewater();
    else g.msg('The screen is warm, and blank. Come back another time.');
  });
  // the pipe up from under the island
  add(L, new THREE.Mesh(new THREE.CylinderGeometry(0.6, 0.6, 0.4, 12), mat('#5a8a5a'))).position.set(17.2, 0.2, 3.8);

  // ---- fog banks: solid only when the forecast was Fog
  [[18.2, 0.8], [19.8, 1.6], [21.4, 2.4]].forEach(([x, top]) => {
    const m = add(L, block(x, top - 0.3, 2, 1.3, 0.3, 1.4, '#e0e4e8', { opacity: wx === 'Fog' ? 0.95 : 0.25, unique: true }));
    L.solids.push({ ...solidAt(x, top - 0.3, 2, 1.3, 0.3, 1.4), active: wx === 'Fog', mesh: m });
  });
  label('todo: roof', 23.6, 3.0, 2, 2.4, 0.2, 2);
  note(L, 23.6, 3.25, 2, 'Note', NOTES.fogLedge, { flat: true });

  // ---- the pool and the crate (Rain floats it)
  const crateTop = wx === 'Rain' ? 0.7 : 0.2;
  wall(L, 30, crateTop - 1, -3, 1, 1, 1, '#a77a44');
  if (wx === 'Rain') add(L, block(30, -0.8, -3, 4, 0.75, 4, '#2a5a8a', { opacity: 0.7 }));
  label('placeholder_cliff', 33, 0, -3.75, 2, 1.4, 2.5);
  note(L, 33, 1.42, -3.75, 'Note', NOTES.crateLedge, { flat: true });

  // ---- the Frozen Crossing
  const ice = wall(L, 44, -0.1, 0, 12, 0.1, 10, '#dff3ff', { active: () => L.snowT > 0 });
  add(L, block(44, -0.9, 0, 12, 0.4, 10, '#2a5a8a', { opacity: 0.85 }));
  const sea = sign('placeholder_sea', 6, 0.8, { fg: '#ffffff88', bg: null, border: null }); sea.rotation.x = -PI / 2; sea.position.set(44, -0.45, 3.5); add(L, sea);
  const crateA = wall(L, 43, -0.5, 0, 1, 0.8, 1, '#a77a44', { checkpoint: true });
  const crateB = wall(L, 47, -0.5, 0, 1, 0.8, 1, '#a77a44', { checkpoint: true });
  void crateA; void crateB;

  // ---- the Sentence Stair
  const last = G.save.forecasts[G.save.forecasts.length - 1];
  const words = (last && last.text ? last.text : 'no forecast yet').trim().split(/\s+/).filter(Boolean).slice(0, 8);
  words.forEach((w, i) => {
    const h = Math.max(1, Math.min(w.length, 12)) * 0.25;
    const m = labelBox(w, 0.9, h, 3, { fg: '#7fd7ff' }); const x = 64 - (words.length - i) + 0.5;
    m.position.set(x, h / 2, 0); add(L, m); L.solids.push(solidAt(x, 0, 0, 0.9, h, 3));
  });
  label('end_of_sentence', 66, 0, 0, 4, 1.25, 3);
  note(L, 66, 1.27, 0, 'Note', NOTES.stairTop, { flat: true, act: (g) => { F.stairTop = true; g.persist(); g.ui.card({ title: 'end_of_sentence', lines: [NOTES.stairTop] }); } });

  // ---- the real-fog door
  add(L, block(56, 0, -4.6, 1.4, 2.4, 0.2, '#444'));
  add(L, block(56, 0.05, -4.48, 1.0, 2.1, 0.05, G.realFog ? '#c8ccd0' : '#151515', { emissive: G.realFog ? '#888' : '#000' }));
  { const sg = sign('REAL FOG ONLY', 1.6, 0.3, { fg: '#ff3fd0', bg: '#111' }); sg.position.set(56, 2.65, -4.45); add(L, sg); }
  thing(L, [55.2, 0, -4.9], [56.8, 2.4, -4.0], 'Door marked REAL FOG ONLY', (g) => {
    if (g.realFog) g.ui.card({ title: 'Real fog', lines: ['The door opens. Outside the game, at 59°15\'N 4°37\'W, it really is foggy tonight.', 'Scratched into the frame: "You were here on a foggy night. So was I."'] });
    else g.msg('Locked. A plate reads: "Opens only when it is really foggy at Kelda Rock." It isn\'t, right now.');
  });

  // ---- the lifts (Calm holds them still)
  L.lifts = [70, 72, 74].map((x, i) => {
    const m = add(L, block(x, 0, 0, 1.4, 0.2, 1.4, '#ffd23f'));
    const s = { ...solidAt(x, 0, 0, 1.4, 0.2, 1.4), oneWay: true, mesh: m, still: 0.8 + i * 0.8, phase: i * 2.1 };
    L.solids.push(s); return s;
  });
  label('out_of_bounds', 77, 0, 0, 2, 3.2, 3);
  note(L, 77, 3.22, 0, 'Note', NOTES.alcove, { flat: true });
  label('world_end', 82, 0, 0, 0.4, 6, 10);

  L.update = (g, dt) => {
    const p = g.body;
    if (L.snowT > 0) { L.snowT = Math.max(0, L.snowT - dt); ice.mesh.visible = L.snowT > 0; }
    g.hudNote = L.snowT > 0 ? `FROZEN SEA — THAW IN ${Math.ceil(L.snowT)}s` : '';
    for (const s of L.lifts) {
      const top = wx === 'Calm' ? s.still : 1.65 + Math.sin(g.time * 2.2 + s.phase) * 1.35;
      s.dy = top - s.max[1]; s.min[1] = top - 0.2; s.max[1] = top; s.mesh.position.y = top - 0.1;
    }
    if (!p) return;
    if (p.onGround && p.ground && (p.ground.floor || (p.ground.checkpoint && L.snowT > 0))) L.safe = { x: p.x, y: p.y, z: p.z };
    if (p.y < -4) {
      const sf = L.safe && (L.safe.x < 38 || L.safe.x > 50 || L.snowT > 0) ? L.safe : { x: 35, y: 0, z: 0 };
      p.x = sf.x; p.y = sf.y + 0.05; p.z = sf.z; p.vx = p.vy = p.vz = 0;
      g.msg(wx === 'Snow' && L.snowT <= 0 ? 'The sea has thawed. It spits you back out.' : 'The placeholder sea spits you back out.');
    }
    if (p.x < -5.8) g.go('island', { fromFog: true, msg: 'You step back out of the fog onto the island.' });
  };
  return L;
}

// ================================================================== Under the Island (gravity points up)
export function under(G) {
  const rain = G.save.weather === 'Rain';
  const L = base('under', {
    gdir: -1,
    spawn: { x: 1, y: 2.3, z: 0, yaw: yawFor(90) },
    sky: { top: '#9ec8d8', horizon: '#2a5a70', bottom: '#04121c' },
    fog: { color: '#0e2c3c', near: 3, far: 36 },
    hemi: ['#9ed8e8', '#0a2030', 1.6], moon: ['#bfefff', 0.8, [0, 50, 0]],
  });
  L.water = rain ? -1 : 1.9;
  const surf = mat('#3a8aa0', { opacity: 0.6, unique: true, side: THREE.DoubleSide });
  for (const [x0, x1] of [[-2, 36], [38, 42]]) { const m = add(L, new THREE.Mesh(new THREE.BoxGeometry(x1 - x0, 0.6, 6), surf)); m.position.set((x0 + x1) / 2, 4.3, 0); L.solids.push(solid(x0, 4, -3, x1, 4.6, 3)); }
  for (const x of [10, 18, 26]) { const rk = rock(0.7, '#3a3f46', x, 0.7); rk.position.set(x, 3.75, 0); rk.scale.set(0.8, 0.8, 4.6); add(L, rk); L.solids.push(solid(x - 0.5, 3.4, -3, x + 0.5, 4, 3)); }
  L.solids.push(solid(-2, -6, -3.2, 42, 12, -3), solid(-2, -6, 3, 42, 12, 3.2), solid(-2.2, -6, -3, -2, 12, 3), solid(42, -6, -3, 42.2, 12, 3));
  // the island above the surface, seen through it
  const isl = new THREE.Mesh(new THREE.CylinderGeometry(14, 18, 2, 20), mat('#2a2830')); isl.position.set(18, 6, 0); add(L, isl);
  add(L, block(18, 7, 0, 6, 2.6, 4.5, '#8a7e6a')); add(L, block(26, 7, -3, 0.25, 12, 0.25, '#888'));
  const water = add(L, new THREE.Mesh(new THREE.BoxGeometry(46, 8, 7), mat('#0a3a52', { opacity: 0.85, unique: true })));
  water.position.set(20, L.water - 4, 0);
  for (let i = 0; i < 6; i++) { const f = block(0, 0, 0, 0.5, 0.15, 0.2, '#061820'); f.position.set(i * 7, L.water - 0.6 - (i % 3) * 0.5, -1 + (i % 2) * 2); add(L, f); }
  L.fish = L.group.children.slice(-6);
  { const sg = sign('exit', 1, 0.3, { fg: '#7fff9f', bg: null, border: null }); sg.position.set(37, 3.7, 0); sg.rotation.set(PI / 2, 0, 0); add(L, sg); }
  L.update = (g, dt) => {
    for (const f of L.fish) { f.position.x += dt * 0.8; if (f.position.x > 42) f.position.x = -2; }
    const p = g.body; if (!p) return;
    g.hudNote = rain ? '' : 'the tide is high. it would take rain to lower it.';
    if (p.y < L.water) { p.x = 1; p.y = 2.3; p.z = 0; p.vx = p.vy = p.vz = 0; g.msg('The tide takes you back. It is going the wrong way.'); }
    if (p.y > 5.2 && p.x > 35.8 && p.x < 38.2) g.go('foggap', { x: 17.5, y: 0.1, z: 3, yaw: yawFor(90), msg: 'You climb out of a pipe into the Fog Gap, from underneath.' });
  };
  return L;
}

// ================================================================== Inside the Sky (the stutter wall)
export function sky() {
  const L = base('sky', {
    spawn: { x: 0, y: 0, z: 2, yaw: 0 },
    sky: { top: '#3a3048', horizon: '#6a5a6a', bottom: '#2a2430' },
    fog: { color: '#4a3e4a', near: 10, far: 60 },
    hemi: ['#ffe0c0', '#403040', 1.6], moon: ['#ffd8b0', 0.8, [10, 30, 10]],
  });
  const dome = new THREE.Mesh(new THREE.SphereGeometry(18, 24, 12, 0, PI * 2, 0, PI / 2), mat('#cbbd9e', { side: THREE.BackSide }));
  add(L, dome);
  for (let i = 0; i < 12; i++) { const a = (i / 12) * PI * 2; const r = new THREE.Mesh(new THREE.TorusGeometry(17.7, 0.08, 4, 24, PI / 2), mat('#6a5a44')); r.rotation.set(0, a, PI / 2); add(L, r); }
  wall(L, 0, -0.5, 0, 36, 0.5, 36, '#b8aa8a');
  { const t = sign(['SKY_DOME.BMP', '(reverse side)'], 6, 1.6, { fg: '#7a6a54', bg: null, border: null }); t.position.set(0, 6, -17); add(L, t); }
  { const t = sign('S H E   S T A Y E D', 10, 1.5, { fg: '#8a7a64', bg: null, border: null }); t.position.set(-12, 9, -9); t.rotation.y = 0.9; add(L, t); }
  add(L, block(0, 0, 0, 0.25, 1.6, 0.25, '#bbb'));
  thing(L, [-0.8, 0, -0.8], [0.8, 1.8, 0.8], 'Climb back down the mast', (g) => g.go('island', { x: 11, y: g.level.mastBase || 0, z: -6.5, yaw: 0, climbTop: true }));
  for (let i = 0; i < 14; i++) {
    const a = i * 25 * D2R, x = Math.cos(a) * 7, z = Math.sin(a) * 7, top = 0.8 * (i + 1);
    const m = add(L, block(x, top - 0.15, z, 1.8, 0.15, 1.8, '#9a8a6a'));
    for (const dx of [-0.8, 0.8]) add(L, block(x + dx, 0, z, 0.08, top - 0.15, 0.08, '#6a5a44'));
    L.solids.push({ ...solidAt(x, top - 0.15, z, 1.8, 0.15, 1.8), oneWay: true, mesh: m });
    if (i === 2 || i === 6 || i === 10) note(L, x, top + 0.02, z, 'Painted note', NOTES.sky[(i - 2) / 4], { flat: true });
  }
  const dx = Math.cos(350 * D2R) * 7, dz = Math.sin(350 * D2R) * 7;
  const deck = add(L, block(dx, 11.85, dz - 1, 3, 0.15, 6, '#9a8a6a'));
  L.solids.push({ ...solidAt(dx, 11.85, dz - 1, 3, 0.15, 6), oneWay: true, mesh: deck });
  note(L, dx - 0.9, 12.02, dz - 3, 'Painted note', NOTES.sky[3], { flat: true });
  L.wall = wall(L, dx, 12, dz - 0.6, 4, 3.2, 0.2, '#e8dcf8');
  add(L, block(dx, 12, dz + 1.7, 1.2, 2.2, 0.12, '#111'));
  { const sg = sign('LOAD', 0.8, 0.25, { fg: '#7fd7ff', bg: '#000' }); sg.position.set(dx, 14.4, dz + 1.62); add(L, sg); }
  thing(L, [dx - 0.7, 12, dz + 1.2], [dx + 0.7, 14.2, dz + 2.1], 'Door', (g) => g.go('loadbar', { msg: 'The door opens onto a loading screen.' }));
  light(L, '#ffd8a0', 8, 30, 0, 14, 0);
  L.stutterT = 0;
  L.update = (g, dt) => {
    L.stutterT += dt;
    g.hudNote = g.freeze > 0 ? '‖ frame held' : '';
    if (L.stutterT >= 10) { L.stutterT = 0; g.freeze = 0.35; g.freezeKeys = new Set(); }
  };
  L.afterFreeze = (g, keys) => {
    const p = g.body, w = L.wall;
    if (!p || !keys.has('fwd')) return;
    if (p.y < w.min[1] - 0.2 || p.x < w.min[0] || p.x > w.max[0]) return;
    if (p.z < w.min[2] && w.min[2] - p.z < 1.0) { p.z = w.max[2] + 0.35; g.msg('You slip through the wall in the gap between frames.'); }
    else if (p.z > w.max[2] && p.z - w.max[2] < 1.0) p.z = w.min[2] - 0.35;
  };
  return L;
}

// ================================================================== the Loading Bar
export function loadbar() {
  const L = base('loadbar', {
    spawn: { x: -1, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#000000', horizon: '#020408', bottom: '#000000' },
    fog: { color: '#000000', near: 20, far: 70 },
    hemi: ['#7fd7ff', '#000000', 1.2],
  });
  const cyan = mat('#7fd7ff', { emissive: '#3aa0d0', ei: 0.8 });
  wall(L, -1, -0.4, 0, 2, 0.4, 1.4, cyan);
  L.fill = { ...solid(0, -0.4, -0.7, 0.3, 0, 0.7) };
  L.fillMesh = add(L, new THREE.Mesh(new THREE.BoxGeometry(1, 0.4, 1.4), cyan)); L.solids.push(L.fill);
  wall(L, 41.5, -0.4, 0, 3, 0.4, 1.4, '#333');
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(40.6, 0.8, 2)), new THREE.LineBasicMaterial({ color: '#7fd7ff' }));
  frame.position.set(20, -0.2, 0); add(L, frame);
  add(L, block(42.4, 0, 0, 0.2, 2.2, 1.2, '#111'));
  add(L, block(42.3, 0.05, 0, 0.05, 2.0, 1.0, '#7fd7ff', { emissive: '#1a5a7a' }));
  L.text = sign('LOADING', 8, 1, { fg: '#7fd7ff', bg: null, border: null, font: 'bold 60px "Courier New", monospace' });
  L.text.position.set(10, 3, -3); L.text.rotation.y = -0.25; add(L, L.text);
  thing(L, [41.6, 0, -0.8], [42.6, 2.2, 0.8], 'Door at the end of the bar', (g) => g.cutOptionsFound());
  L.update = (g, dt) => {
    const len = Math.min(40, L.fill.max[0] + 2.2 * dt);
    L.fill.max[0] = len; L.fillMesh.scale.x = len; L.fillMesh.position.set(len / 2, -0.2, 0);
    const pct = Math.floor((len / 40) * 100);
    if (pct !== L.pct) { L.pct = pct; const c = L.text.userData.canvas; const t = textCanvas(`LOADING KELDA_ROCK.DAT ... ${pct}%`, { w: c.width, h: c.height, fg: '#7fd7ff', bg: '#000', border: null, font: 'bold 60px "Courier New", monospace' }); c.getContext('2d').drawImage(t, 0, 0); L.text.material.map.needsUpdate = true; }
    const p = g.body; if (p && p.y < -6) { p.x = -1; p.y = 0; p.z = 0; p.vx = p.vy = p.vz = 0; }
  };
  return L;
}

// ================================================================== Below the Page
// Scroll the window past the game and the view drops out of it, into the dark under the
// page. Two cliffs, and a gap as wide as your browser window. Make the window narrower.
export const belowGap = () => clamp((innerWidth - 420) / 110, 1.4, 9);
export function below(G) {
  const L = base('below', {
    spawn: { x: -4, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#0d1117', horizon: '#2a3448', bottom: '#05070a', glow: ['#e0b030', 0.45], glowDir: [1, -0.05, 0] },
    fog: { color: '#141820', near: 12, far: 95 },
    look: { fogMax: 0.95, vignette: 0.55, grade: '#f4f6ff' },
    hemi: ['#b8c4d8', '#2a2a32', 1.7], moon: ['#ffe0b0', 1.5, [-20, 25, 15]],
  });
  L.belowPage = true;
  const cliff = (grp, x, y, w, h, d) => {
    const m = block(x, y - h, 0, w, h, d, '#3b3f46'); grp.add(m);
    const top = block(x, y - 0.12, 0, w + 0.05, 0.14, d + 0.05, '#4f6b45'); grp.add(top);
    const r = rng(Math.round(x * 10 + 99));
    for (let i = 0; i < w * 2; i++) { const root = block(x - w / 2 + r() * w, y - h - 0.2 - r() * 1.2, (r() - 0.5) * d, 0.05, 0.3 + r() * 1.2, 0.05, '#6a5a3a'); grp.add(root); }
  };
  // the near cliff: you
  cliff(L.group, -7, 0, 14, 6, 6); L.solids.push(solid(-14, -6, -3, 0, 0, 3));
  // the far side moves with the window's width
  L.right = new THREE.Group(); add(L, L.right);
  { const t = sign('below the window', 9, 1.2, { fg: '#ffffff70', bg: null, border: null, font: 'italic 80px Georgia, serif' }); t.position.set(9, 4.2, 0); t.rotation.y = -PI / 2; L.right.add(t); }
  L.right.add(halo('#e0b030', 6, 0.18)).position.set(24, -6, 0);
  const R = [];  // solids relative to the gap
  const rs = (x0, y0, z0, x1, y1, z1, o) => { const sd = solid(x0, y0, z0, x1, y1, z1, o); sd.rel = [x0, x1]; R.push(sd); L.solids.push(sd); return sd; };
  cliff(L.right, 4, 0, 8, 6, 6); rs(0, -6, -3, 8, 0, 3);
  [[9.5, -2.4], [12.5, -4.8], [15.5, -7.2]].forEach(([x, y]) => { cliff(L.right, x, y, 2.4, 0.4, 2.4); rs(x - 1.2, y - 0.4, -1.2, x + 1.2, y, 1.2, { oneWay: true }); });
  L.right.add(block(23, -9.8, 0, 9, 0.3, 4, '#1b2430'));
  rs(18.5, -10.1, -2, 27.5, -9.5, 2);
  { const t = sign('© 1994–1997 Halyard Interactive · Kelda Rock Automated Weather Station', 9, 0.9, { fg: '#8a94a0', bg: '#1b2430', border: null, font: '34px "Courier New", monospace' }); t.rotation.x = -PI / 2; t.position.set(23, -9.48, 0); L.right.add(t); }
  { const t = sign('▼ footer', 2.2, 0.6, { fg: '#ffffff66', bg: null, border: null, font: 'bold 60px "Courier New", monospace' }); t.position.set(9.5, -1.2, -1.4); t.rotation.y = -PI / 2; L.right.add(t); }
  L.gapSign = sign('gap', 5, 0.7, { fg: '#ffffff60', bg: null, border: null, font: 'bold 54px "Courier New", monospace' });
  L.gapSign.rotation.y = -PI / 2; L.gapSign.position.set(0, 1.5, 0); add(L, L.gapSign);
  const layout = () => {
    const gap = belowGap();
    L.gap = gap;
    L.right.position.x = gap;
    for (const sd of R) { sd.min[0] = sd.rel[0] + gap; sd.max[0] = sd.rel[1] + gap; }
    L.gapSign.position.x = gap / 2;
    const px = Math.round(innerWidth - 420);
    const c = L.gapSign.userData.canvas, t = textCanvas(gap > 3.6 ? `gap: ${px}px — too far` : `gap: ${px}px`, { w: c.width, h: c.height, fg: '#ffffff60', bg: '#141820', border: null, font: 'bold 54px "Courier New", monospace' });
    c.getContext('2d').drawImage(t, 0, 0); L.gapSign.material.map.needsUpdate = true;
  };
  layout();
  L.update = (g) => {
    if (Math.abs(belowGap() - L.gap) > 0.01) layout();
    const p = g.body;
    if (p && p.y < -26) {
      if (p.x > L.gap + 8) { g.lost404(); return; }
      p.x = -4; p.y = 0; p.z = 0; p.vx = p.vy = p.vz = 0;
      g.msg('You fall back up to the top of the cliff. Pages are like that.');
    }
  };
  return L;
}

// ================================================================== the loading screen, stood inside
// Between nights you wait on a progress bar in the dark. Stand still and it loads.
// Start walking and it stops to watch you, and the bar is a floor with a door at the end.
export function loading(G, opts = {}) {
  const dur = opts.dur || 2, then = opts.then;
  const L = base('loading', {
    spawn: { x: 0.6, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#000000', horizon: '#03070c', bottom: '#000000', glow: ['#7fd7ff', 0.25], glowDir: [1, 0.05, 0] },
    fog: { color: '#000000', near: 14, far: 80 },
    look: { fogMax: 1, vignette: 0.7, sat: 1.0 },
    hemi: ['#7fd7ff', '#000000', 0.9], moon: ['#7fd7ff', 0, [1, 1, 0]],
  });
  L.noClock = true; L.shadows = false; L.noHud = true;
  const LEN = 40;
  // the trough of the bar: dark glass you can walk on, with a bright frame
  wall(L, LEN / 2, -0.4, 0, LEN + 1.4, 0.4, 1.6, mat('#0a141c'));
  const frame = new THREE.LineSegments(new THREE.EdgesGeometry(new THREE.BoxGeometry(LEN + 1.4, 0.42, 1.62)), new THREE.LineBasicMaterial({ color: '#7fd7ff' }));
  frame.position.set(LEN / 2, -0.2, 0); add(L, frame);
  const cyan = mat('#7fd7ff', { emissive: '#3aa0d0', ei: 1.0, unique: true });
  L.fill = add(L, new THREE.Mesh(new THREE.BoxGeometry(1, 0.08, 1.4), cyan));
  L.fill.position.set(0, 0.005, 0);
  L.edge = add(L, halo('#7fd7ff', 2.4, 0.5));
  // the door at the end, and the title over everything
  wall(L, LEN + 1.6, 0, 0, 0.2, 2.3, 1.3, '#111');
  add(L, block(LEN + 1.5, 0.05, 0, 0.05, 2.1, 1.0, '#7fd7ff', { emissive: '#1a5a7a' }));
  add(L, halo('#7fd7ff', 3.5, 0.25)).position.set(LEN + 1.4, 1.1, 0);
  wall(L, LEN + 1.0, -0.4, 0, 1.2, 0.4, 1.6, '#222');
  const title = sign(G.rebuild ? 'REBUILDING FROM MEMORY' : 'KELDA ROCK AWS', 9, 1.2, { fg: '#7fd7ff', bg: null, border: null, font: 'bold 80px "Courier New", monospace' });
  title.position.set(8, 3.4, -4); title.rotation.y = -0.35; add(L, title);
  L.text = sign('0%', 3, 1, { fg: '#7fd7ff', bg: '#000', border: null, font: 'bold 70px "Courier New", monospace' });
  L.text.position.set(5, 1.6, -2.2); L.text.rotation.y = -0.6; add(L, L.text);
  L.ghost = G.save.night === 3 && !G.rebuild ? add(L, figure('#7a8aa0', 0.6)) : null;
  if (L.ghost) { L.ghost.position.set(2, 0, -0.3); L.ghost.rotation.y = -PI / 2; }
  thing(L, [LEN + 0.6, 0, -0.8], [LEN + 1.8, 2.2, 0.8], 'Door at the end of the bar', (g) => g.cutOptionsFound(true).then(finish));
  L.p = 0; L.walked = false; L.done = false;
  function finish() { if (L.done) return; L.done = true; if (then) then(); }
  L.update = (g, dt) => {
    const b = g.body, inp = g.input;
    if (!L.walked && ['fwd', 'back', 'sleft', 'sright', 'jump'].some((k) => inp.is(k))) {
      L.walked = true;
      g.say('The bar stops filling. It is waiting to see where you go.', 4);
    }
    if (!L.walked) {
      L.p = Math.min(1, L.p + dt / dur);
      if (L.p >= 1) { finish(); return; }
    }
    const len = Math.max(0.01, L.p * LEN);
    L.fill.scale.x = len; L.fill.position.x = len / 2;
    L.edge.position.set(len, 0.2, 0);
    const pct = Math.floor(L.p * 100);
    if (pct !== L.pct) { L.pct = pct; const c = L.text.userData.canvas; const t = textCanvas(`${pct}%`, { w: c.width, h: c.height, fg: '#7fd7ff', bg: '#000', border: null, font: 'bold 70px "Courier New", monospace' }); c.getContext('2d').drawImage(t, 0, 0); L.text.material.map.needsUpdate = true; }
    if (L.ghost && L.ghost.position.x < LEN - 1) { L.ghost.position.x += dt * 1.6; L.ghost.position.y = Math.abs(Math.sin(g.time * 6)) * 0.04; }
    else if (L.ghost) L.ghost.visible = false;
    if (b && b.y < -6) { b.x = 0.6; b.y = 0; b.z = 0; b.vx = b.vy = b.vz = 0; }
  };
  return L;
}

// ================================================================== the Waveform (inside the radio)
export const TUNE = 1043;
export function radio(G) {
  const L = base('radio', {
    spawn: { x: 0.4, y: 8, z: 0, yaw: yawFor(90) },
    sky: { top: '#000000', horizon: '#021008', bottom: '#000000' },
    fog: { color: '#010603', near: 12, far: 45 },
    hemi: ['#7fff9f', '#000000', 1.0],
  });
  L.freq = G.tunedFreq || 1040;
  const N = 50, W = 0.8;
  const inst = new THREE.InstancedMesh(new THREE.BoxGeometry(W * 0.96, 1, 2.4), mat('#0f3a1c', { emissive: '#2aff6a', ei: 0.35 }), N);
  add(L, inst);
  const grid = new THREE.GridHelper(200, 100, '#0a3a1a', '#06200e'); grid.position.y = -6; add(L, grid);
  L.cols = [];
  const walls = [solid(-1, -10, -1.3, 41, 30, -1.2), solid(-1, -10, 1.2, 41, 30, 1.3)];
  const rebuild = () => {
    const d = Math.abs(L.freq - TUNE), r = rng(L.freq * 31 + 7), m = new THREE.Matrix4();
    L.cols = [];
    for (let i = 0; i < N; i++) {
      let h = 0.3 + Math.floor(i / 5) * 0.6;
      if (d) h = clamp(h + Math.round((r() - 0.5) * Math.max(6, d) * 0.5) * 0.6, 0.3, 8);
      L.cols.push(solid(i * W, -6, -1.2, (i + 1) * W, h, 1.2));
      m.compose(new THREE.Vector3(i * W + W / 2, (h - 6) / 2, 0), new THREE.Quaternion(), new THREE.Vector3(1, h + 6, 1));
      inst.setMatrixAt(i, m);
    }
    inst.instanceMatrix.needsUpdate = true;
    L.solids = [...L.cols, ...walls];
    const p = G.body;
    if (p && G.level === L) for (const c of L.cols) if (p.x + p.hw > c.min[0] && p.x - p.hw < c.max[0] && p.y < c.max[1]) p.y = c.max[1];
  };
  rebuild();
  thing(L, [38.4, 5.4, -1.2], [40, 7.6, 1.2], 'The voice', (g) => { g.save.flags.waveform = true; g.persist(); g.ui.card({ title: 'A recording', lines: [NOTES.waveform] }); });
  { const sg = sign('((( voice )))', 1.6, 0.4, { fg: '#7fff9f', bg: null, border: null }); sg.position.set(39.2, 7, 0); sg.rotation.y = -PI / 2; add(L, sg); }
  L.update = (g) => {
    const inp = g.input;
    let ch = 0;
    if (inp.pressed('tuneUp')) ch = 1; if (inp.pressed('tuneDown')) ch = -1;
    if (ch) { L.freq = clamp(L.freq + ch, 990, 1100); g.tunedFreq = L.freq; rebuild(); g.audio.blip(300 + (L.freq - 990) * 6, 0.04, 'sine'); }
    g.hudNote = `TUNING ${L.freq} kHz  (Q / R)`;
    g.audio.ambience(0, 0, L.freq === TUNE ? 0.05 : 0.6);
    const p = g.body;
    if (p && (p.x < -0.6 || p.y < -5)) g.go('island', { x: 3.1, y: 0, z: -1.4, yaw: 0, msg: 'You come out of the radio. The static sounds different now.' });
  };
  return L;
}

// ================================================================== the Dream (Halyard, 1997)
export function dream() {
  const L = base('dream', {
    spawn: { x: 1, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#e8c8a0', horizon: '#f0d8b8', bottom: '#806850' },
    fog: { color: '#cdb090', near: 6, far: 40 },
    hemi: ['#ffe8c8', '#6a5040', 1.9], moon: ['#ffd8a0', 1.2, [30, 20, -10]],
  });
  const carpet = '#6a5a6a', wallc = '#c8b8a8';
  wall(L, 10, -0.2, 0, 20.4, 0.2, 10.4, carpet);
  wall(L, 10, 3, 0, 20.4, 0.2, 10.4, '#e8e0d0');
  wall(L, 10, 0, -5.1, 20.4, 3, 0.2, wallc); wall(L, 10, 0, 5.1, 20.4, 3, 0.2, wallc);
  wall(L, -0.1, 0, 0, 0.2, 3, 10.4, wallc); wall(L, 20.1, 0, 0, 0.2, 3, 10.4, wallc);
  for (let x = 2; x < 20; x += 4) add(L, block(x, 1.0, 4.98, 2.4, 1.4, 0.05, '#ffe8c0', { emissive: '#ffd8a0', ei: 0.9 }));
  { const t = sign('HALYARD INTERACTIVE — 1997', 6, 0.6, { fg: '#5a4a5a', bg: null, border: null }); t.position.set(10, 2.4, -4.98); add(L, t); }
  const desk = (x, z) => { wall(L, x, 0, z, 1.4, 0.75, 0.8, '#8a6a4a'); add(L, block(x, 0.75, z - 0.1, 0.5, 0.42, 0.42, '#d8d0b8')); add(L, block(x, 0.85, z + 0.115, 0.38, 0.28, 0.02, '#2a4a6a', { emissive: '#203a5a' })); };
  desk(3, -3); desk(5, 3); desk(7.6, 0);
  wall(L, 9, 0, 0, 0.8, 1.4, 10, '#8a8f99');
  desk(12, -2.5); desk(14.5, 3); desk(16.5, -3.5);
  const cal = sign(['NOVEMBER 1997', 'x x x x x x x'], 1, 0.8, { fg: '#222', bg: '#f4f0e4', border: '#222', font: 'bold 30px "Courier New", monospace' }); cal.position.set(14, 1.6, -4.98); add(L, cal);
  thing(L, [13.4, 1.1, -5], [14.6, 2.1, -4.6], 'Calendar', (g) => g.ui.card({ title: 'Calendar', lines: [NOTES.dreamCalendar] }));
  thing(L, [15.7, 0.6, -4.2], [17.3, 1.4, -2.8], 'Edda\'s desk', (g) => { g.save.flags.dreamClue = true; g.persist(); g.ui.card({ title: 'A note under the keyboard', lines: [NOTES.dream] }); });
  add(L, block(19.95, 0, 0, 0.1, 2.2, 1.1, '#5a4030'));
  thing(L, [19.3, 0, -0.7], [20, 2.2, 0.7], 'Wake up', (g) => g.go('island', { x: -3.3, y: 0.6, z: 1.2, yaw: yawFor(90), msg: 'You wake in the bunk. The clock has not moved.' }));
  light(L, '#ffd8a0', 6, 14, 6, 2.6, 0); light(L, '#ffd8a0', 6, 14, 15, 2.6, 0);
  return L;
}

// ================================================================== credits you can climb
export function credits(G) {
  const L = base('credits', {
    spawn: { x: -1, y: 0, z: 0, yaw: yawFor(90) },
    sky: { top: '#020205', horizon: '#0a0a14', bottom: '#000000' },
    fog: { color: '#050508', near: 10, far: 50 },
    hemi: ['#ffffff', '#202030', 1.8],
  });
  wall(L, -1, -0.3, 0, 3, 0.3, 4, '#222');
  L.lines = CREDIT_LINES.map((raw, i) => {
    const text = raw.replace('{op}', G.save.opId);
    const d = Math.max(1.2, text.length * 0.16 + 0.6);
    const x = 1.3 + i * 1.25, top = 0.7 * (i + 1);
    const m = add(L, block(0, -0.15, 0, 1.6, 0.15, d, text ? '#30303a' : '#ff3fd0'));
    const sg = sign(text || '(missing)', d, 0.35, { fg: text ? '#e8e0d0' : '#ff3fd0', bg: null, border: null, font: 'bold 44px Georgia, serif' });
    sg.rotation.y = -PI / 2; sg.position.set(-0.8, 0.25, 0); m.add(sg);
    const s = { ...solid(x - 0.8, top - 0.15, -d / 2, x + 0.8, top, d / 2), oneWay: true, mesh: m, idx: i, d, x, top };
    m.position.set(x, top, 0);
    L.solids.push(s);
    return s;
  });
  const lastL = L.lines[L.lines.length - 1];
  thing(L, [lastL.x - 1, lastL.top, -4], [lastL.x + 1, lastL.top + 2, 4], 'E. LISK', (g) => g.uninstallAsk());
  L.cp = { x: -1, y: 0, z: 0 };
  L.update = (g) => {
    for (const s of L.lines) {
      const z = Math.sin(g.time * 0.7 + s.idx * 1.7) * (1.2 + (s.idx % 3) * 0.4);
      const dz = z - (s.min[2] + s.d / 2);
      s.min[2] += dz; s.max[2] += dz; s.dz = dz; s.mesh.position.z = z;
    }
    const p = g.body; if (!p) return;
    if (p.ground && p.ground.idx !== undefined && p.ground.idx % 8 === 0) L.cp = { x: p.ground.x, y: p.ground.top, z: p.ground.min[2] + p.ground.d / 2 };
    if (p.y < L.cp.y - 6) { p.x = L.cp.x; p.y = L.cp.y + 0.3; p.z = L.cp.z; p.vx = p.vy = p.vz = 0; }
  };
  return L;
}

// ================================================================== the Mirrored Island (retrace)
export function mirror(G) {
  const L = base('mirror', {
    reverse: true,
    spawn: { x: 0, y: 0, z: 12, yaw: 0 },
    sky: { top: '#281e3c', horizon: '#7a5a9a', bottom: '#140e1e' },
    fog: { color: '#4a3a5a', near: 10, far: 80 },
    hemi: ['#c8b0ff', '#201828', 1.5], moon: ['#e0d0ff', 1.0, [40, 30, -20]], stars: true,
  });
  L.heightAt = (x, z) => (Math.hypot(x, z) < 20 ? 0 : null);
  const disc = new THREE.Mesh(new THREE.CylinderGeometry(20, 23, 1.2, 28), [mat('#3a3448'), mat('#4a5a5a'), mat('#3a3448')]); disc.position.y = -0.6; add(L, disc);
  const sea = new THREE.Mesh(new THREE.CircleGeometry(300, 40), mat('#2a1d3a')); sea.rotation.x = -PI / 2; sea.position.y = -1.1; add(L, sea);
  // the station, flipped
  wall(L, 9, 0, -8, 8, 2.6, 6, '#b0c2c9'); add(L, block(-11, 0, -7, 0.25, 14, 0.25, '#bbb'));
  const cols = ['', '#e0d0ff', '#c0d8ff', '#ffd8c0', '#ffe680', '#ff9a9a'];
  const tile = (x, z, top, n) => {
    const m = add(L, block(x, top - 0.12, z, 1.2, 0.12, 1.2, cols[n], { emissive: cols[n], ei: 0.35 }));
    L.solids.push({ ...solidAt(x, top - 0.12, z, 1.2, 0.12, 1.2), oneWay: true, mesh: m });
  };
  for (let n = 5; n >= 1; n--) {
    const top = 0.8 * (6 - n);
    const a = (5 - n) * 55 * D2R;
    tile(Math.cos(a) * 2.6, Math.sin(a) * 2.6, top, n);
    const cells = (G.save.footprints[n] || []).slice(0, 14);
    const r = rng(hashStr(G.save.opId) + n);
    if (cells.length < 3) for (let i = 0; i < 5; i++) cells.push(`${Math.floor((r() - 0.5) * 10)},${Math.floor((r() - 0.5) * 10)}`);
    for (const c of cells) {
      const [cx, cz] = String(c).split(',').map(Number);
      const x = -cx * 1.4, z = cz * 1.4;
      if (Math.hypot(x, z) < 1.8 || Math.hypot(x, z) > 15) continue;
      tile(x, z, top, n);
    }
  }
  wall(L, 0, 4.0, 0, 2.0, 0.8, 1.2, '#6a5a4a');
  add(L, block(0, 4.8, -0.3, 0.55, 0.45, 0.45, '#c8c0a8'));
  const you = figure('#e0b030'); you.position.set(0, 4.25, 0.55); add(L, you);
  thing(L, [-1.4, 4.4, -1.2], [1.4, 6.4, 1.6], 'Your desk', (g) => g.offTheMapEnd());
  { const t = sign('retrace: night 5 → night 1', 4, 0.5, { fg: '#ffffffaa', bg: null, border: null }); t.position.set(0, 0.6, 8); add(L, t); }
  L.update = (g) => {
    const p = g.body;
    if (p && p.y < -3) { p.x = 0; p.y = 0; p.z = 12; p.vx = p.vy = p.vz = 0; }
  };
  return L;
}

export const BUILDERS = { island, foggap, under, sky, loadbar, radio, dream, credits, mirror, loading, below };
