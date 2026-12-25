const App = (() => {
  const $ = id => document.getElementById(id);
  const views = ['levels', 'play', 'museum', 'inside'];

  function refresh() { $('count').textContent = `${Store.total()}/${PAINTINGS.length}`; }

  function headline(n) {
    if (!n) return 'An empty museum, waiting for its Monets.';
    if (n === PAINTINGS.length) return 'Every painting is on the wall.';
    return `${n} ${n === 1 ? 'Monet' : 'Monets'} on the wall, ${PAINTINGS.length - n} to go.`;
  }

  function levels() {
    const root = $('levels'), total = Store.total();
    const resume = PAINTINGS.find(p => Store.data.wip[p.id]);
    const next = resume || PAINTINGS.find(p => !Store.isDone(p.id) && Store.isOpen(p.level));
    root.innerHTML = '';
    for (const r of [1, 2, 3]) {
      const wall = document.createElement('div'); wall.className = 'wallband'; wall.dataset.room = r;
      if (r === 1) wall.innerHTML = `<div class="intro"><h1>${headline(total)}</h1>
        <div><p>Solve a jigsaw and the finished painting goes up in the museum. Each level cuts the canvas into more pieces.</p>
        ${next ? `<a class="go" href="#/play/${next.id}">${resume ? 'Carry on with' : 'Start with'} ${next.title}</a>` : '<a class="go" href="#/museum/1">Walk the museum</a>'}</div></div>`;
      for (const L of LEVELS.filter(l => l.room === r)) {
        const open = Store.isOpen(L.n), s = document.createElement('section'); s.className = 'level' + (open ? '' : ' shut');
        const need = L.n > 1 ? NEEDED - Store.doneIn(L.n - 1) : 0;
        s.innerHTML = `<header><h2>Level ${L.n}</h2><p>${L.pieces} pieces</p><p class="state">${open ? `${Store.doneIn(L.n)} of 4 finished` : `Finish ${need} ${Store.doneIn(L.n - 1) ? 'more ' : ''}in Level ${L.n - 1} to open`}</p></header>`;
        const row = document.createElement('div'); row.className = 'row';
        inLevel(L.n).forEach(p => row.append(card(p, open)));
        s.append(row); wall.append(s);
      }
      root.append(wall);
    }
    const f = document.createElement('footer');
    f.innerHTML = `<p>Paintings by Claude Monet, from <a href="${GALLERY}/the-complete-works.html" target="_blank" rel="noopener">claudemonetgallery.org</a>. Progress is kept in this browser.</p>`;
    root.append(f);
  }

  function card(p, open) {
    const done = Store.isDone(p.id), w = Store.data.wip[p.id], el = document.createElement(open ? 'a' : 'div');
    el.className = 'card' + (done ? ' done' : ''); if (open) el.href = `#/play/${p.id}`;
    const ar = done ? 1 / Frames.outerHeight(p, 1) : p.w / p.h; el.style.setProperty('--ar', ar);
    if (done) { const f = Frames.framed(p, 360, 500, 1.5); f.style.width = '100%'; el.append(f); }
    else {
      const c = document.createElement('canvas'); c.width = 640; c.height = Math.round(640 / ar); c.className = 'cut'; el.append(c);
      const im = new Image(); im.onload = () => {
        const g = c.getContext('2d'), k = cutPieces(p), pw = c.width / k.cols, ph = c.height / k.rows;
        g.drawImage(im, 0, 0, c.width, c.height);
        for (const [o, s] of [[0.9, 'rgba(255,250,235,.4)'], [0, 'rgba(20,14,8,.62)']]) {
          g.strokeStyle = s; g.lineWidth = 1.3;
          for (let y = 0; y < k.rows; y++) for (let x = 0; x < k.cols; x++) g.stroke(k.outline(x, y, pw, ph, x * pw + o, y * ph + o));
        }
      }; im.src = imageURL(p, 500);
    }
    const t = document.createElement('p');
    t.innerHTML = `<i>${p.title}</i><span>${done ? `Hung. Best time ${clock(Store.data.done[p.id].s)}` : w ? `${w.p.filter(a => a[3]).length} of ${w.p.length} placed` : p.year}</span>`;
    el.append(t); return el;
  }

  function route() {
    const [, view = '', a, b, c] = location.hash.split('/');
    let v = 'levels';
    if (view === 'play' && byId(a) && Store.isOpen(byId(a).level)) v = 'play';
    if (view === 'museum') v = 'museum';
    if (view === 'inside' && Inside.has(a) && Store.isDone(a)) v = 'inside';
    views.forEach(id => { $(id).hidden = id !== v; });
    document.body.dataset.view = v;
    document.querySelectorAll('[data-nav]').forEach(n => n.dataset.nav === (v === 'inside' ? 'museum' : v) ? n.setAttribute('aria-current', 'page') : n.removeAttribute('aria-current'));
    Puzzle.close(); Inside.close(); if (v !== 'museum') Museum.hide();
    refresh();
    if (v === 'levels') { levels(); scrollTo(0, 0); }
    if (v === 'play') Puzzle.open(byId(a));
    if (v === 'inside') Inside.open(byId(a));
    if (v === 'museum') {
      const n = Math.min(3, Math.max(1, +a || 1)); Museum.show(n, b, c === 'new');
      if (c === 'new') history.replaceState(null, '', `#/museum/${n}/${b}`);   // hang it only once
    }
  }

  const label = () => { $('sound').textContent = Store.data.sound ? 'Sound on' : 'Sound off'; $('sound').setAttribute('aria-pressed', Store.data.sound); };
  $('sound').onclick = () => { Store.data.sound = !Store.data.sound; Store.save(); label(); Sound.click(); Inside.sound(); };
  addEventListener('hashchange', route);
  return { refresh, start() { label(); route(); } };
})();
App.start();
