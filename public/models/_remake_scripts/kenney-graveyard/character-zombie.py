import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
mn, mx = load_char('character-zombie')
SKIN = '#7bbf5c'; SKD = '#5f9a47'; HAIR = '#2f2b36'; SHIRT = '#9fb4c9'; VEST = '#353943'; PANTS = '#74502f'; SHOE = '#2a2a30'; BELT = '#55361f'; GOLD = '#d6aa45'
F = -0.163   # head front face
H = [rbox(0.4, 0.32, 0.33, SKIN, 'skin', (0, 0, 0.185), bev=0.06),
     part(g_cyl(0.07, 0.07, 0.05, 12), SKD, 'skin', (0, 0, 0.02)),
     rbox(0.415, 0.335, 0.07, HAIR, 'cloth', (0, 0.005, 0.33), bev=0.03)]
for x, y, h, t in ((-0.09, 0.0, 0.08, -18), (0.0, 0.03, 0.1, 6), (0.08, -0.02, 0.075, 22), (-0.02, 0.09, 0.07, -8)):
    H.append(part(g_cyl(0.05, 0.0, h, 6), HAIR, 'cloth', (x, y, 0.36 + h / 2 - 0.02), rot=(t * 0.4, t, 0)))
for sx in (-1, 1):
    H.append(part(g_sphere(0.035, 10, 6, (0.6, 1, 1.2)), SKD, 'skin', (sx * 0.2, 0.02, 0.19)))
    H.append(rbox(0.085, 0.014, 0.075, '#ffb02e', 'glow_ffb02e', (sx * 0.085, F, 0.205), bev=0.006, seg=2))
    H.append(rbox(0.026, 0.008, 0.026, '#3a1d08', 'paint', (sx * 0.085 + 0.012, F - 0.007, 0.2), bev=0.004, seg=1))
    H.append(rbox(0.1, 0.02, 0.02, '#3d6b30', 'skin', (sx * 0.085, F - 0.002, 0.265), rot=(0, sx * 12, 0), bev=0.006, seg=2))
H.append(rbox(0.13, 0.014, 0.04, '#2a1a1f', 'paint', (0, F, 0.1), bev=0.008, seg=2))
for x in (-0.03, 0.025): H.append(rbox(0.025, 0.01, 0.022, '#efe8d0', 'bone', (x, F - 0.006, 0.112), bev=0.004, seg=1))
for x in (-0.045, -0.015, 0.015, 0.045): H.append(rbox(0.006, 0.008, 0.06, '#2a1a1f', 'paint', (x + 0.11, F - 0.002, 0.15), bev=0.0))
swap('head', H)
T = [rbox(0.28, 0.215, 0.205, SHIRT, 'cloth', (0, 0, 0.12), bev=0.045),
     rbox(0.29, 0.225, 0.04, BELT, 'cloth', (0, 0, 0.03), bev=0.012, seg=2),
     rbox(0.05, 0.012, 0.035, GOLD, 'gold', (0, -0.118, 0.03), bev=0.006, seg=2),
     rbox(0.13, 0.03, 0.09, SKIN, 'skin', (0.035, -0.1, 0.12), bev=0.012, seg=2)]
for sx in (-1, 1):
    T.append(rbox(0.105, 0.23, 0.17, VEST, 'cloth', (sx * 0.095, 0.004, 0.135), bev=0.035))
T.append(rbox(0.16, 0.14, 0.05, SHIRT, 'cloth', (0, 0.0, 0.225), bev=0.02, seg=2))
for z in (0.1, 0.13, 0.16): T.append(rbox(0.05, 0.006, 0.006, '#2a1a1f', 'paint', (0.035, -0.116, z), bev=0.0))
swap('torso', T)
def arm(sx):
    A = [part(g_sphere(0.075, 14, 10), SHIRT, 'cloth', (sx * 0.0, 0, 0)),
         rbox(0.16, 0.13, 0.13, SHIRT, 'cloth', (sx * 0.07, 0, 0), bev=0.035),
         rbox(0.03, 0.14, 0.14, '#8399ae', 'cloth', (sx * 0.15, 0, 0), bev=0.012, seg=2),
         rbox(0.07, 0.1, 0.1, SKIN, 'skin', (sx * 0.19, 0, 0), bev=0.025),
         rbox(0.075, 0.13, 0.12, SKIN, 'skin', (sx * 0.24, 0, -0.004), bev=0.035)]
    return A
swap('arm-left', arm(1)); swap('arm-right', arm(-1))
def leg():
    return [rbox(0.13, 0.13, 0.19, PANTS, 'cloth', (0, -0.015, -0.045), bev=0.035),
            rbox(0.14, 0.14, 0.03, '#5d3f25', 'cloth', (0, -0.015, -0.13), bev=0.01, seg=2),
            rbox(0.13, 0.185, 0.07, SHOE, 'cloth', (0, -0.018, -0.165), bev=0.03),
            rbox(0.136, 0.19, 0.018, '#4a4a52', 'cloth', (0, -0.018, -0.192), bev=0.006, seg=2)]
swap('leg-left', leg()); swap('leg-right', leg())
export_char('character-zombie', mn, mx)
