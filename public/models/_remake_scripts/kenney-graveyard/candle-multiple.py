import sys; sys.path.insert(0, '/home/claude/remake-a'); from lib import *
reset(); WAX = '#ecd3a4'; WAX2 = '#dcbf8c'; WICK = '#2b2522'
P = []
def candle(x, y, r, h, tilt=0):
    # pillar candle: slightly melted, dished top with a raised lip; drips down the side; wick and a flame
    wob = lambda k, a: 1 + (0.06 * math.sin(3 * a + x * 40) if k >= 3 else 0)
    P.append(part(g_lathe([(r * 0.96, 0), (r, 0.006), (r, h - 0.012), (r * 0.98, h - 0.002), (r * 0.8, h), (r * 0.72, h - 0.008), (0, h - 0.01)], 18, wob), WAX, 'wax', (x, y, 0), grad=0.86))
    for i, a in enumerate((0.4, 2.3, 4.1)):
        L = h * (0.28 + 0.18 * ((i * 7 + int(x * 100)) % 3))
        ca, sa = math.cos(a + x * 9), math.sin(a + x * 9)
        P.append(part(g_tube([(x + ca * r * 1.0, y + sa * r * 1.0, h - 0.004), (x + ca * r * 1.03, y + sa * r * 1.03, h - L * 0.5), (x + ca * r * 1.0, y + sa * r * 1.0, h - L)], [0.0075, 0.0068, 0.0055], 6), WAX2, 'wax'))
        P.append(part(g_sphere(0.0072, 8, 5), WAX2, 'wax', (x + ca * r * 1.0, y + sa * r * 1.0, h - L)))
    P.append(part(g_cyl(0.0035, 0.0028, 0.022, 6), WICK, 'paint', (x, y, h + 0.001), rot=(0, tilt, 0)))
    P.append(part(g_lathe([(0, h + 0.008), (0.011, h + 0.016), (0.012, h + 0.024), (0.007, h + 0.038), (0, h + 0.056)], 10), '#ffb347', 'glow_ffb347', (x, y, 0)))
    P.append(part(g_lathe([(0, h + 0.01), (0.0065, h + 0.018), (0.006, h + 0.026), (0, h + 0.036)], 8), '#fff1b0', 'glow_fff1b0', (x, y, 0)))
candle(-0.055, 0.045, 0.062, 0.135)
candle(0.068, 0.055, 0.052, 0.1)
candle(0.01, -0.075, 0.056, 0.072)
# a puddle of melted wax holding them together
P.append(part(g_lathe([(0.0, 0.0), (0.12, 0.0), (0.125, 0.004), (0.11, 0.009), (0.0, 0.01)], 20, lambda k, a: 1 + 0.12 * math.sin(4 * a) + 0.06 * math.sin(7 * a)), WAX2, 'wax', (0.005, 0.0, 0.0), grad=0.95))
o = finish('candle-multiple', P, smooth_angle=70)
print('scale', fit([o], (-0.125, -0.136, 0.0), (0.13, 0.131, 0.2)), 'tris', tris())
export('/home/claude/remake-a/out/candle-multiple.glb')
