# The 12 Basement guns -> public/models/studio/gun-<id>.glb (Spawn Ops: Zombies tactical style).
# Matte dark gunmetal / slate steel, crisp chamfers, warm checkered wood/bakelite grips,
# glowing 3-dot amber-orange tritium iron sights (m='g'), two-handed tactical gloved grip
# (right hand on root, left support hand on 'lhand'), and working animated joints:
# 'slide' (blowback/pump), 'drum' (revolver/grenade cylinder), 'spin' (minigun barrels),
# 'mag' (detachable magazine for reload), 'lhand' (left gloved hand), 'muzzle' (flash origin).
import sys, os, math
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from kit import *

OUT = os.path.join(ROOT, 'public', 'models', 'studio')
D = {}

# Tactical Spawn Ops palette
GUNMETAL = '#2c313a'   # matte dark slate/gunmetal slide & receiver
SLATE    = '#3e4652'   # mid brushed steel highlights
STEEL    = '#7c8796'   # bright machined steel (hammer, side stamp, rails, bolts)
CHARCOAL = '#1a1d24'   # deep polymer / frame / shadow parts
WOOD     = '#7b4322'   # warm bakelite / checkered wood grip
WOOD_DK  = '#532a12'   # wood checkering grooves
BRASS    = '#c99a3b'   # brass casings / accents
OLIVE    = '#3c4a38'   # tactical military olive drab
GLOVE    = '#22262e'   # dark charcoal tactical glove
KNUCKLE  = '#666b73'   # lighter grey-khaki padded knuckle armor
CUFF     = '#171a20'   # dark tactical jacket sleeve
CUFF_TR  = '#4b515c'   # subtle lighter wrist trim
TRITIUM  = ('#ff8c1a', 3.6)   # glowing 3-dot amber-orange tritium iron sights
A        = '#ffffff'

def G(name, muzzle_y, muzzle_z, accent, joints=None, **o):
    def w(fn):
        D[name] = (fn, muzzle_y, muzzle_z, accent, joints or {}, o)
        return fn
    return w

def bx(c, x, y, z, pos, bev=.006, seg=2, **k):
    box(c, (x, y, z), pos, k.pop('r', (0, 0, 0)), bev, seg, **k)

def bar(c, r, z0, z1, y=0, x=0, n=16, rt=None, bev=.003, **k):
    cyl(c, r, abs(z1 - z0), (x, y, (z0 + z1) / 2), (-90, 0, 0), rt=rt, n=n, bev=bev, **k)

def hoop(c, R, t, z, y=0, x=0, n=18, q=6, **k):
    tor(c, R, t, (x, y, z), n=n, q=q, **k)

def tritium_sights(y_top, z_rear, z_front, spread=.011):
    """Chunky 3-dot glowing amber-orange tritium iron sights (2 rear posts + 1 front post)."""
    # Rear U-notch two-post sight
    for s in (-1, 1):
        bx(CHARCOAL, .009, .016, .014, (s * spread, y_top + .008, z_rear), .002, 1)
        bx(A, .0042, .0048, .004, (s * spread, y_top + .011, z_rear + .0065), .001, 1, m='g')
    # Front post sight
    bx(CHARCOAL, .007, .018, .016, (0, y_top + .009, z_front), .002, 1)
    bx(A, .0045, .0052, .004, (0, y_top + .0125, z_front + .0075), .001, 1, m='g')

def picatinny(y_top, z0, z1, w=.024, count=8):
    """Top tactical Picatinny rail with crisp transverse slots."""
    bx(CHARCOAL, w, .007, abs(z1 - z0), (0, y_top + .0035, (z0 + z1) / 2), .002, 1)
    step = (z1 - z0) / max(1, count)
    for i in range(count):
        z = z0 + (i + 0.5) * step
        bx(SLATE, w + .003, .005, abs(step) * .48, (0, y_top + .0085, z), .0015, 1, m='m')

def dial(x, y, z, r=.018, c='#0e141c'):
    cyl(STEEL, r, .012, (x, y, z), (90, 0, 0), n=16, m='m', bev=.0025)
    cyl(c, r * .78, .007, (x, y, z + .0045), (90, 0, 0), n=14, bev=.001)
    box(A, (r * .16, r * .72, .0035), (x + r * .1, y + r * .16, z + .009), (0, 0, -32), .001, m='accent')

def grip_pistol(c_panel=WOOD, z=.078, top=-.018, bot=-.145, w=.044, d=.060):
    """Chunky tactical grip with checkered wood/bakelite side panels, trigger guard & trigger."""
    h = top - bot
    with xf((0, top - h / 2, z + .014), (-18, 0, 0)):
        bx(CHARCOAL, w, h, d, (0, 0, 0), .010)
        # Checkered side panels
        for s in (-1, 1):
            bx(c_panel, .007, h * .78, d * .78, (s * (w / 2 + .001), .004, .0), .003, 1, c2=WOOD_DK)
            for i in range(5):
                bx(WOOD_DK, .003, .004, d * .72, (s * (w / 2 + .0045), h * .26 - i * h * .13, .0), .001, 1)
        # Flared magazine well baseplate
        bx(CHARCOAL, w + .009, .016, d + .012, (0, -h / 2 + .005, .002), .004)
    # Trigger guard & metallic trigger
    tube(CHARCOAL, [(0, top - .002, z - .095), (0, top - .046, z - .090), (0, top - .052, z - .045), (0, top - .040, z - .008)], .0055, n=6, sub=2)
    box(STEEL, (.008, .030, .011), (0, top - .022, z - .044), (18, 0, 0), .002, m='m')

def tactical_hands_pistol(z_grip=.088, y_grip=-.075):
    """Two-handed thumbs-forward gloved grip (Spawn Ops: Zombies UNION .45 style)."""
    # Right firing hand (on root)
    with xf((.018, y_grip, z_grip), (8, -6, -8)):
        # Palm & back of hand
        bx(GLOVE, .042, .076, .062, (.012, -.005, .018), .014)
        # Padded khaki/grey knuckle guard
        bx(KNUCKLE, .044, .022, .038, (.013, .020, -.004), .007)
        for i in range(3):
            bx(GLOVE, .040, .017, .044, (-.010, -.006 - i * .018, -.016), .007)
        # Right thumb high on left side
        tube(GLOVE, [(-.014, .022, .022), (-.024, .034, -.008), (-.024, .036, -.034)], .012, .010, n=8, sub=2)
        # Right wrist cuff & dark jacket sleeve extending back-right
        tube(CUFF_TR, [(.016, -.016, .052), (.028, -.026, .072)], .027, .029, n=12, sub=1)
        tube(CUFF, [(.028, -.026, .070), (.058, -.052, .155), (.085, -.074, .235)], .031, .038, n=12, sub=2)

    # Left support hand (on 'lhand' joint so it animates during reload!)
    with at('lhand'):
        with xf((-.018, y_grip - .004, z_grip - .016), (6, 12, 10)):
            bx(GLOVE, .038, .072, .066, (-.016, -.006, .012), .013)
            bx(KNUCKLE, .040, .020, .040, (-.018, .018, -.010), .006)
            # Support fingers wrapping front of right fingers
            for i in range(3):
                bx(GLOVE, .046, .016, .028, (.006, -.008 - i * .017, -.032), .006)
            # Left thumb pointing forward along frame
            tube(GLOVE, [(-.012, .024, .008), (-.018, .032, -.028), (-.016, .030, -.062)], .0115, .0095, n=8, sub=2)
            # Left wrist trim & sleeve sweeping back-left
            tube(CUFF_TR, [(-.024, -.016, .046), (-.042, -.026, .070)], .026, .028, n=12, sub=1)
            tube(CUFF, [(-.042, -.026, .068), (-.088, -.052, .155), (-.132, -.075, .235)], .030, .037, n=12, sub=2)

def tactical_hands_rifle(z_grip=.080, y_grip=-.078, z_fore=-.155, y_fore=-.032, x_fore=0.0):
    """Two-handed rifle/SMG/shotgun tactical gloved grip (right on pistol grip, left on forend/pump)."""
    # Right firing hand (on root)
    with xf((.016, y_grip, z_grip), (10, -5, -6)):
        bx(GLOVE, .040, .074, .058, (.012, -.004, .016), .013)
        bx(KNUCKLE, .042, .020, .036, (.013, .018, -.004), .006)
        for i in range(3):
            bx(GLOVE, .038, .016, .042, (-.008, -.008 - i * .017, -.014), .006)
        tube(GLOVE, [(-.012, .020, .018), (-.022, .032, -.010), (-.020, .032, -.032)], .011, .009, n=8, sub=2)
        tube(CUFF_TR, [(.016, -.018, .048), (.030, -.028, .072)], .026, .028, n=12, sub=1)
        tube(CUFF, [(.030, -.028, .070), (.062, -.058, .155), (.092, -.082, .235)], .030, .037, n=12, sub=2)

    # Left support hand on forend / pump / carry handle (on 'lhand' joint)
    with at('lhand'):
        with xf((x_fore, y_fore, z_fore), (4, 8, 6)):
            bx(GLOVE, .054, .042, .064, (-.010, -.014, .006), .012)
            bx(KNUCKLE, .056, .018, .038, (-.012, -.028, -.006), .006)
            # Thumb over side of forend
            tube(GLOVE, [(-.024, .002, .016), (-.028, .018, -.006), (-.022, .022, -.026)], .011, .009, n=8, sub=2)
            # Left forearm & cuff sweeping back-left
            tube(CUFF_TR, [(-.028, -.022, .036), (-.052, -.038, .066)], .025, .027, n=12, sub=1)
            tube(CUFF, [(-.052, -.038, .064), (-.115, -.076, .185), (-.165, -.105, .310)], .029, .036, n=12, sub=2)

def buttpad(z, y, h, w=.036):
    bx(CHARCOAL, w, h, .014, (0, y, z), .004)
    for i in range(4):
        bx(GUNMETAL, w + .003, h * .11, .005, (0, y + h * (.26 - .18 * i), z + .006), .0015, 1)


# ==============================================================================
# 1. PISTOL — UNION .45 Tactical Semi-Auto (Directly inspired by Spawn Ops: Zombies)
# ==============================================================================
@G('pistol', .036, -.265, ('#ff8c1a', 2.4), {'slide': (0, 0, 0), 'mag': (0, -.085, .078), 'lhand': (0, 0, 0)}, rough=.42, mrough=.26, g=TRITIUM)
def f():
    # Lower frame & underbarrel tactical rail
    bx(CHARCOAL, .042, .036, .275, (0, -.008, -.065), .006)
    bx(GUNMETAL, .038, .014, .105, (0, -.026, -.150), .003)
    for i in range(3):
        bx(CHARCOAL, .040, .005, .008, (0, -.032, -.120 - i * .024), .001, 1)
    # Protruding heavy steel barrel & dark bore
    bar(STEEL, .0145, -.262, -.185, .036, n=16, m='m', bev=.002)
    bar('#0b0d12', .0105, -.265, -.248, .036, n=12, bev=.001)
    # Exposed cocked silver hammer at rear
    ext(STEEL, [(.0, .0), (.024, -.004), (.032, .016), (.046, .028), (.038, .036), (.018, .028), (.004, .014)], .014, (0, .024, .084), (0, -90, 0), .003, m='m')
    # Chunky chamfered tactical slide (kicks back on fire!)
    with at('slide'):
        bx(GUNMETAL, .048, .054, .315, (0, .034, -.075), .008, 2, t=(.84, 1.0), c2=CHARCOAL)
        # Recessed brushed-steel side plate (like the UNION .45 stamp!)
        for s in (-1, 1):
            bx(STEEL, .004, .018, .105, (s * .0235, .036, -.105), .0015, 1, m='m')
        # Diagonal rear slide serrations
        for s in (-1, 1):
            for i in range(6):
                bx(CHARCOAL, .005, .032, .007, (s * .0238, .033, .015 + i * .011), .001, 1, r=(16, 0, 0))
        # Ejection port cutout on right side
        bx('#101318', .006, .018, .046, (.023, .046, -.068), .0015, 1)
        bar(STEEL, .013, -.090, -.048, .042, .006, n=12, m='m', bev=.001)
        # Glowing 3-dot amber-orange tritium iron sights on the slide
        tritium_sights(.060, .068, -.212, .012)
    # Detachable ribbed brown/bakelite magazine (moves during reload)
    with at('mag'):
        with xf((0, 0, 0), (-18, 0, 0)):
            bx(WOOD, .028, .110, .044, (0, 0, 0), .005, c2=WOOD_DK)
            for i in range(4):
                bx(WOOD_DK, .031, .006, .046, (0, .025 - i * .018, 0), .001, 1)
            bx(CHARCOAL, .036, .014, .052, (0, -.058, 0), .003)
    grip_pistol(WOOD, .072, -.020, -.145, .044, .058)
    tactical_hands_pistol(.076, -.074)


# ==============================================================================
# 2. SMG — Tactical MP5/UMP-9 Submachine Gun
# ==============================================================================
@G('smg', .032, -.315, ('#38bdf8', 2.4), {'slide': (0, 0, 0), 'mag': (0, -.115, -.065), 'lhand': (0, 0, 0)}, rough=.44, mrough=.28, g=TRITIUM)
def f():
    # Matte-slate tactical receiver + polymer lower
    bx(GUNMETAL, .056, .066, .240, (0, .030, .005), .009, 2, t=(.86, 1.0), c2=CHARCOAL)
    bx(CHARCOAL, .048, .034, .250, (0, -.014, -.005), .007)
    # Perforated steel barrel shroud + compensator
    bx(CHARCOAL, .050, .052, .125, (0, .026, -.165), .008)
    for s in (-1, 1):
        for i in range(4):
            bx('#0d1015', .005, .012, .018, (s * .025, .032, -.125 - i * .026), .0015, 1)
    bar(STEEL, .014, -.285, -.220, .032, n=14, m='m')
    bar(CHARCOAL, .020, -.315, -.278, .032, n=14)
    bar('#0a0c10', .012, -.318, -.306, .032, n=10, bev=.001)
    # Subtle glowing tactical status strip
    for s in (-1, 1):
        bx(A, .003, .006, .075, (s * .029, .026, .025), .001, 1, m='accent')
    # Top Picatinny rail + glowing 3-dot tritium iron sights + front hood
    picatinny(.062, -.195, .095, .026, 9)
    tritium_sights(.072, .095, -.208, .011)
    hoop(CHARCOAL, .015, .0035, -.208, .082, n=14, q=5)
    # Charging handle / bolt (kicks back on fire!)
    with at('slide'):
        bx(STEEL, .014, .012, .034, (-.033, .044, -.065), .003, m='m')
        cyl(CHARCOAL, .0075, .022, (-.044, .044, -.065), (0, 0, 90), n=10)
    # Stick magazine (moves during reload)
    with at('mag'):
        with xf((0, 0, 0), (10, 0, 0)):
            bx(CHARCOAL, .030, .145, .042, (0, 0, 0), .005)
            for i in range(4):
                bx(SLATE, .033, .007, .044, (0, .036 - i * .024, 0), .0015, 1)
    # Vertical foregrip
    bx(CHARCOAL, .034, .072, .034, (0, -.048, -.165), .009, r=(-6, 0, 0))
    # Folding steel stock
    for s in (-1, 1):
        tube(STEEL, [(s * .020, .028, .125), (s * .020, .028, .195), (s * .020, .018, .220)], .0055, n=8, sub=1, m='m')
    buttpad(.224, .002, .078, .048)
    grip_pistol(CHARCOAL, .072, -.026, -.138, .040, .052)
    tactical_hands_rifle(.074, -.076, -.165, -.048)


# ==============================================================================
# 3. SHOTGUN — Tactical Trench Pump Scattergun
# ==============================================================================
@G('shotgun', .032, -.385, ('#f97316', 2.4), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.44, mrough=.25, g=TRITIUM)
def f():
    # Heavy matte-gunmetal receiver
    bx(GUNMETAL, .060, .068, .175, (0, .012, .015), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .050, .028, .155, (0, -.028, .010), .006)
    # Heavy matte-steel barrel + underbarrel magazine tube + heatshield
    bar(SLATE, .019, -.375, -.065, .034, n=16, m='m')
    bar(CHARCOAL, .015, -.345, -.065, .002, n=14)
    bar(CHARCOAL, .023, -.385, -.350, .034, n=14)
    bar('#0a0c10', .0145, -.388, -.375, .034, n=12, bev=.001)
    # Barrel clamp + sling lug
    bx(CHARCOAL, .046, .054, .018, (0, .018, -.325), .004)
    # Top Picatinny + 3-dot tritium ghost-ring iron sights
    picatinny(.046, -.055, .085, .026, 6)
    tritium_sights(.056, .082, -.345, .011)
    # Side-saddle shell rack on the LEFT side (4 red/brass 12-gauge shells right in view!)
    bx(CHARCOAL, .010, .048, .132, (-.034, .014, .015), .003)
    for i in range(4):
        cyl('#c82820', .010, .040, (-.043, .019, -.030 + i * .028), n=12, bev=.002)
        cyl(BRASS, .0108, .012, (-.043, -.006, -.030 + i * .028), n=12, m='m', bev=.002)
    # Warm ribbed wood pump (moves on 'slide'!)
    with at('slide'):
        bx(WOOD, .062, .048, .128, (0, -.008, -.195), .015, 2, c2=WOOD_DK)
        for i in range(6):
            bx(WOOD_DK, .065, .034, .007, (0, -.008, -.148 - i * .018), .002, 1)
    # Subtle accent strip on receiver
    for s in (-1, 1):
        bx(A, .003, .005, .095, (s * .031, .036, .015), .001, 1, m='accent')
    # Wood tactical stock + rubber buttpad
    ext(WOOD, [(.095, .016), (.145, .016), (.248, -.004), (.255, -.028), (.250, -.084), (.222, -.088), (.140, -.044), (.095, -.036)], .042, (0, 0, 0), (0, -90, 0), .011, 2, c2=WOOD_DK)
    buttpad(.256, -.044, .086, .046)
    grip_pistol(WOOD, .082, -.028, -.140, .040, .052)
    tactical_hands_rifle(.084, -.076, -.195, -.026)


# ==============================================================================
# 4. RIFLE — Thumper M32 Tactical Rotary Grenade Launcher
# ==============================================================================
@G('rifle', .034, -.375, ('#fb923c', 2.4), {'drum': (0, -.020, -.030), 'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.46, mrough=.28, g=TRITIUM)
def f():
    # Military olive-drab & dark steel 40mm barrel
    bar(OLIVE, .036, -.345, .045, .034, n=18, bev=.005, c2=CHARCOAL)
    lathe(CHARCOAL, [(.038, 0), (.046, .008), (.046, .032), (.040, .042)], (0, .034, -.335), (-90, 0, 0), n=18)
    bar('#0a0c10', .030, -.378, -.360, .034, n=16, bev=.001)
    for z in (-.26, -.13, -.04):
        hoop(CHARCOAL, .037, .005, z, .034, n=18)
    hoop(A, .034, .003, -.375, .034, m='accent', n=18)
    # 6-chamber rotating steel drum with brass/red 40mm grenades
    with at('drum'):
        bar(GUNMETAL, .048, -.045, .048, 0, n=18, bev=.007, m='m')
        hoop(CHARCOAL, .048, .004, -.022, 0)
        hoop(CHARCOAL, .048, .004, .028, 0)
        for i in range(6):
            a = i * math.pi / 3
            c, s = math.cos(a), math.sin(a)
            lathe(BRASS, [(.012, 0), (.012, .004), (.008, .010), (0, .011)], (c * .030, s * .030, .048), (90, 0, 0), n=10, m='m')
            lathe('#c82820', [(.0115, 0), (.008, .014), (0, .020)], (c * .030, s * .030, -.042), (-90, 0, 0), n=9)
    # Top Picatinny + flip-up reflex/tritium sight
    picatinny(.070, -.220, .045, .026, 8)
    tritium_sights(.078, .042, -.235, .012)
    # Receiver rear + collapsible stock + vertical foregrip
    bx(CHARCOAL, .052, .042, .125, (0, -.016, .105), .008)
    ext(CHARCOAL, [(.15, .016), (.235, .018), (.248, .008), (.248, -.074), (.232, -.078), (.20, -.030), (.15, -.034)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.250, -.028, .090, .042)
    bx(CHARCOAL, .036, .072, .038, (0, -.038, -.205), .010, r=(-6, 0, 0))
    grip_pistol(CHARCOAL, .085, -.034, -.162, .042, .054)
    tactical_hands_rifle(.086, -.084, -.205, -.048)


# ==============================================================================
# 5. PLASMA — Storm Coil Tactical Experimental Arc Rifle
# ==============================================================================
@G('plasma', .022, -.365, ('#22d3ee', 2.8), {'slide': (0, 0, 0), 'mag': (0, -.095, -.045), 'lhand': (0, 0, 0)}, rough=.40, mrough=.24, alpha=.32, tglow=('#22d3ee', .6), g=TRITIUM)
def f():
    COPPER = '#b86b35'
    # Dark gunmetal & titanium armored chassis
    bx(GUNMETAL, .060, .064, .225, (0, .014, .015), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .050, .030, .240, (0, -.028, .005), .007)
    bar(CHARCOAL, .016, -.330, -.085, .018, n=14)
    # 6 heavy brushed-copper induction coils
    for i in range(6):
        hoop(COPPER, .026, .007, -.112 - i * .028, .018, n=18, q=7, m='m')
    for a in (30, 150, 270):
        c, s = math.cos(R_(a)), math.sin(R_(a))
        bx(SLATE, .010, .010, .20, (c * .034, .018 + s * .034, -.195), .003, m='m')
    # Muzzle focusing prongs
    lathe(CHARCOAL, [(.028, 0), (.034, .010), (.032, .028), (.022, .036)], (0, .018, -.285), (-90, 0, 0), n=16)
    hoop(A, .024, .004, -.325, .018, m='accent')
    for a in (90, 210, 330):
        c, s = math.cos(R_(a)), math.sin(R_(a))
        tube(STEEL, [(c * .028, .018 + s * .028, -.310), (c * .030, .018 + s * .030, -.340), (c * .014, .018 + s * .014, -.365)], .0055, .003, n=6, sub=2, m='m')
    # Armored top arc chamber + glowing core
    lathe(CHARCOAL, [(.028, 0), (.030, .005), (.026, .012)], (0, .048, .025), n=16)
    sph('#bff6ff', .024, (0, .060, .025), (1, .82, 1.3), n=14, q=8, m='t')
    sph(A, .012, (0, .062, .025), n=10, q=6, m='accent')
    # Tritium iron sights flanking the chamber
    tritium_sights(.056, .105, -.270, .014)
    # Detachable battery cell
    with at('mag'):
        bx(CHARCOAL, .034, .085, .046, (0, 0, 0), .006)
        bx(A, .036, .014, .030, (0, -.010, 0), .002, 1, m='accent')
    # Copper conduit + back dial + stock
    tube(COPPER, [(-.024, -.018, .085), (-.040, -.026, .025), (-.036, -.020, -.050), (-.020, .0, -.095)], .005, n=6, m='m')
    dial(0, .024, .128, .016)
    ext(CHARCOAL, [(.12, .020), (.205, .014), (.222, .0), (.220, -.072), (.200, -.076), (.182, -.032), (.12, -.034)], .038, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.224, -.034, .080, .042)
    grip_pistol(CHARCOAL, .068, -.034, -.142, .042, .054)
    tactical_hands_rifle(.070, -.080, -.175, -.024)


# ==============================================================================
# 6. RAIL — Heavy Tactical Electromagnetic Railgun
# ==============================================================================
@G('rail', .030, -.420, ('#a78bfa', 2.8), {'slide': (0, 0, 0), 'mag': (0, -.075, -.035), 'lhand': (0, 0, 0)}, rough=.40, mrough=.24, g=TRITIUM)
def f():
    # Split twin dark-titanium accelerator rails
    for s in (-1, 1):
        ext(GUNMETAL, [(-.42, .016), (-.40, .040), (-.11, .048), (-.04, .030), (-.04, .0), (-.11, -.014), (-.39, -.002)], .015, (s * .026, .010, 0), (0, -90, 0), .004, 2, c2=CHARCOAL)
        bx(STEEL, .005, .009, .28, (s * .036, .034, -.24), .002, 1, m='m')
        for z in (-.14, -.24, -.34):
            bx(CHARCOAL, .024, .054, .016, (s * .026, .028, z), .003)
    # Glowing violet magnetic accelerator coils down center channel
    for i in range(7):
        bx(A, .024, .010, .016, (0, .028, -.13 - i * .042), .003, 1, m='accent')
    bx(CHARCOAL, .032, .012, .30, (0, .004, -.22), .003)
    # Heavy matte receiver + side capacitor bars
    bx(GUNMETAL, .064, .068, .185, (0, .018, .038), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .054, .028, .205, (0, -.020, .035), .006)
    for s in (-1, 1):
        bar(STEEL, .011, .0, .105, -.002, s * .039, n=10, m='m')
        for z in (.02, .055, .09):
            hoop(A, .012, .0022, z, -.002, s * .039, n=12, q=5, m='accent')
    # Top rail + low-profile optic + glowing tritium sights
    picatinny(.052, -.045, .115, .028, 7)
    bar(CHARCOAL, .016, -.045, .072, .084, n=10, bev=.003)
    tritium_sights(.098, .065, -.040, .010)
    # Side bolt / slide
    with at('slide'):
        bx(STEEL, .020, .012, .024, (-.042, .030, .082), .003, m='m')
    # Detachable capacitor mag
    with at('mag'):
        bx(CHARCOAL, .034, .080, .052, (0, 0, 0), .005)
        bx(A, .036, .012, .036, (0, -.012, 0), .002, 1, m='accent')
    ext(CHARCOAL, [(.12, .030), (.205, .034), (.226, .022), (.226, -.068), (.206, -.074), (.188, -.026), (.12, -.028)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.228, -.022, .096, .042)
    dial(0, .026, .132, .016)
    grip_pistol(CHARCOAL, .068, -.030, -.142, .042, .054)
    tactical_hands_rifle(.070, -.078, -.165, -.022)


# ==============================================================================
# 7. MINIGUN — Tactical M134 Handheld Rotary Vulcan
# ==============================================================================
@G('minigun', .016, -.410, ('#facc15', 2.4), {'spin': (0, .014, -.200), 'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.44, mrough=.25, g=TRITIUM)
def f():
    # Matte-black industrial rotary motor housing
    lathe(GUNMETAL, [(.040, 0), (.056, .012), (.062, .05), (.058, .11), (.046, .15), (.034, .16)], (0, .014, .120), (-90, 0, 0), n=18, c2=CHARCOAL)
    for z, r in ((.085, .061), (.045, .062), (.005, .055)):
        bar(CHARCOAL, r + .002, z - .009, z + .009, .014, n=18, bev=.003)
    dial(0, .014, .144, .024)
    bar(CHARCOAL, .050, -.070, -.035, .014, n=18, bev=.006)
    hoop(A, .046, .0035, -.073, .014, m='accent', n=18)
    # 6 spinning brushed-gunmetal barrels
    with at('spin'):
        for i in range(6):
            a = i * math.pi / 3
            c, s = math.cos(a) * .027, math.sin(a) * .027
            bar(STEEL, .010, -.205, .130, s, c, n=10, m='m', bev=.002)
            bar('#0a0c10', .0065, -.212, -.198, s, c, n=8, bev=.001)
        bar(CHARCOAL, .012, -.180, .130, 0, n=8)
        for z in (-.165, -.065, .040):
            bar(GUNMETAL if z == -.165 else CHARCOAL, .043, z - .009, z + .009, 0, n=18, bev=.003)
    # Top steel chainsaw carry handle + tritium bar
    tube(CHARCOAL, [(0, .066, .095), (0, .112, .090), (0, .124, .045), (0, .120, -.015), (0, .066, -.035)], .010, n=8, sub=3)
    tritium_sights(.124, .080, -.015, .011)
    # Side ammo drum + brass belt
    cyl(CHARCOAL, .044, .048, (-.032, -.048, .020), (0, 0, 90), n=16, bev=.005)
    cyl(OLIVE, .028, .012, (-.058, -.048, .020), (0, 0, 90), n=14, bev=.003)
    for i in range(4):
        cyl(BRASS, .0065, .028, (-.032 + .012 * i, -.006 + .004 * i, .020), (90, 0, 0), n=8, m='m')
    bx(CHARCOAL, .036, .040, .125, (0, -.050, .085), .008)
    grip_pistol(CHARCOAL, .092, -.054, -.145, .042, .050)
    tactical_hands_rifle(.094, -.096, .030, .116, x_fore=-.005)


# ==============================================================================
# 8. FLAMER — Industrial Tactical Flamethrower
# ==============================================================================
@G('flamer', .018, -.365, ('#fb923c', 2.8), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.46, mrough=.26, g=TRITIUM)
def f():
    CRIMSON = '#7f2420'
    bx(GUNMETAL, .056, .062, .175, (0, .008, .045), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .050, .026, .195, (0, -.030, .040), .006)
    # Perforated steel barrel & igniter shroud
    bar(SLATE, .022, -.320, -.045, .018, n=16, m='m')
    for i in range(5):
        hoop(CHARCOAL, .028, .005, -.085 - i * .045, .018, n=16)
    bar(CHARCOAL, .030, -.360, -.315, .018, n=14)
    sph(A, .011, (0, .002, -.362), (1, 1, 1.4), n=8, q=6, m='accent')
    # Pressurized side fuel tank (weathered crimson/brass) + hoses
    lathe(CRIMSON, [(.0, -.065), (.018, -.062), (.026, -.045), (.026, .045), (.018, .062), (0, .066)], (.044, -.006, .020), (90, 0, 0), n=16)
    for z in (-.012, .052):
        hoop(CHARCOAL, .027, .004, z, -.006, .044, n=16)
    tube(CHARCOAL, [(-.024, -.010, .10), (-.042, -.012, .05), (-.038, .0, -.02), (-.016, .012, -.05)], .006, n=7)
    tube(BRASS, [(-.020, .012, .09), (-.034, .016, .03), (-.028, .018, -.03)], .004, n=6, m='m')
    picatinny(.038, -.040, .115, .026, 6)
    tritium_sights(.048, .110, -.290, .011)
    dial(0, .012, .135, .020)
    ext(CHARCOAL, [(.13, .0), (.19, .004), (.206, -.008), (.204, -.076), (.188, -.080), (.172, -.034), (.13, -.036)], .034, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.208, -.040, .068, .036)
    grip_pistol(CHARCOAL, .065, -.034, -.142, .042, .052)
    tactical_hands_rifle(.068, -.080, -.165, -.018)


# ==============================================================================
# 9. FROST — Tactical Cryogenic Projector
# ==============================================================================
@G('frost', .016, -.360, ('#7dd3fc', 2.8), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.40, mrough=.24, alpha=.42, tglow=('#5cc8ff', .5), g=TRITIUM)
def f():
    FROST_ST = '#5a6b7c'
    bx(GUNMETAL, .056, .060, .225, (0, .008, .005), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .048, .024, .220, (0, -.032, .0), .006)
    bar(FROST_ST, .020, -.285, -.105, .010, n=14, m='m')
    lathe(SLATE, [(.024, 0), (.034, .012), (.035, .048), (.028, .072), (.020, .078)], (0, .010, -.265), (-90, 0, 0), n=16, m='m')
    hoop(A, .025, .004, -.345, .010, m='accent')
    # Armored cryo core jar on top
    lathe(CHARCOAL, [(.032, 0), (.034, .006), (.032, .014), (.026, .018)], (0, .038, .018), n=16)
    lathe('#c8eeff', [(.028, .0), (.032, .012), (.032, .040), (.022, .054), (0, .056)], (0, .050, .018), n=16, m='t')
    crys(A, .012, .046, (0, .050, .018), n=5, m='accent')
    for a in (45, 135, 225, 315):
        box(CHARCOAL, (.007, .060, .007), (math.cos(R_(a)) * .034, .072, .018 + math.sin(R_(a)) * .034), bev=.002)
    tritium_sights(.048, .102, -.290, .014)
    for s in (-1, 1):
        tube(FROST_ST, [(s * .020, .048, -.010), (s * .036, .044, -.060), (s * .034, .020, -.120), (s * .020, .012, -.170)], .0055, n=7, m='m')
    dial(0, .008, .122, .018)
    ext(CHARCOAL, [(.12, .0), (.186, .004), (.200, -.006), (.199, -.076), (.182, -.080), (.166, -.036), (.12, -.036)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.202, -.038, .076, .038)
    grip_pistol(CHARCOAL, .064, -.036, -.142, .042, .052)
    tactical_hands_rifle(.066, -.082, -.170, -.020)


# ==============================================================================
# 10. SWARM — Tactical 7-Tube Micro-Missile Pod
# ==============================================================================
@G('swarm', .044, -.305, ('#f87171', 2.6), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.48, mrough=.28, g=TRITIUM)
def f():
    pts = [(math.cos(R_(a)) * .056, math.sin(R_(a)) * .056) for a in range(0, 360, 60)]
    ext(OLIVE, pts, .250, (.010, .044, -.120), (0, 0, 0), .010, 2, c2=CHARCOAL)
    for z in (-.245, -.015):
        ext(CHARCOAL, [(x * 1.08, y * 1.08) for x, y in pts], .024, (.010, .044, z), (0, 0, 0), .006, 2)
    for i in range(7):
        a = R_(i * 60 + 30)
        c, s = (0, 0) if i == 6 else (math.cos(a) * .032, math.sin(a) * .032)
        bar('#0a0c10', .014, -.280, -.265, .044 + s, .010 + c, n=10, bev=.001)
        lathe('#b91c1c', [(.011, 0), (.011, .022), (.007, .036), (0, .044)], (.010 + c, .044 + s, -.272), (-90, 0, 0), n=9)
    for a in (60, 120, 180):
        bx(A, .018, .005, .105, (.010 + math.cos(R_(a + 30)) * .053, .044 + math.sin(R_(a + 30)) * .053, -.130), .002, 1, m='accent', r=(0, 0, a + 120))
    # Rear exhaust grille + tactical side sight with glowing tritium dot
    ext(CHARCOAL, [(x * .86, y * .86) for x, y in pts], .018, (.010, .044, .008), bev=.003)
    tube(CHARCOAL, [(.010, .095, -.02), (.010, .125, -.03), (.010, .127, -.10), (.010, .095, -.12)], .0065, n=7)
    tritium_sights(.100, -.015, -.220, .012)
    bx(GUNMETAL, .046, .046, .200, (0, -.022, .078), .009, 2)
    ext(CHARCOAL, [(.15, .0), (.20, .0), (.216, -.012), (.214, -.078), (.198, -.082), (.18, -.044), (.15, -.044)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.218, -.042, .076, .038)
    bx(CHARCOAL, .036, .056, .036, (0, -.036, -.120), .009)
    grip_pistol(CHARCOAL, .076, -.042, -.144, .042, .052)
    tactical_hands_rifle(.078, -.086, -.120, -.046)


# ==============================================================================
# 11. SAW — Industrial Tactical Saw-Blade Launcher
# ==============================================================================
@G('saw', .016, -.360, ('#d4d4d8', 2.2), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.44, mrough=.25, g=TRITIUM)
def f():
    HAZARD = '#b86814'
    bx(GUNMETAL, .062, .066, .235, (0, .008, .012), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .054, .026, .200, (0, -.034, .020), .006)
    bx(HAZARD, .066, .012, .125, (0, .002, .045), .003)
    for s in (-1, 1):
        ext(CHARCOAL, [(-.09, .030), (-.09, -.020), (-.235, -.008), (-.255, .010), (-.235, .028)], .010, (s * .024, .004, 0), (0, -90, 0), .003)
    # Toothed steel circular saw blade
    z0 = -.268
    n = 16
    P = []
    for i in range(n):
        a = 2 * math.pi * i / n
        P += [(math.cos(a) * .078, math.sin(a) * .078), (math.cos(a + .16) * .096, math.sin(a + .16) * .096), (math.cos(a + .27) * .092, math.sin(a + .27) * .092)]
    ext(STEEL, P, .007, (0, .012, z0), (90, 0, 0), .0015, m='m')
    cyl(SLATE, .048, .011, (0, .012, z0), n=18, m='m', bev=.002)
    cyl(CHARCOAL, .024, .026, (0, .012, z0), n=14, bev=.003)
    tor(A, .044, .0022, (0, .018, z0), (90, 0, 0), n=22, q=4, m='accent')
    # Top guard + tritium sights
    picatinny(.042, -.055, .105, .028, 6)
    tritium_sights(.052, .100, -.060, .012)
    ext(CHARCOAL, [(.13, .0), (.182, .004), (.198, -.008), (.196, -.076), (.180, -.080), (.164, -.036), (.13, -.036)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.200, -.038, .076, .038)
    grip_pistol(CHARCOAL, .064, -.036, -.142, .042, .052)
    tactical_hands_rifle(.066, -.082, -.135, -.024)


# ==============================================================================
# 12. VOIDRAY — Dark Tactical Occult Void Emitter
# ==============================================================================
@G('voidray', .016, -.395, ('#c084fc', 3.0), {'slide': (0, 0, 0), 'lhand': (0, 0, 0)}, rough=.38, mrough=.22, g=TRITIUM)
def f():
    OBSID = '#1e192b'
    VOID_P = '#422872'
    bx(OBSID, .056, .062, .255, (0, .010, -.005), .010, 2, c2=CHARCOAL)
    bx(CHARCOAL, .048, .024, .205, (0, -.034, .015), .006)
    # Armored void spine & containment prongs
    for i, (z, h) in enumerate(((.08, .034), (.02, .042), (-.04, .036), (-.10, .028))):
        crys(VOID_P if i % 2 else SLATE, .010, h, (0, .038, z), (28, 0, 0), n=5)
    for a in (90, 210, 330):
        c, s = math.cos(R_(a)), math.sin(R_(a))
        P = [(c * .016, .014 + s * .016, -.13), (c * .042, .014 + s * .042, -.19), (c * .046, .014 + s * .046, -.27), (c * .030, .014 + s * .030, -.35), (c * .008, .014 + s * .008, -.395)]
        tube(CHARCOAL, P, .012, .003, n=7)
        tube(STEEL, [(p[0] * 1.15, .014 + (p[1] - .014) * 1.15, p[2]) for p in P[1:4]], .005, .002, n=5, m='m')
    # Levitating amethyst singularity core
    sph(A, .021, (0, .014, -.260), n=12, q=8, m='accent')
    for rx, ry in ((70, 0), (20, 50)):
        tor(STEEL, .030, .0025, (0, .014, -.260), (rx, ry, 0), n=18, q=4, m='m')
    for s in (-1, 1):
        bx(A, .0035, .006, .11, (s * .029, .014, .0), .0015, 1, m='accent')
    tritium_sights(.048, .105, -.120, .013)
    # Rear glowing energy iris
    sph(CHARCOAL, .024, (0, .010, .130), (1, 1, .5), n=14, q=7)
    sph(A, .014, (0, .010, .138), (1, 1, .5), n=12, q=6, m='accent')
    ext(OBSID, [(.12, .0), (.19, .008), (.212, .0), (.204, -.072), (.186, -.078), (.164, -.038), (.12, -.034)], .036, (0, 0, 0), (0, -90, 0), .008, 2)
    buttpad(.214, -.038, .074, .038)
    grip_pistol(CHARCOAL, .064, -.036, -.142, .042, .052)
    tactical_hands_rifle(.066, -.082, -.145, -.022)


if __name__ == '__main__':
    args = [a for a in (sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:])] or list(D)
    for n in args:
        fn, my, mz, ac, jn, o = D[n]
        J = {k: [1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 1, 0, *p, 1] for k, p in {'root': (0, 0, 0), 'muzzle': (0, my, mz), **jn}.items()}
        fn()
        used = {p['at'] for p in PARTS}
        J = {k: v for k, v in J.items() if k in used or k in ('root', 'muzzle')}
        finish('gun-' + n, os.path.join(OUT, 'gun-' + n + '.glb'), J, bb=None, accent=ac, ao=.52, aolen=.22, empties=['muzzle'], **o)
