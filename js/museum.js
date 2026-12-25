// Three rooms in CSS 3D. World units are px: floor at y=0, up is negative,
// back wall at z=0, the visitor stands towards +z.
const Museum = (() => {
  const $ = id => document.getElementById(id);
  const stage = $('stage'), world = $('world'), plaque = $('plaque');
  const W = 2240, H = 1090, D = 2100;
  const ROOMS = [
    { n: 1, name: 'Terracotta Room', wall: '#b45f4b', trim: '#8f4636', ceil: '#cbb9a2', floor: [158, 108, 62], sheen: 0.22,
      cols: [{ h: 740, it: [['sailing-sainte-adresse', 1, 0], ['the-magpie', 0.86, 1]] }, { h: 640, it: [['impression-sunrise', 1, 0.5]] }, { h: 610, it: [['woman-with-a-parasol', 1, 0.5]] }, { h: 740, it: [['poppies-argenteuil', 0.82, 0], ['red-boats', 1, 0.5]] }],
      left: ['terrace-sainte-adresse', 600], right: ['fishing-boats-pourville', 560] },
    { n: 2, name: 'White Salon', wall: '#e9e1cd', trim: '#d9cfb6', ceil: '#f3eee0', floor: [198, 150, 90], sheen: 0.5,
      cols: [{ h: 760, it: [['mount-kolsaas', 0.88, 1], ['normandy-train', 1, 0.5]] }, { h: 700, it: [['garden-vetheuil', 1, 0.5]] }, { h: 560, it: [['tulips-holland', 1, 0.5]] }, { h: 760, it: [['san-giorgio', 1, 0.5], ['haystack-sunset', 0.84, 0]] }],
      left: ['boats-etretat', 580], right: ['fishermans-house', 580] },
    { n: 3, name: 'Olive Room', wall: '#504b2f', trim: '#3b3721', ceil: '#6d6547', floor: [122, 86, 52], sheen: 0.12,
      cols: [{ h: 660, it: [['rue-montorgueil', 1, 0.5]] }, { h: 760, it: [['seine-vetheuil', 1, 0.5], ['water-lilies', 0.86, 0]] }, { h: 740, it: [['japanese-bridge', 1, 0.5]] }, { h: 760, it: [['houses-of-parliament', 0.8, 0], ['waterloo-bridge', 1, 0.5]] }],
      left: ['boulevard-capucines', 470], right: ['iris-garden', 560] },
  ];
  let room = null, spots = {}, gaps = [], cam = null, u = 0, look = 0, wantLook = 0, focus = null, anim = null, raf = 0, moved = 0, active = false;

  // ---- textures -------------------------------------------------------------
  const canvas = (w, h, fn) => { const c = document.createElement('canvas'); c.width = w; c.height = h; fn(c.getContext('2d'), w, h); return c; };
  let plaster;
  const noise = () => plaster = plaster || canvas(256, 256, (g, w, h) => {
    const d = g.createImageData(w, h), r = rng(5);
    for (let i = 0; i < d.data.length; i += 4) { const v = r() < 0.5 ? 0 : 255; d.data[i] = d.data[i + 1] = d.data[i + 2] = v; d.data[i + 3] = r() * 11; }
    g.putImageData(d, 0, 0);
  }).toDataURL();
  function boards(rgb, sheen, wall) {
    return canvas(W / 2, D / 2, (g, w, h) => {
      const r = rng(11), bw = 30;
      for (let x = 0; x < w; x += bw) for (let y = -r() * 260; y < h;) {
        const L = 190 + r() * 260, k = 0.84 + r() * 0.3;
        g.fillStyle = `rgb(${rgb.map(c => c * k | 0)})`; g.fillRect(x, y, bw, L);
        for (let i = 0; i < 9; i++) { g.fillStyle = `rgba(${r() < 0.6 ? '40,20,5' : '255,225,170'},${r() * 0.1})`; g.fillRect(x + r() * bw, y, 0.6 + r() * 1.6, L); }
        g.fillStyle = 'rgba(25,12,4,.5)'; g.fillRect(x, y, 1, L); g.fillRect(x, y, bw, 1);
        y += L;
      }
      const s = g.createLinearGradient(0, 0, 0, h * 0.62);
      s.addColorStop(0, 'rgba(20,10,4,.55)'); s.addColorStop(0.025, 'rgba(20,10,4,.12)'); s.addColorStop(0.03, 'rgba(0,0,0,0)');
      g.fillStyle = s; g.fillRect(0, 0, w, h);
      g.globalAlpha = sheen; const q = g.createLinearGradient(0, 0, 0, h * 0.5); q.addColorStop(0, wall); q.addColorStop(1, 'transparent'); g.fillStyle = q; g.fillRect(0, 0, w, h); g.globalAlpha = 1;
      const e = g.createLinearGradient(0, 0, w, 0); e.addColorStop(0, 'rgba(0,0,0,.42)'); e.addColorStop(0.12, 'rgba(0,0,0,0)'); e.addColorStop(0.88, 'rgba(0,0,0,0)'); e.addColorStop(1, 'rgba(0,0,0,.42)');
      g.fillStyle = e; g.fillRect(0, 0, w, h);
    });
  }
  // An urn turned on the lathe, on a veined plinth.
  function urn(dark) {
    const w = 250, h = 560, S = 1.6;
    return canvas(w * S, h * S, (g, cw, chh) => {
      const r = rng(dark ? 3 : 8), base = 250;
      const im = g.createImageData(cw, chh), px = im.data;
      const prof = [[0, 62], [0.03, 66], [0.06, 58], [0.1, 50], [0.16, 54], [0.3, 82], [0.42, 92], [0.52, 88], [0.66, 62], [0.76, 34], [0.82, 20], [0.86, 24], [0.89, 19], [0.93, 40], [0.96, 50], [1, 52]];
      const rad = v => { let i = 0; while (i < prof.length - 2 && v > prof[i + 1][0]) i++; const a = prof[i], b = prof[i + 1], f = (v - a[0]) / (b[0] - a[0]), e = f * f * (3 - 2 * f); return a[1] + (b[1] - a[1]) * e; };
      const uh = h - base, col = dark ? [58, 52, 48] : [232, 226, 212];
      for (let y = 0; y < uh * S; y++) {
        const v = y / S / uh, R = rad(v) * S, dR = (rad(Math.min(1, v + 0.01)) - rad(Math.max(0, v - 0.01))) / (uh * 0.02);
        for (let x = Math.ceil(cw / 2 - R); x < cw / 2 + R; x++) {
          const q = (x - cw / 2) / R; if (Math.abs(q) > 1) continue;
          const a = Math.asin(q); let nx = q, nz = Math.cos(a), ny = -dR;
          if (v > 0.3 && v < 0.74) nx += 0.42 * Math.sin(a * 16) * nz;       // fluting
          const n = Math.hypot(nx, ny, nz), dif = Math.max(0, (-0.45 * nx - 0.55 * ny + 0.7 * nz) / n), sp = Math.pow(Math.max(0, (-0.3 * nx - 0.36 * ny + 0.9 * nz) / n), 30);
          const l = 0.3 + 0.8 * dif, i = (y * im.width + x) * 4, s = sp * (dark ? 120 : 40);
          px[i] = col[0] * l + s; px[i + 1] = col[1] * l + s * 0.93; px[i + 2] = col[2] * l + s * 0.8; px[i + 3] = 255;
        }
      }
      g.putImageData(im, 0, 0); g.scale(S, S);
      const slab = (x, y, ww, hh) => {
        const f = g.createLinearGradient(x, 0, x + ww, 0);
        (dark ? ['#4a4040', '#352e2e', '#1d1919'] : ['#efe9da', '#ddd5c3', '#b9b09c']).forEach((c, i) => f.addColorStop(i / 2, c));
        g.fillStyle = f; g.fillRect(x, y, ww, hh);
        g.save(); g.beginPath(); g.rect(x, y, ww, hh); g.clip();
        for (let i = 0; i < hh / 9; i++) { g.strokeStyle = dark ? `rgba(200,180,170,${r() * 0.22})` : `rgba(90,88,92,${r() * 0.3})`; g.lineWidth = r() * 1.8; g.beginPath(); let a = x + r() * ww, b = y + r() * hh; g.moveTo(a, b); for (let k = 0; k < 6; k++) g.lineTo(a += 8 + r() * 18, b += (r() - 0.35) * 30); g.stroke(); }
        g.restore();
        g.fillStyle = 'rgba(255,255,255,.28)'; g.fillRect(x, y, ww, 1.5); g.fillStyle = 'rgba(0,0,0,.3)'; g.fillRect(x, y + hh - 2, ww, 2);
      };
      slab(32, 310, 186, 18); slab(44, 328, 162, 196); slab(30, 524, 190, 36);
    });
  }
  // The oxblood bench from the 1879 painting, seen from behind.
  function bench() {
    const w = 640, h = 350, S = 1.6;
    return canvas(w * S, h * S, g => {
      g.scale(S, S);
      const wood = (x, y, ww, hh) => { const f = g.createLinearGradient(0, y, 0, y + hh); f.addColorStop(0, '#7a3a26'); f.addColorStop(0.2, '#54200f'); f.addColorStop(1, '#2b0f08'); g.fillStyle = f; g.fillRect(x, y, ww, hh); g.fillStyle = 'rgba(255,190,140,.3)'; g.fillRect(x, y, ww, 1.5); };
      [210, 244, 278].forEach(y => wood(20, y, 600, 17));
      wood(12, 8, 616, 22); wood(12, 160, 616, 24);
      const f = g.createLinearGradient(0, 30, 0, 160); f.addColorStop(0, '#5e1420'); f.addColorStop(0.35, '#461019'); f.addColorStop(1, '#27080d'); g.fillStyle = f; g.fillRect(30, 30, 580, 130);
      const s = g.createRadialGradient(200, 62, 5, 200, 62, 260); s.addColorStop(0, 'rgba(255,170,160,.2)'); s.addColorStop(1, 'transparent'); g.fillStyle = s; g.fillRect(30, 30, 580, 130);
      const nail = (x, y) => { const q = g.createRadialGradient(x - 1, y - 1, 0, x, y, 3.4); q.addColorStop(0, '#ffe7a8'); q.addColorStop(0.5, '#b98434'); q.addColorStop(1, '#3a200a'); g.fillStyle = q; g.beginPath(); g.arc(x, y, 3.2, 0, 7); g.fill(); };
      for (let x = 38; x < 606; x += 12.1) { nail(x, 38); nail(x, 152); } for (let y = 50; y < 148; y += 12.2) { nail(38, y); nail(602, y); }
      const post = x => { const q = g.createLinearGradient(x, 0, x + 26, 0); q.addColorStop(0, '#6b2f1c'); q.addColorStop(0.35, '#4a1b0e'); q.addColorStop(1, '#1f0a05'); g.fillStyle = q; g.fillRect(x, 0, 26, 350); };
      post(4); post(610);
    });
  }
  const rail = () => canvas(W, 260, (g, w) => {     // wooden barrier with gilt caps
    for (let x = 130; x < w; x += 495) { const q = g.createLinearGradient(x, 0, x + 18, 0); q.addColorStop(0, '#7a3a22'); q.addColorStop(1, '#2d120a'); g.fillStyle = q; g.fillRect(x, 14, 18, 240); g.fillRect(x - 12, 244, 42, 16); g.fillStyle = '#d9a849'; g.fillRect(x - 2, 4, 22, 20); g.fillStyle = '#fff0b8'; g.fillRect(x + 2, 6, 6, 8); }
    const f = g.createLinearGradient(0, 8, 0, 22); f.addColorStop(0, '#8a4527'); f.addColorStop(1, '#2a1009'); g.fillStyle = f; g.fillRect(0, 9, w, 10);
  });
  const cord = () => canvas(W, 200, (g, w) => {      // slim black stanchions
    g.strokeStyle = '#1d1b19'; g.fillStyle = '#1d1b19';
    for (let x = 110; x < w; x += 404) { g.fillRect(x - 3, 10, 6, 186); g.fillRect(x - 24, 193, 48, 6); g.beginPath(); g.arc(x, 9, 6, 0, 7); g.fill(); g.lineWidth = 2; g.beginPath(); g.moveTo(x, 20); g.quadraticCurveTo(x + 202, 36, x + 404, 20); g.stroke(); }
  });

  // ---- building a room --------------------------------------------------------
  function plane(cls, w, h, tf) {
    const e = document.createElement('div'); e.className = 'plane ' + cls;
    e.style.cssText = `width:${w}px;height:${h}px;left:${-w / 2}px;top:${-h / 2}px;transform:${tf}`; world.append(e); return e;
  }
  function prop(c, w, h, x, z) {
    const e = plane('prop', w, h, `translate3d(${x}px,${-h / 2}px,${z}px)`); c.className = 'fill'; e.append(c);
    const s = plane('prop pool', w * 1.25, 120, `translate3d(${x}px,-1px,${z + 8}px) rotateX(90deg)`); s.style.pointerEvents = 'none';
  }

  function build(n) {
    const R = ROOMS[n - 1]; room = R; world.innerHTML = ''; spots = {}; gaps = []; stage.dataset.room = n;
    const wall = (side, w, tf) => {
      const e = plane('wall ' + side, w, H, tf); e.style.setProperty('--wall', R.wall); e.style.setProperty('--trim', R.trim); e.style.setProperty('--noise', `url(${noise()})`);
      const d = document.createElement('div'); d.className = 'dado'; e.append(d); return e;
    };
    const back = wall('back', W, `translate3d(0,${-H / 2}px,0)`);
    const left = wall('left', D, `translate3d(${-W / 2}px,${-H / 2}px,${D / 2}px) rotateY(90deg)`);
    const right = wall('right', D, `translate3d(${W / 2}px,${-H / 2}px,${D / 2}px) rotateY(-90deg)`);
    const fl = boards(R.floor, R.sheen, R.wall); fl.className = 'fill';
    plane('floor', W, D, `translate3d(0,0,${D / 2}px) rotateX(90deg)`).append(fl);
    plane('ceil', W, D, `translate3d(0,${-H}px,${D / 2}px) rotateX(-90deg)`).style.setProperty('--ceil', R.ceil);

    // Back wall: columns of pictures, each solved for the width that gives its height.
    const gap = 44, vgap = 42, mid = n === 1 ? -575 : -622;
    const cols = R.cols.map(c => {
      const k = c.it.reduce((s, [id, f]) => s + Frames.outerHeight(byId(id), f), 0);
      return { ...c, w: (c.h - vgap * (c.it.length - 1)) / k };
    });
    const fit = Math.min(1, (W - 130 - gap * 3) / cols.reduce((s, c) => s + c.w, 0));
    let total = cols.reduce((s, c) => s + c.w * fit, 0) + gap * 3, x = -total / 2;
    cols.forEach((c, i) => {
      const w = c.w * fit, hs = c.it.map(([id, f]) => Frames.outerHeight(byId(id), w * f)), h = hs.reduce((a, b) => a + b, 0) + vgap * (hs.length - 1);
      let y = mid - h / 2;
      c.it.forEach(([id, f, al], j) => { const iw = w * f; hang(back, 'back', id, iw, x + (w - iw) * al + iw / 2, y + hs[j] / 2, W); y += hs[j] + vgap; });
      x += w; if (i < 3) gaps.push(x + gap / 2); x += gap;
    });
    const zSide = 400;
    hang(left, 'left', R.left[0], R.left[1], D / 2 - zSide, -615, D);
    hang(right, 'right', R.right[0], R.right[1], zSide - D / 2, -615, D);
    if (n > 1) door(left, D - 1150, n - 1); if (n < 3) door(right, 1150, n + 1);

    if (n === 2) { prop(cord(), W, 200, 0, 170); prop(urn(false), 178, 399, gaps[2] * 0.72, 520); prop(urn(true), 178, 399, -W / 2 + 250, 600); }
    if (n === 3) { prop(rail(), W, 260, 0, 120); prop(bench(), 640, 350, -470, 520); }
    tabs();
  }

  function hang(wall, side, id, w, x, y, span) {           // x from wall centre, y in world units
    const p = byId(id), h = Frames.outerHeight(p, w), done = Store.isDone(id), open = Store.isOpen(p.level);
    const b = document.createElement('button'); b.type = 'button'; b.className = 'spot ' + (done ? 'hung' : 'bare');
    b.style.cssText = `width:${w}px;height:${h}px;left:${span / 2 + x - w / 2}px;top:${H + y - h / 2}px`;
    if (done) { b.append(Frames.framed(p, w, 900, 1.5)); b.setAttribute('aria-label', p.title); }
    else {
      b.innerHTML = `<span class="ghost"></span><span class="tag"><i>${p.title}</i><br>${open ? `Level ${p.level}, ${levelOf(p).pieces} pieces` : `Level ${p.level}, not open yet`}</span>`;
      b.setAttribute('aria-label', `Empty place for ${p.title}`);
    }
    b.onclick = () => { if (moved < 7) location.hash = `#/museum/${room.n}/${id}`; };
    wall.append(b); spots[id] = { el: b, side, x, y, w, h };
  }
  function door(wall, x, to) {
    const T = ROOMS[to - 1], a = document.createElement('button'); a.type = 'button'; a.className = 'door to' + to; a.style.left = x - 190 + 'px';
    a.style.setProperty('--next', T.wall); a.style.setProperty('--nf', `rgb(${T.floor})`);
    a.innerHTML = `<span class="beyond"></span><span class="sign">${T.name}</span>`;
    a.onclick = () => { if (moved < 7) location.hash = `#/museum/${to}`; };
    wall.append(a);
  }
  function tabs() {
    $('rooms').innerHTML = ROOMS.map(r => {
      const l = PAINTINGS.filter(p => levelOf(p).room === r.n), d = l.filter(p => Store.isDone(p.id)).length;
      return `<a href="#/museum/${r.n}" ${r.n === room.n ? 'aria-current="page"' : ''}>${r.name} <span>${d}/${l.length}</span></a>`;
    }).join('');
  }

  // ---- camera -------------------------------------------------------------------
  const vw = () => stage.clientWidth, vh = () => stage.clientHeight;
  const lens = () => vh() * 1.12;
  const home = () => ({ x: u * 620, y: -560, z: 1800 - Math.abs(u) * 260, a: u * 44 });
  function toSpot(s) {
    const V = vh(), P = lens(), wide = vw() > 760, share = wide ? 0.66 : 0.44, room4 = wide ? vw() - 380 : vw();
    const d = Math.max(s.h * P / (V * share), s.w * P / (room4 * (wide ? 0.78 : 0.84)));
    const side = wide ? 175 * d / P : 0, y = s.y + (wide ? 0 : V * 0.17 * d / P);
    if (s.side === 'back') return { x: s.x + side, y, z: d, a: 0 };
    if (s.side === 'left') return { x: -W / 2 + d, y, z: D / 2 - s.x - side, a: -90 };
    return { x: W / 2 - d, y, z: D / 2 + s.x + side, a: 90 };
  }
  function apply() {
    const P = lens(); stage.style.perspective = P + 'px';
    world.style.transform = `translateZ(${P}px) rotateY(${cam.a + look}deg) translate3d(${-cam.x}px,${-cam.y}px,${-cam.z}px)`;
  }
  function loop(now) {
    raf = 0; if (!active) return; let more = false;
    if (anim) {
      const k = Math.min(1, (now - anim.t) / anim.ms), e = k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
      cam = {}; for (const i of ['x', 'y', 'z', 'a']) cam[i] = anim.from[i] + (anim.to[i] - anim.from[i]) * Math.max(0, e);
      if (k >= 1) anim = null; else more = true;
    } else if (!focus) { cam = home(); }
    const w = focus ? wantLook * 0.35 : wantLook; look += (w - look) * 0.08; if (Math.abs(w - look) > 0.01) more = true;
    apply(); if (more) wake();
  }
  const wake = () => { if (!raf) raf = requestAnimationFrame(loop); };
  function go(to, ms) {
    if (calm() || !cam) { cam = to; anim = null; } else anim = { from: { ...cam }, to, t: performance.now(), ms };
    wake();
  }

  function show(n, id, fresh) {
    const was = active && room && room.n; active = true;
    const enter = () => {
      if (was !== n || !id || !focus) { build(n); u = 0; }
      cam = was === n && cam ? cam : (calm() ? home() : { ...home(), z: home().z + 130 });
      select(id, fresh);
    };
    if (was && was !== n && !calm()) {
      $('fade').classList.add('on'); go({ ...home(), x: Math.sign(n - was) * 700, z: 1150, a: Math.sign(n - was) * 70 }, 700);
      setTimeout(() => { $('fade').classList.remove('on'); if (active) { cam = null; focus = null; enter(); } }, 620);
    } else enter();
  }
  function select(id, fresh) {
    const s = id && spots[id];
    if (!s) { const had = focus; focus = null; plaque.hidden = true; stage.classList.remove('close'); go(home(), had ? 1100 : 900); return; }
    focus = id; stage.classList.add('close'); go(toSpot(s), 1500);
    const p = byId(id), done = Store.data.done[id], L = levelOf(p), open = Store.isOpen(p.level), w = Store.data.wip[id];
    plaque.innerHTML = `<h1>${p.title}</h1><p class="when">Claude Monet${p.year ? ', ' + p.year : ''}</p>` + (done
      ? `<p>${p.note}</p><p class="small">Level ${L.n}, ${L.pieces} pieces. Best time ${clock(done.s)}.</p><div class="acts">${Inside.has(id) ? '<button type="button" class="go" id="stepIn">Step inside</button>' : ''}<a href="#/museum/${room.n}">Back to the room</a><a href="#/play/${id}">Solve again</a></div>`
      : open ? `<p>This place on the wall is still empty. Finish the ${L.pieces}-piece puzzle to hang the painting here.</p><div class="acts"><a class="go" href="#/play/${id}">${w ? 'Carry on with the puzzle' : 'Start the puzzle'}</a><a href="#/museum/${room.n}">Back to the room</a></div>`
        : `<p>Level ${L.n} opens once you finish ${NEEDED} paintings from Level ${L.n - 1}.</p><div class="acts"><a href="#/museum/${room.n}">Back to the room</a><a href="#/">See the puzzles</a></div>`);
    plaque.hidden = false;
    if ($('stepIn')) $('stepIn').onclick = () => stepIn(id);
    if (fresh && !calm()) { s.el.classList.add('arrive'); setTimeout(() => Sound.click(), 2350); }
  }
  // Walk through the frame: the camera closes in until the painting fills the view, then the scene takes over.
  function stepIn(id) {
    const s = spots[id], q = s.el.querySelector('.pic'), P = lens(), d = P / Math.max(vw() / q.offsetWidth, vh() / q.offsetHeight);
    Inside.load(id).catch(() => {}); plaque.hidden = true; wantLook = 0;
    go(s.side === 'back' ? { x: s.x, y: s.y, z: d, a: 0 } : s.side === 'left' ? { x: -W / 2 + d, y: s.y, z: D / 2 - s.x, a: -90 } : { x: W / 2 - d, y: s.y, z: D / 2 + s.x, a: 90 }, 1500);
    setTimeout(() => { if (active && focus === id) location.hash = `#/inside/${id}`; }, calm() ? 0 : 1560);
  }
  function hide() { active = false; focus = null; plaque.hidden = true; cancelAnimationFrame(raf); raf = 0; anim = null; cam = null; }

  // ---- looking around -------------------------------------------------------------
  let pan = null;
  stage.addEventListener('pointerdown', e => { moved = 0; pan = { x: e.clientX, u }; });
  addEventListener('pointermove', e => {
    if (!active) return;
    if (pan) {
      const dx = e.clientX - pan.x; moved = Math.max(moved, Math.abs(dx));
      if (!focus && moved >= 7) { anim = null; u = Math.max(-1, Math.min(1, pan.u - dx / Math.min(700, vw() * 0.8))); stage.classList.add('panning'); wake(); }
    } else if (e.pointerType === 'mouse' && !(focus && plaque.hidden)) { wantLook = (e.clientX / innerWidth - 0.5) * 5; wake(); }
  });
  const end = () => { pan = null; stage.classList.remove('panning'); };
  addEventListener('pointerup', end); addEventListener('pointercancel', end);
  stage.addEventListener('dragstart', e => e.preventDefault());
  stage.addEventListener('scroll', () => { stage.scrollTop = stage.scrollLeft = 0; });
  stage.addEventListener('wheel', e => {
    if (focus) return; e.preventDefault(); anim = null; u = Math.max(-1, Math.min(1, u + (Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY) / 1400)); wake();
  }, { passive: false });
  addEventListener('keydown', e => {
    if (!active) return;
    if (e.key === 'Escape' && focus) location.hash = `#/museum/${room.n}`;
    if (!focus && (e.key === 'ArrowLeft' || e.key === 'ArrowRight')) { anim = null; u = Math.max(-1, Math.min(1, u + (e.key === 'ArrowLeft' ? -0.12 : 0.12))); wake(); }
  });
  addEventListener('resize', () => { if (!active || !cam) return; if (focus) cam = toSpot(spots[focus]); anim = null; wake(); });

  return { show, hide };
})();
