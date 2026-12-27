import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); IR = '#3d454f'; IRL = '#56606b'; BR = '#d2a447'; WAX = '#f1e3c6'
P = []
# iron base, four corner posts, a top frame, a pyramid roof with a ring handle
P.append(part(g_box(0.235, 0.235, 0.03), IR, 'iron', (0, 0, 0.015), bev=0.008))
P.append(part(g_box(0.2, 0.2, 0.022), IRL, 'iron', (0, 0, 0.041), bev=0.006))
for sx in (-1, 1):
    for sy in (-1, 1):
        P.append(part(g_box(0.026, 0.026, 0.2), IR, 'iron', (sx * 0.087, sy * 0.087, 0.152), bev=0.006))
        P.append(part(g_sphere(0.013, 8, 6), BR, 'gold', (sx * 0.087, sy * 0.087, 0.26)))
P.append(part(g_box(0.21, 0.21, 0.022), IRL, 'iron', (0, 0, 0.255), bev=0.006))
# glass panes (light amber) with a crossbar on each side
for a in (0, 90, 180, 270):
    r = math.radians(a); c, s = math.cos(r), math.sin(r)
    P.append(part(g_box(0.15, 0.006, 0.19), '#f6c77a', 'glow_f6c77a', (s * 0.085, -c * 0.085, 0.147), rot=(0, 0, a)))
    P.append(part(g_box(0.16, 0.012, 0.012), IR, 'iron', (s * 0.088, -c * 0.088, 0.15), rot=(0, 0, a), bev=0.003))
    P.append(part(g_box(0.012, 0.012, 0.2), IR, 'iron', (s * 0.088, -c * 0.088, 0.15), rot=(0, 0, a), bev=0.003))
P.append(part(g_cyl(0.16, 0.035, 0.075, 4), IR, 'iron', (0, 0, 0.3035), rot=(0, 0, 45), bev=0.006, ang=30))
P.append(part(g_cyl(0.03, 0.03, 0.012, 12), BR, 'gold', (0, 0, 0.346), bev=0.003))
P.append(part(g_torus(0.022, 0.006, 14, 6), BR, 'gold', (0, 0, 0.37), rot=(90, 0, 0)))
# the candle inside
P.append(part(g_cyl(0.028, 0.028, 0.07, 12), WAX, 'wax', (0, 0, 0.087), bev=0.004))
P.append(part(g_lathe([(0, 0.124), (0.012, 0.134), (0.013, 0.143), (0.007, 0.158), (0, 0.178)], 10), '#ffb347', 'glow_ffb347'))
o = finish('lantern-candle', P)
print('scale', fit([o], (-0.12, -0.12, 0.0), (0.12, 0.12, 0.388)), 'tris', tris())
export('/home/claude/remake-a/out/lantern-candle.glb')
