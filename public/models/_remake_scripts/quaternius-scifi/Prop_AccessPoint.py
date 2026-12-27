# Prop_AccessPoint remake (@remake-d): wall-mounted access terminal: armoured housing, tilted keypad head with screen and status light.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('AP_Body', '#4a5262', 0.6, 0.35); steel = mat('AP_Steel', '#a7b0bc', 0.42, 0.85); face = mat('AP_Face', '#d5dbe3', 0.5, 0.1)
dark = mat('AP_Dark', '#1c2028', 0.7, 0.2); scr = mat('AP_Screen', '#22d3ee', 0.3, 0, '#22d3ee', 2.2); key = mat('AP_Key', '#8f99a6', 0.5, 0.6)
acc = mat('AP_Accent', '#e2483d', 0.5, 0, '#ef4444', 2.0); band = mat('AP_Band', '#e2483d', 0.55)
Y = 1.346
box((0.44, 0.468, 0.06), (0, Y, -0.627), steel, 0.02, 2)                         # wall plate
for sx in (-1, 1):
    for sy in (-1, 1): cyl(0.022, 0.02, (sx*0.17, Y + sy*0.17, -0.592), dark, 10, 0.005, 1, 'z')   # bolts
box((0.34, 0.34, 0.98), (0, Y, -0.12), body, 0.05, 3)                           # housing
for z in (-0.45, -0.2, 0.05): box((0.352, 0.352, 0.03), (0, Y, z), steel, 0.012, 2)   # ribs
box((0.346, 0.05, 0.3), (0, Y + 0.1, -0.33), band, 0.01, 1)                    # red stripe
for i in range(5): box((0.35, 0.018, 0.04), (0, Y - 0.08, -0.4 + i*0.07), dark, 0.005, 1)   # vents
# tilted keypad head at +z
T = (-0.35, 0, 0)
box((0.442, 0.44, 0.12), (0, Y, 0.53), face, 0.04, 3, rot=T)
box((0.34, 0.12, 0.02), (0, Y + 0.12, 0.555), dark, 0.008, 1, rot=T)
box((0.3, 0.09, 0.01), (0, Y + 0.123, 0.563), scr, 0.003, 1, rot=T)
for i in range(3):
    for j in range(3):
        box((0.07, 0.05, 0.025), (-0.09 + i*0.09, Y + 0.01 - j*0.075, 0.59 + j*0.026), key, 0.008, 1, rot=T)
cyl(0.025, 0.02, (0.16, Y + 0.17, 0.53), acc, 12, 0.005, 1, 'z', rot=None)   # status light
finish('Prop_AccessPoint'); export(sys.argv[1])
