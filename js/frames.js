// Gilded frames, carved as a height field and lit from the upper left.
const Frames = (() => {
  const TAU = Math.PI * 2;
  const cache = new Map();
  const round = (v, c, w) => { const q = (v - c) / w; return q > -1 && q < 1 ? Math.sqrt(1 - q * q) : 0; };
  const smooth = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  const cell = (s, p) => { const u = s / p; return (u - Math.floor(u) - 0.5) * 2; };

  function beads(s, v, c, w) {                 // s in frame-widths
    const u = cell(s, w * 2.2) * 1.1, q = (v - c) / w, r = u * u + q * q;
    return r < 1 ? Math.sqrt(1 - r) : 0;
  }
  function rope(s, v, c, w) {
    const k = round(v, c, w);
    return k ? k * (0.72 + 0.28 * Math.sin(TAU * (s / (w * 1.9) + (v - c) / w * 0.42))) : 0;
  }
  function leaves(s, v, a, b, p) {
    const q = (v - a) / (b - a); if (q <= 0 || q >= 1) return 0;
    const u = cell(s, p), wide = Math.pow(Math.sin(Math.PI * Math.pow(q, 0.62)), 0.8) * (0.9 + 0.1 * Math.cos(q * 34));
    const e = 1 - Math.abs(u) / Math.max(0.05, wide);
    return e > 0 ? Math.pow(e, 0.45) * (0.72 + 0.28 * Math.cos(Math.abs(u) * 13 - q * 5)) : 0;
  }
  function scrolls(s, v, c, p, turns) {
    const k = Math.floor(s / p), x = s - (k + 0.5) * p, y = v - c, r = Math.hypot(x, y) / (p * 0.62);
    if (r >= 1) return 0;
    const th = Math.atan2(y, x) * (k & 1 ? 1 : -1);
    return Math.pow(1 - r, 0.35) * (0.5 + 0.5 * Math.cos(th + r * turns));
  }

  // s: distance along the side from its middle, v: 0 outer edge to 1 inner edge, e: distance from the corner. All in frame-widths.
  const STYLES = {
    cove(s, v) {
      let h = 0.55 - 0.38 * Math.pow(smooth(0.2, 0.78, v), 0.6);
      if (v < 0.2) h = 0.34 + 0.34 * rope(s, v, 0.1, 0.1);
      h += 0.16 * beads(s, v, 0.82, 0.042);
      if (v > 0.88) h = 0.2 - 0.1 * (v - 0.88) / 0.12;
      return h;
    },
    leaf(s, v, e) {
      let h = 0.2 + 0.3 * round(v, 0.34, 0.36);
      h += 0.24 * leaves(s, v, 0.06, 0.56, 0.42);
      h += 0.14 * rope(s, v, 0.045, 0.045);
      if (v > 0.6) h = 0.26 - 0.08 * smooth(0.62, 0.8, v) + 0.12 * beads(s, v, 0.68, 0.05);
      if (v > 0.8) h = 0.24 + 0.08 * round(v, 0.86, 0.05) - 0.12 * smooth(0.9, 1, v);
      const c = Math.hypot(e - 0.32, v - 0.32);
      if (c < 0.5 && v < 0.62) h = Math.max(h, 0.3 + 0.34 * Math.pow(1 - c / 0.5, 0.5) * (0.7 + 0.3 * Math.cos(5 * Math.atan2(v - 0.32, e - 0.32) + c * 16)));
      return h;
    },
    broad(s, v) {
      let h = 0.46;
      if (v < 0.1) h = 0.3 + 0.2 * round(v, 0.06, 0.06);
      else if (v < 0.3) h = 0.42 + 0.14 * rope(s, v, 0.2, 0.08);
      else if (v < 0.72) h = 0.44 - 0.2 * smooth(0.3, 0.72, v);
      else if (v < 0.84) h = 0.26 + 0.12 * round(v, 0.78, 0.05);
      else h = 0.2 - 0.08 * smooth(0.86, 1, v);
      return h;
    },
    // Carved corners and centre crests, with a quiet leaf band running between them.
    baroque(s, v, e) {
      const a = Math.abs(s), carve = Math.max(1 - smooth(1.5, 2.3, e), 1 - smooth(1.1, 1.8, a));
      const near = Math.hypot(e - 0.38, v - 0.38), crest = Math.hypot(a * 0.7, v - 0.3);
      const edge = carve > 0.05 ? 0.05 + 0.09 * carve * (0.5 + 0.5 * Math.cos(TAU * e / 0.74)) : 0.05;
      if (v < edge && near > 0.5 && crest > 0.33) return -1;
      let h = 0.2 + 0.24 * round(v, 0.4, 0.4) + (1 - carve) * (0.13 * leaves(s, v, 0.2, 0.62, 0.3) + 0.08 * rope(s, v, 0.12, 0.05));
      if (carve > 0) {
        const f = e < a ? e : a + 0.2;
        h += carve * (0.3 * scrolls(f, v, 0.44, 0.78, 10) + 0.2 * scrolls(f + 0.3, v, 0.24, 0.52, 8) + 0.05 * Math.cos(f * 21 + v * 13));
      }
      if (crest < 0.4) h = Math.max(h, 0.34 + 0.36 * Math.sqrt(1 - crest / 0.4) * (0.7 + 0.3 * Math.cos(8 * Math.atan2(v - 0.66, s))));
      if (near < 0.5) h = Math.max(h, 0.32 + 0.38 * Math.sqrt(1 - near / 0.5) * (0.68 + 0.32 * Math.cos(6 * Math.atan2(v - 0.7, e - 0.7))));
      if (v > 0.8) h = 0.22 + 0.12 * beads(s, v, 0.85, 0.045) - 0.1 * smooth(0.91, 1, v);
      return h;
    },
  };

  const RAMP = [[0, 34, 19, 6], [0.22, 92, 55, 16], [0.45, 158, 106, 34], [0.65, 206, 156, 62], [0.83, 240, 204, 118], [1, 255, 244, 206]];
  const LUT = new Uint8Array(256 * 3);
  for (let i = 0; i < 256; i++) {
    const t = i / 255; let k = 0; while (k < RAMP.length - 2 && t > RAMP[k + 1][0]) k++;
    const a = RAMP[k], b = RAMP[k + 1], f = (t - a[0]) / (b[0] - a[0]);
    for (let c = 0; c < 3; c++) LUT[i * 3 + c] = a[c + 1] + (b[c + 1] - a[c + 1]) * f;
  }

  // Inner opening iw×ih, moulding width t (CSS px). Returns a canvas with a clear middle.
  function make(iw, ih, t, style, res = 1.5) {
    const key = [iw | 0, ih | 0, t | 0, style, res].join();
    if (cache.has(key)) return copy(cache.get(key));
    const W = Math.round((iw + 2 * t) * res), H = Math.round((ih + 2 * t) * res), T = t * res, fn = STYLES[style];
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const g = cv.getContext('2d'), img = g.createImageData(W, H), px = img.data;
    const hs = new Float32Array(W * H).fill(-2), cx = W / 2, cy = H / 2;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const dx = Math.min(x + 0.5, W - x - 0.5), dy = Math.min(y + 0.5, H - y - 0.5);
      if (dx > T + 1 && dy > T + 1) { x = Math.max(x, W - Math.ceil(T) - 3); continue; }
      const side = dx < dy, d = side ? dx : dy, along = side ? y - cy : x - cx;
      if (d <= T + 1) hs[y * W + x] = fn(along / T, Math.min(1, d / T), (side ? dy : dx) / T);
    }
    const at = (x, y, o) => { if (x < 0 || y < 0 || x >= W || y >= H) return o - 0.1; const h = hs[y * W + x]; return h < 0 ? (h < -1.5 ? o : o - 0.1) : h; };
    let seed = 7;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = y * W + x, h = hs[i];
      if (h < -1.5) { x = Math.max(x, Math.min(W - 1, W - Math.ceil(T) - 3)); continue; }
      if (h < 0) continue;
      const nx = (at(x - 1, y, h) - at(x + 1, y, h)) * T * 0.6, ny = (at(x, y - 1, h) - at(x, y + 1, h)) * T * 0.6;
      const inv = 1 / Math.sqrt(nx * nx + ny * ny + 1);
      const dif = Math.max(0, (-0.38 * nx - 0.68 * ny + 0.62) * inv);
      const spec = Math.pow(Math.max(0, (-0.24 * nx - 0.43 * ny + 0.87) * inv), 26);
      seed = (seed * 16807) % 2147483647;
      const grain = (seed / 2147483647 - 0.5) * 0.05;
      const patina = 0.52 + 0.75 * smooth(0.08, 0.52, h);
      const l = Math.min(255, Math.max(0, ((dif * 0.8 + 0.06) * patina + spec * 0.24 + grain) * 255)) | 0;
      px[i * 4] = LUT[l * 3]; px[i * 4 + 1] = LUT[l * 3 + 1]; px[i * 4 + 2] = LUT[l * 3 + 2]; px[i * 4 + 3] = 255;
    }
    g.putImageData(img, 0, 0);
    cache.set(key, cv);
    return copy(cv);
  }
  function copy(src) {
    const c = document.createElement('canvas'); c.width = src.width; c.height = src.height;
    c.getContext('2d').drawImage(src, 0, 0); return c;
  }

  const NAMES = ['cove', 'leaf', 'broad', 'baroque'];
  const styleFor = p => ({ 'impression-sunrise': 'baroque', 'japanese-bridge': 'baroque', 'garden-vetheuil': 'baroque' })[p.id] || NAMES[PAINTINGS.indexOf(p) % 3];

  // A framed picture sized by its outer width. Outer height = w * (0.81 / aspect + 0.19).
  const RAIL = 0.095;
  const outerHeight = (p, w) => w * ((1 - 2 * RAIL) * p.h / p.w + 2 * RAIL);
  function framed(p, w, imgWidth, res) {
    const t = w * RAIL, iw = w - 2 * t, ih = iw * p.h / p.w;
    const el = document.createElement('div'); el.className = 'framed';
    el.style.width = w + 'px'; el.style.aspectRatio = `${w} / ${ih + 2 * t}`;
    const pic = document.createElement('div'); pic.className = 'pic';
    pic.style.inset = `${(t - 1) / (ih + 2 * t) * 100}% ${(t - 1) / w * 100}%`;
    const im = new Image(); im.alt = p.title; im.src = imageURL(p, imgWidth); im.draggable = false;
    pic.append(im);
    el.append(pic, make(iw, ih, t, styleFor(p), res));
    return el;
  }
  return { make, framed, outerHeight };
})();
