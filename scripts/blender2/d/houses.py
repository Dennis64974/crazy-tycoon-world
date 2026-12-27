# Houses and industrial lots -> models/studio (front = -Y / glTF +Z, the side that faces the road)
import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
CR, WHT, STN, GLS = '#f2e6cc', '#fbfaf4', '#a69c8b', '#35536e'
def side(b, f, at, rz):   # draw f in a local frame: x right, y = out of the wall, z up
    n0 = len(b.parts); f(); m = Matrix.Translation(Vector(at)) @ Matrix.Rotation(rz * D2R, 4, 'Z')
    for p in b.parts[n0:]: bmesh.ops.transform(p[0], matrix=m, verts=p[0].verts)
def window(b, at, w, h, rz=0, shut=None, box=False, warm=False, cross=True, fr=WHT):
    def f():
        b.box((0, -.02, 0), (w + .16, .09, h + .16), fr, .012); b.box((0, -.052, 0), (w, .05, h), '#ffdf9a' if warm else GLS, 0, slot='W')
        if cross: b.box((0, -.075, 0), (.045, .05, h), fr, 0); b.box((0, -.071, h * .12), (w, .05, .045), fr, 0)
        b.box((0, -.08, -h / 2 - .1), (w + .26, .18, .07), fr, .012)
        if shut:
            for s in (-1, 1):
                b.box((s * (w / 2 + .24), -.03, 0), (.28, .07, h + .1), shut, .012)
                for i in range(3): b.box((s * (w / 2 + .24), -.07, (i - 1) * h * .3), (.2, .02, h * .2), shut, 0)
        if box:
            b.box((0, -.2, -h / 2 - .2), (w + .1, .22, .2), '#9c5f2c', .02)
            for i in range(5): x = (i / 4 - .5) * w; b.ico((x, -.22, -h / 2 - .07), .12, '#3c9a45', 1); b.ico((x, -.26, -h / 2 + .01), .055, ('#ff6f7d', '#ffd84a', '#ff9ad0')[i % 3], 1)
    side(b, f, at, rz)
def door(b, at, w, h, col, rz=0, panes=True):
    def f():
        b.box((0, -.02, h / 2), (w + .2, .1, h + .12), WHT, .012); b.box((0, -.055, h / 2 - .01), (w, .06, h - .04), col, .012)
        for i in (0, 1):
            for s in (-1, 1): b.box((s * w * .23, -.09, h * (.2 + i * .28)), (w * .3, .02, h * .2), col, .008)
        if panes: b.box((0, -.088, h * .8), (w * .7, .025, h * .2), '#ffdf9a', 0, slot='W')
        b.ico((w * .36, -.12, h * .46), .045, '#f2c230', 1, slot='M')
    side(b, f, at, rz)
def shingles(b, p0, p1, y0, y1, col, col2, n=5, th=.09):
    """roof slope from the eave p0=(x,z) up to the ridge p1, along y: overlapping rows of tiles"""
    (x0, z0), (x1, z1) = p0, p1; dx, dz = x1 - x0, z1 - z0; L = math.hypot(dx, dz); s = 1 if dx > 0 else -1; a = math.atan2(dz, abs(dx)) / D2R
    for i in range(n):
        t = (i + .5) / n; b.box((x0 + dx * t, (y0 + y1) / 2, z0 + dz * t + .015), (L / n + .07, y1 - y0 - (.05 if i % 2 else 0), th), col if i % 2 else col2, .018, rot=(0, -s * (a - 3.2), 0))
def chimney(b, x, y, z0, z1, w=.56):
    b.box((x, y, (z0 + z1) / 2), (w, w, z1 - z0), '#b0543c', .02); b.box((x, y, z1 - .04), (w + .14, w + .14, .12), '#d9cdb8', .02); b.cyl((x, y, z1 + .1), w * .24, .2, '#c96a48', 8, r2=w * .2)
    for i in range(4): b.box((x + (.09 if i % 2 else -.09), y - w / 2 - .005, z1 - .25 - i * .2), (.2, .03, .09), '#c96a50', 0)
def lampw(b, at): b.box(at, (.1, .12, .2), '#2b3340', .015); b.box((at[0], at[1] - .055, at[2] - .01), (.07, .06, .12), '#ffe9b0', 0, slot='G')
def house_a():   # cottage: red gable roof, porch with posts, shutters and flower boxes
    b = Kit(.02); T1, T2, SH = '#c9492f', '#b23d27', '#3f8fae'
    b.box((0, .15, .18), (4.6, 3.86, .36), STN, .03); b.prism([(-2.1, .3), (2.1, .3), (2.1, 2.72), (0, 4.14), (-2.1, 2.72)], 3.5, CR, (0, .2, 0), bev=.03)
    for x in (-2.1, 2.1):
        for y in (-1.55, 1.95): b.box((x, y, 1.5), (.16, .16, 2.35), WHT, .015)
    for s in (-1, 1): shingles(b, (s * 2.5, 2.5), (0, 4.28), -1.85, 2.25, T1, T2)
    b.box((0, .2, 4.3), (.3, 4.16, .14), T2, .04)
    for y in (-1.83, 2.23):
        for s in (-1, 1): b.bar((s * 2.47, y, 2.42), (s * .02, y, 4.16), .09, .2, WHT)
    chimney(b, 1.25, .95, 3.0, 4.42)
    door(b, (-.85, -1.56, .36), .82, 1.72, '#2f7f8f'); b.box((-.85, -1.92, .17), (1.7, .74, .34), '#c9bfae', .02); b.box((-.85, -2.27, .08), (1.1, .3, .16), '#b5aa97', .02)
    for x in (-1.6, -.1): b.box((x, -2.15, 1.3), (.1, .1, 1.95), WHT, .012)
    for i in range(3): b.box((-.85, -1.72 - i * .24, 2.43 - i * .075), (1.9, .28, .08), T1 if i % 2 else T2, .015, rot=(14, 0, 0))
    b.box((-.85, -2.16, 2.24), (1.66, .1, .1), WHT, .01)
    window(b, (.98, -1.56, 1.5), .98, .92, shut=SH, box=True, warm=True); window(b, (0, 1.96, 1.5), 1.2, .92, 180, shut=SH); window(b, (2.12, .3, 1.5), .95, .92, 90, box=True); window(b, (-2.12, .3, 1.5), .95, .92, -90)
    b.cyl((0, -1.6, 3.3), .27, .1, WHT, 14, rot=(90, 0, 0)); b.cyl((0, -1.64, 3.3), .2, .06, GLS, 14, rot=(90, 0, 0), slot='W'); lampw(b, (-.22, -1.6, 1.85))
    for x, r in ((.6, .26), (1.1, .3), (1.62, .25), (2.0, .2)): b.ico((x, -1.9, .32), r, '#ffffff', 2, (1, .8, .9), noise=.1, grad=('#1f6a35', '#62b84a'), seed=x)
    b.save('studio/house-a.glb', (5.07, 4.5, 4.74), ao=.15)
def house_b():   # two floors: bay window, balcony, hipped roof with a dormer
    b = Kit(.02); W, T1, T2 = '#9fc3b4', '#3d4f68', '#33435a'
    b.box((0, .2, .18), (4.66, 4.3, .36), STN, .03); b.box((0, .3, 2.5), (4.3, 3.9, 4.4), W, .03); b.box((0, .3, .72), (4.38, 3.98, .7), '#c77d5b', .02); b.box((0, .3, 2.6), (4.46, 4.06, .16), WHT, .02)
    for x in (-2.15, 2.15):
        for y in (-1.65, 2.25): b.box((x, y, 2.55), (.17, .17, 4.15), WHT, .015)
    for i in range(5): t = i / 5; b.box((0, .25, 4.78 + i * .16), (4.84 - 2.9 * t, 4.44 - 2.9 * t, .2), T1 if i % 2 else T2, .02, top=(.87, .86))
    b.box((0, .3, 4.62), (4.72, 4.32, .1), WHT, .02); b.box((0, .25, 5.6), (1.7, 1.3, .1), T2, .03)
    b.box((0, -1.35, 5.0), (1.1, .9, .75), W, .02); window(b, (0, -1.81, 5.0), .55, .45, warm=True)
    for s in (-1, 1): b.box((s * .32, -1.38, 5.43), (.78, 1.05, .08), T1, .015, rot=(0, s * 32, 0))
    chimney(b, 1.35, 1.2, 4.7, 5.5, .5)
    door(b, (-1.1, -1.66, .36), .86, 1.78, '#d95540'); b.box((-1.1, -2.0, .17), (1.3, .7, .34), '#c9bfae', .02)
    b.box((-1.1, -2.05, 2.62), (1.9, .95, .14), WHT, .02)   # balcony over the door
    for x in (-1.95, -.25): b.box((x, -2.42, 1.42), (.11, .11, 2.3), WHT, .012)
    b.box((-1.1, -2.46, 3.22), (1.9, .07, .07), WHT, .012)
    for s in (-1.98, -.22): b.box((s, -2.06, 3.22), (.07, .8, .07), WHT, .012)
    for i in range(8): b.box((-1.98 + i * .2514, -2.46, 2.94), (.045, .045, .52), WHT, 0)
    window(b, (-1.1, -1.66, 3.5), .8, 1.3, warm=True)
    b.prism([(-.72, 0), (-.45, -.5), (.45, -.5), (.72, 0)], 1.75, WHT, (1.05, -1.62, 1.35), axis='Z', bev=.02); b.box((1.05, -2.13, 1.5), (.74, .03, 1.0), '#ffdf9a', 0, slot='W'); b.box((1.05, -2.15, 1.5), (.05, .03, 1.0), WHT, 0)
    for s in (-1, 1): b.box((1.05 + s * .6, -1.9, 1.5), (.34, .03, 1.0), GLS, 0, slot='W', rot=(0, 0, s * 61.6))
    b.prism([(-.86, .02), (-.52, -.6), (.52, -.6), (.86, .02)], .16, T1, (1.05, -1.62, 2.3), axis='Z', bev=.03)
    window(b, (1.05, -1.66, 3.55), 1.05, 1.0, shut='#3d4f68', box=True)
    for z in (1.6, 3.55): window(b, (2.16, .3, z), 1.0, .95, 90); window(b, (-2.16, .3, z), 1.0, .95, -90); window(b, (0, 2.26, z), 1.2, .95, 180, shut='#3d4f68')
    lampw(b, (-.48, -1.7, 1.95)); b.save('studio/house-b.glb', (4.86, 5.63, 5.05), ao=.15)
def house_c():   # modern: two offset boxes, big glass, timber wall, roof terrace
    b = Kit(.025); W, T, D = '#f4f1e8', '#b9763a', '#39424f'
    b.box((0, .1, .14), (5.1, 4.7, .28), STN, .03); b.box((0, .25, 1.6), (4.7, 4.1, 2.72), W, .03); b.box((0, .22, 3.02), (5.1, 4.5, .18), D, .025)
    b.box((.85, .55, 4.0), (2.95, 3.0, 1.9), W, .03); b.box((.85, .5, 5.0), (3.4, 3.5, .18), D, .025)
    for i in range(9): b.box((-2.1 + i * .17, -1.83, 1.6), (.14, .08, 2.6), T if i % 2 else '#a5662f', .01)   # timber cladding round the door
    door(b, (-1.42, -1.88, .28), .86, 1.95, '#2b3340', panes=False); b.box((-1.18, -1.98, 1.3), (.05, .05, .9), '#c7ced8', 0, slot='M')
    b.box((.95, -1.8, 1.5), (2.5, .1, 2.0), D, .015); b.box((.95, -1.84, 1.5), (2.34, .08, 1.84), GLS, 0, slot='W'); [b.box((.95 + x, -1.87, 1.5), (.06, .06, 1.84), D, 0) for x in (-.4, .4)]; b.box((.95, -1.868, 2.05), (2.34, .055, .05), D, 0)
    b.box((-1.3, -2.05, 2.72), (2.2, .85, .1), D, .02); b.box((-.33, -2.36, 1.5), (.09, .09, 2.4), '#c7ced8', .01, slot='M')
    b.box((.85, -.93, 4.05), (1.9, .1, 1.2), D, .015); b.box((.85, -.97, 4.05), (1.76, .08, 1.06), '#ffdf9a', 0, slot='W'); b.box((.85, -1.0, 4.05), (.06, .06, 1.06), D, 0)
    window(b, (2.36, .8, 1.6), 1.2, 1.0, 90, cross=False, fr=D); window(b, (-2.36, .4, 1.6), 1.5, .7, -90, cross=False, fr=D); window(b, (.3, 2.31, 1.6), 1.8, .9, 180, cross=False, fr=D); window(b, (2.34, .6, 4.05), 1.1, .7, 90, cross=False, fr=D)
    # roof terrace: glass rail, plants, sun lounger
    b.box((-1.65, -1.88, 3.42), (1.5, .04, .55), '#9fd0e6', 0, slot='W'); b.box((-1.65, -1.88, 3.72), (1.56, .06, .05), '#c7ced8', 0, slot='M'); b.box((-2.4, .0, 3.42), (.04, 3.7, .55), '#9fd0e6', 0, slot='W'); b.box((-2.4, 0, 3.72), (.06, 3.76, .05), '#c7ced8', 0, slot='M')
    b.box((-1.75, .2, 3.3), (.6, 1.3, .1), '#e9a13b', .03); b.box((-1.75, .95, 3.5), (.6, .5, .09), '#e9a13b', .03, rot=(38, 0, 0))
    for y in (1.55, -1.3): b.box((-1.9, y, 3.28), (.5, .5, .34), D, .03, top=(1.15, 1.15)); b.ico((-1.9, y, 3.68), .36, '#ffffff', 2, noise=.1, grad=('#1f6a35', '#62b84a'), seed=y)
    b.box((1.5, 1.1, 5.2), (.8, .6, .28), '#c7ced8', .03, slot='M'); b.prism([(-.55, 0), (.55, 0), (.55, .05), (-.55, .4)], 1.5, '#23406e', (.3, .6, 5.1), axis='X', bev=.012)
    b.box((-1.42, -2.22, .1), (1.3, .5, .2), '#c9bfae', .02)
    for x in (.1, .7, 1.3, 1.9): b.ico((x, -2.08, .38), .23, '#ffffff', 2, (1, .8, 1.0), noise=.1, grad=('#1f6a35', '#62b84a'), seed=x)
    b.save('studio/house-c.glb', (5.33, 5.13, 5.08), ao=.15)
# ---- industry
STL, SD, YEL = '#a9b4c2', '#4a5668', '#f5b52a'
def container(path, c1, c2, badge):
    b = Kit(.02); L, W, H = 5.88, 2.48, 2.58
    b.box((0, 0, H / 2), (W - .16, L - .16, H - .16), c1, 0)
    for s in (-1, 1):
        for i in range(13): b.box((s * (W / 2 - .075), -L / 2 + .42 + i * .42, H / 2), (.07, .2, H - .3), c1 if i % 2 else c2, .02)
        for t in (-1, 1): b.box((s * (W / 2 - .07), t * (L / 2 - .07), H / 2), (.14, .14, H - .02), c2, .02)
        b.box((s * (W / 2 - .06), 0, .1), (.1, L - .2, .17), c2, .015); b.box((s * (W / 2 - .06), 0, H - .08), (.1, L - .2, .13), c2, .015)
        for t in (-1, 1): [b.box((s * (W / 2 - .1), t * (L / 2 - .1), z), (.2, .2, .16), STL, .02, slot='M') for z in (.08, H - .08)]
    for i in range(7): b.box((0, -L / 2 + .55 + i * .795, H - .07), (W - .3, .4, .06), c2, .02)
    y = -L / 2 + .06   # doors at the front
    for s in (-1, 1):
        b.box((s * .56, y, H / 2), (1.08, .06, H - .3), c1, .02); [b.box((s * .56, y - .035, H / 2 + (i - 1) * .7), (.9, .03, .5), c2, .012) for i in range(3)]
        for x in (.3, .8): b.cyl((s * x, y - .075, H / 2), .024, H - .34, STL, 6, slot='M'); [b.box((s * x, y - .06, z), (.09, .06, .07), SD, 0) for z in (.42, H - .42)]
        b.box((s * .42, y - .1, 1.05), (.26, .03, .05), STL, .008, slot='M')
    b.box((0, L / 2 - .06, H / 2), (W - .3, .06, H - .3), c2, .02)
    for s in (-1, 1): b.box((s * (W / 2 + .003), .9, 1.75), (.02, 1.7, .62), badge, 0); b.prism([(-.24, 0), (0, .24), (.24, 0), (0, -.24)], .02, c1, (s * (W / 2 + .014), .5, 1.75), axis='X', bev=0); b.box((s * (W / 2 + .014), 1.25, 1.83), (.02, .7, .1), c1, 0); b.box((s * (W / 2 + .014), 1.15, 1.63), (.02, .5, .08), c1, 0)
    b.save(path, (2.48, 2.58, 5.88), ao=.18)
def containers(): container('studio/ind-container-a.glb', '#2f7fd0', '#2566ad', '#f4f2ea'); container('studio/ind-container-b.glb', '#ee7a2b', '#cf6220', '#f4f2ea'); container('studio/ind-container-c.glb', '#2f9a5c', '#247c49', '#f5c93c')
def ladder(b, x, y, z0, z1, w=.36, step=.42):
    for s in (-1, 1): b.box((x + s * w / 2, y, (z0 + z1) / 2), (.04, .04, z1 - z0), YEL, 0)
    for i in range(int((z1 - z0) / step)): b.box((x, y, z0 + .2 + i * step), (w, .035, .035), YEL, 0)
def railing(b, R, z, n=12, h=.8, col=YEL):
    b.torus((0, 0, z + h), R, .035, col, n, 5); b.torus((0, 0, z + h * .5), R, .025, col, n, 4)
    for i in range(n): a = i / n * math.tau; b.box((R * math.cos(a), R * math.sin(a), z + h / 2), (.045, .045, h), col, 0)
def watertower():
    b = Kit(.02); q = 1.55
    for sx in (-1, 1):
        for sy in (-1, 1): b.box((sx * 2.0, sy * 2.0, .16), (.62, .62, .32), '#b9b2a4', .03); b.bar((sx * 2.0, sy * 2.0, .3), (sx * 1.25, sy * 1.25, 6.7), .2, .2, SD)
    P = lambda z: 2.0 - .75 * (z - .3) / 6.4
    for z0, z1 in ((.5, 3.3), (3.3, 6.2)):
        a, c = P(z0), P(z1)
        for k in range(4):
            s0, s1 = ((-1, -1), (1, -1), (1, 1), (-1, 1))[k], ((1, -1), (1, 1), (-1, 1), (-1, -1))[k]; b.bar((s0[0] * a, s0[1] * a, z0), (s1[0] * c, s1[1] * c, z1), .06, .06, STL, 'M'); b.bar((s1[0] * a, s1[1] * a, z0), (s0[0] * c, s0[1] * c, z1), .06, .06, STL, 'M'); b.bar((s0[0] * c, s0[1] * c, z1), (s1[0] * c, s1[1] * c, z1), .11, .11, SD)
    b.cyl((0, 0, 3.4), .16, 6.6, STL, 8, slot='M'); b.lathe([(2.0, 6.62), (2.15, 6.7), (2.15, 6.82), (2.0, 6.86)], SD, n=16); railing(b, 2.06, 6.84, 16, .72)
    b.lathe([(.5, 6.6), (1.62, 6.9), (1.66, 7.1), (1.66, 9.25)], '#e9edf0', n=20); b.lathe([(1.69, 7.7), (1.69, 8.65)], '#2f7fd0', n=20)
    for z in (7.15, 7.68, 8.67, 9.2): b.torus((0, 0, z), 1.69, .045, STL, 20, 5, slot='M')
    b.lathe([(1.86, 9.22), (1.88, 9.32), (1.0, 9.95), (.3, 10.3), (.16, 10.34)], '#d9482f', n=20); b.lathe([(.16, 10.3), (.16, 10.45), (.08, 10.5), (.05, 10.72), (0, 10.73)], YEL, n=8)
    for i in range(3): b.lathe([(0, .0), (.13, .16), (.18, .34), (.1, .5), (0, .62)], '#ffffff', ((i - 1) * .52, -1.66 + abs(i - 1) * .07, 7.87), 8)   # three water drops
    ladder(b, 0, -1.98, .3, 7.4); b.save('studio/ind-watertower.glb', (4.3, 10.73, 4.3), ao=.12)
def windmill():
    b = Kit(.02); b.lathe([(1.2, 0), (1.25, .1), (1.2, .28), (.62, .36)], '#b9b2a4', n=16); b.lathe([(.46, .3), (.42, 1.2), (.26, 9.0)], WHT, n=16); b.lathe([(.47, .32), (.463, .6)], '#d9482f', n=16); b.lathe([(.315, 7.0), (.3, 7.6)], '#d9482f', n=16)
    b.box((0, -.42, .95), (.42, .1, 1.0), SD, .03); b.box((0, .1, 9.2), (.62, 1.5, .62), WHT, .12, 2); b.box((0, .3, 9.55), (.3, .5, .1), '#d9482f', .02); b.cyl((0, .7, 9.62), .03, .3, SD, 5)
    b.lathe([(.32, 0), (.32, .2), (.2, .42), (0, .52)], '#d9482f', (0, -.62, 9.2), 14, (90, 0, 0))
    for i in range(3):
        a = 90 + i * 120; c, s = math.cos(a * D2R), math.sin(a * D2R); n0 = len(b.parts)
        b.prism([(-.1, .2), (.12, .2), (.34, .8), (.2, 2.6), (.05, 3.72), (-.05, 3.72), (-.1, 1.0)], .07, WHT, (0, 0, 0), bev=.02); b.prism([(-.098, 2.95), (.185, 2.95), (.122, 3.4), (-.08, 3.4)], .09, '#d9482f', (0, 0, 0), bev=0)
        m = Matrix.Translation((0, -.78, 9.2)) @ Matrix.Rotation((a - 90) * -D2R, 4, 'Y') @ Matrix.Rotation(9 * D2R, 4, 'Z')
        for p in b.parts[n0:]: bmesh.ops.transform(p[0], matrix=m, verts=p[0].verts)
    b.save('studio/ind-windmill.glb', (5.93, 13.06, 2.87), ao=.1)
def tank():
    b = Kit(.02); b.box((0, 0, .1), (3.3, 3.08, .2), '#b9b2a4', .03)
    for x in (-.85, .85):
        for y in (-.8, .8): b.box((x, y, .5), (.2, .2, .7), SD, .02); b.box((x, y, .24), (.36, .36, .07), SD, 0)
    b.lathe([(0, .5), (.7, .58), (1.12, .8), (1.22, 1.05), (1.22, 3.5), (1.1, 3.82), (.7, 4.08), (.24, 4.16)], '#e6ebee', n=20)
    for z in (1.08, 3.46): b.torus((0, 0, z), 1.23, .05, STL, 20, 5, slot='M')
    b.lathe([(1.245, 1.9), (1.245, 2.55)], YEL, n=20); b.lathe([(1.235, 2.62), (1.235, 2.72)], '#2f7fd0', n=20); b.lathe([(.3, 4.1), (.3, 4.28), (.2, 4.36), (0, 4.47)], '#d9482f', n=12)
    b.box((0, -1.24, 2.225), (.5, .04, .5), '#1c1f24', .01, rot=(0, 45, 0)); b.box((0, -1.262, 2.225), (.4, .03, .4), '#ffd23c', .008, rot=(0, 45, 0)); b.prism([(-.05, -.15), (.07, .0), (.0, .02), (.06, .17), (-.08, .0), (.0, -.02)], .02, '#1c1f24', (0, -1.285, 2.225), bev=0)
    b.tube([(1.0, .3, .75), (1.45, .3, .75), (1.45, .3, 1.9), (1.45, .3, 2.1), (1.15, .3, 2.1)], .09, '#d9482f', 8); b.torus((1.45, .3, 1.35), .2, .03, YEL, 12, 5, (0, 90, 0)); b.cyl((1.45, .3, 1.35), .13, .16, SD, 8)
    b.tube([(.5, -.9, .7), (.5, -1.4, .7), (.5, -1.4, .2)], .08, STL, 8, 'M'); b.box((-1.3, -1.1, .62), (.45, .35, .85), '#2f7fd0', .03); b.cyl((-1.3, -1.29, .85), .11, .04, WHT, 12, rot=(90, 0, 0)); b.box((-1.27, -1.315, .87), (.025, .02, .1), '#d9482f', 0, rot=(0, 30, 0))
    ladder(b, 0, 1.3, .3, 4.0, .4); b.save('studio/ind-tank.glb', (3.31, 4.47, 3.10), ao=.15)
def chimney_():
    b = Kit(.025); b.box((0, 0, .12), (2.6, 2.6, .24), '#b9b2a4', .03); b.box((0, 0, 1.2), (2.0, 2.0, 2.0), '#b0543c', .04, top=(.88, .88)); b.box((0, 0, 2.3), (2.0, 2.0, .22), '#e6dcc8', .03)
    for i, z in enumerate((.62, 1.02, 1.42, 1.82)):
        for s in (-1, 1): b.box((s * .3 if i % 2 else 0, s * (1.005 - (z - .2) * .06), z), (.56, .05, .16), '#c4654b', 0); b.box((s * (1.005 - (z - .2) * .06), s * .3 if i % 2 else 0, z), (.05, .56, .16), '#c4654b', 0)
    b.box((0, -1.02, .75), (.72, .12, 1.05), SD, .03); b.box((0, -1.08, .62), (.5, .05, .5), '#ffb030', 0, slot='G')
    R = lambda z: .82 - .28 * (z - 2.4) / 6.3; zz = [2.4, 4.0, 5.3, 6.5, 7.6, 8.7]
    for i in range(5): b.lathe([(R(zz[i]), zz[i]), (R(zz[i + 1]), zz[i + 1])], '#e9edf0' if i % 2 == 0 else '#d9482f', n=16)
    for z in zz[1:5]: b.torus((0, 0, z), R(z) + .015, .045, SD, 16, 5)
    b.lathe([(.6, 8.6), (.7, 8.72), (.7, 8.95), (.6, 9.02), (.5, 9.04), (.42, 8.9)], SD, n=16); b.lathe([(1.05, 6.4), (1.1, 6.46), (1.05, 6.52)], SD, n=16); railing(b, 1.02, 6.5, 12, .55); ladder(b, 0, 1.0, 2.4, 6.5, .34)
    b.cyl((.62, 0, 8.86), .07, .12, '#ff4433', 8, slot='R'); b.cyl((-.62, 0, 8.86), .07, .12, '#ff4433', 8, slot='R'); b.save('studio/ind-chimney.glb', (2.6, 9.09, 2.77), ao=.12)
def solar():
    b = Kit(.012); A = 24; c, s = math.cos(A * D2R), math.sin(A * D2R)
    for x in (-1.2, 0, 1.2): b.box((x, .05, .08), (.4, 1.5, .16), '#b9b2a4', .02); b.box((x, .48, .55), (.09, .09, .85), STL, 0, slot='M'); b.box((x, -.45, .3), (.09, .09, .35), STL, 0, slot='M')
    n0 = len(b.parts)
    for x in (-1.2, 0, 1.2): b.box((x, 0, -.06), (.08, 1.7, .08), SD, 0)
    for i in range(3):
        for j in range(2):
            X, Y = (i - 1) * 1.18, (j - .5) * .86; b.box((X, Y, .02), (1.13, .82, .06), '#dfe5ec', .012, slot='M'); b.box((X, Y, .04), (1.05, .74, .05), '#1f4fa0', 0, slot='W')
            for k in (-1, 0, 1): b.box((X + k * .27, Y, .062), (.018, .74, .02), '#8fb4ea', 0)
            b.box((X, Y, .058), (1.05, .018, .02), '#8fb4ea', 0)
    m = Matrix.Translation((0, 0, .83)) @ Matrix.Rotation(A * D2R, 4, 'X')
    for p in b.parts[n0:]: bmesh.ops.transform(p[0], matrix=m, verts=p[0].verts)
    b.box((.62, .55, .45), (.42, .24, .55), YEL, .03); b.box((.62, .42, .55), (.24, .03, .16), '#1c1f24', 0); b.box((.62, .405, .55), (.18, .02, .1), '#59e08a', 0, slot='G'); b.tube([(.62, .55, .2), (.62, .6, .06), (1.2, .6, .05)], .025, '#1c1f24', 5)
    b.save('studio/ind-solar.glb', (3.55, 1.47, 1.71), ao=.15)
def building():   # sawtooth factory hall with a roller door
    b = Kit(.03); W, S1, S2 = '#ece4d2', '#d8653a', '#4a5668'
    b.box((0, 0, .12), (8.1, 6.7, .24), '#b9b2a4', .03); b.box((0, .05, 2.3), (7.6, 6.1, 4.2), W, .03); b.box((0, .05, .72), (7.7, 6.2, .96), S1, .02); b.box((0, .05, 4.42), (7.84, 6.34, .2), S2, .03)
    for x in (-3.75, 0, 3.75): [b.box((x, y, 2.3), (.34, .2, 4.2), WHT, .02) for y in (-3.05, 3.15)]
    for i in range(3):   # saw teeth with glass towards the front-left
        x = -2.55 + i * 2.5; b.prism([(-1.22, 0), (1.22, 0), (-1.1, 1.5), (-1.22, 1.5)], 5.9, S2, (x, .05, 4.45), bev=.03); b.box((x - 1.225, .05, 5.25), (.05, 5.2, 1.0), '#9fd6ea', 0, slot='W')
        [b.box((x - 1.24, .05 + y, 5.25), (.06, .08, 1.0), WHT, 0) for y in (-1.3, 0, 1.3)]
        for y in (-2.0, 0, 2.0): b.box((x + .2, y + .05, 5.32), (2.2, .1, .1), '#5d6b80', 0, rot=(0, 32.2, 0))
    b.box((-1.9, -3.03, 1.75), (2.7, .14, 3.0), S2, .03)
    for i in range(7): b.box((-1.9, -3.1, .5 + i * .38), (2.4, .08, .34), '#c7ced8' if i % 2 else '#b4bdc9', .02, slot='B')
    for s in (-1, 1): b.box((-1.9 + s * 1.5, -3.3, .5), (.16, .16, 1.0), YEL, .03); b.box((-1.9 + s * 1.5, -3.3, .7), (.175, .175, .16), '#1c1f24', 0)
    b.box((-1.9, -3.32, 3.42), (3.0, .62, .12), S1, .02, rot=(12, 0, 0)); door(b, (.95, -3.02, .24), .85, 1.9, S1)
    for x in (2.45,): window(b, (x, -3.02, 1.9), 1.5, 1.2, warm=True, fr=S2)
    b.box((1.9, -3.12, 3.65), (3.0, .12, .85), S1, .03); b.box((1.9, -3.18, 3.65), (2.8, .05, .66), WHT, .01)   # a sign with a cog
    b.cyl((.95, -3.22, 3.65), .2, .04, S1, 12, rot=(90, 0, 0)); [b.box((.95 + .22 * math.cos(a), -3.22, 3.65 + .22 * math.sin(a)), (.09, .036, .09), S1, 0, rot=(0, -a / D2R, 0)) for a in [i * math.tau / 8 for i in range(8)]]; b.cyl((.95, -3.24, 3.65), .08, .04, WHT, 10, rot=(90, 0, 0))
    b.box((2.2, -3.21, 3.76), (1.7, .02, .14), S1, 0); b.box((2.0, -3.21, 3.5), (1.3, .02, .12), S2, 0)
    for s in (-1, 1): [window(b, (s * 3.82, y, 2.6), 1.3, 1.1, s * 90, fr=S2, warm=y > 0) for y in (-1.5, 1.5)]
    window(b, (-1.8, 3.12, 2.6), 1.5, 1.1, 180, fr=S2); window(b, (1.8, 3.12, 2.6), 1.5, 1.1, 180, fr=S2)
    b.cyl((3.4, 2.5, 5.9), .24, 3.0, STL, 12, slot='M'); b.torus((3.4, 2.5, 7.3), .26, .05, S1, 12, 5); b.lathe([(.34, 7.42), (.05, 7.6)], SD, (3.4, 2.5, 0), 12); b.cyl((3.4, 2.5, 7.4), .06, .1, SD, 6)
    b.save('studio/ind-building.glb', (8.14, 7.46, 6.92), ao=.15)
if __name__ == '__main__':
    want = sys.argv[1:]
    for f in (house_a, house_b, house_c, containers, watertower, windmill, tank, chimney_, solar, building):
        if not want or f.__name__ in want: f()
