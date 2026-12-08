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
import { sawOdd, bookLines, lanternLine, RADIO_ODD, visitNo, NOTE_3401, revealed, chapterFor, MARTIN_LETTER, CANDLE_LINES } from './visits.js';
import { tapeSamples, wavBlob, playSamples, pigpenCanvas } from './puzzle.js';
import { act as stAct, tickStation, hasPower } from './station.js';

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
// A figure that is only a shape: unlit black, no face. Seen, never met.
function shadowFigure() {
  const black = new THREE.MeshBasicMaterial({ color: '#000000' });
  const f = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CylinderGeometry(0.17, 0.26, 1.25, 8), black); body.position.y = 0.95;
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.15, 10, 8), black); head.position.y = 1.72; head.scale.y = 1.2;
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.08, 0.14, 6), black); neck.position.y = 1.58;
  for (const sd of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.045, 0.85, 6), black); arm.position.set(0, 1.05, sd * 0.24); arm.rotation.x = sd * 0.06; f.add(arm); }
  const legs = new THREE.Mesh(new THREE.CylinderGeometry(0.2, 0.16, 0.4, 8), black); legs.position.y = 0.2;
  f.add(body, head, neck, legs);
  f.traverse((o) => { o.userData.noShadow = true; });
  return f;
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
  // the second visit: a few small things the wrong way round, as a clue to the third
  const phase = rebuild || !G.visit ? null : G.visit.phase, swapped = phase === 'swapped';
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
  // tonight's footprints that aren't yours, when they're here: the grass is trodden flat along them
  const trailB = !rebuild && G.odd && G.odd.has('prints') ? (nd.wind % 360) * D2R : null;
  const onTrail = (x, z) => trailB !== null && x * Math.sin(trailB) - z * Math.cos(trailB) > 5.5 && Math.abs(x * Math.cos(trailB) + z * Math.sin(trailB)) < 0.45;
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
    const clear = (x, z) => (Math.abs(x) < 4.4 && Math.abs(z) < 3.4) || (Math.abs(x + 6.5) < 1.5 && Math.abs(z + 6.5) < 1.5) || (x < -15 && Math.abs(z) < 2.2) || Math.hypot(x + 7, z - 5) < 0.7 || Math.hypot(x + 4.5, z - 7) < 0.5 || Math.hypot(x - 5.5, z + 1.1) < 1.1 || (Math.abs(x) < 0.8 && z > 2.8 && z < 5.5) || onTrail(x, z);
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
        if (Math.hypot(x, z) > 16.5 || Math.hypot(x + 6.5, z + 6.5) < 3 || spots.some((p) => Math.hypot(p[0] - x, p[2] - z) < 1.8)) continue;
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
  const bz = swapped ? -1.7 : 1.7; // the wrong side of the dock, on the second visit
  L.boat.position.set(-37.6, -1.25, bz); add(L, L.boat);
  thing(L, [-37, -0.5, bz - 1.5], [-35, 1.5, bz + 1.5], 'Boat', (g) => g.useBoat(), () => !rebuild);

  // ---- the station hut
  mk = mark(L);
  wall(L, 0, 0, -2.9, 8, 2.6, 0.2, C.wall);
  wall(L, -2.3, 0, 2.9, 3.4, 2.6, 0.2, C.wall); wall(L, 2.3, 0, 2.9, 3.4, 2.6, 0.2, C.wall); wall(L, 0, 2.0, 2.9, 1.2, 0.6, 0.2, C.wall);
  wall(L, -3.9, 0, 0, 0.2, 2.6, 5.6, C.wall);
  // the east wall has a real window in it (z -1.1..0.1, y 1.05..1.95): you can see into the room
  L.solids.push(solidAt(3.9, 0, 0, 0.2, 2.6, 5.6));
  for (const [y, h, z, d] of [[0, 1.05, 0, 5.6], [1.95, 0.65, 0, 5.6], [1.05, 0.9, -1.95, 1.7], [1.05, 0.9, 1.45, 2.7]]) add(L, block(3.9, y, z, 0.2, h, d, C.wall));
  for (const [y, h, z, d] of [[1.0, 0.06, -0.5, 1.32], [1.94, 0.06, -0.5, 1.32], [1.05, 0.9, -1.13, 0.06], [1.05, 0.9, 0.13, 0.06], [1.05, 0.9, -0.5, 0.04], [1.48, 0.04, -0.5, 1.2]]) add(L, block(3.99, y, z, 0.08, h, d, '#4a3424'));
  wall(L, 0, 2.6, 0, 8.4, 0.15, 6.4, '#6a4c36');
  for (let x = -3.5; x <= 3.5; x += 1.75) add(L, block(x, 2.45, 0, 0.14, 0.15, 5.6, '#4a3424'));
  add(L, block(0, 0.001, 0, 7.6, 0.04, 5.6, '#7a5a40'));
  for (const sd of [-1, 1]) { const r = box(8.8, 0.15, 3.6, C.roof); r.position.set(0, 3.15, sd * 1.6); r.rotation.x = sd * 0.32; add(L, r); }
  const doorStrip = add(L, block(0, 2.1, -0.02, 1.3, 0.02, 0.1, '#ffdd99', { emissive: '#ffaa55' })); doorStrip.position.z = 3.02;
  const win = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 0.9), new THREE.MeshLambertMaterial({ color: '#ffd8a0', emissive: '#ff9a40', emissiveIntensity: 0.3, transparent: true, opacity: 0.1, depthWrite: false, side: THREE.DoubleSide }));
  win.rotation.y = PI / 2; win.position.set(3.97, 1.5, -0.5); win.userData.noShadow = true; add(L, win);
  // chimney over the stove
  add(L, block(-3.3, 2.7, -2.3, 0.45, 1.3, 0.45, '#7a6a5a')); add(L, block(-3.3, 4.0, -2.3, 0.55, 0.1, 0.55, '#5a4a3a'));
  toSlot(L, mk, 'hut');
  L.smoke = add(L, smoke(mix(hor, '#d0c8c0', 0.6))); L.smoke.position.set(-3.3, 4.1, -2.3);
  const doorHalo = add(L, halo('#ffb060', 1.6, 0.55)); doorHalo.position.set(0, 2.18, 3.15);
  const winHalo = add(L, halo('#ff9a40', 2.2, 0.16)); winHalo.position.set(4.15, 1.5, -0.5);
  L.lampIn = light(L, '#ffa050', 2.2, 7, 1.4, 1.6, -2.0);
  const doorLight = light(L, '#ffb070', 1.2, 6, 0, 2.3, 3.7);
  L.hutLights = { doorHalo, winHalo, doorLight, win, doorStrip };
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
  thing(L, [-3.9, 0, 0], [-2.7, 1.0, 2.3], 'Sleep', (g) => g.sleep(), () => G.broadcastSent && !G.rebuild);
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
  L.screenHalo = add(L, halo('#7fff9f', 0.9, 0.18)); L.screenHalo.position.set(1.0, 1.0, -2.3);
  add(L, block(1.0, 0.75, -2.2, 0.5, 0.03, 0.18, '#d8d0b8'));
  add(L, block(1.2, 0, -1.6, 0.45, 0.45, 0.45, '#5a4030'));
  toSlot(L, mk, 'desk', [1.2, 0, -2.45]);
  thing(L, [0.5, 0.7, -2.9], [1.5, 1.35, -2.1], 'Use the terminal', (g) => (hasPower(g) ? g.openTerminal() : g.audio.blip(60, 0.1, 'square', 0.02)));
  // the radio
  mk = mark(L);
  wall(L, 3.1, 0, -2.4, 0.9, 0.8, 0.8, C.wood);
  add(L, block(3.1, 0.8, -2.5, 0.6, 0.32, 0.36, '#3a3a3a'));
  add(L, block(3.0, 0.88, -2.31, 0.24, 0.16, 0.02, '#111'));
  add(L, block(3.3, 0.95, -2.31, 0.05, 0.05, 0.02, '#ff3030', { emissive: '#ff2020' }));
  add(L, block(3.3, 1.12, -2.55, 0.02, 0.6, 0.02, '#aaa'));
  toSlot(L, mk, 'radio', [3.1, 0, -2.4]);
  thing(L, [2.6, 0.75, -2.9], [3.6, 1.3, -2.0], 'Listen to the radio', (g) => (hasPower(g) ? g.useRadio() : g.audio.blip(60, 0.1, 'square', 0.02)));

  // ---- the station's own troubles (station.js): the handset, the lantern, the generator shed
  {
    const st = L.st = { x: -6.5, z: -6.5 };
    // the handset on the back wall, with a call lamp
    add(L, block(2.45, 1.25, -2.76, 0.2, 0.34, 0.08, '#cfc6a8'));
    add(L, block(2.45, 1.3, -2.7, 0.07, 0.26, 0.06, '#2a2a2a'));
    st.callLamp = add(L, block(2.45, 1.62, -2.73, 0.05, 0.05, 0.03, '#ff4030', { emissive: '#ff2010', ei: 0.05, unique: true }));
    thing(L, [2.2, 1.1, -2.9], [2.7, 1.75, -2.5], 'Handset', (g) => stAct.handset(g));
    // the lantern on its hook inside the door
    st.hung = new THREE.Group();
    st.hung.add(block(0, 0, 0, 0.18, 0.04, 0.18, '#2a2a2a'), block(0, 0.04, 0, 0.13, 0.2, 0.13, '#ffd890', { emissive: '#ffa040', ei: 0.6 }), block(0, 0.24, 0, 0.18, 0.04, 0.18, '#2a2a2a'));
    st.hung.position.set(-1.1, 1.35, 2.68); add(L, st.hung);
    { const gl = light(L, '#ffb060', 0.5, 2.5, -1.1, 1.5, 2.5); st.hungLight = gl; }
    thing(L, [-1.4, 1.2, 2.4], [-0.8, 1.75, 2.85], 'Lantern', (g) => stAct.lantern(g), () => !G.station || !G.station.lantern);
    st.carried = light(L, '#ffc070', 0, 9, 0, 0, 0);
    // the generator shed, north-west of the hut, door to the south
    const { x: sx, z: sz } = st, sw = '#8a8070';
    add(L, block(sx, 0, sz, 2.5, 0.05, 2.5, '#4a4038'));
    wall(L, sx - 1.3, 0, sz, 0.12, 2.3, 2.6, sw); wall(L, sx + 1.3, 0, sz, 0.12, 2.3, 2.6, sw); wall(L, sx, 0, sz - 1.3, 2.6, 2.3, 0.12, sw);
    wall(L, sx - 0.85, 0, sz + 1.3, 0.9, 2.3, 0.12, sw); wall(L, sx + 0.85, 0, sz + 1.3, 0.9, 2.3, 0.12, sw); wall(L, sx, 1.9, sz + 1.3, 0.8, 0.4, 0.12, sw);
    { const r = add(L, block(sx, 2.3, sz, 2.9, 0.08, 2.9, '#4a4440')); r.rotation.x = 0.08; }
    // the generator against the back wall
    st.gen = new THREE.Group(); st.gen.position.set(0, 0, 0); add(L, st.gen);
    const gx = sx, gz = sz - 0.8;
    st.gen.add(block(gx, 0, gz, 1.1, 0.6, 0.55, '#4a5a34'), block(gx - 0.2, 0.6, gz, 0.6, 0.25, 0.4, '#7a2a20'), block(gx + 0.38, 0.6, gz, 0.12, 0.3, 0.12, '#333'));
    L.solids.push(solidAt(gx, 0, gz, 1.1, 0.85, 0.55));
    st.valve = new THREE.Group(); st.valve.position.set(gx + 0.42, 0.66, gz + 0.3); st.valve.add(block(0, -0.02, 0, 0.16, 0.04, 0.04, '#d0a020')); add(L, st.valve);
    st.chokeZ = gz + 0.29; st.choke = add(L, block(gx + 0.15, 0.36, st.chokeZ, 0.07, 0.07, 0.06, '#c8c8c8'));
    st.bulb = add(L, new THREE.Mesh(new THREE.SphereGeometry(0.045, 8, 6), mat('#111'))); st.bulb.position.set(gx - 0.08, 0.4, gz + 0.3);
    add(L, block(gx - 0.38, 0.4, gz + 0.3, 0.16, 0.04, 0.04, '#222')); add(L, block(gx - 0.38, 0.3, gz + 0.29, 0.02, 0.12, 0.02, '#888'));
    thing(L, [gx + 0.3, 0.55, gz + 0.15], [gx + 0.55, 0.8, gz + 0.45], 'Fuel valve', (g) => stAct.valve(g));
    thing(L, [gx + 0.05, 0.28, gz + 0.2], [gx + 0.25, 0.46, gz + 0.45], 'Choke', (g) => stAct.choke(g));
    thing(L, [gx - 0.18, 0.3, gz + 0.2], [gx + 0.02, 0.5, gz + 0.45], 'Primer', (g) => stAct.bulb(g));
    thing(L, [gx - 0.52, 0.3, gz + 0.2], [gx - 0.24, 0.5, gz + 0.45], 'Pull cord', (g) => stAct.cord(g));
    // the plate above it: what to do, in pictures
    {
      const c = document.createElement('canvas'); c.width = 320; c.height = 72;
      const q = c.getContext('2d'); q.fillStyle = '#c8c0a0'; q.fillRect(0, 0, 320, 72); q.strokeStyle = q.fillStyle = '#2a2420'; q.lineWidth = 3;
      const arrow = (x) => { q.beginPath(); q.moveTo(x, 36); q.lineTo(x + 12, 36); q.moveTo(x + 7, 31); q.lineTo(x + 12, 36); q.lineTo(x + 7, 41); q.stroke(); };
      q.beginPath(); q.arc(26, 36, 14, 0, 7); q.stroke(); q.beginPath(); q.moveTo(26, 36); q.lineTo(36, 26); q.stroke(); arrow(46);              // valve, turned
      q.fillRect(70, 30, 16, 12); q.beginPath(); q.moveTo(90, 36); q.lineTo(104, 36); q.moveTo(99, 31); q.lineTo(104, 36); q.lineTo(99, 41); q.stroke(); arrow(110); // choke, out
      for (let i = 0; i < 3; i++) { q.beginPath(); q.arc(138 + i * 16, 36, 6, 0, 7); q.fill(); } arrow(176);                                   // bulb, three times
      q.beginPath(); q.moveTo(200, 50); q.lineTo(230, 22); q.stroke(); q.fillRect(226, 16, 14, 6); arrow(246);                                  // the cord
      q.fillRect(282, 30, 16, 12); q.beginPath(); q.moveTo(306, 36); q.lineTo(296, 36); q.moveTo(301, 31); q.lineTo(296, 36); q.lineTo(301, 41); q.stroke(); // choke, in
      const m = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 0.2), new THREE.MeshLambertMaterial({ map: canvasTex(c) })); m.position.set(gx, 1.25, sz - 1.23); add(L, m);
    }
    // the fuse box on the east wall
    add(L, block(sx + 1.2, 1.05, sz, 0.08, 0.55, 0.42, '#6a6e72'));
    st.fuse = add(L, new THREE.Mesh(new THREE.CylinderGeometry(0.025, 0.025, 0.12, 8), mat('#151515', { unique: true }))); st.fuse.position.set(sx + 1.15, 1.42 - 0.12, sz - 0.1);
    st.breaker = new THREE.Group(); st.breaker.position.set(sx + 1.15, 1.25, sz + 0.1); st.breaker.add(block(0, 0, 0, 0.04, 0.14, 0.05, '#111')); add(L, st.breaker);
    thing(L, [sx + 0.95, 1.15, sz - 0.2], [sx + 1.25, 1.45, sz]  , 'Fuse', (g) => stAct.fuse(g));
    thing(L, [sx + 0.95, 1.1, sz], [sx + 1.25, 1.45, sz + 0.25], 'Breaker', (g) => stAct.breaker(g, g.level));
    st.sparkLight = light(L, '#a0c8ff', 0, 4, sx + 1.0, 1.3, sz);
    // a shelf with a tin of spare fuses
    add(L, block(sx - 1.1, 1.1, sz + 0.3, 0.3, 0.04, 0.8, '#5a4030'));
    add(L, new THREE.Mesh(new THREE.CylinderGeometry(0.08, 0.08, 0.1, 10), mat('#7a8a90'))).position.set(sx - 1.1, 1.19, sz + 0.4);
    st.tinLid = add(L, new THREE.Mesh(new THREE.CylinderGeometry(0.085, 0.085, 0.015, 10), mat('#8a9aa0'))); st.tinLid.position.set(sx - 1.1, 1.25, sz + 0.4);
    thing(L, [sx - 1.3, 1.1, sz + 0.2], [sx - 0.9, 1.35, sz + 0.6], 'Tin', (g) => stAct.tin(g));
    // a bulb that comes on once the power's back
    st.shedBulb = light(L, '#ffd8a0', 0, 5, sx, 2.0, sz); st.shedBulbMesh = add(L, new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), new THREE.MeshBasicMaterial({ color: '#ffe8c0' }))); st.shedBulbMesh.position.set(sx, 2.05, sz); st.shedBulbMesh.visible = false;
  }
  // the second operator, when there are two
  L.ghost = figure('#8a9ab8', 0.38); L.ghost.position.set(1.2, -0.3, -1.65); L.ghost.rotation.y = PI; add(L, L.ghost);

  // ---- what the station remembers, and what is only sometimes here (visits.js)
  const odd = (!rebuild && G.odd) || new Set(), visit = G.visit || {}, known = !rebuild && revealed(G);
  // the visitors' book: on the desk once the station has admitted it keeps one, and then on
  // some visits and not others (the chapters in visits.js)
  const ch = known ? chapterFor(G) : null;
  if (known && ch && !ch.book && ch.id !== 'tape' && ch.id !== 'lightsout') {
    thing(L, [1.6, 0.7, -2.6], [2.15, 1.0, -2.05], 'Where the book was', (g) => g.ui.card({ title: 'The desk', lines: ['A clean rectangle in the dust where the book usually lies.', ch.note] }));
  }
  if (known && (!ch || ch.book)) {
  add(L, block(1.85, 0.75, -2.35, 0.3, 0.05, 0.22, '#5a2a20'));
  add(L, block(1.85, 0.801, -2.35, 0.27, 0.005, 0.2, '#e8dfc8'));
  thing(L, [1.6, 0.7, -2.6], [2.15, 1.0, -2.05], 'Read the visitors\' book', (g) => g.ui.card({ title: 'Visitors\' book', lines: bookLines(g), cls: 'mono' }), () => !rebuild);
  }
  // where you were standing when you left last time
  if (known && visit.fresh && visit.prevPos && Math.hypot(visit.prevPos.x, visit.prevPos.z) < fogR - 2) {
    const { x: lx, z: lz } = visit.prevPos, ly = L.heightAt(lx, lz);
    add(L, block(lx, ly, lz, 0.16, 0.05, 0.16, '#2a2a2a')); add(L, block(lx, ly + 0.05, lz, 0.12, 0.2, 0.12, '#ffd890', { emissive: '#ffb050' }));
    add(L, block(lx, ly + 0.25, lz, 0.16, 0.04, 0.16, '#2a2a2a'));
    add(L, halo('#ffc070', 1.4, 0.5)).position.set(lx, ly + 0.17, lz);
    light(L, '#ffb060', 1.6, 6, lx, ly + 0.5, lz);
    thing(L, [lx - 0.5, ly - 0.2, lz - 0.5], [lx + 0.5, ly + 0.6, lz + 0.5], 'A lamp on the ground', (g) => g.ui.card({ title: 'A lamp', lines: lanternLine(g) }));
  }
  // a second mug, still warm
  if (odd.has('mug')) {
    add(L, block(0.35, 0.75, -2.22, 0.09, 0.1, 0.09, '#d8d0c0'));
    add(L, halo('#ffffff', 0.25, 0.12)).position.set(0.35, 0.95, -2.22);
    thing(L, [0.15, 0.7, -2.45], [0.5, 1.0, -2.0], 'A mug', (g) => {
      sawOdd(g, 'mug');
      g.audio.blip(520, 0.05, 'sine', 0.02);
    });
  }
  // somebody standing at the end of the dock, looking out. Gone when you get close.
  if (odd.has('figure')) {
    L.oddFigure = figure('#2e3440', 0.92); L.oddFigure.position.set(-35.2, 0, 0.3); L.oddFigure.rotation.y = -PI / 2; add(L, L.oddFigure);
  }
  // footprints that aren't yours, from the hut out into the fog on tonight's bearing
  if (odd.has('prints')) {
    const b = (nd.wind % 360) * D2R, dx = Math.sin(b), dz = -Math.cos(b), px = Math.cos(b), pz = Math.sin(b);
    const n = Math.floor((fogR - 7) / 0.7);
    const fp = new THREE.InstancedMesh(new THREE.CircleGeometry(0.5, 8), new THREE.MeshBasicMaterial({ color: '#1a1c22', transparent: true, opacity: 0.45, depthWrite: false }), n);
    // each print lies flat (rotated about X), then turns to face along the bearing (about Y)
    const m4 = new THREE.Matrix4(), q = new THREE.Quaternion().setFromEuler(new THREE.Euler(0, -b, 0)).multiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(-PI / 2, 0, 0)));
    let i = 0;
    for (; i < n; i++) {
      const d = 6 + i * 0.7, side = i % 2 ? 0.14 : -0.14;
      const x = dx * d + px * side, z = dz * d + pz * side;
      if (L.heightAt(x, z) < -1.05) break; // not under the sea
      m4.compose(new THREE.Vector3(x, L.heightAt(x, z) + 0.04, z), q, new THREE.Vector3(0.12, 0.27, 1));
      fp.setMatrixAt(i, m4);
    }
    fp.count = i;
    fp.userData.noShadow = true; add(L, fp);
    L.oddPrints = { dx, dz };
  }
  // the hut is dark when you arrive, and the lamp comes on as you reach the door
  if (odd.has('dark') || (ch && ch.id === 'lightsout')) {
    L.stayDark = !!(ch && ch.id === 'lightsout');
    const h = L.hutLights;
    h.saved = [L.lampIn.intensity, h.doorLight.intensity];
    L.lampIn.intensity = 0; h.doorLight.intensity = 0; h.doorHalo.visible = false; h.winHalo.visible = false;
    h.win.material.emissiveIntensity = 0; h.doorStrip.visible = false;
    L.hutDark = true;
  }
  // ---- chapter things
  if (ch && ch.id === 'tape') {
    add(L, block(1.85, 0.75, -2.35, 0.2, 0.025, 0.13, '#222')); add(L, block(1.85, 0.777, -2.35, 0.16, 0.004, 0.06, '#e8dfc8'));
    let samples = null;
    thing(L, [1.6, 0.7, -2.6], [2.15, 1.0, -2.05], 'A cassette', async (g) => {
      sawOdd(g, 'tape');
      for (;;) {
        const v = await g.ui.card({ title: 'TAPE 03', lines: ['A cassette where the book should be. On the label, in her handwriting: "don\'t listen. look."'], buttons: [{ label: 'Play it', value: 'play' }, { label: 'Keep a copy (kelda_tape_03.wav)', value: 'keep' }, { label: 'Leave it', value: null }] });
        if (!v) return;
        samples = samples || tapeSamples();
        if (v === 'play') { g.audio.start(); playSamples(g.audio, samples); return; }
        const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(wavBlob(samples)), download: 'kelda_tape_03.wav' });
        document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 3000);
      }
    });
  }
  if (ch && ch.id === 'letter') {
    add(L, block(0.4, 0.005, 2.3, 0.3, 0.01, 0.2, '#efe6cf')).rotation.y = 0.3;
    thing(L, [0.1, 0, 2.0], [0.7, 0.4, 2.6], 'An envelope', (g) => { sawOdd(g, 'letter'); g.ui.card({ title: 'A letter, postmarked 2026, addressed to "E. Lisk, Kelda Rock"', lines: MARTIN_LETTER }); });
  }
  if (ch && ch.id === 'lightsout') {
    add(L, block(1.85, 0.75, -2.35, 0.06, 0.12, 0.06, '#efe6cf'));
    add(L, halo('#ffb050', 0.6, 0.8)).position.set(1.85, 0.92, -2.35);
    light(L, '#ffa040', 1.0, 4, 1.85, 1.0, -2.3);
    thing(L, [1.6, 0.7, -2.6], [2.15, 1.1, -2.05], 'A candle', (g) => { sawOdd(g, 'candle'); g.ui.card({ title: 'A candle', lines: CANDLE_LINES }); });
  }
  // scratches in the doorframe, one for each visit
  if (known) {
    const n = Math.min(visitNo(G), 25), c = document.createElement('canvas'); c.width = 64; c.height = 64;
    const g = c.getContext('2d'); g.strokeStyle = 'rgba(40,24,14,0.85)'; g.lineWidth = 2;
    for (let i = 0; i < n; i++) {
      const grp = Math.floor(i / 5), k = i % 5, ox = 4 + (grp % 3) * 20, oy = 6 + Math.floor(grp / 3) * 22;
      g.beginPath();
      if (k < 4) { g.moveTo(ox + k * 4, oy); g.lineTo(ox + k * 4 + 1, oy + 16); } else { g.moveTo(ox - 2, oy + 12); g.lineTo(ox + 15, oy + 3); }
      g.stroke();
    }
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.34, 0.34), new THREE.MeshBasicMaterial({ map: canvasTex(c), transparent: true, depthWrite: false }));
    m.position.set(0.88, 1.15, 3.012); add(L, m);
    // and from the clipping's visit on, six shapes under them: pigpen, the relay key
    if (G.mem.pages.includes('clipping') || (ch && ch.id === 'clipping')) {
      const pm = new THREE.Mesh(new THREE.PlaneGeometry(0.66, 0.11), new THREE.MeshBasicMaterial({ map: canvasTex(pigpenCanvas()), transparent: true, depthWrite: false }));
      pm.position.set(1.02, 0.82, 3.012); add(L, pm);
      thing(L, [0.65, 0.65, 2.8], [1.4, 0.95, 3.4], 'Shapes cut under the scratches', (g) => { sawOdd(g, 'pigpen'); g.ui.card({ title: 'The doorframe', lines: ['Six shapes, cut deep.'] }); });
    }
    thing(L, [0.65, 0.98, 2.8], [1.1, 1.4, 3.4], 'Scratches in the doorframe', (g) => g.ui.card({ title: 'The doorframe', lines: [`${n}.`] }));
  }
  // a note on the back of the hut in mirror writing, from the second visit on.
  // It only reads properly when the world has turned round.
  if (!rebuild && visitNo(G) >= 2) {
    const c = document.createElement('canvas'); c.width = 256; c.height = 192;
    const g = c.getContext('2d'); g.fillStyle = '#e8dfc8'; g.fillRect(0, 0, 256, 192);
    g.translate(256, 0); g.scale(-1, 1);
    g.fillStyle = '#3a3050'; g.textAlign = 'center'; g.font = 'italic bold 40px Georgia, serif';
    g.fillText('tune', 128, 56); g.font = 'italic bold 62px Georgia, serif'; g.fillText('3401', 128, 126); g.font = 'italic 28px Georgia, serif'; g.fillText('— E.', 150, 172);
    const m = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 0.45), new THREE.MeshBasicMaterial({ map: canvasTex(c) }));
    m.position.set(1.6, 1.55, -3.03); m.rotation.y = PI; add(L, m);
    thing(L, [1.2, 1.2, -3.5], [2.0, 1.9, -2.95], 'A note on the back wall', (g) => {
      sawOdd(g, 'backwards'); g.ui.card({ title: 'The note on the back wall', lines: [NOTE_3401] });
    }, () => phase === 'mirror');
  }
  // someone in the room, seen through the window from outside. Never there when you go in.
  if (odd.has('window')) {
    const f = shadowFigure();
    f.position.set(3.2, 0, -0.45); f.rotation.y = 0.15; // a step back from the glass, facing out
    L.winFigure = add(L, f);
  }
  // a light out at sea, west-north-west, where the chart shows nothing
  if (odd.has('sealight')) {
    const b = 290 * D2R, d = 58;
    // a solid core, so the fog pass sees how far away it is, and a glow round it
    L.seaLight = add(L, halo('#ffe8a0', 8, 0.9)); L.seaLight.position.set(Math.sin(b) * d, 1.4, -Math.cos(b) * d);
    L.seaCore = add(L, new THREE.Mesh(new THREE.SphereGeometry(0.7, 8, 6), new THREE.MeshBasicMaterial({ color: '#fff4c0' })));
    L.seaCore.position.copy(L.seaLight.position); L.seaCore.userData.noShadow = true;
    L.seaLightT = 0;
  }
  // the relay ending: every operator who ever held a word, on the island at once
  if (G.relayMode && !rebuild) {
    const r = rng(64064);
    for (let i = 0; i < 64; i++) {
      const a = (i / 64) * PI * 2 + r() * 0.06, d = 8 + r() * 8, x = Math.cos(a) * d, z = Math.sin(a) * d;
      if (Math.abs(x) < 5 && Math.abs(z) < 4) continue;
      const f = figure(mix('#8090b0', '#e0c8a0', r()), 0.55); f.position.set(x, L.heightAt(x, z), z); f.rotation.y = Math.atan2(-x, -z); add(L, f);
    }
  }
  L.age = 0;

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
    tickStation(g, L, dt);
    L.cups.rotation.y += dt * (night === 4 ? -9 : 2 + nd.knots / 8) * (swapped ? -1 : 1);
    const on = g.relayLightsOff ? false : g.relayMode ? true : night === 5 ? morseLampAt(t) : Math.floor(t) % 4 === 0;
    if (g.relayLightsOff && !L.lightsAreOff) {
      L.lightsAreOff = true;
      const h = L.hutLights; L.lampIn.intensity = 0; h.doorLight.intensity = 0; h.doorHalo.visible = false; h.winHalo.visible = false; h.win.material.emissiveIntensity = 0; h.doorStrip.visible = false;
      L.screen.visible = false;
    }
    L.lamp.material.emissiveIntensity = on ? 2 : 0; L.lampLight.intensity = on ? 12 : 0; L.lampHalo.material.opacity = on ? 0.9 : 0;
    const sw = swapped ? -0.5 : 0.5; // on the second visit the smoke drifts into the wind
    L.smoke.tick(dt, Math.sin((nd.wind + 180) * D2R) * sw, -Math.cos((nd.wind + 180) * D2R) * sw);
    L.boat.position.y = -1.25 + Math.sin(t * 1.3) * 0.05; L.boat.rotation.z = Math.sin(t * 0.9) * 0.04;
    L.oars.visible = !!g.save.flags.quiet;
    L.ghost.visible = g.save.settings.operators === 2 && !g.broadcastSent;
    L.sea.position.y = -1.1 + Math.sin(t * 0.6) * 0.03;
    const key = `${g.broadcastSent}|${Math.floor(t * 2) % 2}`;
    if (key !== L.screenKey) {
      L.screenKey = key;
      const last = g.save.forecasts[g.save.forecasts.length - 1];
      const lines = g.broadcastSent ? ['KELDA ROCK AWS', `NIGHT ${night}`, 'SENT 00:00', `${last ? last.word.toUpperCase() : ''}`] : ['KELDA ROCK AWS', `NIGHT ${rebuild ? '?' : night}`, swapped ? '00:00 EUD TSACEROF' : 'FORECAST DUE 00:00', Math.floor(t * 2) % 2 ? '>_' : '>'];
      const c = screenTex(lines); L.screenCanvas.getContext('2d').drawImage(c, 0, 0); L.screen.material.map.needsUpdate = true;
    }
    if (!p) return;
    if (g.scene === 'play') tickOdd(g, L, p, dt, night);
    // climbing past the top of the mast, on a clear night
    if (p.climb) {
      const cap = g.save.weather === 'Clear' && !rebuild ? mb + 17 : mb + 12.6;
      if (p.y > cap) p.y = cap;
      if (p.y > mb + 16.5) { g.go('sky'); return; }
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
    } else if (r > L.fogR) { p.x *= 0.98; p.z *= 0.98; }
    // the sea, and the plank
    if (p.y < -2.6) {
      if (plankLoose && p.x > -30.1 && p.x < -26.9) { g.go('under'); return; }
      p.x = -17; p.y = 0.05; p.z = 0; p.vx = p.vy = p.vz = 0;
    }
    if (p.onGround) g.footprint(p.x, p.z);
  };
  return L;
}

// The uncertain things on the island, as you get near them.
function tickOdd(g, L, p, dt, night) {
  L.age += dt;
  if (g.visit && g.visit.phase === 'swapped' && !L.swapSeen && L.age > 25) { L.swapSeen = true; sawOdd(g, 'swapped'); }
  // only there while you're well away from the hut; once you've seen it and come back, gone
  if (L.winFigure && !L.winGone) {
    const d = Math.hypot(p.x, p.z);
    L.winFigure.visible = d > 8;
    if (p.x > 6 && d > 8 && d < 30) L.winLooked = true;
    if (d < 6.5 && L.winLooked) { L.winGone = true; L.winFigure.visible = false; sawOdd(g, 'window'); }
  }
  if (L.seaLight) {
    const lit = Math.sin(L.age * 1.1) > 0.2;
    L.seaLight.material.opacity = lit ? 0.9 : 0; L.seaCore.visible = lit;
    const diff = Math.abs(((g.bearing() - 290 + 540) % 360) - 180);
    if (!L.seaLightSeen && diff < 14 && Math.hypot(p.x, p.z) > 8) {
      L.seaLightT += dt;
      if (L.seaLightT > 1.5) { L.seaLightSeen = true; sawOdd(g, 'sealight'); }
    }
  }
  if (L.oddFigure && L.oddFigure.visible) {
    const d = Math.hypot(p.x - L.oddFigure.position.x, p.z - L.oddFigure.position.z);
    if (d < 17) {
      L.oddFigure.visible = false; sawOdd(g, 'figure');
    }
  }
  if (L.oddPrints && !L.oddPrints.seen) {
    const along = p.x * L.oddPrints.dx + p.z * L.oddPrints.dz, off = Math.abs(p.x * L.oddPrints.dz - p.z * L.oddPrints.dx);
    if (along > 6 && off < 1.5) { L.oddPrints.seen = true; sawOdd(g, 'prints'); }
  }
  if (L.hutDark && !L.stayDark && Math.hypot(p.x, p.z - 3.4) < 4.5 && hasPower(g)) {
    L.hutDark = false; sawOdd(g, 'dark');
    const h = L.hutLights;
    L.lampIn.intensity = h.saved[0]; h.doorLight.intensity = h.saved[1]; h.doorHalo.visible = true; h.winHalo.visible = true; h.win.material.emissiveIntensity = 0.3; h.doorStrip.visible = true;
    g.audio.blip(120, 0.08, 'sine', 0.04);
  }
  if (g.odd && g.odd.has('radio') && !g.oddRadioDone && !g.broadcastSent && L.age > (g.visit ? g.visit.radioAt : 90)) {
    g.oddRadioDone = true; sawOdd(g, 'radio');
    const i = ((g.mem.seen.radio || 1) - 1 + night) % RADIO_ODD.length;
    g.audio.blip(90, 0.4, 'sawtooth', 0.02);
    g.say(RADIO_ODD[i], 6);
  }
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
      G.audio.blip(880, 0.25, 'triangle');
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
    else g.audio.blip(70, 0.15, 'square', 0.03);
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
    for (const s of L.lifts) {
      const top = wx === 'Calm' ? s.still : 1.65 + Math.sin(g.time * 2.2 + s.phase) * 1.35;
      s.dy = top - s.max[1]; s.min[1] = top - 0.2; s.max[1] = top; s.mesh.position.y = top - 0.1;
    }
    if (!p) return;
    if (p.onGround && p.ground && (p.ground.floor || (p.ground.checkpoint && L.snowT > 0))) L.safe = { x: p.x, y: p.y, z: p.z };
    if (p.y < -4) {
      const sf = L.safe && (L.safe.x < 38 || L.safe.x > 50 || L.snowT > 0) ? L.safe : { x: 35, y: 0, z: 0 };
      p.x = sf.x; p.y = sf.y + 0.05; p.z = sf.z; p.vx = p.vy = p.vz = 0;
    }
    if (p.x < -5.8) g.go('island', { fromFog: true });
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
    // the tide washes you back up onto the shore beside the dock: never a loop you can't leave
    if (p.y < L.water) { g.fadeTo(() => g.go('island', { x: -17.5, y: 0.05, z: 1.2, yaw: yawFor(270) }), 0.6); return; }
    if (p.y > 5.2 && p.x > 35.8 && p.x < 38.2) g.go('foggap', { x: 17.5, y: 0.1, z: 3, yaw: yawFor(90) });
  };
  return L;
}

// ================================================================== Inside the Sky (backstage)
// Past the top of the mast is the back of the painted sky: a maze of canvas flats on timber
// frames, lit by a few bare bulbs. Her notes are in the dead ends. At the far end a wall stands
// across the way out, and the game's hitch every ten seconds is the only way through it.
export function sky() {
  const L = base('sky', {
    spawn: { x: 0.2, y: 0, z: -0.2, yaw: 0 },
    sky: { top: '#141218', horizon: '#241e26', bottom: '#0c0a0e' },
    fog: { color: '#1a161c', near: 3, far: 26 },
    hemi: ['#b0a090', '#201820', 0.85], moon: ['#ffd8b0', 0, [10, 30, 10]], shadows: false,
    tension: 0.45,
  });
  L.look = { fogMax: 1, fogBase: 0, fogFalloff: 0, grade: '#fff2e6', sat: 0.85, contrast: 1.08, vignette: 0.75 };
  const N = 7, S = 3, H = 3, T = 0.16;
  const cx = (i) => i * S, cz = (j) => -j * S; // cell centres; j runs north
  // a perfect maze, the same every time: depth-first from the corner you arrive in
  const r = rng(1996), seen = new Set(), open = new Set(), order = [];
  const key = (i, j) => `${i},${j}`;
  const stack = [[0, 0]]; seen.add(key(0, 0));
  while (stack.length) {
    const [i, j] = stack[stack.length - 1];
    const nb = [[1, 0], [-1, 0], [0, 1], [0, -1]].map(([a, b]) => [i + a, j + b]).filter(([a, b]) => a >= 0 && b >= 0 && a < N && b < N && !seen.has(key(a, b)));
    if (!nb.length) { stack.pop(); continue; }
    const [a, b] = nb[Math.floor(r() * nb.length)];
    open.add(`${key(i, j)}|${key(a, b)}`); open.add(`${key(a, b)}|${key(i, j)}`);
    seen.add(key(a, b)); order.push([a, b]); stack.push([a, b]);
  }
  const linked = (i, j, a, b) => open.has(`${key(i, j)}|${key(a, b)}`);
  // floor and the sagging canvas overhead (the back of the sky)
  const x0 = -S / 2, x1 = (N - 0.5) * S, z0 = S / 2, z1 = -(N - 0.5) * S - S * 2;
  wall(L, (x0 + x1) / 2, -0.3, (z0 + z1) / 2, x1 - x0 + 2, 0.3, z0 - z1 + 2, '#3a3028');
  { const c = add(L, new THREE.Mesh(new THREE.PlaneGeometry(x1 - x0 + 2, z0 - z1 + 2, 12, 12), mat('#2a2430', { side: THREE.DoubleSide })));
    const pos = c.geometry.attributes.position; for (let k = 0; k < pos.count; k++) pos.setZ(k, Math.sin(pos.getX(k) * 0.5) * Math.cos(pos.getY(k) * 0.4) * 0.35);
    c.geometry.computeVertexNormals(); c.rotation.x = PI / 2; c.position.set((x0 + x1) / 2, H + 0.9, (z0 + z1) / 2); }
  // the flats: painted sky on one face, raw canvas and battens on the other (two thin boxes)
  const flat = (x, z, alongX) => {
    const w = alongX ? S + T : T, d = alongX ? T : S + T;
    L.solids.push(solidAt(x, 0, z, w, H, d));
    add(L, block(x + (alongX ? 0 : -T / 4), 0, z + (alongX ? -T / 4 : 0), alongX ? w : T / 2, H, alongX ? T / 2 : d, '#8a8fa0'));
    add(L, block(x + (alongX ? 0 : T / 4), 0, z + (alongX ? T / 4 : 0), alongX ? w : T / 2, H, alongX ? T / 2 : d, '#b8aa8a'));
    add(L, block(x, H - 0.08, z, w + 0.02, 0.08, d + 0.02, '#4a3a2a'));
  };
  const exitI = N - 1, exitJ = N - 1;
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) {
    // east side of each cell, and north side; the outer south and west edges after
    if (i === N - 1 || !linked(i, j, i + 1, j)) flat(cx(i) + S / 2, cz(j), false);
    if (!(i === exitI && j === exitJ) && (j === N - 1 || !linked(i, j, i, j + 1))) flat(cx(i), cz(j) - S / 2, true);
    if (i === 0) flat(cx(0) - S / 2, cz(j), false);
    if (j === 0) flat(cx(i), cz(0) + S / 2, true);
  }
  // past the last cell: a short passage north, the wall across it, and a door beyond
  const ax = cx(exitI), az = cz(exitJ) - S;
  flat(ax - S / 2, az, false); flat(ax + S / 2, az, false); flat(ax - S / 2, az - S, false); flat(ax + S / 2, az - S, false); flat(ax, az - S * 1.5, true);
  L.wall = wall(L, ax, 0, az + S / 2 - 0.4, S - 0.05, H, 0.2, '#e8dcf8');
  add(L, block(ax, 0, az - S * 1.5 + 0.1, 1.2, 2.2, 0.06, '#050505'));
  { const sg = sign('LOAD', 0.8, 0.25, { fg: '#7fd7ff', bg: '#000' }); sg.position.set(ax, 2.4, az - S * 1.5 + 0.14); add(L, sg); }
  light(L, '#7fd7ff', 1.6, 6, ax, 2.2, az - S);
  thing(L, [ax - 0.7, 0, az - S * 1.5 - 0.1], [ax + 0.7, 2.2, az - S * 1.5 + 0.6], 'Door', (g) => g.go('loadbar'));
  note(L, ax - S / 2 + 0.1, 1.45, az - S, 'Pinned to the frame', NOTES.sky[3], { rotY: PI / 2 });
  // bare bulbs: one where you come in, one over each note, and one that won't stay on
  const bulb = (x, z, i = 1) => { add(L, block(x, H - 0.5, z, 0.02, 0.5, 0.02, '#222')); const b = add(L, new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), new THREE.MeshBasicMaterial({ color: '#ffe0a8' }))); b.position.set(x, H - 0.55, z); return [b, light(L, '#ffcc88', 2.4 * i, 7, x, H - 0.7, z)]; };
  bulb(0, 0);
  bulb(cx(exitI), cz(exitJ), 0.7);
  // dead ends (one opening), in the order the maze reached them; her notes go in the first three
  const dead = order.filter(([i, j]) => !(i === exitI && j === exitJ) && [[1, 0], [-1, 0], [0, 1], [0, -1]].filter(([a, b]) => linked(i, j, i + a, j + b)).length === 1);
  const pick = [dead[Math.floor(dead.length * 0.25)], dead[Math.floor(dead.length * 0.55)], dead[dead.length - 1]];
  pick.forEach(([i, j], n) => {
    bulb(cx(i), cz(j), 0.8);
    const sides = [[1, 0, 'x+'], [-1, 0, 'x-'], [0, 1, 'z-'], [0, -1, 'z+']].filter(([a, b]) => !linked(i, j, i + a, j + b));
    const [a, b] = sides[0];
    note(L, cx(i) + a * (S / 2 - 0.12), 1.45, cz(j) - b * (S / 2 - 0.12), 'Pinned to the canvas', NOTES.sky[n], { rotY: a ? -a * PI / 2 : b > 0 ? 0 : PI });
  });
  const [fb, fl] = bulb(cx(3), cz(3), 0.9);
  { const t = sign(['SKY_DOME.BMP', '(reverse side)'], 1.5, 0.42, { fg: '#5a4a38', bg: null, border: null }); t.position.set(cx(0) + S / 2 - 0.12, 1.9, cz(0)); t.rotation.y = -PI / 2; add(L, t); }
  { const t = sign('S H E   S T A Y E D', 2.6, 0.4, { fg: '#6a5a48', bg: null, border: null }); const [i, j] = order[Math.floor(order.length / 2)]; t.position.set(cx(i), 2.2, cz(j) + S / 2 - 0.12); add(L, t); }
  // somebody at the end of a long corridor; gone when you get near
  // it stands at the far end of the longest straight corridor, facing back down it
  let best = { n: 0 };
  for (let i = 0; i < N; i++) for (let j = 0; j < N; j++) for (const [a, b] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    let n = 0; while (linked(i + a * n, j + b * n, i + a * (n + 1), j + b * (n + 1))) n++;
    if (n > best.n && !(i === 0 && j === 0)) best = { n, i, j, a, b };
  }
  L.watcher = add(L, shadowFigure());
  L.watcher.position.set(cx(best.i + best.a * best.n), 0, cz(best.j + best.b * best.n));
  L.watcher.rotation.y = Math.atan2(-best.a, best.b) + PI / 2;
  L.watchFrom = [cx(best.i), cz(best.j)];
  // the mast you came up
  add(L, block(-1.0, 0, 1.0, 0.25, 1.6, 0.25, '#bbb'));
  thing(L, [-1.4, 0, 0.6], [-0.6, 1.8, 1.4], 'Climb down', (g) => g.go('island', { x: 11, y: g.level.mastBase || 0, z: -6.5, yaw: 0, climbTop: true }));
  L.stutterT = 0;
  L.update = (g, dt) => {
    L.stutterT += dt;
    if (L.stutterT >= 10) { L.stutterT = 0; g.freeze = 0.35; g.freezeKeys = new Set(); }
    const on = Math.sin(g.time * 23) + Math.sin(g.time * 3.1) > -0.6 || g.steady();
    fl.intensity = on ? 2.2 : 0.1; fb.visible = on;
    const p = g.body;
    if (p && L.watcher.visible && Math.hypot(p.x - L.watcher.position.x, p.z - L.watcher.position.z) < 6.5) L.watcher.visible = false;
  };
  L.afterFreeze = (g, keys) => {
    const p = g.body, w = L.wall;
    if (!p || !keys.has('fwd')) return;
    if (p.y < w.min[1] - 0.2 || p.x < w.min[0] || p.x > w.max[0]) return;
    if (p.z < w.min[2] && w.min[2] - p.z < 1.0) p.z = w.max[2] + 0.35;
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
    if (p && (p.x < -0.6 || p.y < -5)) g.go('island', { x: 3.1, y: 0, z: -1.4, yaw: 0 });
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
  thing(L, [19.3, 0, -0.7], [20, 2.2, 0.7], 'Wake up', (g) => g.go('island', { x: -3.3, y: 0.6, z: 1.2, yaw: yawFor(90) }));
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

export const BUILDERS = { island, foggap, under, sky, loadbar, radio, dream, credits, mirror };
