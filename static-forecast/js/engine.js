// Small engine: input, AABB physics, seeded randomness, pixel drawing helpers, the player.
export const SCALE = 2;          // world pixels -> canvas pixels
export const W = 320, H = 180;   // main view, in world pixels

export const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
export const lerp = (a, b, t) => a + (b - a) * t;

export function hashStr(s) {
  let h = 2166136261 >>> 0;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  return h >>> 0;
}
export function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export const overlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
export const isOn = (s) => (s.active === undefined ? true : typeof s.active === 'function' ? s.active() : s.active);
export const S = (x, y, w, h, kind = 'rock', o = {}) => ({ x, y, w, h, kind, ...o });

// ---------------------------------------------------------------- input
const MAP = {
  left: ['ArrowLeft', 'KeyA'], right: ['ArrowRight', 'KeyD'],
  up: ['ArrowUp', 'KeyW'], down: ['ArrowDown', 'KeyS'],
  jump: ['Space', 'KeyZ', 'KeyK'], act: ['KeyE', 'KeyX', 'Enter'],
  esc: ['Escape'], mute: ['KeyM'],
  // first person
  fwd: ['KeyW', 'ArrowUp'], back: ['KeyS', 'ArrowDown'], sleft: ['KeyA'], sright: ['KeyD'],
  turnL: ['ArrowLeft'], turnR: ['ArrowRight'], sprint: ['ShiftLeft', 'ShiftRight'],
  tuneUp: ['KeyR', 'BracketRight'], tuneDown: ['KeyQ', 'BracketLeft'],
};
const GAME_KEYS = new Set(['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight']);

export class Input {
  constructor() {
    this.down = new Set();
    this.hit = new Set();
    this.idle = 0;
    this.any = false;
    const typing = (e) => e.target && e.target.closest && e.target.closest('input, textarea, select');
    addEventListener('keydown', (e) => {
      this.idle = 0;
      if (typing(e) && e.code !== 'Escape') return;
      if (!this.down.has(e.code)) this.hit.add(e.code);
      this.down.add(e.code);
      this.any = true;
      if (GAME_KEYS.has(e.code) && !typing(e)) e.preventDefault();
    });
    addEventListener('keyup', (e) => this.down.delete(e.code));
    addEventListener('blur', () => this.down.clear());
    for (const ev of ['pointerdown', 'pointermove', 'wheel', 'touchstart']) addEventListener(ev, () => { this.idle = 0; }, { passive: true });
    // mouse look (only while the pointer is locked) and touch-drag look
    this.mdx = 0; this.mdy = 0;
    addEventListener('mousemove', (e) => { if (document.pointerLockElement) { this.mdx += e.movementX; this.mdy += e.movementY; } });
    this.touchLook = null;
  }
  bindTouchLook(el) {
    el.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') this.touchLook = { id: e.pointerId, x: e.clientX, y: e.clientY }; });
    el.addEventListener('pointermove', (e) => {
      const t = this.touchLook;
      if (!t || t.id !== e.pointerId) return;
      this.mdx += (e.clientX - t.x) * 2; this.mdy += (e.clientY - t.y) * 2; t.x = e.clientX; t.y = e.clientY;
    });
    const end = (e) => { if (this.touchLook && this.touchLook.id === e.pointerId) this.touchLook = null; };
    el.addEventListener('pointerup', end); el.addEventListener('pointercancel', end);
  }
  takeMouse() { const d = [this.mdx, this.mdy]; this.mdx = this.mdy = 0; return d; }
  is(name) { return MAP[name].some((k) => this.down.has(k)); }
  pressed(name) { return MAP[name].some((k) => this.hit.has(k)); }
  press(code) { this.hit.add(code); this.down.add(code); this.idle = 0; }
  release(code) { this.down.delete(code); }
  endFrame() { this.hit.clear(); this.any = false; }
}

// ---------------------------------------------------------------- physics
// Moves a body through solids one axis at a time. gdir is gravity's sign (+1 down, -1 up).
export function moveBody(b, solids, dt, gdir = 1) {
  b.hitWall = null;
  b.x += b.vx * dt;
  for (const s of solids) {
    if (s.oneWay || s.ghost || !isOn(s) || !overlap(b, s)) continue;
    if (b.vx > 0) b.x = s.x - b.w; else if (b.vx < 0) b.x = s.x + s.w;
    else { // pushed into by something moving: resolve toward the nearer side
      if (b.x + b.w / 2 < s.x + s.w / 2) b.x = s.x - b.w; else b.x = s.x + s.w;
    }
    b.hitWall = s;
    b.vx = 0;
  }
  const prevY = b.y;
  b.y += b.vy * dt;
  b.onGround = false;
  b.ground = null;
  for (const s of solids) {
    if (s.ghost || !isOn(s) || !overlap(b, s)) continue;
    if (s.oneWay) {
      if (gdir > 0 && b.vy >= 0 && prevY + b.h <= s.y + 1.5) { b.y = s.y - b.h; b.vy = 0; b.onGround = true; b.ground = s; }
      else if (gdir < 0 && b.vy <= 0 && prevY >= s.y + s.h - 1.5) { b.y = s.y + s.h; b.vy = 0; b.onGround = true; b.ground = s; }
      continue;
    }
    if (b.vy > 0 || (b.vy === 0 && prevY + b.h <= s.y + 1)) {
      b.y = s.y - b.h; if (gdir > 0) { b.onGround = true; b.ground = s; }
    } else {
      b.y = s.y + s.h; if (gdir < 0) { b.onGround = true; b.ground = s; }
    }
    b.vy = 0;
  }
}

// ---------------------------------------------------------------- player
export const JUMP_V = 150, BASE_G = 400, RUN = 62;

export function makePlayer(x, y) {
  return { x, y, w: 6, h: 10, vx: 0, vy: 0, onGround: false, face: 1, climb: false, coyote: 0, buffer: 0, step: 0 };
}

export function updatePlayer(G, dt) {
  const p = G.player, L = G.level, inp = G.input;
  const gd = L.gdir || 1;
  const grav = BASE_G * (G.save.settings.gravity || 1);
  let dir = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
  if (L.reverse) dir = -dir;

  if (p.climb) {
    p.vx = 0;
    p.vy = ((inp.is('down') ? 1 : 0) - (inp.is('up') ? 1 : 0)) * 45;
    if (dir !== 0 || inp.pressed('jump')) {
      p.climb = false;
      p.vx = dir * RUN;
      if (inp.pressed('jump')) p.vy = -JUMP_V * 0.8;
    }
    p.x += p.vx * dt; p.y += p.vy * dt;
    return;
  }

  p.vx += (dir * RUN - p.vx) * Math.min(1, dt * (p.onGround ? 16 : 7));
  if (dir) p.face = dir;
  if (p.ground && p.ground.dx) p.x += p.ground.dx;
  if (p.ground && p.ground.dy) p.y += p.ground.dy;
  p.vy += grav * gd * dt;
  p.vy = clamp(p.vy, -260, 260);

  p.coyote = p.onGround ? 0.09 : p.coyote - dt;
  p.buffer = inp.pressed('jump') ? 0.12 : p.buffer - dt;
  if (p.buffer > 0 && p.coyote > 0) {
    p.vy = -gd * JUMP_V;
    p.buffer = 0; p.coyote = 0;
    G.audio && G.audio.blip(220, 0.05, 'square', 0.03);
  }
  if (!inp.is('jump') && p.vy * gd < -90) p.vy = -gd * 90; // short hop on release

  if (L.wind && !p.onGround) p.vx += L.wind * dt;
  moveBody(p, L.solids, dt, gd);
  if (p.onGround && Math.abs(p.vx) > 5) p.step += dt * 10;
}

// ---------------------------------------------------------------- drawing
export function R(ctx, x, y, w, h, c) { ctx.fillStyle = c; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }
export function T(ctx, s, x, y, c = '#ddd', size = 5, align = 'left') {
  ctx.fillStyle = c;
  ctx.font = `${size}px "Courier New", monospace`;
  ctx.textAlign = align;
  ctx.textBaseline = 'top';
  ctx.fillText(s, Math.round(x), Math.round(y));
}
export const rgb = (a, k = 1) => `rgb(${Math.round(a[0] * k)},${Math.round(a[1] * k)},${Math.round(a[2] * k)})`;

export function drawPlayer(ctx, p, gd = 1, opts = {}) {
  const x = Math.round(p.x), y = Math.round(p.y);
  ctx.save();
  if (gd < 0) { ctx.translate(0, y * 2 + p.h); ctx.scale(1, -1); }
  if (p.face < 0) { ctx.translate(x * 2 + p.w, 0); ctx.scale(-1, 1); }
  const coat = opts.coat || '#e0b030';
  const leg = Math.floor(p.step) % 2;
  R(ctx, x + 1, y, 4, 3, opts.skin || '#e8c39e');        // head
  R(ctx, x + 1, y, 4, 1, opts.hat || '#2a3a5a');         // hat
  R(ctx, x + 4, y + 1, 1, 1, '#222');                     // eye
  R(ctx, x, y + 3, 6, 5, coat);                            // oilskin
  R(ctx, x, y + 7, 6, 1, '#00000033');
  R(ctx, x + (leg ? 0 : 1), y + 8, 2, 2, '#333');          // boots
  R(ctx, x + (leg ? 4 : 3), y + 8, 2, 2, '#333');
  ctx.restore();
}

// A default solid renderer used by most levels.
export function drawSolid(ctx, s, t) {
  switch (s.kind) {
    case 'rock': R(ctx, s.x, s.y, s.w, s.h, '#3b3f46'); R(ctx, s.x, s.y, s.w, 2, '#5a616b'); break;
    case 'grass': R(ctx, s.x, s.y, s.w, s.h, '#3b3f46'); R(ctx, s.x, s.y, s.w, 2, '#4f6b45'); break;
    case 'plank': R(ctx, s.x, s.y, s.w - 1, s.h, '#7a5a3a'); R(ctx, s.x, s.y, s.w - 1, 1, '#9a7650'); break;
    case 'grid': {
      R(ctx, s.x, s.y, s.w, s.h, '#8c8c8c');
      ctx.fillStyle = '#a3a3a3';
      for (let gx = Math.floor(s.x / 8) * 8; gx < s.x + s.w; gx += 8)
        for (let gy = Math.floor(s.y / 8) * 8; gy < s.y + s.h; gy += 8)
          if (((gx + gy) / 8) % 2 === 0) ctx.fillRect(Math.max(gx, s.x), Math.max(gy, s.y), Math.min(8, s.x + s.w - gx), Math.min(8, s.y + s.h - gy));
      R(ctx, s.x, s.y, s.w, 1, '#d0d0d0');
      break;
    }
    case 'label': {
      R(ctx, s.x, s.y, s.w, s.h, '#1b1b1b');
      ctx.strokeStyle = '#ff3fd0'; ctx.lineWidth = 0.5; ctx.strokeRect(s.x + 0.25, s.y + 0.25, s.w - 0.5, s.h - 0.5);
      T(ctx, s.text || s.kind, s.x + 2, s.y + 1.5, '#ff3fd0', 4.5);
      break;
    }
    case 'crate': R(ctx, s.x, s.y, s.w, s.h, '#8a6436'); R(ctx, s.x + 1, s.y + 1, s.w - 2, s.h - 2, '#a77a44'); R(ctx, s.x, s.y + s.h / 2 - 0.5, s.w, 1, '#6a4a26'); break;
    case 'scaffold': R(ctx, s.x, s.y, s.w, 2, '#9a8a6a'); for (let i = s.x + 2; i < s.x + s.w; i += 10) R(ctx, i, s.y + 2, 1, 6, '#6a5a44'); break;
    default: R(ctx, s.x, s.y, s.w, s.h, '#555');
  }
}

export function drawSolids(ctx, solids, t) {
  for (const s of solids) {
    if (s.hidden) continue;
    if (!isOn(s)) { if (s.drawOff) s.drawOff(ctx, s, t); continue; }
    if (s.draw) s.draw(ctx, s, t); else drawSolid(ctx, s, t);
  }
}
