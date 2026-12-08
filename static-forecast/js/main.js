// Static Forecast — boot, the first-person loop, nights, broadcasting and secrets.
import { SCALE, W, H, Input, makePlayer, updatePlayer, drawPlayer, clamp, R, T } from './engine.js';
import { THREE, skyDome, setSky, stars as makeStars, particles, tickParticles, dispose } from './gfx.js';
import { Look } from './look.js';
import { natureTick } from './nature.js';
import { tickAssets } from './assets.js';
import { makeBody, moveBody3, rayBox, GRAVITY, JUMP_V, WALK, SPRINT } from './physics3d.js';
import { Audio } from './audio.js';
import { UI } from './ui.js';
import { load, store, defaultSave, wipe } from './save.js';
import { NIGHTS, MORSE_COORDS, THREE_AM, REBUILD_LINES, NOTES, BARO_WORD } from './data.js';
import { BUILDERS, nightData, yawFor, TUNE } from './world3d.js';
import { below } from './levels.js';
import { tickBrowser, setTitleForNight, consoleGreeting, installClipboard, installPrint, pageTakeover, whisper, londonHour, drawFavicon } from './browser.js';
import { finalBroadcast, fatalException, creditsTooEarly, uninstallAsk, offTheMapEnd, recordEnding, relayEnding } from './endings.js';
import { Music } from './music.js';
import { stationNight } from './station.js';
import { startTidewater, updateTidewater, drawTidewater } from './tidewater.js';
import { startLost } from './lost404.js';
import { installRelayMessages, tickRelayMessages } from './relaymsg.js';
import { beginVisit, rollOdd, greeting, notePosition, touchVisit, sawOdd, K3401 } from './visits.js';

const params = new URLSearchParams(location.search);
const DEV = params.has('dev');
const IDLE_DREAM = Number(params.get('idle')) || 600;   // seconds idle before the Dream
const MINUTES_PER_SECOND = 0.5;                          // 240 game minutes = 8 real minutes
const D2R = Math.PI / 180;

const canvas = document.getElementById('game');
const scr = document.getElementById('screen2d');
const sctx = scr.getContext('2d');
const stage = document.getElementById('stage');
const belowCanvas = document.getElementById('below-canvas');
const bctx = belowCanvas.getContext('2d');

// ------------------------------------------------------------------ three.js
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
const post = new Look(renderer);
const scene = new THREE.Scene();
const camera = new THREE.PerspectiveCamera(72, 16 / 9, 0.05, 1200);
camera.rotation.order = 'YXZ';
const dome = skyDome(); scene.add(dome);
const starField = makeStars(); scene.add(starField);
const hemi = new THREE.HemisphereLight('#8090b0', '#302820', 1.4); scene.add(hemi);
const moon = new THREE.DirectionalLight('#c8d4ff', 0.9); scene.add(moon); scene.add(moon.target);
moon.castShadow = true;
moon.shadow.mapSize.set(2048, 2048);
Object.assign(moon.shadow.camera, { left: -32, right: 32, top: 32, bottom: -32, near: 1, far: 160 });
moon.shadow.bias = -0.0006; moon.shadow.normalBias = 0.03;
const moonDir = new THREE.Vector3(0, 1, 0);
const rainPts = particles(); scene.add(rainPts);
// The fog is drawn by the post pass (look.js), so materials don't use it; levels still steer near/far.
const fog = new THREE.Fog('#404050', 10, 120);
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight;
  renderer.setSize(w, h, false);
  post.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
}
addEventListener('resize', resize);

const G = {
  time: 0, scene: 'boot', freeze: 0, freezeKeys: new Set(), clock: 0,
  readings: new Set(), broadcastSent: false, draft: { word: null, text: '' }, footprintsTonight: new Set(),
  yaw: 0, pitch: 0, actLock: 0, realFog: false, near: null, level: null, body: null, player: null,
  flash: 0, tear: 0, rebuild: false, radioHeard: false, returnCount: 0, hudNote: '',
};
G.save = load() || defaultSave();
store(G.save); // keep the operator ID stable across reloads, even before the first night
beginVisit(G);
G.input = new Input();
G.input.bindTouchLook(canvas);
G.audio = new Audio();
G.audio.muted = G.save.settings.muted;
G.music = new Music(G.audio);
G.ui = new UI(G);
window.KELDA = DEV ? G : undefined;

G.persist = () => store(G.save);
G.say = (text, secs) => G.ui.say(text.replace('{op}', G.save.opId), secs);
G.msg = (text) => G.ui.msg(text);
G.steady = () => G.save.settings.steady;
G.toggleMute = () => { const st = G.save.settings; st.muted = !st.muted; G.audio.setMuted(st.muted); G.persist(); };
G.bearing = () => (((-G.yaw / D2R) % 360) + 360) % 360;
// Fade the picture to black, do something while it's black, and fade back in.
const fadeEl = document.getElementById('fade');
G.fade = (on, secs = 0.8) => { fadeEl.style.transitionDuration = `${G.steady() ? Math.min(secs, 0.4) : secs}s`; fadeEl.style.opacity = on ? '1' : '0'; };
G.fadeTo = (cb, secs = 0.8, hold = 0.25) => {
  if (G.fading) return;
  G.fading = true; G.fade(true, secs);
  setTimeout(() => { cb(); setTimeout(() => { G.fading = false; G.fade(false, secs); }, hold * 1000); }, secs * 1000);
};

// ------------------------------------------------------------------ pointer lock (Esc always gets you a menu)
const touch = matchMedia('(pointer: coarse)').matches;
let suppressUntil = 0;
G.lock = () => {
  if (touch || document.pointerLockElement || G.ui.open || !['play', 'sail'].includes(G.scene) || (G.level && G.level.external)) return;
  try { const r = canvas.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* not allowed right now */ }
};
G.unlock = () => { if (document.pointerLockElement) { suppressUntil = performance.now() + 600; document.exitPointerLock(); } };
canvas.addEventListener('click', () => { G.audio.start(); G.lock(); });
// Losing the pointer (Esc, alt-tab) pauses. Our own unlocks, and an unlock that is
// immediately followed by a re-lock, do not.
document.addEventListener('pointerlockchange', () => {
  if (document.pointerLockElement || performance.now() < suppressUntil) return;
  setTimeout(() => {
    if (!document.pointerLockElement && ['play', 'sail'].includes(G.scene) && !G.ui.open) G.ui.menu();
  }, 200);
});
G.onPanel = () => G.unlock();
G.onUiEmpty = () => G.lock();

// ------------------------------------------------------------------ levels
// Solid things cast and catch the moon's shadow; signs, glows and fog don't.
function shadeLevel(L) {
  L.group.traverse((o) => {
    if (!o.isMesh || o.userData.noShadow) return;
    const m = Array.isArray(o.material) ? o.material[0] : o.material;
    if (!m || m.isMeshBasicMaterial || m.isShaderMaterial || m.transparent) return;
    o.castShadow = o.userData.castShadow ?? true;
    o.receiveShadow = true;
  });
}
function applyAtmosphere(L) {
  const m0 = L.moon || ['#ffffff', 0, [0, 1, 0]];
  if (!L.sky.glowDir) L.sky.glowDir = m0[2];
  setSky(dome, L.sky);
  post.setAtmosphere(L.sky, L.fog, L.look);
  fog.color.set(L.fog.color); fog.near = L.fog.near; fog.far = L.fog.far;
  hemi.color.set(L.hemi[0]); hemi.groundColor.set(L.hemi[1]); hemi.intensity = L.hemi[2];
  const m = L.moon || ['#ffffff', 0, [0, 1, 0]];
  moon.color.set(m[0]); moon.intensity = m[1]; moonDir.set(...m[2]).normalize();
  moon.castShadow = m[1] > 0 && L.shadows !== false && G.save.settings.graphics !== 'simple';
  starField.visible = !!L.stars;
  renderer.setClearColor(L.fog.color);
}

G.go = (id, opts = {}) => {
  const prev = G.level;
  if (prev && prev.group) { scene.remove(prev.group); dispose(prev.group); }
  G.near = null; G.hudNote = '';
  G.scene = 'play';
  if (id === 'below') {
    G.level = below(G, Math.floor(belowCanvas.clientWidth / SCALE));
    G.player = makePlayer(G.level.spawn.x, G.level.spawn.y);
    G.body = null;
    G.unlock();
  } else {
    const L = BUILDERS[id](G, opts);
    G.level = L;
    scene.add(L.group);
    shadeLevel(L);
    applyAtmosphere(L);
    let { x, y, z, yaw } = L.spawn;
    if (opts.fromFog && id === 'island') {
      const b = nightData(G).wind * D2R, r = L.fogR - 10;
      x = Math.sin(b) * r; z = -Math.cos(b) * r; y = L.heightAt(x, z); yaw = yawFor(nightData(G).wind + 180);
    }
    if (opts.x !== undefined) x = opts.x;
    if (opts.y !== undefined) y = opts.y;
    if (opts.z !== undefined) z = opts.z;
    if (opts.yaw !== undefined) yaw = opts.yaw;
    G.body = makeBody(x, y, z);
    if (opts.climbTop && L.mastBase !== undefined) { G.body.x = 11; G.body.z = -6.5; G.body.y = L.mastBase + 12.4; G.body.climb = true; }
    G.yaw = yaw; G.pitch = 0;
    G.player = null;
    placeCamera(0);
  }
  if (id !== 'island' && id !== 'below') G.save.flags['seen_' + id] = true;
  G.persist();
};

// ------------------------------------------------------------------ nights
G.beginNight = (fromBed) => {
  if (G.save.night === 3) { G.fade(false, 0.3); showLoading(2.6, () => startNight(true)); return; }
  startNight(fromBed);
};

function startNight(fromBed) {
  const s = G.save;
  if (!s.firstNight) s.firstNight = new Date().toISOString().slice(0, 10);
  G.readings = new Set();
  G.clock = 0;
  G.broadcastSent = false;
  G.radioHeard = false;
  G.footprintsTonight = new Set();
  G.ui.subQueue.length = 0;
  G.oddRadioDone = false;
  rollOdd(G);
  const nd = nightData(G);
  G.draft = { word: null, text: '' };
  if (nd.prefill) G.draft = { ...nd.prefill, by: 'The forecast is already typed. You didn\'t type it.' };
  else if (s.settings.operators === 2 || s.settings.letHerFinish) G.draft = { word: 'Fog', text: 'she is still writing these', by: 'The second operator has started a forecast for you.' };
  setTitleForNight(G);
  pageTakeover(s.night >= 5 ? 2 : s.night >= 4 ? 1 : 0);
  whisper(s.opId);
  stationNight(G);
  G.persist();
  G.go('island');
  if (fromBed) wakeUp();
  for (const l of greeting(G)) G.say(l, 6);
  if (G.visit && G.visit.phase === 'mirror') sawOdd(G, 'mirror');
}

G.readInstrument = (name, text) => {
  G.readings.add(name);
  G.audio.blip(660, 0.05);
  G.say(text);
};

G.useRadio = async () => {
  const s = G.save;
  if (G.rebuild) {
    for (const l of REBUILD_LINES) G.say(l, 5);
    setTimeout(async () => {
      await G.ui.card({ title: 'Uninstall', lines: ['She rebuilt the station from memory, said goodbye properly, and stopped.', 'Your saved data is gone. The game will start fresh, with a new operator.'] });
      try { sessionStorage.removeItem('kelda.rebuild'); } catch { /* ignore */ }
      G.rebuild = false;
      const op = G.save.opId;
      G.save = defaultSave();
      G.save.opId = op;
      recordEnding(G, 'uninstall');
      G.toTitle();
    }, 21000);
    return;
  }
  if (G.radioHeard && s.night >= 3) {
    const v = await G.ui.card({ title: 'Radio', lines: ['The static rises and falls. Somewhere under it, a voice.'], buttons: [{ label: 'Listen again', value: 'listen' }, { label: 'Tune...', value: 'tune' }, { label: 'Leave it', value: null }] });
    if (v === 'tune') {
      const f = await G.ui.prompt({ title: 'Tune the radio', text: 'Frequency, in kHz.', placeholder: '1000' });
      if (f === null) return;
      const n = parseInt(f, 10);
      if (n === 3401) {
        sawOdd(G, 'k3401'); G.save.flags.k3401 = true; G.persist();
        await G.ui.card({ title: '3401 kHz', lines: K3401 });
        return;
      }
      if (n === TUNE) { G.tunedFreq = 1040; G.go('radio', {}); }
      else G.audio.blip(90, 0.4, 'sawtooth', 0.02);
      return;
    }
    if (v !== 'listen') return;
  }
  const nd = nightData(G);
  G.radioHeard = true;
  G.readings.add('radio');
  for (const l of nd.radio) G.say(l, Math.max(4, l.length / 15));
  if (s.settings.muted) for (const l of nd.muted) G.say(l, 6);
};

G.openTerminal = () => G.ui.terminal();

G.broadcast = (word, text, auto) => {
  const s = G.save, night = s.night;
  text = (text || '').trim();
  const lower = `${word} ${text}`.toLowerCase();
  s.forecasts.push({ night, word, text, auto: !!auto });
  G.broadcastSent = true;
  G.clock = 240;
  G.pendingWeather = word;
  G.audio.blip(330, 0.3, 'sawtooth', 0.04);
  G.persist();
  if (night === 5) {
    G.unlock();
    if (lower.includes('edda')) { fatalException(G); return; }
    finalBroadcast(G, word, text);
    return;
  }
  if (lower.includes('edda')) { s.flags.eddaSaid = true; G.say('[the second voice] Don\'t. Not yet. Not until the last night.', 5); }
  if (lower.includes('unfinished')) { s.flags.unfinished = true; G.say('[the second voice] Everything here is unfinished. Sleep, and I\'ll show you where I left it.', 6); }
  if (lower.includes(s.opId.toLowerCase())) { s.flags.opSaid = true; G.say(`[the second voice] ${s.opId}. The station hands out numbers that were somebody else's first. Mine was OP-0001. Nobody remembers that either.`, 7); }
  if (lower.includes(BARO_WORD.toLowerCase())) {
    s.flags.quiet = true;
  }
  if (londonHour() === 3) { s.flags.threeAm = true; G.say(THREE_AM, 9); }
  if (night === 2 && word === 'Fog' && text === NIGHTS[1].prefill.text) G.say('Relay: Received. Thank you, operator. Or whoever.', 4);
  G.persist();
};

G.sleep = async () => {
  if (G.rebuild || !G.broadcastSent) return;
  const s = G.save;
  if (G.scene !== 'play' || s.night >= 5 && !(s.flags.unfinished && !s.flags.dreamSeen)) return;
  goToBed(() => {
    if (s.flags.unfinished && !s.flags.dreamSeen) { s.flags.dreamSeen = true; G.go('dream', {}); G.fade(false, 1.6); return; }
    if (s.settings.memory) s.footprints[s.night] = [...G.footprintsTonight];
    s.weather = G.pendingWeather || s.weather;
    s.night += 1;
    G.persist();
    G.beginNight(true);
    G.fade(false, 2.2);
  });
};

// ------------------------------------------------------------------ getting into bed, and getting up
// A short camera move, no words: sit on the edge of the bunk, lie back, the picture goes dark.
const ease = (t) => { t = clamp(t, 0, 1); return t * t * (3 - 2 * t); };
const lerpA = (a, b, t) => a + ((((b - a) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI) - Math.PI) * t;
function goToBed(then) {
  const p = G.body;
  G.scene = 'cine';
  const from = { x: p.x, y: p.y + 1.55, z: p.z, yaw: G.yaw, pitch: G.pitch, roll: 0 };
  const sit = { x: -2.75, y: 1.05, z: 0.95, yaw: yawFor(270), pitch: -0.25, roll: 0 };
  const lie = { x: -3.3, y: 0.82, z: 0.45, yaw: yawFor(180), pitch: 1.25, roll: 0.12 };
  const L = G.level;
  G.cine = {
    t: 0,
    update(dt) {
      const t = (this.t += dt);
      const a = t < 1.3 ? from : sit, b = t < 1.3 ? sit : lie, k = t < 1.3 ? ease(t / 1.3) : ease((t - 1.3) / 1.6);
      camera.position.set(a.x + (b.x - a.x) * k, a.y + (b.y - a.y) * k, a.z + (b.z - a.z) * k);
      camera.rotation.set(a.pitch + (b.pitch - a.pitch) * k, lerpA(a.yaw, b.yaw, k), a.roll + (b.roll - a.roll) * k);
      if (t > 1.3 && !this.creak) { this.creak = true; G.audio.blip(110, 0.18, 'triangle', 0.025); }
      if (t > 2.3 && !this.dark) { this.dark = true; G.fade(true, 1.8); if (L.lampIn) this.lamp = L.lampIn.intensity; }
      if (this.dark && L.lampIn) L.lampIn.intensity = Math.max(0, L.lampIn.intensity - dt * 1.5);
      if (t > 4.6) { G.cine = null; then(); }
    },
  };
}
// The next night opens on the ceiling over the bunk, then you sit up and stand.
function wakeUp() {
  const p = G.body;
  p.x = -2.6; p.z = 1.0; p.y = 0;
  G.yaw = yawFor(90); G.pitch = -0.05;
  G.scene = 'cine';
  const lie = { x: -3.3, y: 0.82, z: 0.45, yaw: yawFor(180), pitch: 1.25, roll: 0.12 };
  const stand = { x: p.x, y: 1.55, z: p.z, yaw: G.yaw, pitch: G.pitch, roll: 0 };
  G.cine = {
    t: 0,
    update(dt) {
      const t = (this.t += dt), k = ease((t - 1.2) / 1.8);
      camera.position.set(lie.x + (stand.x - lie.x) * k, lie.y + (stand.y - lie.y) * k, lie.z + (stand.z - lie.z) * k);
      camera.rotation.set(lie.pitch + (stand.pitch - lie.pitch) * k, lerpA(lie.yaw, stand.yaw, k), lie.roll * (1 - k));
      if (t > 3.0) { G.cine = null; G.scene = 'play'; G.input.takeMouse(); }
    },
  };
  G.cine.update(0);
}

G.footprint = (x, z) => { if (G.save.settings.memory) G.footprintsTonight.add(`${Math.round(x / 3)},${Math.round(z / 3)}`); };

// "59 15 N 004 37 W", "59°15'N 4°37'W" and the Morse "5915N0437W" all mean the same place
const normCoords = (v) => String(v).toUpperCase().replace(/[^0-9NSEW]+/g, ' ')
  .replace(/(\d{2})(\d{2})([NSEW])/g, '$1 $2 $3').replace(/([NSEW])(\d)/g, '$1 $2').replace(/(\d)([NSEW])/g, '$1 $2')
  .trim().split(/\s+/).map((t) => (/^\d+$/.test(t) ? String(+t) : t)).join(' ');
G.useBoat = async () => {
  if (!G.save.flags.quiet) return;
  const v = await G.ui.prompt({ title: 'The boat', text: 'There are oars now. Where are you rowing to?', placeholder: 'coordinates' });
  if (v === null) return;
  if (normCoords(v) === normCoords(MORSE_COORDS)) startSail();
};

G.startTidewater = () => { G.unlock(); startTidewater(G); };
G.endTidewater = () => { G.scene = 'play'; G.tw = null; };

G.cutOptionsFound = async (fromLoading) => {
  G.save.flags.cutOptions = true; G.persist();
  await G.ui.card({ title: 'The door at the end of the bar', lines: [NOTES.loadingDoor] });
  if (!fromLoading) G.go('island', { x: 0, y: 0, z: 1, yaw: 0 });
};

G.creditsTooEarly = () => { G.unlock(); creditsTooEarly(G); };
G.uninstallAsk = () => uninstallAsk(G);
G.offTheMapEnd = () => offTheMapEnd(G);

// The seventh ending. The relay page (halyard/relay.html) leaves the sentence here once
// it's been broadcast correctly.
try { G.relay = JSON.parse(localStorage.getItem('kelda.relay')); } catch { G.relay = null; }
G.relayFinale = () => {
  G.relayMode = true; G.relayLightsOff = false;
  G.save.weather = 'Calm';
  G.go('island', { x: 0, y: 0, z: 17.5, yaw: 0 });
  G.ui.subQueue.length = 0;
  G.clock = 240; G.broadcastSent = true; // midnight
  const words = String(G.relay.sentence || '').trim().split(/\s+/);
  const lines = ['[the relay] Connection restored. Sixty-four operators on Kelda Rock.', '[the relay] Nobody is alone on the island tonight.'];
  for (let i = 0; i < words.length; i += 8) lines.push('[broadcast] ' + words.slice(i, i + 8).join(' '));
  for (const l of lines) G.say(l, 5);
  // the credits wait until the last line of the sentence has been read out
  const wait = setInterval(() => {
    if (!G.relayMode) { clearInterval(wait); return; }
    if (!G.ui.subQueue.length && G.ui.subT <= 0) { clearInterval(wait); setTimeout(() => relayEnding(G), 1500); }
  }, 500);
};

G.lost404 = () => {
  recordEnding(G, 'lost');
  G.scene = 'crash';
  setTimeout(() => {
    history.pushState({ kelda: 404 }, '', '404.html');
    stage.scrollIntoView();
    startLost({ onExit: () => { history.replaceState(null, '', './'); G.toTitle(); } });
  }, 900);
};

G.toTitle = () => {
  G.relayMode = false; G.relayLightsOff = false;
  G.ui.closeAll();
  G.unlock();
  if (G.level && G.level.group) { scene.remove(G.level.group); dispose(G.level.group); }
  G.level = BUILDERS.island(G);
  scene.add(G.level.group); shadeLevel(G.level);
  applyAtmosphere(G.level);
  G.body = null; G.player = null;
  G.scene = 'title';
  setTitleForNight(G);
  G.ui.title();
};

// "Start over" keeps the station's log of your visits; "Clear everything" doesn't.
G.eraseAndRestart = (all = false) => {
  const steady = G.save.settings.steady;
  wipe(all ? [] : ['kelda.visits']);
  G.save = defaultSave();
  G.save.settings.steady = steady;
  G.persist();
  beginVisit(G);
  G.toTitle();
};

// ------------------------------------------------------------------ the first-person controller
function inBox(p, b, pad = 0) {
  return p.x + p.hw > b.min[0] - pad && p.x - p.hw < b.max[0] + pad && p.y + p.h > b.min[1] && p.y < b.max[1] && p.z + p.hw > b.min[2] - pad && p.z - p.hw < b.max[2] + pad;
}

// On a mirrored visit the picture is flipped, so left and right are flipped with it: the
// controls feel normal and the world is the other way round. The compass isn't fooled.
G.mirrored = () => !!(G.visit && G.visit.phase === 'mirror' && !G.rebuild && ['play', 'title', 'cine'].includes(G.scene) && G.level && G.level.id !== 'mirror' && !G.level.external);
function look(dt) {
  const L = G.level, inp = G.input;
  const inv = (L && L.gdir < 0 ? -1 : 1) * (L && L.reverse ? -1 : 1) * (G.mirrored() ? -1 : 1);
  const [dx, dy] = inp.takeMouse();
  G.yaw -= dx * 0.0022 * inv;
  G.pitch = clamp(G.pitch - dy * 0.0022 * (L && L.gdir < 0 ? -1 : 1), -1.45, 1.45);
  G.yaw += ((inp.is('turnL') ? 1 : 0) - (inp.is('turnR') ? 1 : 0)) * 2.0 * dt * inv;
}

function movePlayer(dt) {
  const L = G.level, inp = G.input, p = G.body, gd = L.gdir || 1;
  const fw = (inp.is('fwd') ? 1 : 0) - (inp.is('back') ? 1 : 0);
  const st = ((inp.is('sright') ? 1 : 0) - (inp.is('sleft') ? 1 : 0)) * (gd < 0 ? -1 : 1) * (L.reverse ? -1 : 1) * (G.mirrored() ? -1 : 1);
  const sy = Math.sin(G.yaw), cy = Math.cos(G.yaw);
  const f = [-sy, -cy], r = [cy, -sy];

  // the mast ladder
  if (L.ladder && !p.climb && fw > 0 && inBox(p, L.ladder, 0.15) && f[1] < -0.3) { p.climb = true; p.vx = p.vz = 0; }
  if (p.climb) {
    p.vy = fw * 2.4;
    p.y += p.vy * dt;
    const g0 = L.heightAt ? L.heightAt(p.x, p.z) : 0;
    if (inp.pressed('jump') || !inBox(p, L.ladder, 0.4) || (fw < 0 && p.y <= g0 + 0.02)) {
      p.climb = false;
      if (inp.pressed('jump')) { p.vx = -f[0] * 2; p.vz = -f[1] * 2; }
    }
    if (p.y < g0) p.y = g0;
    return;
  }

  let tx = f[0] * fw + r[0] * st, tz = f[1] * fw + r[1] * st;
  const len = Math.hypot(tx, tz); if (len > 1) { tx /= len; tz /= len; }
  const speed = inp.is('sprint') ? SPRINT : WALK;
  tx *= speed; tz *= speed;
  const k = Math.min(1, dt * (p.onGround ? 10 : 1.6));
  p.vx += (tx - p.vx) * k; p.vz += (tz - p.vz) * k;
  if (L.wind && !p.onGround) { p.vx += L.wind[0] * dt; p.vz += L.wind[1] * dt; }
  if (p.ground) { if (p.ground.dy) p.y += p.ground.dy; if (p.ground.dz) p.z += p.ground.dz; if (p.ground.dx) p.x += p.ground.dx; }
  p.vy = clamp(p.vy - GRAVITY * gd * (G.save.settings.gravity || 1) * dt, -30, 30);
  p.coyote = p.onGround ? 0.1 : p.coyote - dt;
  p.buffer = inp.pressed('jump') ? 0.14 : p.buffer - dt;
  if (p.buffer > 0 && p.coyote > 0) { p.vy = JUMP_V * gd; p.buffer = 0; p.coyote = 0; G.audio.blip(200, 0.05, 'triangle', 0.02); }
  if (!inp.is('jump') && p.vy * gd > 3.2) p.vy = 3.2 * gd;
  moveBody3(p, L, dt);
  // the bob's phase keeps running; only its size eases off, so stopping doesn't shake the camera
  const sp = p.onGround ? Math.hypot(p.vx, p.vz) : 0;
  p.bob += dt * sp * 2.2;
  p.bobAmp = (p.bobAmp || 0) + (clamp(sp / 3.2, 0, 1.2) - (p.bobAmp || 0)) * Math.min(1, dt * 6);
}

function placeCamera() {
  const p = G.body, L = G.level;
  if (!p || !L) return;
  const gd = L.gdir || 1;
  const bob = G.steady() ? 0 : Math.sin(p.bob) * 0.03 * (p.bobAmp || 0);
  camera.position.set(p.x, p.y + (gd > 0 ? 1.55 + bob : 0.15 - bob), p.z);
  camera.rotation.set(G.pitch, G.yaw, gd < 0 ? Math.PI : 0);
}

const _dir = new THREE.Vector3();
function findNear() {
  const L = G.level, p = G.body;
  camera.getWorldDirection(_dir);
  const o = [camera.position.x, camera.position.y, camera.position.z], d = [_dir.x, _dir.y, _dir.z];
  let best = null, bd = 2.7;
  for (const t of L.things || []) {
    if (t.when && !t.when()) continue;
    const dist = inBox(p, t) ? 0.5 : rayBox(o, d, t.min, t.max);
    if (dist < bd) { bd = dist; best = t; }
  }
  return best;
}

// ------------------------------------------------------------------ the sea route off the map
function startSail() {
  G.scene = 'sail';
  const L = G.level;
  G.sail = { pos: 32000, speed: 0, jitter: 0, x: -37.6 };
  G.body = makeBody(-37.6, -1.0, L.boat.position.z);
  G.yaw = yawFor(270); G.pitch = 0;
  L.boat.position.x = -37.6;
  G.say('W to row.', 3);
  G.lock();
}
function updateSail(dt) {
  const s = G.sail, L = G.level, inp = G.input;
  look(dt);
  if (s.jitter > 0) {
    s.jitter -= dt;
    camera.fov = 72 + (G.steady() ? 0 : Math.sin(G.time * 37) * 25 * s.jitter);
    camera.updateProjectionMatrix();
    if (s.jitter <= 0) {
      camera.fov = 72; camera.updateProjectionMatrix();
      G.go('mirror', {});
    }
    return;
  }
  if (inp.is('fwd')) s.speed = Math.min(14, s.speed + dt * 3); else s.speed = Math.max(0, s.speed - dt * 2);
  s.x -= s.speed * dt;
  s.pos += s.speed * dt * 32;
  L.boat.position.x = s.x;
  G.body.x = s.x + 0.4; G.body.y = -1.0 + Math.sin(G.time * 1.3) * 0.05; G.body.z = 1.7;
  fog.far = clamp(120 - (-37.6 - s.x) * 4, 6, 120);
  if (s.pos > 32767) { s.pos = -32768; s.jitter = 2.4; G.audio.blip(80, 1.5, 'sawtooth', 0.05); }
  const pos = Math.floor(s.pos);
  G.hudNote = `POS X: ${pos.toLocaleString('en-GB')}  (int16)`;
  if (inp.pressed('back') && s.speed < 0.5) G.go('island', { x: -35, y: 0, z: 0, yaw: yawFor(90) });
}

// ------------------------------------------------------------------ the loading screen (2D, on the overlay)
function showLoading(dur, then) {
  G.unlock();
  G.scene = 'loading';
  G.loading = { p: 0, dur, then, walker: null, auto: G.save.night === 3 ? { x: 40 } : null };
}
function updateLoading(dt) {
  const L = G.loading, inp = G.input;
  if (!L.walker && (inp.pressed('left') || inp.pressed('right'))) L.walker = { x: 40 + L.p * 240 - 3 };
  if (L.auto) L.auto.x += dt * 30;
  if (L.walker) {
    const dir = (inp.is('right') ? 1 : 0) - (inp.is('left') ? 1 : 0);
    L.walker.x = clamp(L.walker.x + dir * 40 * dt, 36, 290);
    L.walker.step = (L.walker.step || 0) + (dir ? dt * 10 : 0);
    L.walker.face = dir || L.walker.face || 1;
    if (L.walker.x >= 286) {
      L.walker = null; L.p = 1;
      G.scene = 'loading-wait';
      G.cutOptionsFound(true).then(() => { const t = L.then; L.then = null; if (t) t(); });
    }
    return;
  }
  L.p += dt / L.dur;
  if (L.p >= 1 && L.then) { const t = L.then; L.then = null; t(); }
}
function drawLoading(c) {
  const L = G.loading;
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  R(c, 0, 0, W, H, '#000');
  T(c, G.rebuild ? 'REBUILDING FROM MEMORY' : 'KELDA ROCK AWS', 160, 70, '#7fd7ff', 7, 'center');
  c.strokeStyle = '#7fd7ff'; c.lineWidth = 0.5; c.strokeRect(39.5, 99.5, 241, 7);
  R(c, 41, 101, 238 * clamp(L.p, 0, 1), 5, '#7fd7ff');
  R(c, 284, 88, 8, 12, '#222'); R(c, 285, 89, 6, 11, '#7fd7ff22');
  T(c, `${Math.floor(clamp(L.p, 0, 1) * 100)}%`, 160, 112, '#7fd7ff', 6, 'center');
  if (L.walker) drawPlayer(c, { x: L.walker.x, y: 89, w: 6, h: 10, face: L.walker.face, step: L.walker.step });
  else if (L.auto && L.auto.x < 280) { c.globalAlpha = 0.6; drawPlayer(c, { x: L.auto.x, y: 89, w: 6, h: 10, face: 1, step: G.time * 8 }, 1, { coat: '#7a8aa0' }); c.globalAlpha = 1; }
}

// ------------------------------------------------------------------ play
function updatePlay(dt) {
  const L = G.level, inp = G.input;
  inp.idle += dt;
  if (inp.pressed('esc')) { G.ui.menu(); return; }
  if (L.external) { updateBelow(dt); return; }
  look(dt);
  if (L.update) L.update(G, dt);
  if (G.level !== L || G.scene !== 'play') return;
  movePlayer(dt);
  placeCamera();
  if (L.id === 'island' && G.body && !G.rebuild) notePosition(G, G.body.x, G.body.z);
  else touchVisit(G);
  G.actLock = Math.max(0, G.actLock - dt);
  G.near = findNear();
  if (G.near && inp.pressed('act') && G.actLock <= 0) { G.near.act(G); G.actLock = 0.2; }
  if (G.level !== L || G.scene !== 'play') return;

  // the clock; midnight sends whatever is typed
  if (L.id !== 'dream' && !G.rebuild) {
    G.clock += dt * MINUTES_PER_SECOND;
    if (G.clock >= 230 && !G.warned10 && !G.broadcastSent) { G.warned10 = true; G.say('Relay: ten minutes to the broadcast, Kelda Rock.'); }
    if (G.clock >= 240 && !G.broadcastSent) {
      const d = G.draft;
      G.broadcast(d.word || 'Fog', d.text || 'she wrote this one', true);
      if (G.scene !== 'play') return;
    }
  }
  if (G.clock < 230) G.warned10 = false;

  const p = G.body;
  const island = L.id === 'island';
  if (island) {
    // the fog thickens as you walk out onto the flats
    const r = Math.hypot(p.x, p.z);
    const k = clamp((r - (L.fogR - 20)) / 18, 0, 1);
    fog.far = L.fog.far + (5 - L.fog.far) * k;
    fog.near = L.fog.near * (1 - k);
  }
  const windLvl = island ? (G.save.night === 5 ? 1 : G.save.weather === 'Gale' ? 0.8 : 0.3) : 0.1;
  const radioNear = island ? clamp(1 - Math.hypot(p.x - 3.1, p.z + 2.4) / 6, 0, 1) * (G.save.night >= 3 ? 0.8 : 0.4) : 0;
  if (L.id !== 'radio') G.audio.ambience(windLvl, island ? 0.6 : 0.1, radioNear);

  // Below the Page: scroll the window down past the game and the operator slips out of it
  if (island && p.onGround && !p.climb && !G.ui.open) {
    const rc = stage.getBoundingClientRect();
    if (rc.bottom < innerHeight * 0.3 && rc.bottom > -innerHeight) {
      G.belowFrom = { x: p.x, y: p.y, z: p.z, yaw: G.yaw };
      G.go('below', {});
      belowCanvas.scrollIntoView({ block: 'center', behavior: G.steady() ? 'auto' : 'smooth' });
      return;
    }
  }
  // The Dream: leave it alone for ten minutes
  if (island && inp.idle > IDLE_DREAM && !G.ui.open) { inp.idle = 0; G.save.flags.dreamSeen = true; G.go('dream', {}); return; }

  // glitches, from night 3 (never in steady mode)
  if (!G.steady() && island) {
    if (G.save.night >= 3 && Math.random() < dt / 25) G.tear = 0.12;
    if (G.save.night === 5 && Math.random() < dt / 14) { G.flash = 0.1; setTimeout(() => G.audio.thunder(), 400); }
  }
}

function updateBelow(dt) {
  const L = G.level;
  if (L.update) L.update(G, dt);
  if (G.level !== L) return;
  updatePlayer(G, dt);
  const r = stage.getBoundingClientRect();
  if (r.top > -20 && r.bottom > innerHeight * 0.6) {
    const b = G.belowFrom || {};
    G.go('island', { x: b.x, y: b.y, z: b.z, yaw: b.yaw });
  }
}

// ------------------------------------------------------------------ rendering
function render2dLevel(c, L) {
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  if (L.draw) L.draw(c, G);
  if (G.player) drawPlayer(c, G.player, 1);
}
function drawStatic(c, label) {
  c.setTransform(SCALE, 0, 0, SCALE, 0, 0);
  R(c, 0, 0, W, H, '#111');
  if (!G.steady()) for (let i = 0; i < 400; i++) { const v = Math.floor(Math.random() * 120); c.fillStyle = `rgb(${v},${v},${v})`; c.fillRect(Math.random() * W, Math.random() * H, 3, 1); }
  T(c, label, 160, 84, '#fff', 7, 'center');
}

let lastW = 0;
function render(dt) {
  if (stage.clientWidth !== lastW) { lastW = stage.clientWidth; resize(); }
  const sc = G.scene, L = G.level;
  let overlay = true;
  sctx.setTransform(1, 0, 0, 1, 0, 0);
  sctx.imageSmoothingEnabled = false;
  if (sc === 'loading' || sc === 'loading-wait') drawLoading(sctx);
  else if (sc === 'tidewater') drawTidewater(sctx, G);
  else if (sc === 'crash') drawStatic(sctx, 'OPERATOR NOT FOUND');
  else if (L && L.external) {
    drawStatic(sctx, 'THE OPERATOR HAS LEFT THE WINDOW ↓');
    const cw = Math.floor(belowCanvas.clientWidth);
    if (belowCanvas.width !== cw || belowCanvas.height !== 440) {
      belowCanvas.width = cw; belowCanvas.height = 440;
      const p = G.player;
      G.level = below(G, Math.floor(cw / SCALE));
      p.x = Math.min(p.x, G.level.w - 10);
    }
    bctx.setTransform(1, 0, 0, 1, 0, 0);
    bctx.imageSmoothingEnabled = false;
    render2dLevel(bctx, G.level);
  } else overlay = false;
  scr.style.display = overlay ? 'block' : 'none';
  if (overlay && sc !== 'crash' && !(L && L.external)) return;

  if (sc === 'title') {
    const t = G.time * 0.05;
    camera.position.set(Math.sin(t) * 16, 3.2, Math.cos(t) * 16 + 2);
    camera.lookAt(2, 1.2, -1);
  }
  if (L && L.group) {
    if (L.update && sc === 'title') L.update(G, dt);
    const lamp = sc === 'play' && L.id === 'island' && G.flash > 0;
    hemi.intensity = L.hemi[2] * (lamp ? 3 : 1);
    tickParticles(rainPts, L.weather || null, camera, dt, L.wind ? L.wind[0] / 5 : 0.3, L.wind ? L.wind[1] / 5 : 0);
    dome.position.copy(camera.position);
    starField.position.copy(camera.position);
    moon.target.position.set(camera.position.x, camera.position.y, camera.position.z);
    moon.position.copy(moon.target.position).addScaledVector(moonDir, 70);
    post.enabled = G.save.settings.graphics !== 'simple';
    scene.fog = post.enabled ? null : fog;
    natureTick(G.time);
    tickAssets(dt);
    post.render(scene, camera, fog, G.time, G.steady());
  }
  G.flash = Math.max(0, G.flash - dt);
  G.tear = Math.max(0, G.tear - dt);
  canvas.style.transform = (G.mirrored() ? 'scaleX(-1) ' : '') + (G.tear > 0 ? `translateX(${(Math.random() - 0.5) * 14}px) skewX(${(Math.random() - 0.5) * 4}deg)` : '');
}

let last = performance.now();
function frame(now) {
  const dt = Math.min(0.05, (now - last) / 1000);
  last = now;
  const inp = G.input;
  if (inp.pressed('mute') && !G.ui.open) G.toggleMute();
  if (G.freeze > 0) {
    for (const k of ['fwd', 'jump']) if (inp.is(k) || inp.pressed(k)) G.freezeKeys.add(k);
    inp.takeMouse();
    G.freeze -= dt;
    if (G.freeze <= 0 && G.level && G.level.afterFreeze) G.level.afterFreeze(G, G.freezeKeys);
  } else {
    G.time += dt;
    if (!G.ui.open) {
      if (G.scene === 'play') updatePlay(dt);
      else if (G.scene === 'loading') updateLoading(dt);
      else if (G.scene === 'sail') { updateSail(dt); placeCamera(); }
      else if (G.scene === 'cine' && G.cine) { if (inp.pressed('esc')) { G.ui.menu(); } else G.cine.update(dt); G.input.takeMouse(); if (G.level && G.level.update && G.scene === 'cine') G.level.update(G, dt); }
      else if (G.scene === 'tidewater') updateTidewater(G, dt);
    } else inp.takeMouse();
    if (DEV) devKeys();
  }
  tickRelayMessages(G);
  G.music.update(G);
  G.ui.tick(dt);
  G.ui.hud(G);
  tickBrowser(G);
  render(G.freeze > 0 ? 0 : dt);
  inp.endFrame();
  requestAnimationFrame(frame);
}

function devKeys() {
  const inp = G.input;
  if (G.ui.open || !inp.down.has('ShiftLeft')) return;
  const ids = ['island', 'foggap', 'under', 'sky', 'loadbar', 'radio', 'dream', 'credits', 'mirror'];
  ids.forEach((id, i) => { if (inp.hit.has('Digit' + (i + 1))) G.go(id); });
  if (inp.hit.has('KeyB')) G.go('below');
  if (inp.hit.has('KeyN') && G.save.night < 5) { if (!G.broadcastSent) G.broadcast(G.draft.word || 'Clear', 'a dry cold front', false); G.sleep(); }
  if (inp.hit.has('KeyL')) for (const k of ['baro', 'wind', 'temp', 'rain', 'radio']) G.readings.add(k);
  if (inp.hit.has('KeyV')) { const ws = ['Snow', 'Fog', 'Gale', 'Rain', 'Clear', 'Calm']; G.save.weather = ws[(ws.indexOf(G.save.weather) + 1) % ws.length]; G.msg('weather: ' + G.save.weather); }
}

// ------------------------------------------------------------------ touch controls
function installTouch() {
  const pad = document.getElementById('touch');
  if (!pad) return;
  if (touch) pad.classList.add('on');
  pad.querySelectorAll('[data-k]').forEach((b) => {
    const code = b.dataset.k;
    const down = (e) => { e.preventDefault(); e.stopPropagation(); G.audio.start(); G.input.press(code); };
    const up = (e) => { e.preventDefault(); G.input.release(code); };
    b.addEventListener('pointerdown', down);
    b.addEventListener('pointerup', up);
    b.addEventListener('pointerleave', up);
    b.addEventListener('pointercancel', up);
  });
}

// ------------------------------------------------------------------ tab switching
const RETURNS = ['You left. The fog didn\'t.', 'Where did you go? I can\'t leave this tab.', 'Welcome back. I kept the kettle on.', 'You were gone for a while. I counted.'];
document.addEventListener('visibilitychange', () => {
  if (document.hidden) { G.leftAt = performance.now(); touchVisit(G, true); return; }
  if (G.scene === 'play' && G.save.night >= 3 && G.leftAt) G.say('[the second voice] ' + RETURNS[G.returnCount++ % RETURNS.length], 5);
});

// ------------------------------------------------------------------ boot
async function boot() {
  resize();
  installTouch();
  installClipboard();
  installPrint(G);
  consoleGreeting(G.save.opId);
  drawFavicon(G.save.night);
  installRelayMessages(G);
  fetch('api/realfog').then((r) => (r.ok ? r.json() : null)).then((j) => { G.realFog = !!(j && j.fog); }).catch(() => {});
  if (DEV) console.info('[dev] Shift+1..9 levels, Shift+B below, Shift+N next night, Shift+L read all, Shift+V weather');
  requestAnimationFrame(frame);

  let rebuildOp = null;
  try { rebuildOp = sessionStorage.getItem('kelda.rebuild'); } catch { /* ignore */ }
  if (rebuildOp) {
    // Uninstall: the game rebuilds itself from memory, slightly wrong.
    G.rebuild = true;
    G.save = defaultSave();
    G.save.opId = rebuildOp.replace(/\d(?=\d$)/, (d) => String((Number(d) + 1) % 10));
    G.save.night = 5; G.save.weather = 'Calm';
    await G.ui.warning();
    showLoading(4, () => {
      G.go('island', { x: 2.5, y: 0, z: 0, yaw: yawFor(20) });
      document.title = 'Stati Forcast';
      G.say('Kelda Rok. Night ?. Something is wrong with the colours.', 5);
      G.say('The radio is on.', 4);
    });
    return;
  }

  await G.ui.warning();
  showLoading(3, () => G.toTitle());
}

boot();
