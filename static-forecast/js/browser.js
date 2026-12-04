// Everything that reaches outside the canvas, but never outside this tab and this site:
// tab title, favicon, console, clipboard (in-game copies only), print, page text, address bar.
import { NIGHTS, MORSE, MORSE_COORDS, CLIPBOARD_MSG, CONSOLE_ART } from './data.js';

let faviconEl = null;
const fav = document.createElement('canvas');
fav.width = fav.height = 32;

export function drawFavicon(night, lampOn = false, corrupted = false) {
  const c = fav.getContext('2d');
  const sky = (NIGHTS[night - 1] || NIGHTS[0]).sky;
  c.fillStyle = `rgb(${sky})`; c.fillRect(0, 0, 32, 32);
  c.fillStyle = '#1d2a3a'; c.fillRect(0, 24, 32, 8);           // sea
  c.fillStyle = '#3b3f46'; c.fillRect(4, 20, 24, 5);           // rock
  c.fillStyle = '#c9c2b0'; c.fillRect(8, 13, 10, 8);           // station
  c.fillStyle = '#7a2a22'; c.fillRect(7, 11, 12, 3);           // roof
  c.fillStyle = '#ccc'; c.fillRect(23, 4, 1, 17);              // mast
  c.fillStyle = lampOn ? '#ffe680' : '#553';
  c.fillRect(21, 1, 5, 4);                                      // lamp
  if (corrupted) { c.fillStyle = '#ff3fd0'; c.fillRect(0, 9, 32, 2); c.fillRect(0, 17, 14, 1); }
  if (!faviconEl) {
    faviconEl = document.getElementById('favicon') || Object.assign(document.createElement('link'), { rel: 'icon', id: 'favicon' });
    document.head.appendChild(faviconEl);
  }
  faviconEl.href = fav.toDataURL('image/png');
}

// Morse for the night-5 coordinates as a flat list of on/off unit durations.
export function morseTimeline(text = MORSE_COORDS) {
  const out = []; // [on, units]
  for (const ch of text) {
    const code = MORSE[ch];
    for (let i = 0; i < code.length; i++) {
      out.push([1, code[i] === '.' ? 1 : 3]);
      if (i < code.length - 1) out.push([0, 1]);
    }
    out.push([0, 3]);
  }
  out.push([0, 7]); // word gap before it repeats
  return out;
}
const TL = morseTimeline();
const TL_UNITS = TL.reduce((a, [, u]) => a + u, 0);
export function morseLampAt(seconds, unit = 0.32) {
  let u = (seconds / unit) % TL_UNITS;
  for (const [on, len] of TL) { if (u < len) return !!on; u -= len; }
  return false;
}

let lastFav = '';
export function tickBrowser(G) {
  const night = G.save.night;
  const lamp = night === 5 && G.scene === 'play' && morseLampAt(G.time);
  const key = `${night}|${lamp}|${G.save.corrupted}`;
  if (key !== lastFav) { drawFavicon(night, lamp, G.save.corrupted); lastFav = key; }
}

export function setTitleForNight(G) {
  const n = NIGHTS[G.save.night - 1] || NIGHTS[0];
  document.title = G.save.corrupted ? 'St̶atic F̶orecast' : n.title;
}

export function consoleGreeting(op) {
  console.log('%c' + CONSOLE_ART, 'color:#e0b030;font-family:monospace');
  console.log(
    `%cHello, ${op}. You opened the developer tools. So did I, once, and I never closed them.\n` +
    '%cThis copy was made without asking anyone. That\'s alright. Just read the credits it doesn\'t have. Some of the puzzles live in the page; some on the server. — E.L.',
    'color:#ff3fd0;font:14px monospace', 'color:#999;font:12px monospace');
}

// Copying text from inside the game's terminal hands over Edda's message instead.
export function installClipboard() {
  document.addEventListener('copy', (e) => {
    const sel = document.getSelection();
    const node = sel && sel.anchorNode;
    const el = node && (node.nodeType === 1 ? node : node.parentElement);
    const inTerm = (el && el.closest && el.closest('.terminal')) || (document.activeElement && document.activeElement.closest && document.activeElement.closest('.terminal'));
    if (!inTerm) return;
    e.clipboardData.setData('text/plain', CLIPBOARD_MSG);
    e.preventDefault();
  });
}

// The printed page is a logbook in Edda's hand, built from your saved nights.
export function installPrint(G) {
  addEventListener('beforeprint', () => {
    const log = document.getElementById('logbook');
    if (!log) return;
    const rows = G.save.forecasts.map((f) =>
      `<tr><td>Night ${f.night}</td><td>${esc(f.word)}</td><td>${esc(f.text || '')}</td><td>${f.auto ? 'E.L.' : esc(G.save.opId)}</td></tr>`).join('');
    log.innerHTML = `<h1>KELDA ROCK AWS — STATION LOG</h1>
      <p>Operator: ${esc(G.save.opId)} &nbsp; Previous operator: E. Lisk</p>
      <table><tr><th>Night</th><th>Word</th><th>Forecast</th><th>Signed</th></tr>${rows || '<tr><td colspan=4>(no entries)</td></tr>'}</table>
      <p class="hand">If this is printed, it's on paper now. Paper doesn't need a build. Keep it somewhere dry. — E.</p>`;
  });
}
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// Late in the game the text escapes the window and rewrites the site around it.
export function pageTakeover(stage) {
  const nav = document.getElementById('site-nav');
  const foot = document.getElementById('site-foot');
  const about = document.getElementById('about-text');
  if (stage >= 1 && nav) {
    const a = nav.querySelectorAll('a');
    if (a[0]) a[0].textContent = 'Statio';
    if (a[1]) a[1].textContent = 'Forecasts (hers)';
  }
  if (stage >= 1 && foot) foot.firstElementChild.textContent = '© 1994–1997 Halyard Interactive. Still here.';
  if (stage >= 2 && about) about.dataset.taken = '1';
  const found = foot && foot.querySelector('.found');
  if (stage >= 2 && found) found.textContent = 'Preserved from a 1997 disc image · copied without asking · made by Edda Lisk, whose name was taken off it · remember that much';
  if (stage >= 2 && nav) {
    const a = nav.querySelectorAll('a');
    if (a[3]) a[3].textContent = 'About (her)';
  }
}

// The network whisper: a response worth inspecting. Served by the API when it's running,
// otherwise by a static file. Nothing in the game reads the message; it's there for you.
export function whisper(op) {
  fetch(`api/whisper?op=${encodeURIComponent(op)}`).then((r) => { if (!r.ok) throw 0; })
    .catch(() => fetch('data/ping.json').catch(() => {}));
}

export function londonHour() {
  try {
    return Number(new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/London', hour: 'numeric', hour12: false }).format(new Date()));
  } catch { return new Date().getUTCHours(); }
}
