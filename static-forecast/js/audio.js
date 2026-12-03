// Web Audio: wind, radio static, terminal blips. Everything is synthesised; there are no files.
export class Audio {
  constructor() { this.ctx = null; this.muted = false; }

  start() {
    if (this.ctx) { if (this.ctx.state === 'suspended') this.ctx.resume(); return; }
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return;
    const c = this.ctx = new AC();
    this.master = c.createGain(); this.master.gain.value = this.muted ? 0 : 0.6; this.master.connect(c.destination);
    const buf = c.createBuffer(1, c.sampleRate * 2, c.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    const noise = (filterType, freq, q) => {
      const src = c.createBufferSource(); src.buffer = buf; src.loop = true;
      const f = c.createBiquadFilter(); f.type = filterType; f.frequency.value = freq; f.Q.value = q;
      const g = c.createGain(); g.gain.value = 0;
      src.connect(f); f.connect(g); g.connect(this.master); src.start();
      return { f, g };
    };
    this.wind = noise('bandpass', 400, 0.6);
    this.sea = noise('lowpass', 300, 0.3);
    this.static = noise('highpass', 2500, 0.5);
  }

  setMuted(m) {
    this.muted = m;
    if (this.master) this.master.gain.setTargetAtTime(m ? 0 : 0.6, this.ctx.currentTime, 0.05);
  }

  // Called every frame with the levels we want; smoothed so it never clicks.
  ambience(wind, sea, stat) {
    if (!this.ctx) return;
    const t = this.ctx.currentTime;
    this.wind.g.gain.setTargetAtTime(wind * 0.18, t, 0.3);
    this.wind.f.frequency.setTargetAtTime(300 + wind * 500 + Math.sin(t * 0.7) * 120, t, 0.5);
    if (!this.hold || t > this.hold) this.sea.g.gain.setTargetAtTime(sea * 0.25 * (0.7 + 0.3 * Math.sin(t * 0.5)), t, 0.4);
    this.static.g.gain.setTargetAtTime(stat * 0.12, t, 0.1);
  }

  blip(freq = 660, dur = 0.06, type = 'square', vol = 0.05) {
    if (!this.ctx) return;
    const c = this.ctx, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.value = freq;
    g.gain.setValueAtTime(vol, c.currentTime);
    g.gain.exponentialRampToValueAtTime(0.0001, c.currentTime + dur);
    o.connect(g); g.connect(this.master); o.start(); o.stop(c.currentTime + dur + 0.02);
  }

  thunder() {
    if (!this.ctx) return;
    const t = this.ctx.currentTime, g = this.sea.g.gain;
    g.cancelScheduledValues(t);
    g.setValueAtTime(0.9, t);
    g.setTargetAtTime(0.1, t + 0.15, 0.9);
    this.hold = t + 1.5; // ambience() leaves the sea alone until the rumble fades
  }
}
