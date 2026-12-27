import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
OUT = sys.argv[-1] if sys.argv[-1].endswith('/') else './'
def eyes_face(k, y, z, dx, w, h, smile=True):
    k.node('Eyes', (0, y, z))
    for s in (-1, 1): k.sph('VisorGlow', .5, (s*dx, y, z), (w, h, .05), 12, 6)
    k.node('Body')
    if smile: k.tube('VisorGlow', [(-.07, y-h*.5-.045, z), (0, y-h*.5-.08, z+.004), (.07, y-h*.5-.045, z)], .012, 6, steps=4)
def worker():   # common: "Bolt", a small builder with a hard hat, a screen face and big boots
    k = Kit(ROBOT)
    k.box('Armor', (.60, .44, .44), (0, 1.19, 0), .12, 3, top=(.94, .94))
    k.ext('DarkMetal', rr(.47, .31, .09), .05, (0, 1.17, .215), bev=.012, v=.75)
    k.ext('Trim', rr(.53, .37, .12), .04, (0, 1.17, .200), bev=.012)
    eyes_face(k, 1.20, .243, .105, .085, .125)
    for s in (-1, 1): k.sph('CoreGlow', .5, (s*.175, 1.095, .240), (.05, .03, .02), 8, 4)
    for s in (-1, 1): k.cyl('Trim', .105, .07, (s*.315, 1.18, 0), 'x', 16, bev=.02); k.cyl('DarkMetal', .055, .05, (s*.345, 1.18, 0), 'x', 12)
    # hard hat
    k.sph('Trim', .31, (0, 1.36, 0), (1, .62, .86), 20, 6, lo=0); k.lathe('Trim', [(.30, 0), (.345, .012), (.345, .036), (.30, .045)], (0, 1.345, .025), n=22, squash=(1, .92))
    k.tube('Trim', [(0, 1.38, .25), (0, 1.52, .17), (0, 1.555, 0), (0, 1.52, -.17), (0, 1.38, -.25)], .035, 6, v=.8, steps=3)
    k.cyl('DarkMetal', .06, .07, (0, 1.42, .255), 'z', 12); k.cyl('CoreGlow', .042, .03, (0, 1.42, .292), 'z', 12)
    k.cyl('DarkMetal', .10, .10, (0, .955, 0), n=14); k.ring('DarkMetal', .125, .08, .03, (0, .955, 0), n=14, v=1.7)
    # barrel body with a dial
    k.lathe('Armor', [(.17, .46), (.235, .50), (.255, .62), (.25, .78), (.20, .90), (.13, .93)], n=20, squash=(1, .86))
    k.lathe('Trim', [(.252, .555), (.266, .565), (.266, .615), (.256, .625)], n=20, squash=(1, .87)); k.box('DarkMetal', (.10, .075, .04), (0, .59, .225), .012, 1)
    k.cyl('DarkMetal', .105, .05, (0, .755, .195), 'z', 18, rot=(82, 0, 0)); k.tor('Trim', .10, .016, (0, .757, .222), n=18, m=6, rot=(82, 0, 0)); k.sph('CoreGlow', .075, (0, .757, .215), (1, 1, .35), 14, 6)
    k.box('DarkMetal', (.27, .27, .12), (0, .74, -.225), .04, 2)
    for s in (-1, 1): k.cyl('CoreGlow', .036, .17, (s*.07, .75, -.282), n=8)
    for s in (-1, 1):
        k.node('ArmL' if s < 0 else 'ArmR', (s*.285, .84, 0)); k.sph('Trim', .088, (s*.295, .84, 0), n=12, m=7)
        k.tube('DarkMetal', [(s*.30, .83, 0), (s*.37, .71, .02), (s*.36, .60, .08)], .042, 8, steps=3, v=1.5)
        k.cyl('Armor', .082, .15, (s*.357, .565, .098), n=14, r2=.062, bev=.02, rot=(-24, 0, 0))
        k.sph('DarkMetal', .066, (s*.356, .475, .137), n=10, m=6, v=1.4)
        for a in (-1, 1): k.tube('DarkMetal', [(s*.356+a*.03, .47, .145), (s*.356+a*.075, .42, .175), (s*.356+a*.035, .365, .20)], .026, 6, v=1.4, steps=2)
    k.node('Body'); k.box('DarkMetal', (.32, .10, .22), (0, .44, 0), .035, 2)
    for s in (-1, 1):
        k.cyl('DarkMetal', .055, .26, (s*.125, .30, .01), n=10, v=1.5); k.ring('Trim', .078, .05, .035, (s*.125, .27, .01), n=12)
        k.box('Armor', (.205, .15, .31), (s*.135, .10, .055), .055, 3, top=(.82, .72), shift=(0, -.02)); k.box('DarkMetal', (.215, .045, .325), (s*.135, .023, .055), .012, 1); k.sph('Trim', .098, (s*.135, .055, .135), (1, .85, .75), 12, 4, lo=0)
    return k.finish(OUT+'robot-worker.glb')
def drone():   # rare: "Buzz", one big curious eye between two spinning fans
    k = Kit(ROBOT); cy = .66
    k.sph('Armor', .30, (0, cy, 0), (1, .98, .98), 24, 12); k.lathe('DarkMetal', [(.296, -.022), (.308, -.014), (.308, .014), (.296, .022)], (0, cy, -.01), n=24)
    k.ring('Trim', .235, .165, .07, (0, cy, .262), 'z', 24, bev=.02); k.sph('DarkMetal', .19, (0, cy, .235), (1, 1, .62), 20, 9, v=.7)
    k.node('Eyes', (0, cy, .345)); k.sph('VisorGlow', .118, (0, cy, .335), (1, 1, .28), 20, 7)
    k.node('Body'); k.sph('DarkMetal', .055, (0, cy, .366), (1, 1, .3), 12, 6, v=.4); k.sph('VisorGlow', .024, (.045, cy+.05, .379), (1, 1, .4), 8, 5)
    k.ext('Armor', arc(.275, .20, 28, 152, 10), .12, (0, cy+.012, .295), bev=.02, v=.9)   # heavy eyelid
    for s in (-1, 1): k.tube('CoreGlow', [(s*.225, cy-.10, .185), (s*.17, cy-.19, .175), (s*.09, cy-.245, .155)], .014, 6, steps=3)
    for s in (-1, 1):
        x = s*.445
        k.box('DarkMetal', (.16, .06, .10), (s*.30, cy+.10, 0), .02, 1, rot=(0, 0, s*18)); k.ring('Armor', .162, .128, .11, (x, cy+.14, 0), n=22, bev=.018); k.ring('Trim', .168, .15, .03, (x, cy+.14, 0), n=22, bev=.006)
        k.tube('DarkMetal', [(x-.13, cy+.105, 0), (x+.13, cy+.105, 0)], .012, 5); k.tor('CoreGlow', .145, .011, (x, cy+.078, 0), n=22, m=5)
        k.node('RotorL' if s < 0 else 'RotorR', (x, cy+.14, 0)); k.cyl('Trim', .032, .06, (x, cy+.14, 0), n=10)
        for a in range(4): k.box('DarkMetal', (.092, .010, .048), (x+.075*math.cos(R(90*a)), cy+.14, .075*math.sin(R(90*a))), .003, 1, rot=(24, -90*a, 0), v=2.2)
        k.node('Body')
        k.tube('DarkMetal', [(s*.09, cy+.27, -.02), (s*.12, cy+.42, -.05), (s*.20, cy+.52, -.02)], .015, 6, v=1.6, steps=4); k.sph('CoreGlow', .045, (s*.20, cy+.54, -.02), n=10, m=6)
        k.ext('Trim', [(0, 0), (-.17, .10), (-.20, .21), (-.12, .20), (.02, .10)], .035, (s*.10, cy+.02, -.24), rot=(0, 90-s*22, 0), bev=.01)
        k.tube('DarkMetal', [(s*.12, cy-.25, .04), (s*.19, cy-.38, .06), (s*.13, cy-.47, .12)], .024, 7, v=1.5, steps=3); k.sph('Trim', .036, (s*.19, cy-.375, .06), n=8, m=5)
        k.ext('DarkMetal', arc(.07, .036, 200 if s > 0 else -20, 330 if s > 0 else 110-220, 5), .05, (s*.075, cy-.475, .13), bev=.008, v=1.3)
    k.cyl('DarkMetal', .13, .10, (0, cy-.32, -.03), r2=.17, n=18); k.lathe('Trim', [(.085, 0), (.135, .02), (.135, .05), (.09, .07)], (0, cy-.41, -.03), n=18); k.lathe('CoreGlow', [(0, -.25), (.035, -.18), (.08, 0)], (0, cy-.405, -.03), n=12)
    k.box('DarkMetal', (.15, .13, .10), (0, cy+.03, -.31), .03, 2); k.cyl('CoreGlow', .04, .03, (0, cy+.03, -.365), 'z', 10)
    return k.finish(OUT+'robot-drone.glb')
def mech():   # epic: "Brute", all shoulders and fists, a grumpy little head
    k = Kit(ROBOT)
    k.ext('Armor', [(-.24, .72), (.24, .72), (.40, 1.12), (.38, 1.36), (.20, 1.46), (-.20, 1.46), (-.38, 1.36), (-.40, 1.12)], .42, (0, 0, -.02), bev=.055, seg=2)
    k.ext('DarkMetal', [(-.17, .80), (.17, .80), (.27, 1.13), (.23, 1.30), (-.23, 1.30), (-.27, 1.13)], .06, (0, 0, .195), bev=.015, v=.85)
    k.ring('Trim', .135, .095, .06, (0, 1.10, .235), 'z', 20, bev=.015); k.sph('CoreGlow', .10, (0, 1.10, .225), (1, 1, .45), 16, 7)
    for i in range(3): k.box('Trim', (.20-.03*i, .022, .025), (0, .935-.05*i, .232), .006, 1, v=.85)
    for s in (-1, 1): k.tube('CoreGlow', [(s*.16, 1.12, .232), (s*.215, 1.16, .232), (s*.225, 1.25, .232)], .011, 5, steps=2)
    k.cyl('DarkMetal', .13, .10, (0, 1.47, .03), n=14, v=1.3)
    k.box('Armor', (.32, .27, .31), (0, 1.60, .055), .065, 3, top=(.86, .8)); k.box('DarkMetal', (.27, .115, .05), (0, 1.60, .20), .02, 2, v=.7); k.box('Trim', (.22, .07, .09), (0, 1.505, .19), .022, 2)
    k.ext('Armor', [(-.17, .045), (0, -.03), (.17, .045), (.17, .10), (0, .045), (-.17, .10)], .09, (0, 1.645, .205), bev=.012, v=.85)   # frown
    k.node('Eyes', (0, 1.598, .229))
    for s in (-1, 1): k.ext('VisorGlow', [(-.045, -.026), (.05, -.026), (.05, .034), (-.045, .010)] if s > 0 else [(-.05, -.026), (.045, -.026), (.045, .010), (-.05, .034)], .02, (s*.065, 1.598, .229), bev=.004)
    k.node('Body')
    for s in (-1, 1): k.lathe('Trim', [(.045, 0), (.04, .06), (.022, .13), (0, .19)], (s*.155, 1.66, .02), n=8, rot=(0, 0, -s*28))
    for s in (-1, 1): k.cyl('DarkMetal', .072, .40, (s*.15, 1.33, -.285), n=12, v=1.4, rot=(-10, 0, 0)); k.ring('Trim', .09, .055, .05, (s*.15, 1.53, -.32), n=12, rot=(-10, 0, 0)); k.cyl('CoreGlow', .056, .03, (s*.15, 1.52, -.318), n=10, rot=(-10, 0, 0))
    k.box('DarkMetal', (.42, .34, .16), (0, 1.12, -.25), .04, 2)
    for s in (-1, 1):
        k.node('ArmL' if s < 0 else 'ArmR', (s*.40, 1.33, 0)); x = s*.485
        k.sph('Armor', .195, (s*.47, 1.34, 0), (.92, .92, 1.0), 16, 8, lo=-28); k.lathe('Trim', [(.178, -.10), (.20, -.09), (.20, -.055), (.182, -.045)], (s*.47, 1.34, 0), n=18, squash=(.93, 1)); k.cyl('CoreGlow', .035, .04, (s*.50, 1.42, .155), 'z', 8)
        k.cyl('DarkMetal', .085, .28, (x, 1.13, .01), n=12, v=1.5); k.cyl('Trim', .10, .13, (x, 1.015, .02), 'x', 14, bev=.02)
        k.box('Armor', (.255, .30, .27), (x+s*.025, .84, .045), .07, 3, top=(.82, .82)); k.ring('Trim', .135, .10, .045, (x+s*.025, .685, .055), n=16, v=.9)
        k.box('DarkMetal', (.215, .17, .22), (x+s*.02, .60, .075), .05, 2, v=1.2)
        for i in range(3): k.box('Trim', (.056, .062, .05), (x+s*.02+(i-1)*.066, .615, .178), .016, 1)
    k.node('Body'); k.lathe('DarkMetal', [(.16, .60), (.23, .64), (.23, .72), (.18, .78)], n=16, squash=(1, .8), v=1.2)
    for s in (-1, 1):
        x = s*.20; k.sph('Trim', .10, (s*.18, .60, .02), n=12, m=6); k.cyl('DarkMetal', .085, .28, (x, .45, .02), n=10, v=1.5)
        k.box('Armor', (.27, .34, .33), (x+s*.02, .235, .035), .065, 3, top=(.72, .72)); k.box('Trim', (.16, .15, .05), (x+s*.02, .30, .185), .02, 2, rot=(-9, 0, 0)); k.box('DarkMetal', (.30, .07, .43), (x+s*.02, .037, .065), .02, 1)
        k.sph('Armor', .135, (x+s*.02, .07, .185), (1, .75, 1), 12, 4, lo=0, v=.9); k.box('CoreGlow', (.17, .02, .02), (x+s*.02, .035, .283), .004, 1)
    return k.finish(OUT+'robot-mech.glb')
def titan():   # legendary: "Knight", plumed helmet, round shield, great hammer, banner plates
    k = Kit(ROBOT)
    k.lathe('Armor', [(.15, .78), (.19, .84), (.25, 1.05), (.30, 1.24), (.26, 1.36), (.12, 1.42)], n=18, squash=(1, .72))
    k.ext('Trim', [(-.05, .86), (.05, .86), (.13, 1.20), (.22, 1.32), (.12, 1.35), (0, 1.24), (-.12, 1.35), (-.22, 1.32), (-.13, 1.20)], .05, (0, 0, .205), bev=.014, rot=(-4, 0, 0)); k.ext('CoreGlow', [(0, -.075), (.055, 0), (0, .075), (-.055, 0)], .05, (0, 1.17, .235), bev=.014)
    # helmet: T visor + crest
    k.cyl('DarkMetal', .09, .12, (0, 1.44, 0), n=12); k.lathe('Armor', [(.135, 1.45), (.165, 1.50), (.17, 1.66), (.14, 1.77), (.075, 1.83), (0, 1.845)], (0, 0, .01), n=18)
    k.box('DarkMetal', (.25, .075, .06), (0, 1.645, .152), .02, 1, v=.6); k.box('DarkMetal', (.055, .17, .06), (0, 1.56, .160), .015, 1, v=.6); k.lathe('Trim', [(.17, 1.695), (.184, 1.70), (.184, 1.735), (.165, 1.745)], (0, 0, .01), n=18)
    k.node('Eyes', (0, 1.645, .186))
    for s in (-1, 1): k.box('VisorGlow', (.075, .032, .02), (s*.065, 1.645, .186), .008, 1, rot=(0, 0, s*8))
    k.node('Body'); k.ext('CoreGlow', [(-.17, .0), (-.20, .13), (-.10, .22), (.06, .20), (.15, .08), (.13, .02), (.0, .09), (-.09, .07)], .045, (0, 1.78, -.02), 'x', bev=.015, rot=(0, -90, 0))
    for s in (-1, 1): k.ext('Trim', [(0, 0), (.06, .02), (.15, .16), (.16, .27), (.07, .17)], .035, (s*.155, 1.68, -.02), bev=.01, rot=(0, 0 if s > 0 else 180, 0))
    # back banner plates
    for i, a in enumerate((-20, 0, 20)): k.ext('Trim' if i == 1 else 'Armor', [(-.095, 0), (.095, 0), (.12, -.62), (0, -.74), (-.12, -.62)], .03, (math.sin(R(a))*.16, 1.31, -.235-(.03 if i == 1 else 0)), bev=.01, rot=(9, 0, a*.55), v=.8 if i != 1 else 1)
    k.lathe('DarkMetal', [(.14, .70), (.20, .73), (.20, .79), (.16, .82)], n=16, squash=(1, .8), v=1.3); k.ext('Trim', star(5, .075, .036), .04, (0, .755, .165), bev=.008)
    k.ext('Armor', [(-.10, 0), (.10, 0), (.075, -.24), (0, -.30), (-.075, -.24)], .035, (0, .72, .155), rot=(-8, 0, 0), bev=.012, v=.9)
    for s in (-1, 1):
        k.node('ArmL' if s < 0 else 'ArmR', (s*.34, 1.28, 0))
        for i in range(3): k.sph('Trim' if i == 1 else 'Armor', .17-.018*i, (s*(.375+.03*i), 1.31-.065*i, 0), (1, .75, 1.05), 14, 5, lo=0, rot=(0, 0, -s*24))
        k.cyl('DarkMetal', .06, .30, (s*.42, 1.09, 0), n=10, v=1.5); k.sph('Trim', .068, (s*.425, .94, .01), n=10, m=6); k.cyl('Armor', .085, .20, (s*.43, .85, .06), n=14, r2=.068, bev=.02, rot=(-24, 0, 0)); k.sph('DarkMetal', .072, (s*.43, .73, .12), n=10, m=6, v=1.4)
    k.node('ArmL'); c = (-.47, .86, .215); k.lathe('Armor', [(0, .05), (.10, .045), (.19, .015), (.215, -.02), (.19, -.03), (0, -.01)], c, 'z', 22); k.tor('Trim', .205, .024, (c[0], c[1], c[2]-.01), 'z', 22, 6); k.ext('Trim', star(4, .13, .045), .03, (c[0], c[1], c[2]+.052), bev=.008); k.sph('CoreGlow', .042, (c[0], c[1], c[2]+.065), n=10, m=6)
    k.node('ArmR'); k.cyl('DarkMetal', .024, .86, (.46, .68, .15), n=8, v=1.6, rot=(8, 0, 0)); k.box('Trim', (.17, .19, .30), (.46, 1.13, .215), .035, 2, rot=(8, 0, 0)); k.box('DarkMetal', (.19, .13, .16), (.46, 1.13, .215), .02, 1, rot=(8, 0, 0))
    for q in (-1, 1): k.cyl('CoreGlow', .055, .02, (.46, 1.13-q*.020, .215+q*.153), 'z', 12, rot=(98, 0, 0))
    k.sph('Trim', .036, (.46, .26, .09), n=8, m=5); k.node('Body')
    for s in (-1, 1):
        x = s*.15; k.cyl('DarkMetal', .075, .24, (x, .60, 0), n=10, v=1.5); k.sph('Trim', .085, (x, .47, .035), n=12, m=6); k.lathe('Armor', [(.115, .08), (.12, .16), (.085, .43)], (x, 0, 0), n=14); k.box('Trim', (.045, .24, .03), (x, .28, .10), .01, 1, rot=(-7, 0, 0))
        k.box('Armor', (.20, .10, .32), (x, .075, .055), .035, 2, top=(.8, .7), shift=(0, -.03)); k.box('DarkMetal', (.215, .04, .34), (x, .02, .055), .01, 1); k.sph('Trim', .09, (x, .045, .155), (1, .8, .8), 10, 4, lo=0)
    return k.finish(OUT+'robot-titan.glb')
def apex():   # mythic: "Oracle", a crowned mask over a caged star, floating hands, a turning ring
    k = Kit(ROBOT); y0 = .82
    k.sph('CoreGlow', .17, (0, y0, 0), n=18, m=10)
    for i in range(6): a = 60*i+30; k.tube('Armor', [(.10*math.cos(R(a)), y0-.30, .10*math.sin(R(a))), (.245*math.cos(R(a)), y0-.13, .245*math.sin(R(a))), (.255*math.cos(R(a)), y0+.10, .255*math.sin(R(a))), (.12*math.cos(R(a)), y0+.27, .12*math.sin(R(a)))], .036, 6, steps=4)
    k.lathe('Trim', [(.10, .24), (.165, .27), (.21, .33), (.15, .38), (.08, .40)], (0, y0, 0), n=18); k.lathe('Trim', [(0, -.80), (.045, -.60), (.10, -.42), (.15, -.32), (.10, -.27)], (0, y0, 0), n=12); k.lathe('Armor', [(.10, -.50), (.19, -.40), (.21, -.33), (.15, -.29)], (0, y0, 0), n=16, v=.85)
    for i in range(6): a = 60*i; k.ext('Armor', [(-.05, 0), (.05, 0), (.028, -.27), (0, -.33), (-.028, -.27)], .03, (.165*math.sin(R(a)), y0-.36, .165*math.cos(R(a))), rot=(-10 if a in (0, 60, 300) else 0, a, 0), bev=.01, v=.9)
    # mask
    k.cyl('DarkMetal', .06, .12, (0, y0+.42, 0), n=10); h = y0+.62
    k.sph('Armor', .20, (0, h, 0), (.95, 1.12, .92), 20, 11); k.ext('DarkMetal', [(-.135, .055), (0, .02), (.135, .055), (.12, -.05), (.045, -.15), (0, -.175), (-.045, -.15), (-.12, -.05)], .07, (0, h, .158), bev=.018, v=.6)
    k.ext('Trim', [(-.17, .085), (0, .035), (.17, .085), (.15, .125), (.025, .10), (0, .19), (-.025, .10), (-.15, .125)], .06, (0, h, .180), bev=.012)
    k.node('Eyes', (0, h-.012, .20))
    for s in (-1, 1): k.sph('VisorGlow', .5, (s*.062, h-.012, .197), (.085, .042, .03), 10, 5, rot=(0, 0, s*16))
    k.node('Body'); k.ext('VisorGlow', [(0, .035), (.014, 0), (0, -.035), (-.014, 0)], .02, (0, h-.105, .197), bev=0)
    k.lathe('Trim', [(.172, 0), (.195, .015), (.195, .05), (.168, .06)], (0, h+.09, 0), n=20)
    for i in range(7): a = (i-3)*32; L = .27-.035*abs(i-3); k.ext('Trim', [(-.032, 0), (.032, 0), (.014, L*.6), (0, L), (-.014, L*.6)], .028, (.188*math.sin(R(a)), h+.125, .188*math.cos(R(a))), rot=(8, a, 0), bev=.007)
    k.sph('CoreGlow', .034, (0, h+.145, .205), n=8, m=5)
    for s in (-1, 1):
        k.sph('Armor', .115, (s*.36, y0+.33, 0), (1.15, .6, 1), 14, 6, lo=-10, rot=(0, 0, -s*22)); k.ext('Trim', [(0, 0), (.10, .02), (.24, .20), (.17, .16), (.06, .10)], .04, (s*.38, y0+.36, 0), rot=(0, 0 if s > 0 else 180, 0), bev=.01); k.cyl('CoreGlow', .035, .03, (s*.36, y0+.275, 0), n=8)
        k.node('ArmL' if s < 0 else 'ArmR', (s*.48, y0-.02, .10)); x = s*.50
        k.cyl('Armor', .078, .16, (x, y0+.02, .10), n=14, r2=.058, bev=.018); k.ring('Trim', .085, .05, .035, (x, y0-.045, .10), n=14); k.sph('DarkMetal', .066, (x, y0-.105, .115), (1, .9, .8), 10, 6, v=1.4); k.cyl('CoreGlow', .03, .02, (x, y0+.105, .10), n=8)
        for i in range(4): k.tube('DarkMetal', [(x+(i-1.5)*.034, y0-.13, .13), (x+(i-1.5)*.044, y0-.20, .15), (x+(i-1.5)*.040, y0-.25, .13)], .015, 5, v=1.6, steps=2)
        k.node('Body')
    k.node('Ring', (0, y0, 0))
    for i in range(3): k.ext('Trim', arc(.455, .405, 120*i+8, 120*i+112, 12), .045, (0, y0, 0), 'y', bev=.01); a = 120*i; k.sph('CoreGlow', .036, (.43*math.cos(R(a)), y0, .43*math.sin(R(a))), n=8, m=5)
    return k.finish(OUT+'robot-apex.glb')
def rank():   # tier badges, authored around a 0.95 m robot whose middle is at the origin: three stars (T2), crown + wings (T3)
    k = Kit(ROBOT); k.node('Tier2', (0, .60, 0))
    for i in range(3): a = 120*i+90; k.ext('Trim', star(5, .075, .034), .03, (.25*math.cos(R(a)), .60, .25*math.sin(R(a))), rot=(0, 90-a, 0), bev=.007)
    k.tor('CoreGlow', .25, .010, (0, .60, 0), n=32, m=5)
    k.node('Tier3', (0, .57, 0)); k.lathe('Trim', [(.135, 0), (.155, .008), (.16, .05), (.14, .055)], (0, .55, 0), n=20)
    for i in range(5): a = 72*i+90; k.ext('Trim', [(-.05, 0), (.05, 0), (.022, .055), (0, .13), (-.022, .055)], .022, (.148*math.cos(R(a)), .592, .148*math.sin(R(a))), rot=(6, 90-a, 0), bev=.005); k.sph('CoreGlow', .021, (.155*math.cos(R(a)), .728, .155*math.sin(R(a))), n=8, m=5)
    k.node('Wings', (0, .08, -.24)); k.box('DarkMetal', (.17, .20, .08), (0, .08, -.25), .025, 2)
    for s in (-1, 1):
        for i, (L, a) in enumerate(((.47, 38), (.40, 14), (.31, -12))): k.ext('Trim', [(0, -.035), (L*.55, -.05), (L, .0), (L*.55, .045), (0, .035)], .025, (s*.07, .13-.055*i, -.27-.012*i), rot=(0, 0, a) if s > 0 else (0, 180, -a), bev=.007, v=1-.12*i)
        k.cyl('CoreGlow', .03, .03, (s*.05, .02, -.297), 'z', 8)
    return k.finish(OUT+'robot-rank.glb')
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if not a.endswith('/')]
    for f in (worker, drone, mech, titan, apex, rank):
        if not want or f.__name__ in want: f()
