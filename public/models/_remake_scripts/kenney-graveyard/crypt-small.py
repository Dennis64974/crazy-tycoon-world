import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; ROOF = '#4e556a'; IR = '#343b44'; GOLD = '#d6aa45'; MOSS = '#6f9e45'
P = []; Y = 0.07; FY = Y - 0.53   # front wall face
def archp(w, z0, zs, n=10):   # arched outline: straight sides to zs, half-circle on top
    return [(-w / 2, z0), (w / 2, z0)] + arc(0, zs, w / 2, 0, 180, n)
P.append(part(g_box(1.3, 1.3, 0.08), SD, 'stone', (0, 0.05, 0.04), bev=0.016))
P.append(part(g_box(0.62, 0.12, 0.05), SD, 'stone', (0, -0.64, 0.025), bev=0.012))
P.append(part(g_box(0.5, 0.06, 0.04), S, 'stone', (0, -0.58, 0.1), bev=0.01))
# the chamber, with a door recess in front and arched window slits on the sides
cuts = [(g_poly(archp(0.38, 0.06, 0.35), 0.2), (0, FY, 0.0), (0, 0, 0))]
for sx in (-1, 1): cuts.append((g_poly(archp(0.12, 0.3, 0.46, 6), 0.12), (sx * 0.53, Y, 0.0), (0, 0, 90)))
P.append(part(g_box(1.06, 1.06, 0.6), S, 'stone', (0, Y, 0.38), bev=0.012, cuts=cuts))
P.append(part(g_poly(archp(0.37, 0.08, 0.35), 0.03), IR, 'iron', (0, FY + 0.075, 0), bev=0.006))   # iron door
for x in (-0.09, 0.0, 0.09): P.append(part(g_box(0.012, 0.01, 0.4), '#4b545e', 'iron', (x, FY + 0.057, 0.3)))
P.append(part(g_box(0.37, 0.012, 0.025), '#4b545e', 'iron', (0, FY + 0.056, 0.2)))
P.append(part(g_torus(0.025, 0.006, 12, 5), GOLD, 'gold', (0, FY + 0.05, 0.31), rot=(90, 0, 0)))
for sx in (-1, 1):   # ghost light behind the window slits
    P.append(part(g_poly(archp(0.12, 0.3, 0.46, 6), 0.02), '#a78bfa', 'glow_a78bfa', (sx * 0.49, Y, 0), rot=(0, 0, 90)))
# corner pilasters with bases and capitals, door frame, plaque
for sx in (-1, 1):
    for sy in (-1, 1):
        x, y = sx * 0.53, Y + sy * 0.53
        P.append(part(g_box(0.15, 0.15, 0.6), SL, 'stone', (x, y, 0.38), bev=0.012))
        P.append(part(g_box(0.19, 0.19, 0.05), SL, 'stone', (x, y, 0.105), bev=0.01))
        P.append(part(g_box(0.19, 0.19, 0.045), SL, 'stone', (x, y, 0.66), bev=0.01))
P.append(part(g_torus(0.215, 0.025, 20, 6, 180), SL, 'stone', (0, FY - 0.01, 0.35), rot=(90, 0, 0), scl=(1, 1, 1.0)))
for sx in (-1, 1): P.append(part(g_box(0.05, 0.05, 0.28), SL, 'stone', (sx * 0.215, FY - 0.01, 0.21), bev=0.01))
P.append(part(g_box(0.26, 0.012, 0.06), GOLD, 'gold', (0, FY - 0.006, 0.61), bev=0.003))
# wall lamps beside the door
for sx in (-1, 1):
    P.append(part(g_box(0.03, 0.06, 0.03), IR, 'iron', (sx * 0.33, FY - 0.03, 0.42), bev=0.005))
    P.append(part(g_box(0.06, 0.06, 0.09), '#ffb347', 'glow_ffb347', (sx * 0.33, FY - 0.07, 0.46), bev=0.008))
    P.append(part(g_cyl(0.05, 0.0, 0.04, 4), IR, 'iron', (sx * 0.33, FY - 0.07, 0.525), rot=(0, 0, 45)))
# cornice, gabled slate roof with sunken pediments, ridge and a cross on the front gable
P.append(part(g_box(1.22, 1.22, 0.06), SL, 'stone', (0, Y, 0.71), bev=0.012))
P.append(part(g_poly([(-0.64, 0.0), (0.64, 0.0), (0.0, 0.2)], 1.26, inset=(0.06, 0.015)), ROOF, 'stone', (0, Y, 0.74), bev=0.012, ang=10))
P.append(part(g_cyl(0.025, 0.025, 1.28, 8), SD, 'stone', (0, Y, 0.935), rot=(90, 0, 0)))
cr = [(-0.02, 0.0), (0.02, 0.0), (0.02, 0.05), (0.05, 0.05), (0.05, 0.08), (0.02, 0.08), (0.02, 0.11), (-0.02, 0.11), (-0.02, 0.08), (-0.05, 0.08), (-0.05, 0.05), (-0.02, 0.05)]
P.append(part(g_poly(cr, 0.04), SL, 'stone', (0, Y - 0.6, 0.91), bev=0.006, ang=30))
for x, y, z, s in ((-0.55, -0.6, 0.085, 1.6), (0.5, -0.62, 0.085, 1.3), (0.6, 0.5, 0.085, 1.4), (-0.3, -0.48, 0.74, 1.2), (0.2, 0.62, 0.74, 1.0)):
    P.append(part(g_ico(0.04 * s, 1, (1.5, 1.1, 0.45)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('crypt-small', P)
print('scale', fit([o], (-0.675, -0.7, 0.0), (0.675, 0.7, 1.0)), 'tris', tris())
export('/home/claude/remake-a/out/crypt-small.glb')
