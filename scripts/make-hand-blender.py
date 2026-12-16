# Blender 5.x procedural quad-topology FPS right hand & tactical glove generator.
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-hand-blender.py
#
# Outputs:
#   public/models/fp-hand.glb   (runtime GLB loaded by Three.js GLTFLoader)
#   public/models/fp-hand.blend (editable Blender source file)
#
# Coordinate convention (Blender Z-up -> glTF Y-up):
#   Blender +X (pinky)       -> Three.js +X (pinky)
#   Blender -X (thumb)       -> Three.js -X (thumb)
#   Blender +Y (fingertips)  -> Three.js -Z (fingertips)
#   Blender -Y (forearm)     -> Three.js +Z (forearm)
#   Blender +Z (dorsal/back) -> Three.js +Y (dorsal/back)
#   Blender -Z (palm)        -> Three.js -Y (palm)

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_GLB = os.path.join(ROOT, 'public', 'models', 'fp-hand.glb')
OUT_BLEND = os.path.join(ROOT, 'public', 'models', 'fp-hand.blend')
PREVIEW_PNG = os.path.join(os.path.dirname(__file__), '..', 'scratch_blender_hand.png')
if len(sys.argv) > 1 and '--' in sys.argv:
    extra = sys.argv[sys.argv.index('--') + 1:]
    if extra:
        PREVIEW_PNG = extra[0]

# ---------- Clean scene ----------
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
col = bpy.data.collections.new('FP_Hand')
scene.collection.children.link(col)

def make_mat(name, base_color, roughness=0.65, metallic=0.05):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
    return m

mat_glove  = make_mat('Glove_Main',   (0.20, 0.22, 0.26), roughness=0.72, metallic=0.06)
mat_armor  = make_mat('Glove_Armor',  (0.08, 0.09, 0.11), roughness=0.32, metallic=0.35)
mat_panel  = make_mat('Glove_Panel',  (0.13, 0.14, 0.17), roughness=0.78, metallic=0.08)
mat_strap  = make_mat('Glove_Strap',  (0.07, 0.08, 0.09), roughness=0.82, metallic=0.06)
mat_buckle = make_mat('Glove_Buckle', (0.48, 0.52, 0.58), roughness=0.25, metallic=0.88)
mat_skin   = make_mat('Skin_Tone',    (0.76, 0.54, 0.40), roughness=0.52, metallic=0.0)
mat_sleeve = make_mat('Arm_Sleeve',   (0.12, 0.16, 0.22), roughness=0.82, metallic=0.02)

def finalize_mesh(name, bm, mat, subsurf=2, smooth=True, solidify=0.0, bevel=0.0):
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)
    if smooth:
        for p in obj.data.polygons:
            p.use_smooth = True
    if solidify > 0:
        mod = obj.modifiers.new('Solidify', 'SOLIDIFY')
        mod.thickness = solidify
        mod.offset = 1.0
        mod.use_even_offset = True
    if bevel > 0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = 2
        mod.limit_method = 'ANGLE'
    if subsurf > 0:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = subsurf
        mod.render_levels = subsurf
    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.select_set(False)
    return obj

# ==============================================================================
# 1. SINGLE-MESH QUAD-TOPOLOGY SCULPTED RIGHT HAND (Palm + 4 Fingers + Thumb)
# ==============================================================================
def build_hand_main():
    bm = bmesh.new()

    # Build a 4-column x 3-row quad palm cage from wrist (y = -0.004) to knuckles (y = 0.088)
    # Columns along X: 5 X stations -> 4 finger bays [index, middle, ring, pinky]
    # Wrist is narrower and thicker; knuckles fan out wider and flatter with dorsal arch.
    y_stations = [
        # (y, half_width_L, half_width_R, z_top, z_bot, arch, palm_dip)
        (-0.006, -0.028, 0.028, 0.019, -0.018, 0.002, 0.000),  # 0: wrist base
        ( 0.016, -0.036, 0.033, 0.021, -0.020, 0.003, 0.002),  # 1: heel of palm / thumb CMC
        ( 0.042, -0.044, 0.039, 0.022, -0.019, 0.005, 0.005),  # 2: mid palm / thumb web
        ( 0.068, -0.043, 0.042, 0.020, -0.016, 0.005, 0.004),  # 3: distal palm
        ( 0.088, -0.041, 0.040, 0.016, -0.013, 0.004, 0.001),  # 4: MCP knuckle line
    ]

    # Each Y station has a ring of 10 vertices (4 top bays + 1 right side + 4 bottom bays + 1 left side)
    # Layout around perimeter (CCW looking from +Y):
    # Top (left to right): t0, t1, t2, t3, t4  (5 verts, u = 0..1)
    # Bottom (right to left): b4, b3, b2, b1, b0 (5 verts, u = 1..0)
    rings = []
    for si, (y, xL, xR, zT, zB, arch, dip) in enumerate(y_stations):
        ring = []
        # Slight anatomical curve of knuckle line (middle knuckle furthest forward)
        y_knuck_off = [0.000, 0.004, 0.002, -0.003, -0.009] if si == 4 else [0, 0, 0, 0, 0]
        # Top 5 vertices (left to right)
        for i in range(5):
            u = i / 4.0
            x = xL + (xR - xL) * u
            a = math.sin(u * math.pi)
            z = zT + arch * a - (0.003 if (i == 0 or i == 4) else 0.0)
            ring.append(bm.verts.new((x, y + y_knuck_off[i], z)))
        # Bottom 5 vertices (right to left)
        for i in range(4, -1, -1):
            u = i / 4.0
            x = xL + (xR - xL) * u
            a = math.sin(u * math.pi)
            # Thenar muscle fullness on thumb side (u < 0.35, stations 1-2)
            thenar = -0.009 if (si in (1, 2) and i <= 1) else 0.0
            z = zB + dip * a + (0.003 if (i == 0 or i == 4) else 0.0) + thenar
            ring.append(bm.verts.new((x, y + y_knuck_off[i], z)))
        rings.append(ring)

    # Connect palm rings with clean quads
    for s in range(len(rings) - 1):
        r0, r1 = rings[s], rings[s + 1]
        n = len(r0)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

    # Cap wrist end cleanly with quad strip
    r0 = rings[0]
    for i in range(4):
        bm.faces.new((r0[i], r0[9 - i], r0[8 - i], r0[i + 1]))

    # Extrude 4 articulated fingers directly out of the 4 front knuckle bays of ring[4]!
    # Bay i uses top edge (r4[i], r4[i+1]) and bottom edge (r4[9-i], r4[8-i]) -> 4-vert quad opening!
    r4 = rings[4]
    finger_specs = [
        # (bay_idx, lengths [p1, p2, p3], curls_rad [c1, c2, c3], splay_x, radii [r0, r1, r2, r3])
        (0, [0.036, 0.025, 0.022], [0.20, 0.52, 0.78], -0.004, [0.0096, 0.0088, 0.0078, 0.0064]),  # Index
        (1, [0.041, 0.028, 0.023], [0.24, 0.60, 0.88],  0.000, [0.0099, 0.0090, 0.0080, 0.0066]),  # Middle
        (2, [0.038, 0.026, 0.021], [0.30, 0.70, 1.00],  0.003, [0.0093, 0.0084, 0.0074, 0.0060]),  # Ring
        (3, [0.030, 0.021, 0.018], [0.36, 0.80, 1.12],  0.007, [0.0082, 0.0074, 0.0065, 0.0052]),  # Pinky
    ]

    # Create thin inter-digital webbing quads between adjacent fingers by bridging a slight inset
    # First build each finger from its own 4-vert root quad (slightly inset from bay edges for real webbing!)
    bay_roots = []
    for bay, lens, curls, splay, rads in finger_specs:
        vTL, vTR = r4[bay], r4[bay + 1]
        vBR, vBL = r4[8 - bay], r4[9 - bay]
        center = (vTL.co + vTR.co + vBR.co + vBL.co) * 0.25
        # Inset slightly along X so adjacent fingers have clean anatomical separation & webbing
        shrink = 0.84
        def inset_v(v):
            co = Vector((
                center.x + (v.co.x - center.x) * shrink,
                v.co.y + 0.004,
                center.z + (v.co.z - center.z) * 0.88,
            ))
            return bm.verts.new(co)

        fTL, fTR, fBR, fBL = inset_v(vTL), inset_v(vTR), inset_v(vBR), inset_v(vBL)
        # Connect palm bay to finger root (creates natural sloped webbing around every knuckle!)
        bm.faces.new((vTL, vTR, fTR, fTL))
        bm.faces.new((vTR, vBR, fBR, fTR))
        bm.faces.new((vBR, vBL, fBL, fBR))
        bm.faces.new((vBL, vTL, fTL, fBL))

        # Now extrude 8-vert octagonal-quad finger loops (or 4-vert box loops that subdivide to smooth cylinders!)
        # 4-vert loops with Subsurf L2 subdivide into perfectly smooth anatomical fingers!
        # Add intermediate joint-crease loops for crisp knuckle articulation.
        cur_loop = [fTL, fTR, fBR, fBL]
        cur_pos = (fTL.co + fTR.co + fBR.co + fBL.co) * 0.25

        # Build phalanx steps: (fraction_of_seg, radius_scale, is_joint)
        for seg in range(3):
            ang = curls[seg]
            L = lens[seg]
            r_start = rads[seg]
            r_end = rads[seg + 1]
            # Forward direction (curving down into -Z as finger curls)
            fwd = Vector((splay * (0.6 if seg == 0 else 0.25), math.cos(ang), -math.sin(ang))).normalized()
            up = Vector((0.0, math.sin(ang), math.cos(ang))).normalized()
            right = fwd.cross(up).normalized()
            up = right.cross(fwd).normalized()

            sub_steps = [(0.45, 0.96), (0.88, 1.03), (1.0, 1.0)] if seg < 2 else [(0.48, 0.94), (0.82, 0.78), (1.0, 0.42)]
            seg_start = cur_pos.copy()
            for frac, r_mul in sub_steps:
                p = seg_start + fwd * (L * frac)
                r = (r_start * (1.0 - frac) + r_end * frac) * r_mul
                rx = r * 0.96
                rz = r * 1.02
                # 4 corners: TL, TR, BR, BL
                nxt = [
                    bm.verts.new(p - right * rx + up * rz),
                    bm.verts.new(p + right * rx + up * rz),
                    bm.verts.new(p + right * rx - up * rz),
                    bm.verts.new(p - right * rx - up * rz),
                ]
                for k in range(4):
                    nk = (k + 1) % 4
                    bm.faces.new((cur_loop[k], cur_loop[nk], nxt[nk], nxt[k]))
                cur_loop = nxt
            cur_pos = seg_start + fwd * L

        # Close fingertip with a single quad (subdivides into a smooth dome!)
        bm.faces.new((cur_loop[0], cur_loop[1], cur_loop[2], cur_loop[3]))

    # Extrude opposable THUMB directly out of the radial (-X) side of the palm (stations 1 -> 2)!
    # Left side quad between rings[1] and rings[2] uses top-left (r[0]) and bottom-left (r[9]):
    # Face on left side was (r1[9], r1[0], r2[0], r2[9]). Let's find & delete that exact face and extrude the thumb!
    t_verts = {rings[1][9], rings[1][0], rings[2][0], rings[2][9]}
    side_face = None
    for f in bm.faces:
        if set(f.verts) == t_verts:
            side_face = f
            break
    if side_face:
        bm.faces.remove(side_face)

    # Ordered loop around thumb socket: TL=r2[0], TR=r1[0], BR=r1[9], BL=r2[9]
    cur_loop = [rings[2][0], rings[1][0], rings[1][9], rings[2][9]]
    # Add a smooth transitional collar loop right outside the thumb CMC socket so there is zero pinch
    thumb_path = [
        # (pos, fwd_dir, radius_x, radius_z)
        (Vector((-0.044, 0.032, -0.004)), Vector((-0.68, 0.70, -0.18)), 0.0148, 0.0140),
        (Vector((-0.053, 0.048, -0.008)), Vector((-0.50, 0.84, -0.22)), 0.0138, 0.0130),
        (Vector((-0.059, 0.068, -0.013)), Vector((-0.24, 0.94, -0.24)), 0.0124, 0.0118),
        (Vector((-0.061, 0.088, -0.018)), Vector((-0.06, 0.94, -0.32)), 0.0112, 0.0106),
        (Vector((-0.058, 0.106, -0.025)), Vector(( 0.12, 0.88, -0.44)), 0.0092, 0.0085),
        (Vector((-0.055, 0.114, -0.029)), Vector(( 0.16, 0.85, -0.48)), 0.0048, 0.0042),
    ]
    for pos, fwd, rx, rz in thumb_path:
        f_dir = fwd.normalized()
        up = Vector((0.15, 0.22, 0.96)).normalized()
        right = f_dir.cross(up).normalized()
        up = right.cross(f_dir).normalized()
        raw = [
            pos - right * rx + up * rz,
            pos + right * rx + up * rz,
            pos + right * rx - up * rz,
            pos - right * rx - up * rz,
        ]
        # Test all 4 rotations in both forward and reversed winding to guarantee zero twist!
        candidates = []
        for seq in (raw, list(reversed(raw))):
            for r in range(4):
                rot = [seq[(i + r) % 4] for i in range(4)]
                cost = sum((cur_loop[i].co - rot[i]).length for i in range(4))
                candidates.append((cost, rot))
        best_pts = min(candidates, key=lambda item: item[0])[1]
        nxt = [bm.verts.new(p) for p in best_pts]
        for k in range(4):
            nk = (k + 1) % 4
            bm.faces.new((cur_loop[k], cur_loop[nk], nxt[nk], nxt[k]))
        cur_loop = nxt
    bm.faces.new((cur_loop[0], cur_loop[1], cur_loop[2], cur_loop[3]))

    return finalize_mesh('Hand_Main', bm, mat_glove, subsurf=2, smooth=True)

# ==============================================================================
# 2. TACTICAL GLOVE ARMOR & HARDWARE (Zero spheres/circles — clean beveled shells)
# ==============================================================================
def build_knuckle_guard():
    bm = bmesh.new()
    # Sleek contoured carbon-fiber knuckle plate spanning the 4 MCP knuckles
    nx, ny = 12, 5
    grid = []
    for iy in range(ny):
        v = iy / (ny - 1)  # 0 (back) -> 1 (front)
        row = []
        for ix in range(nx):
            u = ix / (nx - 1)  # 0 (index -X) -> 1 (pinky +X)
            x = -0.041 + 0.082 * u
            # Follow natural knuckle arc
            y_arc = 0.004 * math.sin(u * math.pi) - 0.006 * (u ** 2)
            y = 0.072 + 0.022 * v + y_arc
            # Transverse arch + 4 subtle molded knuckle ridges (smooth cosine peaks, NOT spheres!)
            arch = 0.005 * math.sin(u * math.pi)
            ridge = 0.0028 * max(0.0, math.cos((u * 4.0 - 0.5) * math.pi * 2.0)) * math.sin(v * math.pi)
            dome = 0.0035 * math.sin(v * math.pi)
            z = 0.017 + arch + ridge + dome
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    return finalize_mesh('Glove_KnuckleGuard', bm, mat_armor, subsurf=1, smooth=True, solidify=0.0042, bevel=0.0012)

def build_dorsal_panel():
    bm = bmesh.new()
    nx, ny = 8, 6
    grid = []
    for iy in range(ny):
        v = iy / (ny - 1)
        row = []
        for ix in range(nx):
            u = ix / (nx - 1)
            half_w = 0.024 + 0.008 * v
            x = -half_w + 2.0 * half_w * u
            y = 0.015 + 0.050 * v
            # Hug the curved dorsal palm cleanly (edges curve down into the glove surface)
            arch = 0.0055 * math.sin(u * math.pi)
            edge_drop = -0.0032 * ((2.0 * u - 1.0) ** 2)
            # Subtle 3-tendon relief ribs molded into the dorsal fabric
            rib = 0.0014 * (0.5 + 0.5 * math.cos((u * 3.0 - 0.5) * math.pi * 2.0)) * math.sin(v * math.pi)
            z = 0.0185 + arch + edge_drop + rib
            row.append(bm.verts.new((x, y, z)))
        grid.append(row)
    for iy in range(ny - 1):
        for ix in range(nx - 1):
            bm.faces.new((grid[iy][ix], grid[iy][ix + 1], grid[iy + 1][ix + 1], grid[iy + 1][ix]))
    return finalize_mesh('Glove_DorsalPanel', bm, mat_panel, subsurf=1, smooth=True, solidify=0.0028, bevel=0.0008)

def build_wrist_strap_and_buckle():
    # Contoured oval velcro strap wrapping wrist at y = -0.008..-0.022
    bm = bmesh.new()
    segs = 28
    y_vals = [-0.022, -0.007]
    rings = []
    for y in y_vals:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            rx, rz = 0.0325, 0.0235
            ring.append(bm.verts.new((math.cos(a) * rx, y, math.sin(a) * rz)))
        rings.append(ring)
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((rings[0][i], rings[0][ni], rings[1][ni], rings[1][i]))
    strap = finalize_mesh('Glove_Strap', bm, mat_strap, subsurf=1, smooth=True, solidify=0.0032, bevel=0.0008)

    # Crisp beveled metallic buckle clasp on the dorsal-outer side of the strap
    bm2 = bmesh.new()
    bmesh.ops.create_cube(bm2, size=1.0, matrix=Matrix.Translation((0.009, -0.0145, 0.0255)) @ Matrix.Diagonal((0.018, 0.013, 0.005, 1.0)))
    buckle = finalize_mesh('Glove_Buckle', bm2, mat_buckle, subsurf=0, smooth=True, bevel=0.0014)
    return strap, buckle

def build_glove_cuff():
    # Single continuous tapered neoprene cuff (y = -0.020 -> -0.044) with subtle molded ribbing
    bm = bmesh.new()
    segs = 32
    stations = [
        (-0.018, 0.0315, 0.0225),
        (-0.024, 0.0328, 0.0238),
        (-0.031, 0.0332, 0.0244),
        (-0.038, 0.0326, 0.0240),
        (-0.044, 0.0312, 0.0230),
    ]
    rings = []
    for y, rx, rz in stations:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ring.append(bm.verts.new((math.cos(a) * rx, y, math.sin(a) * rz)))
        rings.append(ring)
    for s in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[s][i], rings[s][ni], rings[s + 1][ni], rings[s + 1][i]))
    return finalize_mesh('Glove_Cuff', bm, mat_panel, subsurf=1, smooth=True, solidify=0.0030, bevel=0.0008)

# ==============================================================================
# 3. ANATOMICAL BARE FOREARM & TAILORED JACKET SLEEVE
# ==============================================================================
def build_forearm():
    bm = bmesh.new()
    segs = 32
    stations = [
        # (y, rx, rz, z_off)
        (-0.004, 0.0275, 0.0195,  0.000),
        (-0.045, 0.0295, 0.0225, -0.001),
        (-0.095, 0.0330, 0.0265, -0.002),
        (-0.180, 0.0395, 0.0335, -0.004),
        (-0.320, 0.0475, 0.0425, -0.006),
        (-0.540, 0.0560, 0.0510, -0.008),
    ]
    rings = []
    for y, rx, rz, z0 in stations:
        ring = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            ring.append(bm.verts.new((math.cos(a) * rx, y, z0 + math.sin(a) * rz)))
        rings.append(ring)
    for s in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[s][i], rings[s][ni], rings[s + 1][ni], rings[s + 1][i]))
    return finalize_mesh('Forearm_Skin', bm, mat_skin, subsurf=1, smooth=True)

def build_sleeve():
    # Tailored jacket sleeve starting cleanly past the bare wrist (y = -0.072 -> -0.56)
    bm = bmesh.new()
    segs = 32
    stations = [
        (-0.070, 0.0355, 0.0295, -0.002),  # tucked inner cuff edge
        (-0.074, 0.0395, 0.0332, -0.002),  # rolled cuff crest
        (-0.088, 0.0415, 0.0350, -0.002),  # cuff band
        (-0.102, 0.0402, 0.0340, -0.002),  # subtle seam crease
        (-0.145, 0.0455, 0.0395, -0.003),  # cloth flare
        (-0.240, 0.0520, 0.0465, -0.005),
        (-0.380, 0.0595, 0.0545, -0.007),
        (-0.560, 0.0680, 0.0630, -0.009),
    ]
    rings = []
    for si, (y, rx, rz, z0) in enumerate(stations):
        ring = []
        for i in range(segs):
            a = (i / segs) * math.pi * 2.0
            # Subtle organic fabric fold wave on main sleeve body
            fold = 0.0016 * math.sin(a * 4.0 + si * 0.7) if si >= 4 else 0.0
            ring.append(bm.verts.new((math.cos(a) * (rx + fold), y, z0 + math.sin(a) * (rz + fold))))
        rings.append(ring)
    for s in range(len(rings) - 1):
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((rings[s][i], rings[s][ni], rings[s + 1][ni], rings[s + 1][i]))
    return finalize_mesh('Arm_Sleeve', bm, mat_sleeve, subsurf=1, smooth=True, solidify=0.0035)

# Build all parts
parts = [
    build_hand_main(),
    build_knuckle_guard(),
    build_dorsal_panel(),
    *build_wrist_strap_and_buckle(),
    build_glove_cuff(),
    build_forearm(),
    build_sleeve(),
]

# Print triangle summary
total_tris = 0
for o in parts:
    t = sum(len(p.vertices) - 2 for p in o.data.polygons)
    total_tris += t
    print(f'  {o.name:20s}: {len(o.data.vertices):5d} verts, {t:5d} tris')
print(f'TOTAL HAND MODEL: {total_tris} tris')

# ---------- Export GLB & save .blend ----------
os.makedirs(os.path.dirname(OUT_GLB), exist_ok=True)
bpy.ops.object.select_all(action='SELECT')
bpy.ops.export_scene.gltf(
    filepath=OUT_GLB,
    export_format='GLB',
    use_selection=True,
    export_yup=True,
    export_normals=True,
    export_materials='EXPORT',
)
bpy.ops.wm.save_as_mainfile(filepath=OUT_BLEND)
print('EXPORTED:', OUT_GLB)
print('SAVED:', OUT_BLEND)

# ---------- Render studio preview PNG in Blender ----------
cam_data = bpy.data.cameras.new('PreviewCam')
cam_data.lens = 45
cam = bpy.data.objects.new('PreviewCam', cam_data)
col.objects.link(cam)
scene.camera = cam
cam.location = Vector((-0.24, -0.22, 0.22))
direction = Vector((0.0, 0.03, 0.0)) - cam.location
cam.rotation_euler = direction.to_track_quat('-Z', 'Y').to_euler()

for name, loc, energy, color in [
    ('Key',  (-0.6, 0.4, 0.8), 18.0, (1.0, 0.96, 0.90)),
    ('Fill', ( 0.7, 0.3, 0.3),  8.0, (0.80, 0.90, 1.0)),
    ('Rim',  ( 0.2, 0.9, 0.5), 14.0, (0.75, 0.85, 1.0)),
]:
    ld = bpy.data.lights.new(name, type='AREA')
    ld.energy = energy
    ld.color = color
    ld.size = 0.5
    lo = bpy.data.objects.new(name, ld)
    col.objects.link(lo)
    lo.location = Vector(loc)
    lo.rotation_euler = (Vector((0, 0.03, 0)) - lo.location).to_track_quat('-Z', 'Y').to_euler()

world = bpy.data.worlds.new('Studio')
scene.world = world
world.use_nodes = True
bg = world.node_tree.nodes.get('Background')
if bg:
    bg.inputs['Color'].default_value = (0.07, 0.09, 0.13, 1.0)
    bg.inputs['Strength'].default_value = 0.6

scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items] else 'CYCLES'
scene.render.resolution_x = 960
scene.render.resolution_y = 640
scene.render.filepath = PREVIEW_PNG
if scene.render.engine == 'CYCLES':
    scene.cycles.samples = 24
bpy.ops.render.render(write_still=True)
print('RENDERED PREVIEW:', PREVIEW_PNG)
