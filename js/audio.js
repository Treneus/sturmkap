// Klang: alles wird live erzeugt, keine Dateien
export class Sound {
  constructor() { this.on = true; }
  sleep(z) { if (this.c) z ? this.c.suspend() : this.c.resume(); }
  start() {
    if (this.c) { this.c.resume(); return; }
    try {
      const c = this.c = new (window.AudioContext || window.webkitAudioContext)(), n = c.sampleRate * 3, b = this.nb = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let l = 0; for (let i = 0; i < n; i++) { l = l * .97 + (Math.random() * 2 - 1) * .03; d[i] = (Math.random() * 2 - 1) * .4 + l * 4; }
      this.out = c.createGain(); this.out.gain.value = this.on ? .7 : 0; this.out.connect(c.destination);
      const loop = (type, f, q) => { const s = c.createBufferSource(); s.buffer = b; s.loop = true; const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q; const g = c.createGain(); g.gain.value = 0; s.connect(fl).connect(g).connect(this.out); s.start(0, Math.random() * 2); return { f: fl, g }; };
      this.wind = loop('bandpass', 380, .8); this.sea = loop('lowpass', 210, .5); this.fire = loop('highpass', 2400, .4);
    } catch { this.c = null; }
  }
  mute(m) { this.on = !m; if (this.c) this.out.gain.setTargetAtTime(m ? 0 : .7, this.c.currentTime, .05); }
  ambient(speed, height, sea, fire, t) {
    if (!this.c) return; const n = this.c.currentTime, s = (g, v) => g.setTargetAtTime(v, n, .25);
    s(this.wind.g.gain, .035 + Math.min(.22, speed * .007) + Math.min(.07, height * .0006) + .02 * Math.sin(t * .4)); s(this.wind.f.frequency, 300 + speed * 26 + 90 * Math.sin(t * .27)); s(this.sea.g.gain, sea * (.34 + .05 * Math.sin(t * .31))); s(this.fire.g.gain, fire * .05 * (.5 + Math.random()));
  }
  // Antrieb: zwei Töne und Luftrauschen, folgen Tempo und Gas
  engine(car, gas, boost, dt) {
    if (!this.c) return; const c = this.c, n = c.currentTime; if (!this.en) { if (!car) return; const g = c.createGain(), f = c.createBiquadFilter(); g.gain.value = 0; f.type = 'lowpass'; f.frequency.value = 500; const o = ['sawtooth', 'triangle', 'sine'].map(t => { const q = c.createOscillator(); q.type = t; q.connect(f); q.start(); return q; }); f.connect(g).connect(this.out); this.en = { g, f, o, r: 0 }; }
    const e = this.en, sp = car ? Math.abs(car.sp || 0) : 0; e.r += ((sp / 37) * .7 + Math.abs(gas) * (boost ? .42 : .25) - e.r) * Math.min(1, dt * 4); e.g.gain.setTargetAtTime(car ? .045 + .075 * e.r : 0, n, .08); e.f.frequency.setTargetAtTime(260 + 1500 * e.r, n, .06); [52, 105, 420].forEach((b, i) => e.o[i].frequency.setTargetAtTime(b * (1 + e.r * (i === 2 ? 2.6 : 1.5)), n, .05)); if (car && car.slip > 4 && Math.random() < dt * 14) this.noise(.16, 1900, .05);
  }
  crash(k) { const v = Math.min(1, k / 16); this.noise(.35, 300, .5 + .6 * v, 'lowpass'); this.noise(.22, 2600, .10 + .25 * v); this.tone(130, .25, .12 + .2 * v, 0, 'square', 45); if (k > 12) this.noise(.7, 5200, .16, 'highpass'); }
  noise(dur, freq, vol, type = 'bandpass') { if (!this.c) return; const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.nb; f.type = type; f.frequency.value = freq; g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(.0008, t + dur); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, dur + .05); }
  tone(f, dur, vol, at = 0, type = 'sine', to) { if (!this.c) return; const c = this.c, o = c.createOscillator(), g = c.createGain(), t = c.currentTime + at; o.type = type; o.frequency.setValueAtTime(f, t); if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + .012); g.gain.exponentialRampToValueAtTime(.0008, t + dur); o.connect(g).connect(this.out); o.start(t); o.stop(t + dur + .05); }
  // Atem: wird mit der Anstrengung schneller und lauter
  breath(dt, e, swim) {
    this.bt = (this.bt ?? 0) + dt / (3.6 - 2.5 * e); if (this.bt < .5) return; this.bt -= .5; this.inn = !this.inn; const v = .010 + .085 * e * e + (swim ? .03 : 0), d = (this.inn ? .55 : .75) * (1.5 - .8 * e); if (!this.c) return;
    const c = this.c, s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), t = c.currentTime; s.buffer = this.nb; f.type = 'bandpass'; f.Q.value = 1.1; f.frequency.setValueAtTime(this.inn ? 900 : 760, t); f.frequency.linearRampToValueAtTime(this.inn ? 1500 : 420, t + d); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(v, t + d * .35); g.gain.linearRampToValueAtTime(0, t + d); s.connect(f).connect(g).connect(this.out); s.start(t, Math.random() * 2, d + .05);
  }
  foot(k, v = 1) {
    const r = .85 + Math.random() * .3, n = (d, f, a, ty, w = 0) => w ? setTimeout(() => this.noise(d, f * r, a * v, ty), w) : this.noise(d, f * r, a * v, ty);
    if (k === 'blech') { this.tone(310 * r, .16, .05 * v, 0, 'triangle', 240); this.tone(173 * r, .10, .10 * v, 0, 'sine', 120); n(.05, 1700, .15); n(.07, 380, .26, 'lowpass'); } else if (k === 'holz') { this.tone(118 * r, .11, .20 * v, 0, 'sine', 70); n(.06, 900, .14); n(.05, 320, .30, 'lowpass'); } else if (k === 'stein') { n(.045, 2100, .16); n(.07, 420, .30, 'lowpass'); n(.05, 3200, .045, 'highpass', 45); }
    else if (k === 'sand') { n(.17, 1500, .11); n(.12, 240, .20, 'lowpass'); } else if (k === 'schnee') { n(.13, 2500, .12); n(.10, 1100, .16, 'bandpass', 50); n(.1, 220, .22, 'lowpass'); } else if (k === 'wasser') { n(.28, 1300, .24); n(.2, 500, .25, 'lowpass', 40); }
    else if (k === 'erde') { n(.09, 700, .15); n(.09, 200, .34, 'lowpass'); n(.05, 2600, .035, 'highpass', 40); } else { n(.15, 3000, .055, 'highpass'); n(.13, 1400, .07, 'bandpass', 35); n(.09, 190, .27, 'lowpass'); }
  }
  play(e, k) {
    if (e === 'tor') { this.noise(1.1, 900, .16); this.noise(.12, 240, .5, 'lowpass'); for (let i = 0; i < 9; i++) this.tone(190 + Math.random() * 90, .07, .05, i * .075, 'triangle', 140); } if (e === 'emp') { this.tone(1400, .7, .16, 0, 'sawtooth', 60); this.noise(.8, 300, .7, 'lowpass'); } if (e === 'knall') { this.noise(.5, 260, .7, 'lowpass'); this.noise(.9, 3800, .10, 'highpass'); }
    if (e === 'web') { this.noise(.16, 4200, .22, 'highpass'); this.noise(.3, 1700, .14); this.tone(900, .18, .05, 0, 'triangle', 2100); } if (e === 'los') this.noise(.3, 900, .12); if (e === 'leer') this.tone(260, .12, .05, 0, 'triangle', 190);
    if (e === 'kick') { this.foot('stein', 2); this.noise(.2, 700, .16); } if (e === 'door') { this.noise(.4, 1500, .14); this.noise(.08, 190, .6, 'lowpass'); this.tone(620, .3, .04, .1, 'sine', 940); } if (e === 'yell') { const f = 260 + Math.random() * 260; this.tone(f * 1.5, .32, .05, 0, 'sawtooth', f); this.noise(.25, f * 4, .05); }
    if (e === 'rung') { this.tone(420 + Math.random() * 60, .09, .06, 0, 'triangle', 330); this.noise(.05, 1300, .10); } if (e === 'step') this.foot(k); if (e === 'land') { this.foot(k, 1.7); this.noise(.12, 160, .4, 'lowpass'); } if (e === 'thud') { this.foot(k, 2.2); this.noise(.3, 150, .9, 'lowpass'); this.tone(75, .22, .34, 0, 'sine', 38); this.noise(.25, 620, .10); }
    if (e === 'jump') { this.foot(k, 1.2); this.noise(.16, 620, .07); } if (e === 'climb') { this.noise(.10, 520, .30, 'lowpass'); this.noise(.34, 1500, .085); setTimeout(() => this.noise(.28, 900, .10), 260); } if (e === 'glide') this.noise(.6, 520, .55); if (e === 'splash') this.noise(.8, 900, .6, 'lowpass');
    if (e === 'shard') [1175, 1760, 2349].forEach((f, i) => this.tone(f, .7, .09 / (i + 1), i * .05)); if (e === 'fire') { this.noise(1.6, 420, .8, 'lowpass');[220, 277, 330, 440, 554].forEach((f, i) => this.tone(f, 2.6, .09, i * .13, 'triangle')); }
  }
}
