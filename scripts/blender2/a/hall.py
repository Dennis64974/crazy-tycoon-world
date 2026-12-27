import sys, os; sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *
from machines import DK, MID
OUT = sys.argv[-1] if sys.argv[-1].endswith('/') else './'
def capital():   # the Capital's robot runway, same footprint and heights as the code-built one (rails, belt, drums, glass and beacons stay in code)
    k = Kit({'Chassis': ('#4d6285', .5, .25, 0), 'Metal': ('#aab6c8', .35, .7, 0), 'Accent': ('#f5b32b', .4, .2, 0), 'Emissive': ('#38bdf8', .3, 0, 1.6)}, .62); L, W = 20, 3.2
    k.ext('Chassis', [(-2.50, 0), (2.50, 0), (2.50, .12), (2.30, .24), (-2.30, .24), (-2.50, .12)], L+2.2, (0, 0, 0), 'x', bev=.03, v=DK*1.6); k.box('Metal', (L+1.4, .20, W+1.1), (0, .33, 0), .05, 2, v=.6)
    k.ext('Chassis', [(-2.02, .40), (2.02, .40), (1.86, .62), (1.85, .78), (-1.85, .78), (-1.86, .62)], L+.6, (0, 0, 0), 'x', bev=.03)
    for s in (-1, 1):
        for i in range(-3, 4):
            x = i*3; k.box('Metal', (.30, .44, .20), (x, .58, s*1.97), .05, 2, v=.8); k.cyl('Accent', .07, .05, (x, .60, s*2.075), 'z', 10)
        for i in range(-3, 3):
            for j in range(3): k.ext('Emissive', [(-.14, -.09), (.0, -.09), (.12, 0), (0, .09), (-.14, .09), (-.02, 0)], .03, (i*3+1.5+(j-1)*.42, .52, s*1.965), rot=(-s*36, 0, 0), bev=.006)   # runway arrows
        for i in range(-5, 6): k.box('Accent' if i % 2 else 'Chassis', (1.90, .03, .16), (i*1.98, .249, s*2.20), .01, 1, v=1 if i % 2 else DK)
        k.box('Metal', (L-.2, .07, .11), (0, 1.56, s*1.74), .025, 2)
        for x in (-8, -4, 0, 4, 8): k.box('Chassis', (.13, .70, .13), (x, 1.24, s*1.74), .03, 1, v=.7); k.sph('Accent', .075, (x, 1.60, s*1.74), n=10, m=5, lo=0)
    return k.finish(OUT+'capital-base.glb')
def arch():   # one robot-faced gantry, placed three times
    k = Kit({'Chassis': ('#4d6285', .5, .25, 0), 'Metal': ('#aab6c8', .35, .7, 0), 'Accent': ('#f5b32b', .4, .2, 0), 'Emissive': ('#38bdf8', .3, 0, 1.6)}, .62)
    ax = 0
    for s in (-1, 1):
        z = s*2.15; k.ext('Chassis', [(-.34, .24), (.34, .24), (.27, .60), (.21, 1.0), (.21, 2.20), (-.21, 2.20), (-.21, 1.0), (-.27, .60)], .44, (ax, 0, z), bev=.045, seg=2); k.box('Metal', (.54, .15, .54), (ax, 2.24, z), .04, 2); k.box('Accent', (.47, .10, .49), (ax, .98, z), .02, 1)
        for q in (-1, 1): k.box('Emissive', (.07, .80, .03), (ax, 1.60, z+q*.228), .008, 1)
        k.cyl('Metal', .15, .50, (ax, 1.25, z), 'x', 14, bev=.03, v=.8); k.cyl('Accent', .085, .55, (ax, 1.25, z), 'x', 8)
    k.ext('Chassis', arc(2.33, 1.99, 0, 180, 18), .34, (ax, 2.30, 0), 'x', bev=.035); k.ext('Metal', arc(2.39, 2.30, 0, 180, 18), .44, (ax, 2.30, 0), 'x', bev=.015, v=.85); k.ext('Emissive', arc(1.99, 1.95, 6, 174, 16), .10, (ax, 2.30, 0), 'x', bev=0)
    for a in (40, 65, 115, 140): k.box('Accent', (.39, .16, .10), (ax, 2.30+2.16*math.sin(R(a)), 2.16*math.cos(R(a))), .02, 1, rot=(90-a, 0, 0))
    for lz in (-.72, .72): k.cyl('Metal', .10, .26, (ax, 4.06, lz), n=12, r2=.07, v=.7, rot=(13 if lz > 0 else -13, 0, 0)); k.cyl('Emissive', .13, .05, (ax, 3.93, lz*1.03), n=12, rot=(13 if lz > 0 else -13, 0, 0))
    # a robot face looks out from both sides of every arch
    for q in (-1, 1):
        x = ax+q*.24; k.box('Metal', (.20, .74, 1.02), (x, 4.02, 0), .09, 3); k.box('Chassis', (.06, .50, .80), (x+q*.095, 4.02, 0), .025, 2, v=.10)
        for s in (-1, 1): k.sph('Emissive', .10, (x+q*.125, 4.08, s*.18), (.3, 1.3, 1), 12, 7); k.cyl('Accent', .13, .10, (x, 4.02, s*.55), 'z', 12, bev=.02)
        k.tube('Emissive', [(x+q*.128, 3.90, -.12), (x+q*.128, 3.85, 0), (x+q*.128, 3.90, .12)], .022, 6, steps=3)
    return k.finish(OUT+'capital-arch.glb')
def elevator():   # per-floor elevator parts, drawn instanced: Frame (rails, collar, step plate) and Glow (ring + up arrow)
    k = Kit({'Frame': ('#7c8aa3', .4, .5, 0), 'Glow': ('#22d3ee', .4, 0, 1.4)}); k.node('Frame')
    k.lathe('Frame', [(1.30, 0), (1.30, .045), (1.22, .085), (1.10, .085)], (0, 0, 0), n=24, v=.6)
    for a in (45, 135, 225, 315):
        x, z = 1.16*math.cos(R(a)), 1.16*math.sin(R(a)); k.box('Frame', (.12, 2.86, .12), (x, 1.49, z), .02, 1, rot=(0, -a, 0)); k.box('Frame', (.20, .16, .20), (x, .14, z), .03, 1, rot=(0, -a, 0), v=.6)
    k.lathe('Frame', [(1.08, 2.80), (1.25, 2.80), (1.25, 2.93), (1.08, 2.93), (1.08, 2.80)], n=24, v=.8)
    k.node('Glow'); k.ring('Glow', 1.02, .92, .03, (0, .105, 0), n=24, bev=0); k.ext('Glow', arrow(.62, .74, .42, .55), .03, (0, .105, 0), 'y', bev=0)
    for a in (45, 135, 225, 315): k.box('Glow', (.03, 2.2, .05), (1.095*math.cos(R(a)), 1.45, 1.095*math.sin(R(a))), .004, 1, rot=(0, -a, 0))
    return k.finish(OUT+'elevator.glb')
def post():   # cladding for the tower's glass-wall posts on the floor you stand on, with a wall light
    k = Kit(MACH, .8); w = .23
    k.ext('Chassis', [(-w, -.12), (-.12, -w), (.12, -w), (w, -.12), (w, .12), (.12, w), (-.12, w), (-w, .12)], 2.60, (0, 1.42, 0), 'y', bev=0, v=.9); k.box('Chassis', (.60, .16, .60), (0, .09, 0), .035, 2, v=DK*1.5); k.box('Accent', (.52, .06, .52), (0, .205, 0), .015, 1); k.box('Chassis', (.62, .14, .62), (0, 2.78, 0), .035, 2, v=DK*1.5); k.box('Accent', (.53, .05, .53), (0, 2.675, 0), .012, 1)
    for a in range(4): c, q = math.cos(R(90*a)), math.sin(R(90*a)); k.box('Emissive', (.055, 1.30, .02), (.242*q, 1.60, .242*c), .006, 1, rot=(0, 90*a, 0)); k.box('Metal', (.16, .10, .05), (.245*q, 2.32, .245*c), .015, 1, rot=(0, 90*a, 0)); k.box('Metal', (.16, .10, .05), (.245*q, .88, .245*c), .015, 1, rot=(0, 90*a, 0))
    return k.finish(OUT+'hall-post.glb')
if __name__ == '__main__':
    want = [a for a in sys.argv[1:] if not a.endswith('/')]
    for f in (capital, arch, elevator, post):
        if not want or f.__name__ in want: f()
