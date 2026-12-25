// The shared scene shader. Each painting supplies a depth map and maps of what moves (see tools/build_scenes.py):
//   mapA: nearness, water, sway      mapB: sky, smoke, cloth or crowd
// A sight line is walked forward until it meets the depth map; the paint found there is then set moving.
const SCENE_SHADER = `precision highp float;
uniform vec2 res; uniform float T, live, deep, zoom; uniform vec3 eye; uniform vec2 look;
uniform sampler2D plate, mapA, mapB, sprite, soft;            // soft: the painting blurred to many sizes
uniform vec3 sunL, sunC; uniform vec4 lit; uniform vec2 air;    // sun direction and colour; direct, shadow, beams, reflection; cloud, dapple
uniform float hor, asp, wmax, crowd, light, gate; uniform vec3 waterP, rise, top, foot; uniform vec2 wind, cloud, part; uniform vec4 clothP, haze, plume, spin, spin2; uniform vec4 glowC; uniform vec2 glowAt; uniform vec4 bobA[6], bobB[6];
const float F = 1.3;

float hash(vec2 p){ p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
float noise(vec2 p){ vec2 i = floor(p), f = fract(p); f = f*f*(3.-2.*f);
  return mix(mix(hash(i), hash(i+vec2(1,0)), f.x), mix(hash(i+vec2(0,1)), hash(i+vec2(1,1)), f.x), f.y); }
float fbm(vec2 p){ return noise(p)*.55 + noise(p*2.1+7.3)*.28 + noise(p*4.3+3.1)*.17; }
vec2 fold(vec2 u){ u = mix(vec2(.006), vec2(.994), u); u = abs(mod(u + 1., 2.) - 1.); return clamp(u, .006, .994); }
vec3 paint(vec2 u){ return texture2D(plate, fold(u)).rgb; }
vec2 toUV(vec3 X){ return vec2(X.x / X.z * F / asp + .5, hor - X.y / X.z * F); }
vec2 hold(vec2 u){ return clamp(u, .006, .994); }
float near(vec2 u){ return max(.02, texture2D(mapA, hold(u)).r * wmax); }
// Two copies of the paint slide and trade places, so strokes travel without ever smearing.
vec3 flow(vec2 u, vec2 v, float period, float ph){
  float a = fract(T/period + ph), b = fract(T/period + ph + .5);
  return mix(paint(u - v*(a-.5)*period), paint(u - v*(b-.5)*period), abs(a*2.-1.));
}

vec3 blurred(vec2 u, float k){ return texture2D(soft, fold(u), k).rgb; }

// How much sun reaches a point: walk from it toward the sun and see whether the scene gets in the way.
float sunlight(vec3 P, float jitter){
  float dark = 0., len = P.z * .9;
  for (int i = 0; i < 12; i++) {
    float t = (float(i) + .4 + jitter) / 12.; vec3 Q = P + sunL * len * t * t; if (Q.z < .35) break;
    vec2 q = toUV(Q); if (q.y < 0. || q.x < -.05 || q.x > 1.05) break;
    float over = near(q) * Q.z - 1.; dark = max(dark, smoothstep(.05, .16, over) * (1. - smoothstep(.9, 1.6, over)) * (1. - t*.75));
  }
  return 1. - dark;
}

void main(){
  vec2 s = gl_FragCoord.xy / res; float A = res.x / res.y;
  vec2 span = A > asp ? vec2(asp, asp/A) : vec2(A, 1.);
  vec3 rd = vec3((s.x - .5) * span.x / zoom, (s.y - .5) * span.y / zoom + hor - .5, F);
  float cp = cos(look.y), sp = sin(look.y), cy = cos(look.x), sy = sin(look.x);
  rd.yz = vec2(rd.y*cp + rd.z*sp, rd.z*cp - rd.y*sp); rd.xz = vec2(rd.x*cy + rd.z*sy, rd.z*cy - rd.x*sy);

  // Walk the sight line from near to far, then close in on where it meets the picture.
  float w0 = min(wmax * 1.12, 1. / (eye.z + .3)), wa = w0, wb = w0; vec2 u;
  for (int i = 0; i < 28; i++) {
    wb = mix(w0, .02, float(i) / 27.); u = toUV(eye + rd * ((1./wb - eye.z) / rd.z));
    if (near(u) >= wb) break; wa = wb;
  }
  for (int i = 0; i < 6; i++) { float m = (wa + wb) * .5; u = toUV(eye + rd * ((1./m - eye.z) / rd.z)); if (near(u) >= m) wb = m; else wa = m; }
  float w = wb; vec3 X = eye + rd * ((1./w - eye.z) / rd.z); u = toUV(X);
  vec2 u0 = u; vec4 a = texture2D(mapA, hold(u)), b = texture2D(mapB, hold(u));
  float rel = w / wmax, water = a.g, sway = a.b, sky = b.r, smoke = b.g, cloth = b.b;
  vec2 off = vec2(0.), v = vec2(0.); float shade = 0.;

  // Rocking boats, bobbing birds, drifting lily pads.
  for (int i = 0; i < 6; i++) {
    vec4 q = bobA[i], r = bobB[i]; if (q.z <= 0.) continue;
    vec2 e = (u - q.xy) * vec2(asp, 1.); float k = 1. - smoothstep(.65, 1.35, length((u - q.xy) / q.zw)); if (k <= 0.) continue;
    if (gate > 0.) k *= smoothstep(.02, .3, 1. - max(.025, (u.y - hor) / F) / w);   // only what stands up out of the water rocks
    float g = r.x * (.7*sin(T*r.z*1.05 + r.w) + .3*sin(T*r.z*2.3 + r.w*2.)); e.y -= q.w * .6;
    vec2 m = vec2(-e.y, e.x) * g; m.y += r.y * sin(T*r.z*1.3 + r.w + 1.); m.x += r.y * .8 * sin(T*r.z*.37 + r.w);
    off += k * m / vec2(asp, 1.); water *= 1. - k*.6;
  }
  // Water: ripples sized in the scene, so they shrink with distance.
  float zz = 1./w, ch = noise(vec2(X.x*2.2 + T*.25*waterP.y, zz*4.2 + T*.8*waterP.y)) - .5, fn = noise(vec2(X.x*6. - T*.4*waterP.y, zz*12. + T*1.4*waterP.y)) - .5;
  float swell = sin(zz*2.1 + T*1.05*waterP.y + sin(X.x*.9 + T*.3)*1.3), calmFar = .2 + .8*smoothstep(15., 5., zz);
  off += water * waterP.x * calmFar * (.4 + .5*rel) * vec2(.012*ch + .004*fn + .0025*swell, .004*swell*rel + .005*ch);
  v += water * waterP.x * vec2(.0008, .003) * (.25 + rel);
  shade += water * waterP.x * (.25 + .75*rel) * (.045*swell + .11*ch + .09*fn);
  // Wind through grass, flowers and leaves: broad gusts, with a quick flutter on top.
  float gust = noise(vec2(u.x*3.2 - T*.55*wind.x, u.y*2.2 + T*.07)), gust2 = noise(vec2(u.x*9. - T*1.1*wind.x, u.y*7. + 4.));
  float flut = sin(u.x*61. + u.y*37. - T*3.1 + 7.*noise(u*17.));
  off.x -= sway * wind.x * wind.y * (.35 + .75*rel) * (.013*(gust - .4) + .006*(gust2 - .5) + .0016*flut*(.3 + gust));
  off.y += sway * wind.y * (.35 + .75*rel) * (.003*(gust2 - .5) + .0009*flut);
  shade += sway * wind.y * .09 * (gust - .45);
  // Clouds slide; smoke climbs and curls.
  v += sky * (cloud * (.55 + .9*clamp((hor - u.y)/max(hor, .3), 0., 1.)) + .002*(vec2(noise(u*5. + T*.04), noise(u*5. + 9. - T*.05)) - .5));
  vec2 curl = vec2(fbm(u*6. + vec2(T*.05, T*.16)), fbm(u*6. + vec2(5. - T*.06, T*.14))) - .5;
  v += smoke * (rise.xy + curl*.012); off += smoke * rise.z * curl * .026; shade += smoke * .22 * (fbm(u*5. + vec2(0., T*.13)) - .48);
  // Cloth ripples along its length; a crowd shuffles, each figure its own way.
  if (crowd > 0.) {
    vec2 id = floor(u * vec2(46., 24.)); float h = noise(u*vec2(30., 15.) + 3.);
    v.x += cloth * crowd * .0062 * (h - .5) * 2.; off.y += cloth * crowd * .0011 * abs(sin(T*3.4 + h*40.)); off.x += cloth * crowd * .001 * sin(T*1.7 + h*40.);
  } else {
    float p = dot(u, clothP.yz) * 1.6 - T*clothP.w, slow = .6 + .8*noise(vec2(T*.5, u.x*3.));
    off += cloth * clothP.x * slow * vec2(.45*sin(p*.8 + 1.), sin(p) + .4*sin(p*1.9 + u.y*20.)); shade += cloth * slow * min(clothP.x*16., .16) * cos(p);
  }
  float still = clamp(abs(v.x)*400. + abs(v.y)*400., 0., 1.);
  vec3 c = mix(paint(u + off*live), flow(u + off*live, v*live, mix(8., 5., max(cloth*step(.01, crowd), smoke)), noise(u*3.)), still*live);

  // Past the edges of the canvas the scene carries on out of focus, as it does at the edge of sight.
  vec2 edge = abs(u0 - .5); float rag = .1 * (fbm(u0*vec2(7., 11.) + T*.02) - .5), bey = max(smoothstep(.43, .52, edge.x + rag), smoothstep(.455, .53, edge.y + rag)) * (.25 + .75*deep);
  if (bey > 0.) {
    float far = clamp(max(edge.x, edge.y) * 2. - 1., 0., 1.); vec2 dab = .07 * (vec2(fbm(u0*9.), fbm(u0*9. + 9.)) - .5), near_ = clamp(u0, vec2(.05), vec2(.95)) + dab;
    c = mix(c, mix(blurred(near_, 3.6 + 2.6*far), mix(top, foot, clamp(u0.y*1.3 - .1, 0., 1.)), .5*smoothstep(.1, 1., far)), bey);
  }
  c *= 1. + live * shade;

  // ---- Light ----
  // The shape of things, felt from the depth map, turns each surface toward or away from the sun.
  vec3 V = normalize(rd); float facing = max(dot(V, sunL), 0.), solid = (1. - smoothstep(.0, .6, max(sky, smoke))) * smoothstep(.022, .04, w);
  float breath = .72 + .4 * noise(vec2(T*.09, 3.)), grain = hash(floor(gl_FragCoord.xy)), E = 1.;
  if (lit.x > 0. && solid > 0.) {
    vec2 e = vec2(.011/asp, .011), g = vec2(near(u0 - vec2(e.x, 0.)) - near(u0 + vec2(e.x, 0.)), near(u0 + vec2(0., e.y)) - near(u0 - vec2(0., e.y))) / (w + .03);
    vec2 r = .0035 / vec2(asp, 1.); vec3 lw = vec3(.3, .59, .11);
    vec2 leaf = vec2(dot(blurred(u + off - vec2(r.x, 0.), .6) - blurred(u + off + vec2(r.x, 0.), .6), lw), dot(blurred(u + off + vec2(0., r.y), .6) - blurred(u + off - vec2(0., r.y), .6), lw)) * (1. - water);
    vec3 n = normalize(vec3(clamp(g*3.6, -1.2, 1.2) * (1. - smoothstep(.3, .9, length(g))) + leaf*1.5, .75)), l = vec3(sunL.xy, -sunL.z);
    float turn_ = clamp(dot(n, normalize(l + vec3(0., 0., .55))) * .75 + .3, 0., 1.);
    float open = mix(sunlight(X, grain * .8), 1., water);
    float lz = 3.2 * log(1. + X.z); vec2 cs = vec2(X.x * 1.5 / (1. + X.z*.25), lz) * .55 + vec2(-T*.11, T*.04); float cloudS = smoothstep(.34, .62, fbm(cs));
    vec2 dp = (X.xz - sunL.xz / max(sunL.y, .3) * X.y) * 2.6; float leaves = smoothstep(.40, .60, fbm(dp + .35*vec2(sin(T*.5 + dp.y), sin(T*.37 + dp.x))));
    float gate_ = mix(1., cloudS, air.x) * mix(1., .25 + .95*leaves, air.y);
    E = turn_ * gate_ * mix(1., open, lit.y) * breath;
    vec3 shadeC = mix(vec3(.60, .67, .86), vec3(1.), .12), sunny = sunC * 1.42;
    c *= mix(vec3(1.), mix(shadeC, sunny, clamp(E * 1.25, 0., 1.)), live * lit.x * solid * (1. - .75*water) * (1. - .6*bey));
    // Leaves and petals glow when the sun is behind them.
    c += live * lit.x * sway * solid * c * sunC * facing*facing * gate_ * open * .55;
    // A bright rim on the side of things that faces the sun.
    float rim = smoothstep(.25, 1., length(g) * 2.2) * max(dot(normalize(g + 1e-4), normalize(sunL.xy + 1e-4)), 0.) * smoothstep(.1, .7, sunL.z);
    c += live * lit.x * sunC * rim * .5 * c * (1. - smoothstep(.18, .42, dot(c, lw))) * open * (1. - water) * step(.03, w);
  }
  // Water: a moving surface that mirrors what stands beyond it and throws back the sun.
  float w_ = water * solid * live * (1. - bey);
  if (w_ > 0.) {
    float t1 = T * waterP.y, fade = 1. / (1. + zz*.16);
    vec2 q1 = vec2(X.x*5.1 + t1*.35, zz*9. + t1*.9), q2 = vec2(X.x*15. - t1*.8 + 2.*sin(zz*1.7), zz*27. + t1*1.9);
    float a0 = noise(q1), b0 = noise(q2);
    vec2 slope = vec2(noise(q1 + vec2(.35, 0.)) - a0, noise(q1 + vec2(0., .35)) - a0) * .85 + vec2(noise(q2 + vec2(.4, 0.)) - b0, noise(q2 + vec2(0., .4)) - b0) * .95 * fade;
    vec3 N = normalize(vec3(-slope.x * .5 * waterP.x, 1., -slope.y * .8 * waterP.x)); vec3 R = reflect(V, N); R.y = abs(R.y);
    float fres = .05 + .6 * pow(1. - clamp(dot(-V, N), 0., 1.), 3.);
    vec2 ru = vec2(R.x / max(R.z, .05) * F / asp + .5, max(hor - R.y / max(R.z, .05) * F, .02));
    c = mix(c, blurred(ru, 1.2) * (.86 + .3*E*sunC), w_ * lit.w * fres);
    float sp = max(dot(R, sunL), 0.); c += w_ * sunC * breath * (1.0*pow(sp, 420.) + .42*pow(sp, 70.) + .10*pow(sp, 9.)) * (.35 + lit.x);
  }
  float lum = dot(c, vec3(.3, .59, .11)), jig = noise(u*vec2(23., 41.)), tw = noise(vec2(u.x*88. + 5.*jig, u.y*250. + 9.*jig + T*1.9)) + noise(vec2(u.x*131. - 7.*jig + 4., u.y*340. + 6.*jig - T*1.5)) - 1.;
  c += live * water * waterP.z * smoothstep(.25, .75, tw) * c * smoothstep(.18, .6, lum) * mix(1., .35, smoothstep(.5, .8, sunL.z));
  float gd = length((u - glowAt) * vec2(asp, 1.)); c += live * glowC.rgb * exp(-gd*glowC.a) * .16 * (1. + .25*sin(T*.7) + .1*sin(T*1.9)) * (1. - .6*smoothstep(.05, .2, rel)*(1. - water));

  // The windmill's wheel.
  if (spin2.x > 0.) {
    float z = 1./.066; vec2 q = (toUV(eye + rd * ((z - eye.z) / rd.z)) - spin.xy) * vec2(asp / spin.w, 1.);
    float g = live * T * spin2.x * (1. + .12*sin(T*.4)); q = mat2(cos(g), sin(g), -sin(g), cos(g)) * q; q = q / spin.z * .5 + .5;
    if (q.x > 0. && q.y > 0. && q.x < 1. && q.y < 1.) { vec4 k = texture2D(sprite, q); c = mix(c, k.rgb, k.a); }
  }
  // Steam from the funnel.
  if (plume.w > 0.) {
    float z = 1./.13; vec2 q = (toUV(eye + rd * ((z - eye.z) / rd.z)) - plume.xy) * vec2(asp, 1.); float h = -q.y;
    if (h > -.03) { float sprd = .018 + h*.42; float cx = q.x + h*h*.55 + .05*h*sin(T*.5) + .10*h*(noise(vec2(h*9. - T*1.3, 2.)) - .5)*3.;
      float den = exp(-cx*cx/(sprd*sprd)) * smoothstep(-.012, .02, h) * smoothstep(.5, .08, h); float n = fbm(vec2(q.x*13., h*13. - T*1.9) + 2.*fbm(vec2(q.x*7., h*7. - T*1.1)));
      den *= smoothstep(.22, .62, n + .22 - h*.3); c = mix(c, mix(vec3(.62, .7, .76), vec3(.96, .97, .95), smoothstep(.3, .7, n)), clamp(den * plume.w * live, 0., .92)); }
  }
  // Mist between the layers.
  if (haze.a > 0.) {
    float far = smoothstep(.5, .06, rel), n = fbm(vec2(u.x*3. + T*.035, u.y*7. + T*.02) + .3*fbm(u*9. - T*.04));
    c = mix(c, haze.rgb, live * haze.a * smoothstep(.4, .78, n) * (.25 + .6*far) * (.35 + .65*exp(-pow((u.y - hor)/.26, 2.))));
  }

  // Air lit by the sun: beams spill round whatever stands in front of it.
  if (sunL.z > .08) {
    vec2 S = vec2(sunL.x / sunL.z * F / asp + .5, hor - sunL.y / sunL.z * F), here = vec2(rd.x / rd.z * F / asp + .5, hor - rd.y / rd.z * F), d = S - here;
    float dist = length(d * vec2(asp, 1.)); vec2 st = d * min(1., .55 / max(dist, .001)) / 11.; float beam = 0., wt = 0.;
    for (int i = 0; i < 11; i++) { float k = 1. - float(i) * .06; vec2 q = here + st * (float(i) + grain); beam += k * (q.y < 0. ? 1. : 1. - smoothstep(.035, .075, near(q))); wt += k; }
    beam = lit.z < 0. ? .75 : beam / wt;
    vec2 ray = d * vec2(asp, 1.) / max(dist, .001); float streak = .55 + .9 * smoothstep(.25, .8, noise(ray * 3.2 + vec2(T*.03, 5.)) * .7 + noise(ray * 8. + vec2(2., T*.05)) * .3); streak = mix(1., streak, smoothstep(.08, .4, dist));
    float air_ = min(zz, 14.), depthAir = air_ / (air_ + (lit.z < 0. ? 2.5 : 5.));
    c += live * deep * sunC * beam * mix(1., streak, .55) * abs(lit.z) * depthAir * breath * (.24 * exp(-dist*1.6) + .20 * exp(-dist*6.));
  }

  // Snowflakes (1) or drifting pollen (2), hung in the air at real depths.
  if (part.x > 0.) for (int i = 0; i < 5; i++) {
    float z = .75 + float(i) * .8; if (1./(z + eye.z) < w * .8) break;
    vec3 P = eye + rd * (z / rd.z); vec2 g = P.xy * (part.x < 1.5 ? 5.5 : 3.6) + float(i)*7.3;
    if (part.x < 1.5) g += vec2(.35*sin(T*.4 + float(i)) - T*.22, T*(.62 + .08*float(i))); else g += vec2(-T*.10*wind.x, -T*.035 + .2*sin(T*.3 + float(i)*2.));
    vec2 id = floor(g), f = fract(g) - .5; float h = hash(id + float(i)*3.1); f -= .32*vec2(sin(h*40. + T*.7), cos(h*70. + T*.5));
    float r = part.x < 1.5 ? .035 + .045*h : .014 + .016*h, on = step(1. - (part.x < 1.5 ? .85 : .4) * part.y, hash(id*1.7 + 9.));
    float k = on * smoothstep(r, r*.35, length(f)) * live * deep;
    c = mix(c, part.x < 1.5 ? vec3(.97, .97, 1.) : vec3(1., .93, .66), k * (part.x < 1.5 ? .85 : .55 * (.5 + .5*sin(T*1.3 + h*50.))));
  }
  // The eye: bright things bleed a little, and it narrows when you face the sun.
  vec3 halo = blurred(u0, 4.2); c += live * deep * halo * halo * halo * .16;
  c *= 1. + live * deep * (.05 - .13 * pow(facing, 6.) * lit.x);
  c = mix(c, c*c*(3. - 2.*c), live * deep * .07 * step(max(c.r, max(c.g, c.b)), 1.)); c = mix(c, 1. - exp(-c*1.55 - c*c*.9), live * .45);
  // A trace of brushwork, only to hide where the photograph runs out of detail.
  float br = noise(u0 * vec2(260., 260.) + 3.*noise(u0*40.)) + .6*noise(u0 * vec2(620., 560.)) - .8;
  c *= 1. + deep * .025 * br;
  c += (grain - .5) / 255.;
  gl_FragColor = vec4(c, 1.);
}`;
