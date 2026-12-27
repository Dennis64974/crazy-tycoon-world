import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
mn, mx = load_char('character-ghost')
WH = '#eef1fb'; LAV = '#c9c6ee'; EYE = '#1f1b2e'
F = -0.235
bm = g_lathe([(0.0, -0.075), (0.2, -0.085), (0.24, -0.1), (0.238, 0.0), (0.232, 0.2), (0.215, 0.34), (0.17, 0.46), (0.1, 0.53), (0.0, 0.549)], 28)
for v in bm.verts:   # scalloped, wavy hem
    if v.co.z < -0.08 and v.co.xy.length > 0.15: v.co.z += 0.022 * math.sin(6 * math.atan2(v.co.y, v.co.x)) - 0.012
T = [part(bm, WH, 'ghost', grad=0.78)]
for sx in (-1, 1):
    T.append(part(g_sphere(0.05, 14, 10, (0.75, 0.3, 1.15)), EYE, 'paint', (sx * 0.085, F + 0.012, 0.29), rot=(0, 0, sx * -18)))
    T.append(part(g_sphere(0.014, 8, 6), '#ffffff', 'glow_ffffff', (sx * 0.085 + 0.012, F - 0.004, 0.31)))
    T.append(part(g_sphere(0.03, 10, 6, (1.2, 0.3, 0.7)), '#f4a9c6', 'skin', (sx * 0.15, F + 0.03, 0.215), rot=(0, 0, sx * -30)))
T.append(part(g_sphere(0.038, 12, 8, (1.0, 0.3, 1.25)), EYE, 'paint', (0, F + 0.008, 0.175)))
swap('torso', T, smooth=70)
def arm(sx):
    return [part(g_sphere(0.09, 14, 10, (1.45, 0.95, 0.95)), WH, 'ghost', (sx * 0.15, 0, 0), grad=0.85),
            part(g_sphere(0.045, 10, 8, (1.1, 0.8, 0.8)), LAV, 'ghost', (sx * 0.25, 0, -0.03))]
swap('arm-left', arm(1)); swap('arm-right', arm(-1))
export_char('character-ghost', mn, mx)
