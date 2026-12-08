// The station's own small troubles: the power, the generator in the shed, the lantern by the
// door, and the handset the mainland calls on. world3d.js builds the objects (L.st); this file
// keeps the state for the night (G.station) and makes it behave. Nothing here puts words on
// the screen except the voice on the handset.
//
// The power cut. The first night after rough weather (a Gale, Rain or Snow forecast), or night 3
// if there hasn't been any, the power goes a few minutes after eight. The hut goes dark, the
// terminal and the radio with it. Fixing it, in the shed north-west of the hut:
//   take the lantern from beside the hut door (it's dark in there);
//   the fuse box: the fuse is blown. The spare is in the tin on the shelf. Fit it;
//   the generator, in the order on the plate above it: fuel valve open, choke out, primer
//   bulb three times, pull the cord. Push the choke back in once it runs, or it stalls;
//   the breaker on the fuse box, up. Power.
import { COMMS, COMMS_NAME } from './data.js';

const ROUGH = ['Gale', 'Rain', 'Snow'];

export function stationNight(G) {
  const s = G.save, n = s.night;
  const cut = !G.rebuild && !G.relayMode && n >= 2 && n <= 4 && !s.flags.powerCutDone && (n === 3 || ROUGH.includes(s.weather));
  const c = COMMS[n];
  G.station = {
    cut, cutAt: 20, cutDone: false, power: true, restoredAt: null,
    haveFuse: false, fuseIn: !cut, breaker: true, valve: false, choke: false, primes: 0, running: !cut, runT: 0,
    lantern: false, flick: 0,
    call: c && !G.rebuild && !G.relayMode ? { lines: c.lines, at: c.at, after: c.after, state: 'wait', ringT: 0, rang: 0 } : null,
  };
}

const powered = (G) => !G.station || G.station.power;
export const hasPower = powered;

// Lights, screen and radio follow the power.
export function setPower(G, L, on) {
  const h = L.hutLights; if (!h) return;
  const lamp = on && !L.stayDark && !L.hutDark;
  L.lampIn.intensity = lamp ? 2.2 : 0; h.doorLight.intensity = lamp ? 1.2 : 0;
  h.doorHalo.visible = lamp; h.winHalo.visible = lamp; h.win.material.emissiveIntensity = lamp ? 0.3 : 0; h.doorStrip.visible = lamp;
  if (L.screen) L.screen.visible = on;
  if (L.screenHalo) L.screenHalo.visible = on;
  if (L.st && L.st.shedBulb) { L.st.shedBulb.intensity = on && G.station && G.station.restoredAt !== null ? 1.4 : 0; L.st.shedBulbMesh.visible = on && G.station && G.station.restoredAt !== null; }
}

// ------------------------------------------------------------------ sounds
function tone(G, f, dur, type = 'sine', vol = 0.04) { G.audio.blip(f, dur, type, vol); }
function sweep(G, f0, f1, dur, type = 'sawtooth', vol = 0.03) {
  const c = G.audio.ctx; if (!c) return;
  const o = c.createOscillator(), g = c.createGain(); o.type = type;
  o.frequency.setValueAtTime(f0, c.currentTime); o.frequency.exponentialRampToValueAtTime(f1, c.currentTime + dur);
  g.gain.setValueAtTime(vol, c.currentTime); g.gain.exponentialRampToValueAtTime(0.0005, c.currentTime + dur);
  o.connect(g); g.connect(G.audio.master); o.start(); o.stop(c.currentTime + dur + 0.05);
}
function engine(G, level, rough) {
  const a = G.audio, c = a.ctx; if (!c) return;
  if (!a.engine) {
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
    const g = c.createGain(); g.gain.value = 0; lp.connect(g); g.connect(a.master);
    const os = [42, 84, 126].map((f, i) => { const o = c.createOscillator(); o.type = i ? 'square' : 'sawtooth'; o.frequency.value = f; const og = c.createGain(); og.gain.value = [0.6, 0.15, 0.06][i]; o.connect(og); og.connect(lp); o.start(); return o; });
    a.engine = { g, os };
  }
  const t = c.currentTime;
  a.engine.g.gain.setTargetAtTime(level * 0.08, t, 0.25);
  const wob = rough ? 1 + Math.sin(t * 9) * 0.12 + (Math.random() - 0.5) * 0.08 : 1;
  a.engine.os.forEach((o, i) => o.frequency.setTargetAtTime([42, 84, 126][i] * wob, t, 0.05));
}

// ------------------------------------------------------------------ the things you use
export const act = {
  lantern(G) { G.station.lantern = true; tone(G, 300, 0.08, 'triangle', 0.03); },
  tin(G) { if (G.station.haveFuse || G.station.fuseIn) return; G.station.haveFuse = true; tone(G, 900, 0.05, 'square', 0.02); setTimeout(() => tone(G, 1100, 0.05, 'square', 0.02), 90); },
  fuse(G) {
    const st = G.station;
    if (st.fuseIn) return;
    if (!st.haveFuse) { tone(G, 160, 0.06, 'square', 0.03); return; }
    st.haveFuse = false; st.fuseIn = true; tone(G, 500, 0.05, 'square', 0.04); setTimeout(() => tone(G, 240, 0.08, 'square', 0.04), 70);
  },
  breaker(G, L) {
    const st = G.station;
    if (st.power) return;
    tone(G, 120, 0.12, 'square', 0.05);
    if (!st.fuseIn) { spark(G, L); return; }      // straight back down, with a crack
    if (!st.running) return;                       // up, and nothing to feed it
    st.power = true; st.breaker = true; st.restoredAt = G.clock; G.save.flags.powerCutDone = true; G.persist();
    st.flick = 0.9; // the lights come back unsteadily
  },
  valve(G) { const st = G.station; if (st.running) return; st.valve = !st.valve; tone(G, 220, 0.07, 'triangle', 0.03); },
  choke(G) { const st = G.station; st.choke = !st.choke; tone(G, 340, 0.05, 'square', 0.025); },
  bulb(G) { const st = G.station; if (st.running) return; st.primes = Math.min(5, st.primes + 1); sweep(G, 400, 150, 0.12, 'sine', 0.03); },
  cord(G) {
    const st = G.station;
    if (st.running) return;
    sweep(G, 90, 260, 0.35, 'sawtooth', 0.035);
    if (!st.valve) return;                                     // nothing in it
    if (st.primes < 3 || !st.choke) { setTimeout(() => { sweep(G, 70, 40, 0.3, 'square', 0.04); }, 300); if (st.primes > 0) st.primes--; return; } // a cough
    st.running = true; st.runT = 0; st.primes = 0;
    setTimeout(() => sweep(G, 50, 90, 0.5, 'square', 0.05), 250);
  },
  handset(G) {
    const call = G.station && G.station.call;
    if (!powered(G)) return;
    if (!call || call.state !== 'ringing') { tone(G, 425, 0.6, 'sine', 0.02); return; }
    call.state = 'done';
    tone(G, 1400, 0.04, 'square', 0.02);
    G.ui.subQueue.length = 0;
    for (const l of call.lines) G.say(`[${COMMS_NAME}] ${l}`, Math.max(3.5, l.length / 13));
    setTimeout(() => tone(G, 900, 0.05, 'square', 0.02), 600);
  },
};

function spark(G, L) {
  for (let i = 0; i < 5; i++) setTimeout(() => tone(G, 1800 + Math.random() * 1500, 0.03, 'square', 0.04), i * 40);
  if (L.st && L.st.sparkLight) { L.st.sparkLight.intensity = 6; setTimeout(() => { L.st.sparkLight.intensity = 0; }, 120); }
}

// ------------------------------------------------------------------ every frame, on the island
const _f = { x: 0, z: 0 };
export function tickStation(G, L, dt) {
  const st = G.station, S = L.st;
  if (!st || !S) return;
  const p = G.body;
  // the cut: a flicker, a thump, dark
  if (st.cut && !st.cutDone && G.clock >= st.cutAt) {
    st.cutDone = true; st.power = false; st.breaker = false; st.running = false; st.fuseIn = false;
    st.flick = 1.1; st.goingOut = true;
    G.audio.thunder();
    if (G.station.call && G.station.call.state === 'ringing') G.station.call.state = 'wait';
  }
  if (st.flick > 0) {
    st.flick -= dt;
    const on = st.flick <= 0 ? st.power : G.steady() ? st.power : Math.random() < 0.5;
    setPower(G, L, on);
    if (st.flick <= 0) st.goingOut = false;
  } else if (L.lastPower !== st.power) setPower(G, L, st.power);
  L.lastPower = st.flick > 0 ? null : st.power;

  // the generator
  if (st.running) {
    st.runT += dt;
    if (st.choke && st.runT > 6) { st.running = false; sweep(G, 60, 30, 0.6, 'square', 0.05); } // left on choke, it floods and dies
  }
  const dShed = p ? Math.hypot(p.x - S.x, p.z - S.z) : 99;
  engine(G, st.running ? Math.max(0, 1 - dShed / 22) : 0, st.running && st.choke);
  // the parts, as they are
  S.valve.rotation.z = st.valve ? -1.2 : 0;
  S.choke.position.z = S.chokeZ + (st.choke ? 0.07 : 0);
  S.bulb.scale.setScalar(1 - Math.min(st.primes, 3) * 0.06);
  S.fuse.material.color.set(st.fuseIn ? '#c88a4a' : '#151515');
  S.breaker.rotation.x = st.power ? 0 : 0.9;
  S.tinLid.visible = !(st.haveFuse || st.fuseIn);
  S.gen.position.y = st.running ? Math.sin(G.time * 60) * 0.004 : 0;
  // the lantern, carried or on its hook
  S.hung.visible = !st.lantern;
  S.hungLight.intensity = st.lantern ? 0 : 0.5;
  if (st.lantern && p) {
    _f.x = -Math.sin(G.yaw); _f.z = -Math.cos(G.yaw);
    S.carried.position.set(p.x + _f.x * 0.35 + _f.z * 0.25, p.y + 1.25, p.z + _f.z * 0.35 - _f.x * 0.25);
    S.carried.intensity = 2.4 * (G.steady() ? 1 : 0.92 + Math.sin(G.time * 13) * 0.05 + Math.sin(G.time * 31) * 0.03);
  } else S.carried.intensity = 0;

  // the handset
  const call = st.call;
  if (call) {
    const due = G.clock >= call.at && (call.after !== 'power' || (st.restoredAt !== null ? G.clock >= st.restoredAt + 6 : !st.cut));
    if (call.state === 'wait' && due && st.power && !G.broadcastSent) { call.state = 'ringing'; call.ringT = 0; }
    if (call.state === 'ringing') {
      call.ringT += dt;
      const dHut = p ? Math.hypot(p.x - 2.4, p.z + 2.6) : 0, vol = 0.05 * Math.max(0.15, 1 - dHut / 30);
      const ph = call.ringT % 3;
      if (ph < dt) { tone(G, 820, 0.35, 'square', vol * 0.5); setTimeout(() => tone(G, 820, 0.35, 'square', vol * 0.5), 450); }
      S.callLamp.material.emissiveIntensity = ph < 1 ? 2 : 0.1;
      if (call.ringT > 90 || !st.power) { call.state = st.power ? 'missed' : 'wait'; }
    } else S.callLamp.material.emissiveIntensity = 0.05;
  }
}
