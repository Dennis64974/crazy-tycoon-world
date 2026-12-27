import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; MOSS = '#6f9e45'
P = []
P.append(part(g_box(0.45, 0.25, 0.07), SD, 'stone', (0, 0, 0.035), bev=0.016))
P.append(part(g_box(0.39, 0.2, 0.05), S, 'stone', (0, 0, 0.094), bev=0.012))
pts = [(-0.16, 0.115), (0.16, 0.115)] + arc(0, 0.39, 0.16, 0, 180, 16)
P.append(part(g_poly(pts, 0.15, inset=(0.03, 0.014)), S, 'stone', (0, 0, 0), bev=0.012, ang=30))
# moulded arch band around the top
P.append(part(g_torus(0.162, 0.02, 20, 8, 180), SL, 'stone', (0, 0, 0.39), rot=(90, 0, 0), scl=(1, 1, 4.1)))
for sx in (-1, 1): P.append(part(g_box(0.05, 0.168, 0.03), SL, 'stone', (sx * 0.163, 0, 0.378), bev=0.008))
# plaque with engraved lines and a carved cross
P.append(part(g_box(0.17, 0.012, 0.085), SL, 'stone', (0, -0.064, 0.215), bev=0.004))
for z, w in ((0.232, 0.12), (0.205, 0.09)): P.append(part(g_box(w, 0.004, 0.009), SD, 'stone', (0, -0.071, z)))
cr = [(-0.013, 0.29), (0.013, 0.29), (0.013, 0.35), (0.042, 0.35), (0.042, 0.376), (0.013, 0.376), (0.013, 0.41), (-0.013, 0.41), (-0.013, 0.376), (-0.042, 0.376), (-0.042, 0.35), (-0.013, 0.35)]
P.append(part(g_poly(cr, 0.012), SD, 'stone', (0, -0.062, 0), bev=0.003, ang=30))
for sx in (-1, 1): P.append(part(g_sphere(0.036, 12, 8, (0.8, 1, 1)), SL, 'stone', (sx * 0.19, 0, 0.385)))
P.append(part(g_sphere(0.032, 12, 8), SL, 'stone', (0, 0, 0.555)))
# moss creeping over the base and the top
for x, y, z, s in ((-0.17, -0.09, 0.07, 1.2), (0.15, -0.1, 0.07, 0.9), (0.19, 0.08, 0.07, 0.8), (-0.06, -0.112, 0.068, 0.7), (-0.1, -0.02, 0.51, 0.9)):
    P.append(part(g_ico(0.034 * s, 1, (1.5, 1.1, 0.5)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('gravestone-round', P)
print('scale', fit([o], (-0.225, -0.125, 0.0), (0.225, 0.125, 0.575)), 'tris', tris())
export('/home/claude/remake-a/out/gravestone-round.glb')
