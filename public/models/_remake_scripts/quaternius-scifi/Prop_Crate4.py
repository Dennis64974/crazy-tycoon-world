# Prop_Crate4 remake (@remake-d): framed sci-fi cargo cube with X-braced panels and locking hubs on every face.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
frame = mat('C4_Frame', '#a3acb8', 0.45, 0.8); panel = mat('C4_Panel', '#4a5262', 0.62, 0.3); brace = mat('C4_Brace', '#6e7885', 0.5, 0.7)
acc = mat('C4_Accent', '#e2483d', 0.55); glow = mat('C4_Glow', '#f472b6', 0.4, 0, '#f472b6', 2.5); dark = mat('C4_Dark', '#1c2028', 0.7, 0.2)
box((0.94, 0.94, 0.94), (0, 0, 0), panel, 0.02, 1)
# 12 edge bars
for a in range(3):
    for s1 in (-1, 1):
        for s2 in (-1, 1):
            o = [i for i in range(3) if i != a]; p = [0, 0, 0]; p[o[0]] = s1*0.44; p[o[1]] = s2*0.44
            sz = [0.12, 0.12, 0.12]; sz[a] = 1.0; box(tuple(sz), tuple(p), frame, 0.03, 2)
for a in range(3):
    for s in (-1, 1):
        o = [i for i in range(3) if i != a]
        def V(d, u, v): p = [0, 0, 0]; p[a] = d; p[o[0]] = u; p[o[1]] = v; return tuple(p)
        ax = 'xyz'[a]
        for ang in (0.785, -0.785):   # X brace across the panel
            r = [0, 0, 0]; r[a] = ang
            box(V(0.04, 1.06, 0.07), V(s*0.47, 0, 0), brace, 0.012, 1, rot=tuple(r))
        for u in (-1, 1):
            for v in (-1, 1): box(V(0.03, 0.06, 0.06), V(s*0.505, u*0.36, v*0.36), acc, 0.01, 1)
        cyl(0.14, 0.06, V(s*0.5, 0, 0), frame, 20, 0.015, 2, ax)
        cyl(0.09, 0.04, V(s*0.53, 0, 0), dark, 20, 0.008, 1, ax)
        cyl(0.06, 0.03, V(s*0.545, 0, 0), glow, 16, 0.006, 1, ax)
finish('Prop_Crate4'); export(sys.argv[1])
