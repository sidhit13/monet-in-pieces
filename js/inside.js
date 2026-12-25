// Living paintings. Each pixel's sight line is traced through layers placed at real depths:
// sky and harbour far off, a flat sea running up to the viewer, and boats standing on it.
// Every layer takes its paint from where it sits in the picture, so from the starting point you see the painting itself.
const Inside = (() => {
  const $ = id => document.getElementById(id);
  const cv = $('sea');
  const data = {}, loading = {};
  let gl = null, U = {}, ready = null, own = null, textures = [], programs = {}, on = false, raf = 0, visit = 0, t0 = 0, last = 0, depth = 0, want = 0, yaw = 0, pitch = 0, wy = 0, wp = 0, scale = 1.5, slow = 0, sea = null, held = null, hx = 0, hy = 0, tx = 0, ty = 0, rest = 0;

  const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAG = `precision highp float;
uniform vec2 res; uniform float T, live, deep, zoom; uniform vec3 eye; uniform vec2 look;
uniform sampler2D plate, boats; uniform vec4 box[3], at[3]; uniform vec2 atlas;
const float ASP = 1400./1117., F = 1.3, HOR = .4387, FAR = 40.;
const vec3 SUN = vec3(.0959, .1132, .9889);

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.3)*.28 + noise(p*4.3+3.1)*.17; }
vec2 fold(vec2 u){ u = mix(vec2(.006), vec2(.994), u); u = abs(mod(u + 1., 2.) - 1.); return clamp(u, .006, .994); }
vec3 paint(vec2 u){ return texture2D(plate, fold(u)).rgb; }
vec2 toUV(vec3 X){ return vec2(X.x / X.z * F / ASP + .5, HOR - X.y / X.z * F); }

// Two copies of the paint slide and trade places, so strokes travel without ever smearing.
vec3 flow(vec2 u, vec2 v, float period, float ph){
  float a = fract(T/period + ph), b = fract(T/period + ph + .5);
  return mix(paint(u - v*(a-.5)*period), paint(u - v*(b-.5)*period), abs(a*2.-1.));
}

vec3 sky(vec2 u){
  float up = clamp((HOR - u.y) / HOR, 0., 1.);
  float sun = 1. - smoothstep(.03, .075, length((u - vec2(.601, .29)) * vec2(ASP, 1.)));
  float ships = (1. - smoothstep(.4, .47, u.x)) * smoothstep(.06, .2, u.y);
  vec2 v = vec2(.0065 * up, 0.) + vec2(.003, .002) * (vec2(noise(u*5. + T*.04), noise(u*5. + 9. - T*.05)) - .5);
  float smoke = ships * smoothstep(.36, .2, u.y) * smoothstep(.06, .16, u.x);
  v = mix(v, vec2(.0022, -.0042), ships) * mix(1., .25 + .75*smoke, ships);
  v *= (1. - sun) * live * smoothstep(HOR, HOR - .1, u.y);
  vec3 c = flow(u, v, 9., noise(u * 3.));
  float d = length((u - vec2(.601, .29)) * vec2(ASP, 1.));
  c += vec3(1., .36, .14) * live * (.16 * exp(-d*13.) + .05 * exp(-d*4.)) * (1. + .18*sin(T*.9) + .1*sin(T*2.3));
  return c;
}

vec3 water(vec3 X){
  vec2 u = toUV(X), w = X.xz;
  float near = clamp((u.y - HOR) / .5, 0., 1.);
  float swell = sin(w.y*2.1 + T*1.05 + sin(w.x*.9 + T*.3)*1.3), chop = noise(vec2(w.x*2.2 + T*.25, w.y*4.2 + T*.8)) - .5, fine = noise(vec2(w.x*6. - T*.4, w.y*12. + T*1.4)) - .5;
  float path = exp(-pow((u.x - .604) / .047, 2.)) * smoothstep(.5, .54, u.y);
  vec2 off = vec2(.012*chop + .004*fine + .0025*swell, .004*swell*near + .005*chop) * (.4 + .5*near) * (.2 + .8*smoothstep(15., 5., w.y));
  off.x += path * .012 * chop;
  vec2 v = vec2(.0008, .0032) * (.25 + near) * (1. - .9*path);
  float still = 1. - smoothstep(.02, .07, length((u - vec2(.445, .8)) * vec2(1., .8)));   // the boat's reflection stays under it
  vec3 c = flow(u + off*live, v * live * (1. - still), 7., noise(w * vec2(1.7, 3.)));
  float lift = live * near * (.055*swell + .13*chop + .1*fine);
  c *= 1. + lift;
  float ember = clamp((c.r - c.b) * 2.4, 0., 1.) * path;
  float glint = noise(vec2(w.x*7., w.y*13. + T*2.4)) + noise(vec2(w.x*11. + 4., w.y*23. - T*1.7)) - 1.;
  c += live * ember * vec3(.55, .2, .05) * glint;
  c += live * path * vec3(.42, .15, .05) * smoothstep(.34, .8, glint) * .8;
  // The waves are small mirrors: they pick up the sky, and the sun where they tilt to it.
  vec2 q1 = vec2(w.x*5.1 + T*.35, w.y*9. + T*.9), q2 = vec2(w.x*15. - T*.8 + 2.*sin(w.y*1.7), w.y*27. + T*1.9); float a0 = noise(q1), b0 = noise(q2);
  vec2 sl = vec2(noise(q1 + vec2(.35, 0.)) - a0, noise(q1 + vec2(0., .35)) - a0) * .85 + vec2(noise(q2 + vec2(.4, 0.)) - b0, noise(q2 + vec2(0., .4)) - b0) * .95 / (1. + w.y*.16);
  vec3 V = normalize(X - eye), N = normalize(vec3(-sl.x*.5, 1., -sl.y*.8)), R = reflect(V, N); R.y = abs(R.y);
  float sp = max(dot(R, SUN), 0.), fres = .05 + .6 * pow(1. - clamp(dot(-V, N), 0., 1.), 3.);
  c = mix(c, mix(vec3(.50, .55, .63), vec3(.78, .60, .55), pow(sp, 5.)), live * fres * .5 * still);
  c += live * vec3(1., .42, .18) * (.75*pow(sp, 420.) + .34*pow(sp, 70.) + .09*pow(sp, 9.)) * (.8 + .2*sin(T*.4));
  return c;
}

vec4 card(int i, vec4 bx, vec4 rc, vec3 ro, vec3 rd, float base, float phase, float rock){
  float z = F / (base - HOR), s = (z - ro.z) / rd.z; if (s <= 0.) return vec4(0.);
  vec2 u = toUV(ro + rd*s), c = vec2((bx.x + bx.z) * .5, base), q = (u - c) * vec2(ASP, 1.);
  float a = live * rock * (.028*sin(T*.85 + phase) + .012*sin(T*1.7 + phase*2.));
  q = mat2(cos(a), -sin(a), sin(a), cos(a)) * q;
  q.y -= live * rock * .0035 * sin(T*1.05 + phase + 1.);
  if (i == 0) { float up = max(0., -q.y - .062); q.x -= live * up * .24 * sin(T*1.5) * step(q.x, .0); }   // the oarsman sculls
  q.x -= live * rock * .0035 * sin(T*.21 + phase);
  u = q / vec2(ASP, 1.) + c;
  vec2 k = (u - bx.xy) / (bx.zw - bx.xy); if (k.x <= 0. || k.y <= 0. || k.x >= 1. || k.y >= 1.) return vec4(0.);
  vec4 c4 = texture2D(boats, (rc.xy + k * rc.zw) / atlas);
  float br = noise(vec2(u.x*110. + u.y*130., u.y*330.)) + .5*noise(u*vec2(420., 700.));
  c4.rgb += deep * vec3(.045, .055, .075) * smoothstep(.5, 1.3, br + 1.6*(.02 - q.y - .05));     // dry-brushed light along the top
  return c4;
}
vec3 haze(vec3 c, vec3 ro, vec3 rd, float z, float amt, float sp){
  vec3 X = ro + rd * ((z - ro.z) / rd.z); float y = X.y + 1.;
  float n = fbm(vec2(X.x*.42 + T*sp, y*1.5 + T*.03)) ;
  float m = smoothstep(.42, .8, n) * smoothstep(-.1, .25, y) * smoothstep(z*.24, z*.06, y);
  vec3 col = mix(vec3(.62, .65, .73), vec3(.86, .64, .55), clamp(exp(-pow(X.x/z*F/ASP - .1, 2.)*16.)*.6, 0., 1.));
  return mix(c, col, m * amt * live);
}

void main(){
  vec2 s = gl_FragCoord.xy / res; float A = res.x / res.y;
  vec2 half_ = A > ASP ? vec2(ASP, ASP/A) : vec2(A, 1.);
  vec3 rd = vec3((s.x - .5) * half_.x / zoom, (s.y - .5) * half_.y / zoom + HOR - .5, F);
  float cp = cos(look.y), sp = sin(look.y), cy = cos(look.x), sy = sin(look.x);
  rd.yz = vec2(rd.y*cp + rd.z*sp, rd.z*cp - rd.y*sp); rd.xz = vec2(rd.x*cy + rd.z*sy, rd.z*cy - rd.x*sy);

  vec3 X = eye + rd * ((FAR - eye.z) / rd.z), c; vec2 side;
  float hit = rd.y < 0. ? (-1. - eye.y) / rd.y : 1e5; vec3 W = eye + rd * hit;
  side = toUV(X);
  if (hit < 9e4 && W.z < FAR) { side = toUV(W); c = water(W); c = mix(c, sky(toUV(X)), smoothstep(FAR*.45, FAR, W.z)); }
  else { c = sky(toUV(X)); }

  // The dark breakwater on the right stands nearer than the harbour behind it.
  { float z = F / (.54 - HOR); vec2 u = toUV(eye + rd * ((z - eye.z) / rd.z));
    float m = smoothstep(.56, .7, u.x) * smoothstep(.448, .48, u.y) * (1. - smoothstep(.535, .548, u.y + .006*live*(noise(vec2(u.x*60., T*.8)) - .5)));
    c = mix(c, paint(u), m * smoothstep(0., .3, deep)); }
  // Past the edges of the canvas there is only mist.
  float beyond = smoothstep(.43, .56, abs(side.x - .5));
  c = mix(c, mix(vec3(.50, .55, .62), vec3(.60, .54, .55), clamp((HOR - side.y)*2.5, 0., 1.)) * (.92 + .16*fbm(side*vec2(5., 14.) + T*.03)), beyond * deep * .93);
  c = haze(c, eye, rd, 14., .5, .05);
  vec4 b = card(2, box[2], at[2], eye, rd, .5855, 2.1, .5); c = mix(c, b.rgb, b.a);
  c = haze(c, eye, rd, 7.5, .3, .07);
  b = card(1, box[1], at[1], eye, rd, .6535, 4.4, .8); c = mix(c, b.rgb, b.a);
  c = haze(c, eye, rd, 5., .17, .09);
  b = card(0, box[0], at[0], eye, rd, .7717, 0., 1.); c = mix(c, b.rgb, b.a);

  // Morning air, lit from behind.
  vec2 sd = vec2(rd.x / rd.z * F / ASP - .101, HOR - .29 - rd.y / rd.z * F); float sdl = length(sd * vec2(ASP, 1.));
  c += live * deep * vec3(1., .50, .27) * (.20 * exp(-sdl*2.6) + .22 * exp(-sdl*9.)) * (.9 + .12*sin(T*.3)) * (1. - .55*b.a);
  c = mix(c, 1. - exp(-c*1.55 - c*c*.9), live * .4);
  // A trace of brushwork, only to hide where the photograph runs out of detail.
  float br = noise(side * vec2(90., 420.) + 3.*noise(side*30.)) + .6*noise(side * vec2(260., 800.)) - .8;
  c *= 1. + deep * .03 * br;
  gl_FragColor = vec4(c, 1.);
}`;

  function scene(id, d) { data[id] = d; }
  function load(id) {
    if (data[id]) return Promise.resolve(data[id]);
    return loading[id] = loading[id] || new Promise((ok, no) => {
      const s = document.createElement('script'); s.src = `js/scenes/${id}.js`;
      s.onload = () => data[id] ? ok(data[id]) : no(new Error('empty scene')); s.onerror = () => { delete loading[id]; s.remove(); no(new Error('scene missing')); };
      document.head.append(s);
    });
  }
  const picture = src => new Promise((ok, no) => { const i = new Image(); i.onload = () => ok(i); i.onerror = no; i.src = src; });

  async function prepare(id) {
    const d = await load(id), first = !!d.cards;                     // Impression, Sunrise has a shader of its own
    const files = first ? [d.plate, d.boats] : [d.plate, ...d.maps, ...(d.sprite ? [d.sprite] : [])], pics = await Promise.all(files.map(picture));
    gl = gl || cv.getContext('webgl', { antialias: false, alpha: false });
    if (!gl) throw new Error('no webgl');
    const pr = program(first ? FRAG : SCENE_SHADER);
    gl.useProgram(pr); U = {};
    for (let i = gl.getProgramParameter(pr, gl.ACTIVE_UNIFORMS) - 1; i >= 0; i--) { const n = gl.getActiveUniform(pr, i).name; U[n.replace('[0]', '')] = gl.getUniformLocation(pr, n); }
    textures.forEach(t => gl.deleteTexture(t));
    const names = first ? ['plate', 'boats'] : ['plate', 'mapA', 'mapB', 'sprite', 'soft'];
    textures = names.map((n, i) => {
      const t = gl.createTexture(); gl.activeTexture(gl.TEXTURE0 + i); gl.bindTexture(gl.TEXTURE_2D, t);
      if (n === 'soft') {                                             // square and shrinkable, so any amount of blur is one lookup
        const q = document.createElement('canvas'); q.width = q.height = 512; q.getContext('2d').drawImage(pics[0], 0, 0, 512, 512);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, q); gl.generateMipmap(gl.TEXTURE_2D);
      } else if (pics[i]) gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, pics[i]);
      else gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, 1, 1, 0, gl.RGBA, gl.UNSIGNED_BYTE, new Uint8Array(4));
      for (const [k, v] of [[gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE], [gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE], [gl.TEXTURE_MIN_FILTER, n === 'soft' ? gl.LINEAR_MIPMAP_LINEAR : gl.LINEAR], [gl.TEXTURE_MAG_FILTER, gl.LINEAR]]) gl.texParameteri(gl.TEXTURE_2D, k, v);
      gl.uniform1i(U[n], i); return t;
    });
    if (first) {
      gl.uniform2f(U.atlas, ...d.atlas);
      gl.uniform4fv(U.box, d.cards.flatMap(c => [c.box[0] / 1400, c.box[1] / 1117, c.box[2] / 1400, c.box[3] / 1117]));
      gl.uniform4fv(U.at, d.cards.flatMap(c => c.at));
    } else {
      const p = d.p, six = f => Array.from({ length: 6 }, (_, i) => p.bobs[i] ? f(p.bobs[i]) : [0, 0, 0, 0]).flat();
      for (const n of ['hor', 'asp', 'wmax', 'crowd', 'light', 'gate']) gl.uniform1f(U[n], p[n]);
      for (const n of ['wind', 'cloud', 'part']) gl.uniform2fv(U[n], p[n]);
      gl.uniform2fv(U.air, p.sun.air);
      for (const [n, v] of [['sunL', p.sun.at], ['sunC', p.sun.colour], ['waterP', p.water], ['rise', p.rise], ['top', p.top], ['foot', p.foot]]) gl.uniform3fv(U[n], v);
      for (const [n, v] of [['lit', p.sun.lit], ['clothP', p.cloth], ['haze', p.haze], ['plume', p.plume], ['glowC', p.glow.slice(2)], ['bobA', six(b => b.slice(0, 4))], ['bobB', six(b => b.slice(4))]]) gl.uniform4fv(U[n], v);
      gl.uniform2fv(U.glowAt, p.glow.slice(0, 2));
      const q = d.spin; gl.uniform4f(U.spin, q ? q.at[0] : 0, q ? q.at[1] : 0, q ? q.half : 1, q ? q.squash : 1); gl.uniform4f(U.spin2, q ? q.speed : 0, 0, 0, 0);
    }
    own = first ? null : d.p; ready = id;
  }
  function program(frag) {
    if (programs[frag.length]) return programs[frag.length];
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, frag]]) {
      const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s);
      if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(s) || 'shader failed');
      gl.attachShader(pr, s);
    }
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(pr) || 'link failed');
    gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    return programs[frag.length] = pr;
  }

  async function open(p) {
    const mine = ++visit; on = true; $('iMsg').textContent = '';
    $('iOut').href = `#/museum/${levelOf(p).room}/${p.id}`;
    $('iHint').textContent = matchMedia('(pointer: coarse)').matches ? 'Drag to look around. Use the buttons to move.' : 'Move the mouse to lean, drag to turn, scroll to go deeper.';
    $('iHint').classList.remove('gone');
    depth = 0; want = calm() ? 0 : 0.5; yaw = pitch = wy = wp = hx = hy = tx = ty = 0; scale = Math.min(1.5, window.devicePixelRatio || 1); slow = 0;
    try { if (ready !== p.id) { $('iMsg').textContent = 'Opening the painting…'; await prepare(p.id); } }
    catch (e) { console.error(e); if (mine === visit) $('iMsg').textContent = e.message === 'no webgl' ? 'This browser can’t show moving paintings, because WebGL is switched off or missing.' : 'The scene didn’t load. Check that the js/scenes folder is still beside the game, then reload the page.'; return; }
    if (mine !== visit) return;
    $('iMsg').textContent = ''; t0 = last = performance.now(); buttons(); sound(); wake(7000);
    cancelAnimationFrame(raf); frame(t0);
    setTimeout(() => { if (mine === visit) $('iHint').classList.add('gone'); }, 7000);
  }
  function close() { on = false; clearTimeout(rest); document.body.classList.remove('quiet'); if (document.fullscreenElement) document.exitFullscreen(); visit++; cancelAnimationFrame(raf); held = null; sound(); }

  function frame(now) {
    if (!on) return;
    const dt = Math.min(0.1, (now - last) / 1000), age = (now - t0) / 1000; last = now;
    // Drop resolution if the graphics chip can't keep up.
    slow = dt > 0.045 ? slow + 1 : Math.max(0, slow - 1); if (slow > 45 && scale > 0.6) { scale *= 0.8; slow = 0; }
    const ease = k => 1 - Math.exp(-dt * k);
    depth += (want - depth) * ease(age < 6 ? 0.75 * ramp(age / 2) : 2.2); yaw += (wy - yaw) * ease(5); pitch += (wp - pitch) * ease(5); hx += (tx - hx) * ease(2.6); hy += (ty - hy) * ease(2.6);
    const q = own ? Math.min(scale, Math.max(0.8, Math.sqrt(1.2e6 / (cv.clientWidth * cv.clientHeight)))) : scale;   // the deeper scenes cost more per dot
    const w = Math.round(cv.clientWidth * q), h = Math.round(cv.clientHeight * q);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    draw(w, h, age, calm() ? 0.45 * ramp(age / 3) : ramp(age / 3), depth, yaw, pitch, calm() ? 0 : 1, hx, hy);
    raf = requestAnimationFrame(frame);
  }
  const ramp = v => { v = Math.min(1, Math.max(0, v)); return v * v * (3 - 2 * v); };
  // Wide windows see only a band of an upright painting, so the view opens out as you step in.
  function lensFor(A) { return own ? Math.max(0.6, Math.min(1.14, Math.min(1, own.asp / A) / 0.74)) : 1.14; }
  function draw(w, h, age, live, depth, yaw, pitch, sway, hx = 0, hy = 0) {
    const k = ramp(Math.min(1, depth * 2.5)), A = w / h; sway *= k;
    gl.viewport(0, 0, w, h);
    gl.uniform2f(U.res, w, h); gl.uniform1f(U.T, age); gl.uniform1f(U.live, live); gl.uniform1f(U.deep, k); gl.uniform1f(U.zoom, 1 + (lensFor(A) - 1) * k);
    const mx = hx * (own ? 0.22 * own.side : 0.3) * k, my = -hy * 0.07 * k;                     // leaning shifts near things more than far ones
    const ex = mx / (own ? 0.8 : 1) + yaw * (own ? 1.15 * own.side : 2.6) * k + 0.05 * sway * Math.sin(age * 0.23), bob = 0.014 * sway * Math.sin(age * 0.7);
    if (own) { const z = own.go * depth; gl.uniform3f(U.eye, ex * 0.8, z * (own.hor - 0.5) / 1.3 - own.drop * ramp(depth) + bob * 0.6 + pitch * 0.5 * k + my, z); }
    else gl.uniform3f(U.eye, ex, -0.42 * ramp(depth) + bob + my, 1.7 * depth);
    gl.uniform2f(U.look, yaw * (0.35 + 0.65 * k) - mx * 0.16, (pitch + (own ? own.look * k * Math.max(0, 1 - own.asp / A) : 0)) * (0.35 + 0.65 * k) + 0.004 * sway * Math.sin(age * 0.55));
    gl.drawArrays(gl.TRIANGLES, 0, 3);
  }

  // The place's own air: water, wind, steam or street, all made from filtered noise that swells and fades.
  function sound() {
    if (sea) { const s = sea; sea = null; s.g.gain.setTargetAtTime(0, s.c.currentTime, 0.3); setTimeout(() => s.stop(), 1500); }
    const c = on && ready && Sound.ready(); if (!c) return;
    const n = c.sampleRate * 4, b = c.createBuffer(1, n, c.sampleRate), d = b.getChannelData(0); let v = 0;
    for (let i = 0; i < n; i++) { v = v * 0.97 + (Math.random() * 2 - 1) * 0.03; d[i] = v * 5 * Math.min(1, i / 4000, (n - i) / 4000); }
    const s = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain(), l = c.createOscillator(), a = c.createGain(), f2 = c.createGain();
    s.buffer = b; s.loop = true; f.type = 'lowpass'; g.gain.value = 0;
    const [hz, vol, pace, swing] = { sea: [620, 0.13, 0.17, 260], pond: [420, 0.05, 0.11, 160], wind: [380, 0.1, 0.09, 240], steam: [1500, 0.07, 0.6, 900], street: [520, 0.09, 0.3, 90] }[own ? own.sound : 'sea'];
    f.frequency.value = hz; g.gain.setTargetAtTime(vol, c.currentTime, 1.5);
    l.frequency.value = pace; a.gain.value = vol * 0.4; f2.gain.value = swing; l.connect(a).connect(g.gain); l.connect(f2).connect(f.frequency);
    s.connect(f).connect(g).connect(c.destination); s.start(); l.start();
    sea = { c, g, stop() { s.stop(); l.stop(); g.disconnect(); } };
  }

  const lim = (v, m) => Math.max(-m, Math.min(m, v));
  // How far you can turn before the canvas runs out, with a little mist beyond; tall screens see less at once, so can turn further.
  function reach(up) {
    const A = cv.clientWidth / cv.clientHeight, a = own ? own.asp : 1400 / 1117, z = lensFor(A), seen = up ? Math.min(1, a / A) : Math.min(a, A), all = up ? 1 : a;
    return Math.max(up ? 0.05 : 0.09, Math.min(up ? 0.2 : 0.34, (own ? 0.045 : 0.075) + Math.atan(all / 2.6) - Math.atan(seen / 2.6 / z)));
  }
  function buttons() { $('iIn').disabled = want >= 0.99; $('iBack').disabled = want <= 0.01; }
  function move(d) { want = Math.max(0, Math.min(1, want + d)); buttons(); }
  function turn(x, y) { wy = lim(wy + x, reach()); wp = lim(wp + y, own ? reach(true) : 0.11); }
  $('iIn').onclick = () => move(0.25); $('iBack').onclick = () => move(-0.25);
  cv.addEventListener('pointerdown', e => { wake(); held = { x: e.clientX, y: e.clientY, id: e.pointerId }; cv.classList.add('held', 'ptr'); try { cv.setPointerCapture(e.pointerId); } catch (_) { /* pointer already gone */ } });
  // The bars slip away while you look, and come back near the edges, on a tap or on any key.
  function wake(ms = 2600) { document.body.classList.remove('quiet'); clearTimeout(rest); if (on) rest = setTimeout(() => { if (on && !document.querySelector('#bar :focus-visible,.walk :focus-visible,#bar:hover,.walk:hover')) document.body.classList.add('quiet'); else if (on) wake(); }, ms); }
  addEventListener('focusin', () => on && wake());
  addEventListener('pointermove', e => { if (!on || e.pointerType === 'touch') return; if (e.clientY < 80 || e.clientY > innerHeight - 130) wake(); if (!held && !calm()) { tx = e.clientX / innerWidth * 2 - 1; ty = e.clientY / innerHeight * 2 - 1; } });
  $('iFull').hidden = !document.fullscreenEnabled;
  $('iFull').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen().catch(() => { $('iFull').hidden = true; });
  document.addEventListener('fullscreenchange', () => { $('iFull').textContent = document.fullscreenElement ? 'Leave full screen' : 'Full screen'; });
  cv.addEventListener('pointermove', e => { if (!held || e.pointerId !== held.id) return; turn(-(e.clientX - held.x) / cv.clientWidth * 0.7, (e.clientY - held.y) / cv.clientHeight * 0.35); held.x = e.clientX; held.y = e.clientY; });
  const drop = () => { held = null; cv.classList.remove('held'); };
  cv.addEventListener('pointerup', drop); cv.addEventListener('pointercancel', drop);
  cv.addEventListener('wheel', e => { e.preventDefault(); move(-e.deltaY / 1600); }, { passive: false });
  addEventListener('keydown', e => {
    if (!on) return; wake(); cv.classList.remove('ptr');
    if (e.key === 'Escape') { location.hash = $('iOut').getAttribute('href'); return; }
    const k = { ArrowLeft: () => turn(-0.05, 0), ArrowRight: () => turn(0.05, 0), ArrowUp: () => move(0.08), ArrowDown: () => move(-0.08) }[e.key];
    if (k) { e.preventDefault(); k(); }
  });

  return { has: id => !!byId(id), load, scene, open, close, sound, // One still at a chosen moment, for checking scenes by eye.
    async still(id, w, h, o) { if (ready !== id) await prepare(id); cv.width = w; cv.height = h; draw(w, h, o.T, o.live, o.depth, o.yaw || 0, o.pitch || 0, 0, o.hx, o.hy); return cv; },
    get state() { return { depth, want, yaw, scale, ready, on }; } };
})();
