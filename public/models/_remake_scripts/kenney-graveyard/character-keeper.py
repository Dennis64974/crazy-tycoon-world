import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
mn, mx = load_char('character-keeper')
SKIN = '#e8b48c'; NOSE = '#dc9b78'; GREY = '#a7aeb8'; HAT = '#8a5233'; HATD = '#6e3f26'; BAND = '#3f8f5a'; SHIRT = '#d9884a'; OVER = '#3f8f5f'; OVD = '#2f6e48'; BOOT = '#6b5a4c'; GOLD = '#d6aa45'
F = -0.152
H = [rbox(0.34, 0.3, 0.29, SKIN, 'skin', (0, 0, 0.16), bev=0.06),
     part(g_cyl(0.065, 0.065, 0.05, 12), '#d8a27c', 'skin', (0, 0, 0.02)),
     part(g_cyl(0.267, 0.257, 0.03, 28), HAT, 'wood', (0, -0.005, 0.29), scl=(1, 1.02, 1), bev=0.012),
     rbox(0.3, 0.28, 0.14, HAT, 'wood', (0, 0.0, 0.37), bev=0.045),
     rbox(0.31, 0.29, 0.035, BAND, 'cloth', (0, 0.0, 0.322), bev=0.012, seg=2),
     rbox(0.12, 0.2, 0.03, HATD, 'wood', (0, 0.0, 0.43), bev=0.012, seg=2),
     part(g_sphere(0.038, 12, 8), NOSE, 'skin', (0, F - 0.01, 0.135)),
     rbox(0.3, 0.22, 0.1, GREY, 'cloth', (0, 0.06, 0.22), bev=0.035)]
for sx in (-1, 1):
    H.append(part(g_sphere(0.019, 10, 6, (0.9, 0.5, 1.2)), '#2a2430', 'paint', (sx * 0.072, F, 0.185)))
    H.append(rbox(0.085, 0.022, 0.025, GREY, 'cloth', (sx * 0.075, F - 0.004, 0.225), rot=(0, sx * 10, 0), bev=0.008, seg=2))
    H.append(part(g_tube([(sx * 0.0, F - 0.012, 0.11), (sx * 0.06, F - 0.012, 0.105), (sx * 0.1, F - 0.004, 0.08)], [0.024, 0.02, 0.012], 8), GREY, 'cloth'))
    H.append(rbox(0.035, 0.16, 0.1, GREY, 'cloth', (sx * 0.165, 0.0, 0.17), bev=0.014, seg=2))
    H.append(part(g_sphere(0.032, 10, 6, (0.6, 1, 1.1)), SKIN, 'skin', (sx * 0.172, 0.02, 0.15)))
swap('head', H)
T = [rbox(0.28, 0.22, 0.225, SHIRT, 'cloth', (0, 0, 0.12), bev=0.045),
     rbox(0.2, 0.03, 0.15, OVER, 'cloth', (0, -0.1, 0.09), bev=0.012, seg=2),
     rbox(0.09, 0.012, 0.05, OVD, 'cloth', (0, -0.118, 0.08), bev=0.006, seg=2),
     rbox(0.295, 0.23, 0.06, OVER, 'cloth', (0, 0, 0.03), bev=0.02),
     rbox(0.09, 0.05, 0.05, SHIRT, 'cloth', (0, -0.06, 0.225), bev=0.015, seg=2)]
for sx in (-1, 1):
    T.append(rbox(0.04, 0.235, 0.025, OVER, 'cloth', (sx * 0.075, 0.0, 0.23), bev=0.008, seg=2))
    T.append(rbox(0.04, 0.012, 0.12, OVER, 'cloth', (sx * 0.075, -0.112, 0.18), bev=0.006, seg=2))
    T.append(part(g_cyl(0.014, 0.014, 0.01, 10), GOLD, 'gold', (sx * 0.075, -0.121, 0.15), rot=(90, 0, 0)))
swap('torso', T)
def arm(sx):
    return [part(g_sphere(0.075, 14, 10), SHIRT, 'cloth', (0, 0, 0)),
            rbox(0.14, 0.13, 0.13, SHIRT, 'cloth', (sx * 0.065, 0, 0), bev=0.035),
            rbox(0.04, 0.14, 0.14, '#c47538', 'cloth', (sx * 0.145, 0, 0), bev=0.014, seg=2),
            rbox(0.06, 0.1, 0.1, SKIN, 'skin', (sx * 0.185, 0, 0), bev=0.025),
            rbox(0.085, 0.125, 0.12, SKIN, 'skin', (sx * 0.235, 0, -0.004), bev=0.035)]
swap('arm-left', arm(1)); swap('arm-right', arm(-1))
def leg():
    return [rbox(0.13, 0.13, 0.19, OVER, 'cloth', (0, -0.015, -0.045), bev=0.035),
            rbox(0.14, 0.14, 0.03, OVD, 'cloth', (0, -0.015, -0.128), bev=0.01, seg=2),
            rbox(0.13, 0.185, 0.07, BOOT, 'cloth', (0, -0.018, -0.165), bev=0.03),
            rbox(0.136, 0.19, 0.018, '#4a3f36', 'cloth', (0, -0.018, -0.192), bev=0.006, seg=2)]
swap('leg-left', leg()); swap('leg-right', leg())
export_char('character-keeper', mn, mx)
