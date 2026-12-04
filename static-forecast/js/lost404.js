// Ending 4, Lost Page: a 404 page that looks plain and is a place.
//
// Seen from straight above, it is an ordinary server error page: black text on white.
// Press a key and the camera falls into it. The lines of text are slabs of type you can
// walk along; the rule under them is a long thin beam; at the far end of it, a note the
// page was hiding. Used by the game (after the operator walks off the bottom of the page)
// and by 404.html. Esc leaves, as it would leave any page.
import { THREE, textCanvas, canvasTex } from './gfx.js';
import { makeBody, moveBody3, solid, GRAVITY, JUMP_V, WALK, SPRINT } from './physics3d.js';
import { Input, clamp } from './engine.js';
import { NOTES } from './data.js';

const K = 0.08;   // metres per CSS pixel of the page

export function startLost({ onExit } = {}) {
  document.title = '404 Not Found';
  document.body.classList.add('lost-mode');
  const wrap = document.createElement('div');
  wrap.id = 'lost';
  wrap.innerHTML = '<canvas aria-label="Not Found"></canvas><div class="lost-hint">click to look · WASD · Space · Esc leaves</div>';
  document.body.appendChild(wrap);
  const cv = wrap.querySelector('canvas'), hint = wrap.querySelector('.lost-hint');

  const renderer = new THREE.WebGLRenderer({ canvas: cv, antialias: true });
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  renderer.setClearColor('#ffffff');
  const scene = new THREE.Scene();
  scene.fog = new THREE.Fog('#ffffff', 55, 170);
  scene.add(new THREE.HemisphereLight('#ffffff', '#c8c8c8', 2.2));
  const sun = new THREE.DirectionalLight('#ffffff', 0.8); sun.position.set(-20, 40, 10); scene.add(sun);
  const camera = new THREE.PerspectiveCamera(70, 1, 0.05, 400);
  camera.rotation.order = 'YXZ';
  const input = new Input();
  input.bindTouchLook(cv);

  // ---------------------------------------------------------------- the page, as type
  const page = new THREE.Group(); scene.add(page);
  const L = { solids: [], gdir: 1 };
  let W = 0, hr = null, noteMat = null, link = null, linkSolid = null;
  const measure = document.createElement('canvas').getContext('2d');
  // A slab of type: white on top with the line printed on it, black sides.
  function typeSlab(text, font, px, x, y, z, top) {
    measure.font = font.replace(/\d+px/, `${px}px`);
    const wpx = Math.ceil(measure.measureText(text).width) + 4;
    const w = wpx * K, d = px * 1.15 * K, h = 0.6;
    const c = textCanvas(text, { w: wpx * 4, h: Math.round(px * 1.15 * 4), fg: '#000000', bg: '#ffffff', border: null, font: font.replace(/\d+px/, `${px * 4}px`), align: 'left', pad: 8 });
    const topM = new THREE.MeshBasicMaterial({ map: canvasTex(c) });
    const side = new THREE.MeshLambertMaterial({ color: '#202020' });
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), [side, side, topM, side, side, side]);
    m.position.set(x + w / 2, top - h / 2, z + d / 2);
    page.add(m);
    L.solids.push(solid(x, top - h, z, x + w, top, z + d));
    return { w, d };
  }
  function layout() {
    while (page.children.length) page.remove(page.children[0]);
    L.solids.length = 0;
    W = innerWidth * K;
    // the white sheet itself, far below: you can see it but not stand on it
    const sheet = new THREE.Mesh(new THREE.PlaneGeometry(W + 400, 600), new THREE.MeshBasicMaterial({ color: '#ffffff' }));
    sheet.rotation.x = -Math.PI / 2; sheet.position.set(W / 2, -6, 100); page.add(sheet);
    typeSlab('Not Found', 'bold 32px "Times New Roman", serif', 32, 8 * K, 0, 22 * K, 0);
    typeSlab(`The requested URL ${location.pathname} was not found on this server.`, '16px "Times New Roman", serif', 16, 8 * K, 0, 78 * K, -0.8);
    // the rule: a long thin grey beam across the whole page
    hr = { x0: 8 * K, x1: W - 8 * K, z: 116 * K, y: -1.6 };
    const beam = new THREE.Mesh(new THREE.BoxGeometry(hr.x1 - hr.x0, 0.12, 0.16), new THREE.MeshLambertMaterial({ color: '#9a9a9a' }));
    beam.position.set((hr.x0 + hr.x1) / 2, hr.y - 0.06, hr.z); page.add(beam);
    L.solids.push(solid(hr.x0, hr.y - 0.12, hr.z - 0.3, hr.x1, hr.y, hr.z + 0.3));
    typeSlab('Halyard/1.0 Server at kelda-rock Port 80', 'italic 16px "Times New Roman", serif', 16, 8 * K, 0, 132 * K, -2.2);
    // the note, written in the page's own white, on the sheet below the far end of the rule
    const words = NOTES.lost404;
    const nc = textCanvas(wrapText(words, 46), { w: 1024, h: 420, fg: '#6e6e6e', bg: null, border: null, font: 'italic 40px "Times New Roman", serif', align: 'left', pad: 16 });
    noteMat = new THREE.MeshBasicMaterial({ map: canvasTex(nc), transparent: true, opacity: 0 });
    const note = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.7), noteMat);
    note.rotation.x = -Math.PI / 2; note.position.set(hr.x1 - 7, -3.3, hr.z + 4.5); page.add(note);
    // and the way back, once you've read it: a blue link you can step down onto
    const lc = textCanvas('Return to Kelda Rock', { w: 640, h: 96, fg: '#0000ee', bg: '#ffffff', border: null, font: '56px "Times New Roman", serif', align: 'left', pad: 10 });
    link = new THREE.Mesh(new THREE.BoxGeometry(6.6, 0.3, 1.0), [0, 0, 0, 0, 0, 0].map((_, i) => (i === 2 ? new THREE.MeshBasicMaterial({ map: canvasTex(lc) }) : new THREE.MeshLambertMaterial({ color: '#0000ee' }))));
    link.position.set(hr.x1 - 10.7, -3.45, hr.z + 8.4); link.visible = false; page.add(link);
    linkSolid = solid(hr.x1 - 14, -3.6, hr.z + 7.9, hr.x1 - 7.4, -3.3, hr.z + 8.9, { active: () => link.visible });
    L.solids.push(linkSolid);
  }
  const wrapText = (t, n) => { const out = []; let line = ''; for (const w of t.split(' ')) { if ((line + ' ' + w).trim().length > n) { out.push(line.trim()); line = w; } else line += ' ' + w; } out.push(line.trim()); return out; };

  // ---------------------------------------------------------------- the camera falls in
  const body = makeBody(8 * K + 1.2, 0, 22 * K + 1.3);
  let yaw = -Math.PI / 2, pitch = -0.1, mode = 'page', fall = 0, revealed = 0, running = true;
  const top = new THREE.Vector3(), topQ = new THREE.Quaternion();
  function topView() {
    // straight down, framed like a browser window showing the page
    const vh = innerHeight * K, vfov = THREE.MathUtils.degToRad(camera.fov);
    const hgt = (vh / 2) / Math.tan(vfov / 2);
    top.set(innerWidth * K / 2, hgt, vh / 2);
    camera.position.copy(top);
    camera.rotation.set(-Math.PI / 2, 0, 0);
    topQ.copy(camera.quaternion);
  }
  function resize() {
    renderer.setSize(innerWidth, innerHeight, false);
    camera.aspect = innerWidth / innerHeight; camera.updateProjectionMatrix();
    layout();
    if (mode === 'page') topView();
  }
  resize();
  addEventListener('resize', resize);
  const begin = () => { if (mode === 'page') { mode = 'fall'; fall = 0; hint.classList.add('on'); } };
  const kd = (e) => { if (e.code === 'Escape') { exit(); return; } begin(); };
  addEventListener('keydown', kd);
  cv.addEventListener('click', () => { begin(); if (mode !== 'page') { try { const r = cv.requestPointerLock(); if (r && r.catch) r.catch(() => {}); } catch { /* not now */ } } });

  const exit = () => {
    if (!running) return;
    running = false;
    removeEventListener('keydown', kd); removeEventListener('resize', resize);
    if (document.pointerLockElement) document.exitPointerLock();
    renderer.dispose();
    if (onExit) { wrap.remove(); document.body.classList.remove('lost-mode'); onExit(); }
    else location.href = './';
  };

  const eye = new THREE.Vector3(), q = new THREE.Quaternion(), e3 = new THREE.Euler(0, 0, 0, 'YXZ');
  let last = performance.now();
  const frame = (now) => {
    if (!running) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;
    if (mode === 'fall') {
      fall = Math.min(1, fall + dt / 1.6);
      const t = fall * fall * (3 - 2 * fall);
      eye.set(body.x, body.y + 1.55, body.z);
      e3.set(pitch, yaw, 0); q.setFromEuler(e3);
      camera.position.lerpVectors(top, eye, t);
      camera.quaternion.slerpQuaternions(topQ, q, t);
      if (fall >= 1) mode = 'walk';
      input.takeMouse();
    } else if (mode === 'walk') {
      const [dx, dy] = input.takeMouse();
      yaw -= dx * 0.0022; pitch = clamp(pitch - dy * 0.0022, -1.45, 1.45);
      const fw = (input.is('fwd') ? 1 : 0) - (input.is('back') ? 1 : 0), st = (input.is('sright') ? 1 : 0) - (input.is('sleft') ? 1 : 0);
      const sy = Math.sin(yaw), cy = Math.cos(yaw);
      let tx = -sy * fw + cy * st, tz = -cy * fw - sy * st;
      const len = Math.hypot(tx, tz); if (len > 1) { tx /= len; tz /= len; }
      const sp = input.is('sprint') ? SPRINT : WALK, k = Math.min(1, dt * (body.onGround ? 12 : 2.5));
      body.vx += (tx * sp - body.vx) * k; body.vz += (tz * sp - body.vz) * k;
      body.vy = clamp(body.vy - GRAVITY * dt, -30, 30);
      body.coyote = body.onGround ? 0.1 : body.coyote - dt;
      if (input.pressed('jump') && body.coyote > 0) { body.vy = JUMP_V; body.coyote = 0; }
      if (!input.is('jump') && body.vy > 2.6) body.vy = 2.6;
      moveBody3(body, L, dt);
      if (body.y < -14) { body.x = 8 * K + 1.2; body.y = 0; body.z = 22 * K + 1.3; body.vx = body.vy = body.vz = 0; }
      // stand on the far end of the rule long enough and the page shows you what it was hiding
      const onRule = body.onGround && Math.abs(body.y - hr.y) < 0.05 && body.x > hr.x0 + (hr.x1 - hr.x0) * 0.72;
      if (onRule) revealed = Math.min(1, revealed + dt * 0.6);
      noteMat.opacity = revealed;
      link.visible = revealed >= 1;
      if (body.onGround && body.ground === linkSolid) { exit(); return; }
      camera.position.set(body.x, body.y + 1.55, body.z);
      camera.rotation.set(pitch, yaw, 0);
    }
    input.endFrame();
    renderer.render(scene, camera);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return { exit };
}
