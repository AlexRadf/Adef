// TIDEWATER: the hidden fishing game on the half-built station's terminal.
// The lake comes from your operator ID and the date of your first night. The rare fish's
// fragment comes from the server; it is never in the client.
import { R, T, rng, hashStr, clamp } from './engine.js';
import { TIDEWATER_JUNK, TIDEWATER_FISH } from './data.js';

const COLS = 40, ROWS = 22, C = 8;

export function makeLake(op, first) {
  const seed = hashStr(`${op}|${first || 'unknown'}`);
  const r = rng(seed);
  const cx = 20, cy = 11, rx = 11 + r() * 7, ry = 6 + r() * 3;
  const grid = new Uint8Array(COLS * ROWS);
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const dx = (x - cx) / rx, dy = (y - cy) / ry;
    const n = Math.sin(x * 0.7 + seed % 13) * 0.12 + Math.cos(y * 0.9 + seed % 7) * 0.12 + (r() - 0.5) * 0.2;
    grid[y * COLS + x] = dx * dx + dy * dy + n < 1 ? 1 : 0;
  }
  for (let i = 0; i < 4; i++) { // a few rocks out in the water, never at the centre
    const x = Math.floor(cx + (r() - 0.5) * rx), y = Math.floor(cy + (r() - 0.5) * ry);
    if (Math.abs(x - cx) + Math.abs(y - cy) > 3) grid[y * COLS + x] = 0;
  }
  grid[cy * COLS + cx] = 1;
  return { grid, seed, r };
}

const water = (tw, px, py) => {
  const x = Math.floor(px / C), y = Math.floor(py / C);
  return x >= 0 && y >= 0 && x < COLS && y < ROWS && tw.grid[y * COLS + x] === 1;
};

function spawnFish(tw, rare = false) {
  for (let k = 0; k < 200; k++) {
    const x = tw.r() * COLS * C, y = tw.r() * ROWS * C;
    if (water(tw, x, y)) return { x, y, vx: (tw.r() - 0.5) * 12, vy: (tw.r() - 0.5) * 8, rare };
  }
  return { x: 160, y: 88, vx: 4, vy: 0, rare };
}

export function startTidewater(G) {
  const lake = makeLake(G.save.opId, G.save.firstNight);
  const tw = { ...lake, boat: { x: 164, y: 92 }, fish: [], state: 'row', t: 0, catches: 0, timer: 600, target: null, fragment: undefined, reelGot: 0 };
  for (let i = 0; i < 4; i++) tw.fish.push(spawnFish(tw));
  fetch(`api/tidewater?op=${encodeURIComponent(G.save.opId)}&first=${encodeURIComponent(G.save.firstNight || '')}`)
    .then((r) => (r.ok ? r.json() : null)).then((j) => { tw.fragment = j && j.fragment ? j.fragment : null; })
    .catch(() => { tw.fragment = null; });
  G.tw = tw;
  G.scene = 'tidewater';
  G.say('TIDEWATER. Arrows row the boat. Space casts near a fish. Esc leaves.');
}

function land(G, tw) {
  const f = tw.target;
  tw.fish = tw.fish.filter((x) => x !== f);
  tw.catches++;
  if (f.rare) {
    if (tw.fragment) {
      G.save.flags.fragment = tw.fragment; G.persist();
      G.ui.card({ title: 'A pale fish with a brass tag', lines: [`The tag is stamped: FRAGMENT ${tw.fragment.pos} OF 64 — "${tw.fragment.word}"`, `On the back, smaller: ${G.save.opId} ${tw.fragment.pos} ${tw.fragment.sig}`, 'Every operator\'s lake holds one. Nobody can finish the sentence alone. Somebody else has the word before yours, and the one after.'] });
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
  const tw = G.tw, inp = G.input;
  tw.t += dt; tw.timer -= dt;
  if (inp.pressed('esc') || tw.timer <= 0) { G.endTidewater(); return; }
  for (const f of tw.fish) {
    if (f === tw.target && tw.state !== 'row') continue;
    const nx = f.x + f.vx * dt, ny = f.y + f.vy * dt;
    if (water(tw, nx, ny)) { f.x = nx; f.y = ny; } else { f.vx = -f.vx; f.vy = -f.vy; }
    if (tw.r() < dt * 0.3) { f.vx = (tw.r() - 0.5) * 14; f.vy = (tw.r() - 0.5) * 9; }
  }
  const b = tw.boat;
  if (tw.state === 'row') {
    const dx = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0), dy = (inp.is('down') ? 1 : 0) - (inp.is('up') ? 1 : 0);
    const nx = b.x + dx * 34 * dt, ny = b.y + dy * 34 * dt;
    if (water(tw, nx, b.y)) b.x = nx;
    if (water(tw, b.x, ny)) b.y = ny;
    if (inp.pressed('jump')) {
      const near = tw.fish.find((f) => Math.hypot(f.x - b.x, f.y - b.y) < 22);
      if (!near) G.msg('Nothing near the boat.');
      else { tw.target = near; tw.state = 'wait'; tw.t = 0; tw.wait = 1 + tw.r() * 2.2; G.audio.blip(400, 0.05, 'sine'); }
    }
  } else if (tw.state === 'wait') {
    if (inp.pressed('jump')) { G.msg('Too early. It swims off.'); tw.state = 'row'; tw.target = null; }
    else if (tw.t > tw.wait) { tw.state = 'bite'; tw.t = 0; G.audio.blip(900, 0.08, 'square', 0.06); }
  } else if (tw.state === 'bite') {
    if (inp.pressed('jump')) { tw.state = 'reel'; tw.t = 0; tw.reelGot = 0; }
    else if (tw.t > 0.8) { G.msg('Too slow. It got away.'); tw.state = 'row'; tw.target = null; }
  } else if (tw.state === 'reel') {
    if (inp.pressed('jump')) { tw.reelGot++; G.audio.blip(500 + tw.reelGot * 40, 0.03, 'triangle'); }
    if (tw.reelGot >= (tw.target.rare ? 12 : 8)) land(G, tw);
    else if (tw.t > 3) { G.msg('The line goes slack.'); tw.state = 'row'; tw.target = null; }
  }
}

export function drawTidewater(ctx, G) {
  const tw = G.tw;
  ctx.setTransform(2, 0, 0, 2, 0, 0);
  R(ctx, 0, 0, 320, 180, '#0b0f0b');
  for (let y = 0; y < ROWS; y++) for (let x = 0; x < COLS; x++) {
    const w = tw.grid[y * COLS + x];
    R(ctx, x * C, y * C + 4, C, C, w ? '#1d3a5a' : ((x + y) % 2 ? '#8c8c8c' : '#a3a3a3'));
    if (w && Math.sin(x * 1.3 + y + tw.t * 2) > 0.92) R(ctx, x * C + 2, y * C + 7, 3, 1, '#ffffff40');
  }
  for (const f of tw.fish) {
    ctx.globalAlpha = f.rare ? 0.6 + 0.3 * Math.sin(tw.t * 4) : 0.55;
    R(ctx, f.x - 4, f.y + 2, 8, 3, f.rare ? '#f0f0d0' : '#081420');
    R(ctx, f.x + (f.vx > 0 ? -6 : 4), f.y + 2.5, 2, 2, f.rare ? '#f0f0d0' : '#081420');
    ctx.globalAlpha = 1;
  }
  const b = tw.boat;
  if (tw.target && tw.state !== 'row') {
    ctx.strokeStyle = '#ddd'; ctx.lineWidth = 0.5; ctx.beginPath(); ctx.moveTo(b.x, b.y + 2); ctx.lineTo(tw.target.x, tw.target.y + 3); ctx.stroke();
  }
  R(ctx, b.x - 4, b.y + 2, 8, 4, '#7a5a3a'); R(ctx, b.x - 1, b.y - 1, 3, 3, '#e0b030');
  R(ctx, 0, 0, 320, 6, '#000');
  const mm = Math.max(0, Math.floor(tw.timer / 60)), ss = String(Math.max(0, Math.floor(tw.timer % 60))).padStart(2, '0');
  T(ctx, `TIDEWATER v0.3 (c) E.L. 1997   CATCH ${tw.catches}   ${mm}:${ss}   [SPACE] cast  [ESC] leave`, 2, 0.5, '#7fff9f', 4.5);
  if (tw.state === 'bite') T(ctx, '!', b.x, b.y - 12, '#ffe680', 10, 'center');
  if (tw.state === 'reel') {
    const need = tw.target.rare ? 12 : 8;
    R(ctx, b.x - 12, b.y - 10, 24, 3, '#333'); R(ctx, b.x - 12, b.y - 10, 24 * clamp(tw.reelGot / need, 0, 1), 3, '#7fff9f');
    T(ctx, 'tap SPACE', b.x, b.y - 18, '#7fff9f', 5, 'center');
  }
}
