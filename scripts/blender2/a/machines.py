import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[-1] if sys.argv[-1].endswith('/') else './'
DK, MID = .22, .55   # dark / middle tone of a tinted part
def bolts(k, mat, pts, r=.025, axis='z', v=1.):
    for p in pts: k.cyl(mat, r, .022, p, axis, 6, bev=.005, v=v)
def dropper():   # a fat hopper pot on four splayed legs: funnel on top, porthole in the belly, a big nozzle over the belt
    k = Kit(MACH, .53)
    for sx in (-1, 1):
        for sz in (-1, 1):
            k.tube('Metal', [(sx*.60, .06, sz*.66), (sx*.55, .75, sz*.62), (sx*.42, 1.33, sz*.46)], .058, 8, steps=3, v=.8); k.lathe('Chassis', [(.13, 0), (.13, .05), (.085, .10), (.07, .10)], (sx*.60, 0, sz*.63), n=12, v=DK); k.ring('Accent', .085, .05, .07, (sx*.585, .32, sz*.648), n=12)
    for sz in (-1, 1): k.tube('Metal', [(-.56, .98, sz*.575), (.56, .98, sz*.575)], .032, 6, v=.6)
    k.lathe('Chassis', [(.24, 1.17), (.44, 1.25), (.60, 1.42), (.655, 1.64), (.63, 1.86), (.52, 2.02), (.40, 2.08)], n=28)
    k.lathe('Accent', [(.655, 1.56), (.685, 1.575), (.685, 1.70), (.655, 1.715)], n=28); bolts(k, 'Metal', [(.688*math.sin(R(a)), 1.637, .688*math.cos(R(a))) for a in ()])
    k.lathe('Accent', [(.42, 2.04), (.47, 2.10), (.68, 2.33), (.735, 2.35), (.735, 2.40), (.66, 2.40), (.43, 2.16), (0, 2.12)], n=28); k.lathe('Chassis', [(.50, 2.06), (.53, 2.08), (.53, 2.12), (.48, 2.14)], n=24, v=DK)
    k.lathe('Metal', [(.40, 1.24), (.41, 1.12), (.27, .98), (.27, .94)], n=22, v=.9); k.lathe('Chassis', [(.30, .955), (.335, .94), (.335, .885), (.27, .875), (.24, .93)], n=22, v=DK); k.tor('Emissive', .285, .022, (0, .878, 0), n=24, m=6)
    # porthole: round glowing window with a heavy frame, front and back
    for s in (1, -1):
        k.cyl('Chassis', .275, .16, (0, 1.63, s*.60), 'z', 24, bev=.02, v=DK); k.ring('Metal', .29, .195, .06, (0, 1.63, s*.695), 'z', 24, bev=.018); k.sph('Emissive', .19, (0, 1.63, s*.665), (1, 1, .35), 18, 6)
        for a in range(6): k.cyl('Chassis', .022, .03, (.243*math.cos(R(60*a+30)), 1.63+.243*math.sin(R(60*a+30)), s*.73), 'z', 6, bev=.004, v=DK)
        k.ext('Accent', [(0, -.16), (.17, .02), (.075, .02), (.075, .13), (-.075, .13), (-.075, .02), (-.17, .02)], .045, (0, 1.235, s*.475), bev=.012, rot=(-s*38, 0, 0) if s > 0 else (38, 0, 0))   # "down here" arrow
    # crank wheel (turns)
    k.cyl('Metal', .075, .10, (.665, 1.63, 0), 'x', 12, v=.7); k.node('SpinX_a', (.72, 1.63, 0)); k.ext('Accent', gear(9, .205, .16), .05, (.715, 1.63, 0), 'x', bev=.008); k.cyl('Metal', .07, .09, (.722, 1.63, 0), 'x', 10)
    return k.finish(OUT+'pad-dropper.glb')
def furnace():   # a potbelly furnace with a fire-lit grin: arch base over the belt, dome, chimney flue, bellows pipe
    k = Kit(MACH, .53); T = 1.42
    for s in (-1, 1):   # stone legs either side of the tunnel
        k.box('Chassis', (2.10, .16, .56), (0, .08, s*.90), .04, 2, v=DK); k.ext('Chassis', [(-.98, .14), (-.62, .14), (-.62, .70)]+[(-.62*math.cos(R(a)), .70+.45*math.sin(R(a))) for a in (30, 60, 90, 120, 150)]+[(.62, .70), (.62, .14), (.98, .14), (.92, 1.42), (-.92, 1.42)], .46, (0, 0, s*.90), bev=.035, seg=2)
        for x in (-.80, .80): k.box('Metal', (.17, .10, .52), (x, .62, s*.90), .02, 1, v=.7)
    k.box('Chassis', (1.92, .20, 2.12), (0, 1.40, 0), .05, 2, v=MID)
    k.lathe('Chassis', [(.96, 1.46), (1.05, 1.56), (1.05, 1.74), (.98, 1.98), (.80, 2.20), (.52, 2.35), (.34, 2.40)], n=32, squash=(1, 1.04)); k.lathe('Accent', [(1.03, 1.50), (1.075, 1.52), (1.075, 1.60), (1.05, 1.62)], n=32, squash=(1, 1.04))
    for a in range(0, 360, 45):
        if a % 180 != 0: k.tube('Metal', [(1.05*math.sin(R(a+0)), 1.66, 1.09*math.cos(R(a))), (.955*math.sin(R(a)), 2.02, .995*math.cos(R(a))), (.70*math.sin(R(a)), 2.28, .73*math.cos(R(a)))], .036, 5, steps=2, v=.75)
    for s in (1, -1):   # oven door: round frame, two glowing vents and a barred fire mouth, so it grins at you
        k.cyl('Chassis', .50, .26, (0, 1.80, s*.945), 'z', 30, bev=.03, v=DK); k.ring('Accent', .52, .42, .08, (0, 1.80, s*1.085), 'z', 30, bev=.022)
        k.ext('Emissive', [(-.35, -.01)]+[(.35*math.cos(R(a)), -.01+.32*math.sin(R(a))) for a in (205, 230, 250, 270, 290, 310, 335)]+[(.35, -.01)], .06, (0, 1.80, s*1.075), bev=.01)
        for x in (-.18, 0, .18): k.box('Metal', (.04, .33, .04), (x, 1.66, s*1.125), .01, 1, v=.6)
        for x in (-.155, .155): k.sph('Emissive', .078, (x, 1.96, s*1.085), (1, 1.2, .5), 10, 6)
        for x in (-.55, .55): k.box('Metal', (.10, .20, .10), (x, 1.80, s*.99), .02, 1)
    # tunnel mouths glow on both belt ends
    for s in (-1, 1): k.ext('Emissive', arc(.66, .60, 0, 180, 10), .04, (s*.985, .72, 0), 'x', bev=.008); k.ext('Metal', arc(.75, .66, 0, 180, 12), .10, (s*.965, .72, 0), 'x', bev=.015); [k.box('Metal', (.10, .60, .09), (s*.965, .42, z), .015, 1) for z in (-.705, .705)]
    k.box('Chassis', (1.80, .30, 1.22), (0, 1.29, 0), .02, 1, v=DK)
    # flue + collar, side bellows
    k.lathe('Metal', [(.36, 2.34), (.40, 2.38), (.40, 2.46), (.33, 2.48)], n=22); k.cyl('Chassis', .285, .42, (0, 2.60, 0), n=20, v=MID); k.lathe('Accent', [(.28, 2.66), (.33, 2.68), (.33, 2.77), (.28, 2.80)], n=20); k.tor('Emissive', .295, .026, (0, 2.54, 0), n=20, m=6)
    for s in (-1, 1): k.tube('Metal', [(s*.62, 2.22, -.45), (s*.80, 2.40, -.55), (s*.98, 2.20, -.60), (s*1.0, 1.44, -.62)], .085, 9, steps=3, v=.85); k.ring('Accent', .12, .07, .06, (s*1.0-s*.005, 1.55, -.62), n=12)
    k.cyl('Metal', .10, .06, (.62, 1.98, .82), 'z', 14, rot=(62, 0, 0)); k.cyl('Emissive', .065, .03, (.62, 1.995, .85), 'z', 12, rot=(62, 0, 0))
    return k.finish(OUT+'pad-furnace.glb')
def upgrader():   # a wash-tunnel arch: two spinning rollers, a scanner hood and a big "level up" sign
    k = Kit(MACH, .72)
    for s in (-1, 1):
        k.box('Chassis', (1.62, .14, .36), (0, .07, s*.93), .035, 2, v=DK)
        for x in (-.64, .64): k.box('Chassis', (.26, 1.62, .30), (x, .92, s*.93), .05, 2, top=(.9, .9)); k.box('Accent', (.275, .14, .315), (x, .40, s*.93), .02, 1); k.box('Emissive', (.05, .62, .03), (x, 1.10, s*1.075), .008, 1)
        k.box('Metal', (1.04, .10, .22), (0, .52, s*.93), .02, 1, v=.7)
    k.ext('Chassis', [(-.80, 1.70), (.80, 1.70), (.80, 1.92), (.60, 2.12), (-.60, 2.12), (-.80, 1.92)], 2.18, (0, 0, 0), bev=.05, seg=2); k.box('Chassis', (1.30, .10, 1.44), (0, 1.67, 0), .02, 1, v=DK); k.box('Emissive', (.80, .05, 1.10), (0, 1.622, 0), .01, 1)
    for s in (-1, 1):   # level-up sign on both faces + chevrons down the hood
        k.ext('Chassis', rr(.78, .66, .12), .10, (0, 2.10, s*1.02), bev=.02, v=DK); k.ext('Metal', rr(.86, .74, .15), .05, (0, 2.10, s*.985), bev=.015)
        k.ext('Emissive', arrow(.46, .28, .42, .72), .05, (0, 2.205, s*1.085), bev=.012); k.ext('Accent', chev(.46, .21, .10), .05, (0, 1.985, s*1.085), bev=.01); k.ext('Accent', chev(.46, .21, .10), .05, (0, 1.865, s*1.085), bev=.01)
    for x in (-.5, .5): k.lathe('Metal', [(.10, 2.08), (.10, 2.17), (.05, 2.20), (.05, 2.26)], (x, 0, 0), n=12); k.lathe('Emissive', [(.045, 2.25), (.085, 2.30), (.085, 2.38), (.05, 2.44), (0, 2.46)], (x, 0, 0), n=12)
    k.tor('Metal', .20, .035, (0, 2.12, 0), n=18, m=6); k.lathe('Accent', [(.17, 2.10), (.15, 2.34), (.10, 2.46), (0, 2.50)], n=16)
    for i, s in enumerate((-1, 1)):   # rollers
        k.node('SpinY_%s' % 'ab'[i], (0, 1.10, s*.93)); k.cyl('Metal', .05, 1.08, (0, 1.12, s*.93), n=10)
        k.lathe('Accent', [(.09, .62), (.165, .66), (.19, .74), (.165, .82), (.19, .90), (.165, .98), (.19, 1.06), (.165, 1.14), (.19, 1.22), (.165, 1.30), (.19, 1.38), (.165, 1.46), (.09, 1.50)], (0, 0, s*.93), n=8); [k.box('Metal', (.035, .80, .03), (.178*math.cos(R(a)), 1.06, s*.93+.178*math.sin(R(a))), .008, 1, rot=(0, -a, 0)) for a in range(0, 360, 90)]
    return k.finish(OUT+'pad-upgrader.glb')
def collector():   # a bank vault that eats the belt: round safe door, stamping press over the mouth, coin on the hood
    k = Kit(MACH, .53)
    k.box('Chassis', (1.72, .16, 1.78), (.08, .08, 0), .04, 2, v=DK); k.box('Chassis', (1.30, 1.62, 1.52), (.27, .96, 0), .10, 3)
    for y in (.30, 1.62): k.box('Accent', (1.36, .11, 1.58), (.27, y, 0), .03, 2)
    for x in (-.30, .84):
        for z in (-.70, .70): k.cyl('Metal', .055, 1.42, (x, .96, z*1.03), n=10, v=.8)
    for s in (1, -1):   # round vault door
        k.cyl('Chassis', .50, .14, (.27, .95, s*.77), 'z', 30, bev=.03, v=DK); k.ring('Metal', .50, .37, .08, (.27, .95, s*.845), 'z', 30, bev=.022); k.cyl('Chassis', .36, .08, (.27, .95, s*.85), 'z', 24, bev=.02, v=.8)
        for a in range(8): k.cyl('Accent', .034, .03, (.27+.435*math.cos(R(45*a+22)), .95+.435*math.sin(R(45*a+22)), s*.89), 'z', 8, bev=.006)
        k.node('SpinZ_%s' % ('a' if s > 0 else 'b'), (.27, .95, s*.90)); k.tor('Accent', .19, .026, (.27, .95, s*.905), 'z', 20, 6); k.cyl('Emissive', .072, .06, (.27, .95, s*.905), 'z', 12); [k.box('Metal', (.40, .040, .032), (.27, .95, s*.895), .01, 1, rot=(0, 0, a)) for a in (0, 60, 120)]
        k.node('Body')
    k.lathe('Metal', [(.40, 1.77), (.46, 1.79), (.46, 1.86), (.34, 1.90)], (.27, 0, 0), n=22, v=.8)
    # coin crest facing both ways
    k.box('Chassis', (.46, .10, .26), (.27, 1.90, 0), .03, 1, v=DK); k.cyl('Accent', .165, .09, (.27, 2.035, 0), 'z', 22, bev=.02); k.ring('Metal', .175, .135, .11, (.27, 2.035, 0), 'z', 22, bev=.012); [k.ext('Emissive', star(5, .085, .040), .02, (.27, 2.035, s*.052), bev=.004) for s in (-1, 1)]
    # intake: jaws, warning lip, two posts carrying the press
    k.box('Chassis', (.36, .16, 1.40), (-.60, .26, 0), .03, 2, v=MID); k.ext('Chassis', arc(.62, .47, 0, 180, 12), .20, (-.44, .74, 0), 'x', bev=.02, v=DK); k.ext('Emissive', arc(.475, .43, 0, 180, 12), .10, (-.50, .74, 0), 'x', bev=.008); k.box('Chassis', (.06, .92, .90), (-.372, .74, 0), .01, 1, v=.10)
    for s in (-1, 1): k.box('Chassis', (.22, .44, .16), (-.44, .53, s*.545), .02, 1, v=DK); k.box('Metal', (.15, 1.68, .15), (-.76, .98, s*.80), .03, 2, v=.8); k.box('Accent', (.17, .12, .17), (-.76, .46, s*.80), .02, 1); k.box('Chassis', (.28, .10, .26), (-.76, .05, s*.78), .025, 1, v=DK)
    k.box('Chassis', (.36, .24, 1.80), (-.76, 1.86, 0), .05, 2); k.box('Emissive', (.03, .06, 1.10), (-.943, 1.86, 0), .008, 1); k.cyl('Metal', .13, .16, (-.76, 1.72, 0), n=14, v=.7)
    k.node('Stamp', (-.76, 1.50, 0)); k.cyl('Metal', .062, .36, (-.76, 1.66, 0), n=12); k.box('Accent', (.30, .15, .82), (-.76, 1.46, 0), .035, 2); k.box('Chassis', (.26, .06, .74), (-.76, 1.36, 0), .015, 1, v=DK)
    return k.finish(OUT+'pad-collector.glb')
SEG = 1.52
def belt():   # one 1.52 m belt module: channel rails, side rollers, a leg; plus the moving cleats
    k = Kit(MACH, .72); L = SEG
    k.box('Chassis', (L-.012, .16, 1.16), (0, .37, 0), .02, 1, v=DK)
    k.box('Chassis', (L-.004, .06, 1.10), (0, .525, 0), .008, 1, v=.13)   # rubber
    for s in (-1, 1):
        prof = [(-.055, .24), (.045, .24), (.065, .28), (.065, .56), (.035, .625), (-.035, .625), (-.055, .59)]; k.ext('Metal', [(x*s, y) for x, y in prof], L-.008, (0, 0, s*.645), 'z', bev=.010, rot=(0, 90, 0) if s < 0 else (0, 90, 0))
        k.box('Emissive', (L-.20, .035, .024), (0, .535, s*.715), .006, 1)
        for x in (-L/3, 0, L/3): k.cyl('Chassis', .070, .035, (x, .395, s*.718), 'z', 14, bev=.01, v=MID); k.cyl('Accent', .034, .03, (x, .395, s*.738), 'z', 8)
        k.box('Chassis', (.17, .28, .13), (0, .15, s*.56), .03, 1, v=MID); k.box('Chassis', (.32, .055, .24), (0, .028, s*.60), .018, 1, v=DK)
    k.box('Metal', (.10, .08, 1.0), (0, .13, 0), .02, 1, v=.6)
    k.node('Cleat', (0, .565, 0))
    for i in range(4): x = -L/2+L*(i+.5)/4; [k.ext('Accent', [(0, 0), (.09, 0), (0, s*.40), (-.09, s*.40)] if s > 0 else [(.09, 0), (0, 0), (-.09, s*.40), (0, s*.40)], .022, (x, .566, 0), rot=(90, 0, 0), bev=0) for s in (-1, 1)]
    return k.finish(OUT+'belt.glb')
def beltend():   # the round nose of a belt, facing +x
    k = Kit(MACH, .72); k.cyl('Metal', .135, 1.10, (0, .42, 0), 'z', 20, v=.9)
    for a in range(0, 360, 60): k.box('Chassis', (.03, .03, 1.06), (.135*math.cos(R(a)), .42+.135*math.sin(R(a)), 0), .006, 1, rot=(0, 0, a), v=DK)
    for s in (-1, 1): k.ext('Chassis', [(-.14, .22), (.05, .22), (.18, .32), (.20, .46), (.14, .60), (.0, .655), (-.14, .655)], .15, (0, 0, s*.655), bev=.025, seg=2, v=.85); k.cyl('Accent', .075, .05, (.03, .43, s*.742), 'z', 14, bev=.015); k.box('Chassis', (.22, .22, .13), (-.02, .11, s*.655), .03, 1, v=DK)
    return k.finish(OUT+'belt-end.glb')
def turbo():   # bolt-on turbo motor for the belt side (front faces +z)
    k = Kit(MACH, .72); k.box('Chassis', (.60, .30, .14), (0, .40, .01), .04, 2); k.box('Metal', (.50, .06, .10), (0, .575, .01), .02, 1); k.ring('Chassis', .215, .165, .08, (0, .40, .085), 'z', 20, v=DK)
    for s in (-1, 1): k.tube('Emissive', [(s*.24, .30, .08), (s*.27, .40, .085), (s*.24, .50, .08)], .018, 5, steps=2)
    k.node('SpinZ_a', (0, .40, .10)); k.ext('Accent', gear(8, .165, .125), .05, (0, .40, .11), bev=.007); k.cyl('Metal', .06, .07, (0, .40, .12), 'z', 10)
    return k.finish(OUT+'belt-turbo.glb')
PAD = {'Chassis': ('#5b6880', .5, .2, 0), 'Metal': ('#b4bcc9', .35, .7, 0), 'Plate': ('#22c55e', .4, 0, .6), 'Mark': ('#ffffff', .4, 0, .6)}
def buypad():   # step-on button: rounded base, hazard ring, springy cap with an up arrow
    k = Kit(PAD); k.ext('Chassis', rr(2.12, 2.12, .34, 5), .06, (0, .03, 0), 'y', bev=.018, seg=2)
    k.ext('Metal', rr(1.86, 1.86, .30, 5), .05, (0, .062, 0), 'y', bev=.014, seg=1, v=.8); k.ext('Chassis', rr(1.76, 1.76, .27, 5), .05, (0, .070, 0), 'y', bev=.01, v=.45)
    for sx in (-1, 1):
        for sz in (-1, 1): k.cyl('Metal', .062, .03, (sx*.885, .068, sz*.885), n=8, bev=.01)
    for a in range(4): [k.ext('Mark', [(-.07, -.028), (.03, -.028), (.07, .028), (-.03, .028)], .012, ((x if a % 2 == 0 else (.982 if a == 1 else -.982)), .066, (x if a % 2 else (.982 if a == 0 else -.982))), rot=(-90, 90 if a % 2 else 0, 0), bev=0) for x in (-.45, -.225, 0, .225, .45)]
    k.node('Cap', (0, .09, 0)); k.ext('Plate', rr(1.60, 1.60, .25, 5), .09, (0, .125, 0), 'y', bev=.035, seg=3); k.ext('Mark', arrow(.62, .70, .42, .55), .02, (0, .178, 0), 'y', bev=.008)
    return k.finish(OUT+'buy-pad.glb')
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if not a.endswith('/')]
    for f in (dropper, furnace, upgrader, collector, belt, beltend, turbo, buypad):
        if not want or f.__name__ in want: f()
