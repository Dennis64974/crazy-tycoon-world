import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); S = '#7f8aa3'; SL = '#a3adc2'; GOLD = '#d6aa45'
B = []
B.append(part(g_lathe([(0.095, 0), (0.1, 0.008), (0.1, 0.022), (0.085, 0.03), (0.05, 0.04), (0.042, 0.065), (0.05, 0.075)], 18), SL, 'stone'))
B.append(part(g_lathe([(0.05, 0.072), (0.085, 0.095), (0.113, 0.14), (0.117, 0.17), (0.11, 0.205), (0.085, 0.235), (0.07, 0.25), (0.072, 0.262), (0.088, 0.268), (0.088, 0.275), (0.0, 0.275)], 20), S, 'stone'))
B.append(part(g_torus(0.1155, 0.007, 24, 6), GOLD, 'gold', (0, 0, 0.165)))
B.append(part(g_torus(0.074, 0.006, 20, 6), GOLD, 'gold', (0, 0, 0.247)))
for sx in (-1, 1):   # side handles
    B.append(part(g_torus(0.038, 0.009, 14, 6, 200), SL, 'stone', (sx * 0.105, 0, 0.205), rot=(90, 0, -80 if sx > 0 else 100)))
body = finish('urn-round', B, smooth_angle=70)
L = []
L.append(part(g_lathe([(0.0, 0.0), (0.092, 0.0), (0.098, 0.008), (0.09, 0.02), (0.06, 0.045), (0.03, 0.06), (0.022, 0.07)], 20), SL, 'stone'))
L.append(part(g_lathe([(0.016, 0.065), (0.03, 0.078), (0.032, 0.09), (0.02, 0.104), (0.0, 0.109)], 14), GOLD, 'gold'))
lid = finish('lid', L, smooth_angle=70)
lid.parent = body; lid.location = (0, 0, 0.275)
print('scale', fit([body, lid], (-0.132, -0.132, 0.0), (0.132, 0.132, 0.384)), 'tris', tris())
export('/home/claude/remake-a/out/urn-round.glb')
