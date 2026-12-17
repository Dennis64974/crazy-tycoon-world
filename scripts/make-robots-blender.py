# Blender 5.x procedural high-poly Robot Chassis generator for Crazy Tycoon World.
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-robots-blender.py
#
# Outputs:
#   public/models/robot-worker.glb  (~1.55m tall, sleek bipedal/hover industrial worker bot)
#   public/models/robot-drone.glb   (~1.25m tall, sleek spherical/teardrop sci-fi hover drone)
#   public/models/robot-mech.glb    (~1.85m tall, heavy premium sentinel mech)
#
# Coordinate convention (Blender Z-up -> glTF Y-up with export_yup=True):
#   Blender +X -> Three.js +X (right)
#   Blender -Y -> Three.js +Z (front, facing viewer)
#   Blender +Z -> Three.js +Y (up, base at Z=0 -> Y=0)
#
# Material contract for Three.js dynamic rarity/theme tinting:
#   Armor, Trim, DarkMetal, VisorGlow, CoreGlow

import math
import os
import sys
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models')


# ==============================================================================
# SCENE & MATERIAL HELPERS
# ==============================================================================
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new('Robot')
    scene.collection.children.link(col)
    return scene, col


def make_material(name, base_color, roughness=0.35, metallic=0.5,
                  emission_color=None, emission_strength=0.0):
    mat = bpy.data.materials.new(name)
    if mat.node_tree is None:
        mat.use_nodes = True
    bsdf = mat.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if emission_color is not None and emission_strength > 0.0:
            if 'Emission Color' in bsdf.inputs:
                bsdf.inputs['Emission Color'].default_value = (*emission_color, 1.0)
            if 'Emission Strength' in bsdf.inputs:
                bsdf.inputs['Emission Strength'].default_value = emission_strength
    return mat


def create_robot_materials():
    return {
        'Armor': make_material(
            'Armor',
            base_color=(0.76, 0.82, 0.90),
            roughness=0.28,
            metallic=0.58,
        ),
        'Trim': make_material(
            'Trim',
            base_color=(0.95, 0.68, 0.18),
            roughness=0.24,
            metallic=0.76,
        ),
        'DarkMetal': make_material(
            'DarkMetal',
            base_color=(0.13, 0.15, 0.19),
            roughness=0.42,
            metallic=0.80,
        ),
        'VisorGlow': make_material(
            'VisorGlow',
            base_color=(0.18, 0.92, 1.0),
            roughness=0.10,
            metallic=0.10,
            emission_color=(0.15, 0.92, 1.0),
            emission_strength=2.4,
        ),
        'CoreGlow': make_material(
            'CoreGlow',
            base_color=(0.20, 0.88, 1.0),
            roughness=0.12,
            metallic=0.08,
            emission_color=(0.18, 0.88, 1.0),
            emission_strength=2.8,
        ),
    }


# ==============================================================================
# BMESH SCULPTING PRIMITIVES
# ==============================================================================
def finalize_bm(col, name, bm, mat, bevel=0.0, bevel_segs=2, subsurf=0,
                weighted_normal=False, mirror_x=False):
    bmesh.ops.remove_doubles(bm, verts=bm.verts, dist=1e-5)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    mesh = bpy.data.meshes.new(name)
    bm.to_mesh(mesh)
    bm.free()

    obj = bpy.data.objects.new(name, mesh)
    col.objects.link(obj)
    obj.data.materials.append(mat)

    for p in obj.data.polygons:
        p.use_smooth = True

    if mirror_x:
        mod = obj.modifiers.new('Mirror', 'MIRROR')
        mod.use_axis[0] = True
        mod.use_bisect_axis[0] = False
        mod.use_clip = False

    if bevel > 0.0:
        mod = obj.modifiers.new('Bevel', 'BEVEL')
        mod.width = bevel
        mod.segments = bevel_segs
        mod.limit_method = 'ANGLE'
        mod.angle_limit = math.radians(32.0)
        mod.use_clamp_overlap = True

    if subsurf > 0:
        mod = obj.modifiers.new('Subsurf', 'SUBSURF')
        mod.levels = subsurf
        mod.render_levels = subsurf

    if weighted_normal:
        mod = obj.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
        mod.keep_sharp = False

    bpy.context.view_layer.objects.active = obj
    obj.select_set(True)
    for m in list(obj.modifiers):
        bpy.ops.object.modifier_apply(modifier=m.name)
    for p in obj.data.polygons:
        p.use_smooth = True
    obj.select_set(False)
    return obj


def add_loft(bm, rings, cap_start=True, cap_end=True, closed_u=True):
    """Connect a list of vertex rings (each ring is a list of Vector) with quads."""
    v_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    n = len(v_rings[0])
    for s in range(len(v_rings) - 1):
        r0, r1 = v_rings[s], v_rings[s + 1]
        count = n if closed_u else n - 1
        for i in range(count):
            ni = (i + 1) % n
            bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))
    if cap_start and closed_u and n >= 3:
        center = sum((v.co for v in v_rings[0]), Vector()) / n
        vc = bm.verts.new(center)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((v_rings[0][ni], v_rings[0][i], vc))
    if cap_end and closed_u and n >= 3:
        center = sum((v.co for v in v_rings[-1]), Vector()) / n
        vc = bm.verts.new(center)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((v_rings[-1][i], v_rings[-1][ni], vc))
    return v_rings


def ellipse_ring(cx, cy, z, rx, ry, segs=16, superellipse=2.0, front_pinch=0.0):
    """Create a horizontal ring of points at height z."""
    pts = []
    p = 2.0 / superellipse
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        ca = math.cos(a)
        sa = math.sin(a)
        sx = math.copysign(abs(ca) ** p, ca)
        sy = math.copysign(abs(sa) ** p, sa)
        # Optional front (-Y) V-taper/pinch
        x_scale = 1.0 - front_pinch * max(0.0, -sa)
        pts.append(Vector((cx + sx * rx * x_scale, cy + sy * ry, z)))
    return pts


def add_cylinder_bm(bm, p0, p1, r0, r1=None, segs=14, cap=True):
    """Add a tapered cylinder between two 3D points p0 -> p1."""
    if r1 is None:
        r1 = r0
    p0 = Vector(p0)
    p1 = Vector(p1)
    axis = p1 - p0
    length = axis.length
    if length < 1e-6:
        return
    z_dir = axis / length
    up_ref = Vector((0, 0, 1)) if abs(z_dir.z) < 0.92 else Vector((1, 0, 0))
    x_dir = up_ref.cross(z_dir).normalized()
    y_dir = z_dir.cross(x_dir).normalized()

    r_start = []
    r_end = []
    for i in range(segs):
        a = (i / segs) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        offset = x_dir * ca + y_dir * sa
        r_start.append(p0 + offset * r0)
        r_end.append(p1 + offset * r1)
    add_loft(bm, [r_start, r_end], cap_start=cap, cap_end=cap)


def add_uv_sphere_bm(bm, center, rx, ry=None, rz=None, u_segs=18, v_segs=10):
    if ry is None:
        ry = rx
    if rz is None:
        rz = rx
    mat = Matrix.Translation(Vector(center)) @ Matrix.Diagonal((rx, ry, rz, 1.0))
    bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=1.0, matrix=mat)


def add_box_bm(bm, center, size, rot_euler=(0.0, 0.0, 0.0)):
    rot = Euler(rot_euler, 'XYZ').to_matrix().to_4x4()
    scale = Matrix.Diagonal((size[0], size[1], size[2], 1.0))
    mat = Matrix.Translation(Vector(center)) @ rot @ scale
    bmesh.ops.create_cube(bm, size=1.0, matrix=mat)


def add_torus_bm(bm, center, major_r, minor_r, major_segs=24, minor_segs=10, rot_euler=(0.0, 0.0, 0.0)):
    rot = Euler(rot_euler, 'XYZ').to_matrix()
    c = Vector(center)
    rings = []
    for i in range(major_segs):
        a = (i / major_segs) * math.pi * 2.0
        ca, sa = math.cos(a), math.sin(a)
        radial = Vector((ca, sa, 0.0))
        ring_center = radial * major_r
        ring = []
        for j in range(minor_segs):
            b = (j / minor_segs) * math.pi * 2.0
            local = ring_center + radial * (math.cos(b) * minor_r) + Vector((0.0, 0.0, math.sin(b) * minor_r))
            ring.append(c + rot @ local)
        rings.append(ring)

    v_rings = [[bm.verts.new(p) for p in ring] for ring in rings]
    for i in range(major_segs):
        ni = (i + 1) % major_segs
        for j in range(minor_segs):
            nj = (j + 1) % minor_segs
            bm.faces.new((v_rings[i][j], v_rings[ni][j], v_rings[ni][nj], v_rings[i][nj]))


def add_curved_visor_bm(bm, center, rx, ry, z_bot, z_top, half_angle_deg=60.0,
                        thickness=0.018, u_segs=14, v_segs=4, z_curve=0.02):
    """Build a solid curved wraparound visor shell facing -Y."""
    cx, cy, cz = center
    a_start = -math.pi * 0.5 - math.radians(half_angle_deg)
    a_end = -math.pi * 0.5 + math.radians(half_angle_deg)

    outer_grid = []
    inner_grid = []
    for iv in range(v_segs + 1):
        v = iv / v_segs
        z = z_bot + (z_top - z_bot) * v
        # Bulge slightly at mid-height
        bulge = math.sin(v * math.pi) * z_curve
        o_row = []
        i_row = []
        for iu in range(u_segs + 1):
            u = iu / u_segs
            ang = a_start + (a_end - a_start) * u
            ca, sa = math.cos(ang), math.sin(ang)
            xo = cx + ca * (rx + bulge)
            yo = cy + sa * (ry + bulge)
            xi = cx + ca * (rx + bulge - thickness)
            yi = cy + sa * (ry + bulge - thickness)
            o_row.append(bm.verts.new((xo, yo, z)))
            i_row.append(bm.verts.new((xi, yi, z)))
        outer_grid.append(o_row)
        inner_grid.append(i_row)

    # Outer & inner faces
    for iv in range(v_segs):
        for iu in range(u_segs):
            bm.faces.new((outer_grid[iv][iu], outer_grid[iv][iu + 1],
                          outer_grid[iv + 1][iu + 1], outer_grid[iv + 1][iu]))
            bm.faces.new((inner_grid[iv][iu + 1], inner_grid[iv][iu],
                          inner_grid[iv + 1][iu], inner_grid[iv + 1][iu + 1]))
    # Top & bottom rims
    for iu in range(u_segs):
        bm.faces.new((outer_grid[v_segs][iu], outer_grid[v_segs][iu + 1],
                      inner_grid[v_segs][iu + 1], inner_grid[v_segs][iu]))
        bm.faces.new((inner_grid[0][iu], inner_grid[0][iu + 1],
                      outer_grid[0][iu + 1], outer_grid[0][iu]))
    # Left & right side caps
    for iv in range(v_segs):
        bm.faces.new((inner_grid[iv][0], outer_grid[iv][0],
                      outer_grid[iv + 1][0], inner_grid[iv + 1][0]))
        bm.faces.new((outer_grid[iv][u_segs], inner_grid[iv][u_segs],
                      inner_grid[iv + 1][u_segs], outer_grid[iv + 1][u_segs]))


def normalize_robot(objs, target_height):
    """Ground robot cleanly at Z=0, center X at 0, and scale uniformly to exact target_height."""
    min_co = Vector((1e9, 1e9, 1e9))
    max_co = Vector((-1e9, -1e9, -1e9))
    for obj in objs:
        for v in obj.data.vertices:
            w = obj.matrix_world @ v.co
            min_co.x = min(min_co.x, w.x)
            min_co.y = min(min_co.y, w.y)
            min_co.z = min(min_co.z, w.z)
            max_co.x = max(max_co.x, w.x)
            max_co.y = max(max_co.y, w.y)
            max_co.z = max(max_co.z, w.z)

    cur_h = max_co.z - min_co.z
    scale = target_height / cur_h if cur_h > 1e-6 else 1.0
    cx = 0.5 * (min_co.x + max_co.x)
    cy = 0.5 * (min_co.y + max_co.y)
    z0 = min_co.z

    for obj in objs:
        for v in obj.data.vertices:
            v.co.x = (v.co.x - cx) * scale
            v.co.y = (v.co.y - cy) * scale
            v.co.z = (v.co.z - z0) * scale
        obj.data.update()


def export_robot_glb(objs, out_path, label):
    total_tris = 0
    total_verts = 0
    for o in objs:
        t = sum(len(p.vertices) - 2 for p in o.data.polygons)
        total_tris += t
        total_verts += len(o.data.vertices)

    os.makedirs(os.path.dirname(out_path), exist_ok=True)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]

    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    print(f'[{label}] {total_verts:5d} verts | {total_tris:5d} tris | {size_kb:6.1f} KB -> {out_path}')
    return total_tris, size_kb


# ==============================================================================
# ROBOT 1: WORKER BOT (~1.55m tall)
# Sleek bipedal/hover industrial worker bot — beveled torso armor, curved dome
# head with panoramic visor, articulated shoulder pauldrons & twin manipulator
# arms, glowing chest reactor core, twin thrusters.
# ==============================================================================
def build_robot_worker():
    _, col = reset_scene()
    mats = create_robot_materials()
    objs = []

    # 1. TORSO ARMOR (sculpted beveled industrial chest shell, z=0.56..1.10)
    bm = bmesh.new()
    torso_stations = [
        # (z, y_off, rx, ry, superellipse, front_pinch)
        (0.56,  0.00, 0.16, 0.12, 2.8, 0.05),
        (0.62,  0.00, 0.19, 0.14, 3.0, 0.06),
        (0.74, -0.01, 0.24, 0.17, 3.2, 0.08),
        (0.92, -0.015, 0.28, 0.19, 3.4, 0.10),
        (1.04,  0.00, 0.25, 0.17, 3.0, 0.06),
        (1.10,  0.01, 0.16, 0.13, 2.4, 0.00),
    ]
    rings = [ellipse_ring(0.0, y, z, rx, ry, segs=16, superellipse=se, front_pinch=fp)
             for z, y, rx, ry, se, fp in torso_stations]
    add_loft(bm, rings, cap_start=True, cap_end=True)

    # Dorsal thruster backpack shell
    add_box_bm(bm, (0.0, 0.21, 0.87), (0.28, 0.13, 0.30), rot_euler=(0.08, 0.0, 0.0))
    objs.append(finalize_bm(col, 'Worker_Torso_Armor', bm, mats['Armor'],
                            bevel=0.014, bevel_segs=1, weighted_normal=True))

    # 2. TORSO TRIM (collar accent, chest V-bands, waist belt)
    bm = bmesh.new()
    add_torus_bm(bm, (0.0, 0.0, 1.08), 0.155, 0.020, major_segs=16, minor_segs=6)
    add_box_bm(bm, (0.0, -0.17, 0.99), (0.36, 0.04, 0.032), rot_euler=(0.15, 0.0, 0.0))
    add_box_bm(bm, (0.0, 0.0, 0.56), (0.33, 0.25, 0.045))
    objs.append(finalize_bm(col, 'Worker_Torso_Trim', bm, mats['Trim'],
                            bevel=0.006, bevel_segs=1, weighted_normal=True))

    # 3. CHEST REACTOR CORE (bezel + glowing plasma dome) & DORSAL TWIN THRUSTERS
    bm_dm = bmesh.new()
    bm_glow = bmesh.new()
    # Chest reactor bezel
    add_torus_bm(bm_dm, (0.0, -0.185, 0.85), 0.078, 0.018, major_segs=14, minor_segs=6,
                 rot_euler=(math.pi * 0.5, 0.0, 0.0))
    # Chest glowing dome
    add_uv_sphere_bm(bm_glow, (0.0, -0.185, 0.85), 0.064, 0.036, 0.064, u_segs=12, v_segs=8)

    # Twin dorsal thruster nozzles + glowing exhaust rings
    for sx in (-1.0, 1.0):
        add_cylinder_bm(bm_dm, (sx * 0.095, 0.24, 0.78), (sx * 0.11, 0.29, 0.64), 0.056, 0.072, segs=12)
        add_torus_bm(bm_glow, (sx * 0.108, 0.285, 0.645), 0.052, 0.014, major_segs=12, minor_segs=6,
                     rot_euler=(-0.32, 0.0, 0.0))

    # Pelvic chassis & neck column
    add_cylinder_bm(bm_dm, (0.0, 0.0, 0.44), (0.0, 0.0, 0.58), 0.13, 0.15, segs=12)
    add_cylinder_bm(bm_dm, (0.0, 0.0, 1.08), (0.0, 0.0, 1.21), 0.072, 0.065, segs=12)
    objs.append(finalize_bm(col, 'Worker_Core_Frame', bm_dm, mats['DarkMetal']))
    objs.append(finalize_bm(col, 'Worker_Core_Glow', bm_glow, mats['CoreGlow']))

    # 4. CURVED DOME HEAD & PANORAMIC VISOR (z=1.18..1.55)
    bm_head = bmesh.new()
    head_stations = [
        (1.18, 0.00, 0.125, 0.135, 2.2),
        (1.25, 0.00, 0.168, 0.180, 2.2),
        (1.34, 0.00, 0.182, 0.195, 2.1),
        (1.43, 0.005, 0.158, 0.172, 2.0),
        (1.49, 0.010, 0.105, 0.118, 2.0),
        (1.52, 0.012, 0.042, 0.048, 2.0),
    ]
    h_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=18, superellipse=se)
               for z, y, rx, ry, se in head_stations]
    add_loft(bm_head, h_rings, cap_start=True, cap_end=True)
    objs.append(finalize_bm(col, 'Worker_Head_Armor', bm_head, mats['Armor']))

    # Head crest & ear pods
    bm_htrim = bmesh.new()
    add_box_bm(bm_htrim, (0.0, 0.015, 1.515), (0.036, 0.19, 0.055), rot_euler=(-0.12, 0.0, 0.0))
    for sx in (-1.0, 1.0):
        add_cylinder_bm(bm_htrim, (sx * 0.165, 0.0, 1.33), (sx * 0.205, 0.0, 1.33), 0.052, 0.042, segs=10)
    objs.append(finalize_bm(col, 'Worker_Head_Trim', bm_htrim, mats['Trim'], bevel=0.005, bevel_segs=1))

    # Panoramic wraparound visor
    bm_vis = bmesh.new()
    add_curved_visor_bm(bm_vis, (0.0, 0.0, 1.33), rx=0.180, ry=0.194,
                        z_bot=1.275, z_top=1.395, half_angle_deg=64.0,
                        thickness=0.022, u_segs=14, v_segs=3, z_curve=0.016)
    objs.append(finalize_bm(col, 'Worker_Visor', bm_vis, mats['VisorGlow']))

    # 5. BIPEDAL HOVER LEGS (mirrored X, grounded cleanly at z=0.0)
    bm_leg_a = bmesh.new()
    bm_leg_t = bmesh.new()
    bm_leg_d = bmesh.new()
    bm_leg_g = bmesh.new()

    # Hip joint & thigh strut
    add_uv_sphere_bm(bm_leg_d, (0.14, 0.0, 0.48), 0.062, 0.062, 0.062, u_segs=10, v_segs=6)
    add_cylinder_bm(bm_leg_d, (0.145, 0.0, 0.47), (0.16, -0.015, 0.29), 0.050, 0.044, segs=10)
    # Thigh armor sleeve
    add_cylinder_bm(bm_leg_a, (0.148, 0.0, 0.44), (0.158, -0.012, 0.31), 0.072, 0.064, segs=10)
    # Knee cap trim
    add_box_bm(bm_leg_t, (0.16, -0.068, 0.285), (0.078, 0.045, 0.072), rot_euler=(0.18, 0.0, 0.0))
    # Sculpted hover-boot shin (flared thruster bell resting at z=0.0)
    boot_stations = [
        (0.00, -0.01, 0.110, 0.135, 2.8),
        (0.04, -0.01, 0.114, 0.138, 2.8),
        (0.14, -0.01, 0.088, 0.105, 2.6),
        (0.27, -0.01, 0.078, 0.088, 2.4),
    ]
    b_rings = [ellipse_ring(0.165, y, z, rx, ry, segs=12, superellipse=se)
               for z, y, rx, ry, se in boot_stations]
    add_loft(bm_leg_a, b_rings, cap_start=True, cap_end=True)
    # Hover boot plasma thruster ring at base (visibly glowing hover rim)
    add_torus_bm(bm_leg_g, (0.165, -0.01, 0.015), 0.106, 0.015, major_segs=12, minor_segs=6)

    objs.append(finalize_bm(col, 'Worker_Legs_Armor', bm_leg_a, mats['Armor'],
                            bevel=0.006, bevel_segs=1, weighted_normal=True, mirror_x=True))
    objs.append(finalize_bm(col, 'Worker_Legs_Trim', bm_leg_t, mats['Trim'], bevel=0.005, bevel_segs=1, mirror_x=True))
    objs.append(finalize_bm(col, 'Worker_Legs_Frame', bm_leg_d, mats['DarkMetal'], mirror_x=True))
    objs.append(finalize_bm(col, 'Worker_Legs_Glow', bm_leg_g, mats['CoreGlow'], mirror_x=True))

    # 6. ARTICULATED SHOULDERS & TWIN MANIPULATOR ARMS (mirrored X)
    bm_arm_a = bmesh.new()
    bm_arm_t = bmesh.new()
    bm_arm_d = bmesh.new()

    # Shoulder ball joint
    add_uv_sphere_bm(bm_arm_d, (0.30, 0.0, 0.96), 0.068, 0.068, 0.068, u_segs=10, v_segs=6)
    # Sculpted curved shoulder pauldron
    pauldron_rings = [
        ellipse_ring(0.32, 0.0, 0.91, 0.095, 0.115, segs=12, superellipse=2.8),
        ellipse_ring(0.34, 0.0, 0.98, 0.108, 0.125, segs=12, superellipse=2.8),
        ellipse_ring(0.31, 0.0, 1.06, 0.088, 0.102, segs=12, superellipse=2.6),
        ellipse_ring(0.26, 0.0, 1.09, 0.048, 0.060, segs=12, superellipse=2.4),
    ]
    add_loft(bm_arm_a, pauldron_rings, cap_start=True, cap_end=True)
    # Pauldron accent stripe
    add_box_bm(bm_arm_t, (0.37, 0.0, 1.02), (0.045, 0.14, 0.032), rot_euler=(0.0, -0.35, 0.0))

    # Upper arm & elbow
    add_cylinder_bm(bm_arm_d, (0.33, 0.0, 0.92), (0.37, -0.02, 0.72), 0.042, 0.038, segs=10)
    add_uv_sphere_bm(bm_arm_d, (0.375, -0.025, 0.71), 0.048, 0.048, 0.048, u_segs=8, v_segs=6)

    # Forearm gauntlet angled slightly forward
    add_cylinder_bm(bm_arm_a, (0.375, -0.025, 0.70), (0.36, -0.10, 0.51), 0.064, 0.056, segs=10)
    add_torus_bm(bm_arm_t, (0.362, -0.092, 0.53), 0.058, 0.012, major_segs=12, minor_segs=6,
                 rot_euler=(0.35, 0.0, 0.0))

    # Twin-prong manipulator claw
    add_uv_sphere_bm(bm_arm_d, (0.358, -0.105, 0.495), 0.042, 0.042, 0.042, u_segs=8, v_segs=6)
    for dy in (-0.028, 0.028):
        add_box_bm(bm_arm_d, (0.355, -0.12 + dy, 0.435), (0.028, 0.022, 0.085), rot_euler=(0.25, 0.0, 0.0))
        add_box_bm(bm_arm_d, (0.350, -0.135 + dy * 0.5, 0.385), (0.024, 0.018, 0.055), rot_euler=(-0.15, 0.0, 0.0))

    objs.append(finalize_bm(col, 'Worker_Arms_Armor', bm_arm_a, mats['Armor'],
                            bevel=0.006, bevel_segs=1, weighted_normal=True, mirror_x=True))
    objs.append(finalize_bm(col, 'Worker_Arms_Trim', bm_arm_t, mats['Trim'], bevel=0.004, bevel_segs=1, mirror_x=True))
    objs.append(finalize_bm(col, 'Worker_Arms_Frame', bm_arm_d, mats['DarkMetal'], mirror_x=True))

    normalize_robot(objs, target_height=1.55)
    return export_robot_glb(objs, os.path.join(OUT_DIR, 'robot-worker.glb'), 'robot-worker')


# ==============================================================================
# ROBOT 2: HOVER DRONE (~1.25m tall)
# Sleek spherical/teardrop sci-fi hover drone — sculpted outer shell with panel
# seams, wraparound cyclops optic visor, 3 angled stabilizer fins, bottom
# anti-grav plasma ring, dual twin-antenna array.
# ==============================================================================
def build_robot_drone():
    _, col = reset_scene()
    mats = create_robot_materials()
    objs = []

    # 1. SCULPTED SPHERICAL / TEARDROP OUTER SHELL (upper + lower hemispheres with equatorial seam)
    # Main body centered around z=0.64, radius ~0.34, slightly elongated toward +Y (teardrop tail)
    bm_shell = bmesh.new()
    # Upper shell (z=0.66..1.005)
    upper_stations = [
        (0.66, 0.02, 0.345, 0.385),
        (0.74, 0.03, 0.335, 0.378),
        (0.84, 0.04, 0.285, 0.320),
        (0.93, 0.04, 0.190, 0.215),
        (0.985, 0.035, 0.105, 0.115),
        (1.005, 0.03, 0.042, 0.048),
    ]
    u_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=20, superellipse=2.1)
               for z, y, rx, ry in upper_stations]
    add_loft(bm_shell, u_rings, cap_start=True, cap_end=True)

    # Lower shell (z=0.28..0.62) — leaves a clean 0.04m equatorial panel seam!
    lower_stations = [
        (0.28, 0.01, 0.115, 0.125),
        (0.35, 0.02, 0.215, 0.235),
        (0.46, 0.03, 0.305, 0.340),
        (0.56, 0.03, 0.340, 0.380),
        (0.62, 0.02, 0.344, 0.384),
    ]
    l_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=20, superellipse=2.1)
               for z, y, rx, ry in lower_stations]
    add_loft(bm_shell, l_rings, cap_start=True, cap_end=True)
    objs.append(finalize_bm(col, 'Drone_Shell_Armor', bm_shell, mats['Armor']))

    # 2. INNER EQUATORIAL SEAM CORE & BOTTOM ANTI-GRAV EMITTER POD (grounded at z=0.0)
    bm_dm = bmesh.new()
    bm_glow = bmesh.new()
    bm_trim = bmesh.new()

    # Dark inner chassis visible in equatorial panel seam
    add_cylinder_bm(bm_dm, (0.0, 0.02, 0.59), (0.0, 0.02, 0.69), 0.325, 0.325, segs=18)

    # Crown accent ring & lower hull accent ring
    add_torus_bm(bm_trim, (0.0, 0.035, 0.945), 0.175, 0.016, major_segs=18, minor_segs=6)
    add_torus_bm(bm_trim, (0.0, 0.02, 0.34), 0.205, 0.015, major_segs=18, minor_segs=6)

    # Bottom anti-grav emitter pod resting cleanly at z=0.0
    add_cylinder_bm(bm_dm, (0.0, 0.01, 0.00), (0.0, 0.01, 0.06), 0.21, 0.18, segs=16)
    add_cylinder_bm(bm_dm, (0.0, 0.01, 0.06), (0.0, 0.01, 0.29), 0.095, 0.115, segs=14)
    # 3 radial support struts connecting anti-grav ring to lower hull
    for k in range(3):
        ang = math.radians(90 + k * 120)
        ca, sa = math.cos(ang), math.sin(ang)
        add_cylinder_bm(bm_dm, (ca * 0.17, 0.01 + sa * 0.17, 0.05),
                        (ca * 0.20, 0.02 + sa * 0.20, 0.32), 0.018, 0.022, segs=8)

    # Bottom glowing anti-grav plasma rings (outer ring + inner core)
    add_torus_bm(bm_glow, (0.0, 0.01, 0.032), 0.205, 0.022, major_segs=18, minor_segs=6)
    add_torus_bm(bm_glow, (0.0, 0.01, 0.155), 0.135, 0.018, major_segs=16, minor_segs=6)

    # 3. WRAPAROUND CYCLOPS OPTIC VISOR (front -Y)
    bm_vis = bmesh.new()
    # Curved wraparound visor band
    add_curved_visor_bm(bm_vis, (0.0, 0.02, 0.64), rx=0.346, ry=0.386,
                        z_bot=0.585, z_top=0.705, half_angle_deg=72.0,
                        thickness=0.024, u_segs=16, v_segs=3, z_curve=0.018)
    # Central cyclops optic housing + domed eye lens
    add_torus_bm(bm_trim, (0.0, -0.375, 0.645), 0.088, 0.018, major_segs=14, minor_segs=6,
                 rot_euler=(math.pi * 0.5, 0.0, 0.0))
    add_uv_sphere_bm(bm_vis, (0.0, -0.375, 0.645), 0.072, 0.044, 0.072, u_segs=14, v_segs=8)

    # 4. 3 ANGLED STABILIZER FINS (2 swept lateral wings + 1 dorsal-rear tail fin)
    bm_fins_a = bmesh.new()
    bm_fins_t = bmesh.new()

    # Lateral swept stabilizer fins (left & right, angled downward & back)
    for sx in (-1.0, 1.0):
        # Fin root mount
        add_cylinder_bm(bm_dm, (sx * 0.32, 0.08, 0.60), (sx * 0.38, 0.11, 0.58), 0.042, 0.036, segs=10)
        # Swept aerodynamic blade (4-station loft)
        fin_rings = []
        for frac, x_off, y_off, z_off, chord, thick in [
            (0.0, 0.35, 0.09, 0.59, 0.11, 0.022),
            (0.4, 0.47, 0.17, 0.51, 0.095, 0.018),
            (0.8, 0.56, 0.25, 0.42, 0.068, 0.012),
            (1.0, 0.60, 0.29, 0.38, 0.035, 0.008),
        ]:
            ring = [
                Vector((sx * x_off, y_off - chord, z_off)),
                Vector((sx * x_off, y_off, z_off + thick)),
                Vector((sx * x_off, y_off + chord, z_off)),
                Vector((sx * x_off, y_off, z_off - thick)),
            ]
            if sx < 0:
                ring.reverse()
            fin_rings.append(ring)
        add_loft(bm_fins_a, fin_rings, cap_start=True, cap_end=True)
        # Leading edge trim accent
        add_cylinder_bm(bm_fins_t, (sx * 0.37, 0.01, 0.59), (sx * 0.58, 0.24, 0.40), 0.012, 0.008, segs=8)

    # 3rd stabilizer fin: dorsal-rear vertical fin (+Y)
    dorsal_rings = [
        [Vector((-0.022, 0.26, 0.72)), Vector((0.0, 0.40, 0.70)), Vector((0.022, 0.26, 0.72)), Vector((0.0, 0.16, 0.75))],
        [Vector((-0.016, 0.34, 0.88)), Vector((0.0, 0.46, 0.86)), Vector((0.016, 0.34, 0.88)), Vector((0.0, 0.25, 0.90))],
        [Vector((-0.008, 0.40, 1.01)), Vector((0.0, 0.49, 0.99)), Vector((0.008, 0.40, 1.01)), Vector((0.0, 0.34, 1.02))],
    ]
    add_loft(bm_fins_a, dorsal_rings, cap_start=True, cap_end=True)
    add_cylinder_bm(bm_fins_t, (0.0, 0.18, 0.76), (0.0, 0.36, 1.01), 0.012, 0.008, segs=8)

    # 5. DUAL TWIN-ANTENNA ARRAY (reaches z=1.25)
    # Dorsal sensor bridge
    add_box_bm(bm_dm, (0.0, 0.05, 1.00), (0.16, 0.08, 0.045))
    for sx in (-1.0, 1.0):
        # Outer taller antenna
        add_cylinder_bm(bm_dm, (sx * 0.065, 0.05, 1.01), (sx * 0.115, 0.08, 1.235), 0.011, 0.005, segs=8)
        add_uv_sphere_bm(bm_glow, (sx * 0.117, 0.082, 1.242), 0.014, 0.014, 0.014, u_segs=8, v_segs=6)
        # Inner shorter twin antenna
        add_cylinder_bm(bm_dm, (sx * 0.032, 0.05, 1.01), (sx * 0.052, 0.07, 1.155), 0.009, 0.005, segs=8)
        add_torus_bm(bm_trim, (sx * 0.044, 0.062, 1.10), 0.014, 0.005, major_segs=10, minor_segs=6)

    objs.append(finalize_bm(col, 'Drone_Frame', bm_dm, mats['DarkMetal']))
    objs.append(finalize_bm(col, 'Drone_Trim', bm_trim, mats['Trim']))
    objs.append(finalize_bm(col, 'Drone_Glow', bm_glow, mats['CoreGlow']))
    objs.append(finalize_bm(col, 'Drone_Visor', bm_vis, mats['VisorGlow']))
    objs.append(finalize_bm(col, 'Drone_Fins_Armor', bm_fins_a, mats['Armor'],
                            bevel=0.005, bevel_segs=1, weighted_normal=True))
    objs.append(finalize_bm(col, 'Drone_Fins_Trim', bm_fins_t, mats['Trim']))

    normalize_robot(objs, target_height=1.25)
    return export_robot_glb(objs, os.path.join(OUT_DIR, 'robot-drone.glb'), 'robot-drone')


# ==============================================================================
# ROBOT 3: HEAVY SENTINEL MECH (~1.85m tall)
# Broad chamfered V-chest armor, crowned helmet with glowing visor slit,
# layered shoulder cannons/pauldrons, articulated heavy forearms, dorsal
# reactor vents, hovering plasma skirt.
# ==============================================================================
def build_robot_mech():
    _, col = reset_scene()
    mats = create_robot_materials()
    objs = []

    # 1. BROAD CHAMFERED V-CHEST ARMOR (z=0.74..1.44)
    bm_torso_a = bmesh.new()
    chest_stations = [
        # (z, y_off, rx, ry, superellipse, front_pinch)
        (0.74,  0.00, 0.19, 0.15, 3.2, 0.08),
        (0.84,  0.00, 0.22, 0.17, 3.4, 0.10),
        (0.98, -0.02, 0.30, 0.22, 3.8, 0.14),
        (1.18, -0.03, 0.39, 0.25, 4.0, 0.18),
        (1.34, -0.01, 0.36, 0.23, 3.8, 0.14),
        (1.43,  0.01, 0.22, 0.17, 3.0, 0.05),
    ]
    c_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=16, superellipse=se, front_pinch=fp)
               for z, y, rx, ry, se, fp in chest_stations]
    add_loft(bm_torso_a, c_rings, cap_start=True, cap_end=True)

    # Armored gorget collar around helmet base
    add_cylinder_bm(bm_torso_a, (0.0, 0.01, 1.38), (0.0, 0.01, 1.48), 0.21, 0.18, segs=12)
    objs.append(finalize_bm(col, 'Mech_Torso_Armor', bm_torso_a, mats['Armor'],
                            bevel=0.014, bevel_segs=1, weighted_normal=True))

    # V-Chest Trim chevrons, chest reactor frame, waist armor belt
    bm_torso_t = bmesh.new()
    for sx in (-1.0, 1.0):
        # Bold angled V-chest chevron bars
        add_box_bm(bm_torso_t, (sx * 0.18, -0.245, 1.24), (0.24, 0.045, 0.048),
                   rot_euler=(0.14, sx * 0.34, -sx * 0.24))
        # Collar crest wings
        add_box_bm(bm_torso_t, (sx * 0.16, -0.04, 1.47), (0.08, 0.16, 0.055),
                   rot_euler=(0.0, sx * 0.35, 0.0))
    # Hexagonal chest reactor bezel
    add_torus_bm(bm_torso_t, (0.0, -0.264, 1.14), 0.095, 0.020, major_segs=6, minor_segs=6,
                 rot_euler=(math.pi * 0.5, 0.0, 0.0))
    # Waist trim belt
    add_box_bm(bm_torso_t, (0.0, -0.17, 0.76), (0.40, 0.06, 0.055))
    objs.append(finalize_bm(col, 'Mech_Torso_Trim', bm_torso_t, mats['Trim'],
                            bevel=0.006, bevel_segs=1, weighted_normal=True))

    # CoreGlow chest reactor + DarkMetal abdomen ribs & dorsal reactor vents
    bm_core_d = bmesh.new()
    bm_core_g = bmesh.new()
    # Hexagonal glowing reactor core
    add_uv_sphere_bm(bm_core_g, (0.0, -0.260, 1.14), 0.078, 0.042, 0.078, u_segs=10, v_segs=6)
    # Layered abdomen frame
    add_cylinder_bm(bm_core_d, (0.0, 0.0, 0.62), (0.0, 0.0, 0.80), 0.18, 0.19, segs=12)

    # Dorsal reactor vents (twin angled thruster towers on +Y)
    bm_dorsal_a = bmesh.new()
    for sx in (-1.0, 1.0):
        # Armored vent housing
        add_box_bm(bm_dorsal_a, (sx * 0.165, 0.27, 1.18), (0.16, 0.18, 0.42),
                   rot_euler=(-0.18, sx * 0.12, 0.0))
        # Louvered dark metal exhaust slats
        for kz in range(3):
            add_box_bm(bm_core_d, (sx * 0.165, 0.355, 1.06 + kz * 0.09), (0.12, 0.04, 0.032),
                       rot_euler=(-0.35, sx * 0.12, 0.0))
        # Glowing plasma vent core
        add_box_bm(bm_core_g, (sx * 0.165, 0.34, 1.15), (0.095, 0.03, 0.24),
                   rot_euler=(-0.18, sx * 0.12, 0.0))
        # Bottom dorsal thruster nozzle
        add_cylinder_bm(bm_core_d, (sx * 0.15, 0.25, 0.96), (sx * 0.17, 0.30, 0.82), 0.062, 0.080, segs=10)
        add_torus_bm(bm_core_g, (sx * 0.168, 0.295, 0.825), 0.058, 0.014, major_segs=10, minor_segs=6,
                     rot_euler=(-0.32, 0.0, 0.0))

    objs.append(finalize_bm(col, 'Mech_Dorsal_Armor', bm_dorsal_a, mats['Armor'],
                            bevel=0.010, bevel_segs=1, weighted_normal=True))
    objs.append(finalize_bm(col, 'Mech_Core_Frame', bm_core_d, mats['DarkMetal']))
    objs.append(finalize_bm(col, 'Mech_Core_Glow', bm_core_g, mats['CoreGlow']))

    # 2. CROWNED HELMET WITH GLOWING VISOR SLIT (z=1.44..1.85)
    bm_helm_a = bmesh.new()
    bm_helm_t = bmesh.new()
    bm_helm_v = bmesh.new()

    helm_stations = [
        (1.45, -0.01, 0.125, 0.140, 3.0),
        (1.54, -0.01, 0.155, 0.172, 3.2),
        (1.64,  0.00, 0.158, 0.175, 3.0),
        (1.72,  0.01, 0.125, 0.145, 2.6),
        (1.76,  0.02, 0.065, 0.080, 2.2),
    ]
    h_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=14, superellipse=se)
               for z, y, rx, ry, se in helm_stations]
    add_loft(bm_helm_a, h_rings, cap_start=True, cap_end=True)

    # Royal Sentinel V-Crown Crest (reaches z=1.85)
    add_box_bm(bm_helm_t, (0.0, -0.14, 1.72), (0.042, 0.10, 0.12), rot_euler=(-0.22, 0.0, 0.0))
    for sx in (-1.0, 1.0):
        add_box_bm(bm_helm_t, (sx * 0.105, -0.13, 1.765), (0.18, 0.032, 0.042),
                   rot_euler=(-0.15, -sx * 0.48, sx * 0.22))
        # Cheek/temple fins
        add_box_bm(bm_helm_t, (sx * 0.165, 0.0, 1.59), (0.032, 0.14, 0.095),
                   rot_euler=(0.0, sx * 0.18, 0.0))

    # Fierce recessed glowing horizontal visor slit
    add_curved_visor_bm(bm_helm_v, (0.0, -0.01, 1.59), rx=0.161, ry=0.177,
                        z_bot=1.568, z_top=1.620, half_angle_deg=64.0,
                        thickness=0.020, u_segs=12, v_segs=2, z_curve=0.008)

    objs.append(finalize_bm(col, 'Mech_Helmet_Armor', bm_helm_a, mats['Armor'],
                            bevel=0.008, bevel_segs=1, weighted_normal=True))
    objs.append(finalize_bm(col, 'Mech_Helmet_Trim', bm_helm_t, mats['Trim'], bevel=0.005, bevel_segs=1))
    objs.append(finalize_bm(col, 'Mech_Visor', bm_helm_v, mats['VisorGlow']))

    # 3. HOVERING PLASMA SKIRT & HEAVY SENTINEL LEGS (z=0.0..0.74)
    bm_low_a = bmesh.new()
    bm_low_t = bmesh.new()
    bm_low_d = bmesh.new()
    bm_low_g = bmesh.new()

    # Flared armored hovering plasma skirt (grounded cleanly at z=0.02, legs/rim at z=0.0)
    skirt_stations = [
        (0.02, 0.0, 0.37, 0.32, 3.2),
        (0.14, 0.0, 0.34, 0.29, 3.2),
        (0.38, 0.0, 0.28, 0.24, 3.0),
        (0.64, 0.0, 0.24, 0.20, 3.0),
        (0.73, 0.0, 0.21, 0.17, 2.8),
    ]
    s_rings = [ellipse_ring(0.0, y, z, rx, ry, segs=14, superellipse=se)
               for z, y, rx, ry, se in skirt_stations]
    add_loft(bm_low_a, s_rings, cap_start=True, cap_end=True)

    # Skirt trim hem band + front armored loin plate
    add_box_bm(bm_low_t, (0.0, -0.325, 0.055), (0.42, 0.04, 0.042))
    add_box_bm(bm_low_a, (0.0, -0.27, 0.44), (0.20, 0.08, 0.38), rot_euler=(-0.18, 0.0, 0.0))
    add_box_bm(bm_low_t, (0.0, -0.31, 0.46), (0.12, 0.035, 0.28), rot_euler=(-0.18, 0.0, 0.0))

    # Twin heavy sentinel leg greaves flanking the plasma skirt (base at z=0.0)
    for sx in (-1.0, 1.0):
        greave_stations = [
            (0.00, -0.02, 0.14, 0.19, 3.2),
            (0.08, -0.02, 0.145, 0.195, 3.2),
            (0.28, -0.03, 0.125, 0.160, 3.0),
            (0.46, -0.02, 0.115, 0.135, 2.8),
        ]
        g_rings = [ellipse_ring(sx * 0.28, y, z, rx, ry, segs=10, superellipse=se)
                   for z, y, rx, ry, se in greave_stations]
        add_loft(bm_low_a, g_rings, cap_start=True, cap_end=True)
        # Knee crest trim
        add_box_bm(bm_low_t, (sx * 0.28, -0.16, 0.45), (0.11, 0.06, 0.12), rot_euler=(0.15, 0.0, 0.0))
        # Internal thruster rim
        add_torus_bm(bm_low_g, (sx * 0.28, -0.02, 0.016), 0.125, 0.016, major_segs=10, minor_segs=5)

    # Central hovering plasma ring under skirt
    add_cylinder_bm(bm_low_d, (0.0, 0.0, 0.005), (0.0, 0.0, 0.05), 0.34, 0.33, segs=12)
    add_torus_bm(bm_low_g, (0.0, 0.0, 0.020), 0.31, 0.022, major_segs=14, minor_segs=5)

    objs.append(finalize_bm(col, 'Mech_Lower_Armor', bm_low_a, mats['Armor'],
                            bevel=0.010, bevel_segs=1, weighted_normal=True))
    objs.append(finalize_bm(col, 'Mech_Lower_Trim', bm_low_t, mats['Trim'], bevel=0.005, bevel_segs=1))
    objs.append(finalize_bm(col, 'Mech_Lower_Frame', bm_low_d, mats['DarkMetal']))
    objs.append(finalize_bm(col, 'Mech_Lower_Glow', bm_low_g, mats['CoreGlow']))

    # 4. LAYERED SHOULDER PAULDRONS, SHOULDER CANNONS & HEAVY FOREARMS (mirrored X)
    bm_arm_a = bmesh.new()
    bm_arm_t = bmesh.new()
    bm_arm_d = bmesh.new()
    bm_arm_g = bmesh.new()

    # Heavy shoulder joint sphere
    add_uv_sphere_bm(bm_arm_d, (0.42, 0.0, 1.24), 0.095, 0.095, 0.095, u_segs=10, v_segs=6)

    # Layered multi-plate sentinel pauldron (inner + outer sweeping armor plates)
    add_box_bm(bm_arm_a, (0.48, 0.0, 1.32), (0.24, 0.30, 0.22), rot_euler=(0.0, 0.22, 0.0))
    add_box_bm(bm_arm_a, (0.55, 0.0, 1.24), (0.14, 0.26, 0.24), rot_euler=(0.0, 0.35, 0.0))
    # Bold pauldron trim crest
    add_box_bm(bm_arm_t, (0.50, 0.0, 1.44), (0.22, 0.28, 0.045), rot_euler=(0.0, 0.22, 0.0))

    # Shoulder-mounted twin-barrel pulse cannon
    add_box_bm(bm_arm_d, (0.37, 0.04, 1.48), (0.12, 0.20, 0.10))
    for dx in (-0.032, 0.032):
        add_cylinder_bm(bm_arm_d, (0.37 + dx, 0.0, 1.49), (0.37 + dx, -0.24, 1.49), 0.024, 0.020, segs=8)
        add_torus_bm(bm_arm_t, (0.37 + dx, -0.23, 1.49), 0.024, 0.007, major_segs=8, minor_segs=5,
                     rot_euler=(math.pi * 0.5, 0.0, 0.0))
    add_box_bm(bm_arm_g, (0.37, -0.09, 1.49), (0.09, 0.08, 0.035))

    # Upper arm actuator & heavy elbow
    add_cylinder_bm(bm_arm_d, (0.46, 0.0, 1.18), (0.50, -0.03, 0.94), 0.068, 0.060, segs=10)
    add_uv_sphere_bm(bm_arm_d, (0.505, -0.035, 0.92), 0.072, 0.072, 0.072, u_segs=8, v_segs=6)

    # Broad chamfered heavy forearm gauntlet
    forearm_rings = [
        ellipse_ring(0.505, -0.04, 0.91, 0.095, 0.105, segs=10, superellipse=3.4),
        ellipse_ring(0.495, -0.10, 0.78, 0.115, 0.125, segs=10, superellipse=3.6),
        ellipse_ring(0.475, -0.16, 0.64, 0.092, 0.102, segs=10, superellipse=3.4),
    ]
    add_loft(bm_arm_a, forearm_rings, cap_start=True, cap_end=True)
    # Forearm shield trim ridge
    add_box_bm(bm_arm_t, (0.58, -0.10, 0.77), (0.045, 0.14, 0.22), rot_euler=(0.35, 0.0, 0.0))

    # Articulated heavy sentinel fist/claws
    add_box_bm(bm_arm_d, (0.47, -0.18, 0.57), (0.10, 0.11, 0.11), rot_euler=(0.25, 0.0, 0.0))
    add_box_bm(bm_arm_t, (0.47, -0.23, 0.56), (0.105, 0.03, 0.065), rot_euler=(0.25, 0.0, 0.0))

    objs.append(finalize_bm(col, 'Mech_Arms_Armor', bm_arm_a, mats['Armor'],
                            bevel=0.009, bevel_segs=1, weighted_normal=True, mirror_x=True))
    objs.append(finalize_bm(col, 'Mech_Arms_Trim', bm_arm_t, mats['Trim'], bevel=0.005, bevel_segs=1, mirror_x=True))
    objs.append(finalize_bm(col, 'Mech_Arms_Frame', bm_arm_d, mats['DarkMetal'], mirror_x=True))
    objs.append(finalize_bm(col, 'Mech_Arms_Glow', bm_arm_g, mats['CoreGlow'], mirror_x=True))

    normalize_robot(objs, target_height=1.85)
    return export_robot_glb(objs, os.path.join(OUT_DIR, 'robot-mech.glb'), 'robot-mech')


def render_preview(out_png):
    scene, col = reset_scene()
    glb_specs = [
        (os.path.join(OUT_DIR, 'robot-worker.glb'), -1.55, (0.45, 0.72, 0.96)),
        (os.path.join(OUT_DIR, 'robot-drone.glb'),   0.00, (0.94, 0.42, 0.25)),
        (os.path.join(OUT_DIR, 'robot-mech.glb'),    1.65, (0.58, 0.32, 0.95)),
    ]
    for path, x_off, armor_tint in glb_specs:
        bpy.ops.import_scene.gltf(filepath=path)
        for o in bpy.context.selected_objects:
            if o.parent is None:
                o.location.x += x_off
            if o.type == 'MESH' and o.data.materials:
                for m in o.data.materials:
                    if m and m.name.startswith('Armor'):
                        bsdf = m.node_tree.nodes.get('Principled BSDF') if m.node_tree else None
                        if bsdf:
                            bsdf.inputs['Base Color'].default_value = (*armor_tint, 1.0)

    # Studio floor
    bpy.ops.mesh.primitive_plane_add(size=12.0, location=(0.0, 0.0, 0.0))
    floor = bpy.context.active_object
    floor.data.materials.append(make_material('StudioFloor', (0.10, 0.12, 0.16), roughness=0.55, metallic=0.1))

    # Camera
    cam_data = bpy.data.cameras.new('PreviewCam')
    cam_data.lens = 48
    cam = bpy.data.objects.new('PreviewCam', cam_data)
    col.objects.link(cam)
    scene.camera = cam
    cam.location = Vector((0.05, -6.2, 1.45))
    cam.rotation_euler = (Vector((0.05, 0.0, 0.90)) - cam.location).to_track_quat('-Z', 'Y').to_euler()

    # 3-point studio lighting
    for name, loc, energy, color, size in [
        ('Key',  (-3.2, -3.5, 4.2), 260.0, (1.0, 0.96, 0.92), 2.0),
        ('Fill', ( 3.6, -2.6, 2.2), 110.0, (0.80, 0.90, 1.0), 2.5),
        ('Rim',  ( 0.0,  3.5, 3.2), 220.0, (0.72, 0.86, 1.0), 2.0),
    ]:
        ld = bpy.data.lights.new(name, type='AREA')
        ld.energy = energy
        ld.color = color
        ld.size = size
        lo = bpy.data.objects.new(name, ld)
        col.objects.link(lo)
        lo.location = Vector(loc)
        lo.rotation_euler = (Vector((0.0, 0.0, 0.9)) - lo.location).to_track_quat('-Z', 'Y').to_euler()

    world = bpy.data.worlds.new('Studio')
    scene.world = world
    bg = world.node_tree.nodes.get('Background') if world.node_tree else None
    if bg:
        bg.inputs['Color'].default_value = (0.06, 0.08, 0.12, 1.0)
        bg.inputs['Strength'].default_value = 0.7

    engines = [e.identifier for e in bpy.types.RenderSettings.bl_rna.properties['engine'].enum_items]
    scene.render.engine = 'BLENDER_EEVEE' if 'BLENDER_EEVEE' in engines else 'CYCLES'
    scene.render.resolution_x = 1280
    scene.render.resolution_y = 640
    scene.render.filepath = out_png
    if scene.render.engine == 'CYCLES':
        scene.cycles.samples = 24
    os.makedirs(os.path.dirname(out_png), exist_ok=True)
    bpy.ops.render.render(write_still=True)
    print('RENDERED PREVIEW:', out_png)


# ==============================================================================
# MAIN
# ==============================================================================
if __name__ == '__main__':
    print('=== Building Crazy Tycoon World Robot Chassis (Blender 5.x) ===')
    results = []
    results.append(('robot-worker.glb', *build_robot_worker()))
    results.append(('robot-drone.glb',  *build_robot_drone()))
    results.append(('robot-mech.glb',   *build_robot_mech()))
    print('=== Summary ===')
    for fname, tris, kb in results:
        print(f'  {fname:20s}: {tris:5d} tris, {kb:6.1f} KB')

    if '--' in sys.argv:
        extra = sys.argv[sys.argv.index('--') + 1:]
        if len(extra) >= 2 and extra[0] == '--preview':
            render_preview(extra[1])
