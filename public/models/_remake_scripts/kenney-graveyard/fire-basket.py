import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); IR = '#3d454f'; IRL = '#59636e'; LOG = '#6a4329'; EMB = '#ff5a1f'
P = []
# a wide wrought-iron fire bowl on three stubby feet, with a rolled rim, straps and rivets
P.append(part(g_lathe([(0.0, 0.03), (0.09, 0.03), (0.16, 0.06), (0.195, 0.095), (0.185, 0.1), (0.15, 0.072), (0.0, 0.068)], 24), IR, 'iron', grad=0.7))
P.append(part(g_torus(0.192, 0.01, 32, 6), IRL, 'iron', (0, 0, 0.097)))
for i in range(8):
    a = i * 45; r = math.radians(a)
    P.append(part(g_sphere(0.007, 6, 4), IRL, 'iron', (math.cos(r) * 0.183, math.sin(r) * 0.183, 0.084)))
for i in range(3):
    r = math.radians(90 + i * 120)
    P.append(part(g_lathe([(0.02, 0), (0.024, 0.006), (0.014, 0.02), (0.016, 0.04), (0, 0.04)], 10), IR, 'iron', (math.cos(r) * 0.11, math.sin(r) * 0.11, 0)))
# glowing coals, crossed logs and layered flames
P.append(part(g_ico(0.15, 1, (1, 1, 0.12)), '#c2410c', 'glow_c2410c', (0, 0, 0.078), flat=True))
for a in (0, 60, 120):
    P.append(part(g_cyl(0.018, 0.018, 0.26, 8), LOG, 'wood', (0, 0, 0.092), rot=(90, 8, a), bev=0.004))
flames = [(0, 0, 0.07, 0.17, '#ff6a10'), (0.07, 0.03, 0.045, 0.13, '#ff5a08'), (-0.06, 0.05, 0.045, 0.14, '#ff6a10'), (0.0, -0.08, 0.04, 0.12, '#ff5a08'), (-0.06, -0.05, 0.035, 0.11, '#ff7a18'), (0.08, -0.04, 0.035, 0.115, '#ff7a18')]
for x, y, r, h, c in flames:
    tw = lambda k, a, x=x: 1 + 0.18 * math.sin(3 * a + x * 30)
    P.append(part(g_lathe([(0, 0.075), (r, 0.085), (r * 0.95, 0.075 + (h - 0.075) * 0.35), (r * 0.45, 0.075 + (h - 0.075) * 0.7), (0, h)], 10, tw), c, 'glow_' + c[1:], (x, y, 0)))
    P.append(part(g_lathe([(0, 0.08), (r * 0.55, 0.088), (r * 0.45, 0.075 + (h - 0.075) * 0.35), (0, 0.075 + (h - 0.075) * 0.7)], 8), '#ffc23a', 'glow_ffc23a', (x, y - 0.004, 0.004)))
o = finish('fire-basket', P)
print('scale', fit([o], (-0.208, -0.208, 0.0), (0.208, 0.208, 0.168)), 'tris', tris())
export('/home/claude/remake-a/out/fire-basket.glb')
