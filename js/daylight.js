// Three beams of sun across the home page. The sun rises on the left, passes overhead and sets on the right, once every DAY seconds.
// It is painted very small and stretched, which keeps the beams soft and costs almost nothing.
const Daylight = (() => {
  const DAY = 80, W = 256, H = 160;
  const TONES = [                                     // time of day, cream of the wall, edge of a beam, heart of a beam
    [0.00, [243, 232, 214], [255, 230, 182], [255, 246, 226]],
    [0.22, [244, 234, 214], [255, 234, 180], [255, 250, 232]],
    [0.50, [245, 236, 217], [255, 241, 196], [255, 254, 243]],
    [0.78, [244, 233, 211], [255, 231, 168], [255, 249, 226]],
    [1.00, [242, 229, 206], [255, 223, 156], [255, 243, 212]]];
  const BEAMS = [[-0.30, 0.050, 0.85], [0.01, 0.078, 1], [0.29, 0.036, 0.7]];   // where each one points, how wide, how bright
  const cv = document.createElement('canvas'); cv.className = 'daylight'; cv.setAttribute('aria-hidden', 'true'); cv.width = W; cv.height = H;
  const g = cv.getContext('2d'), im = g.createImageData(W, H);
  let raf = 0, last = 0, t = 0;
  const step = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };

  function paint(d, sway) {
    let i = 0; while (TONES[i + 1][0] < d) i++;
    const [a, wa, ea, ba] = TONES[i], [b, wb, eb, bb] = TONES[i + 1], m = (d - a) / (b - a), mix = (p, q) => p.map((v, j) => v + (q[j] - v) * m);
    const wall = mix(wa, wb), edge = mix(ea, eb), beam = mix(ba, bb), A = cv.clientWidth / cv.clientHeight || 1.6;
    const sx = (-0.3 + 1.6 * d) * A, sy = 0.12 - 0.72 * Math.sin(Math.PI * d), on = step(0, 0.07, d) * (1 - step(0.93, 1, d));
    const mid = Math.atan2(0.5 - sy, 0.5 * A - sx);                               // the beams are aimed at the middle of the page
    const fan = BEAMS.map(([a, w, b], n) => [mid + a + 0.02 * Math.sin(sway * 0.09 + n * 2), w, b * (0.9 + 0.1 * Math.sin(sway * 0.23 + n * 4))]);
    for (let y = 0, k = 0; y < H; y++) for (let x = 0; x < W; x++, k += 4) {
      const dx = (x + 0.5) / W * A - sx, dy = (y + 0.5) / H - sy, r = Math.hypot(dx, dy), q = Math.atan2(dy, dx);
      let ray = 0; for (const [a, w, b] of fan) { let o = Math.abs(q - a); if (o > Math.PI) o = 2 * Math.PI - o; o /= w; if (o < 1.5) ray = Math.max(ray, b * (1 - step(0.45, 1.5, o))); }
      const s = on * ray * Math.exp(-r * 0.12), e = Math.min(1, s * 1.6), h = step(0.35, 0.95, s);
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
