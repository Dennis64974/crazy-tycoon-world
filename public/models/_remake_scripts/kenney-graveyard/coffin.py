import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); W1 = '#7a4027'; W2 = '#8e4f30'; WD = '#55291a'; GOLD = '#d6aa45'
def outline(s=1.0, hw=0.27, hf=0.165, hh=0.19, ys=0.2, yf=-0.4, yh=0.4):
    # coffin outline in plan (x, y); returned as (x, z=-y) for g_poly rotated into the floor plane
    pts = [(-hf, yf), (hf, yf), (hw, ys), (hh, yh), (-hh, yh), (-hw, ys)]
    return [(x * s, -y * s) for x, y in pts]
FLOOR = (90, 0, 0)
B = []
B.append(part(g_poly(outline(1.0), 0.03), WD, 'wood', (0, 0, 0.015), rot=FLOOR, bev=0.01, ang=30))
B.append(part(g_poly(outline(0.96), 0.16), W1, 'wood', (0, 0, 0.11), rot=FLOOR, bev=0.008, ang=30))
B.append(part(g_poly(outline(1.0), 0.022), WD, 'wood', (0, 0, 0.189), rot=FLOOR, bev=0.007, ang=30))
for sx in (-1, 1):       # brass handles along both long sides
    for y in (-0.17, 0.05):
        x = sx * (0.165 + (0.27 - 0.165) * (y + 0.4) / 0.6) * 0.96 + sx * 0.012
        a = math.degrees(math.atan2(0.105, 0.6)) * -sx
        P0 = part(g_cyl(0.008, 0.008, 0.12, 8), GOLD, 'gold', (x + sx * 0.012, y, 0.105), rot=(90, 0, a))
        B.append(P0)
        for dy in (-0.055, 0.055): B.append(part(g_box(0.026, 0.012, 0.03), GOLD, 'gold', (x + dy * math.sin(math.radians(-a)) * 0, y + dy, 0.105), rot=(0, 0, a), bev=0.003))
body = finish('coffin', B)
L = []
L.append(part(g_poly(outline(1.03), 0.045), W2, 'wood', (0, 0, 0.0225), rot=FLOOR, bev=0.01, ang=30))
L.append(part(g_poly(outline(0.86), 0.04), W1, 'wood', (0, 0, 0.06), rot=FLOOR, bev=0.012, ang=30))
cr = [(-0.022, -0.3), (0.022, -0.3), (0.022, 0.06), (0.1, 0.06), (0.1, 0.104), (0.022, 0.104), (0.022, 0.2), (-0.022, 0.2), (-0.022, 0.104), (-0.1, 0.104), (-0.1, 0.06), (-0.022, 0.06)]
L.append(part(g_poly([(x, -y) for x, y in cr], 0.02), GOLD, 'gold', (0, 0, 0.09), rot=FLOOR, bev=0.005, ang=30))
for x, y in ((-0.2, 0.2), (0.2, 0.2), (-0.14, -0.34), (0.14, -0.34), (-0.13, 0.36), (0.13, 0.36)):
    L.append(part(g_sphere(0.012, 8, 5, (1, 1, 0.6)), GOLD, 'gold', (x, y, 0.046)))
lid = finish('lid', L)
lid.parent = body; lid.location = (0, 0, 0.2)
print('scale', fit([body, lid], (-0.287, -0.419, 0.0), (0.287, 0.419, 0.325)), 'tris', tris())
export('/home/claude/remake-a/out/coffin.glb')
