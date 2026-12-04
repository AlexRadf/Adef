// TIDEWATER: the fishing game hidden in the half-built station's terminal, which you fall
// into and play from inside: a rowboat on a lake that was never finished.
// The lake comes from your operator ID and the date of your first night. The rare fish's
// fragment comes from the server; it is never in the client.
import { THREE, mat, block, sign, canvasTex, textCanvas } from './gfx.js';
import { water as waterMesh, halo } from './nature.js';
import { slot } from './assets.js';
import { rng, hashStr, clamp } from './engine.js';
import { TIDEWATER_JUNK, TIDEWATER_FISH } from './data.js';

const COLS = 40, ROWS = 22, CELL = 1.6;           // the lake grid, in metres per cell
const CX = 20, CY = 11;
const toWorld = (gx, gy) => [(gx - CX) * CELL, (gy - CY) * CELL];

export function makeLake(op, first) {
  const seed = hashStr(`${op}|${first || 'unknown'}`);
  const r = rng(seed);
  const rx = 11 + r() * 7, ry = 6 + r() * 3;
  const grid = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const dx = (x - CX) / rx, dy = (y - CY) / ry;
    const n = Math.sin(x * 0.7 + seed % 13) * 0.12 + Math.cos(y * 0.9 + seed % 7) * 0.12 + (r() - 0.5) * 0.2;
    grid[y * COLS + x] = dx * dx + dy * dy + n < 1 ? 1 : 0;
  }
  for (let i = 0; i < 4; i++) { // a few rocks out in the water, never at the centre
    const x = Math.floor(CX + (r() - 0.5) * rx), y = Math.floor(CY + (r() - 0.5) * ry);
    if (Math.abs(x - CX) + Math.abs(y - CY) > 3) grid[y * COLS + x] = 0;
  }
  grid[CY * COLS + CX] = 1; grid[CY * COLS + CX + 1] = 1;
  return { grid, seed, r };
}

// world position -> is it open water?
const isWater = (tw, x, z) => {
  const gx = Math.floor(x / CELL + CX), gy = Math.floor(z / CELL + CY);
  return gx >= 0 && gy >= 0 && gx < COLS && gy < ROWS && tw.grid[gy * COLS + gx] === 1;
};

function spawnFish(tw, rare = false) {
  let x = 0, z = 0;
  for (let k = 0; k < 200; k++) {
    x = (tw.r() - 0.5) * COLS * CELL; z = (tw.r() - 0.5) * ROWS * CELL;
    if (isWater(tw, x, z) && Math.hypot(x - tw.boat.x, z - tw.boat.z) > 5) break;
  }
  const f = { x, z, vx: (tw.r() - 0.5) * 2.4, vz: (tw.r() - 0.5) * 1.6, rare };
  f.mesh = new THREE.Mesh(new THREE.SphereGeometry(0.5, 10, 6), new THREE.MeshBasicMaterial({ color: rare ? '#f0f0d0' : '#06121c', transparent: true, opacity: rare ? 0.75 : 0.5, depthWrite: false }));
  f.mesh.scale.set(rare ? 1.1 : 0.9, 0.12, 0.4);
  f.mesh.position.set(x, -0.42, z);
  if (rare) { f.glow = halo('#fff8d0', 2.4, 0.35); f.mesh.add(f.glow); f.glow.scale.set(2.4 / 1.1, 2.4 / 0.12, 2.4 / 0.4); }
  tw.L.group.add(f.mesh);
  return f;
}

// ---------------------------------------------------------------- the level
export function tidewaterLevel(G) {
  const lake = makeLake(G.save.opId, G.save.firstNight);
  const group = new THREE.Group();
  const L = {
    id: 'tidewater', group, solids: [], things: [], gdir: 1, noWalk: true,
    spawn: { x: 0, y: -0.75, z: 0, yaw: Math.PI / 2 },
    // an unfinished sky: a flat placeholder gradient with its seams showing
    sky: { top: '#6a7f9a', horizon: '#c8d0c8', bottom: '#5a6a6a', seams: 1, glow: ['#fff4d0', 0.5], glowDir: [0.4, 0.25, -1] },
    fog: { color: '#b8c0b8', near: 18, far: 120 },
    look: { fogMax: 0.9, grade: '#f4fff4', sat: 0.95, vignette: 0.4 },
    hemi: ['#e0e8e0', '#506050', 1.25], moon: ['#fff4e0', 1.3, [30, 40, -40]], stars: false, weather: null,
  };
  // water everywhere, and the land drawn on top as grey checker blocks nobody textured
  const sea = waterMesh({ size: 220, seg: 70, color: '#1d3a5a', glint: '#5a6a70', opacity: 1, amp: 0.05 });
  sea.position.y = -0.3; group.add(sea);
  const ck = document.createElement('canvas'); ck.width = ck.height = 32;
  { const g = ck.getContext('2d'); for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) { g.fillStyle = (x + y) % 2 ? '#8c8c8c' : '#a3a3a3'; g.fillRect(x * 16, y * 16, 16, 16); } }
  const tex = canvasTex(ck); tex.magFilter = THREE.NearestFilter;
  const land = new THREE.InstancedMesh(new THREE.BoxGeometry(CELL, 0.6, CELL), new THREE.MeshLambertMaterial({ map: tex }), COLS * ROWS + 200);
  const o = new THREE.Object3D(); let n = 0;
  for (let gy = -3; gy < ROWS + 3; gy++) for (let gx = -3; gx < COLS + 3; gx++) {
    const inside = gx >= 0 && gy >= 0 && gx < COLS && gy < ROWS;
    if (inside && lake.grid[gy * COLS + gx]) continue;
    if (n >= land.count) break;
    const [x, z] = toWorld(gx + 0.5, gy + 0.5);
    const edge = !inside || gx === 0 || gy === 0 || gx === COLS - 1 || gy === ROWS - 1;
    o.position.set(x, -0.2 + (edge ? 0.3 : 0), z); o.scale.set(1, edge ? 2 : 1, 1); o.updateMatrix();
    land.setMatrixAt(n++, o.matrix);
  }
  land.count = n; group.add(land);
  // a few placeholder trees: grey cones with their labels still on
  const r = rng(lake.seed + 5);
  for (let i = 0; i < 18; i++) {
    const a = r() * Math.PI * 2, x = Math.cos(a) * (COLS * CELL * 0.5 + 4 + r() * 6), z = Math.sin(a) * (ROWS * CELL * 0.5 + 4 + r() * 6);
    const t = new THREE.Mesh(new THREE.ConeGeometry(1.2, 4 + r() * 3, 6), mat('#9a9a9a')); t.position.set(x, 2.4, z); group.add(t);
    if (i % 6 === 0) { const s = sign('tree_placeholder', 2.4, 0.4, { fg: '#ff3fd0', bg: '#1b1b1b' }); s.position.set(x, 6.2, z); s.lookAt(0, 6.2, 0); group.add(s); }
  }
  { const s = sign(['TIDEWATER v0.3', '(c) E.L. 1997'], 5, 1.6, { fg: '#7fff9f', bg: '#031008', border: '#7fff9f' }); s.position.set(0, 4, -(ROWS * CELL) / 2 - 3); group.add(s); }
  // the rowboat you sit in
  const boat = new THREE.Group();
  const bs = slot(boat, 'boat');
  const hull = new THREE.Mesh(new THREE.BoxGeometry(2.6, 0.45, 1.1), mat('#5a3a24')); hull.position.y = 0.2; bs.add(hull);
  bs.add(block(-0.6, 0.3, 0, 0.3, 0.1, 1.0, '#7a5a3a'));
  const rod = block(0.2, 0.35, 0.45, 0.03, 2.2, 0.03, '#c9a26a'); rod.rotation.z = -0.9; rod.userData.keep = true; boat.add(rod);
  group.add(boat);
  // the line and the bobber
  const lineGeo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]);
  const line = new THREE.Line(lineGeo, new THREE.LineBasicMaterial({ color: '#eeeeee' })); line.frustumCulled = false; line.visible = false; group.add(line);
  const bobber = new THREE.Mesh(new THREE.SphereGeometry(0.09, 8, 6), mat('#ff4030', { emissive: '#ff2010', ei: 0.4 })); bobber.visible = false; group.add(bobber);
  const bang = new THREE.Sprite(new THREE.SpriteMaterial({ map: canvasTex(textCanvas('!', { w: 64, h: 96, fg: '#ffe680', bg: null, border: null, font: 'bold 80px "Courier New", monospace' })), transparent: true, depthWrite: false }));
  bang.scale.set(0.5, 0.75, 1); bang.visible = false; group.add(bang);
  // log-off post on the little jetty you start beside
  const post = block(-1.6, -0.3, -1.4, 0.3, 1.5, 0.3, '#7a5a3a'); group.add(post);
  const ps = sign('LOG OFF', 0.9, 0.3, { fg: '#7fff9f', bg: '#031008', border: '#7fff9f' }); ps.position.set(-1.6, 1.35, -1.25); group.add(ps);
  L.things.push({ min: [-2.4, -1, -2.2], max: [-0.8, 2, -0.6], prompt: 'Log off TIDEWATER', act: (g) => g.endTidewater() });

  const tw = { ...lake, L, boat: { x: 0, z: 0, yaw: 0, speed: 0 }, fish: [], state: 'row', t: 0, catches: 0, timer: 600, target: null, fragment: undefined, reelGot: 0, line, bobber, bang, boatMesh: boat, rod };
  for (let i = 0; i < 5; i++) tw.fish.push(spawnFish(tw));
  fetch(`api/tidewater?op=${encodeURIComponent(G.save.opId)}&first=${encodeURIComponent(G.save.firstNight || '')}`)
    .then((res) => (res.ok ? res.json() : null)).then((j) => { tw.fragment = j && j.fragment ? j.fragment : null; })
    .catch(() => { tw.fragment = null; });
  G.tw = tw;
  L.update = (g, dt) => updateTidewater(g, dt);
  return L;
}

function land(G, tw) {
  const f = tw.target;
  tw.fish = tw.fish.filter((x) => x !== f);
  tw.L.group.remove(f.mesh);
  tw.catches++;
  if (f.rare) {
    if (tw.fragment) {
      G.save.flags.fragment = tw.fragment; G.persist();
      G.ui.card({ title: 'A pale fish with a brass tag', lines: [`The tag is stamped: FRAGMENT ${tw.fragment.pos} OF 64 — "${tw.fragment.word}"`, 'Every operator\'s lake holds a different one. Nobody can finish the sentence alone.'] });
    } else {
      G.ui.card({ title: 'A pale fish with a brass tag', lines: ['The tag reads: NO CARRIER.', 'Fragments are issued by the station\'s server, never shipped with the game. Run the full server (npm run serve:full) and fish again.'] });
    }
  } else if (tw.r() < 0.35) {
    G.say(TIDEWATER_JUNK[Math.floor(tw.r() * TIDEWATER_JUNK.length)], 6);
  } else {
    const name = TIDEWATER_FISH[Math.floor(tw.r() * TIDEWATER_FISH.length)];
    G.say(`A ${name}, ${(0.3 + tw.r() * 2.4).toFixed(1)} kg. You let it go.`);
  }
  tw.fish.push(spawnFish(tw, tw.catches >= 3 && !tw.fish.some((x) => x.rare) && !G.save.flags.rareCaught));
  if (f.rare) G.save.flags.rareCaught = true;
  tw.state = 'row'; tw.target = null;
}

export function updateTidewater(G, dt) {
  const tw = G.tw, inp = G.input, b = tw.boat;
  tw.t += dt; tw.timer -= dt;
  if (tw.timer <= 0) { G.endTidewater(); return; }
  // fish wander
  for (const f of tw.fish) {
    if (f === tw.target && tw.state !== 'row') { f.mesh.position.y = -0.3 + (tw.state === 'bite' ? Math.sin(tw.t * 30) * 0.05 : -0.1); continue; }
    const nx = f.x + f.vx * dt, nz = f.z + f.vz * dt;
    if (isWater(tw, nx, nz)) { f.x = nx; f.z = nz; } else { f.vx = -f.vx; f.vz = -f.vz; }
    if (tw.r() < dt * 0.3) { f.vx = (tw.r() - 0.5) * 2.8; f.vz = (tw.r() - 0.5) * 1.8; }
    f.mesh.position.set(f.x, -0.42, f.z);
    f.mesh.rotation.y = -Math.atan2(f.vz, f.vx);
  }
  // row: W/S forward and back the way you're looking, A/D to turn the boat
  if (tw.state === 'row') {
    const thrust = (inp.is('fwd') ? 1 : 0) - (inp.is('back') ? 1 : 0);
    const turn = (inp.is('sright') ? 1 : 0) - (inp.is('sleft') ? 1 : 0);
    G.yaw -= turn * 1.2 * dt;
    b.speed = clamp(b.speed + thrust * 3 * dt, -1.5, 3.2);
  }
  b.speed *= Math.pow(0.55, dt);
  const fx = -Math.sin(G.yaw), fz = -Math.cos(G.yaw);
  const nx = b.x + fx * b.speed * dt, nz = b.z + fz * b.speed * dt;
  const ok = (x, z) => isWater(tw, x + fx * 1.1, z + fz * 1.1) && isWater(tw, x, z);
  if (ok(nx, b.z)) b.x = nx; else b.speed *= -0.3;
  if (ok(b.x, nz)) b.z = nz;
  const p = G.body;
  p.x = b.x; p.z = b.z; p.y = -0.75 + Math.sin(tw.t * 1.3) * 0.04;
  tw.boatMesh.position.set(b.x, -0.5 + Math.sin(tw.t * 1.3) * 0.04, b.z);
  tw.boatMesh.rotation.y = G.yaw + Math.PI / 2;
  tw.boatMesh.rotation.x = Math.sin(tw.t * 0.9) * 0.03;
  // the line
  const tipX = b.x + fx * 1.2 - fz * 0.4, tipZ = b.z + fz * 1.2 + fx * 0.4;
  if (tw.target && tw.state !== 'row') {
    const f = tw.target;
    tw.bobber.visible = tw.line.visible = true;
    const sink = tw.state === 'bite' ? -0.12 : 0;
    tw.bobber.position.set(f.x, -0.28 + sink + Math.sin(tw.t * 3) * 0.02, f.z);
    const a = tw.line.geometry.attributes.position;
    a.setXYZ(0, tipX, 1.4, tipZ); a.setXYZ(1, f.x, -0.26 + sink, f.z); a.needsUpdate = true;
  } else tw.bobber.visible = tw.line.visible = false;
  tw.bang.visible = tw.state === 'bite';
  if (tw.target) tw.bang.position.set(tw.target.x, 0.9, tw.target.z);

  const cast = inp.pressed('jump');
  if (tw.state === 'row') {
    if (cast) {
      // the nearest fish in front of you, within a cast
      let near = null, best = 1e9;
      for (const f of tw.fish) {
        const dx = f.x - b.x, dz = f.z - b.z, d = Math.hypot(dx, dz);
        if (d > 7 || (dx * fx + dz * fz) / (d || 1) < 0.5) continue;
        if (d < best) { best = d; near = f; }
      }
      if (!near) G.msg('Nothing in front of the boat. Look for a shadow under the water.');
      else { tw.target = near; tw.state = 'wait'; tw.t0 = tw.t; tw.wait = 1 + tw.r() * 2.2; G.audio.blip(400, 0.05, 'sine'); }
    }
  } else if (tw.state === 'wait') {
    if (cast) { G.msg('Too early. It swims off.'); tw.state = 'row'; tw.target = null; }
    else if (tw.t - tw.t0 > tw.wait) { tw.state = 'bite'; tw.t0 = tw.t; G.audio.blip(900, 0.08, 'square', 0.06); }
  } else if (tw.state === 'bite') {
    if (cast) { tw.state = 'reel'; tw.t0 = tw.t; tw.reelGot = 0; }
    else if (tw.t - tw.t0 > 0.8) { G.msg('Too slow. It got away.'); tw.state = 'row'; tw.target = null; }
  } else if (tw.state === 'reel') {
    if (cast) { tw.reelGot++; G.audio.blip(500 + tw.reelGot * 40, 0.03, 'triangle'); }
    const need = tw.target.rare ? 12 : 8;
    const f = tw.target, k = 0.12;
    f.x += (b.x - f.x) * k * dt * 4 * (tw.reelGot / need); f.z += (b.z - f.z) * k * dt * 4 * (tw.reelGot / need);
    if (tw.reelGot >= need) land(G, tw);
    else if (tw.t - tw.t0 > 3) { G.msg('The line goes slack.'); tw.state = 'row'; tw.target = null; }
  }
  const mm = Math.max(0, Math.floor(tw.timer / 60)), ss = String(Math.max(0, Math.floor(tw.timer % 60))).padStart(2, '0');
  const reel = tw.state === 'reel' ? `   REEL ${'#'.repeat(tw.reelGot)}${'.'.repeat(Math.max(0, (tw.target.rare ? 12 : 8) - tw.reelGot))}  tap SPACE` : tw.state === 'bite' ? '   ! BITE — SPACE' : '';
  G.hudNote = `TIDEWATER v0.3   CATCH ${tw.catches}   ${mm}:${ss}${reel}`;
}
