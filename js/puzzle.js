// The jigsaw table. Every piece stores its offset from home (ox, oy):
// two neighbours fit when their offsets match, and a piece is home at 0,0.
function rng(seed) {
  let a = seed >>> 0;
  return () => { a = (a + 0x6D2B79F5) | 0; let t = Math.imul(a ^ (a >>> 15), 1 | a); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
}
const seedOf = s => [...s].reduce((h, c) => Math.imul(h ^ c.charCodeAt(0), 16777619), 2166136261);

// Interlocking outlines for a painting; the same painting is always cut the same way.
function cutPieces(p) {
  const { cols, rows } = gridFor(p), r = rng(seedOf(p.id));
  const edge = () => ({ flip: r() < 0.5 ? 1 : -1, b: (r() - 0.5) * 0.09, c: (r() - 0.5) * 0.05, d: (r() - 0.5) * 0.06, t: 0.092 + r() * 0.018 });
  const H = [], V = [];
  for (let y = 1; y < rows; y++) H[y] = Array.from({ length: cols }, edge);
  for (let y = 0; y < rows; y++) { V[y] = []; for (let x = 1; x < cols; x++) V[y][x] = edge(); }

  function side(path, e, x0, y0, x1, y1, k, back) {
    if (!e) { path.lineTo(back ? x0 : x1, back ? y0 : y1); return; }
    const dx = x1 - x0, dy = y1 - y0, L = Math.hypot(dx, dy), nx = -dy / L * k * e.flip, ny = dx / L * k * e.flip;
    const { b, c, d, t } = e;
    const pts = [[0, 0], [0.2, 0], [0.5 + b + d, -t + c], [0.5 - t + b, t + c], [0.5 - 2 * t + b - d, 3 * t + c], [0.5 + 2 * t + b - d, 3 * t + c], [0.5 + t + b, t + c], [0.5 + b + d, -t + c], [0.8, 0], [1, 0]]
      .map(([l, w]) => [x0 + dx * l + nx * w, y0 + dy * l + ny * w]);
    if (back) pts.reverse();
    for (let i = 1; i < 10; i += 3) path.bezierCurveTo(...pts[i], ...pts[i + 1], ...pts[i + 2]);
  }
  return {
    cols, rows,
    outline(cx, cy, w, h, x, y) {      // piece (cx,cy) of size w×h drawn with its cell corner at x,y
      const q = new Path2D(), k = Math.min(w, h);
      q.moveTo(x, y);
      side(q, cy ? H[cy][cx] : null, x, y, x + w, y, k, false);
      side(q, cx < cols - 1 ? V[cy][cx + 1] : null, x + w, y, x + w, y + h, k, false);
      side(q, cy < rows - 1 ? H[cy + 1][cx] : null, x, y + h, x + w, y + h, k, true);
      side(q, cx ? V[cy][cx] : null, x, y, x, y + h, k, true);
      q.closePath();
      return q;
    },
  };
}

const Puzzle = (() => {
  const $ = id => document.getElementById(id);
  const cv = $('cv'), g = cv.getContext('2d'), table = $('table');
  let P = null, img = null, cut = null, pieces = [], order = [], B = null, dpr = 1, cw = 0, ch = 0;
  let drag = null, picked = null, guide = false, edges = false, dirty = false, raf = 0, glow = [], reveal = -1, seconds = 0, tick = 0, ended = false, visit = 0;

  const members = root => pieces.filter(q => q.group === root);
  const loose = () => pieces.filter(q => !q.home);
  const isEdge = q => !q.cx || !q.cy || q.cx === cut.cols - 1 || q.cy === cut.rows - 1;
  const hidden = q => edges && !q.home && !isEdge(q) && members(q.group).length === 1;
  const paint = () => { if (!dirty) { dirty = true; raf = requestAnimationFrame(draw); } };

  function open(p) {
    close(); P = p; const mine = ++visit;
    pieces = []; order = []; img = null; ended = false; reveal = -1; edges = false; seconds = 0; glow = []; picked = null;
    guide = p.level <= 2;
    $('pTitle').textContent = p.title; $('pCount').textContent = '';
    $('finish').hidden = true; $('finish').innerHTML = ''; $('ref').hidden = true; $('ref').src = imageURL(p, 900);
    $('play').dataset.room = levelOf(p).room;
    press('tGuide', guide); press('tEdges', false); press('tRef', false);
    say('Laying out the pieces…');
    const im = new Image();
    im.onload = () => { if (mine !== visit) return; img = im; say(''); begin(); };
    im.onerror = () => {
      if (mine !== visit) return;
      say('The painting didn’t load. Check that its file is in the paintings folder, then ');
      const b = document.createElement('button'); b.textContent = 'try again'; b.onclick = () => open(p); $('pMsg').append(b);
    };
    im.src = imageURL(p, 1600);
  }
  function close() {
    if (P && img && !ended && pieces.length) save();
    visit++; clearInterval(tick); cancelAnimationFrame(raf); dirty = false; drag = null; P = null;
  }
  const say = t => { $('pMsg').textContent = t; };
  const press = (id, on) => $(id).setAttribute('aria-pressed', on);

  function begin() {
    cut = cutPieces(P);
    for (let y = 0; y < cut.rows; y++) for (let x = 0; x < cut.cols; x++)
      pieces.push({ i: pieces.length, cx: x, cy: y, ox: 0, oy: 0, group: pieces.length, home: false });
    order = pieces.slice();
    layout(); bake();
    const w = Store.data.wip[P.id];
    if (w && w.p.length === pieces.length) {
      seconds = w.s;
      pieces.forEach((q, i) => { const a = w.p[i]; q.ox = a[0] * B.w; q.oy = a[1] * B.w; q.group = a[2]; q.home = !!a[3]; });
      contain(); stack();
    } else scatter(loose());
    count(); paint();
    tick = setInterval(() => { if (!document.hidden && !ended) seconds++; }, 1000);
  }

  function layout() {
    const r = table.getBoundingClientRect();
    dpr = Math.min(2, window.devicePixelRatio || 1); cw = r.width; ch = r.height;
    cv.width = cw * dpr; cv.height = ch * dpr;
    const a = P.w / P.h, tall = ch > cw * 1.1;
    let w = Math.sqrt((tall ? 0.4 : 0.31) * cw * ch * a);
    w = Math.min(w, cw * (tall ? 0.9 : 0.6), ch * (tall ? 0.5 : 0.8) * a);
    const h = w / a;
    B = { w, h, x: (cw - w) / 2, y: tall ? 18 : (ch - h) / 2, pw: w / cut.cols, ph: h / cut.rows };
    B.m = Math.min(B.pw, B.ph) * 0.4;
  }

  function bake() {
    const { pw, ph, m } = B, sw = pw + 2 * m, sh = ph + 2 * m, k = img.naturalWidth / B.w;
    const sprite = () => { const c = document.createElement('canvas'); c.width = Math.ceil(sw * dpr); c.height = Math.ceil(sh * dpr); const x = c.getContext('2d'); x.scale(dpr, dpr); return [c, x]; };
    for (const q of pieces) {
      q.path = cut.outline(q.cx, q.cy, pw, ph, m, m);
      const [c, x] = sprite();
      x.save(); x.clip(q.path);
      // Draw only this piece's part of the painting, kept inside the picture.
      const L = Math.max(0, q.cx * pw - m), T = Math.max(0, q.cy * ph - m), R = Math.min(B.w, (q.cx + 1) * pw + m), D = Math.min(B.h, (q.cy + 1) * ph + m);
      x.drawImage(img, L * k, T * k, (R - L) * k, (D - T) * k, L - q.cx * pw + m, T - q.cy * ph + m, R - L, D - T);
      x.lineWidth = 2;
      x.save(); x.translate(0.8, 0.8); x.strokeStyle = 'rgba(255,250,235,.42)'; x.stroke(q.path); x.restore();
      x.save(); x.translate(-0.8, -0.8); x.strokeStyle = 'rgba(15,10,5,.42)'; x.stroke(q.path); x.restore();
      x.restore();
      q.sprite = c;
      const [s, z] = sprite();
      z.shadowColor = 'rgba(0,0,0,.6)'; z.shadowBlur = 7 * dpr; z.shadowOffsetX = 2 * dpr; z.shadowOffsetY = 4 * dpr; z.fill(q.path);
      q.shade = s;
    }
  }

  function scatter(list) {
    const { pw, ph } = B, n = list.length; if (!n) return;
    let pitch = 1.32, slots = [];
    for (; pitch > 0.35; pitch *= 0.94) {
      slots = []; const sx = pw * pitch, sy = ph * pitch, px = pw * 0.86, py = ph * 0.86;
      const nx = Math.floor((cw - 2 * px) / sx), ny = Math.floor((ch - 2 * py) / sy);
      for (let a = 0; a <= nx; a++) for (let b = 0; b <= ny; b++) {
        const x = px + (cw - 2 * px) * (nx ? a / nx : 0.5), y = py + (ch - 2 * py) * (ny ? b / ny : 0.5);
        if (x > B.x - pw * 0.6 && x < B.x + B.w + pw * 0.6 && y > B.y - ph * 0.6 && y < B.y + B.h + ph * 0.6) continue;
        slots.push([x, y]);
      }
      if (slots.length >= n) break;
    }
    for (let i = slots.length - 1; i > 0; i--) { const j = Math.random() * (i + 1) | 0; [slots[i], slots[j]] = [slots[j], slots[i]]; }
    list.forEach((q, i) => {
      const [x, y] = slots[i % slots.length];
      q.ox = x + (Math.random() - 0.5) * pw * 0.12 - (B.x + (q.cx + 0.5) * pw);
      q.oy = y + (Math.random() - 0.5) * ph * 0.12 - (B.y + (q.cy + 0.5) * ph);
    });
  }

  // Keep every loose group reachable after a resize or a throw.
  function contain() {
    for (const root of new Set(loose().map(q => q.group))) {
      const m = members(root), xs = m.map(q => B.x + (q.cx + 0.5) * B.pw + q.ox), ys = m.map(q => B.y + (q.cy + 0.5) * B.ph + q.oy);
      const nudge = (lo, hi, max, pad) => hi < pad ? pad - hi : lo > max - pad ? max - pad - lo : 0;
      const dx = nudge(Math.min(...xs), Math.max(...xs), cw, B.pw * 0.5), dy = nudge(Math.min(...ys), Math.max(...ys), ch, B.ph * 0.5);
      m.forEach(q => { q.ox += dx; q.oy += dy; });
    }
  }
  // Finished ground at the bottom, big groups next, single pieces on top.
  function stack() {
    const size = {}; pieces.forEach(q => size[q.group] = (size[q.group] || 0) + 1);
    order.sort((a, b) => (b.home - a.home) || size[b.group] - size[a.group]);
  }

  function draw(now) {
    dirty = false; if (!img || !B || !P) return;
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, cw, ch);
    g.fillStyle = 'rgba(0,0,0,.24)'; g.fillRect(B.x, B.y, B.w, B.h);
    if (guide) { g.globalAlpha = 0.2; g.drawImage(img, B.x, B.y, B.w, B.h); g.globalAlpha = 1; }
    g.strokeStyle = 'rgba(255,245,220,.3)'; g.lineWidth = 1; g.strokeRect(B.x - 0.5, B.y - 0.5, B.w + 1, B.h + 1);
    const put = (q, s, lift) => g.drawImage(s, B.x + q.cx * B.pw + q.ox - B.m, B.y + q.cy * B.ph + q.oy - B.m - lift, B.pw + 2 * B.m, B.ph + 2 * B.m);
    const held = drag ? drag.root : picked;
    for (const q of order) if (q.home) put(q, q.sprite, 0);
    let i = 0; const free = order.filter(q => !q.home && !hidden(q));
    while (i < free.length) {               // shadow a whole group first so joined pieces sit flush
      const root = free[i].group; let j = i; while (j < free.length && free[j].group === root) j++;
      const lift = root === held ? 3 : 0;
      for (let k = i; k < j; k++) put(free[k], free[k].shade, lift ? -4 : 0);
      for (let k = i; k < j; k++) put(free[k], free[k].sprite, lift);
      i = j;
    }
    if (picked !== null && !drag) for (const q of members(picked)) outline(q, 'rgba(255,240,190,.95)', 3);
    glow = glow.filter(f => now - f.t < 520);
    for (const f of glow) { const a = 1 - (now - f.t) / 520; if (a <= 1) f.list.forEach(q => outline(q, `rgba(255,238,180,${a * 0.9})`, 2.5)); }
    if (reveal >= 0) { g.globalAlpha = Math.min(1, (now - reveal) / 900); g.drawImage(img, B.x, B.y, B.w, B.h); g.globalAlpha = 1; }
    if (glow.length || (reveal >= 0 && now - reveal < 900)) paint();
  }
  function outline(q, color, w) {
    g.save(); g.translate(B.x + q.cx * B.pw + q.ox - B.m, B.y + q.cy * B.ph + q.oy - B.m); g.strokeStyle = color; g.lineWidth = w; g.stroke(q.path); g.restore();
  }

  function hit(x, y, touch) {
    g.setTransform(1, 0, 0, 1, 0, 0);
    let near = null, nd = touch ? Math.max(26, B.pw * 0.6) : 0;
    for (let i = order.length - 1; i >= 0; i--) {
      const q = order[i]; if (q.home || hidden(q)) continue;
      const lx = x - (B.x + q.cx * B.pw + q.ox - B.m), ly = y - (B.y + q.cy * B.ph + q.oy - B.m);
      if (lx > 0 && ly > 0 && lx < B.pw + 2 * B.m && ly < B.ph + 2 * B.m && g.isPointInPath(q.path, lx, ly)) return q;
      const d = Math.hypot(lx - B.m - B.pw / 2, ly - B.m - B.ph / 2);
      if (d < nd) { nd = d; near = q; }
    }
    return near;
  }
  const lift = root => { const m = members(root); order = order.filter(q => q.group !== root).concat(m); };

  function drop(root) {
    let m = members(root), snapped = false;
    const tol = Math.max(9, Math.min(B.pw, B.ph) * 0.24);
    const shift = (list, dx, dy) => list.forEach(q => { q.ox += dx; q.oy += dy; });
    if (Math.hypot(m[0].ox, m[0].oy) < tol) {
      m.forEach(q => { q.ox = q.oy = 0; q.home = true; }); snapped = true;
    } else {
      for (const q of m.slice()) for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const x = q.cx + dx, y = q.cy + dy; if (x < 0 || y < 0 || x >= cut.cols || y >= cut.rows) continue;
        const o = pieces[y * cut.cols + x];
        if (o.home || hidden(o) || o.group === q.group || Math.hypot(o.ox - q.ox, o.oy - q.oy) > tol) continue;
        shift(members(q.group), o.ox - q.ox, o.oy - q.oy);
        const from = q.group, to = o.group; pieces.forEach(z => { if (z.group === from) z.group = to; });
        snapped = true;
      }
      m = members(m[0].group);
    }
    if (snapped) { Sound.click(); glow.push({ t: performance.now(), list: m }); }
    contain(); stack(); count(); save(); paint();
    if (!loose().length) finish();
    return snapped;
  }

  function count() {
    const left = loose().length;
    $('pCount').textContent = left ? `${pieces.length - left} of ${pieces.length} placed` : 'Finished';
  }
  function save() {
    if (ended || !pieces.some(q => q.home) && !pieces.some(q => q.group !== q.i)) return;
    const f = v => Math.round(v / B.w * 1e4) / 1e4;
    Store.data.wip[P.id] = { s: seconds, p: pieces.map(q => [f(q.ox), f(q.oy), q.group, q.home ? 1 : 0]) };
    Store.save();
  }

  function finish() {
    if (ended) return;
    ended = true; clearInterval(tick); picked = null; $('ref').hidden = true; press('tRef', false);
    const old = Store.data.done[P.id], first = !old;
    const wasOpen = P.level < LEVELS.length && Store.isOpen(P.level + 1);
    Store.data.done[P.id] = { s: old ? Math.min(old.s, seconds) : seconds, at: old ? old.at : new Date().toISOString().slice(0, 10) };
    delete Store.data.wip[P.id]; Store.save();
    const opened = P.level < LEVELS.length && !wasOpen && Store.isOpen(P.level + 1);
    Sound.chord(); reveal = performance.now(); paint();
    const mine = visit, p = P;
    setTimeout(() => { if (mine === visit) present(p, first, opened); }, 1300);
  }

  function present(p, first, opened) {
    const box = $('finish'), wide = cw > 760, a = p.w / p.h;
    let w = Math.min(wide ? cw * 0.52 : cw * 0.84, (ch * (wide ? 0.84 : 0.56)) / (0.81 / a + 0.19));
    const f = Frames.framed(p, w, 1600, Math.max(1.5, dpr)), room = levelOf(p).room;
    const next = inLevel(p.level).find(q => !Store.isDone(q.id)) || (p.level < 6 && inLevel(p.level + 1).find(q => !Store.isDone(q.id)));
    const cap = document.createElement('div'); cap.className = 'cap';
    cap.innerHTML = `<h1>${p.title}</h1><p class="when">${[p.year, `${levelOf(p).pieces} pieces in ${clock(seconds)}`].filter(Boolean).join(', ')}</p><p>${p.note}</p>
      ${opened ? `<p class="opened">Level ${p.level + 1} is now open: ${LEVELS[p.level].pieces} pieces.</p>` : ''}
      <div class="acts"><a class="go" href="#/museum/${room}/${p.id}${first ? '/new' : ''}">${first ? 'Hang it in the museum' : 'See it in the museum'}</a>${next ? `<a href="#/play/${next.id}">Next: ${next.title}</a>` : '<a href="#/">All puzzles</a>'}</div>`;
    box.innerHTML = ''; box.append(f, cap); box.hidden = false;
    // Start exactly over the finished board, then settle beside the caption.
    const r = f.getBoundingClientRect(), t = table.getBoundingClientRect(), s = B.w / (w * 0.81);
    const dx = t.left + B.x + B.w / 2 - (r.left + r.width / 2), dy = t.top + B.y + B.h / 2 - (r.top + r.height / 2);
    if (f.animate && !calm()) f.animate([{ transform: `translate(${dx}px,${dy}px) scale(${s})` }, { transform: 'none' }], { duration: 1100, easing: 'cubic-bezier(.3,0,.1,1)' });
    cap.querySelector('.go').focus({ preventScroll: true });
    App.refresh();
  }

  const at = e => { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; };
  cv.addEventListener('pointerdown', e => {
    if (!img || ended || drag || e.button) return;
    const [x, y] = at(e), q = hit(x, y, e.pointerType !== 'mouse'); if (!q) { picked = null; paint(); return; }
    e.preventDefault(); cv.classList.add('ptr'); cv.focus({ preventScroll: true }); cv.setPointerCapture(e.pointerId);
    picked = null; drag = { root: q.group, x, y, id: e.pointerId }; lift(q.group); cv.style.cursor = 'grabbing'; paint();
  });
  cv.addEventListener('pointermove', e => {
    if (!img || ended) return;
    const [x, y] = at(e);
    if (!drag) { if (e.pointerType === 'mouse') cv.style.cursor = hit(x, y) ? 'grab' : 'default'; return; }
    if (e.pointerId !== drag.id) return;
    members(drag.root).forEach(q => { q.ox += x - drag.x; q.oy += y - drag.y; }); drag.x = x; drag.y = y; paint();
  });
  const release = e => { if (!drag || e.pointerId !== drag.id) return; const r = drag.root; drag = null; cv.style.cursor = 'default'; drop(r); };
  cv.addEventListener('pointerup', release); cv.addEventListener('pointercancel', release);

  cv.addEventListener('keydown', e => {
    cv.classList.remove('ptr'); if (!img || ended || drag) return;
    const roots = [...new Set(loose().filter(q => !hidden(q)).map(q => q.group))].sort((a, b) => a - b);
    const step = e.shiftKey ? 2 : Math.max(8, B.pw * 0.2), mv = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (e.key === 'n' || e.key === 'N') { picked = roots.find(r => picked === null || r > picked) ?? roots[0]; if (picked !== undefined) lift(picked); }
    else if (mv && picked !== null) members(picked).forEach(q => { q.ox += mv[0] * step; q.oy += mv[1] * step; });
    else if (e.key === 'Enter' && picked !== null) { const r = picked; picked = null; drop(r); }
    else return;
    e.preventDefault(); paint();
  });

  $('tGuide').onclick = () => { guide = !guide; press('tGuide', guide); paint(); };
  $('tEdges').onclick = () => { edges = !edges; picked = null; press('tEdges', edges); paint(); };
  $('tRef').onclick = () => { const h = $('ref').hidden = !$('ref').hidden; press('tRef', !h); };
  $('ref').onclick = () => $('tRef').click();
  $('tTidy').onclick = () => { if (!img || ended) return; scatter(loose().filter(q => members(q.group).length === 1)); stack(); save(); paint(); };
  $('tHint').onclick = () => {
    if (!img || ended) return;
    const l = loose().filter(q => !hidden(q)), pool = l.filter(isEdge).length ? l.filter(isEdge) : l; if (!pool.length) return;
    const root = pool[Math.random() * pool.length | 0].group, m = members(root), a = m[0].ox, b = m[0].oy, t0 = performance.now(), mine = visit;
    if (drag) return; lift(root); drag = { root, id: null };
    (function fly(now) {
      if (mine !== visit) return;
      const k = Math.min(1, Math.max(0, (now - t0) / 420)), e = 1 - Math.pow(1 - k, 3);
      m.forEach(q => { q.ox = a * (1 - e); q.oy = b * (1 - e); }); paint();
      if (k < 1) requestAnimationFrame(fly); else { drag = null; drop(root); }
    })(t0);
  };
  let rs;
  addEventListener('resize', () => { clearTimeout(rs); rs = setTimeout(() => {
    if (!P || !img || !pieces.length || $('play').hidden) return;
    const w = B.w; layout(); bake(); pieces.forEach(q => { q.ox *= B.w / w; q.oy *= B.w / w; }); contain(); paint();
  }, 120); });
  addEventListener('pagehide', () => { if (P && img && !ended) save(); });

  return { open, close, get state() { return { pieces, B, order }; } };
})();
const clock = s => s < 60 ? `${s} sec` : s < 3600 ? `${s / 60 | 0} min ${s % 60} sec` : `${s / 3600 | 0} hr ${(s % 3600) / 60 | 0} min`;
const calm = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
