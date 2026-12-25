// Progress lives in this browser's localStorage.
const Store = {
  data: { done: {}, wip: {}, sound: true },
  load() {
    try { Object.assign(this.data, JSON.parse(localStorage.getItem('monet-in-pieces')) || {}); } catch (e) { /* first visit, or storage blocked */ }
  },
  save() {
    try { localStorage.setItem('monet-in-pieces', JSON.stringify(this.data)); } catch (e) { /* storage blocked: play on without saving */ }
  },
  isDone(id) { return !!this.data.done[id]; },
  doneIn(n) { return inLevel(n).filter(p => this.isDone(p.id)).length; },
  isOpen(n) { return n === 1 || this.doneIn(n) > 0 || this.doneIn(n - 1) >= NEEDED; },
  total() { return PAINTINGS.filter(p => this.isDone(p.id)).length; },
};
Store.load();

const Sound = {
  ctx: null,
  ready() {
    if (!Store.data.sound) return null;
    try {
      this.ctx = this.ctx || new (window.AudioContext || window.webkitAudioContext)();
      if (this.ctx.state === 'suspended') this.ctx.resume();
      return this.ctx;
    } catch (e) { return null; }
  },
  // A short knock, like card meeting card.
  click() {
    const c = this.ready(); if (!c) return;
    const n = c.sampleRate * 0.05, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0);
    for (let i = 0; i < n; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / n, 6);
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
    s.buffer = b; f.type = 'bandpass'; f.frequency.value = 1100 + Math.random() * 500; f.Q.value = 1.2; g.gain.value = 0.5;
    s.connect(f).connect(g).connect(c.destination); s.start();
  },
  chord() {
    const c = this.ready(); if (!c) return;
    [261.6, 329.6, 392, 493.9, 587.3].forEach((hz, i) => {
      const o = c.createOscillator(), g = c.createGain(), t = c.currentTime + i * 0.13;
      o.type = 'sine'; o.frequency.value = hz;
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.09, t + 0.03); g.gain.exponentialRampToValueAtTime(0.0005, t + 2.4);
      o.connect(g).connect(c.destination); o.start(t); o.stop(t + 2.5);
    });
  },
};
