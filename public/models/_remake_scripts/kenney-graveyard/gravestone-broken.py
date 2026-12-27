import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; MOSS = '#6f9e45'; DIRT = '#6b5442'
P = []
P.append(part(g_box(0.44, 0.2, 0.07), SD, 'stone', (0.0, 0.02, 0.035), bev=0.015))
# the standing stump with a jagged break across the top
pts = [(-0.17, 0.07), (0.17, 0.07), (0.17, 0.25), (0.13, 0.3), (0.09, 0.24), (0.05, 0.27), (0.0, 0.2), (-0.05, 0.23), (-0.08, 0.31), (-0.12, 0.33), (-0.17, 0.3)]
P.append(part(g_poly(pts, 0.13, inset=(0.025, 0.01)), S, 'stone', (0, 0.02, 0), bev=0.01, ang=25))
P.append(part(g_box(0.004, 0.006, 0.1), SD, 'stone', (0.06, -0.047, 0.17), rot=(0, 28, 0)))
P.append(part(g_box(0.004, 0.006, 0.06), SD, 'stone', (0.09, -0.047, 0.11), rot=(0, -20, 0)))
# the broken-off top lying in front, tipped over, and loose chips
top = [(-0.15, 0.0), (0.12, 0.0), (0.12, 0.05), (0.08, 0.1), (0.04, 0.06), (-0.02, 0.12)] + [(x, z) for x, z in arc(-0.02, 0.0, 0.13, 70, 180, 6)][1:]
P.append(part(g_poly(top, 0.1), SL, 'stone', (0.02, -0.19, 0.05), rot=(-90, 0, 12), bev=0.009, ang=25))
P.append(part(g_ico(0.045, 1, (1.2, 1, 0.6)), S, 'stone', (0.24, -0.12, 0.025), rot=(0, 0, 30), flat=True))
P.append(part(g_ico(0.03, 1, (1.2, 1, 0.6)), SL, 'stone', (-0.19, -0.17, 0.017), flat=True))
P.append(part(g_ico(0.022, 1, (1.2, 1, 0.6)), S, 'stone', (0.2, -0.22, 0.012), flat=True))
# disturbed earth and moss
P.append(part(g_ico(0.12, 2, (1.4, 1.0, 0.12)), DIRT, 'stone', (-0.02, -0.13, 0.0), flat=True))
for x, y, z, s in ((-0.17, -0.08, 0.072, 1.1), (0.15, 0.1, 0.072, 0.9), (-0.12, 0.0, 0.32, 0.8)):
    P.append(part(g_ico(0.034 * s, 1, (1.5, 1.1, 0.5)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('gravestone-broken', P)
print('scale', fit([o], (-0.225, -0.267, 0.0), (0.284, 0.125, 0.341)), 'tris', tris())
export('/home/claude/remake-a/out/gravestone-broken.glb')
