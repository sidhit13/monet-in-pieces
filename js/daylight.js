// Sun through a gallery window, falling across the home page and the paintings on it.
// The sun rises on the left, passes overhead and sets on the right, once every DAY seconds.
// The light is a see-through layer on top of the page: it shades what the sun misses and warms what it reaches.
const Daylight = (() => {
  const DAY = 80;
  const VERT = 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}';
  const FRAG = `precision highp float;
uniform vec2 res; uniform float T, day; uniform vec2 sun;            // sun: where the light comes from, in page heights
float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }

// Leaves outside the window: one pointed oval in each cell of a loose grid, thinning out away from the branches.
float leaves(vec2 p, float soft){
  float dark = 0.; vec2 c = floor(p);
  for (int j = -1; j <= 1; j++) for (int i = -1; i <= 1; i++) {
    vec2 g = c + vec2(float(i), float(j)); float h = hash(g), k = hash(g + 17.3);
    if (noise(g * .33 + 3.) < .5) continue;
    vec2 o = p - g - .5 - .55 * vec2(h - .5, k - .5); float a = 6.283 * hash(g + 5.1) + .22 * sin(T * (.6 + .5*h) + k * 9.), s = sin(a), z = cos(a);
    o = vec2(o.x*z + o.y*s, o.y*z - o.x*s); float len = .42 + .22*k, wide = .19 * (1. - pow(min(abs(o.x) / len, 1.), 2.));
    dark = max(dark, smoothstep(soft, -soft, abs(o.y) - wide) * smoothstep(soft, -soft, abs(o.x) - len));
  }
  return dark;
}
float pane(float q, float at, float wide, float soft){ return smoothstep(wide + soft, wide - soft, abs(q - at)); }

void main(){
  float A = res.x / res.y; vec2 p = vec2(gl_FragCoord.x / res.y, 1. - gl_FragCoord.y / res.y), d = p - sun, m = normalize(vec2(A*.5, .5) - sun);
  float r = length(d), q = atan(m.x*d.y - m.y*d.x, dot(m, d));                    // angle away from the middle of the page
  float soft = .004 + .011 * r;                                                   // edges blur the further the light has come
  float glass = max(max(pane(q, -.25, .055, soft), pane(q, .0, .078, soft)), pane(q, .25, .05, soft));
  float bar = abs(fract(log(r * (1. + .45*q)) * 3.1 + .2) - .5), bars = 1. - .8 * smoothstep(.052 + soft*2.2, .052 - soft*1.2, bar);
  vec2 wind = .035 * vec2(sin(T*.43 + p.y*2.), sin(T*.31 + p.x*1.7)) * (.6 + .6*noise(vec2(T*.25, 1.)));
  vec2 lp = p + sun * vec2(-.22, .22) + wind; float ls = .05 + .07*r;
  float leaf = max(leaves(lp*7.5, ls*1.6), .75 * leaves(lp*mat2(.8, .6, -.6, .8)*5. + 9.3 + wind, ls*2.2));
  float up = smoothstep(0., .08, day) * (1. - smoothstep(.92, 1., day)), breath = .92 + .08*noise(vec2(T*.2, 8.));
  float light = up * breath * glass * bars * (1. - .72*leaf);
  float glow = up * (exp(-pow(q / .34, 2.)) * .5);                                // light bounced back off the wall

  float low = pow(abs(day - .5) * 2., 1.6); vec3 gold = mix(vec3(1., .975, .87), mix(vec3(1., .90, .60), vec3(1., .86, .47), smoothstep(.4, .6, day)), low);
  gold = mix(vec3(1., .80, .42), gold, smoothstep(.0, .75, light));                // the edges of sunlight are its most golden part
  float shade = (.15 + .02*low) * (1. - light) * (1. - .45*glow) * mix(.6, 1., up), warm = (.24 + .07*low) * light;
  vec4 c = vec4(vec3(.47, .31, .13) * shade, shade); c = vec4(gold * warm, warm) + c * (1. - warm);

  // Dust, seen only where the light is.
  if (light > .02) for (int i = 0; i < 3; i++) {
    float f = float(i), n = 9. + f*5.; vec2 g = p*n + vec2(T*(.05 + .02*f) + f*4.1, -T*(.035 + .012*f)) + .3*sin(T*.21 + p.yx*4. + f), id = floor(g); float h = hash(id + f*31.);
    vec2 o = fract(g) - .5 - .5*(vec2(h, hash(id + 7.7)) - .5); float mote = step(.72, h) * smoothstep(.035 + .02*h, .0, length(o)) * light * (.5 + .5*sin(T*(.7 + h) + h*40.));
    c = mix(c, vec4(1., .99, .93, 1.), mote * .85);
  }
  gl_FragColor = c;
}`;
  const cv = document.createElement('canvas'); cv.className = 'daylight'; cv.setAttribute('aria-hidden', 'true');
  let gl = null, U = null, broken = false, wall = null, raf = 0, last = 0, cast = 0, t = 0, held = null;

  function start() {
    if (gl || broken) return;
    gl = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, antialias: false });
    if (!gl) { broken = true; return; }                                          // without WebGL the wall is simply cream
    const pr = gl.createProgram();
    for (const [type, src] of [[gl.VERTEX_SHADER, VERT], [gl.FRAGMENT_SHADER, FRAG]]) { const s = gl.createShader(type); gl.shaderSource(s, src); gl.compileShader(s); gl.attachShader(pr, s); if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) console.error(gl.getShaderInfoLog(s)); }
    gl.bindAttribLocation(pr, 0, 'p'); gl.linkProgram(pr); if (!gl.getProgramParameter(pr, gl.LINK_STATUS)) { broken = true; return; }
    gl.useProgram(pr); gl.bindBuffer(gl.ARRAY_BUFFER, gl.createBuffer()); gl.bufferData(gl.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0); gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);
    U = {}; for (const n of ['res', 'T', 'day', 'sun']) U[n] = gl.getUniformLocation(pr, n);
  }
  function paint(d, time) {
    if (broken || !cv.clientWidth) return;
    const k = Math.min(1, Math.sqrt(6e5 / (cv.clientWidth * cv.clientHeight))), w = Math.round(cv.clientWidth * k), h = Math.round(cv.clientHeight * k);
    if (cv.width !== w || cv.height !== h) { cv.width = w; cv.height = h; }
    gl.viewport(0, 0, w, h); gl.uniform2f(U.res, w, h); gl.uniform1f(U.T, time); gl.uniform1f(U.day, d);
    gl.uniform2f(U.sun, (-0.3 + 1.6 * d) * w / h, 0.12 - 0.72 * Math.sin(Math.PI * d)); gl.drawArrays(gl.TRIANGLES, 0, 3);
  }
  // The pictures throw their shadows away from the sun: long and sideways when it is low, short and down at midday.
  function shadows(d) { wall.style.setProperty('--sx', `${((0.5 - d) * 34).toFixed(1)}px`); wall.style.setProperty('--sy', `${(7 + 9 * Math.sin(Math.PI * d)).toFixed(1)}px`); }
  function still(d) { cancelAnimationFrame(raf); held = d; paint(d, d * DAY); shadows(d); }
  function tick(now) {
    raf = requestAnimationFrame(tick); if (now - last < 30) return;
    t += Math.min(0.1, (now - last) / 1000); last = now; const d = t / DAY % 1; paint(d, t);
    if (now - cast > 200) { cast = now; shadows(d); }
  }
  addEventListener('resize', () => { if (held !== null && cv.isConnected) still(held); });
  return {
    show(root) { wall = root; root.append(cv); cancelAnimationFrame(raf); start(); if (calm()) still(0.2); else { held = null; last = performance.now() - 40; t = t || DAY * 0.09; tick(last + 40); } },
    hide() { cancelAnimationFrame(raf); held = null; },
    at: still                                                                    // hold one moment, for checking by eye
  };
})();
