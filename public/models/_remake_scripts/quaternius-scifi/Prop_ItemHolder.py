# Prop_ItemHolder remake (@remake-d): 3-fold display pedestal (rounded triangle) with glow inlay and a flared triangular cradle.
# The node keeps the original 120 deg Y rotation; the mesh is 3-fold symmetric about the origin, so its bounds stay the same.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('IH_Body', '#4a5262', 0.6, 0.35); steel = mat('IH_Steel', '#a7b0bc', 0.42, 0.85); face = mat('IH_Face', '#d5dbe3', 0.5, 0.1)
dark = mat('IH_Dark', '#1c2028', 0.7, 0.2); glow = mat('IH_Glow', '#22d3ee', 0.4, 0, '#22d3ee', 2.5); acc = mat('IH_Accent', '#e2483d', 0.55)
rtri(0.23, 0.205, 0.07, 0.035, steel, r2=0.19)                  # foot
rtri(0.2, 0.17, 0.08, 0.105, body, r2=0.15)                   # plinth
rtri(0.18, 0.13, 0.012, 0.151, glow, bev=0.003, segs=1)       # glow inlay
rtri(0.16, 0.115, 0.02, 0.156, dark, bev=0.005, segs=1)
cyl(0.09, 0.08, (0, 0.2, 0), steel, 20, 0.015, 2)              # column
rtri(0.12, 0.06, 0.19, 0.335, face, d2=0.2, r2=0.13)          # flared cradle
rtri(0.17, 0.1, 0.012, 0.426, dark, bev=0.003, segs=1)        # well
for a in range(3):
    t = a * 2 * math.pi / 3; box((0.12, 0.04, 0.03), (math.sin(t)*0.27, 0.11, math.cos(t)*0.27), acc, 0.008, 1, rot=(0, t, 0))
finish('Prop_ItemHolder', node_rot=(0.5, 0, 0, 0.8660253882408142)); export(sys.argv[1])
