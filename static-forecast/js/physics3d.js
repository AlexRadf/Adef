// First-person physics: an upright box body against axis-aligned boxes and an optional
// heightfield. Solids are { min:[x,y,z], max:[x,y,z], oneWay?, active?, push?, vel? }.
// gdir is gravity's sign: +1 normal, -1 for Under the Island.
export const GRAVITY = 14, JUMP_V = 5.2, WALK = 3.2, SPRINT = 5.2, STEP = 0.36;

export const isOn = (s) => (s.active === undefined ? true : typeof s.active === 'function' ? s.active() : s.active);

export function makeBody(x, y, z) {
  return { x, y, z, hw: 0.25, h: 1.7, vx: 0, vy: 0, vz: 0, onGround: false, ground: null, coyote: 0, buffer: 0, climb: false, bob: 0 };
}

export const solid = (x0, y0, z0, x1, y1, z1, o = {}) => ({ min: [Math.min(x0, x1), Math.min(y0, y1), Math.min(z0, z1)], max: [Math.max(x0, x1), Math.max(y0, y1), Math.max(z0, z1)], ...o });
// centre-bottom form, matching gfx.block()
export const solidAt = (x, y, z, w, h, d, o) => solid(x - w / 2, y, z - d / 2, x + w / 2, y + h, z + d / 2, o);

export function overlaps(b, s) {
  return b.x - b.hw < s.max[0] && b.x + b.hw > s.min[0] && b.y < s.max[1] && b.y + b.h > s.min[1] && b.z - b.hw < s.max[2] && b.z + b.hw > s.min[2];
}
function blocked(b, solids) {
  for (const s of solids) if (!s.oneWay && !s.ghost && isOn(s) && overlaps(b, s)) return true;
  return false;
}

export function moveBody3(b, L, dt) {
  const gdir = L.gdir || 1, solids = L.solids;
  const wasGround = b.onGround;
  b.hit = null;
  for (const axis of ['x', 'z']) {
    const d = (axis === 'x' ? b.vx : b.vz) * dt;
    if (!d) continue;
    b[axis] += d;
    const i = axis === 'x' ? 0 : 2;
    for (const s of solids) {
      if (s.oneWay || s.ghost || !isOn(s) || !overlaps(b, s)) continue;
      if (s.push && s.push(axis, d)) { if (!overlaps(b, s)) continue; }
      if (gdir > 0 && wasGround && s.max[1] - b.y <= STEP && s.max[1] > b.y) {
        const old = b.y; b.y = s.max[1];
        if (!blocked(b, solids)) continue;
        b.y = old;
      }
      b[axis] = d > 0 ? s.min[i] - b.hw - 1e-4 : s.max[i] + b.hw + 1e-4;
      if (axis === 'x') b.vx = 0; else b.vz = 0;
      b.hit = s;
    }
  }
  const prevY = b.y;
  b.y += b.vy * dt;
  b.onGround = false; b.ground = null;
  for (const s of solids) {
    if (s.ghost || !isOn(s) || !overlaps(b, s)) continue;
    if (s.oneWay) {
      if (gdir > 0 && b.vy <= 0 && prevY >= s.max[1] - 0.06) { b.y = s.max[1]; b.vy = 0; b.onGround = true; b.ground = s; }
      else if (gdir < 0 && b.vy >= 0 && prevY + b.h <= s.min[1] + 0.06) { b.y = s.min[1] - b.h; b.vy = 0; b.onGround = true; b.ground = s; }
      continue;
    }
    if (b.vy < 0 || (b.vy === 0 && prevY >= s.max[1] - 0.02)) { b.y = s.max[1]; if (gdir > 0) { b.onGround = true; b.ground = s; } }
    else { b.y = s.min[1] - b.h; if (gdir < 0) { b.onGround = true; b.ground = s; } }
    b.vy = 0;
  }
  // terrain
  if (L.heightAt && gdir > 0 && !b.onGround) {
    const g = L.heightAt(b.x, b.z);
    if (g !== null) {
      if (b.y < g && prevY >= g - 0.45) { b.y = g; b.vy = 0; b.onGround = true; }
      else if (wasGround && b.vy <= 0 && b.y > g && b.y - g < 0.3) { b.y = g; b.vy = 0; b.onGround = true; }
    }
  }
}

// Ray against an axis-aligned box; returns distance or Infinity.
export function rayBox(o, d, min, max) {
  let t0 = 0, t1 = Infinity;
  for (let i = 0; i < 3; i++) {
    if (Math.abs(d[i]) < 1e-9) { if (o[i] < min[i] || o[i] > max[i]) return Infinity; continue; }
    let a = (min[i] - o[i]) / d[i], c = (max[i] - o[i]) / d[i];
    if (a > c) [a, c] = [c, a];
    t0 = Math.max(t0, a); t1 = Math.min(t1, c);
    if (t0 > t1) return Infinity;
  }
  return t0;
}
