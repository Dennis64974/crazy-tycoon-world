import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); IR = '#343b44'; IRL = '#4b545e'; GOLD = '#d6aa45'; S = '#7d869b'; Y = 0.325
P = []
P.append(part(g_box(1.0, 0.11, 0.06), S, 'stone', (0, Y, 0.03), bev=0.012))
for sx in (-1, 1):   # end posts with caps and gold knobs
    x = sx * 0.455
    P.append(part(g_box(0.06, 0.06, 0.76), IR, 'iron', (x, Y, 0.44), bev=0.008))
    P.append(part(g_box(0.08, 0.08, 0.025), IRL, 'iron', (x, Y, 0.832), bev=0.006))
    P.append(part(g_box(0.075, 0.075, 0.02), IRL, 'iron', (x, Y, 0.07), bev=0.005))
    P.append(part(g_sphere(0.028, 10, 6), GOLD, 'gold', (x, Y, 0.865)))
for z in (0.19, 0.64):
    P.append(part(g_box(0.86, 0.022, 0.03), IRL, 'iron', (0, Y, z), bev=0.006))
xs = [-0.34 + i * 0.17 for i in range(5)]
for x in xs:   # bars with spear tips
    P.append(part(g_cyl(0.0125, 0.0125, 0.7, 6), IR, 'iron', (0, 0, 0.41), rot=(0, 0, 0)))
    P[-1].location = (x, Y, 0); bpy.context.view_layer.update()
    P.append(part(g_lathe([(0.0, 0.0), (0.02, 0.006), (0.022, 0.02), (0.03, 0.045), (0.0, 0.1)], 4), GOLD, 'gold', (x, Y, 0.755), rot=(0, 0, 45), scl=(1, 0.5, 1), bev=0.003, ang=40))
    P.append(part(g_torus(0.016, 0.006, 8, 4), GOLD, 'gold', (x, Y, 0.755)))
for x in [(a + b) / 2 for a, b in zip(xs, xs[1:])] + [-0.41, 0.41]:   # scroll rings between the bars
    P.append(part(g_torus(0.04 if abs(x) < 0.4 else 0.025, 0.006, 12, 5), IRL, 'iron', (x, Y, 0.565 if abs(x) < 0.4 else 0.6), rot=(90, 0, 0)))
o = finish('iron-fence', P)
print('scale', fit([o], (-0.5, 0.27, 0.0), (0.5, 0.38, 0.879)), 'tris', tris())
export('/home/claude/remake-a/out/iron-fence.glb')
