# Blender 5.x procedural hard-surface Pad Tower Hero Machine generator.
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-pad-machines-blender.py
#
# Outputs (all glTF Y-up, centered at X=0, Z=0, base sitting cleanly at Y=0):
#   public/models/pad-dropper.glb    (~1.5m W x 2.4m H x 1.5m D)
#   public/models/pad-furnace.glb    (~2.2m W x 2.8m H x 2.4m D, open X tunnel y=0.25..1.35)
#   public/models/pad-upgrader.glb   (~1.8m W x 2.5m H x 2.2m D, open X tunnel y=0.25..1.45)
#   public/models/pad-collector.glb  (~1.9m W x 2.2m H x 1.9m D)
#
# Strict Three.js dynamic theme tinting material names:
#   Chassis, Metal, Accent, Emissive
#
# Coordinate convention (Blender Z-up -> glTF Y-up):
#   Blender +X -> glTF +X  (belt travel direction)
#   Blender +Y -> glTF -Z
#   Blender +Z -> glTF +Y  (height; base at Z=0 -> Y=0)

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models')
os.makedirs(OUT_DIR, exist_ok=True)


# ==============================================================================
# SCENE & MATERIAL HELPERS
# ==============================================================================
def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new('Machine')
    scene.collection.children.link(col)
    mats = {
        'Chassis': make_mat('Chassis',  (0.54, 0.59, 0.66), roughness=0.42, metallic=0.24),
        'Metal':   make_mat('Metal',    (0.74, 0.77, 0.82), roughness=0.28, metallic=0.88),
        'Accent':  make_mat('Accent',   (0.92, 0.58, 0.14), roughness=0.34, metallic=0.35),
        'Emissive': make_mat('Emissive', (0.20, 0.88, 1.00), roughness=0.18, metallic=0.05,
                             emission=(0.20, 0.88, 1.00), emission_strength=2.2),
    }
    return scene, col, mats


def make_mat(name, base_color, roughness=0.45, metallic=0.1, emission=None, emission_strength=0.0):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if emission is not None and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    return m


# ==============================================================================
# HARD-SURFACE BMESH BUILDER TOOLKIT
# ==============================================================================
class MachineBuilder:
    def __init__(self, col, mats):
        self.col = col
        self.mats = mats
        self.objs = []
        self._idx = 0

    def _finish_bm(self, bm, mat_key, bevel=0.0, bevel_segs=2, weighted_normal=True, smooth=True):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self._idx += 1
        name = f'{mat_key}_{self._idx:03d}'
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()

        obj = bpy.data.objects.new(name, mesh)
        self.col.objects.link(obj)
        obj.data.materials.append(self.mats[mat_key])

        if smooth:
            for p in obj.data.polygons:
                p.use_smooth = True

        bpy.context.view_layer.objects.active = obj
        obj.select_set(True)

        if bevel > 0.0:
            mod = obj.modifiers.new('Bevel', 'BEVEL')
            mod.width = bevel
            mod.segments = bevel_segs
            mod.limit_method = 'ANGLE'
            mod.angle_limit = math.radians(32.0)
            mod.harden_normals = False
            bpy.ops.object.modifier_apply(modifier=mod.name)

        if smooth:
            for p in obj.data.polygons:
                p.use_smooth = True

        if weighted_normal and smooth:
            try:
                wn = obj.modifiers.new('WeightedNormal', 'WEIGHTED_NORMAL')
                wn.weight = 50
                wn.keep_sharp = False
                bpy.ops.object.modifier_apply(modifier=wn.name)
            except Exception:
                pass

        obj.select_set(False)
        self.objs.append((mat_key, obj))
        return obj

    def box(self, mat_key, center, size, bevel=0.022, segs=2, rot=(0.0, 0.0, 0.0),
            taper_top=(1.0, 1.0), taper_bot=(1.0, 1.0)):
        """Beveled box, optionally tapered at top or bottom along Z."""
        bm = bmesh.new()
        sx, sy, sz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        tbx, tby = taper_bot
        ttx, tty = taper_top
        verts = [
            bm.verts.new((-sx * tbx, -sy * tby, -sz)),
            bm.verts.new(( sx * tbx, -sy * tby, -sz)),
            bm.verts.new(( sx * tbx,  sy * tby, -sz)),
            bm.verts.new((-sx * tbx,  sy * tby, -sz)),
            bm.verts.new((-sx * ttx, -sy * tty,  sz)),
            bm.verts.new(( sx * ttx, -sy * tty,  sz)),
            bm.verts.new(( sx * ttx,  sy * tty,  sz)),
            bm.verts.new((-sx * ttx,  sy * tty,  sz)),
        ]
        faces = [
            (0, 3, 2, 1),
            (4, 5, 6, 7),
            (0, 1, 5, 4),
            (1, 2, 6, 5),
            (2, 3, 7, 6),
            (3, 0, 4, 7),
        ]
        for f in faces:
            bm.faces.new([verts[i] for i in f])

        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs)

    def chamfer_plate(self, mat_key, center, size, corner=0.14, bevel=0.018, segs=2):
        """Octagonal chamfered industrial baseplate or armor block."""
        hx, hy, hz = size[0] * 0.5, size[1] * 0.5, size[2] * 0.5
        c = min(corner, hx * 0.45, hy * 0.45)
        pts = [
            (-hx + c, -hy), ( hx - c, -hy),
            ( hx, -hy + c), ( hx,  hy - c),
            ( hx - c,  hy), (-hx + c,  hy),
            (-hx,  hy - c), (-hx, -hy + c),
        ]
        return self.extrude_2d(mat_key, pts, size[2], axis='Z', center=center, bevel=bevel, segs=segs)

    def extrude_2d(self, mat_key, pts_2d, depth, axis='Y', center=(0.0, 0.0, 0.0),
                   bevel=0.02, segs=2, rot=(0.0, 0.0, 0.0)):
        """Extrude a 2D CCW polygon along X, Y, or Z centered at `center`."""
        bm = bmesh.new()
        hd = depth * 0.5
        n = len(pts_2d)

        def to_3d(u, v, w):
            if axis == 'Z':
                return Vector((u, v, w))
            elif axis == 'Y':
                return Vector((u, w, v))
            else:  # 'X'
                return Vector((w, u, v))

        bot = [bm.verts.new(to_3d(p[0], p[1], -hd)) for p in pts_2d]
        top = [bm.verts.new(to_3d(p[0], p[1],  hd)) for p in pts_2d]

        bm.faces.new(list(reversed(bot)))
        bm.faces.new(top)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((bot[i], bot[ni], top[ni], top[i]))

        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs)

    def lathe(self, mat_key, profile_rz, center=(0.0, 0.0, 0.0), segs=20,
              rot=(0.0, 0.0, 0.0), cap_bot=True, cap_top=True, bevel=0.0, bevel_segs=1):
        """Revolve a list of (radius, z) tuples around local Z."""
        bm = bmesh.new()
        rings = []
        for r, z in profile_rz:
            if r <= 1e-5:
                v = bm.verts.new((0.0, 0.0, z))
                rings.append([v])
            else:
                ring = []
                for i in range(segs):
                    a = (i / segs) * math.pi * 2.0
                    ring.append(bm.verts.new((math.cos(a) * r, math.sin(a) * r, z)))
                rings.append(ring)

        for s in range(len(rings) - 1):
            r0, r1 = rings[s], rings[s + 1]
            if len(r0) == 1 and len(r1) > 1:
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm.faces.new((r0[0], r1[ni], r1[i]))
            elif len(r0) > 1 and len(r1) == 1:
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm.faces.new((r0[i], r0[ni], r1[0]))
            elif len(r0) > 1 and len(r1) > 1:
                for i in range(segs):
                    ni = (i + 1) % segs
                    bm.faces.new((r0[i], r0[ni], r1[ni], r1[i]))

        if cap_bot and len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if cap_top and len(rings[-1]) > 1:
            bm.faces.new(rings[-1])

        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=bevel_segs)

    def cylinder(self, mat_key, center, radius, height, segs=16, rot=(0.0, 0.0, 0.0),
                 bevel=0.012, bevel_segs=1):
        hh = height * 0.5
        return self.lathe(mat_key, [(radius, -hh), (radius, hh)], center=center, segs=segs,
                          rot=rot, cap_bot=True, cap_top=True, bevel=bevel, bevel_segs=bevel_segs)

    def bolt(self, mat_key, pos, radius=0.032, height=0.028, rot=(0.0, 0.0, 0.0)):
        return self.cylinder(mat_key, pos, radius, height, segs=6, rot=rot, bevel=0.005, bevel_segs=1)

    def tube(self, mat_key, points, radius, segs=10, cap_ends=True, collars=None):
        """Sweep a circular pipe along a 3D polyline with parallel-transport frames."""
        pts = [Vector(p) for p in points]
        if len(pts) < 2:
            return None
        bm = bmesh.new()

        # Compute parallel-transport frames
        tangents = []
        for i in range(len(pts)):
            if i == 0:
                t = (pts[1] - pts[0]).normalized()
            elif i == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = ((pts[i] - pts[i - 1]).normalized() + (pts[i + 1] - pts[i]).normalized())
                t = t.normalized() if t.length > 1e-6 else (pts[i + 1] - pts[i]).normalized()
            tangents.append(t)

        # Initial normal perpendicular to tangents[0]
        ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
        n0 = tangents[0].cross(ref).normalized()
        b0 = tangents[0].cross(n0).normalized()

        frames = [(n0, b0)]
        for i in range(1, len(pts)):
            prev_t = tangents[i - 1]
            cur_t = tangents[i]
            prev_n, prev_b = frames[-1]
            axis = prev_t.cross(cur_t)
            if axis.length > 1e-6:
                ang = prev_t.angle(cur_t)
                rot_m = Matrix.Rotation(ang, 3, axis.normalized())
                cur_n = (rot_m @ prev_n).normalized()
            else:
                cur_n = prev_n.copy()
            cur_b = cur_t.cross(cur_n).normalized()
            frames.append((cur_n, cur_b))

        rings = []
        for i, p in enumerate(pts):
            n, b = frames[i]
            r = radius * (1.28 if (collars and i in collars) else 1.0)
            ring = []
            for k in range(segs):
                a = (k / segs) * math.pi * 2.0
                offset = (n * math.cos(a) + b * math.sin(a)) * r
                ring.append(bm.verts.new(p + offset))
            rings.append(ring)

        for s in range(len(rings) - 1):
            for k in range(segs):
                nk = (k + 1) % segs
                bm.faces.new((rings[s][k], rings[s][nk], rings[s + 1][nk], rings[s + 1][k]))

        if cap_ends:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])

        return self._finish_bm(bm, mat_key, bevel=0.0, weighted_normal=True)

    def merge_by_material(self, prefix):
        """Merge all parts sharing each material into 4 clean draw-call-optimal meshes."""
        grouped = {}
        for mat_key, obj in self.objs:
            grouped.setdefault(mat_key, []).append(obj)

        final_objs = []
        for mat_key in ('Chassis', 'Metal', 'Accent', 'Emissive'):
            olist = grouped.get(mat_key, [])
            if not olist:
                continue
            bpy.ops.object.select_all(action='DESELECT')
            for o in olist:
                o.select_set(True)
            bpy.context.view_layer.objects.active = olist[0]
            if len(olist) > 1:
                bpy.ops.object.join()
            merged = bpy.context.view_layer.objects.active
            merged.name = f'{prefix}_{mat_key}'
            merged.data.name = f'{prefix}_{mat_key}_Mesh'
            # Guarantee exact single material slot
            merged.data.materials.clear()
            merged.data.materials.append(self.mats[mat_key])
            merged.select_set(False)
            final_objs.append(merged)
        return final_objs


def export_machine(filename, final_objs):
    """Verify bbox, ensure Z_min = 0, export GLB, and print stats."""
    # Compute overall bounds in Blender Z-up
    min_v = Vector(( 1e9,  1e9,  1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in final_objs:
        for v in obj.data.vertices:
            w = obj.matrix_world @ v.co
            min_v.x = min(min_v.x, w.x)
            min_v.y = min(min_v.y, w.y)
            min_v.z = min(min_v.z, w.z)
            max_v.x = max(max_v.x, w.x)
            max_v.y = max(max_v.y, w.y)
            max_v.z = max(max_v.z, w.z)

    # Snap base cleanly to Z = 0 if slightly off
    if abs(min_v.z) > 1e-4:
        dz = -min_v.z
        for obj in final_objs:
            obj.location.z += dz
        bpy.ops.object.select_all(action='DESELECT')
        for obj in final_objs:
            obj.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        min_v.z += dz
        max_v.z += dz

    # Count tris & verify material names
    total_tris = 0
    mat_names = []
    for obj in final_objs:
        t = sum(len(p.vertices) - 2 for p in obj.data.polygons)
        total_tris += t
        mat_names.extend([m.name for m in obj.data.materials])

    out_path = os.path.join(OUT_DIR, filename)
    bpy.ops.object.select_all(action='SELECT')
    bpy.ops.export_scene.gltf(
        filepath=out_path,
        export_format='GLB',
        use_selection=True,
        export_yup=True,
        export_normals=True,
        export_materials='EXPORT',
    )
    size_kb = os.path.getsize(out_path) / 1024.0
    dx = max_v.x - min_v.x
    dy = max_v.y - min_v.y
    dz = max_v.z - min_v.z
    print(f'[{filename}] {total_tris:5d} tris | {size_kb:6.1f} KB | '
          f'glTF W(X)={dx:.2f}m H(Y)={dz:.2f}m D(Z)={dy:.2f}m | '
          f'baseY={min_v.z:.4f} | mats={sorted(set(mat_names))}')


# ==============================================================================
# 1. PAD DROPPER (~1.5m W x 2.4m H x 1.5m D)
#    Heavy beveled steel baseplate with bolt feet, twin arched support columns,
#    sculpted tapered industrial ore hopper with top rim flange, side pressure-
#    gauge drum & curved feed pipe, glowing plasma dispenser chute facing +X at z=0.85
# ==============================================================================
def build_pad_dropper():
    _, col, mats = reset_scene()
    b = MachineBuilder(col, mats)

    # --- Heavy beveled steel baseplate + 4 bolt feet ---
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('Metal', (sx * 0.56, sy * 0.56, 0.045), (0.34, 0.34, 0.09), bevel=0.016, segs=2)
            b.bolt('Metal', (sx * 0.62, sy * 0.62, 0.102), radius=0.032, height=0.026)

    b.chamfer_plate('Metal', (0.0, 0.0, 0.155), (1.44, 1.44, 0.13), corner=0.18, bevel=0.018, segs=2)
    b.chamfer_plate('Chassis', (0.0, 0.0, 0.35), (1.06, 1.06, 0.28), corner=0.14, bevel=0.022, segs=2)
    b.chamfer_plate('Accent', (0.0, 0.0, 0.35), (1.10, 1.10, 0.065), corner=0.15, bevel=0.010, segs=1)

    # Lower central core pedestal under hopper
    b.box('Chassis', (-0.06, 0.0, 0.78), (0.72, 0.74, 0.62), bevel=0.028, segs=2, taper_top=(0.90, 0.90))
    b.box('Metal', (-0.06, 0.0, 1.06), (0.64, 0.64, 0.12), bevel=0.016, segs=1)

    # --- Twin arched support columns (Y = +/- 0.54) ---
    # Profile in (X, Z) extruded along Y, bowing cleanly outward & supporting the hopper collar
    arch_pts = [
        (-0.46, 0.20), (-0.24, 0.20), (-0.28, 0.68), (-0.34, 1.24),
        (-0.22, 1.62), ( 0.22, 1.62), ( 0.34, 1.24), ( 0.28, 0.68),
        ( 0.24, 0.20), ( 0.46, 0.20), ( 0.50, 0.72), ( 0.48, 1.38),
        ( 0.30, 1.76), (-0.30, 1.76), (-0.48, 1.38), (-0.50, 0.72),
    ]
    for sy in (-1, 1):
        b.extrude_2d('Metal', arch_pts, 0.14, axis='Y', center=(0.0, sy * 0.54, 0.0), bevel=0.016, segs=2)
        # Outer Chassis armor cheek on each column
        b.box('Chassis', (0.0, sy * 0.61, 1.00), (0.34, 0.10, 0.66), bevel=0.018, segs=2, taper_top=(0.82, 1.0))
        # Accent shoulder clamp
        b.box('Accent', (0.0, sy * 0.60, 1.66), (0.56, 0.16, 0.11), bevel=0.014, segs=1)

    # --- Sculpted tapered industrial ore hopper with top rim flange ---
    # Hollow-topped lathed profile (radius, z) from z=1.10 to z=2.40
    hopper_prof = [
        (0.28, 1.10),
        (0.32, 1.18),
        (0.42, 1.42),
        (0.56, 1.82),
        (0.64, 2.12),
        (0.66, 2.18),
        (0.60, 2.18),
        (0.54, 1.98),
        (0.36, 1.58),
        (0.20, 1.48),
        (0.00, 1.48),
    ]
    b.lathe('Chassis', hopper_prof, center=(0.0, 0.0, 0.0), segs=20, cap_bot=True, cap_top=False)

    # Accent top rim flange & mid collar band
    flange_prof = [
        (0.62, 2.16),
        (0.73, 2.18),
        (0.74, 2.28),
        (0.71, 2.38),
        (0.62, 2.40),
        (0.58, 2.34),
        (0.59, 2.18),
    ]
    b.lathe('Accent', flange_prof, center=(0.0, 0.0, 0.0), segs=20, cap_bot=False, cap_top=False)

    # Mid reinforcement ring around hopper
    b.lathe('Metal', [(0.53, 1.72), (0.59, 1.74), (0.59, 1.82), (0.55, 1.84)],
            center=(0.0, 0.0, 0.0), segs=20, cap_bot=False, cap_top=False)

    # 6 vertical stiffening ribs around the hopper exterior
    for i in range(6):
        ang = (i / 6.0) * math.pi * 2.0 + math.pi / 6.0
        rx = math.cos(ang) * 0.50
        ry = math.sin(ang) * 0.50
        b.box('Metal', (rx, ry, 1.74), (0.07, 0.14, 0.72), bevel=0.010, segs=1,
              rot=(0.0, -0.26, ang))

    # --- Side pressure-gauge drum & curved feed pipe (-Y side) ---
    # Drum facing -Y
    b.cylinder('Metal', (-0.18, -0.64, 1.06), 0.15, 0.16, segs=16, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.012)
    b.cylinder('Accent', (-0.18, -0.71, 1.06), 0.135, 0.04, segs=16, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.008)
    b.cylinder('Emissive', (-0.18, -0.735, 1.06), 0.095, 0.015, segs=14, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.0)

    # Curved industrial feed pipe from base -> drum -> hopper
    pipe_pts = [
        (-0.46, -0.44, 0.24),
        (-0.46, -0.64, 0.36),
        (-0.44, -0.68, 0.64),
        (-0.34, -0.66, 0.92),
        (-0.22, -0.64, 1.06),
        (-0.18, -0.64, 1.28),
        (-0.24, -0.58, 1.52),
        (-0.32, -0.46, 1.66),
    ]
    b.tube('Metal', pipe_pts, radius=0.048, segs=10, collars={1, 4, 6})

    # Rear counterweight / pressure tank on -X
    b.cylinder('Metal', (-0.54, 0.0, 0.92), 0.16, 0.66, segs=16, bevel=0.018, bevel_segs=2)
    b.cylinder('Accent', (-0.54, 0.0, 0.92), 0.175, 0.09, segs=16, bevel=0.008)
    b.tube('Metal', [(-0.54, 0.0, 1.24), (-0.54, 0.0, 1.44), (-0.42, 0.0, 1.56)], radius=0.042, segs=10)

    # --- Glowing plasma dispenser chute facing +X at z ≈ 0.85 ---
    # Beveled main chute hood protruding to +X
    b.box('Chassis', (0.42, 0.0, 0.86), (0.58, 0.50, 0.44), bevel=0.026, segs=2, taper_top=(0.86, 0.88))
    # Flared nozzle collar at +X exit
    b.box('Accent', (0.69, 0.0, 0.85), (0.10, 0.54, 0.44), bevel=0.018, segs=2)
    # Side metal guide rails framing the nozzle
    for sy in (-1, 1):
        b.box('Metal', (0.48, sy * 0.27, 0.85), (0.44, 0.06, 0.30), bevel=0.010, segs=1)
    # Glowing plasma dispenser aperture + emitter strip facing +X at z = 0.85
    b.box('Emissive', (0.725, 0.0, 0.85), (0.04, 0.38, 0.28), bevel=0.010, segs=1)
    # Top status strip on chute hood
    b.box('Emissive', (0.50, 0.0, 1.085), (0.28, 0.18, 0.025), bevel=0.006, segs=1)

    final_objs = b.merge_by_material('PadDropper')
    export_machine('pad-dropper.glb', final_objs)


# ==============================================================================
# 2. PAD FURNACE (~2.2m W x 2.8m H x 2.4m D)
#    Wide industrial arch straddling belt along X (open tunnel z=0.0..1.40, |y|<=0.58),
#    sculpted ribbed crucible chamber on top with dual heat-sink chimneys,
#    curved intake/exhaust manifolds, glowing molten/energy core chamber visible
#    through the front archway.
# ==============================================================================
def build_pad_furnace():
    _, col, mats = reset_scene()
    b = MachineBuilder(col, mats)

    # --- Twin heavy base skids & bolt feet straddling the belt (|y| >= 0.60) ---
    for sy in (-1, 1):
        b.box('Metal', (0.0, sy * 0.88, 0.07), (2.14, 0.56, 0.14), bevel=0.018, segs=2)
        for sx in (-0.88, -0.30, 0.30, 0.88):
            b.bolt('Metal', (sx, sy * 1.09, 0.152), radius=0.030, height=0.024)

        # Heavy side piers rising to z = 1.48 (inner face at |y| = 0.62, leaving 1.24m clear belt tunnel!)
        b.box('Chassis', (0.0, sy * 0.88, 0.82), (1.92, 0.50, 1.38), bevel=0.032, segs=2)
        # Outer armored buttresses
        for sx in (-0.64, 0.64):
            b.box('Metal', (sx, sy * 1.12, 0.64), (0.34, 0.14, 0.98), bevel=0.018, segs=2, taper_top=(0.85, 0.65))
        # Accent trim band along pier flanks
        b.box('Accent', (0.0, sy * 1.14, 1.18), (1.84, 0.06, 0.12), bevel=0.010, segs=1)

        # Recessed glowing molten heating coils on inner tunnel walls (|y| = 0.625)
        b.box('Emissive', (0.0, sy * 0.625, 0.84), (1.36, 0.03, 0.56), bevel=0.008, segs=1)
        # Protective vertical metal grate bars over inner coils
        for gx in (-0.48, -0.16, 0.16, 0.48):
            b.box('Metal', (gx, sy * 0.605, 0.84), (0.055, 0.035, 0.62), bevel=0.008, segs=1)

    # --- Wide industrial arch vault spanning overhead (z = 1.40..1.80) ---
    # Profile in (Y, Z) extruded along X (length 2.04m)
    arch_yz = [
        (-1.14, 1.40), (-0.60, 1.40), (-0.58, 1.44), ( 0.58, 1.44),
        ( 0.60, 1.40), ( 1.14, 1.40), ( 1.14, 1.66), ( 0.96, 1.82),
        (-0.96, 1.82), (-1.14, 1.66),
    ]
    b.extrude_2d('Chassis', arch_yz, 2.04, axis='X', center=(0.0, 0.0, 0.0), bevel=0.026, segs=2)

    # Front & back arch accent collars framing the tunnel portal
    for sx in (-1, 1):
        b.box('Accent', (sx * 1.03, 0.0, 1.62), (0.09, 2.26, 0.18), bevel=0.014, segs=1)

    # Glowing molten radiant ceiling inside tunnel (z = 1.43)
    b.box('Emissive', (0.0, 0.0, 1.435), (1.48, 0.94, 0.03), bevel=0.006, segs=1)

    # --- Sculpted ribbed crucible chamber on top (z = 1.76..2.42) ---
    crucible_yz = [
        (-0.84, 1.78), ( 0.84, 1.78), ( 0.92, 1.98), ( 0.78, 2.34),
        ( 0.50, 2.44), (-0.50, 2.44), (-0.78, 2.34), (-0.92, 1.98),
    ]
    b.extrude_2d('Chassis', crucible_yz, 1.68, axis='X', center=(0.0, 0.0, 0.0), bevel=0.030, segs=2)

    # 5 heavy sculpted armor ribs wrapping over the crucible chamber
    for rx in (-0.68, -0.34, 0.0, 0.34, 0.68):
        rib_yz = [
            (-0.88, 1.80), ( 0.88, 1.80), ( 0.97, 2.00), ( 0.82, 2.38),
            ( 0.52, 2.49), (-0.52, 2.49), (-0.82, 2.38), (-0.97, 2.00),
        ]
        mat_k = 'Accent' if abs(rx) > 0.5 else 'Metal'
        b.extrude_2d(mat_k, rib_yz, 0.095, axis='X', center=(rx, 0.0, 0.0), bevel=0.012, segs=1)

    # Glowing molten/energy core chamber viewports on both -X (front) and +X (back) archway faces!
    for sx in (-1, 1):
        # Beveled viewport frame
        b.box('Metal', (sx * 0.85, 0.0, 2.06), (0.10, 1.06, 0.40), bevel=0.018, segs=2)
        # Glowing molten core window
        b.box('Emissive', (sx * 0.895, 0.0, 2.06), (0.04, 0.88, 0.26), bevel=0.008, segs=1)
        # Horizontal armored visor bars across molten viewport
        for vz in (2.00, 2.12):
            b.box('Metal', (sx * 0.92, 0.0, vz), (0.03, 0.92, 0.032), bevel=0.005, segs=1)

    # --- Dual heat-sink chimneys rising to z = 2.80 ---
    for sy in (-1, 1):
        cx, cy = -0.18, sy * 0.50
        chimney_prof = [
            (0.22, 2.34),
            (0.20, 2.44),
            (0.18, 2.74),
            (0.21, 2.76),
            (0.21, 2.80),
            (0.14, 2.80),
            (0.12, 2.66),
            (0.00, 2.66),
        ]
        b.lathe('Metal', chimney_prof, center=(cx, cy, 0.0), segs=16, cap_bot=False, cap_top=False)
        # Heat-sink cooling fins
        for fz in (2.46, 2.55, 2.64):
            b.cylinder('Accent', (cx, cy, fz), 0.235, 0.028, segs=16, bevel=0.006)
        # Glowing inner furnace exhaust core
        b.cylinder('Emissive', (cx, cy, 2.71), 0.115, 0.04, segs=12, bevel=0.0)

    # --- Curved intake/exhaust manifolds (4 pipes sweeping from piers into crucible) ---
    for sy in (-1, 1):
        for sx in (-1, 1):
            pts = [
                (sx * 0.46, sy * 1.04, 0.52),
                (sx * 0.46, sy * 1.13, 0.64),
                (sx * 0.46, sy * 1.13, 1.72),
                (sx * 0.46, sy * 1.00, 1.96),
                (sx * 0.46, sy * 0.84, 2.02),
            ]
            b.tube('Metal', pts, radius=0.064, segs=10, collars={1, 2, 3})

    final_objs = b.merge_by_material('PadFurnace')
    export_machine('pad-furnace.glb', final_objs)


# ==============================================================================
# 3. PAD UPGRADER (~1.8m W x 2.5m H x 2.2m D)
#    Sleek futuristic twin-pylon scanner arch straddling belt along X (open
#    tunnel z=0.0..1.48, |y|<=0.58), beveled curved upper bridge, 3 stacked
#    glowing induction coils/rings, side capacitor cylinders with braided conduits.
# ==============================================================================
def build_pad_upgrader():
    _, col, mats = reset_scene()
    b = MachineBuilder(col, mats)

    # --- Twin chamfered base feet (|y| >= 0.60) ---
    for sy in (-1, 1):
        b.chamfer_plate('Metal', (0.0, sy * 0.84, 0.06), (1.66, 0.48, 0.12), corner=0.10, bevel=0.016, segs=2)
        for sx in (-0.64, 0.64):
            b.bolt('Metal', (sx, sy * 0.98, 0.132), radius=0.026, height=0.022)

    # --- Sleek futuristic twin-pylon scanner arch + beveled curved upper bridge ---
    # Two sleek sculptural arch ribs at x = +/- 0.56 with an open central bay so the
    # 3 stacked glowing induction coils are dramatically visible from BOTH front & side!
    pylon_yz = [
        (-1.02, 0.12), (-0.60, 0.12), (-0.60, 1.46), (-0.48, 1.70),
        (-0.24, 1.84), ( 0.24, 1.84), ( 0.48, 1.70), ( 0.60, 1.46),
        ( 0.60, 0.12), ( 1.02, 0.12), ( 1.04, 0.72), ( 0.94, 1.58),
        ( 0.72, 2.14), ( 0.36, 2.38), (-0.36, 2.38), (-0.72, 2.14),
        (-0.94, 1.58), (-1.04, 0.72),
    ]
    for sx in (-0.58, 0.58):
        b.extrude_2d('Chassis', pylon_yz, 0.36, axis='X', center=(sx, 0.0, 0.0), bevel=0.028, segs=2)

    # Curved upper bridge spine connecting the twin arches (z = 1.92..2.38)
    bridge_yz = [
        (-0.74, 1.92), ( 0.74, 1.92), ( 0.68, 2.18), ( 0.36, 2.38),
        (-0.36, 2.38), (-0.68, 2.18),
    ]
    b.extrude_2d('Chassis', bridge_yz, 1.44, axis='X', center=(0.0, 0.0, 0.0), bevel=0.026, segs=2)

    # Lower structural sill tie-beams on each side pier
    for sy in (-1, 1):
        b.box('Metal', (0.0, sy * 0.84, 0.24), (1.34, 0.34, 0.20), bevel=0.016, segs=1)

    # Sleek upper crest / harmonic fin housing peaking at z = 2.50
    b.box('Metal', (0.0, 0.0, 2.41), (1.64, 0.46, 0.14), bevel=0.022, segs=2, taper_top=(0.86, 0.72))
    b.box('Emissive', (0.0, 0.0, 2.485), (1.36, 0.16, 0.03), bevel=0.006, segs=1)

    # Accent aerodynamic trim fins along front & back edges of pylons
    for sx in (-0.77, 0.77):
        for sy in (-1, 1):
            b.box('Accent', (sx, sy * 0.82, 0.98), (0.07, 0.34, 1.24),
                  bevel=0.014, segs=1, rot=(sy * 0.08, 0.0, 0.0))

    # --- 3 stacked glowing induction coils/rings along X ---
    # Each horseshoe arch curves smoothly around the open belt tunnel (|y|=0.61, z=0.40..1.72)
    for cx in (-0.32, 0.0, 0.32):
        # Inner glowing Emissive plasma coil
        coil_pts = []
        coil_pts.append((cx, -0.61, 0.36))
        coil_pts.append((cx, -0.61, 1.36))
        for i in range(9):
            a = math.pi - (i / 8.0) * math.pi
            y = math.cos(a) * 0.61
            z = 1.36 + math.sin(a) * 0.36
            coil_pts.append((cx, y, z))
        coil_pts.append((cx, 0.61, 1.36))
        coil_pts.append((cx, 0.61, 0.36))
        b.tube('Emissive', coil_pts, radius=0.048, segs=8)

        # Outer Accent magnetic yoke ring framing each coil (visible from side too!)
        yoke_pts = []
        yoke_pts.append((cx, -0.74, 0.42))
        yoke_pts.append((cx, -0.74, 1.38))
        for i in range(9):
            a = math.pi - (i / 8.0) * math.pi
            y = math.cos(a) * 0.74
            z = 1.38 + math.sin(a) * 0.48
            yoke_pts.append((cx, y, z))
        yoke_pts.append((cx, 0.74, 1.38))
        yoke_pts.append((cx, 0.74, 0.42))
        b.tube('Accent', yoke_pts, radius=0.052, segs=8, collars={1, 5, 11})

    # --- Side capacitor cylinders with braided conduits (Y = +/- 0.98) ---
    for sy in (-1, 1):
        for sx in (-0.54, 0.54):
            # Main capacitor cylinder mounted on outer pylon flanks
            b.cylinder('Chassis', (sx, sy * 0.98, 0.76), 0.125, 0.74, segs=12, bevel=0.014, bevel_segs=1)
            b.cylinder('Metal', (sx, sy * 0.98, 0.37), 0.140, 0.10, segs=12, bevel=0.012, bevel_segs=1)
            b.cylinder('Metal', (sx, sy * 0.98, 1.15), 0.140, 0.10, segs=12, bevel=0.012, bevel_segs=1)
            b.cylinder('Accent', (sx, sy * 0.98, 0.76), 0.138, 0.08, segs=12, bevel=0.008, bevel_segs=1)
            b.box('Emissive', (sx, sy * 1.10, 0.76), (0.045, 0.025, 0.50), bevel=0.006, segs=1)

            # Curved braided conduit from capacitor top into upper bridge
            cond_pts = [
                (sx, sy * 0.98, 1.20),
                (sx, sy * 1.00, 1.46),
                (sx * 0.94, sy * 0.92, 1.74),
                (sx * 0.84, sy * 0.76, 1.98),
                (sx * 0.70, sy * 0.56, 2.12),
            ]
            b.tube('Metal', cond_pts, radius=0.036, segs=8, collars={1, 2, 3})

    final_objs = b.merge_by_material('PadUpgrader')
    export_machine('pad-upgrader.glb', final_objs)


# ==============================================================================
# 4. PAD COLLECTOR (~1.9m W x 2.2m H x 1.9m D)
#    Sculpted heavy armored vault housing with tapered intake funnel on -X,
#    overhead laser-scanner hood with status beacon, twin armored storage
#    canisters on the back (+X), glowing telemetry screen.
# ==============================================================================
def build_pad_collector():
    _, col, mats = reset_scene()
    b = MachineBuilder(col, mats)

    # --- Heavy beveled steel baseplate + 4 corner bolt feet ---
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('Metal', (sx * 0.72, sy * 0.72, 0.045), (0.36, 0.36, 0.09), bevel=0.016, segs=2)
            b.bolt('Metal', (sx * 0.80, sy * 0.80, 0.102), radius=0.032, height=0.026)

    b.chamfer_plate('Metal', (0.0, 0.0, 0.145), (1.82, 1.82, 0.12), corner=0.18, bevel=0.018, segs=2)

    # --- Sculpted heavy armored vault housing ---
    b.box('Chassis', (0.08, 0.0, 1.04), (1.12, 1.54, 1.68), bevel=0.042, segs=2, taper_top=(0.90, 0.90))
    # Armored crown roof cap
    b.chamfer_plate('Metal', (0.08, 0.0, 1.93), (0.98, 1.36, 0.12), corner=0.16, bevel=0.020, segs=2)
    # Horizontal Accent armor beltline
    b.box('Accent', (0.08, 0.0, 0.62), (1.16, 1.58, 0.10), bevel=0.014, segs=1)
    # Heavy vertical Metal corner bumpers
    for sx in (-0.42, 0.58):
        for sy in (-0.72, 0.72):
            b.box('Metal', (sx, sy, 1.04), (0.14, 0.14, 1.62), bevel=0.018, segs=1)

    # --- Tapered intake funnel on -X (centered at z ≈ 0.74 for conveyor intake) ---
    # Outer tapered housing (oriented along X using rot Y = -pi/2)
    b.box('Chassis', (-0.64, 0.0, 0.74), (0.48, 0.92, 0.76), bevel=0.026, segs=2)
    # Flared Accent intake collar facing -X
    b.box('Accent', (-0.88, 0.0, 0.74), (0.12, 1.02, 0.84), bevel=0.020, segs=2)
    # Inner Metal throat liner
    b.box('Metal', (-0.91, 0.0, 0.74), (0.08, 0.82, 0.64), bevel=0.012, segs=1)
    # Glowing Emissive intake energy field / stamp portal
    b.box('Emissive', (-0.935, 0.0, 0.74), (0.03, 0.70, 0.52), bevel=0.008, segs=1)

    # --- Overhead laser-scanner hood with status beacon ---
    # Cantilevered beveled hood over the -X intake
    hood_xz = [
        (-0.42, 1.36), (-0.92, 1.36), (-0.94, 1.50),
        (-0.82, 1.72), (-0.42, 1.78),
    ]
    b.extrude_2d('Chassis', hood_xz, 1.06, axis='Y', center=(0.0, 0.0, 0.0), bevel=0.022, segs=2)
    # Metal side bracket plates on hood
    for sy in (-1, 1):
        b.box('Metal', (-0.66, sy * 0.54, 1.54), (0.46, 0.06, 0.30), bevel=0.010, segs=1)
    # Downward-facing laser scanner bar
    b.box('Emissive', (-0.72, 0.0, 1.355), (0.14, 0.78, 0.035), bevel=0.008, segs=1)

    # Top status beacon on vault crown (z = 1.98..2.20)
    b.cylinder('Metal', (-0.16, 0.0, 2.02), 0.16, 0.08, segs=16, bevel=0.010)
    beacon_prof = [
        (0.115, 2.05),
        (0.115, 2.13),
        (0.095, 2.18),
        (0.050, 2.20),
        (0.000, 2.205),
    ]
    b.lathe('Emissive', beacon_prof, center=(-0.16, 0.0, 0.0), segs=16, cap_bot=False, cap_top=False)
    b.cylinder('Accent', (-0.16, 0.0, 2.10), 0.135, 0.025, segs=16, bevel=0.004)

    # --- Twin armored storage canisters on the back (+X) ---
    for sy in (-1, 1):
        cx, cy = 0.72, sy * 0.40
        # Main canister cylinder
        b.cylinder('Chassis', (cx, cy, 0.94), 0.21, 1.18, segs=16, bevel=0.018, bevel_segs=2)
        # Domed Metal end-caps
        b.cylinder('Metal', (cx, cy, 0.32), 0.225, 0.14, segs=16, bevel=0.018, bevel_segs=2)
        b.cylinder('Metal', (cx, cy, 1.56), 0.225, 0.14, segs=16, bevel=0.018, bevel_segs=2)
        # Accent clamping straps
        for sz in (0.64, 1.24):
            b.cylinder('Accent', (cx, cy, sz), 0.228, 0.065, segs=16, bevel=0.008)
        # Glowing level indicator slit on rear (+X)
        b.box('Emissive', (cx + 0.205, cy, 0.94), (0.025, 0.05, 0.82), bevel=0.005, segs=1)
        # Curved transfer pipe from canister top into vault roof
        pipe_pts = [
            (cx, cy, 1.62),
            (cx, cy, 1.82),
            (cx - 0.16, cy, 1.90),
            (0.36, cy, 1.90),
            (0.36, cy, 1.82),
        ]
        b.tube('Metal', pipe_pts, radius=0.044, segs=10, collars={1, 3})

    # --- Glowing telemetry screens on +/-Y sides ---
    for sy in (-1, 1):
        # Beveled Metal bezel frame
        b.box('Metal', (0.06, sy * 0.75, 1.28), (0.68, 0.09, 0.46), bevel=0.016, segs=2)
        # Accent top visor brow
        b.box('Accent', (0.06, sy * 0.79, 1.50), (0.72, 0.10, 0.05), bevel=0.008, segs=1)
        # Glowing Emissive telemetry screen
        b.box('Emissive', (0.06, sy * 0.785, 1.28), (0.56, 0.03, 0.34), bevel=0.006, segs=1)

    final_objs = b.merge_by_material('PadCollector')
    export_machine('pad-collector.glb', final_objs)


if __name__ == '__main__':
    print('=== Building 4 Pad Tower Hero Machines (Blender 5.x) ===')
    build_pad_dropper()
    build_pad_furnace()
    build_pad_upgrader()
    build_pad_collector()
    print('=== DONE ===')
