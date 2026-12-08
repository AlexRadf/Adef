// Music. A placeholder score made on the spot, until real tracks go in assets/music/.
//
// The generated score is slow and quiet: pads that change chord every quarter of a minute, a
// low drone, single plucked notes falling into a long reverb, and, more often as the nights
// go on, something that isn't quite music: a metallic swell, a knock somewhere outside.
// Peaceful, with an edge.
//
// Real tracks: list them in assets/music/manifest.json, e.g.
//   { "tracks": { "title": "title.mp3", "island": "night.mp3", "default": "night.mp3" } }
// A key is a scene ("title") or an area id (island, foggap, under, sky, loadbar, radio, dream,
// credits, mirror); "default" covers anything not listed. A listed track replaces the
// generated score for that place. Files are looped and cross-faded.

const NOTE = (n) => 440 * Math.pow(2, (n - 69) / 12);
// D minor, wandering: Dm(add9) · Bbmaj7 · Gm(add9) · A(sus4) · Dm · Fmaj7 · Csus2 · A(b9-ish)
const CHORDS = [[50, 57, 62, 64, 65], [46, 53, 57, 62, 69], [43, 50, 55, 57, 58], [45, 52, 57, 62, 64], [50, 57, 62, 65, 69], [41, 48, 57, 60, 64], [48, 55, 62, 64, 67], [45, 52, 58, 61, 64]];
const PLUCK = [62, 65, 67, 69, 72, 74, 77, 81]; // D minor pentatonic-ish, upper octave

export class Music {
  constructor(audio) {
    this.audio = audio; this.ready = false; this.tracks = null; this.want = null;
    this.tension = 0; this.on = true; this.files = new Map(); this.current = null;
    fetch('assets/music/manifest.json').then((r) => (r.ok ? r.json() : null)).then((j) => { this.tracks = (j && j.tracks) || {}; }).catch(() => { this.tracks = {}; });
  }

  init() {
    const a = this.audio, c = a.ctx;
    this.ready = true;
    this.bus = c.createGain(); this.bus.gain.value = 0; this.bus.connect(a.master);
    // a long hall: decaying noise as an impulse response
    const len = Math.floor(c.sampleRate * 5), ir = c.createBuffer(2, len, c.sampleRate);
    for (let ch = 0; ch < 2; ch++) { const d = ir.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
    this.verb = c.createConvolver(); this.verb.buffer = ir;
    this.wet = c.createGain(); this.wet.gain.value = 0.55; this.verb.connect(this.wet); this.wet.connect(this.bus);
    this.dry = c.createGain(); this.dry.gain.value = 0.5; this.dry.connect(this.bus);
    // an echo for the plucked notes
    this.delay = c.createDelay(2); this.delay.delayTime.value = 0.62;
    const fb = c.createGain(); fb.gain.value = 0.38; const dl = c.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 1800;
    this.delay.connect(dl); dl.connect(fb); fb.connect(this.delay); dl.connect(this.verb); dl.connect(this.dry);
    // the drone
    this.drone = [36.71, 55.0].map((f, i) => {
      const o = c.createOscillator(); o.type = i ? 'triangle' : 'sine'; o.frequency.value = f;
      const g = c.createGain(); g.gain.value = i ? 0.018 : 0.05;
      o.connect(g); g.connect(this.dry); g.connect(this.verb); o.start(); return o;
    });
    this.next = { chord: c.currentTime + 0.5, pluck: c.currentTime + 4, odd: c.currentTime + 30 };
    this.ci = 0;
    this.timer = setInterval(() => this.schedule(), 250);
  }

  // Every frame: where are we, and how uneasy should it be.
  update(G) {
    const a = this.audio;
    if (!a.ctx) return;
    if (!this.ready) this.init();
    this.on = G.save.settings.music !== false;
    const place = G.scene === 'title' ? 'title' : G.level ? G.level.id : null;
    const night = G.save.night || 1;
    this.tension = Math.min(1, (night - 1) * 0.14 + ((G.level && G.level.tension) || 0));
    const file = this.tracks && place && (this.tracks[place] || this.tracks.default);
    const t = a.ctx.currentTime;
    // the generated score plays only where no file has been given
    const genOn = this.on && !file && place && !['loadbar'].includes(place);
    this.bus.gain.setTargetAtTime(genOn ? 0.55 : 0, t, 1.5);
    this.playFile(this.on && file ? file : null);
  }

  playFile(name) {
    if (name === (this.current && this.current.name)) return;
    const a = this.audio, c = a.ctx;
    if (this.current) { const old = this.current; old.gain.gain.setTargetAtTime(0, c.currentTime, 1.2); setTimeout(() => old.el.pause(), 5000); }
    this.current = null;
    if (!name) return;
    let f = this.files.get(name);
    if (!f) {
      const el = new window.Audio(`assets/music/${name}`); el.loop = true; el.crossOrigin = 'anonymous';
      const src = c.createMediaElementSource(el), gain = c.createGain(); gain.gain.value = 0;
      src.connect(gain); gain.connect(a.master);
      f = { el, gain, name }; this.files.set(name, f);
    }
    f.el.play().catch(() => {});
    f.gain.gain.setTargetAtTime(0.7, c.currentTime, 1.5);
    this.current = f;
  }

  schedule() {
    const c = this.audio.ctx; if (!c || c.state !== 'running') return;
    const now = c.currentTime, ahead = now + 0.5;
    if (this.next.chord < ahead) { this.chord(this.next.chord, CHORDS[this.ci++ % CHORDS.length]); this.next.chord += 15; }
    if (this.next.pluck < ahead) {
      this.pluck(this.next.pluck);
      this.next.pluck += 4.5 + Math.random() * 7 - this.tension * 2;
    }
    if (this.next.odd < ahead) {
      if (Math.random() < 0.35 + this.tension * 0.5) (Math.random() < 0.6 ? this.swell(this.next.odd) : this.knock(this.next.odd));
      this.next.odd += 40 + Math.random() * 60 - this.tension * 25;
    }
  }

  chord(t, notes) {
    const c = this.audio.ctx;
    const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 650 - this.tension * 200; lp.Q.value = 0.4;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.05, t + 5); g.gain.setTargetAtTime(0, t + 13, 2.5);
    lp.connect(g); g.connect(this.verb); g.connect(this.dry);
    for (const n of notes) for (const det of [-6, 5]) {
      const o = c.createOscillator(); o.type = n < 48 ? 'triangle' : 'sawtooth';
      o.frequency.value = NOTE(n); o.detune.value = det + (Math.random() - 0.5) * 4;
      const og = c.createGain(); og.gain.value = n < 48 ? 0.5 : 0.18;
      o.connect(og); og.connect(lp); o.start(t); o.stop(t + 22);
    }
  }

  pluck(t) {
    const c = this.audio.ctx;
    let n = PLUCK[Math.floor(Math.random() * PLUCK.length)];
    if (Math.random() < this.tension * 0.3) n += 1; // now and then, a note that doesn't belong
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.06, t + 0.01); g.gain.exponentialRampToValueAtTime(0.0005, t + 3.5);
    g.connect(this.delay); g.connect(this.verb); g.connect(this.dry);
    for (const [mul, type, v] of [[1, 'triangle', 1], [2, 'sine', 0.35], [3.01, 'sine', 0.12]]) {
      const o = c.createOscillator(); o.type = type; o.frequency.value = NOTE(n) * mul;
      const og = c.createGain(); og.gain.value = v; o.connect(og); og.connect(g); o.start(t); o.stop(t + 3.6);
    }
  }

  // a slow metallic swell, like wind across a wire or a bowed rail
  swell(t) {
    const c = this.audio.ctx;
    const g = c.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.03, t + 4); g.gain.linearRampToValueAtTime(0, t + 9);
    g.connect(this.verb);
    const base = 170 + Math.random() * 60;
    for (const f of [base, base * 1.037, base * 2.71]) {
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(f, t); o.frequency.linearRampToValueAtTime(f * 0.985, t + 9);
      o.connect(g); o.start(t); o.stop(t + 9.2);
    }
  }

  // two or three knocks, somewhere outside
  knock(t) {
    const c = this.audio.ctx, n = 2 + (Math.random() < 0.4 ? 1 : 0);
    for (let i = 0; i < n; i++) {
      const at = t + i * (0.42 + Math.random() * 0.08);
      const o = c.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(110, at); o.frequency.exponentialRampToValueAtTime(48, at + 0.12);
      const g = c.createGain(); g.gain.setValueAtTime(0.09, at); g.gain.exponentialRampToValueAtTime(0.0005, at + 0.25);
      const lp = c.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 300;
      o.connect(lp); lp.connect(g); g.connect(this.verb); g.connect(this.dry); o.start(at); o.stop(at + 0.3);
    }
  }
}
