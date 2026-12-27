# Prop_Computer remake (@remake-d): terminal kiosk with a tilted glowing screen, keyboard ledge, side vents and a lit card slot.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('PC_Body', '#c9d0d9', 0.5, 0.15); trim = mat('PC_Trim', '#4a5262', 0.6, 0.4); steel = mat('PC_Steel', '#8f99a6', 0.42, 0.85)
dark = mat('PC_Dark', '#1c2028', 0.7, 0.2); scr = mat('PC_Screen', '#22d3ee', 0.3, 0, '#38bdf8', 1.6); ui = mat('PC_UI', '#e0f2fe', 0.3, 0, '#e0f2fe', 2.5)
acc = mat('PC_Accent', '#e2483d', 0.55); pink = mat('PC_Glow', '#f472b6', 0.4, 0, '#f472b6', 2.5)
box((0.56, 0.08, 0.56), (0, 0.04, 0.064), steel, 0.025, 2)                       # foot plate
box((0.44, 1.06, 0.36), (0, 0.6, 0.0), body, 0.05, 3)                           # pedestal
box((0.46, 0.06, 0.38), (0, 0.16, 0.0), trim, 0.02, 2)                          # kick band
box((0.30, 0.42, 0.03), (0, 0.5, 0.18), trim, 0.015, 2)                         # front service panel
box((0.20, 0.03, 0.02), (0, 0.62, 0.196), dark, 0.006, 1)                       # card slot
box((0.16, 0.012, 0.01), (0, 0.62, 0.205), pink, 0.003, 1)
box((0.06, 0.06, 0.02), (0.09, 0.42, 0.196), acc, 0.012, 2)                     # big red button
for sx in (-1, 1):
    for i in range(4): box((0.02, 0.025, 0.22), (sx*0.222, 0.75 + i*0.06, 0), dark, 0.006, 1)   # vents
box((0.5, 0.05, 0.25), (0, 1.11, 0.22), trim, 0.02, 2)                            # keyboard ledge
for i in range(5):
    for j in range(2): box((0.07, 0.02, 0.05), (-0.16 + i*0.08, 1.145, 0.15 + j*0.07), steel, 0.006, 1)
box((0.16, 0.24, 0.14), (0, 1.22, -0.08), body, 0.03, 2)                        # neck
# screen: tilted slab facing +z/up
T = (-0.5, 0, 0)
box((0.744, 0.42, 0.07), (0, 1.41, -0.05), body, 0.035, 3, rot=T)
box((0.66, 0.34, 0.02), (0, 1.425, -0.01), dark, 0.01, 1, rot=T)
box((0.62, 0.30, 0.012), (0, 1.43, 0.0), scr, 0.004, 1, rot=T)
for k, w in enumerate((0.36, 0.24, 0.3)): box((w, 0.03, 0.006), (-0.1 + w/2 - 0.12, 1.49 - k*0.05, 0.03 + k*0.026), ui, 0.002, 1, rot=T)
box((0.744, 0.03, 0.08), (0, 1.585, -0.152), acc, 0.012, 1, rot=T)              # red top trim
finish('Prop_Computer'); export(sys.argv[1])
