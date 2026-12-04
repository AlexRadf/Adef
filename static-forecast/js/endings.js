// The endings that play out in the DOM rather than in a level.
import { CONFESSION, UNINSTALL_ASK } from './data.js';
import { CREDIT_LINES } from './data.js';
import { wipe } from './save.js';
import { rememberEnding } from './visits.js';
import { hashStr, rng } from './engine.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

export function recordEnding(G, id) {
  if (!G.save.endings.includes(id)) G.save.endings.push(id);
  G.persist();
  if (G.mem) rememberEnding(G, id);
}

function creditsHtml(G, { withEdda }) {
  return CREDIT_LINES.slice(0, 21).map((l) => {
    if (l === '') return withEdda ? '<p class="edda">E. LISK</p>' : '<p class="gap">&nbsp;</p>';
    const t = esc(l.replace('{op}', G.save.opId));
    return /^[A-Z .]+$/.test(l) && l.length > 3 ? `<h4>${t}</h4>` : `<p>${t}</p>`;
  }).join('');
}

// 1. Final Broadcast: the normal ending. Credits with a gap where one name should be.
export function finalBroadcast(G, word, text) {
  G.scene = 'ending';
  recordEnding(G, 'final');
  G.save.flags.finalDone = true; G.persist();
  const el = G.ui.panel(`
    <div class="signoff"><p>00:00 — KELDA ROCK AWS</p><p>FINAL BROADCAST: ${esc(word)}. ${esc(text || '')}</p>
    <p>The relay closes at 00:01. The station signs off.</p></div>
    <div class="roll"><div class="inner">${creditsHtml(G, { withEdda: false })}<p>&nbsp;</p><p>Thank you for keeping the station.</p></div></div>
    <div class="row"><button>Return to the title</button></div>`, 'card credits');
  el.dataset.locked = '1';
  el.querySelector('button').addEventListener('click', () => { G.ui.close(el); G.toTitle(); });
}

// 2. Fatal Exception: say her name on the last night.
export function fatalException(G) {
  G.scene = 'ending';
  const text = CONFESSION.join(' ');
  const bytes = Array.from(text).map((c) => c.charCodeAt(0) & 0xff);
  const r = rng(hashStr(G.save.opId));
  const noise = Array.from({ length: 16 * 14 }, () => Math.floor(r() * 256));
  const all = [...noise, ...bytes];
  const lines = [];
  for (let i = 0; i < all.length; i += 16) {
    const chunk = all.slice(i, i + 16);
    const hex = chunk.map((b) => b.toString(16).padStart(2, '0')).join(' ').padEnd(47, ' ');
    const asc = chunk.map((b) => (b >= 32 && b < 127 ? String.fromCharCode(b) : '.')).join('');
    lines.push(`${(0x00417000 + i).toString(16).padStart(8, '0')}  ${hex}  ${asc}`);
  }
  const el = G.ui.panel(`<pre class="head">*** HALYARD RUNTIME ***   FATAL EXCEPTION 0E AT KELDA:0417
The forecast contained a name the station was told never to broadcast.
Dumping operator memory...                       (this screen is part of the game)</pre>
    <pre class="dump"></pre><div class="readable"></div><p class="any"></p>`, 'crash' + (G.save.settings.steady ? ' steady' : ''));
  el.dataset.locked = '1';
  const dump = el.querySelector('.dump');
  let i = 0;
  const tick = setInterval(() => {
    dump.textContent += lines[i] + '\n';
    dump.scrollTop = dump.scrollHeight;
    G.audio.blip(120 + (i % 7) * 30, 0.02, 'square', 0.02);
    if (++i >= lines.length) {
      clearInterval(tick);
      setTimeout(() => {
        dump.style.display = 'none';
        el.querySelector('.readable').innerHTML = CONFESSION.map((l) => `<p>${esc(l)}</p>`).join('');
        el.querySelector('.any').textContent = 'Press any key.';
        const done = () => {
          removeEventListener('keydown', done); el.removeEventListener('click', done);
          G.save.corrupted = true; recordEnding(G, 'fatal');
          G.ui.close(el); G.toTitle();
        };
        setTimeout(() => { addEventListener('keydown', done); el.addEventListener('click', done); }, 600);
      }, 1200);
    }
  }, 55);
}

// 3. Credits Too Early: sign off on night 2. The credits stall and a name walks out of them.
export function creditsTooEarly(G) {
  G.scene = 'ending';
  recordEnding(G, 'early');
  const el = G.ui.panel(`<div class="roll stall"><div class="inner">${creditsHtml(G, { withEdda: true })}</div></div>`, 'card credits early');
  el.dataset.locked = '1';
  const inner = el.querySelector('.inner');
  let y = 0;
  const start = performance.now();
  const step = (now) => {
    const t = (now - start) / 1000;
    if (t < 6) { y = t * 28; inner.style.transform = `translateY(${200 - y}px)`; requestAnimationFrame(step); return; }
    const name = el.querySelector('.edda');
    name.classList.add('walk');
    setTimeout(() => {
      G.ui.close(el);
      G.scene = 'play';
      G.go('credits', { msg: 'The credits stalled. One name walked out of them. Climb after it.' });
    }, 2600);
  };
  requestAnimationFrame(step);
}

// 5. Uninstall: at the top of the climbable credits.
export async function uninstallAsk(G) {
  const v = await G.ui.card({
    title: 'E. LISK', lines: UNINSTALL_ASK,
    buttons: [{ label: 'Clear the saved data', value: 'clear' }, { label: 'Not yet', value: 'no' }],
  });
  if (v !== 'clear') { G.msg('"That\'s alright. I\'m good at waiting."'); return; }
  const op = G.save.opId;
  wipe();
  try { sessionStorage.setItem('kelda.rebuild', op); } catch { /* private mode: the rebuild just won't happen */ }
  location.reload();
}

// 6. Off the Map: the desk, and a forecast for your real date.
export function forecastForYou(G) {
  const d = new Date();
  const date = d.toLocaleDateString('en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' });
  const r = rng(hashStr(G.save.opId + d.toDateString()));
  const pick = (a) => a[Math.floor(r() * a.length)];
  return [
    'KELDA ROCK AUTOMATED WEATHER STATION',
    `FORECAST FOR OPERATOR ${G.save.opId}`,
    `Issued ${date}`,
    '',
    `For you, today: ${pick(['Fog clearing by morning', 'Low cloud lifting', 'A clear start'])}. ` +
    `${pick(['Wind easing', 'Wind backing westerly, then easing', 'Light airs'])}. ` +
    `${pick(['Pressure rising slowly', 'Pressure steady', 'Pressure rising'])}. ` +
    `Visibility ${pick(['good, becoming excellent', 'moderate, then good', 'good'])}.`,
    '',
    'Outlook: better than the last five nights.',
    '',
    'The station is closed. You can go home.',
    '— E.L.',
    '',
  ].join('\n');
}

export async function offTheMapEnd(G) {
  recordEnding(G, 'offmap');
  const v = await G.ui.card({
    title: 'The desk',
    lines: [
      'You\'re already sitting at the desk. You always were.',
      'On the screen, a forecast is waiting. It isn\'t for 1994, and it isn\'t for her. It has today\'s date.',
    ],
    buttons: [{ label: 'Download forecast_for_you.txt', value: 'dl' }, { label: 'Leave it on the screen', value: 'no' }],
    locked: true,
  });
  if (v === 'dl') {
    const blob = new Blob([forecastForYou(G)], { type: 'text/plain' });
    const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(blob), download: 'forecast_for_you.txt' });
    document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }
  await G.ui.card({ title: 'Off the map', lines: ['The fog closes behind you. This time it stays closed.'] });
  G.toTitle();
}

// 7. The Relay: the sentence put back together by people who never met. For one night her
// online game works, the credits carry her name, and she turns the light off herself.
export async function relayEnding(G) {
  if (G.scene !== 'play' || !G.relayMode) return;
  G.unlock();
  G.scene = 'ending';
  const op = esc(G.save.opId);
  const el = G.ui.panel(`
    <div class="roll"><div class="inner">
      <h4>STATIC FORECAST</h4><p>a game by</p><h4>EDDA LISK</h4><p>&nbsp;</p>
      <h4>LEAD DEVELOPER</h4><p class="edda">Edda Lisk</p>
      <h4>DESIGN, PROGRAMMING, ART, THE FOG</h4><p>Edda Lisk</p>
      <h4>PRODUCER</h4><p>M. Halyard</p>
      <h4>SOUND</h4><p>the sea</p>
      <h4>TESTING</h4><p>${op}</p><p>and every operator who held a word</p>
      <h4>NEVER RELEASED</h4><p>1997</p>
      <h4>FOUND</h4><p>2026</p><p>&nbsp;</p>
      <p>Thank you. That's all I wanted: for somebody to know.</p>
      <p>You can let it go now.</p>
    </div></div>
    <div class="row"><button>Turn the light off</button></div>`, 'card credits');
  el.dataset.locked = '1';
  await new Promise((r) => el.querySelector('button').addEventListener('click', r, { once: true }));
  G.ui.close(el);
  G.relayLightsOff = true;
  G.scene = 'play';
  G.audio.blip(90, 0.5, 'sine', 0.05);
  await new Promise((r) => setTimeout(r, 3500));
  G.scene = 'ending';
  recordEnding(G, 'relay');
  await G.ui.card({ title: 'The Relay', lines: [
    'The lamp on the mast goes out, then the hut, then the screen.',
    'Somewhere in a copy of a copy of a game nobody released, a name is back where it belongs.',
    'It didn\'t have to last. It had to be made.',
  ] });
  G.toTitle();
}
