import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; MOSS = '#6f9e45'; GOLD = '#d6aa45'
P = []
P.append(part(g_box(0.45, 0.33, 0.07), SD, 'stone', (0, 0, 0.035), bev=0.016))
P.append(part(g_box(0.36, 0.26, 0.06), S, 'stone', (0, 0, 0.1), bev=0.013))
# tapered plinth with sunken panels front and back
pl = [(-0.12, 0.13), (0.12, 0.13), (0.1, 0.43), (-0.1, 0.43)]
P.append(part(g_poly(pl, 0.17, inset=(0.022, 0.012)), S, 'stone', bev=0.01, ang=30))
P.append(part(g_box(0.24, 0.2, 0.035), SL, 'stone', (0, 0, 0.445), bev=0.01))
P.append(part(g_box(0.07, 0.005, 0.07), GOLD, 'gold', (0, -0.081, 0.3), rot=(0, 45, 0), bev=0.003))
# celtic cross: arms + ring
w, t = 0.046, 0.085
cr = [(-w, 0.46), (w, 0.46), (w, 0.68), (0.115, 0.675), (0.115, 0.765), (w, 0.765), (w, 0.86), (-w, 0.86), (-w, 0.765), (-0.115, 0.765), (-0.115, 0.675), (-w, 0.68)]
P.append(part(g_poly(cr, t), S, 'stone', bev=0.009, ang=30))
P.append(part(g_torus(0.092, 0.02, 24, 8), SL, 'stone', (0, 0, 0.72), rot=(90, 0, 0), scl=(1, 1, 2.3)))

for x, y, z, s in ((-0.17, -0.12, 0.072, 1.2), (0.16, -0.13, 0.072, 0.9), (0.1, 0.12, 0.13, 0.8), (-0.08, -0.08, 0.135, 0.7)):
    P.append(part(g_ico(0.034 * s, 1, (1.5, 1.1, 0.5)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('gravestone-cross', P)
print('scale', fit([o], (-0.225, -0.165, 0.0), (0.225, 0.165, 0.915)), 'tris', tris())
export('/home/claude/remake-a/out/gravestone-cross.glb')
