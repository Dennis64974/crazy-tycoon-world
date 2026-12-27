import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
mn, mx = load_char('character-vampire')
SKIN = '#ecd5ca'; HAIR = '#24212b'; JK = '#2a2731'; RED = '#8e1b2c'; REDL = '#c22f45'; SHIRT = '#ece6dc'; PANTS = '#3b3c4a'; SHOE = '#18171c'; GOLD = '#d6aa45'
F = -0.155
H = [rbox(0.36, 0.3, 0.3, SKIN, 'skin', (0, 0, 0.165), bev=0.06),
     part(g_cyl(0.065, 0.065, 0.05, 12), '#d9bdb0', 'skin', (0, 0, 0.02)),
     rbox(0.38, 0.32, 0.085, HAIR, 'cloth', (0, 0.006, 0.31), bev=0.035),
     rbox(0.38, 0.13, 0.2, HAIR, 'cloth', (0, 0.1, 0.22), bev=0.04),
     part(g_cyl(0.07, 0.0, 0.07, 4), HAIR, 'cloth', (0, F + 0.01, 0.255), rot=(180, 0, 45), scl=(1, 0.4, 1))]
for sx in (-1, 1):
    H.append(rbox(0.07, 0.03, 0.06, HAIR, 'cloth', (sx * 0.15, F + 0.02, 0.27), bev=0.012, seg=2))
    H.append(part(g_cyl(0.045, 0.0, 0.07, 6), SKIN, 'skin', (sx * 0.19, 0.02, 0.2), rot=(0, sx * 70, 0), scl=(1, 0.45, 1)))
    H.append(rbox(0.08, 0.014, 0.06, '#ff3b4a', 'glow_ff3b4a', (sx * 0.08, F, 0.19), bev=0.006, seg=2))
    H.append(rbox(0.022, 0.008, 0.03, '#3a0a10', 'paint', (sx * 0.08, F - 0.007, 0.19), bev=0.003, seg=1))
    H.append(rbox(0.1, 0.018, 0.018, HAIR, 'cloth', (sx * 0.085, F - 0.002, 0.245), rot=(0, -sx * 14, 0), bev=0.005, seg=2))
    H.append(part(g_cyl(0.011, 0.0, 0.035, 6), '#fbfaf6', 'bone', (sx * 0.03, F - 0.006, 0.09), rot=(180, 0, 0)))
H.append(rbox(0.1, 0.012, 0.022, '#4a1520', 'paint', (0, F, 0.11), bev=0.005, seg=2))
swap('head', H)
T = [rbox(0.28, 0.215, 0.21, JK, 'cloth', (0, 0, 0.12), bev=0.045),
     part(g_poly([(-0.06, 0.22), (0.06, 0.22), (0.0, 0.04)], 0.02), SHIRT, 'cloth', (0, -0.105, 0), bev=0.004),
     part(g_poly([(-0.03, 0.2), (0.03, 0.2), (0.0, 0.12)], 0.02), RED, 'cloth', (0, -0.112, 0), bev=0.003),
     part(g_sphere(0.016, 10, 6), '#ff3b4a', 'glow_ff3b4a', (0, -0.122, 0.21)),
     rbox(0.29, 0.225, 0.035, '#191820', 'cloth', (0, 0, 0.03), bev=0.012, seg=2),
     rbox(0.045, 0.012, 0.03, GOLD, 'gold', (0, -0.116, 0.03), bev=0.005, seg=2)]
# cape: a wide back panel and a tall collar, red lining inside
T.append(part(g_poly([(-0.2, 0.24), (0.2, 0.24), (0.25, -0.1), (0.12, -0.12), (0.0, -0.1), (-0.12, -0.12), (-0.25, -0.1)], 0.03), RED, 'cloth', (0, 0.25, 0), rot=(0, 0, 0), bev=0.008, ang=30))
T.append(part(g_poly([(-0.19, 0.23), (0.19, 0.23), (0.235, -0.09), (-0.235, -0.09)], 0.012), '#5c1220', 'cloth', (0, 0.228, 0), bev=0.003))
for sx in (-1, 1):
    T.append(rbox(0.17, 0.025, 0.13, REDL, 'cloth', (sx * 0.12, 0.17, 0.27), rot=(-20, 0, sx * 22), bev=0.01, seg=2))
    T.append(rbox(0.17, 0.02, 0.13, RED, 'cloth', (sx * 0.12, 0.185, 0.275), rot=(-20, 0, sx * 22), bev=0.008, seg=2))
swap('torso', T)
def arm(sx):
    return [part(g_sphere(0.078, 14, 10), JK, 'cloth', (0, 0, 0)),
            rbox(0.17, 0.14, 0.14, JK, 'cloth', (sx * 0.075, 0, 0), bev=0.04),
            rbox(0.03, 0.15, 0.15, SHIRT, 'cloth', (sx * 0.165, 0, 0), bev=0.012, seg=2),
            rbox(0.09, 0.12, 0.115, SKIN, 'skin', (sx * 0.225, 0, -0.004), bev=0.035)]
swap('arm-left', arm(1)); swap('arm-right', arm(-1))
def leg():
    return [rbox(0.13, 0.13, 0.2, PANTS, 'cloth', (0, -0.015, -0.05), bev=0.035),
            rbox(0.13, 0.185, 0.07, SHOE, 'paint', (0, -0.018, -0.165), bev=0.03),
            rbox(0.136, 0.19, 0.016, '#3b3a44', 'cloth', (0, -0.018, -0.193), bev=0.005, seg=2)]
swap('leg-left', leg()); swap('leg-right', leg())
export_char('character-vampire', mn, mx)
