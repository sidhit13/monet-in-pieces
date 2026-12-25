// Broad beams of sun across the home page. The sun rises on the left, passes overhead and sets on the right, once every DAY seconds.
// It is painted very small and stretched, which keeps the beams soft and costs almost nothing.
const Daylight = (() => {
  const DAY = 80, W = 256, H = 160;
  const TONES = [                                     // time of day, cream of the wall, edge of a beam, heart of a beam
    [0.00, [240, 222, 205], [255, 205, 166], [255, 238, 216]],
    [0.22, [241, 228, 204], [255, 219, 156], [255, 246, 220]],
    [0.50, [243, 233, 211], [255, 235, 172], [255, 252, 232]],
    [0.78, [241, 225, 198], [255, 210, 138], [255, 241, 202]],
    [1.00, [238, 212, 188], [252, 186, 130], [255, 226, 186]]];
  const cv = document.createElement('canvas'); cv.className = 'daylight'; cv.setAttribute('aria-hidden', 'true'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), im = g.createImageData(W, H);
  let raf = 0, last = 0, t = 0;
  const step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

  function paint(d, sway) {
    let i = 0; while (TONES[i + 1][0] < d) i++;
    const [a, wa, ea, ba] = TONES[i], [b, wb, eb, bb] = TONES[i + 1], m = (d - a) / (b - a), mix = (p, q) => p.map((v, j) => v + (q[j] - v) * m);
    const wall = mix(wa, wb), edge = mix(ea, eb), beam = mix(ba, bb), A = cv.clientWidth / cv.clientHeight || 1.6;
    const sx = (-0.3 + 1.6 * d) * A, sy = 0.12 - 0.72 * Math.sin(Math.PI * d), on = step(0, 0.07, d) * (1 - step(0.93, 1, d));
    for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4) {
      const dx = (x + 0.5) / W * A - sx, dy = (y + 0.5) / H - sy, r = Math.hypot(dx, dy), q = Math.atan2(dy, dx);
      // Two rhythms laid over each other, so no two beams are the same width.
      const wave = 0.7 * Math.sin(q * 14 + 0.9 * Math.sin(q * 3 + 1) + sway * 0.05) + 0.3 * Math.sin(q * 23 + 2 - sway * 0.035);
      const s = on * (step(-0.4, 0.45, wave) * 0.95 * Math.exp(-r * 0.22) + 0.35 * Math.exp(-r * r * 2.2)), e = Math.min(1, s * 1.5), h = step(0.3, 1.05, s) * 0.85;
      for (let c = 0; c < 3; c++) im.data[k + c] = (wall[c] + (edge[c] - wall[c]) * e) * (1 - h) + beam[c] * h;
      im.data[k + 3] = 255;
    }
    g.putImageData(im, 0, 0);
  }
  function tick(now) {
    raf = requestAnimationFrame(tick); if (now - last < 40) return;
    t += Math.min(0.1, (now - last) / 1000); last = now; paint(t / DAY % 1, t);
  }
  return {
    show(root) { root.prepend(cv); cancelAnimationFrame(raf); if (calm()) paint(0.2, 0); else { last = performance.now() - 40; t = t || DAY * 0.07; tick(last + 40); } },
    hide() { cancelAnimationFrame(raf); },
    at(d) { cancelAnimationFrame(raf); paint(d, d * DAY); }                 // hold one moment, for checking by eye
  };
})();
