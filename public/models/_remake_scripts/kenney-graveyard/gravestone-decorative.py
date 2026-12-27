import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#8e97ad'; SL = '#b0b8ca'; SD = '#5f677c'; MOSS = '#6f9e45'; GOLD = '#d6aa45'
P = []
P.append(part(g_box(0.46, 0.25, 0.07), SD, 'stone', (0, 0, 0.035), bev=0.016))
# slab: straight sides, shoulders, then a pointed gothic top
apex_side = arc(0.06, 0.34, 0.24, 180, 104.5, 10)   # left half, from the shoulder up to the apex
pts = [(-0.18, 0.07), (0.18, 0.07), (0.18, 0.34)] + [(-x, z) for x, z in apex_side][1:] + list(reversed(apex_side))[1:] 
P.append(part(g_poly(pts, 0.14, inset=(0.028, 0.013)), S, 'stone', bev=0.011, ang=25))
# shoulder scrolls (volutes) and a finial
for sx in (-1, 1):
    P.append(part(g_torus(0.034, 0.013, 16, 8), S, 'stone', (sx * 0.2, 0, 0.35), rot=(90, 0, 0), scl=(1, 1, 4.6)))
    P.append(part(g_cyl(0.02, 0.02, 0.15, 10), S, 'stone', (sx * 0.2, 0, 0.35), rot=(90, 0, 0)))
P.append(part(g_lathe([(0, 0.555), (0.018, 0.56), (0.028, 0.58), (0.016, 0.605), (0, 0.62)], 10), SL, 'stone'))
# gold wreath with a cross in the middle of the panel
P.append(part(g_torus(0.06, 0.011, 20, 6), GOLD, 'gold', (0, -0.058, 0.30), rot=(90, 0, 0)))
for a in range(0, 360, 30):
    x = math.cos(math.radians(a)) * 0.06; z = 0.30 + math.sin(math.radians(a)) * 0.06
    P.append(part(g_sphere(0.012, 6, 4, (1.4, 0.6, 0.8)), '#b78c34', 'gold', (x, -0.063, z), rot=(0, -a + 45, 0)))
cr = [(-0.009, 0.26), (0.009, 0.26), (0.009, 0.30), (0.028, 0.30), (0.028, 0.316), (0.009, 0.316), (0.009, 0.34), (-0.009, 0.34), (-0.009, 0.316), (-0.028, 0.316), (-0.028, 0.30), (-0.009, 0.30)]
P.append(part(g_poly(cr, 0.008), GOLD, 'gold', (0, -0.058, 0), bev=0.002, ang=30))
for z, w in ((0.18, 0.16), (0.15, 0.11)): P.append(part(g_box(w, 0.004, 0.01), SD, 'stone', (0, -0.058, z)))
for x, y, z, s in ((-0.19, -0.095, 0.072, 1.2), (0.17, -0.1, 0.072, 0.9), (0.21, 0.08, 0.072, 0.8), (0.1, -0.02, 0.46, 0.7)):
    P.append(part(g_ico(0.034 * s, 1, (1.5, 1.1, 0.5)), MOSS, 'leaf', (x, y, z), flat=True))
o = finish('gravestone-decorative', P)
print('scale', fit([o], (-0.255, -0.125, 0.0), (0.255, 0.125, 0.594)), 'tris', tris())
export('/home/claude/remake-a/out/gravestone-decorative.glb')
