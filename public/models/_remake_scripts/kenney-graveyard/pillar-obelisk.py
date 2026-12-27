import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; MOSS = '#6f9e45'; GOLD = '#d6aa45'
P = []
P.append(part(g_box(0.35, 0.35, 0.06), SD, 'stone', (0, 0, 0.03), bev=0.014))
P.append(part(g_box(0.29, 0.29, 0.05), S, 'stone', (0, 0, 0.085), bev=0.012))
pd = [(-0.11, 0.11), (0.11, 0.11), (0.11, 0.31), (-0.11, 0.31)]
P.append(part(g_poly(pd, 0.22, inset=(0.025, 0.012)), S, 'stone', bev=0.009))
P.append(part(g_poly(pd, 0.2225, inset=(0.025, 0.012)), S, 'stone', rot=(0, 0, 90), bev=0.009))
P.append(part(g_box(0.26, 0.26, 0.035), SL, 'stone', (0, 0, 0.325), bev=0.01))
P.append(part(g_box(0.2, 0.2, 0.03), SL, 'stone', (0, 0, 0.355), bev=0.008))
# tapered shaft (square frustum) and a gold pyramidion
P.append(part(g_cyl(0.13, 0.085, 0.55, 4), S, 'stone', (0, 0, 0.645), rot=(0, 0, 45), bev=0.008, ang=30))
P.append(part(g_cyl(0.093, 0.0, 0.09, 4), GOLD, 'gold', (0, 0, 0.965), rot=(0, 0, 45), bev=0.004, ang=30))
P.append(part(g_box(0.135, 0.135, 0.016), GOLD, 'gold', (0, 0, 0.918), bev=0.004))
# carved emblems on the shaft and the pedestal
P.append(part(g_torus(0.038, 0.009, 16, 6), GOLD, 'gold', (0, -0.1, 0.6), rot=(90 + 3.5, 0, 0)))
P.append(part(g_sphere(0.016, 8, 6), GOLD, 'gold', (0, -0.1, 0.6)))
for x, y, z, s in ((-0.12, -0.12, 0.062, 1.1), (0.11, 0.1, 0.062, 0.9), (0.08, -0.12, 0.112, 0.7)):
    P.append(part(g_ico(0.034 * s, 1, (1.5, 1.1, 0.5)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('pillar-obelisk', P)
print('scale', fit([o], (-0.175, -0.175, 0.0), (0.175, 0.175, 1.012)), 'tris', tris())
export('/home/claude/remake-a/out/pillar-obelisk.glb')
