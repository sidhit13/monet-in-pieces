"""Builds the walk-in scenes: for each painting a depth map and maps of what moves.
Usage: python3 tools/build_scenes.py [painting-id ...]     (no ids = all)
All positions are fractions of the picture: x from the left, y from the top.
Impression, Sunrise has its own script, cut_impression_sunrise.py."""
import base64, io, json, os, sys
from multiprocessing import Pool
import numpy as np
from PIL import Image, ImageDraw, ImageFilter
ROOT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '..')
F = 1.3
sm = lambda a, b, v: (lambda t: t * t * (3 - 2 * t))(np.clip((v - a) / (b - a), 0, 1))

class S:
    """One painting being mapped. d = nearness (1/distance); the rest are 0..1 masks."""
    def __init__(s, id, hor):
        s.id, s.hor = id, hor
        s.im = Image.open(f'{ROOT}/paintings/{id}.jpg').convert('RGB'); s.asp = s.im.width / s.im.height
        k = 560 / max(s.im.size); s.w, s.h = round(s.im.width * k), round(s.im.height * k)
        a = np.asarray(s.im.resize((s.w, s.h), 3).filter(ImageFilter.GaussianBlur(1))).astype(np.float32) / 255
        s.R, s.G, s.B = a[..., 0], a[..., 1], a[..., 2]; s.L = a @ np.array([.3, .59, .11], np.float32); s.sat = a.max(-1) - a.min(-1)
        s.X, s.Y = np.meshgrid((np.arange(s.w) + .5) / s.w, (np.arange(s.h) + .5) / s.h)
        z = np.zeros((s.h, s.w), np.float32)
        s.d = z + .025; s.water, s.sway, s.sky, s.smoke, s.cloth = (z.copy() for _ in range(5))
        s.p = dict(hor=hor, asp=s.asp, go=.9, drop=0, side=1, water=[1, 1, .3], wind=[1, 1], cloud=[.006, 0], rise=[0, -.01, 1], cloth=[.004, 14, 30, 3.2], crowd=0,
                   glow=[0, 0, 0, 0, 0, 9], haze=[.7, .72, .78, 0], part=[0, 0], light=.06, plume=[0, 0, 0, 0], sound='wind', bobs=[], look=0, gate=0)
        s.spr = None; s.meta = None; s.plate = s.im
    def soft(s, m, f): return np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(f * s.w))) / 255.
    def poly(s, pts, f=.008):
        i = Image.new('L', (s.w * 2, s.h * 2)); ImageDraw.Draw(i).polygon([(x * s.w * 2, y * s.h * 2) for x, y in pts], fill=255)
        return s.soft(np.asarray(i.resize((s.w, s.h), Image.BOX)) / 255., f)
    def box(s, x0, y0, x1, y1, f=.008): return s.poly([(x0, y0), (x1, y0), (x1, y1), (x0, y1)], f)
    def oval(s, x, y, rx, ry): return 1 - sm(.75, 1.2, np.hypot((s.X - x) / rx, (s.Y - y) / ry))
    def line(s, pts): return np.interp(s.X, [p[0] for p in pts], [p[1] for p in pts])
    def above(s, pts, f=.012): l = s.line(pts) if isinstance(pts, list) else pts; return 1 - sm(-f, f, s.Y - l)
    def plane(s, k=1, y=None, lo=.025): return np.maximum(lo, (s.Y - (s.hor if y is None else y)) / F * k)
    def put(s, m, v): s.d = s.d * (1 - m) + v * m                     # v: number or map
    def base(s, y, k=1): return max(.025, (y - s.hor) / F * k)        # nearness of something standing on the ground at y
    def bob(s, x, y, rx, ry, rot=.03, heave=.003, speed=1., phase=0.): s.p['bobs'].append([x, y, rx, ry, rot, heave, speed, phase])
    def rgb(s): return np.asarray(s.plate).astype(np.float32)
    def heal(s, m, dx, dy):
        """Paint over mask m (map-sized) with the patch dx,dy away, matching colour at the edges."""
        W, H = s.im.size; M = np.asarray(Image.fromarray((np.clip(m, 0, 1) * 255).astype(np.uint8)).resize((W, H), 3)) > 25
        ys, xs = np.where(M); x0, x1, y0, y1 = max(0, xs.min() - 6), min(W, xs.max() + 7), max(0, ys.min() - 6), min(H, ys.max() + 7)
        a = s.rgb().copy(); DX, DY = round(dx * W), round(dy * H); m = M[y0:y1, x0:x1].copy(); m[[0, -1]] = False; m[:, [0, -1]] = False
        ix = np.clip(np.arange(x0, x1) + DX, 0, W - 1); iy = np.clip(np.arange(y0, y1) + DY, 0, H - 1)
        src = a[np.ix_(iy, ix)]; dst = a[y0:y1, x0:x1]; bl = lambda q: np.stack([np.asarray(Image.fromarray(q[..., c].clip(0, 255).astype(np.uint8)).filter(ImageFilter.GaussianBlur(3))).astype(np.float32) for c in range(3)], -1)
        diff = np.where(m[..., None], 0, bl(dst) - bl(src))
        for _ in range(900):
            avg = (np.roll(diff, 1, 0) + np.roll(diff, -1, 0) + np.roll(diff, 1, 1) + np.roll(diff, -1, 1)) / 4; diff[m] = avg[m]
        a[y0:y1, x0:x1] = np.where(m[..., None], src + diff, dst); s.plate = Image.fromarray(a.clip(0, 255).astype(np.uint8))

    def write(s):
        wm = float(s.d.max()); q = lambda v: (np.clip(v, 0, 1) * 255).astype(np.uint8)
        d = s.soft(s.d / wm, .004)
        a = Image.fromarray(np.dstack([q(d), q(s.water), q(s.sway)])); b = Image.fromarray(np.dstack([q(s.sky), q(s.smoke), q(s.cloth)]))
        def b64(im, fmt, **k): o = io.BytesIO(); im.save(o, fmt, **k); return f'data:image/{fmt.lower()};base64,' + base64.b64encode(o.getvalue()).decode()
        px = np.asarray(s.plate.resize((40, 40), Image.BOX)).astype(float) / 255; e = np.concatenate([px[:, :4], px[:, -4:]], 1)
        s.p.update(wmax=wm, top=[round(x, 3) for x in e[:16].mean((0, 1))], foot=[round(x, 3) for x in e[-14:].mean((0, 1))])
        o = {'maps': [b64(a, 'JPEG', quality=93, subsampling=0), b64(b, 'JPEG', quality=93, subsampling=0)], 'plate': b64(s.plate, 'JPEG', quality=88), 'p': s.p}
        if s.spr: o['sprite'] = b64(s.spr, 'PNG', optimize=True); o['spin'] = s.meta
        with open(f'{ROOT}/js/scenes/{s.id}.js', 'w') as f: f.write(f'// Generated by tools/build_scenes.py\nInside.scene("{s.id}", ' + json.dumps(o) + ');\n')

# Where the light comes from. (right, up, away from you), then how strongly it does each thing:
# direct light, cast shadows, beams in the air (minus = through leaves), mirror on water, passing clouds, dapple; colour.
SUN = {
 'sailing-sainte-adresse': ((-.45, .6, .55), .6, .5, .5, .8, .6, 0, (1, .95, .86)),
 'fishing-boats-pourville': ((.12, .42, .9), .45, .4, .7, .8, .5, 0, (.98, .97, .95)),
 'red-boats': ((-.6, .6, -.35), .58, .6, 0, .7, .35, 0, (1, .95, .82)),
 'san-giorgio': ((.02, .22, 1), .5, .5, 1.1, .8, 0, 0, (1, .68, .36)),
 'houses-of-parliament': ((.38, .28, 1), .4, .4, 1.1, .7, 0, 0, (1, .80, .66)),
 'waterloo-bridge': ((.1, .34, 1), .3, .3, .9, .6, 0, 0, (.93, 1, .84)),
 'seine-vetheuil': ((.4, .6, .5), .6, .55, .5, .8, .5, 0, (1, .95, .84)),
 'boats-etretat': ((-.5, .55, .6), .6, .65, .5, .8, .5, 0, (1, .95, .87)),
 'japanese-bridge': ((.25, .7, .55), .75, .5, -.7, .5, 0, .85, (1, .95, .70)),
 'water-lilies': ((.85, .6, .35), .45, .3, 0, 0, .7, .2, (1, .93, .82)),
 'poppies-argenteuil': ((.55, .7, .25), .8, .7, .35, 0, .8, 0, (1, .95, .80)),
 'tulips-holland': ((-.5, .6, .35), .8, .7, .4, 0, .85, 0, (1, .95, .82)),
 'haystack-sunset': ((-.10, .20, 1), .65, .7, 1.2, 0, 0, 0, (1, .70, .34)),
 'fishermans-house': ((.55, .65, .2), .62, .65, .2, .7, .5, 0, (1, .93, .76)),
 'garden-vetheuil': ((.35, .75, .4), .85, .6, -.5, 0, .35, .6, (1, .95, .76)),
 'iris-garden': ((.35, .7, .5), .8, .5, -.7, 0, 0, .85, (1, .95, .74)),
 'mount-kolsaas': ((-.55, .5, .3), .55, .5, .3, 0, .6, 0, (1, .92, .78)),
 'the-magpie': ((-.22, .36, .9), .7, .7, .8, 0, .2, 0, (1, .91, .77)),
 'normandy-train': ((-.08, .42, .9), .55, .5, .4, 0, 0, 0, (.96, 1, .96)),
 'rue-montorgueil': ((-.15, .7, .6), .7, .35, .5, 0, .5, 0, (1, .95, .80)),
 'boulevard-capucines': ((.35, .45, .8), .45, .4, .7, 0, .3, 0, (1, .90, .78)),
 'woman-with-a-parasol': ((.42, .60, .60), .8, .6, .7, 0, .6, 0, (1, .95, .80)),
 'terrace-sainte-adresse': ((-.6, .6, .35), .8, .75, .35, .8, .4, 0, (1, .95, .80)),
}
ALL = {}
def scene(id, hor):
    def reg(fn): ALL[id] = (hor, fn); return fn
    return reg

# ---- water and boats ---------------------------------------------------------------
@scene('sailing-sainte-adresse', .315)
def _(s):
    cliff = s.poly([(.4, .31), (.5, .25), (.6, .225), (.68, .19), (.74, .07), (1.02, .05), (1.02, .325), (.42, .325)])
    shore = [(0, .745), (.15, .705), (.4, .66), (.6, .61), (.85, .585), (1, .57)]
    s.d = s.plane(); s.put(cliff, .05)
    boat = s.poly([(.305, .5), (.31, .37), (.36, .47), (.355, .505)]); s.put(boat, s.base(.505))
    s.put(s.poly([(.24, .97), (.25, .85), (.38, .8), (.52, .78), (.53, 1)]), s.base(.93))
    pier = s.box(.73, .5, 1.02, .6, .012); s.put(pier, s.base(.59))
    s.water = s.above(shore, .02) * sm(.318, .34, s.Y) * (1 - pier); s.sky = s.above(.29, .02) * (1 - s.soft(cliff, .02))
    s.bob(.332, .45, .055, .11, .07, .004, .9); s.p.update(water=[1.1, 1, .35], cloud=[.006, .0005], sound='sea', go=.8, gate=1)
@scene('fishing-boats-pourville', .245)
def _(s):
    s.d = s.plane(); s.heal(s.box(.01, .93, .26, 1.0, .004), .3, -.01)
    dark = s.soft(sm(.52, .4, s.L), .006)
    for x0, y0, x1, y1, b in [(0, .2, .13, .34, .335), (.13, .2, .21, .31, .3), (.38, .2, .44, .29, .28), (.6, .2, .69, .28, .275), (.69, .17, .86, .35, .345), (.33, .32, .42, .46, .5)]:
        s.put(s.box(x0, y0, x1, y1, .006) * np.clip(dark * 1.4, 0, 1), s.base(b))
    s.put(s.poly([(.39, .53), (.42, .25), (.48, .195), (.55, .24), (.63, .43), (.70, .31), (.72, .47), (.66, .535)]) * np.clip(dark * 1.4, 0, 1), s.base(.52))
    s.water = sm(.25, .28, s.Y) * (1 - s.soft(dark * (s.Y < .53), .006)); s.sky = s.above(.225, .015)
    s.bob(.52, .4, .19, .2, .045, .007, .8); s.bob(.07, .3, .085, .09, .05, .004, 1., 1.); s.bob(.172, .26, .05, .07, .06, .003, 1.1, 2.); s.bob(.41, .25, .045, .05, .06, .002, 1.2, 3.); s.bob(.645, .25, .05, .05, .06, .002, 1.1, 4.); s.bob(.77, .29, .1, .1, .05, .005, .9, 5.)
    s.p.update(water=[1.35, 1.2, .25], cloud=[.009, 0], sound='sea', go=.7, light=.08, gate=1, look=.3)
@scene('red-boats', .6)
def _(s):
    s.heal(s.box(0, .94, .18, .995, .004), .22, 0)
    s.d = s.plane(); bank = s.poly([(0, .5), (.3, .5), (.33, .615), (0, .65)]); s.put(bank, .05); s.put(s.above(.6, .008) * sm(.5, .56, s.Y), .035)
    trees = np.clip(s.poly([(0, .3), (.06, .24), (.1, .34), (.1, .56), (0, .56)]) + s.poly([(.17, .55), (.2, .28), (.225, .25), (.25, .3), (.265, .55)]) + s.poly([(.86, .5), (1, .45), (1, .6), (.86, .59)]), 0, 1)
    s.put(s.box(0, .25, .3, .56), .05); red = s.poly([(.56, .62), (.68, .60), (.75, .62), (.74, .69), (.62, .7), (.57, .67)]); s.put(red, .075)
    mast = s.box(.672, .12, .692, .62, .006); s.put(mast, .075); s.put(s.box(.8, .59, .98, .68), .06); s.put(s.box(.895, .1, .915, .62, .006), .06)
    hull = s.poly([(.9, .69), (1, .73), (1, .84), (.96, .8), (.91, .74)]); s.put(hull, .13)
    s.water = sm(.635, .665, s.Y) * (1 - red) * (1 - hull) * (1 - s.box(.8, .59, .98, .68)); s.sway = trees * .8
    s.sky = s.above(.52, .03) * (1 - s.soft(np.clip(trees + s.box(0, .37, .3, .6) + s.box(.66, .13, .705, .6, .01) + s.box(.885, .1, .925, .6, .01) + s.box(.38, .33, .4, .6, .01), 0, 1), .012))
    s.bob(.66, .63, .13, .1, .012, .003, .8); s.bob(.88, .62, .1, .075, .01, .003, .9, 2.); s.bob(.955, .77, .08, .11, .015, .004, .7, 4.); s.bob(.22, .68, .065, .045, .03, .003, 1.4, 1.)
    s.p.update(water=[1.1, 1, .5], cloud=[.007, 0], sound='sea', go=1.2)
@scene('san-giorgio', .597)
def _(s):
    s.heal(s.box(.82, .92, .99, .97, .004), -.22, 0)
    isle = s.poly([(0, .47), (.05, .44), (.13, .42), (.135, .18), (.155, .02), (.165, .02), (.19, .18), (.19, .36), (.22, .31), (.25, .4), (.34, .43), (.38, .49), (.48, .52), (.5, .6), (0, .61)])
    s.d = s.plane(); s.put(isle, .05); s.water = sm(.6, .635, s.Y); s.sky = s.above(.57, .03) * (1 - s.soft(isle, .012)) * .9
    s.p.update(water=[1.5, .9, .6], cloud=[.006, -.001], glow=[.5, .36, 1, .5, .12, 4], haze=[.95, .62, .42, .22], sound='sea', go=1.3)
@scene('houses-of-parliament', .69)
def _(s):
    s.heal(s.box(.76, .925, .99, .975, .004), -.3, .0)
    blue = s.soft(sm(.1, .24, s.B - s.R), .01) * s.above(.7, .02) * s.poly([(.1, .72), (.12, .45), (.4, .43), (.41, .13), (.52, .13), (.52, .4), (.72, .4), (.76, .28), (1, .26), (1, .72)], .01)
    s.d = s.plane(1.2); s.put(np.clip(blue * 1.3, 0, 1), .045); boat = s.poly([(.65, .81), (.70, .72), (.72, .82)]); s.put(boat, s.base(.82))
    s.water = sm(.69, .73, s.Y) * (1 - boat * .8); s.sky = s.above(.66, .05) * (1 - np.clip(blue * 1.4, 0, 1)); s.bob(.69, .78, .06, .09, .05, .004, .7)
    s.p.update(water=[1.3, .8, .4], cloud=[.009, -.001], glow=[.85, .42, 1, .5, .25, 9], haze=[.66, .7, .82, .55], sound='sea', go=1.5)
@scene('waterloo-bridge', .5)
def _(s):
    s.heal(s.box(.83, .93, .995, .985, .004), -.3, 0)
    br = s.poly([(0, .4), (.5, .36), (1, .36), (1, .66), (0, .62)], .03); s.d = s.plane(1.3); s.put(br, .09); s.put(s.above(.38, .04), .035)
    s.water = sm(.6, .7, s.Y); s.sky = s.above(.34, .05); s.cloth = s.box(0, .3, 1, .47, .02) * sm(.42, .55, s.L)
    s.p.update(water=[1.5, .8, .3], cloud=[.01, 0], haze=[.55, .68, .6, .7], crowd=1, sound='sea', go=1.3)
@scene('seine-vetheuil', .365)
def _(s):
    bush = [(0, .6), (.1, .56), (.25, .53), (.33, .57), (.4, .61), (.45, .55), (.55, .46), (.65, .41), (.72, .44), (.8, .43), (.86, .52), (.93, .47), (1, .47)]
    fl = 1 - s.above(bush, .02); t = np.clip((s.Y - s.line(bush)) / (1 - s.line(bush)), 0, 1)
    s.d = s.plane(); s.put(s.above(.385, .01), .035); s.put(fl, .16 + .3 * t); far = s.box(0, .13, 1, .39, .01) * s.soft(sm(.5, .36, s.L), .006)
    s.water = sm(.385, .41, s.Y) * (1 - fl); s.sky = s.above(.34, .03) * (1 - s.soft(np.clip(far * 1.5, 0, 1), .01)); s.sway = np.clip(fl + far * .25, 0, 1)
    s.p.update(water=[1.1, 1, .3], cloud=[.007, 0], part=[2, .35], wind=[1, 1], light=.1, go=.9)
@scene('boats-etretat', .245)
def _(s):
    shore = [(0, .73), (.1, .70), (.2, .665), (.3, .625), (.4, .575), (.5, .51), (.6, .455), (.66, .41), (.685, .33), (.7, .27)]
    s.d = s.plane(); s.put(s.poly([(.48, .2), (.5, .16), (.7, .17), (.7, .31), (.48, .3)]), .055); s.put(s.poly([(.7, .15), (.75, -.02), (1.02, -.02), (1.02, .33), (.78, .36), (.7, .28)]), .1)
    s.put(s.poly([(.62, .97), (.68, .85), (.78, .8), (.83, .86), (.77, .99)]), s.base(.99)); s.put(s.poly([(.85, .72), (1, .68), (1, .95), (.9, .9)]), s.base(.92)); s.put(s.poly([(.26, .86), (.35, .72), (.6, .75), (.6, .88), (.45, .96), (.3, .95)]), s.base(.94))
    s.water = s.above(shore, .02) * sm(.255, .285, s.Y) * (1 - s.box(.47, .1, .7, .3, .008)); s.sky = s.above(.225, .02) * (1 - s.poly([(.46, .3), (.48, .14), (.7, .15), (.73, -.05), (1.05, -.05), (1.05, .5)], .015))
    s.bob(.21, .262, .02, .025, .08, .002, 1.); s.p.update(water=[1.3, 1, .3], cloud=[.008, .001], sound='sea', go=.65, light=.08)
# ---- ponds ----------------------------------------------------------------------------
@scene('japanese-bridge', .45)
def _(s):
    top = [(0, .3), (.25, .262), (.5, .243), (.75, .262), (1, .325)]; low = [(0, .475), (.25, .425), (.5, .408), (.75, .425), (1, .485)]
    br = (1 - s.above(top, .008)) * s.above(low, .008); s.d = s.plane(); s.put(s.above(.51, .02), .1); s.put(br, .19)
    reeds = s.poly([(.86, .72), (.88, .5), (1, .45), (1, .75)], .02); s.put(reeds, .17)
    s.water = sm(.5, .54, s.Y) * (1 - reeds); s.sway = np.clip(s.above(top, .012) + .35 * br * sm(.3, .2, s.B) + s.box(0, .43, 1, .5, .02) * .6 + reeds, 0, 1)
    s.p.update(water=[.55, .6, .35], wind=[1, .8], part=[2, .4], light=.14, go=.95, sound='pond')
@scene('water-lilies', -.35)
def _(s):
    s.heal(s.box(.09, .94, .35, .99, .004), .4, 0); wil = s.poly([(.08, -.02), (.53, -.02), (.52, .16), (.42, .33), (.27, .36), (.14, .24)], .025)
    pads = np.clip(sum(s.oval(*o) for o in [(.75, .18, .17, .035), (.63, .27, .15, .035), (.8, .38, .22, .05), (.26, .42, .15, .04), (.67, .56, .24, .07), (.18, .84, .24, .13)]), 0, 1)
    s.d = s.plane(.75); s.put(wil, .36); s.water = np.clip(1 - .72 * pads, 0, 1) * (1 - wil * .75); s.sway = wil
    for x, y, rx, ry, ph in [(.75, .18, .17, .05, 0), (.63, .27, .15, .05, 1), (.8, .38, .22, .07, 2), (.26, .42, .15, .06, 3), (.67, .56, .24, .09, 4), (.18, .84, .24, .14, 5)]: s.bob(x, y, rx, ry, .004, .0022, .5, ph)
    s.p.update(water=[.9, .55, .2], wind=[1, .9], part=[2, .25], light=.12, go=.6, sound='pond')
# ---- fields, gardens and hills ------------------------------------------------------------
@scene('poppies-argenteuil', .52)
def _(s):
    hill = [(0, .47), (.3, .49), (.42, .51), (.55, .58), (.65, .7), (1, 1.2)]; t = np.clip((s.Y - .47) / .53, 0, 1); hm = (1 - s.above(hill, .03))
    s.d = s.plane(); s.put(hm, .07 + .32 * t); s.put(s.above(.525, .008) * sm(.36, .45, s.Y), .04)
    tree = np.clip(s.poly([(.25, .42), (.28, .22), (.37, .21), (.42, .38), (.38, .49), (.27, .48)]) + s.poly([(.06, .46), (.1, .35), (.25, .38), (.25, .49), (.07, .49)]) + s.poly([(.01, .46), (.03, .37), (.05, .46)]), 0, 1); s.put(tree, .065)
    lady = s.poly([(.65, .8), (.66, .73), (.71, .71), (.73, .68), (.76, .72), (.79, .86), (.77, .98), (.7, .97), (.71, .82)]); kid = s.oval(.593, .84, .03, .075)
    s.put(np.clip(lady + s.poly([(.70, .74), (.695, .665), (.785, .665), (.79, .76)]), 0, 1), .3); s.put(kid, .27); trees = s.box(.36, .42, 1, .53, .01) * sm(.5, .35, s.L)
    s.sky = s.above(.41, .03) * (1 - s.soft(tree, .015)); s.sway = np.clip(sm(.49, .56, s.Y) * (1 - .75 * np.clip(lady + kid, 0, 1)) + tree * .5 + trees * .3, 0, 1); s.bob(.69, .77, .05, .07, .02, .0015, .9)
    s.p.update(cloud=[.008, 0], wind=[1, 1.1], light=.13, part=[2, .35], go=.9, look=-.45)
def windmill(s):
    """Lifts the windmill's sails off the sky, and makes a four-armed wheel from the clearest one."""
    a = s.rgb(); hx, hy, sq, n = 777, 415, .72, 440; t = np.array([-79 / sq, -178.]); t /= np.hypot(*t); nrm = np.array([-t[1], t[0]])
    yy, xx = np.mgrid[0:n, 0:n] - n / 2 + .5; out = np.zeros((n, n, 4))
    for k in range(4):
        c, sn = np.cos(k * np.pi / 2), np.sin(k * np.pi / 2); x, y = c * xx + sn * yy, -sn * xx + c * yy; al = x * t[0] + y * t[1]; sd = x * nrm[0] + y * nrm[1]
        ix, iy = np.clip((x * sq + hx).round().astype(int), 0, a.shape[1] - 1), np.clip((y + hy).round().astype(int), 0, a.shape[0] - 1)
        col = a[iy, ix]; lum = col @ [.3, .59, .11]
        m = (1 - sm(125, 182, lum)) * sm(8, 20, al) * (1 - sm(208, 216, al)) * sm(-22, -14, sd) * (1 - sm(np.where(al > 95, 34, 9), np.where(al > 95, 40, 15), sd))
        sail = .5 * sm(95, 105, al) * (1 - sm(196, 204, al)) * sm(2, 5, sd) * (1 - sm(24, 28, sd))        # the thin cloth beside the arm
        col = np.where((m > sail)[..., None], col, np.array([176, 158, 166.])); m = np.maximum(m, sail); w = m > out[..., 3]; out[w] = np.dstack([col, m])[w]
    r = np.hypot(xx, yy); hub = 1 - sm(8, 12, r); out[..., :3] = out[..., :3] * (1 - hub[..., None]) + np.array([52, 48, 66]) * hub[..., None]; out[..., 3] = np.maximum(out[..., 3], hub)
    out[..., 3] *= 255; s.spr = Image.fromarray(out.clip(0, 255).astype(np.uint8)); W, H = s.im.size
    s.meta = dict(at=[hx / W, hy / H], half=n / 2 / H, squash=sq, speed=.42)
    P = lambda q: s.poly([(x / W, y / H) for x, y in q], .002)
    s.heal(P([(692, 228), (716, 228), (742, 318), (772, 385), (766, 398), (752, 388), (712, 325), (690, 262)]), .13, 0); s.heal(P([(755, 335), (775, 285), (800, 275), (806, 325), (786, 398), (772, 398)]), .08, 0)
    s.heal(P([(784, 430), (800, 440), (868, 530), (868, 562), (838, 562), (806, 505)]), .065, 0)
@scene('tulips-holland', .535)
def _(s):
    windmill(s); mill = s.poly([(.44, .59), (.47, .42), (.48, .37), (.53, .35), (.56, .4), (.57, .52), (.59, .6)]); farm = s.poly([(.72, .59), (.74, .5), (.78, .45), (.87, .42), (.94, .45), (.94, .59)])
    s.d = s.plane(1.1); s.put(mill, .065); s.put(farm, .06); s.sky = s.above(.48, .03) * (1 - s.soft(np.clip(mill + farm, 0, 1), .012)); s.sway = sm(.6, .72, s.Y)
    s.p.update(cloud=[.009, 0], wind=[1, 1.2], light=.14, part=[2, .2], go=.95)
@scene('haystack-sunset', .5)
def _(s):
    st = s.poly([(.46, .53), (.52, .38), (.6, .25), (.68, .15), (.70, .09), (.77, .04), (.81, .02), (.87, .08), (.91, .16), (1.02, .3), (1.02, .78), (.62, .79), (.52, .68)])
    s.d = s.plane(); s.put(s.above(.5, .02), .035); s.put(st, .2); s.put(1 - s.above(.79, .02), s.plane()); s.sky = s.above(.45, .05) * (1 - s.soft(st, .015)); s.sway = sm(.5, .6, s.Y) * (1 - st) * .55 + st * .1
    s.p.update(cloud=[.005, -.001], glow=[.56, .24, 1, .5, .08, 4], haze=[1, .72, .36, .28], part=[2, 1], light=.1, wind=[1, .7], go=.9)
@scene('fishermans-house', .185)
def _(s):
    hill = [(0, .165), (.07, .2), (.15, .29), (.18, .25), (.27, .24), (.34, .34), (.45, .4), (.55, .42), (.68, .45), (.72, .56), (.77, .69), (.86, .7), (.89, .61), (.95, .56), (1, .54)]
    l = s.line(hill); land = 1 - s.above(hill, .012); s.d = s.plane(.35); s.put(land, .13 + .36 * np.clip((s.Y - l) / (1 - l), 0, 1) ** 1.1); house = s.poly([(.17, .33), (.2, .26), (.25, .24), (.29, .25), (.335, .33), (.32, .39), (.22, .39)]); s.put(house, .17)
    s.water = sm(.2, .24, s.Y) * (1 - s.soft(land, .006)); s.sway = land * (1 - house) * sm(0, .06, s.Y - l + .02); s.sky = s.above(.15, .03) * (1 - land)
    for x, y, q in [(.422, .215, 0), (.683, .205, 1), (.753, .215, 2)]: s.bob(x, y, .025, .03, .07, .002, .9, q)
    s.p.update(water=[1., 1, .3], cloud=[.006, 0], wind=[1, 1.1], light=.13, part=[2, .4], sound='sea', go=.8)
@scene('garden-vetheuil', .42)
def _(s):
    L = s.poly([(0, .08), (.1, .1), (.2, .13), (.33, .15), (.42, .12), (.54, .16), (.53, .3), (.52, .5), (.46, .64), (.36, .7), (.24, .74), (.22, .84), (0, .86)], .012); R = s.poly([(.62, .18), (.7, .17), (.85, .19), (1, .26), (1, .85), (.88, .84), (.76, .74), (.68, .66), (.63, .5)], .012)
    side = np.clip(np.abs(s.X - .57) / .55, 0, 1); s.d = s.plane(1.05, lo=.05); s.put(np.clip(L + R, 0, 1), .1 + .26 * side ** .8 + .08 * sm(.4, .85, s.Y)); s.put(s.above(.15, .02), .05); s.put(s.above([(0, .09), (.55, .11), (1, .1)], .01) * s.above(.12, .01), .03)
    pots = np.clip(s.poly([(.09, .9), (.12, .86), (.2, .87), (.2, .99), (.1, .99)]) + s.poly([(.77, .86), (.89, .86), (.88, .99), (.79, .99)]), 0, 1); s.put(pots, .4); kid = s.poly([(.6, .56), (.63, .54), (.66, .58), (.65, .69), (.6, .69)]); s.put(kid, s.base(.7))
    s.sway = np.clip((L + R) + s.poly([(0, .7), (.18, .72), (.17, .86), (.08, .88), (.2, .99), (.1, 1), (0, 1)], .01) + s.box(.89, .72, 1, 1, .01), 0, 1) * (1 - pots); s.sky = s.above(.09, .02) * (1 - s.box(.57, -.05, .64, .15, .01)) * (1 - s.box(.18, .05, .25, .14, .01))
    s.p.update(cloud=[.008, 0], wind=[1, .85], light=.18, part=[2, .6], go=.8, look=.03)
@scene('iris-garden', .22)
def _(s):
    s.d = s.plane(1.); s.put(s.above(.24, .04), .07); T = lambda q, w: s.poly([(x - w, y) for x, y in q] + [(x + w, y) for x, y in q[::-1]], .006); a = T([(.13, .15), (.15, .3), (.18, .45), (.21, .63)], .012); b = T([(.28, .17), (.285, .4)], .01); c = T([(.84, .12), (.855, .33)], .01)
    s.put(a, s.base(.63)); s.put(b, s.base(.42)); s.put(c, s.base(.36)); trunks = np.clip(a + b + c, 0, 1); path = s.poly([(.6, .3), (.65, .3), (.71, .55), (.71, .62), (.62, .58)], .015)
    s.sway = np.clip(.45 + .55 * sm(.3, .5, s.Y), 0, 1) * (1 - trunks * .85) * (1 - path * .8) * (1 - s.poly([(.6, 1), (.68, .92), (1, .9), (1, 1)], .02) * .8); s.p.update(wind=[1, 1.05], light=.18, part=[2, .7], go=.75)
@scene('mount-kolsaas', .8)
def _(s):
    ridge = [(0, .445), (.1, .4), (.2, .34), (.3, .285), (.4, .26), (.5, .2), (.6, .165), (.7, .17), (.8, .24), (.9, .335), (1, .39)]; foot = [(0, .77), (.1, .81), (.2, .92), (.3, .88), (.4, .81), (.6, .75), (.7, .8), (.76, .87), (.82, .87), (1, .83)]
    a, b = s.line(ridge), s.line(foot); m = np.clip((s.Y - a) / (b - a), 0, 1); s.d = np.where(s.Y < a, .025, .045 + .13 * m ** 1.6); s.put(1 - s.above(foot, .02), .18 + .55 * np.clip(s.Y - b, 0, 1)); s.sky = s.above([(x, y - .04) for x, y in ridge], .03); s.sway = sm(.5, .62, s.Y) * s.above(foot, .02) * .22
    s.p.update(cloud=[.007, 0], haze=[.93, .86, .76, .5], part=[1, .75], light=.1, wind=[1, .6], go=1.3)
@scene('the-magpie', .44)
def _(s):
    s.d = s.plane(); s.put(s.above(.5, .02), .06); s.put(s.above(.4, .03) * (1 - s.poly([(.46, .5), (.5, .1), (.6, 0), (1, 0), (1, .5)], .03)), .035); s.put(s.poly([(.5, .52), (.53, .1), (.68, .02), (1, -.02), (1, .5)], .02) * .8, .09); s.put(s.box(.26, .5, 1, .68, .015), .12)
    gate = np.clip(s.poly([(.115, .4), (.13, .4), (.145, .68), (.11, .67)], .004) + s.poly([(.24, .43), (.27, .43), (.255, .7), (.23, .7)], .004) + s.box(.13, .435, .25, .465, .004), 0, 1); s.put(s.poly([(.095, .385), (.285, .385), (.275, .7), (.09, .685)], .006), s.base(.69))
    s.sway = np.clip(s.poly([(.48, .45), (.53, .06), (.7, -.02), (1, -.02), (1, .32), (.75, .4)], .03) * .3 + s.box(0, -.02, .19, .38, .02) * .3, 0, 1); s.sky = s.above(.34, .05) * s.box(.17, -.1, .48, .4, .03) * .7
    s.bob(.207, .428, .017, .022, .16, .0015, 2.1); s.p.update(cloud=[.004, 0], part=[1, 1], light=.08, wind=[1, .5], haze=[.88, .85, .9, .2], go=.95, side=.6)
# ---- steam, flags and crowds ----------------------------------------------------------------
@scene('normandy-train', .68)
def _(s):
    op = [(0, .42), (.1, .37), (.37, .2), (.55, .28), (.7, .34), (.8, .43), (.86, .5)]; roof = s.above(op, .012)
    s.d = s.plane(1.15, lo=.04); s.put(s.above(op, .05), np.clip((.68 - s.Y) / F * .5, .05, .26)); s.put(s.box(.86, .3, 1.02, .8, .015), .1 + .25 * np.clip(s.X - .86, 0, 1)); loco = s.poly([(.56, .85), (.57, .62), (.6, .6), (.605, .49), (.64, .49), (.64, .59), (.68, .66), (.79, .68), (.79, .85)]); s.put(loco, s.base(.86))
    lamp = s.box(.362, .53, .39, .85, .005); s.put(lamp, s.base(.85)); man = s.box(.215, .69, .245, .86, .005); s.put(man, s.base(.86)); s.put(s.box(0, .55, .07, .85, .01), .16)
    bright = s.soft(sm(.28, .5, s.L), .02); s.smoke = np.clip((1 - roof) * s.above(.62, .05) * (1 - s.box(.86, .3, 1.02, .9, .02)) * (1 - np.clip(loco + lamp, 0, 1)) + s.poly([(.4, .02), (.7, -.02), (.75, .2), (.72, .33), (.55, .28), (.42, .18)], .03) * .8 * bright, 0, 1)
    s.cloth = s.poly([(.46, .66), (.84, .64), (.85, .77), (.46, .77)], .015) * (1 - loco) * .8; s.p.update(rise=[.002, -.011, 1.6], plume=[.622, .49, .16, 1], haze=[.82, .88, .9, .35], crowd=.7, light=.05, sound='steam', go=.65, side=.4)
@scene('rue-montorgueil', .4)
def _(s):
    sky = s.poly([(.17, .1), (.2, -.02), (.62, -.02), (.6, .1), (.52, .2), (.5, .29), (.35, .29), (.22, .24)], .012); s.d = .06 + .3 * np.maximum(np.maximum((s.X - .36) / .64, (.3 - s.X) / .5), (s.Y - .42) / .58).clip(0, 1); s.put(sky, .028)
    red = s.soft(sm(.22, .42, s.R - s.G), .008); blue = s.soft(sm(-.02, .06, s.B - s.R) * sm(.62, .45, s.L), .008); s.cloth = np.clip(red * 1.3 + blue * .7 + .16, 0, 1) * (1 - sky); s.sky = sky * .8
    s.sway = s.box(0, .82, 1, 1, .04) * .12; s.p.update(cloth=[.0085, 26, 34, 4.2], cloud=[.006, 0], light=.09, sound='street', go=.75, side=.5)
@scene('boulevard-capucines', .3)
def _(s):
    s.d = s.plane(.85, lo=.03); s.put(s.poly([(0, .1), (.1, .2), (.33, .23), (.45, .29), (.5, .55), (0, .62)], .015), .06 + .16 * np.clip(.5 - s.X, 0, 1)); tree = s.poly([(.2, .62), (.22, .2), (.28, .14), (.36, .2), (.45, .32), (.55, .26), (.68, .27), (.76, .35), (.7, .6), (.4, .68)], .02); s.put(tree, .15)
    edge = s.box(.95, .47, 1.03, .7, .01); s.put(edge, .28); s.sky = s.above([(0, .06), (.1, .16), (.35, .2), (.5, .24), (1, .28)], .03) * (1 - s.oval(.29, .2, .1, .1)); s.cloth = sm(.53, .62, s.Y) * (1 - edge) * np.clip(.35 + s.soft(sm(.62, .45, s.L), .01), 0, 1); s.sway = tree * .4 * s.above(.6, .04)
    s.p.update(crowd=1.3, cloud=[.005, 0], haze=[.78, .8, .84, .45], wind=[1, .6], light=.05, sound='street', go=.7, side=.45, look=-.05)
# ---- figures up close -------------------------------------------------------------------------
@scene('woman-with-a-parasol', .68)
def _(s):
    para = s.poly([(.25, .115), (.3, .05), (.37, .01), (.46, 0), (.55, .03), (.655, .1), (.55, .15), (.44, .207), (.32, .185)]); body = s.poly([(.55, .15), (.6, .13), (.68, .15), (.7, .19), (.65, .25), (.69, .33), (.715, .39), (.745, .5), (.735, .6), (.76, .71), (.35, .71), (.37, .65), (.42, .58), (.48, .48), (.51, .4), (.5, .33), (.53, .23)]); pole = s.poly([(.46, .12), (.475, .12), (.54, .33), (.52, .33)], .004)
    kid = s.poly([(.215, .71), (.22, .61), (.235, .55), (.28, .525), (.32, .56), (.33, .71)]); grass = 1 - s.above([(0, .64), (.2, .66), (.5, .67), (.8, .63), (1, .64)], .025)
    s.put(kid, .19); s.put(np.clip(body + para + pole, 0, 1), .27); s.put(1 - s.above(.69, .02), .28 + 1. * np.clip(s.Y - .69, 0, 1)); fig = np.clip(body + para + pole + kid, 0, 1)
    s.sway = grass * (1 - .8 * body * s.above(.66, .02)); s.cloth = np.clip(s.poly([(.5, .42), (.72, .38), (.76, .52), (.77, .69), (.36, .69), (.42, .59)], .03) + s.poly([(.6, .13), (.73, .15), (.73, .24), (.64, .24), (.62, .19)], .012) * 1.0, 0, 1) * s.above(.68, .02)
    s.sky = s.above(.62, .04) * (1 - s.soft(fig, .02)); s.bob(.46, .12, .22, .13, .012, .0015, .9); s.p.update(cloth=[.0042, 38, -14, 3.4], cloud=[.011, -.001], wind=[1, 1.25], light=.1, part=[2, .3], go=.6, look=.2, side=.25)
@scene('terrace-sainte-adresse', .325)
def _(s):
    s.d = np.where(s.Y < .53, s.plane(.4), .14 + (s.Y - .53) / F * 1.05); s.d = s.d.astype(np.float32); pole = np.clip(s.box(.128, .03, .14, .6, .003) + s.box(.67, .02, .682, .6, .003), 0, 1); boat = s.poly([(.19, .4), (.25, .34), (.34, .43), (.29, .475), (.2, .46)]); s.put(boat, .055)
    couple = np.clip(s.poly([(.31, .65), (.33, .47), (.37, .43), (.385, .5), (.385, .65)]) + s.poly([(.4, .55), (.41, .42), (.44, .42), (.46, .5), (.44, .64), (.41, .64)]), 0, 1); s.put(s.box(0, .52, 1, .62, .008) * .9, .17); s.put(s.poly([(.305, .65), (.30, .47), (.305, .405), (.40, .40), (.46, .40), (.475, .5), (.455, .65)]), .21); s.put(s.poly([(.7, .43), (.78, .42), (.78, .62), (.71, .62)]), .19)
    seated = np.clip(s.poly([(.45, .72), (.51, .67), (.56, .74), (.55, .82), (.56, .92), (.4, .9), (.46, .8)]) + s.poly([(.6, .92), (.66, .8), (.72, .74), (.74, .66), (.78, .7), (.86, .75), (.84, .92), (.77, .99), (.68, .97)]) + s.poly([(.29, .74), (.4, .76), (.39, .88), (.31, .86)]), 0, 1); s.put(seated, .46)
    plants = np.clip(s.poly([(0, .42), (.07, .42), (.12, .6), (.2, .75), (.12, .98), (0, 1)], .015) + s.poly([(.1, .9), (.3, .86), (.56, .9), (.58, 1), (.1, 1)], .015) + s.oval(.52, .68, .15, .1) + s.poly([(.76, .5), (1, .42), (1, .78), (.85, .66), (.74, .62)], .015) + s.box(.13, .53, .68, .6, .01) + s.box(.24, .58, .275, .8, .01), 0, 1)
    s.sway = plants * (1 - np.clip(seated + couple, 0, 1)) * .75; flags = np.clip(s.poly([(.137, .035), (.2, .05), (.29, .13), (.26, .145), (.137, .135)], .006) + s.poly([(.68, .02), (.75, .05), (.8, .09), (.8, .16), (.68, .135)], .006), 0, 1); s.cloth = flags
    s.water = sm(.335, .36, s.Y) * s.above(.52, .01) * (1 - np.clip(boat + couple + pole + s.box(.69, .41, 1, .6, .01), 0, 1)); s.sky = s.above(.3, .025) * (1 - np.clip(s.soft(np.clip(flags * 1.5, 0, 1), .012) + s.box(.112, 0, .156, .4, .005) + s.box(.654, 0, .698, .4, .005), 0, 1)); s.bob(.265, .42, .09, .08, .035, .003, .9)
    s.p.update(cloth=[.012, 46, 16, 5], water=[1.1, 1.1, .4], cloud=[.007, 0], wind=[1, .8], light=.12, sound='sea', go=.6, side=.45, look=.3)

def run(id):
    hor, fn = ALL[id]; s = S(id, hor); fn(s)
    at, a, b, c, d, e, f, col = SUN[id]; n = float(np.linalg.norm(at)); s.p['sun'] = dict(at=[round(x / n, 4) for x in at], lit=[a, b, c, d], air=[e, f], colour=list(col)); s.write()
    if os.environ.get('DEBUG_DIR'):
        t = lambda a: Image.fromarray((np.clip(a, 0, 1) * 255).astype(np.uint8)).convert('RGB'); pic = s.plate.resize((s.w, s.h)); o = np.asarray(pic) * .45
        o[..., 2] += 130 * np.clip(s.water, 0, 1); o[..., 1] += 130 * np.clip(s.sway, 0, 1); o[..., 0] += 130 * np.clip(s.cloth, 0, 1); k = np.clip(s.sky + s.smoke, 0, 1)[..., None]; o = o + 75 * k
        c = Image.new('RGB', (s.w * 2 + 4, s.h)); c.paste(t(s.d / s.d.max()), (0, 0)); c.paste(Image.fromarray(o.clip(0, 255).astype(np.uint8)), (s.w + 4, 0)); ImageDraw.Draw(c).text((8, 8), id, fill=(255, 0, 0)); c.save(f"{os.environ['DEBUG_DIR']}/{id}.png")
    return id, os.path.getsize(f'{ROOT}/js/scenes/{id}.js') // 1024
if __name__ == '__main__':
    with Pool(4) as p:
        for id, kb in p.imap_unordered(run, sys.argv[1:] or list(ALL)): print(id, kb, 'KB')
