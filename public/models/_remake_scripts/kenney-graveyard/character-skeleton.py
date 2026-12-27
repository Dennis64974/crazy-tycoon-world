import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
mn, mx = load_char('character-skeleton')
BONE = '#eee4cc'; BD = '#cfc1a0'; HOLE = '#241d2b'; CLOTH = '#3a3340'; GLOW = '#7ee8ff'
F = -0.152
H = [rbox(0.3, 0.3, 0.2, BONE, 'bone', (0, 0, 0.165), bev=0.075),
     rbox(0.2, 0.19, 0.075, BONE, 'bone', (0, -0.02, 0.05), bev=0.025),
     part(g_cyl(0.035, 0.035, 0.03, 10), BD, 'bone', (0, 0, 0.015))]
for sx in (-1, 1):
    H.append(rbox(0.085, 0.014, 0.08, HOLE, 'paint', (sx * 0.068, F, 0.155), bev=0.02, seg=2))
    H.append(part(g_sphere(0.015, 10, 6), GLOW, 'glow_7ee8ff', (sx * 0.068, F - 0.006, 0.152)))
H.append(part(g_cyl(0.022, 0.0, 0.035, 3), HOLE, 'paint', (0, F - 0.002, 0.098), rot=(90, 0, 180), scl=(1, 1, 0.3)))
H.append(rbox(0.15, 0.01, 0.012, HOLE, 'paint', (0, F + 0.02 - 0.012, 0.062), bev=0.0))
for x in (-0.05, -0.025, 0.0, 0.025, 0.05): H.append(rbox(0.02, 0.012, 0.026, '#fbf6ea', 'bone', (x, F + 0.007 - 0.012, 0.05), bev=0.005, seg=1))
H.append(rbox(0.008, 0.008, 0.06, BD, 'bone', (0.07, F - 0.002, 0.24), rot=(0, 25, 0), bev=0.0))
swap('head', H)
T = [part(g_cyl(0.028, 0.028, 0.22, 8), BD, 'bone', (0, 0.05, 0.11)),
     rbox(0.27, 0.09, 0.045, BONE, 'bone', (0, 0.0, 0.205), bev=0.018),
     rbox(0.035, 0.03, 0.13, BONE, 'bone', (0, -0.075, 0.13), bev=0.01, seg=2),
     rbox(0.22, 0.15, 0.06, BONE, 'bone', (0, 0.0, 0.035), bev=0.022),
     rbox(0.24, 0.16, 0.05, CLOTH, 'cloth', (0, 0.0, 0.025), bev=0.015, seg=2),
     rbox(0.09, 0.02, 0.08, CLOTH, 'cloth', (0, -0.08, -0.0), rot=(-8, 0, 0), bev=0.01, seg=2)]
for z, r in ((0.17, 0.11), (0.135, 0.105), (0.1, 0.09)):
    T.append(part(g_torus(r, 0.014, 18, 6), BONE, 'bone', (0, -0.005, z), scl=(1.05, 0.78, 1)))
swap('torso', T)
def arm(sx):
    return [part(g_sphere(0.04, 12, 8), BONE, 'bone', (sx * 0.075, 0, 0)),
            part(g_cyl(0.022, 0.019, 0.13, 8), BD, 'bone', (sx * 0.14, 0, 0), rot=(0, 90, 0)),
            part(g_sphere(0.028, 10, 6), BONE, 'bone', (sx * 0.15, 0, 0)),
            rbox(0.05, 0.085, 0.08, BONE, 'bone', (sx * 0.215, 0, 0), bev=0.02),
            rbox(0.035, 0.022, 0.02, BONE, 'bone', (sx * 0.24, -0.03, 0.03), bev=0.007, seg=2)]
swap('arm-left', arm(1)); swap('arm-right', arm(-1))
def leg():
    return [part(g_sphere(0.034, 12, 8), BONE, 'bone', (0, 0, -0.045)),
            part(g_cyl(0.024, 0.02, 0.12, 8), BD, 'bone', (0, 0, -0.1)),
            part(g_sphere(0.03, 10, 6), BONE, 'bone', (0, 0, -0.115)),
            rbox(0.1, 0.17, 0.05, BONE, 'bone', (0, -0.02, -0.175), bev=0.02)]
swap('leg-left', leg()); swap('leg-right', leg())
export_char('character-skeleton', mn, mx)
