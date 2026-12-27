# Prop_Barrel_Large remake (@remake-d): fuel canister with steel rims, red hazard band, glowing level windows and a carry handle.
import sys; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__))); from build import *
reset()
body = mat('Bar_Body', '#3f4756', 0.6, 0.3); steel = mat('Bar_Steel', '#a7b0bc', 0.42, 0.85); band = mat('Bar_Band', '#e2483d', 0.55)
dark = mat('Bar_Dark', '#1c2028', 0.7, 0.2); glow = mat('Bar_Glow', '#22d3ee', 0.4, 0, '#22d3ee', 2.5); stripe = mat('Bar_Stripe', '#fde047', 0.55)
cyl(0.236, 1.0, (0, 0.56, 0), body, 32, 0.02, 2)
for y, h in ((0.05, 0.085), (1.03, 0.07)):  cyl(0.254, h, (0, y, 0), steel, 32, 0.02, 2)    # base + top rims
for y in (0.3, 0.82): cyl(0.248, 0.04, (0, y, 0), steel, 32, 0.012, 2)                      # ribs
cyl(0.242, 0.2, (0, 0.56, 0), band, 32, 0.01, 1)
for i in range(8):                                                                          # hazard ticks on the band
    a = i * math.pi / 4; box((0.05, 0.16, 0.02), (math.sin(a)*0.243, 0.56, math.cos(a)*0.243), stripe, 0.006, 1, rot=(0, a, 0))
for a in (0.5, 0.5 + math.pi):                                                              # level windows
    box((0.07, 0.2, 0.03), (math.sin(a)*0.238, 0.69 - 0.13, math.cos(a)*0.238), dark, 0.01, 1, rot=(0, a, 0))
for a in (0.5, 0.5 + math.pi):
    box((0.045, 0.13, 0.02), (math.sin(a)*0.25, 0.56, math.cos(a)*0.25), glow, 0.006, 1, rot=(0, a, 0))
cyl(0.2, 0.03, (0, 1.07, 0), dark, 28, 0.008, 1)                                            # lid
cyl(0.07, 0.04, (0.09, 1.09, 0), steel, 18, 0.01, 2)                                        # filler cap
cyl(0.035, 0.02, (0.09, 1.115, 0), band, 14, 0.005, 1)
for z in (-0.2, 0.2): box((0.035, 0.07, 0.035), (-0.08, 1.09, z), steel, 0.01, 1)          # handle posts
box((0.04, 0.03, 0.53), (-0.08, 1.11, 0), steel, 0.012, 2)
finish('Prop_Barrel_Large'); export(sys.argv[1])
