# Parked cars -> models/studio/car-*.glb (front = +Y, as before)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
TIRE, TRIM, CHR = '#1b1e24', '#2a2f39', '#c7ced8'
def wheel(b, x, y, r, w, rim='#c7ced8', n=12):
    s = 1 if x > 0 else -1; h = w / 2; X = lambda q: (x + s * q, y, r); ro = (0, 90 * s, 0)
    b.lathe([(r, -h), (r, h * .5), (r * .88, h), (r * .66, h), (r * .62, h * .72)], TIRE, X(0), n, ro)
    b.lathe([(r * .665, 0), (r * .65, .012), (r * .56, .013)], rim, X(h * .98), n, ro, 'P')
    b.cyl(X(h * .98 + .009), r * .56, .02, '#20242c', n, rot=ro)
    for i in range(5): a = i * 72 * D2R; b.box((x + s * (h * .98 + .008), y + math.cos(a) * r * .33, r + math.sin(a) * r * .33), (.05, r * .56, r * .2), rim, 0, rot=(i * 72, 0, 0), slot='P')
    b.cyl(X(h * .98 + .02), r * .19, .05, rim, 6, rot=ro, slot='P')
def arch(y0, r, z0, n=7): return [(y0 + r * math.cos(a), max(z0, r * math.sin(a) + r * .86)) for a in [math.pi * i / n for i in range(n + 1)]]
def body(b, col, prof_top, L, W, z0, wy, r, slot='P', bow=.16, tuck=.07):
    """side profile with real wheel arches, bowed nose and tail, sides tucked in towards the sills"""
    hl = L / 2; ra = r + .06; low = []
    for y in sorted(wy): low += arch(y, ra, z0)[::-1]
    pts = [(-hl + .05, z0)] + low + [(hl - .05, z0)] + prof_top; zt = max(z for _, z in prof_top); W2 = W / 2
    def warp(v):
        t = abs(v.x) / W2; v.y -= math.copysign(bow * t ** 2.4, v.y) * min(1, abs(v.y) / hl) ** 6
        k = (v.z - z0) / (zt - z0); v.x *= 1 - tuck * max(0, .42 - k) / .42 - .05 * max(0, k - .72) / .28
    b.prism(pts, W, col, axis='X', bev=.035, seg=1, slot=slot, cuts=5, warp=warp)
    for y in wy:   # dark wheel wells
        b.cyl((0, y, r), ra + .015, W - .24, '#14161b', 12, rot=(0, 90, 0))
def cabin(b, col, y0, y1, z0, z1, W, rake=(.5, .3), roofc=None, pill=(.5,), tw=.82, slot='P'):
    """glass house with a separate roof and thin painted pillars; y0 rear, y1 front"""
    W2 = W / 2; c = [(-W2, y0), (W2, y0), (W2, y1), (-W2, y1)]; t = [(-W2 * tw, y0 + rake[1]), (W2 * tw, y0 + rake[1]), (W2 * tw, y1 - rake[0]), (-W2 * tw, y1 - rake[0])]
    bm = bmesh.new(); v = [bm.verts.new((*p, z0)) for p in c] + [bm.verts.new((*p, z1)) for p in t]
    for f in ((0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7), (4, 5, 6, 7)): bm.faces.new([v[i] for i in f])
    b._add(bm, '#1c2c3f', 'W', .02, 1, (0, 0, 0), (0, 0, 0)); L = y1 - y0
    for i in range(4): b.bar((c[i][0] * 1.0, c[i][1], z0 - .01), (t[i][0] * 1.0, t[i][1], z1 + .01), .085, .085, col, slot, .02)
    for q in pill:   # door pillars
        ya, yb = y0 + L * q, y0 + rake[1] + (L - rake[0] - rake[1]) * q
        for s in (-1, 1): b.bar((s * W2, ya, z0 - .01), (s * W2 * tw, yb, z1 + .01), .075, .05, col, slot, .012)
    yc = (t[0][1] + t[2][1]) / 2; b.box((0, yc, z1 + .025), (W * tw + .1, t[2][1] - t[0][1] + .12, .085), roofc or col, .035, 2, slot=slot, top=(.93, .95))
def face(b, y, z, W, grille='#1a1d23', gw=.62, lamp='round', s=1, bump=TRIM):
    """lights, grille, bumpers and plates at the nose (s=1) or tail (s=-1)"""
    for x in (-1, 1):
        X = x * (W / 2 - .24)
        if s > 0:
            if lamp == 'round': b.cyl((X, y - .075, z), .115, .1, CHR, 10, rot=(90, 0, 0), slot='P'); b.cyl((X, y - .055, z), .092, .1, '#fff4d8', 10, rot=(90, 0, 0), slot='G')
            else: b.box((X, y - .085, z), (.36, .1, .13), TRIM, .02, rot=(0, 0, -x * 14)); b.box((X, y - .065, z), (.31, .1, .085), '#fff4d8', .015, rot=(0, 0, -x * 14), slot='G')
        else: b.box((X - x * .0, y + .07, z), (.34, .1, .15), '#8e1512', .02, rot=(0, 0, x * 12)); b.box((X - x * .02, y + .05, z), (.26, .1, .08), '#ff3b2e', .015, rot=(0, 0, x * 12))
    if s > 0:
        b.box((0, y - .02, z - .02), (W * gw - .3, .08, .17), grille, .02)
        for i in range(3): b.box((0, y + .025, z - .07 + i * .05), (W * gw - .38, .02, .018), CHR, 0, slot='P')
    b.box((0, y - s * .0, z - .26), (W * .93, .16, .16), bump, .045, 2); b.box((0, y + s * .087, z - .25), (.4, .02, .1), '#f2f4f7', .006); b.box((0, y + s * .1, z - .25), (.3, .014, .04), '#2b5fb8', 0)
def doors(b, W, z, ys, col=TRIM, hz=None):
    for s in (-1, 1):
        for y in ys: b.box((s * (W / 2 + .002), y, hz or z), (.035, .16, .035), CHR, .008, slot='P')
def mirrors(b, W, y, z, col, slot='P'):
    for s in (-1, 1): b.box((s * (W / 2 + .06), y, z), (.17, .1, .12), col, .03, slot=slot); b.box((s * (W / 2 + .065), y - .054, z), (.12, .015, .08), '#9fc4de', 0)
def base_car(col, L, W, H, z0, zb, wy, r, cab, top=None, roofc=None, bow=.16, lamp='round', gw=.66, tw=.8, rake=(.55, .4), pill=(.52,), rim=CHR, bump=TRIM):
    b = Kit(.015); hl = L / 2; zn = zb - .1
    prof = top or [(hl, z0 + .12), (hl - .01, zn - .1), (hl - .1, zn), (cab[1] + .02, zb), (cab[0] - .02, zb + .01), (-hl + .12, zb - .03), (-hl + .01, zb - .14), (-hl, z0 + .14)]
    body(b, col, prof, L, W, z0, wy, r, bow=bow)
    for s in (-1, 1): b.box((s * (W / 2 - .02), 0, z0 + .03), (.06, wy[1] - wy[0] - 2 * r - .2, .09), TRIM, .015)
    cabin(b, col, cab[0], cab[1], zb - .02, H, W * .9, rake, roofc, pill, tw)
    for x in (-1, 1):
        for y in wy: wheel(b, x * (W / 2 - .1), y, r, .22, rim)
    face(b, hl, (z0 + zn) / 2 + .1, W, lamp=lamp, gw=gw, bump=bump); face(b, -hl, (z0 + zb) / 2 + .08, W, s=-1, bump=bump)
    mirrors(b, W, cab[1] - .28, zb + .08, col); doors(b, W, zb - .1, (cab[0] + .5, cab[0] + 1.35)); return b
def sedan():
    b = base_car('#2f7fe0', 3.85, 1.72, 1.4, .24, .86, (-1.2, 1.2), .33, (-1.32, .82)); b.box((0, .0, .845), (.02, .02, .02), '#2f7fe0', 0, slot='P')
    b.rod((.55, -1.35, .86), (.62, -1.5, 1.3), .008, TRIM, 4); b.save('studio/car-sedan.glb', (1.94, 1.49, 4.03))
def taxi():
    b = base_car('#ffc21a', 3.88, 1.74, 1.42, .24, .87, (-1.2, 1.2), .33, (-1.32, .82), rim='#e9edf2')
    for s in (-1, 1):
        for i in range(12):
            for j in range(2):
                if (i + j) % 2: b.box((s * .858, -.72 + i * .13, .6 + j * .07), (.03, .13, .07), '#1c1f25', 0)
    b.box((0, -.2, 1.485), (.6, .24, .05), TRIM, .012); b.box((0, -.2, 1.58), (.54, .19, .17), '#fff2c4', .03, slot='G', top=(.86, .8))
    for s in (-1, 1): b.box((0, -.2 + s * .092, 1.57), (.34, .012, .06), '#1c1f25', 0, rot=(s * 6, 0, 0))
    b.save('studio/car-taxi.glb', (1.96, 1.67, 4.06))
def sport():
    b = base_car('#e8322f', 3.95, 1.84, 1.12, .18, .78, (-1.25, 1.27), .33, (-1.35, .55), lamp='slim', gw=.8, tw=.74, rake=(.75, .7), pill=(.42,), rim='#e2b13c',
        top=[(1.975, .3), (1.96, .52), (1.86, .655), (1.27, .765), (.6, .785), (-1.3, .8), (-1.86, .81), (-1.96, .68), (-1.975, .34)])
    for x in (-.17, .17): b.box((x, .93, .785), (.15, .66, .03), '#ffffff', 0, rot=(-1.7, 0, 0), slot='P'); b.box((x, 1.56, .72), (.15, .56, .03), '#ffffff', 0, rot=(-10.5, 0, 0), slot='P'); b.box((x, -.42, 1.19), (.15, .95, .02), '#ffffff', 0, slot='P')
    for x in (-.6, .6): b.box((x, -1.7, .87), (.05, .18, .24), TRIM, .012)
    b.box((0, -1.76, 1.01), (1.7, .32, .05), '#e8322f', .018, rot=(6, 0, 0), slot='P')
    for x in (-.86, .86): b.box((x, -1.76, 1.02), (.04, .36, .15), TRIM, .012)
    for x in (-.42, -.28, .28, .42): b.cyl((x, -2.02, .27), .055, .12, CHR, 10, rot=(90, 0, 0), slot='P')
    b.box((0, 1.98, .2), (1.6, .2, .04), TRIM, .01)
    for s in (-1, 1): b.prism([(-.78, .44), (-.45, .4), (-.5, .6), (-.74, .62)], .03, TRIM, (s * .915, 0, 0), axis='X', bev=.006)
    b.save('studio/car-sport.glb', (2.06, 1.23, 4.14))
def suv():
    b = base_car('#25745f', 4.05, 1.86, 1.66, .34, 1.0, (-1.27, 1.27), .39, (-1.9, .85), tw=.88, rake=(.42, .14), pill=(.34, .66), gw=.72,
        top=[(2.02, .46), (2.01, .88), (1.92, .95), (.87, 1.0), (-1.9, 1.01), (-2.0, .95), (-2.02, .5)])
    for s in (-1, 1):
        b.box((s * .66, -.45, 1.78), (.05, 1.9, .05), CHR, .012, slot='P')
        for y in (-1.2, .3): b.box((s * .66, y, 1.74), (.06, .1, .07), TRIM, 0)
        for y in (-1.27, 1.27): b.tube([(s * .92, y + .5 * math.cos(a), .4 + .5 * math.sin(a) * .98) for a in [math.pi * i / 6 for i in range(7)]], .04, TRIM, 5)
    b.box((-.25, -.5, 1.8), (.75, 1.1, .12), '#e8a13c', .03); b.box((.42, -.6, 1.795), (.4, .8, .11), '#c7502f', .03)
    b.cyl((0, -2.12, .92), .33, .17, TIRE, 16, rot=(90, 0, 0), bev=.03); b.cyl((0, -2.215, .92), .23, .04, '#25745f', 16, rot=(90, 0, 0), slot='P'); b.save('studio/car-suv.glb', (2.08, 1.81, 4.32))
def police():
    b = base_car('#1f2a3d', 3.95, 1.76, 1.4, .25, .87, (-1.22, 1.22), .34, (-1.36, .82), roofc='#f4f6f9', rim='#e9edf2')
    for s in (-1, 1): b.box((s * .872, -.12, .6), (.03, 1.42, .42), '#f4f6f9', .01, slot='P'); b.box((s * .888, -.12, .6), (.02, .5, .1), '#2f6fd0', 0); b.lathe([(.1, 0), (.1, .02)], '#f2c230', (s * .885, .42, .62), 5, (0, 90 * s, 0))
    for x in (-.36, .36): b.box((x, 2.06, .52), (.07, .12, .42), TRIM, .015)
    for z in (.42, .62): b.box((0, 2.11, z), (.86, .06, .07), TRIM, .015)
    b.box((0, -.2, 1.485), (1.06, .26, .05), TRIM, .012); b.box((-.3, -.2, 1.565), (.4, .22, .12), '#ff2d2d', .035, slot='P'); b.box((.3, -.2, 1.565), (.4, .22, .12), '#2f86ff', .035, slot='P'); b.box((0, -.2, 1.55), (.16, .2, .09), '#f4f6f9', .02)
    b.rod((.55, -1.45, .86), (.6, -1.55, 1.35), .009, TRIM, 4); b.save('studio/car-police.glb', (1.98, 1.65, 4.19))
def van():
    b = Kit(.015); L, W = 4.25, 1.84; hl = L / 2; wy = (-1.3, 1.3); r = .35; T, C = '#19a796', '#f3efe3'
    body(b, T, [(hl, .42), (hl, .82), (hl - .1, .94), (-hl + .03, .94), (-hl, .84), (-hl, .4)], L, W, .3, wy, r, bow=.2)
    def warp(v): t = abs(v.x) / (W / 2); v.y -= math.copysign(.2 * t ** 2.4, v.y) * min(1, abs(v.y) / hl) ** 6; v.x *= 1 - .1 * (v.z - .9) / .9
    b.prism([(-hl + .05, .91), (hl - .12, .91), (hl - .42, 1.42), (hl - .62, 1.7), (hl - .85, 1.78), (-hl + .2, 1.78), (-hl + .07, 1.68)], W * .985, C, axis='X', bev=.05, seg=2, slot='P', cuts=5, warp=warp)
    b.box((0, hl - .31, 1.28), (1.46, .05, .56), '#1c2c3f', .015, rot=(30, 0, 0), slot='W'); b.box((0, -hl + .06, 1.36), (1.3, .05, .42), '#1c2c3f', .015, slot='W', rot=(-4, 0, 0))
    for s in (-1, 1):
        for y, w in ((1.02, .7), (.22, .74), (-.6, .74), (-1.4, .7)): b.box((s * .872, y, 1.34), (.03, w + .1, .5), CHR, .015, rot=(0, -s * 5.6, 0), slot='P'); b.box((s * .885, y, 1.34), (.03, w, .4), '#1c2c3f', .012, rot=(0, -s * 5.6, 0), slot='W')
        b.box((s * .915, 0, .95), (.05, 3.7, .05), CHR, .012, slot='P'); b.box((s * .95, .62, 1.02), (.035, .16, .035), CHR, 0, slot='P')
        for y in wy: wheel(b, s * (W / 2 - .1), y, r, .23, '#f3efe3')
    face(b, hl, .7, W, gw=.4); face(b, -hl, .7, W, s=-1); b.cyl((0, hl + .02, .76), .15, .05, CHR, 16, rot=(90, 0, 0), slot='P'); b.cyl((0, hl + .05, .76), .1, .03, T, 16, rot=(90, 0, 0), slot='P'); mirrors(b, W, hl - .5, 1.12, C)
    b.box((0, -.4, 1.84), (1.3, 2.0, .035), WD, .01); [b.box((x, -.4, 1.875), (.12, 2.1, .03), CHR, 0, slot='P') for x in (-.55, .55)]
    b.save('studio/car-van.glb', (1.96, 1.84, 4.43))
WD = '#b9763a'
def truck():
    b = Kit(.02); L, W = 4.5, 1.92; hl = L / 2; O = '#f07f22'; wy = (-1.45, 1.35); r = .39
    b.box((0, -.1, .5), (1.2, 4.2, .2), TRIM, .02)
    def warp(v): t = abs(v.x) / .94; v.y -= .13 * t ** 2.4 if v.y > 1.6 else 0; v.x *= 1 - .07 * max(0, v.z - 1.15) / .75
    b.prism([(.72, .5)] + [(p[0], p[1]) for p in arch(1.35, r + .08, .5, 6)[::-1]] + [(hl, .5), (hl, 1.12), (hl - .08, 1.22), (hl - .34, 1.86), (hl - .46, 1.92), (.78, 1.92), (.72, 1.86)], 1.88, O, axis='X', bev=.04, seg=2, slot='P', cuts=5, warp=warp)
    b.cyl((0, 1.35, r), r + .09, 1.6, '#14161b', 12, rot=(0, 90, 0))
    b.box((0, hl - .17, 1.54), (1.52, .05, .54), '#1c2c3f', .015, rot=(22, 0, 0), slot='W')
    for s in (-1, 1):
        b.prism([(.95, 1.28), (1.92, 1.28), (1.72, 1.76), (.95, 1.76)], .03, '#1c2c3f', (s * .925, 0, 0), axis='X', bev=.01, slot='W', rot=(0, -s * 5, 0)); b.box((s * .95, .98, 1.14), (.035, .15, .035), CHR, 0, slot='P')
        b.box((s * .77, .4, .5), (.32, .7, .3), CHR, .04, slot='P'); b.box((s * .8, -.42, .5), (.31, .6, .26), TRIM, .03)
        for y in wy: wheel(b, s * (W / 2 - .12), y, r, .26)
        b.box((s * .8, -1.45, .86), (.24, 1.0, .05), TRIM, .012)
    b.box((0, -.82, 1.44), (1.9, 2.86, 1.3), '#f4f2ea', .04, 2)   # cargo box with ribs, stripe and roller door
    for s in (-1, 1):
        b.box((s * .955, -.82, 1.52), (.03, 2.78, .3), O, 0); b.box((s * .963, -.82, 1.3), (.03, 2.78, .07), '#2f6fd0', 0)
        for y in (-2.2, .56): b.box((s * .955, y, 1.44), (.06, .07, 1.3), CHR, .01, slot='P')
        b.box((s * .955, -.82, 2.075), (.05, 2.86, .05), CHR, 0, slot='P'); b.box((s * .955, -.82, .81), (.05, 2.86, .05), CHR, 0, slot='P')
    b.box((0, -2.26, 1.44), (1.6, .03, 1.12), '#cfd6df', 0)
    for i in range(5): b.box((0, -2.28, 1.0 + i * .22), (1.6, .03, .03), '#8d98a8', 0)
    b.box((0, .75, 2.02), (1.4, .5, .18), O, .06, slot='P', top=(.9, .5)); [b.cyl((x, 1.25, 1.95), .045, .05, '#ffb21e', 8, slot='G') for x in (-.5, 0, .5)]
    face(b, hl, .84, W, gw=.7); [b.box((x, -2.3, .7), (.3, .06, .12), '#ff3b2e', .015) for x in (-.72, .72)]; b.box((0, -2.28, .56), (1.8, .1, .12), TRIM, .02); mirrors(b, W, 1.6, 1.36, TRIM, 'B')
    b.save('studio/car-truck.glb', (2.02, 2.17, 4.65))
if __name__ == '__main__':
    want = sys.argv[1:]
    for f in (sedan, taxi, sport, suv, police, van, truck):
        if not want or f.__name__ in want: f()
