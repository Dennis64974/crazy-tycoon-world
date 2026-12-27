# Prop_Light_Floor remake (@remake-d): low wedge floor light: steel housing, slanted glowing lens with louvres, end caps and bolts.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('LF_Body', '#4a5262', 0.6, 0.35); steel = mat('LF_Steel', '#a7b0bc', 0.42, 0.85); dark = mat('LF_Dark', '#1c2028', 0.7, 0.2)
lens = mat('LF_Light', '#e0f7ff', 0.3, 0, '#cff5ff', 3.0); acc = mat('LF_Accent', '#e2483d', 0.55)
# profile in (z, y): back high, front low
P = [(-0.262, 0.0), (0.262, 0.0), (0.262, 0.05), (0.14, 0.07), (-0.2, 0.208), (-0.262, 0.208)]
prism(P, 1.2, (0, 0, 0), body, 'x', 0.02, 2)
for sx in (-1, 1): prism([(z*1.0, y) for z, y in [(-0.262, 0.0), (0.262, 0.0), (0.262, 0.06), (-0.262, 0.208)]], 0.067, (sx*0.6335, 0, 0), steel, 'x', 0.02, 2)
ang = math.atan2(0.208 - 0.07, 0.14 + 0.2)   # slope of the top
box((1.06, 0.02, 0.3), (0, 0.142, -0.03), dark, 0.006, 1, rot=(ang, 0, 0))
box((1.0, 0.02, 0.24), (0, 0.15, -0.03), lens, 0.006, 1, rot=(ang, 0, 0))
for i in range(7): box((0.02, 0.026, 0.26), (-0.42 + i*0.14, 0.157, -0.03), steel, 0.005, 1, rot=(ang, 0, 0))
box((1.2, 0.03, 0.03), (0, 0.03, 0.255), acc, 0.008, 1)        # red kick strip
for sx in (-1, 1):
    for z in (-0.18, 0.18): cyl(0.02, 0.02, (sx*0.55, 0.06 if z > 0 else 0.2, z), dark, 10, 0.004, 1)
finish('Prop_Light_Floor'); export(sys.argv[1])
