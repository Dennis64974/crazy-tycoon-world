# Prop_Crate3 remake (@remake-d): sci-fi cargo cube with armoured corner blocks. Run: python3 Prop_Crate3.py <out.gltf>
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('Crate_Body', '#4d5666', 0.6, 0.3); plate = mat('Crate_Metal', '#a7b0bc', 0.45, 0.8); edge = mat('Crate_Edge', '#6b7480', 0.5, 0.8)
acc = mat('Crate_Accent', '#e2483d', 0.55); glow = mat('Crate_Glow', '#22d3ee', 0.4, 0, '#22d3ee', 2.5); dark = mat('Crate_Dark', '#1c2028', 0.7, 0.2)
box((0.86, 0.86, 0.86), (0, 0, 0), body, 0.04, 3)
for sx in (-1, 1):
    for sy in (-1, 1):
        for sz in (-1, 1):
            c = (sx*0.35, sy*0.35, sz*0.35)
            box((0.3, 0.3, 0.3), c, plate, 0.035, 2)
            box((0.302, 0.05, 0.302), (c[0], sy*0.3, c[2]), acc, 0.01, 1)       # red band near the face
# each face: recessed panel, cross ribs and a centre hub with a glow ring
F = [((1,0,0),'x'), ((-1,0,0),'x'), ((0,1,0),'y'), ((0,-1,0),'y'), ((0,0,1),'z'), ((0,0,-1),'z')]
for n, ax in F:
    k = [i for i in range(3) if n[i]][0]; s = n[k]
    def at(d, u=0, v=0):
        p = [0, 0, 0]; p[k] = s*d; o = [i for i in range(3) if i != k]; p[o[0]] = u; p[o[1]] = v; return tuple(p)
    def sz(t, a, b):
        p = [0, 0, 0]; p[k] = t; o = [i for i in range(3) if i != k]; p[o[0]] = a; p[o[1]] = b; return tuple(p)
    box(sz(0.03, 0.36, 0.36), at(0.43), dark, 0.01, 1)
    box(sz(0.04, 0.4, 0.06), at(0.44), edge, 0.012, 1); box(sz(0.04, 0.06, 0.4), at(0.44), edge, 0.012, 1)
    cyl(0.1, 0.05, at(0.455), plate, 16, 0.012, 1, ax)
    torus(0.1, 0.012, at(0.47), glow, ax, 16, 4)
    cyl(0.045, 0.03, at(0.48), dark, 12, 0.008, 1, ax)
finish('Prop_Crate3'); export(sys.argv[1])
