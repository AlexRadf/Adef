// Ending 4, Lost Page: a 404 page that looks plain and is playable. The words are platforms.
// Used by the game (after the operator walks off the bottom of the page) and by 404.html.
import { moveBody } from './engine.js';
import { NOTES } from './data.js';

export function startLost({ onExit } = {}) {
  document.title = '404 Not Found';
  document.body.classList.add('lost-mode');
  const wrap = document.createElement('div');
  wrap.id = 'lost';
  wrap.innerHTML = '<canvas aria-label="Not Found"></canvas>';
  document.body.appendChild(wrap);
  const cv = wrap.querySelector('canvas');
  const ctx = cv.getContext('2d');
  const keys = new Set();
  const p = { x: 14, y: 0, w: 7, h: 12, vx: 0, vy: 0, onGround: false, face: 1 };
  let solids = [], lines = [], hr = null, revealed = 0, running = true;

  const layout = () => {
    cv.width = innerWidth; cv.height = innerHeight;
    lines = [
      { text: 'Not Found', font: 'bold 32px "Times New Roman", serif', x: 8, y: 22, h: 30 },
      { text: `The requested URL ${location.pathname} was not found on this server.`, font: '16px "Times New Roman", serif', x: 8, y: 78, h: 16 },
      { text: 'Halyard/1.0 Server at kelda-rock Port 80', font: 'italic 16px "Times New Roman", serif', x: 8, y: 132, h: 16 },
    ];
    for (const l of lines) { ctx.font = l.font; l.w = ctx.measureText(l.text).width; }
    hr = { x: 8, y: 116, w: cv.width - 16, h: 2 };
    solids = [
      ...lines.map((l) => ({ x: l.x, y: l.y + 4, w: l.w, h: l.h - 4, oneWay: true })),
      { ...hr, oneWay: true },
      { x: -10, y: 0, w: 10, h: cv.height }, { x: cv.width, y: 0, w: 10, h: cv.height },
    ];
  };
  layout();
  addEventListener('resize', layout);
  const kd = (e) => {
    if (!running) return;
    keys.add(e.code);
    if (['Space', 'ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight'].includes(e.code)) e.preventDefault();
    if (e.code === 'Escape') exit();
    if ((e.code === 'Space' || e.code === 'ArrowUp' || e.code === 'KeyW') && p.onGround) p.vy = -300;
  };
  const ku = (e) => keys.delete(e.code);
  addEventListener('keydown', kd);
  addEventListener('keyup', ku);

  const exit = () => {
    if (!running) return;
    running = false;
    removeEventListener('keydown', kd); removeEventListener('keyup', ku); removeEventListener('resize', layout);
    if (onExit) { wrap.remove(); document.body.classList.remove('lost-mode'); onExit(); }
    else location.href = './';
  };

  let last = performance.now();
  const frame = (now) => {
    if (!running) return;
    const dt = Math.min(0.033, (now - last) / 1000); last = now;
    const dir = (keys.has('ArrowRight') || keys.has('KeyD') ? 1 : 0) - (keys.has('ArrowLeft') || keys.has('KeyA') ? 1 : 0);
    p.vx = dir * 110; if (dir) p.face = dir;
    p.vy = Math.min(500, p.vy + 900 * dt);
    moveBody(p, solids, dt, 1);
    if (p.y > 220) { p.x = 14; p.y = 0; p.vx = p.vy = 0; }
    if (p.onGround && p.ground && p.ground.y === hr.y && p.x > hr.x + hr.w * 0.72) revealed = Math.min(1, revealed + dt * 0.6);

    ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.fillStyle = '#000'; ctx.textBaseline = 'top'; ctx.textAlign = 'left';
    for (const l of lines) { ctx.font = l.font; ctx.fillText(l.text, l.x, l.y); }
    ctx.fillStyle = '#888'; ctx.fillRect(hr.x, hr.y, hr.w, 1); ctx.fillStyle = '#ddd'; ctx.fillRect(hr.x, hr.y + 1, hr.w, 1);
    // the hidden note, written in the page's own white
    const words = NOTES.lost404.split(' ');
    ctx.font = 'italic 14px "Times New Roman", serif';
    let x = 8, y = 168;
    ctx.fillStyle = `rgba(110,110,110,${revealed})`;
    for (const w of words) {
      const ww = ctx.measureText(w + ' ').width;
      if (x + ww > Math.min(cv.width - 8, 620)) { x = 8; y += 18; }
      ctx.fillText(w, x, y); x += ww;
    }
    if (revealed >= 1) { ctx.fillStyle = '#00e'; ctx.font = '16px "Times New Roman", serif'; ctx.fillText('Return to Kelda Rock (Esc)', 8, y + 30); }
    // a very small operator
    ctx.fillStyle = '#000';
    const px = Math.round(p.x), py = Math.round(p.y);
    ctx.fillRect(px + 2, py, 3, 3); ctx.fillRect(px + 1, py + 3, 5, 5); ctx.fillRect(px + 1, py + 8, 2, 4); ctx.fillRect(px + 4, py + 8, 2, 4);
    requestAnimationFrame(frame);
  };
  requestAnimationFrame(frame);
  return { exit };
}
