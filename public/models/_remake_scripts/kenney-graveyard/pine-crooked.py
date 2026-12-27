import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); BARK = '#5b3a26'; BARKL = '#714a31'
GREENS = ['#24573f', '#2b6646', '#33754d', '#3d8454', '#4a945c']
P = []
# a crooked trunk: a bent tube, thick at the bottom, with a few root flares sinking under the ground
path = [(0, 0, -0.1), (0.03, 0.0, 0.3), (0.17, 0.02, 0.62), (0.12, 0.04, 0.95), (-0.08, 0.02, 1.28), (-0.06, -0.02, 1.6), (0.02, -0.04, 1.8)]
P.append(part(g_tube(path, [0.13, 0.11, 0.09, 0.075, 0.06, 0.045, 0.02], 10), BARK, 'wood'))
for a in (20, 140, 260):
    r = math.radians(a)
    P.append(part(g_tube([(0, 0, 0.12), (math.cos(r) * 0.18, math.sin(r) * 0.18, 0.02), (math.cos(r) * 0.3, math.sin(r) * 0.3, -0.06)], [0.06, 0.04, 0.02], 7), BARKL, 'wood'))
# a dead side branch
P.append(part(g_tube([(0.12, 0.03, 0.85), (0.3, 0.0, 0.93), (0.42, -0.02, 1.02)], [0.03, 0.02, 0.008], 6), BARKL, 'wood'))
# five drooping star-shaped tiers that follow the bend of the trunk
tiers = [(0.42, 0.62, 0.36), (0.73, 0.52, 0.32), (1.03, 0.43, 0.3), (1.32, 0.34, 0.28), (1.58, 0.25, 0.4)]
def trunk_at(z):
    for (x0, y0, z0), (x1, y1, z1) in zip(path, path[1:]):
        if z0 <= z <= z1:
            t = (z - z0) / (z1 - z0); return (x0 + (x1 - x0) * t, y0 + (y1 - y0) * t)
    return path[-1][:2]
for i, (z, r, h) in enumerate(tiers):
    x, y = trunk_at(z); ph = i * 0.6
    star = lambda k, a, ph=ph: 1 + (0.16 * math.cos(7 * a + ph) if k <= 2 else 0.05 * math.cos(7 * a + ph))
    prof = [(r * 0.3, 0.0), (r, -0.06), (r * 0.98, 0.0), (r * 0.62, h * 0.45), (0.0, h)]
    P.append(part(g_lathe(prof, 14, star), GREENS[i], 'leaf', (x, y, z), rot=(7 * ((-1) ** i), 10 * ((-1) ** (i + 1)), 0), scl=(0.88, 1, 1), flat=True, grad=0.7))
o = finish('pine-crooked', P)
print('scale', fit([o], (-0.571, -0.667, -0.1), (0.607, 0.667, 2.008)), 'tris', tris())
export('/home/claude/remake-a/out/pine-crooked.glb')
