// DOM overlays: cards, the forecast terminal, menus, settings (and what's past the end of them),
// the title screen, the photosensitivity warning, subtitles and the HUD.
import { WORDS, NIGHTS, RECOVERED } from './data.js';
import { lastLogin, odditiesSeen, ODDITIES, revealedOnTitle } from './visits.js';
import { sendReply } from './relaymsg.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

// A strip compass, as an operator would carry.
function compass(b) {
  const names = { 0: 'N', 45: 'NE', 90: 'E', 135: 'SE', 180: 'S', 225: 'SW', 270: 'W', 315: 'NW' };
  let out = '';
  for (let d = Math.ceil((b - 75) / 15) * 15; d <= b + 75; d += 15) {
    const v = ((d % 360) + 360) % 360, x = 50 + ((d - b) / 75) * 50;
    const label = names[v] || (v % 30 === 0 ? String(v) : '·');
    out += `<span style="left:${x.toFixed(1)}%" class="${names[v] ? 'cardinal' : ''}">${label}</span>`;
  }
  return `<div class="compass">${out}<b>${String(Math.round(b) % 360).padStart(3, '0')}°</b></div>`;
}

export class UI {
  constructor(G) {
    this.G = G;
    this.root = document.getElementById('overlay');
    this.subsEl = document.getElementById('subs');
    this.hudEl = document.getElementById('hud');
    this.stack = [];
    this.subQueue = [];
    this.subT = 0;
    this.msgT = 0;
    this.lastHud = '';
    addEventListener('keydown', (e) => {
      if (e.code !== 'Escape' || !this.stack.length) return;
      const top = this.stack[this.stack.length - 1];
      if (top.dataset.locked) return;
      e.preventDefault();
      if (top._cancel) top._cancel(); else this.close(top);
    });
  }

  get open() { return this.stack.length > 0; }

  panel(html, cls = '') {
    const el = document.createElement('div');
    el.className = 'panel ' + cls;
    el.innerHTML = html;
    this.root.appendChild(el);
    this.stack.push(el);
    this.root.classList.add('on');
    if (this.G.onPanel) this.G.onPanel();
    return el;
  }

  close(el) {
    el = el || this.stack[this.stack.length - 1];
    if (!el) return;
    el.remove();
    this.stack = this.stack.filter((x) => x !== el);
    if (!this.stack.length) this.root.classList.remove('on');
    this.G.input.hit.clear();
    this.G.actLock = 0.25;
    if (this.stack.length) { const f = this.stack[this.stack.length - 1].querySelector('button, input'); if (f) f.focus(); }
    else {
      if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
      if (this.G.onUiEmpty) this.G.onUiEmpty();
    }
  }

  closeAll() { while (this.stack.length) this.close(); }

  // A modal card. Resolves with the chosen button's value (or null on Esc).
  card({ title = '', lines = [], buttons = [{ label: 'Continue', value: true }], cls = '', locked = false }) {
    return new Promise((resolve) => {
      const body = lines.map((l) => `<p>${esc(l)}</p>`).join('');
      const btns = buttons.map((b, i) => `<button data-i="${i}">${esc(b.label)}</button>`).join('');
      const el = this.panel(`${title ? `<h2>${esc(title)}</h2>` : ''}<div class="body">${body}</div><div class="row">${btns}</div>`, 'card ' + cls);
      if (locked) el.dataset.locked = '1';
      el._cancel = () => { this.close(el); resolve(null); };
      el.querySelectorAll('button').forEach((b) => b.addEventListener('click', () => {
        this.close(el); this.G.audio.blip(520, 0.04); resolve(buttons[+b.dataset.i].value);
      }));
      const first = el.querySelector('button');
      if (first) setTimeout(() => first.focus(), 30);
    });
  }

  prompt({ title, text = '', placeholder = '', ok = 'OK' }) {
    return new Promise((resolve) => {
      const el = this.panel(`<h2>${esc(title)}</h2><p>${esc(text)}</p><input class="field" maxlength="40" placeholder="${esc(placeholder)}"><div class="row"><button class="ok">${esc(ok)}</button><button class="cancel">Cancel</button></div>`, 'card');
      const input = el.querySelector('input');
      const done = (v) => { this.close(el); resolve(v); };
      el._cancel = () => done(null);
      el.querySelector('.ok').addEventListener('click', () => done(input.value));
      el.querySelector('.cancel').addEventListener('click', () => done(null));
      input.addEventListener('keydown', (e) => { if (e.key === 'Enter') { e.preventDefault(); done(input.value); } });
      setTimeout(() => input.focus(), 30);
    });
  }

  // ---------------------------------------------------------------- subtitles and messages
  say(text, secs) {
    this.subQueue.push({ text, secs: secs || Math.max(3.5, text.length / 16) });
  }
  msg(text) { this.msgText = text; this.msgT = Math.max(3, text.length / 18); }

  tick(dt) {
    if (this.subT > 0) this.subT -= dt;
    if (this.subT <= 0) {
      const next = this.subQueue.shift();
      if (next) { this.subsEl.textContent = next.text; this.subsEl.classList.add('on'); this.subT = next.secs; this.G.audio.blip(180, 0.03, 'sine', 0.02); }
      else this.subsEl.classList.remove('on');
    }
    if (this.msgT > 0) this.msgT -= dt;
  }

  hud(G) {
    let html = '';
    const play = ['play', 'sail'].includes(G.scene);
    if (play) {
      const mins = Math.min(240, Math.floor(G.clock));
      const hh = String(20 + Math.floor(mins / 60)).padStart(2, '0').replace('24', '00');
      const mm = String(mins % 60).padStart(2, '0');
      const tag = G.rebuild ? 'NIGHT ?' : `NIGHT ${G.save.night}`;
      const reads = ['baro', 'wind', 'temp', 'rain', 'radio'].map((k) => `<span class="${G.readings.has(k) ? 'got' : ''}">${{ baro: 'BARO', wind: 'WIND', temp: 'TEMP', rain: 'RAIN', radio: 'RADIO' }[k]}</span>`).join('');
      html += `<div class="hud-l">${tag} · ${hh}:${mm}${G.broadcastSent ? ' · SENT' : ''}</div><div class="hud-r">${reads}<span class="op">${esc(G.save.opId)}</span></div>`;
      const L = G.level;
      if (G.body && L && ['island', 'foggap', 'mirror'].includes(L.id) || G.scene === 'sail') html += compass(G.bearing());
      if (G.hudNote) html += `<div class="hud-c">${esc(G.hudNote)}</div>`;
      if (G.body && !this.open && G.scene === 'play') html += `<div class="cross${G.near ? ' on' : ''}"></div>`;
      if (G.near && !this.open && G.save.settings.labels) html += `<div class="prompt">[E] ${esc(typeof G.near.prompt === 'function' ? G.near.prompt(G) : G.near.prompt)}</div>`;
      if (!document.pointerLockElement && !this.open && G.body && !matchMedia('(pointer: coarse)').matches) html += '<div class="lookhint">Click to look around</div>';
      if (this.msgT > 0) html += `<div class="msg">${esc(this.msgText)}</div>`;
    }
    if (html !== this.lastHud) { this.hudEl.innerHTML = html; this.lastHud = html; }
  }

  // ---------------------------------------------------------------- photosensitivity warning
  warning() {
    return new Promise((resolve) => {
      const G = this.G;
      const el = this.panel(`<h2>Before you start</h2>
        <p>This game uses glitch, flicker and lightning effects that may affect players with photosensitive epilepsy.</p>
        <p><b>Steady mode</b> turns off flicker, flashes and screen tearing. You can change it at any time from the Esc menu.</p>
        <p class="small">Everything strange that happens stays inside this browser tab. Nothing touches your computer.</p>
        <div class="row"><button class="go">Start</button><button class="steady">Steady mode: ${G.save.settings.steady ? 'on' : 'off'}</button></div>`, 'card warning');
      el.dataset.locked = '1';
      el.querySelector('.steady').addEventListener('click', (e) => {
        G.save.settings.steady = !G.save.settings.steady; G.persist();
        e.target.textContent = `Steady mode: ${G.save.settings.steady ? 'on' : 'off'}`;
      });
      el.querySelector('.go').addEventListener('click', () => { G.audio.start(); this.close(el); resolve(); });
      setTimeout(() => el.querySelector('.go').focus(), 30);
    });
  }

  // ---------------------------------------------------------------- title
  title() {
    const G = this.G, s = G.save;
    const corrupt = s.corrupted;
    const label = s.flags.finalDone ? 'Night 5, again' : s.night > 1 || s.forecasts.length ? `Continue — night ${s.night}` : 'Begin the first night';
    const odd = revealedOnTitle(G) ? odditiesSeen(G) : 0;
    const seen = [s.endings.length ? `Endings: ${s.endings.length} of 7` : '', odd ? `Oddities: ${odd} of ${ODDITIES.length}` : ''].filter(Boolean);
    const seenHtml = seen.length ? `<p class="small">${seen.join(' · ')}</p>` : '';
    const el = this.panel(`<h1 class="${corrupt ? 'corrupt' : ''}" data-text="STATIC FORECAST">${corrupt ? 'ST&#x2591;TIC F&#x2593;RECAST' : 'STATIC FORECAST'}</h1>
      <p class="sub">Kelda Rock Automated Weather Station · 1994</p>
      <div class="col">
        <button class="go">${esc(label)}</button>
        ${corrupt ? '<button class="recover">RECOVER</button>' : ''}
        ${G.relay ? '<button class="relay">Midnight. The relay is open.</button>' : ''}
        <button class="settings">Settings</button>
        <button class="erase">New operator</button>
      </div>
      ${lastLogin(G) ? `<p class="small mono login">${esc(lastLogin(G))}</p>` : ''}
      <p class="small">Operator ${esc(s.opId)} · Click to look · WASD walk · Space jump · E use · Esc menu · M mute</p>${seenHtml}`, 'title' + (corrupt && !s.settings.steady ? ' glitchy' : ''));
    el.dataset.locked = '1';
    el.querySelector('.go').addEventListener('click', () => { this.close(el); G.audio.start(); G.beginNight(); });
    el.querySelector('.settings').addEventListener('click', () => this.settings());
    el.querySelector('.erase').addEventListener('click', async () => {
      const ok = await this.card({ title: 'New operator', lines: ['Start over clears your saved nights and gives you a new operator ID. Clear everything removes all of this game\'s data from this browser. Nothing else is touched.'], buttons: [{ label: 'Start over', value: 'new' }, { label: 'Clear everything', value: 'all' }, { label: 'Cancel', value: false }] });
      if (ok) G.eraseAndRestart(ok === 'all');
    });
    const rl = el.querySelector('.relay');
    if (rl) rl.addEventListener('click', () => { this.close(el); G.audio.start(); G.relayFinale(); });
    const rec = el.querySelector('.recover');
    if (rec) rec.addEventListener('click', async () => {
      await this.card({ title: 'RECOVER', lines: [...RECOVERED, 'The operator count has been restored to 2.'], cls: 'mono' });
      s.settings.operators = 2; s.flags.recovered = true; G.persist();
    });
    setTimeout(() => el.querySelector('.go').focus(), 30);
    return el;
  }

  // ---------------------------------------------------------------- Esc menu
  menu() {
    const G = this.G, st = G.save.settings;
    const el = this.panel(`<h2>Paused</h2><div class="col">
      <button class="resume">Resume</button>
      <button class="steady">Steady mode: ${st.steady ? 'on' : 'off'}</button>
      <button class="sound">Sound: ${st.muted ? 'off' : 'on'}</button>
      <button class="settings">Settings</button>
      <button class="title">Title screen</button></div>`, 'card menu');
    el.querySelector('.resume').addEventListener('click', () => this.close(el));
    el.querySelector('.steady').addEventListener('click', (e) => { st.steady = !st.steady; G.persist(); e.target.textContent = `Steady mode: ${st.steady ? 'on' : 'off'}`; });
    el.querySelector('.sound').addEventListener('click', (e) => { G.toggleMute(); e.target.textContent = `Sound: ${st.muted ? 'off' : 'on'}`; });
    el.querySelector('.settings').addEventListener('click', () => this.settings());
    el.querySelector('.title').addEventListener('click', () => { this.closeAll(); G.toTitle(); });
    setTimeout(() => el.querySelector('.resume').focus(), 30);
  }

  // ---------------------------------------------------------------- settings, and the cut options past the end
  settings() {
    const G = this.G, st = G.save.settings, night = G.save.night;
    const rows = [
      ['Steady mode', 'steady', [false, true], (v) => (v ? 'on' : 'off')],
      ['Sound', 'muted', [false, true], (v) => (v ? 'off' : 'on')],
      ['Graphics', 'graphics', ['full', 'simple'], (v) => v],
      ['Music', 'music', [true, false], (v) => (v === false ? 'off' : 'on')],
      ['Labels on things you can use', 'labels', [false, true], (v) => (v ? 'on' : 'off')],
    ];
    if (night >= 4 || G.save.flags.cutOptions) {
      rows.push(['Fog distance', 'fogDistance', ['normal', 'near'], (v) => v]);
      rows.push(['Let her finish the forecast', 'letHerFinish', [false, true], (v) => (v ? 'yes' : 'no')]);
      rows.push([`Remember operator ${G.save.opId}`, null, null, () => 'always']);
      rows.push(['Nights', null, null, () => '5 (fixed)']);
    }
    const cut = [
      ['Gravity', 'gravity', [1, 0.6, 1.4], (v) => (v === 1 ? 'normal' : v < 1 ? 'low' : 'heavy')],
      ['Memory', 'memory', [true, false], (v) => (v ? 'on' : 'off')],
      ['Operator count', 'operators', [1, 2], (v) => String(v)],
    ];
    const row = (r, i, group) => `<div class="opt"><span>${esc(r[0])}</span>${r[1] ? `<button data-g="${group}" data-i="${i}">${esc(r[3](st[r[1]]))}</button>` : `<em>${esc(r[3]())}</em>`}</div>`;
    const el = this.panel(`<h2>Settings</h2><div class="settings-list">
        ${rows.map((r, i) => row(r, i, 'a')).join('')}
        <div class="end-of-options"><span>— end of options —</span></div>
        <div class="cut"><h3>// CUT 14-11-1997 — not for release</h3>${cut.map((r, i) => row(r, i, 'b')).join('')}
        <p class="small">These options were removed before the game was abandoned. They still work.</p></div>
      </div><div class="row"><button class="done">Done</button></div>`, 'card settings');
    el.querySelectorAll('.opt button').forEach((b) => b.addEventListener('click', () => {
      const r = (b.dataset.g === 'a' ? rows : cut)[+b.dataset.i];
      const vals = r[2], key = r[1];
      const next = vals[(vals.indexOf(st[key]) + 1) % vals.length];
      st[key] = next;
      if (key === 'muted') G.audio.setMuted(next);
      if (b.dataset.g === 'b') { G.save.flags.cutUsed = true; }
      G.persist();
      b.textContent = r[3](next);
    }));
    const list = el.querySelector('.settings-list');
    list.addEventListener('scroll', () => {
      if (list.scrollTop + list.clientHeight > list.scrollHeight - 40 && !G.save.flags.cutSeen) { G.save.flags.cutSeen = true; G.persist(); }
    });
    el.querySelector('.done').addEventListener('click', () => this.close(el));
    setTimeout(() => el.querySelector('.done').focus(), 30);
  }

  // ---------------------------------------------------------------- the forecast terminal
  terminal() {
    const G = this.G, s = G.save, night = s.night;
    const nd = NIGHTS[night - 1];
    if (G.rebuild) { this.card({ title: 'Terminal', lines: ['There is nothing left to forecast. The screen says, in her spelling: "listen to the radoi".'] }); return; }
    const need = ['baro', 'wind', 'temp', 'rain', 'radio'];
    const names = { baro: 'Barometer', wind: 'Anemometer', temp: 'Thermometer', rain: 'Rain gauge', radio: 'Radio' };
    const vals = { baro: `${nd.baro} mb`, wind: `${nd.wind}° ${nd.knots} kn`, temp: `${nd.temp}°C`, rain: `${nd.rain.toFixed(1)} mm`, radio: 'logged' };
    const readings = need.map((k) => `<div class="${G.readings.has(k) ? 'got' : 'miss'}">${names[k]}<b>${G.readings.has(k) ? esc(vals[k]) : '— unread —'}</b></div>`).join('');
    if (G.broadcastSent) {
      const last = s.forecasts[s.forecasts.length - 1];
      this.card({ title: 'KELDA ROCK AWS', lines: [`Broadcast sent at 00:00: ${last.word}. ${last.text}`, 'Nothing more to do tonight. The bunk is next to the barometer.'], cls: 'mono terminal' });
      return;
    }
    const d = G.draft;
    // messages from the keeper, through the relay, once there are any
    const box = (G.inbox && G.inbox.list) || [];
    const relayHtml = box.length ? `<label>Relay</label><div class="relaymsgs">${box.slice(-3).map((m) => `<p>[${esc(m.from)}] ${esc(m.text.replace('{op}', s.opId))}</p>`).join('')}</div>` : '';
    const el = this.panel(`<h2>KELDA ROCK AWS — FORECAST TERMINAL</h2>
      ${relayHtml}
      <div class="readings">${readings}</div>
      <label>Headline</label><div class="words">${WORDS.map((w) => `<button class="w${d.word === w ? ' on' : ''}" data-w="${w}">${w}</button>`).join('')}</div>
      <label>Forecast line</label><input class="field free" maxlength="80" value="${esc(d.text)}" placeholder="e.g. a dry cold front">
      <p class="status"></p>
      <div class="row"><button class="send">Broadcast</button>${night === 2 ? '<button class="signoff">Sign off permanently</button>' : ''}${box.length ? '<button class="reply">Reply to the relay</button>' : ''}<button class="leave">Leave</button></div>`, 'card mono terminal');
    const rp = el.querySelector('.reply');
    if (rp) rp.addEventListener('click', async () => {
      const v = await this.prompt({ title: 'Reply to the relay', text: 'Whoever is on the other end will read it. It goes with your operator ID and nothing else.', placeholder: '' });
      if (v && v.trim()) G.msg((await sendReply(G, v.trim().slice(0, 280))) ? 'Sent.' : 'NO CARRIER.');
    });
    const status = el.querySelector('.status');
    const free = el.querySelector('.free');
    const missing = need.filter((k) => !G.readings.has(k));
    const update = () => {
      if (missing.length) status.textContent = `Readings missing: ${missing.map((k) => names[k]).join(', ')}.`;
      else if (!d.word) status.textContent = 'Choose a headline word.';
      else status.textContent = `Ready to broadcast: ${d.word}.`;
      el.querySelector('.send').disabled = !!missing.length || !d.word;
    };
    if (d.by) status.textContent = d.by;
    el.querySelectorAll('.w').forEach((b) => b.addEventListener('click', () => {
      d.word = b.dataset.w; d.by = null;
      el.querySelectorAll('.w').forEach((x) => x.classList.toggle('on', x === b));
      G.audio.blip(740, 0.03); update();
    }));
    free.addEventListener('input', () => { d.text = free.value; d.by = null; });
    el.querySelector('.send').addEventListener('click', () => { this.close(el); G.broadcast(d.word, d.text, false); });
    el.querySelector('.leave').addEventListener('click', () => this.close(el));
    const so = el.querySelector('.signoff');
    if (so) so.addEventListener('click', async () => {
      const ok = await this.card({ title: 'Sign off permanently?', lines: ['The station will close tonight. There will be no nights after this one.'], buttons: [{ label: 'Sign off', value: true }, { label: 'Cancel', value: false }] });
      if (ok) { this.closeAll(); G.creditsTooEarly(); }
    });
    if (!d.by) update(); else { el.querySelector('.send').disabled = !!missing.length || !d.word; if (missing.length) status.textContent = d.by + ` (Readings missing: ${missing.map((k) => names[k]).join(', ')}.)`; }
    setTimeout(() => free.focus(), 30);
  }
}
