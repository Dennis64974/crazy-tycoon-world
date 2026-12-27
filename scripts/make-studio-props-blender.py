# Blender 5.x procedural Studio Props generator for Crazy Tycoon World.
# Replaces Poly Haven, Kenney Factory/Dungeon/Survival, KayKit Dungeon/Resources/Tools,
# and Quaternius SciFi props with cohesive, clean beveled PBR studio-render .glb models.
#
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-studio-props-blender.py
#
# Outputs: 43 self-contained .glb files in public/models/studio/
# All glTF Y-up, centered at X=0, Z=0, base sitting cleanly at Y=0.
# Zero external textures; clean Principled BSDF studio PBR materials.

import math
import os
import random
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'studio')
os.makedirs(OUT_DIR, exist_ok=True)


# ==============================================================================
# COHESIVE STUDIO PBR PALETTE
# ==============================================================================
PALETTE = {
    # Woods
    'WoodWarm':    ((0.55, 0.34, 0.17), 0.58, 0.02, None, 0.0),
    'WoodLight':   ((0.74, 0.55, 0.32), 0.54, 0.02, None, 0.0),
    'WoodDark':    ((0.30, 0.18, 0.09), 0.62, 0.02, None, 0.0),
    'WoodChar':    ((0.14, 0.10, 0.08), 0.78, 0.02, None, 0.0),
    # Metals
    'Steel':       ((0.72, 0.76, 0.81), 0.28, 0.88, None, 0.0),
    'SteelMid':    ((0.46, 0.51, 0.58), 0.36, 0.72, None, 0.0),
    'IronDark':    ((0.20, 0.22, 0.26), 0.42, 0.82, None, 0.0),
    'Gunmetal':    ((0.28, 0.31, 0.36), 0.34, 0.84, None, 0.0),
    'Brass':       ((0.84, 0.65, 0.24), 0.26, 0.90, None, 0.0),
    'Gold':        ((0.96, 0.76, 0.18), 0.20, 0.95, None, 0.0),
    'Silver':      ((0.86, 0.89, 0.94), 0.18, 0.95, None, 0.0),
    'Copper':      ((0.82, 0.42, 0.22), 0.26, 0.90, None, 0.0),
    'Verdigris':   ((0.28, 0.64, 0.54), 0.52, 0.20, None, 0.0),
    # Painted / Industrial / Plastics
    'Red':         ((0.82, 0.14, 0.12), 0.36, 0.22, None, 0.0),
    'RedMatte':    ((0.74, 0.18, 0.16), 0.58, 0.05, None, 0.0),
    'Orange':      ((0.92, 0.44, 0.10), 0.36, 0.18, None, 0.0),
    'Yellow':      ((0.94, 0.74, 0.12), 0.36, 0.15, None, 0.0),
    'BluePlastic': ((0.16, 0.44, 0.82), 0.38, 0.06, None, 0.0),
    'Teal':        ((0.14, 0.52, 0.58), 0.36, 0.28, None, 0.0),
    'Green':       ((0.18, 0.58, 0.30), 0.42, 0.15, None, 0.0),
    'White':       ((0.88, 0.90, 0.92), 0.38, 0.10, None, 0.0),
    'Cream':       ((0.86, 0.82, 0.72), 0.48, 0.06, None, 0.0),
    'Rubber':      ((0.12, 0.13, 0.15), 0.78, 0.04, None, 0.0),
    # Fabrics / Earth / Masonry
    'Canvas':      ((0.76, 0.67, 0.48), 0.76, 0.00, None, 0.0),
    'CanvasDark':  ((0.46, 0.42, 0.30), 0.80, 0.00, None, 0.0),
    'ClothBlue':   ((0.20, 0.38, 0.72), 0.74, 0.00, None, 0.0),
    'ClothRed':    ((0.72, 0.18, 0.22), 0.74, 0.00, None, 0.0),
    'ClothGold':   ((0.84, 0.66, 0.24), 0.74, 0.00, None, 0.0),
    'Stone':       ((0.46, 0.48, 0.51), 0.76, 0.04, None, 0.0),
    'StoneDark':   ((0.28, 0.30, 0.34), 0.80, 0.06, None, 0.0),
    'Brick':       ((0.68, 0.28, 0.18), 0.72, 0.02, None, 0.0),
    'BrickWarm':   ((0.76, 0.36, 0.22), 0.70, 0.02, None, 0.0),
    # Emissives
    'GlowCyan':    ((0.18, 0.88, 1.00), 0.16, 0.05, (0.18, 0.88, 1.00), 2.4),
    'GlowAmber':   ((1.00, 0.72, 0.22), 0.18, 0.04, (1.00, 0.68, 0.18), 2.8),
    'GlowFlame':   ((1.00, 0.42, 0.08), 0.22, 0.02, (1.00, 0.38, 0.06), 3.0),
    'GlowCore':    ((1.00, 0.92, 0.55), 0.14, 0.02, (1.00, 0.88, 0.45), 3.6),
    'GlowGreen':   ((0.22, 0.94, 0.44), 0.18, 0.04, (0.22, 0.94, 0.44), 2.2),
}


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


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new('Prop')
    scene.collection.children.link(col)
    mats = {}
    return scene, col, mats


# ==============================================================================
# PROCEDURAL STUDIO PROP BUILDER
# ==============================================================================
class PropBuilder:
    def __init__(self, col, mats):
        self.col = col
        self.mats = mats
        self.objs = []
        self._idx = 0

    def _get_mat(self, mat_key):
        if mat_key not in self.mats:
            color, rough, metal, em, em_str = PALETTE[mat_key]
            self.mats[mat_key] = make_mat(mat_key, color, rough, metal, em, em_str)
        return self.mats[mat_key]

    def _finish_bm(self, bm, mat_key, bevel=0.0, bevel_segs=1, weighted_normal=True, smooth=True):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        self._idx += 1
        name = f'{mat_key}_{self._idx:03d}'
        mesh = bpy.data.meshes.new(name)
        bm.to_mesh(mesh)
        bm.free()

        obj = bpy.data.objects.new(name, mesh)
        self.col.objects.link(obj)
        obj.data.materials.append(self._get_mat(mat_key))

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

    def box(self, mat_key, center, size, bevel=0.012, segs=1, rot=(0.0, 0.0, 0.0),
            taper_top=(1.0, 1.0), taper_bot=(1.0, 1.0)):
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

    def chamfer_plate(self, mat_key, center, size, corner=0.06, bevel=0.010, segs=1):
        hx, hy = size[0] * 0.5, size[1] * 0.5
        c = min(corner, hx * 0.45, hy * 0.45)
        pts = [
            (-hx + c, -hy), ( hx - c, -hy),
            ( hx, -hy + c), ( hx,  hy - c),
            ( hx - c,  hy), (-hx + c,  hy),
            (-hx,  hy - c), (-hx, -hy + c),
        ]
        return self.extrude_2d(mat_key, pts, size[2], axis='Z', center=center, bevel=bevel, segs=segs)

    def extrude_2d(self, mat_key, pts_2d, depth, axis='Z', center=(0.0, 0.0, 0.0),
                   rot=(0.0, 0.0, 0.0), bevel=0.010, segs=1):
        bm = bmesh.new()
        hd = depth * 0.5
        v_a, v_b = [], []
        for u, v in pts_2d:
            if axis == 'Z':
                v_a.append(bm.verts.new((u, v, -hd)))
                v_b.append(bm.verts.new((u, v,  hd)))
            elif axis == 'Y':
                v_a.append(bm.verts.new((u, -hd, v)))
                v_b.append(bm.verts.new((u,  hd, v)))
            else:
                v_a.append(bm.verts.new((-hd, u, v)))
                v_b.append(bm.verts.new(( hd, u, v)))

        bm.faces.new(list(reversed(v_a)))
        bm.faces.new(v_b)
        n = len(pts_2d)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((v_a[i], v_a[ni], v_b[ni], v_b[i]))

        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs)

    def cylinder(self, mat_key, center, radius, depth, radius_top=None, segs=14,
                 axis='Z', rot=(0.0, 0.0, 0.0), bevel=0.008, bevel_segs=1):
        bm = bmesh.new()
        rt = radius if radius_top is None else radius_top
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius, radius2=rt, depth=depth
        )
        axis_rot = Matrix.Identity(4)
        if axis == 'X':
            axis_rot = Matrix.Rotation(math.pi * 0.5, 4, 'Y')
        elif axis == 'Y':
            axis_rot = Matrix.Rotation(math.pi * 0.5, 4, 'X')
        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ axis_rot
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=bevel_segs)

    def lathe(self, mat_key, profile_rz, center=(0.0, 0.0, 0.0), segs=16,
              rot=(0.0, 0.0, 0.0), cap_bot=True, cap_top=True, bevel=0.0):
        bm = bmesh.new()
        rings = []
        for r, z in profile_rz:
            if r <= 1e-5:
                v = bm.verts.new((0.0, 0.0, z))
                rings.append([v])
            else:
                ring = []
                for k in range(segs):
                    a = (k / segs) * math.pi * 2.0
                    ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
                rings.append(ring)

        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            if len(r0) == 1 and len(r1) > 1:
                for k in range(segs):
                    nk = (k + 1) % segs
                    bm.faces.new((r0[0], r1[nk], r1[k]))
            elif len(r0) > 1 and len(r1) == 1:
                for k in range(segs):
                    nk = (k + 1) % segs
                    bm.faces.new((r0[k], r0[nk], r1[0]))
            elif len(r0) > 1 and len(r1) > 1:
                for k in range(segs):
                    nk = (k + 1) % segs
                    bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))

        if cap_bot and len(rings[0]) > 1:
            bm.faces.new(list(reversed(rings[0])))
        if cap_top and len(rings[-1]) > 1:
            bm.faces.new(rings[-1])

        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, weighted_normal=True)

    def tube(self, mat_key, points, radius, segs=10, collars=None, cap_ends=True):
        bm = bmesh.new()
        pts = [Vector(p) for p in points]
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

        ref = Vector((0, 0, 1)) if abs(tangents[0].z) < 0.9 else Vector((1, 0, 0))
        n0 = tangents[0].cross(ref).normalized()
        b0 = tangents[0].cross(n0).normalized()

        frames = [(n0, b0)]
        for i in range(1, len(pts)):
            prev_t = tangents[i - 1]
            cur_t = tangents[i]
            prev_n, _ = frames[-1]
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

    def sphere(self, mat_key, center, radius, scale=(1.0, 1.0, 1.0), segs=12, rings=8, rot=(0.0, 0.0, 0.0)):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=segs, v_segments=rings, radius=radius)
        sm = Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4() @ sm
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=0.0, weighted_normal=True)

    def rock(self, mat_key, center, scale=(0.4, 0.35, 0.3), seed=1, subdiv=2, jagged=0.22,
             flat_bottom=True, rot=(0.0, 0.0, 0.0), smooth=False):
        rng = random.Random(seed)
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdiv, radius=1.0)
        for v in bm.verts:
            p = v.co
            n = 1.0 + jagged * (
                math.sin(p.x * 3.1 + seed) * math.cos(p.y * 2.7 - seed)
                + 0.6 * math.sin(p.z * 3.7 + p.x * 1.9 + seed * 2)
                + rng.uniform(-0.35, 0.35)
            )
            v.co = Vector((p.x * scale[0] * n, p.y * scale[1] * n, p.z * scale[2] * n))
            if flat_bottom and v.co.z < -scale[2] * 0.45:
                v.co.z = -scale[2] * 0.45 + (v.co.z + scale[2] * 0.45) * 0.15
        mat_xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=mat_xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=0.0, weighted_normal=smooth, smooth=smooth)

    def merge_by_material(self, prefix):
        grouped = {}
        for mat_key, obj in self.objs:
            grouped.setdefault(mat_key, []).append(obj)

        final_objs = []
        for mat_key, olist in grouped.items():
            bpy.ops.object.select_all(action='DESELECT')
            for o in olist:
                o.select_set(True)
            bpy.context.view_layer.objects.active = olist[0]
            if len(olist) > 1:
                bpy.ops.object.join()
            merged = bpy.context.view_layer.objects.active
            merged.name = f'{prefix}_{mat_key}'
            merged.data.name = f'{prefix}_{mat_key}_Mesh'
            merged.data.materials.clear()
            merged.data.materials.append(self.mats[mat_key])
            merged.select_set(False)
            final_objs.append(merged)
        return final_objs


def export_prop(filename, final_objs, center_xy=True):
    """Center X/Y to 0, snap base cleanly to Z=0 (glTF Y=0), export GLB, and log stats."""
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

    dx_shift = -0.5 * (min_v.x + max_v.x) if center_xy else 0.0
    dy_shift = -0.5 * (min_v.y + max_v.y) if center_xy else 0.0
    dz_shift = -min_v.z

    if abs(dx_shift) > 1e-4 or abs(dy_shift) > 1e-4 or abs(dz_shift) > 1e-4:
        for obj in final_objs:
            obj.location.x += dx_shift
            obj.location.y += dy_shift
            obj.location.z += dz_shift
        bpy.ops.object.select_all(action='DESELECT')
        for obj in final_objs:
            obj.select_set(True)
        bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
        min_v += Vector((dx_shift, dy_shift, dz_shift))
        max_v += Vector((dx_shift, dy_shift, dz_shift))

    total_tris = sum(sum(len(p.vertices) - 2 for p in obj.data.polygons) for obj in final_objs)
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
    sx = max_v.x - min_v.x
    sy = max_v.y - min_v.y
    sz = max_v.z - min_v.z
    print(f'[{filename:20s}] {total_tris:5d} tris | {size_kb:5.1f} KB | '
          f'W={sx:.2f} H={sz:.2f} D={sy:.2f} | baseY={min_v.z:.4f}')
    return size_kb


# ==============================================================================
# GROUP 1: CRATES, BARRELS & CHESTS (8)
# ==============================================================================

def build_crate_wood():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    s = 0.70
    # Inner plank core
    b.box('WoodLight', (0, 0, s * 0.5), (s - 0.08, s - 0.08, s - 0.08), bevel=0.008)
    # 12 outer frame rails
    t = 0.075
    h = s * 0.5 - t * 0.5
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('WoodWarm', (sx * h, sy * h, s * 0.5), (t, t, s), bevel=0.008)
    for sz in (t * 0.5, s - t * 0.5):
        for sy in (-1, 1):
            b.box('WoodWarm', (0, sy * h, sz), (s - t * 1.6, t, t), bevel=0.008)
        for sx in (-1, 1):
            b.box('WoodWarm', (sx * h, 0, sz), (t, s - t * 1.6, t), bevel=0.008)
    # Diagonal cross braces on 4 vertical sides
    diag_len = math.hypot(s - 2 * t, s - 2 * t)
    for sy in (-1, 1):
        b.box('WoodWarm', (0, sy * (s * 0.5 - 0.032), s * 0.5), (diag_len, 0.04, 0.065),
              bevel=0.006, rot=(0, math.pi * 0.25 * sy, 0))
    for sx in (-1, 1):
        b.box('WoodWarm', (sx * (s * 0.5 - 0.032), 0, s * 0.5), (0.04, diag_len, 0.065),
              bevel=0.006, rot=(math.pi * 0.25 * sx, 0, 0))
    # Iron corner brackets
    for sx in (-1, 1):
        for sy in (-1, 1):
            for sz in (0.045, s - 0.045):
                b.box('IronDark', (sx * (s * 0.5 - 0.03), sy * (s * 0.5 - 0.03), sz),
                      (0.082, 0.082, 0.082), bevel=0.006)
    export_prop('crate-wood.glb', b.merge_by_material('CrateWood'))


def build_crate_metal():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 0.78, 0.68, 0.64
    # Main steel body
    b.chamfer_plate('SteelMid', (0, 0, h * 0.46), (w, d, h * 0.84), corner=0.04, bevel=0.012)
    # Lid
    b.chamfer_plate('Steel', (0, 0, h - 0.05), (w + 0.03, d + 0.03, 0.10), corner=0.045, bevel=0.012)
    # Yellow hazard band
    b.box('Yellow', (0, 0, h * 0.68), (w + 0.015, d + 0.015, 0.06), bevel=0.006)
    # Ribbed vertical stiffeners
    for ix in (-0.22, 0.0, 0.22):
        for sy in (-1, 1):
            b.box('IronDark', (ix, sy * (d * 0.5 + 0.008), h * 0.36), (0.045, 0.025, h * 0.52), bevel=0.005)
    # Corner bumpers
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('IronDark', (sx * (w * 0.5 - 0.02), sy * (d * 0.5 - 0.02), 0.05), (0.10, 0.10, 0.10), bevel=0.008)
            b.box('IronDark', (sx * (w * 0.5 - 0.02), sy * (d * 0.5 - 0.02), h - 0.05), (0.10, 0.10, 0.10), bevel=0.008)
    # Front twin latches
    for ix in (-0.18, 0.18):
        b.box('Brass', (ix, -d * 0.5 - 0.018, h - 0.10), (0.055, 0.028, 0.11), bevel=0.005)
    # Side handles
    for sx in (-1, 1):
        b.box('IronDark', (sx * (w * 0.5 + 0.025), 0, h * 0.50), (0.035, 0.20, 0.04), bevel=0.006)
    export_prop('crate-metal.glb', b.merge_by_material('CrateMetal'))


def build_crate_plastic():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 0.64, 0.46, 0.40
    # Tapered molded bin body
    b.box('BluePlastic', (0, 0, h * 0.45), (w, d, h * 0.90), bevel=0.014, taper_bot=(0.90, 0.88))
    # Rolled top rim lip
    b.box('BluePlastic', (0, 0, h - 0.032), (w + 0.04, d + 0.04, 0.055), bevel=0.012)
    # Light-gray snap-on lid
    b.box('White', (0, 0, h + 0.01), (w + 0.02, d + 0.02, 0.036), bevel=0.010)
    # Vertical molded ribs on long sides
    for ix in (-0.20, -0.07, 0.07, 0.20):
        for sy in (-1, 1):
            b.box('BluePlastic', (ix, sy * (d * 0.5 - 0.004), h * 0.45), (0.035, 0.028, h * 0.72), bevel=0.006)
    # Side handle grips
    for sx in (-1, 1):
        b.box('IronDark', (sx * (w * 0.5 + 0.005), 0, h * 0.70), (0.022, 0.16, 0.042), bevel=0.006)
    export_prop('crate-plastic.glb', b.merge_by_material('CratePlastic'))


def build_barrel_wood():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Bulged oak stave profile
    prof = [
        (0.25, 0.00), (0.265, 0.04), (0.305, 0.22), (0.33, 0.475),
        (0.305, 0.73), (0.265, 0.91), (0.25, 0.95),
        (0.23, 0.95), (0.23, 0.91), (0.0, 0.91),
    ]
    b.lathe('WoodWarm', prof, segs=16, cap_bot=True, cap_top=False)
    # 4 iron hoops
    for z, r in ((0.09, 0.285), (0.30, 0.324), (0.65, 0.324), (0.86, 0.285)):
        b.cylinder('IronDark', (0, 0, z), r, 0.048, segs=16, bevel=0.005)
    # Wood bung stopper on top
    b.cylinder('WoodDark', (0.10, 0.04, 0.925), 0.035, 0.03, segs=10, bevel=0.004)
    export_prop('barrel-wood.glb', b.merge_by_material('BarrelWood'))


def build_barrel_red():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Industrial steel drum with rolled chimes and rolling ribs
    prof = [
        (0.305, 0.00), (0.32, 0.025), (0.305, 0.05),
        (0.305, 0.31), (0.325, 0.33), (0.325, 0.36), (0.305, 0.38),
        (0.305, 0.62), (0.325, 0.64), (0.325, 0.67), (0.305, 0.69),
        (0.305, 0.95), (0.32, 0.975), (0.305, 1.00),
        (0.285, 1.00), (0.285, 0.965), (0.0, 0.965),
    ]
    b.lathe('Red', prof, segs=18, cap_bot=True, cap_top=False)
    # Yellow hazard center band
    b.cylinder('Yellow', (0, 0, 0.50), 0.312, 0.16, segs=18, bevel=0.004)
    # Top steel bung cap & small vent cap
    b.cylinder('IronDark', (0.13, 0.0, 0.985), 0.042, 0.045, segs=12, bevel=0.005)
    b.cylinder('Steel', (-0.14, 0.06, 0.980), 0.024, 0.035, segs=10, bevel=0.004)
    export_prop('barrel-red.glb', b.merge_by_material('BarrelRed'))


def build_barrel_fuel():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    prof = [
        (0.305, 0.00), (0.32, 0.025), (0.305, 0.05),
        (0.305, 0.31), (0.325, 0.33), (0.325, 0.36), (0.305, 0.38),
        (0.305, 0.62), (0.325, 0.64), (0.325, 0.67), (0.305, 0.69),
        (0.305, 0.95), (0.32, 0.975), (0.305, 1.00),
        (0.285, 1.00), (0.285, 0.965), (0.0, 0.965),
    ]
    b.lathe('Teal', prof, segs=18, cap_bot=True, cap_top=False)
    # Orange fuel band
    b.cylinder('Orange', (0, 0, 0.50), 0.312, 0.14, segs=18, bevel=0.004)
    # Metallic pump nozzle neck & cap
    b.cylinder('Steel', (0.12, 0.0, 1.01), 0.045, 0.09, segs=12, bevel=0.005)
    b.box('Red', (0.12, 0.0, 1.06), (0.09, 0.04, 0.03), bevel=0.005)
    b.cylinder('IronDark', (-0.13, 0.0, 0.985), 0.03, 0.04, segs=10, bevel=0.004)
    export_prop('barrel-fuel.glb', b.merge_by_material('BarrelFuel'))


def build_chest_loot():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h_base = 0.90, 0.56, 0.42
    # Hardwood base box
    b.box('WoodWarm', (0, 0, h_base * 0.5), (w, d, h_base), bevel=0.012, taper_bot=(0.94, 0.94))
    # Arched lid (extruded along X)
    arch_pts = []
    segs = 8
    for i in range(segs + 1):
        ang = math.pi * (i / segs)
        u = math.cos(ang) * (d * 0.5)
        v = math.sin(ang) * 0.25
        arch_pts.append((u, v))
    b.extrude_2d('WoodWarm', arch_pts, w, axis='X', center=(0, 0, h_base), bevel=0.010)
    # Gold/Brass straps & trim bands
    for ix in (-w * 0.45, -w * 0.18, w * 0.18, w * 0.45):
        b.box('Brass', (ix, 0, h_base * 0.5), (0.065, d + 0.025, h_base + 0.01), bevel=0.007)
        b.extrude_2d('Brass', [(u * 1.04, v * 1.04) for u, v in arch_pts], 0.065, axis='X',
                     center=(ix, 0, h_base), bevel=0.006)
    # Horizontal rim collar
    b.box('Brass', (0, 0, h_base), (w + 0.03, d + 0.03, 0.055), bevel=0.008)
    # Glowing gold front clasp lock
    b.box('Gold', (0, -d * 0.5 - 0.025, h_base - 0.01), (0.14, 0.045, 0.16), bevel=0.008)
    b.box('GlowAmber', (0, -d * 0.5 - 0.045, h_base - 0.01), (0.06, 0.02, 0.07), bevel=0.004)
    # Side iron carry handles
    for sx in (-1, 1):
        b.box('IronDark', (sx * (w * 0.5 + 0.02), 0, h_base * 0.55), (0.035, 0.18, 0.045), bevel=0.006)
    export_prop('chest-loot.glb', b.merge_by_material('ChestLoot'))


def build_chest_scifi():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 0.94, 0.60, 0.64
    # Armored lower chassis
    b.chamfer_plate('White', (0, 0, 0.22), (w, d, 0.40), corner=0.08, bevel=0.012)
    # Dark gunmetal base skid
    b.chamfer_plate('Gunmetal', (0, 0, 0.04), (w + 0.04, d + 0.04, 0.08), corner=0.08, bevel=0.010)
    # Slanted sci-fi lid
    b.box('White', (0, 0, 0.51), (w - 0.04, d - 0.04, 0.22), bevel=0.016, taper_top=(0.82, 0.72))
    # Gunmetal armored ribs
    for ix in (-0.30, 0.30):
        b.box('Gunmetal', (ix, 0, 0.36), (0.09, d + 0.03, 0.54), bevel=0.010, taper_top=(1.0, 0.76))
    # Glowing cyan energy seam & front core
    b.box('GlowCyan', (0, 0, 0.415), (w - 0.02, d - 0.01, 0.035), bevel=0.005)
    b.box('Gunmetal', (0, -d * 0.5 - 0.02, 0.39), (0.20, 0.05, 0.16), bevel=0.008)
    b.box('GlowCyan', (0, -d * 0.5 - 0.042, 0.39), (0.11, 0.02, 0.08), bevel=0.004)
    # Top orange accent bar
    b.box('Orange', (0, 0, 0.625), (0.42, 0.14, 0.035), bevel=0.006)
    export_prop('chest-scifi.glb', b.merge_by_material('ChestSciFi'))


# ==============================================================================
# GROUP 2: TOWER / WORKSHOP / FACTORY PROPS (13)
# ==============================================================================

def build_shelves():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 1.36, 0.52, 1.90
    # 4 upright corner posts
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('IronDark', (sx * (w * 0.5 - 0.025), sy * (d * 0.5 - 0.025), h * 0.5),
                  (0.05, 0.05, h), bevel=0.005)
            b.box('Rubber', (sx * (w * 0.5 - 0.025), sy * (d * 0.5 - 0.025), 0.015),
                  (0.07, 0.07, 0.03), bevel=0.004)
    # 4 shelf decks (steel frame + warm wood deck)
    for sz in (0.18, 0.72, 1.26, 1.80):
        b.box('SteelMid', (0, 0, sz - 0.015), (w, d, 0.04), bevel=0.005)
        b.box('WoodLight', (0, 0, sz + 0.012), (w - 0.06, d - 0.06, 0.024), bevel=0.004)
    # Rear diagonal X-brace
    b.box('SteelMid', (0, d * 0.5 - 0.02, 1.00), (1.75, 0.02, 0.03), bevel=0.003, rot=(0, 0.85, 0))
    b.box('SteelMid', (0, d * 0.5 - 0.02, 1.00), (1.75, 0.02, 0.03), bevel=0.003, rot=(0, -0.85, 0))
    # Tidy studio bins on shelves for silhouette
    b.box('BluePlastic', (-0.36, 0, 0.88), (0.36, 0.36, 0.26), bevel=0.010)
    b.box('Orange', (0.32, 0, 0.86), (0.32, 0.34, 0.22), bevel=0.010)
    b.box('Steel', (-0.28, 0, 1.40), (0.42, 0.36, 0.24), bevel=0.010)
    export_prop('shelves.glb', b.merge_by_material('Shelves'))


def build_toolchest():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 0.92, 0.50, 0.98
    # 4 caster wheels
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cylinder('Rubber', (sx * (w * 0.42), sy * (d * 0.38), 0.055), 0.055, 0.04, segs=12, axis='Y', bevel=0.005)
            b.box('IronDark', (sx * (w * 0.42), sy * (d * 0.38), 0.095), (0.06, 0.06, 0.04), bevel=0.004)
    # Main red cabinet
    b.box('Red', (0, 0, 0.54), (w, d, 0.86), bevel=0.014)
    # Top rubber work mat
    b.box('Rubber', (0, 0, 0.975), (w - 0.04, d - 0.04, 0.025), bevel=0.006)
    # 5 front drawers with brushed steel pull handles
    for i, sz in enumerate((0.22, 0.37, 0.52, 0.67, 0.82)):
        dh = 0.125
        b.box('Red', (0, -d * 0.5 - 0.012, sz), (w - 0.08, 0.028, dh), bevel=0.006)
        b.box('Steel', (0, -d * 0.5 - 0.032, sz + 0.03), (w - 0.16, 0.022, 0.024), bevel=0.004)
    # Side tubular chrome push handle
    pts = [
        (w * 0.5, -0.16, 0.86), (w * 0.5 + 0.09, -0.16, 0.86),
        (w * 0.5 + 0.09,  0.16, 0.86), (w * 0.5,  0.16, 0.86),
    ]
    b.tube('Steel', pts, radius=0.018, segs=10)
    export_prop('toolchest.glb', b.merge_by_material('Toolchest'))


def build_extinguisher():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Red cylinder body with domed top
    prof = [
        (0.085, 0.00), (0.092, 0.02), (0.092, 0.42),
        (0.084, 0.46), (0.060, 0.49), (0.032, 0.505), (0.032, 0.53),
    ]
    b.lathe('Red', prof, segs=16, cap_bot=True, cap_top=True)
    # Yellow instruction label band
    b.cylinder('Yellow', (0, 0, 0.27), 0.094, 0.14, segs=16, bevel=0.002)
    # Black base boot
    b.cylinder('Rubber', (0, 0, 0.03), 0.096, 0.06, segs=16, bevel=0.006)
    # Brass valve neck & pressure gauge
    b.cylinder('Brass', (0, 0, 0.555), 0.026, 0.055, segs=12, bevel=0.004)
    b.cylinder('White', (0.032, 0, 0.56), 0.022, 0.016, segs=12, axis='X', bevel=0.003)
    # Squeeze lever handles
    b.box('IronDark', (-0.06, 0, 0.575), (0.14, 0.022, 0.018), bevel=0.004, rot=(0, -0.18, 0))
    b.box('IronDark', (-0.06, 0, 0.605), (0.14, 0.022, 0.018), bevel=0.004, rot=(0,  0.22, 0))
    # Rubber hose + flared horn
    hose_pts = [
        (0.02, 0.02, 0.55), (0.11, 0.02, 0.54), (0.135, 0.01, 0.42),
        (0.13, 0.0, 0.24), (0.12, 0.0, 0.16),
    ]
    b.tube('Rubber', hose_pts, radius=0.014, segs=8)
    b.cylinder('Rubber', (0.12, 0.0, 0.12), 0.034, 0.09, radius_top=0.016, segs=12, bevel=0.004)
    export_prop('extinguisher.glb', b.merge_by_material('Extinguisher'))


def build_propane():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Circular steel foot ring
    b.cylinder('SteelMid', (0, 0, 0.035), 0.155, 0.07, segs=16, bevel=0.006)
    # Lathed cream-white tank body
    prof = [
        (0.14, 0.06), (0.18, 0.11), (0.185, 0.22), (0.185, 0.44),
        (0.175, 0.50), (0.12, 0.55), (0.045, 0.575), (0.045, 0.60),
    ]
    b.lathe('Cream', prof, segs=18, cap_bot=True, cap_top=True)
    # Red warning band
    b.cylinder('Red', (0, 0, 0.34), 0.188, 0.075, segs=18, bevel=0.003)
    # Protective top collar shroud
    b.cylinder('SteelMid', (0, 0, 0.61), 0.105, 0.11, segs=16, bevel=0.006)
    # Brass valve stem & red handwheel
    b.cylinder('Brass', (0, 0, 0.62), 0.022, 0.09, segs=10, bevel=0.003)
    b.cylinder('Red', (0, 0, 0.675), 0.055, 0.022, segs=12, bevel=0.004)
    export_prop('propane.glb', b.merge_by_material('Propane'))


def build_handtruck():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Twin upright red tubular frame rails
    for sx in (-1, 1):
        pts = [
            (sx * 0.21, 0.0, 0.12), (sx * 0.21, 0.0, 1.10),
            (sx * 0.21, 0.12, 1.22), (sx * 0.16, 0.18, 1.24),
        ]
        b.tube('Red', pts, radius=0.020, segs=10)
    # Top crossbar handle
    b.cylinder('Rubber', (0, 0.18, 1.24), 0.024, 0.34, axis='X', segs=10, bevel=0.005)
    # 3 horizontal support rungs
    for sz in (0.34, 0.66, 0.96):
        b.box('Red', (0, 0.0, sz), (0.42, 0.032, 0.045), bevel=0.006)
    # Beveled steel toe-plate at base
    b.box('SteelMid', (0, -0.20, 0.022), (0.48, 0.38, 0.024), bevel=0.005)
    # Wheel axle & twin rubber wheels
    b.cylinder('Steel', (0, 0.10, 0.12), 0.018, 0.56, axis='X', segs=10, bevel=0.003)
    for sx in (-1, 1):
        b.cylinder('Rubber', (sx * 0.26, 0.10, 0.12), 0.12, 0.06, axis='X', segs=16, bevel=0.010)
        b.cylinder('Steel', (sx * 0.26, 0.10, 0.12), 0.06, 0.066, axis='X', segs=12, bevel=0.005)
        b.box('Red', (sx * 0.21, 0.05, 0.12), (0.03, 0.14, 0.05), bevel=0.005)
    export_prop('handtruck.glb', b.merge_by_material('Handtruck'))


def build_generator():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 0.84, 0.54, 0.66
    # Tubular yellow roll-cage frame
    for sy in (-1, 1):
        pts = [
            (-w * 0.48, sy * d * 0.46, 0.05), (w * 0.48, sy * d * 0.46, 0.05),
            (w * 0.48, sy * d * 0.46, h - 0.04), (-w * 0.48, sy * d * 0.46, h - 0.04),
            (-w * 0.48, sy * d * 0.46, 0.05),
        ]
        b.tube('Yellow', pts, radius=0.022, segs=8)
    for sx in (-1, 1):
        for sz in (0.05, h - 0.04):
            b.cylinder('Yellow', (sx * w * 0.48, 0, sz), 0.022, d * 0.92, axis='Y', segs=8, bevel=0.003)
    # 4 rubber feet
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cylinder('Rubber', (sx * 0.36, sy * 0.22, 0.025), 0.042, 0.05, segs=10, bevel=0.005)
    # Engine block & ribbed alternator cylinder
    b.box('IronDark', (-0.12, 0.0, 0.26), (0.34, 0.34, 0.32), bevel=0.012)
    b.cylinder('SteelMid', (0.20, 0.0, 0.25), 0.14, 0.30, axis='X', segs=16, bevel=0.012)
    # Top red fuel tank with cap
    b.box('Red', (-0.02, 0.0, 0.54), (0.64, 0.40, 0.14), bevel=0.018)
    b.cylinder('IronDark', (0.14, 0.0, 0.625), 0.04, 0.035, segs=12, bevel=0.004)
    # Front control panel with outlets & green LED
    b.box('Gunmetal', (-0.36, 0.0, 0.34), (0.08, 0.42, 0.34), bevel=0.008)
    b.box('White', (-0.405, -0.09, 0.38), (0.015, 0.10, 0.10), bevel=0.003)
    b.box('GlowGreen', (-0.405, 0.10, 0.42), (0.018, 0.04, 0.04), bevel=0.003)
    b.box('Red', (-0.405, 0.10, 0.30), (0.022, 0.06, 0.06), bevel=0.004)
    export_prop('generator.glb', b.merge_by_material('Generator'))


def build_wetsign():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # A-frame twin angled yellow panels
    ang = 0.24
    for sy in (-1, 1):
        b.box('Yellow', (0, sy * 0.10, 0.31), (0.34, 0.024, 0.62), bevel=0.006,
              rot=(sy * ang, 0, 0), taper_top=(0.82, 1.0))
        # Warning triangle badge
        tri = [(0.0, 0.08), (-0.075, -0.05), (0.075, -0.05)]
        b.extrude_2d('IronDark', tri, 0.012, axis='Y',
                     center=(0, sy * (0.115 + 0.005), 0.34), rot=(sy * ang, 0, 0), bevel=0.003)
    # Top hinge cap
    b.box('Yellow', (0, 0, 0.615), (0.28, 0.06, 0.045), bevel=0.008)
    export_prop('wetsign.glb', b.merge_by_material('WetSign'))


def build_k_machine():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Heavy industrial factory machine (~1.15m W x 1.30m H x 1.05m D)
    b.chamfer_plate('IronDark', (0, 0, 0.08), (1.14, 1.04, 0.16), corner=0.08, bevel=0.012)
    b.chamfer_plate('SteelMid', (0, 0, 0.64), (1.02, 0.92, 0.98), corner=0.07, bevel=0.016)
    b.chamfer_plate('Steel', (0, 0, 1.15), (0.94, 0.84, 0.10), corner=0.06, bevel=0.012)
    # Orange accent trim collar
    b.box('Orange', (0, 0, 1.06), (1.06, 0.96, 0.08), bevel=0.008)
    # Front diagnostic screen
    b.box('IronDark', (0, -0.47, 0.78), (0.56, 0.06, 0.36), bevel=0.010)
    b.box('GlowCyan', (0, -0.50, 0.78), (0.46, 0.02, 0.26), bevel=0.004)
    # Output chute on +X
    b.box('Gunmetal', (0.56, 0, 0.44), (0.22, 0.44, 0.34), bevel=0.010)
    # Side cooling louver slats on -X
    for sz in (0.36, 0.50, 0.64, 0.78):
        b.box('IronDark', (-0.52, 0, sz), (0.04, 0.52, 0.05), bevel=0.005)
    # Top status beacon
    b.cylinder('IronDark', (0.24, 0.18, 1.22), 0.075, 0.06, segs=12, bevel=0.006)
    b.cylinder('GlowAmber', (0.24, 0.18, 1.27), 0.055, 0.07, segs=12, bevel=0.010)
    export_prop('k-machine.glb', b.merge_by_material('KMachine'))


def build_k_hopper():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # 4 sturdy steel support legs
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('IronDark', (sx * 0.40, sy * 0.40, 0.32), (0.08, 0.08, 0.64), bevel=0.008)
            b.box('SteelMid', (sx * 0.40, sy * 0.40, 0.025), (0.14, 0.14, 0.05), bevel=0.006)
    # Tapered square funnel body
    b.box('SteelMid', (0, 0, 0.72), (0.98, 0.98, 0.58), bevel=0.016, taper_bot=(0.42, 0.42))
    # Top flange rim
    b.box('Steel', (0, 0, 1.04), (1.06, 1.06, 0.09), bevel=0.012)
    b.box('IronDark', (0, 0, 1.06), (0.88, 0.88, 0.06), bevel=0.006)
    # Yellow hazard band around mid-hopper
    b.box('Yellow', (0, 0, 0.92), (0.96, 0.96, 0.08), bevel=0.006)
    # Bottom discharge chute collar
    b.box('IronDark', (0, 0, 0.34), (0.38, 0.38, 0.18), bevel=0.010)
    export_prop('k-hopper.glb', b.merge_by_material('KHopper'))


def build_k_silo():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # 4 tall support legs
    for k in range(4):
        a = math.pi * 0.25 + k * math.pi * 0.5
        lx, ly = math.cos(a) * 0.48, math.sin(a) * 0.48
        b.box('IronDark', (lx, ly, 0.48), (0.10, 0.10, 0.96), bevel=0.008)
        b.box('SteelMid', (lx, ly, 0.03), (0.18, 0.18, 0.06), bevel=0.006)
    # Conical bottom + tall cylindrical tank + domed roof
    prof = [
        (0.18, 0.38), (0.20, 0.48), (0.58, 0.96),
        (0.58, 2.26), (0.54, 2.40), (0.36, 2.52), (0.14, 2.58), (0.0, 2.60),
    ]
    b.lathe('Steel', prof, segs=18, cap_bot=True, cap_top=False)
    # Horizontal bolted seam rings & orange accent band
    for sz in (1.00, 1.44, 1.88, 2.24):
        b.cylinder('SteelMid', (0, 0, sz), 0.60, 0.055, segs=18, bevel=0.006)
    b.cylinder('Orange', (0, 0, 1.66), 0.592, 0.18, segs=18, bevel=0.004)
    # Side vertical ladder
    for sy in (-0.12, 0.12):
        b.cylinder('IronDark', (0.64, sy, 1.24), 0.016, 2.20, segs=8, bevel=0.002)
    for rz in (0.35, 0.65, 0.95, 1.25, 1.55, 1.85, 2.15):
        b.cylinder('IronDark', (0.64, 0, rz), 0.012, 0.24, axis='Y', segs=8, bevel=0.002)
    export_prop('k-silo.glb', b.merge_by_material('KSilo'))


def build_k_screen():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Heavy pedestal base
    b.chamfer_plate('IronDark', (0, 0, 0.05), (0.96, 0.46, 0.10), corner=0.05, bevel=0.010)
    b.box('SteelMid', (0, 0.04, 0.28), (0.54, 0.24, 0.40), bevel=0.012)
    # Angled control desk lip
    b.box('Steel', (0, -0.10, 0.48), (0.92, 0.28, 0.09), bevel=0.010, rot=(0.25, 0, 0))
    for ix, mat in ((-0.26, 'GlowGreen'), (-0.12, 'Orange'), (0.04, 'Yellow'), (0.20, 'Red')):
        b.box(mat, (ix, -0.16, 0.52), (0.08, 0.06, 0.03), bevel=0.004, rot=(0.25, 0, 0))
    # Wide monitor bezel
    b.box('Gunmetal', (0, 0.06, 0.78), (1.18, 0.12, 0.46), bevel=0.014)
    # Glowing cyan telemetry screen
    b.box('GlowCyan', (0, -0.005, 0.78), (1.04, 0.025, 0.34), bevel=0.004)
    # Orange top visor brow
    b.box('Orange', (0, 0.02, 1.00), (1.20, 0.18, 0.045), bevel=0.006)
    export_prop('k-screen.glb', b.merge_by_material('KPipeScreen'))


def build_k_pipe():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Main large horizontal steel pipe
    b.cylinder('Steel', (0, 0, 0.40), 0.22, 1.36, axis='X', segs=18, bevel=0.010)
    # Bolted end flanges & center collar
    for ix in (-0.64, 0.0, 0.64):
        b.cylinder('SteelMid', (ix, 0, 0.40), 0.27, 0.08, axis='X', segs=18, bevel=0.008)
    # Twin dark-iron support cradles
    for ix in (-0.42, 0.42):
        b.box('IronDark', (ix, 0, 0.14), (0.14, 0.54, 0.28), bevel=0.010)
        b.box('IronDark', (ix, 0, 0.03), (0.22, 0.60, 0.06), bevel=0.006)
    # Top red pressure valve wheel
    b.cylinder('Brass', (0, 0, 0.66), 0.03, 0.10, segs=10, bevel=0.004)
    b.cylinder('Red', (0, 0, 0.71), 0.11, 0.028, segs=14, bevel=0.006)
    export_prop('k-pipe.glb', b.merge_by_material('KPipe'))


def build_k_cog():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Thick mechanical gear/cog lying flat on Y=0
    b.cylinder('Brass', (0, 0, 0.12), 0.26, 0.16, segs=18, bevel=0.010)
    b.cylinder('IronDark', (0, 0, 0.125), 0.12, 0.22, segs=14, bevel=0.010)
    b.cylinder('Steel', (0, 0, 0.125), 0.065, 0.24, segs=12, bevel=0.008)
    # 10 trapezoidal gear teeth around perimeter
    num_teeth = 10
    for k in range(num_teeth):
        a = (k / num_teeth) * math.pi * 2.0
        tx, ty = math.cos(a) * 0.30, math.sin(a) * 0.30
        b.box('Brass', (tx, ty, 0.12), (0.12, 0.095, 0.15), bevel=0.008, rot=(0, 0, a))
    export_prop('k-cog.glb', b.merge_by_material('KCog'))


# ==============================================================================
# GROUP 3: MINE CAMP, DUNGEON & RESOURCES (22)
# ==============================================================================

def build_lantern():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Base plinth
    b.cylinder('IronDark', (0, 0, 0.04), 0.14, 0.08, radius_top=0.12, segs=8, bevel=0.008)
    b.cylinder('WoodWarm', (0, 0, 0.09), 0.115, 0.035, segs=8, bevel=0.005)
    # Glowing amber glass chamber & bright inner flame core
    b.cylinder('GlowAmber', (0, 0, 0.24), 0.082, 0.24, segs=12, bevel=0.010)
    b.sphere('GlowCore', (0, 0, 0.23), 0.048, scale=(1.0, 1.0, 1.4), segs=10, rings=8)
    # 4 corner iron cage pillars
    for k in range(4):
        a = math.pi * 0.25 + k * math.pi * 0.5
        b.cylinder('IronDark', (math.cos(a) * 0.105, math.sin(a) * 0.105, 0.24), 0.014, 0.27, segs=8, bevel=0.002)
    # Stepped roof cap
    b.cylinder('IronDark', (0, 0, 0.39), 0.14, 0.04, radius_top=0.12, segs=8, bevel=0.006)
    b.cylinder('IronDark', (0, 0, 0.44), 0.11, 0.07, radius_top=0.04, segs=8, bevel=0.006)
    # Top carrying handle arch
    bail = [(-0.08, 0, 0.44), (-0.09, 0, 0.52), (0, 0, 0.55), (0.09, 0, 0.52), (0.08, 0, 0.44)]
    b.tube('Brass', bail, radius=0.011, segs=8)
    export_prop('lantern.glb', b.merge_by_material('Lantern'))


def build_torch():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Sturdy iron & stone pedestal base
    b.cylinder('StoneDark', (0, 0, 0.06), 0.16, 0.12, radius_top=0.12, segs=8, bevel=0.008)
    b.cylinder('IronDark', (0, 0, 0.15), 0.09, 0.08, segs=8, bevel=0.006)
    # Timber shaft with iron banding
    b.cylinder('WoodWarm', (0, 0, 0.58), 0.042, 0.82, radius_top=0.052, segs=10, bevel=0.005)
    for sz in (0.34, 0.62, 0.90):
        b.cylinder('IronDark', (0, 0, sz), 0.056, 0.04, segs=10, bevel=0.004)
    # Flared iron fire-basket cup
    b.cylinder('IronDark', (0, 0, 1.02), 0.06, 0.14, radius_top=0.125, segs=10, bevel=0.006)
    # Stylized glowing layered flame
    b.sphere('GlowFlame', (0, 0, 1.15), 0.095, scale=(1.0, 1.0, 1.45), segs=10, rings=8)
    b.sphere('GlowAmber', (0, 0, 1.18), 0.068, scale=(1.0, 1.0, 1.55), segs=10, rings=8)
    b.sphere('GlowCore', (0, 0, 1.14), 0.044, scale=(1.0, 1.0, 1.35), segs=8, rings=6)
    export_prop('torch.glb', b.merge_by_material('Torch'))


def build_tent():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 2.30, 2.50, 2.20
    # Canvas A-frame tent shell (hollow look with dark interior face)
    tri_outer = [(-w * 0.5, 0.0), (w * 0.5, 0.0), (0.0, h)]
    b.extrude_2d('Canvas', tri_outer, d, axis='Y', center=(0, 0, 0), bevel=0.025)
    # Dark cozy recessed entrance triangle at -Y
    tri_door = [(-w * 0.28, 0.02), (w * 0.28, 0.02), (0.0, h * 0.66)]
    b.extrude_2d('WoodChar', tri_door, 0.08, axis='Y', center=(0, -d * 0.5 + 0.02, 0), bevel=0.005)
    # Rolled canvas side flaps flanking the entrance
    for sx in (-1, 1):
        b.cylinder('CanvasDark', (sx * 0.42, -d * 0.5 - 0.03, 0.76), 0.08, 1.48,
                   segs=10, rot=(0, -sx * 0.42, 0), bevel=0.008)
    # Wooden ridge pole & upright front/back support poles
    b.cylinder('WoodDark', (0, 0, h - 0.02), 0.045, d + 0.24, axis='Y', segs=10, bevel=0.006)
    for sy in (-1, 1):
        b.cylinder('WoodDark', (0, sy * (d * 0.5 + 0.04), h * 0.5), 0.042, h + 0.08, segs=10, bevel=0.006)
    # Corner ground stakes
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.cylinder('WoodWarm', (sx * (w * 0.5 + 0.14), sy * (d * 0.46), 0.12), 0.026, 0.26,
                       segs=8, rot=(0, sx * 0.25, 0), bevel=0.004)
    export_prop('tent.glb', b.merge_by_material('Tent'))


def build_campfire():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Ash bed disc
    b.cylinder('StoneDark', (0, 0, 0.03), 0.42, 0.06, segs=12, bevel=0.006)
    # Ring of 10 stylized beveled stones
    for k in range(10):
        a = (k / 10.0) * math.pi * 2.0
        rx, ry = math.cos(a) * 0.44, math.sin(a) * 0.44
        b.rock('Stone', (rx, ry, 0.09), scale=(0.14, 0.12, 0.09), seed=10 + k, subdiv=1, jagged=0.18)
    # 5 crossed firewood logs
    for k in range(5):
        a = (k / 5.0) * math.pi * 2.0 + 0.2
        b.cylinder('WoodWarm', (math.cos(a) * 0.10, math.sin(a) * 0.10, 0.14), 0.052, 0.56,
                   segs=8, rot=(0.45, 0, a), bevel=0.006)
    # Stylized glowing flame tongues
    b.sphere('GlowFlame', (0.0, 0.0, 0.30), 0.18, scale=(1.0, 1.0, 1.45), segs=10, rings=8)
    b.sphere('GlowAmber', (0.06, -0.04, 0.34), 0.12, scale=(0.9, 0.9, 1.5), segs=8, rings=6)
    b.sphere('GlowCore', (-0.03, 0.03, 0.26), 0.09, scale=(1.0, 1.0, 1.3), segs=8, rings=6)
    export_prop('campfire.glb', b.merge_by_material('Campfire'))


def build_workbench():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, d, h = 1.48, 0.74, 0.94
    # 4 thick timber legs
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('WoodDark', (sx * (w * 0.44), sy * (d * 0.40), 0.43), (0.095, 0.095, 0.86), bevel=0.008)
    # Lower storage shelf
    b.box('WoodWarm', (0, 0, 0.24), (w - 0.14, d - 0.14, 0.05), bevel=0.006)
    # Heavy butcher-block tabletop
    b.box('WoodLight', (0, 0, 0.90), (w, d, 0.09), bevel=0.012)
    # Rear tool rack rail
    b.box('WoodDark', (0, d * 0.46, 0.98), (w - 0.06, 0.05, 0.08), bevel=0.006)
    # Front iron carpenter vise
    b.box('IronDark', (-0.42, -d * 0.5 - 0.04, 0.86), (0.24, 0.06, 0.12), bevel=0.008)
    b.cylinder('Steel', (-0.42, -d * 0.5 - 0.09, 0.86), 0.018, 0.10, axis='Y', segs=8, bevel=0.003)
    b.cylinder('Steel', (-0.42, -d * 0.5 - 0.13, 0.86), 0.012, 0.22, axis='X', segs=8, bevel=0.003)
    export_prop('workbench.glb', b.merge_by_material('Workbench'))


def build_anvil():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Heavy oak log stump base
    b.cylinder('WoodWarm', (0, 0, 0.27), 0.28, 0.54, radius_top=0.26, segs=14, bevel=0.012)
    b.cylinder('IronDark', (0, 0, 0.46), 0.268, 0.055, segs=14, bevel=0.005)
    # Flared anvil foot
    b.box('Gunmetal', (0, 0, 0.58), (0.48, 0.28, 0.09), bevel=0.010, taper_top=(0.80, 0.78))
    # Waisted pedestal
    b.box('Gunmetal', (0, 0, 0.69), (0.30, 0.18, 0.16), bevel=0.010)
    # Flat anvil top face
    b.box('IronDark', (0.04, 0, 0.84), (0.56, 0.24, 0.16), bevel=0.012)
    b.box('SteelMid', (0.04, 0, 0.925), (0.52, 0.22, 0.02), bevel=0.005)
    # Tapered conical horn on -X
    b.cylinder('IronDark', (-0.36, 0, 0.85), 0.095, 0.30, radius_top=0.025, axis='X',
               rot=(0, 0, math.pi), segs=12, bevel=0.006)
    export_prop('anvil.glb', b.merge_by_material('Anvil'))


def build_timber_support():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    w, h = 2.50, 3.16
    # Twin vertical heavy mine posts
    for sx in (-1, 1):
        b.box('StoneDark', (sx * (w * 0.44), 0, 0.09), (0.36, 0.38, 0.18), bevel=0.012)
        b.box('WoodDark', (sx * (w * 0.44), 0, 1.56), (0.26, 0.26, 2.86), bevel=0.014)
        # Diagonal knee braces
        b.box('WoodWarm', (sx * (w * 0.27), 0, 2.58), (0.76, 0.20, 0.18), bevel=0.010,
              rot=(0, sx * 0.78, 0))
        # Iron joint plates
        b.box('IronDark', (sx * (w * 0.44), 0, 2.88), (0.30, 0.30, 0.22), bevel=0.008)
    # Heavy horizontal top lintel beam
    b.box('WoodDark', (0, 0, 3.03), (w + 0.16, 0.30, 0.26), bevel=0.014)
    export_prop('timber-support.glb', b.merge_by_material('TimberSupport'))


def build_rocks():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    b.rock('Stone', (-0.18, 0.08, 0.42), scale=(0.56, 0.48, 0.48), seed=42, subdiv=2, jagged=0.22)
    b.rock('StoneDark', (0.34, -0.10, 0.28), scale=(0.42, 0.38, 0.34), seed=19, subdiv=2, jagged=0.24)
    b.rock('Stone', (0.08, 0.36, 0.20), scale=(0.30, 0.28, 0.22), seed=7, subdiv=1, jagged=0.20)
    b.rock('StoneDark', (-0.42, -0.26, 0.16), scale=(0.24, 0.22, 0.18), seed=91, subdiv=1, jagged=0.22)
    export_prop('rocks.glb', b.merge_by_material('Rocks'))


def _build_ore_cluster(filename, prefix, ore_mat, seed_base, accent_mat=None):
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Host dark rock cluster
    b.rock('StoneDark', (0.0, 0.0, 0.20), scale=(0.34, 0.30, 0.24), seed=seed_base, subdiv=2, jagged=0.22)
    b.rock('Stone', (0.22, -0.12, 0.14), scale=(0.22, 0.20, 0.16), seed=seed_base + 1, subdiv=1, jagged=0.20)
    b.rock('Stone', (-0.20, 0.14, 0.13), scale=(0.20, 0.18, 0.15), seed=seed_base + 2, subdiv=1, jagged=0.20)
    # Gleaming metallic ore crystals/nuggets protruding from host rock
    nuggets = [
        ( 0.04,  0.02, 0.34, (0.14, 0.12, 0.14), (0.3, 0.2, 0.4)),
        (-0.16, -0.10, 0.24, (0.11, 0.10, 0.12), (-0.4, 0.3, 0.8)),
        ( 0.20,  0.08, 0.22, (0.12, 0.10, 0.11), (0.2, -0.5, 1.1)),
        ( 0.02, -0.22, 0.18, (0.10, 0.09, 0.10), (0.5, 0.1, 0.2)),
        (-0.18,  0.14, 0.22, (0.10, 0.09, 0.10), (-0.2, -0.3, 0.9)),
    ]
    for i, (nx, ny, nz, sc, rot) in enumerate(nuggets):
        b.rock(ore_mat, (nx, ny, nz), scale=sc, seed=seed_base + 10 + i, subdiv=1,
               jagged=0.18, flat_bottom=False, rot=rot, smooth=False)
    if accent_mat:
        b.rock(accent_mat, (0.12, 0.18, 0.25), scale=(0.08, 0.07, 0.08), seed=seed_base + 30,
               subdiv=1, jagged=0.16, flat_bottom=False)
    export_prop(filename, b.merge_by_material(prefix))


def build_ore_gold():
    _build_ore_cluster('ore-gold.glb', 'OreGold', 'Gold', 101)


def build_ore_silver():
    _build_ore_cluster('ore-silver.glb', 'OreSilver', 'Silver', 202)


def build_ore_iron():
    _build_ore_cluster('ore-iron.glb', 'OreIron', 'Steel', 303)


def build_ore_copper():
    _build_ore_cluster('ore-copper.glb', 'OreCopper', 'Copper', 404, accent_mat='Verdigris')


def _build_bars_stack(filename, prefix, bar_mat):
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Low timber skid/tray
    b.box('WoodDark', (0, 0, 0.03), (0.82, 0.66, 0.06), bevel=0.006)
    # Pyramid of beveled trapezoidal ingots (3 + 2 + 1 across X, 2 rows along Y)
    bw, bd, bh = 0.22, 0.26, 0.11
    layers = [
        (0.115, (-0.25, 0.0, 0.25)),
        (0.225, (-0.125, 0.125)),
        (0.335, (0.0,)),
    ]
    for sz, xs in layers:
        for ix in xs:
            for iy in (-0.15, 0.15):
                b.box(bar_mat, (ix, iy, sz), (bw, bd, bh), bevel=0.010, taper_top=(0.76, 0.84))
    export_prop(filename, b.merge_by_material(prefix))


def build_bars_gold():
    _build_bars_stack('bars-gold.glb', 'BarsGold', 'Gold')


def build_bars_iron():
    _build_bars_stack('bars-iron.glb', 'BarsIron', 'SteelMid')


def build_coins():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # 5 varied-height coin stacks
    stacks = [
        ( 0.00,  0.00, 9),
        (-0.16,  0.06, 6),
        ( 0.16,  0.05, 7),
        (-0.08, -0.14, 5),
        ( 0.11, -0.13, 4),
    ]
    coin_r, coin_h = 0.075, 0.026
    for sx, sy, count in stacks:
        for i in range(count):
            jx = math.sin(i * 2.1 + sx * 10) * 0.006
            jy = math.cos(i * 1.7 + sy * 10) * 0.006
            b.cylinder('Gold', (sx + jx, sy + jy, (i + 0.5) * coin_h), coin_r, coin_h * 0.92,
                       segs=14, bevel=0.004)
    # Scattered loose coins around the base
    loose = [(-0.24, -0.12), (0.24, -0.08), (-0.02, 0.20), (0.18, 0.18), (-0.22, 0.20)]
    for lx, ly in loose:
        b.cylinder('Gold', (lx, ly, coin_h * 0.5), coin_r, coin_h * 0.92, segs=14, bevel=0.004)
    export_prop('coins.glb', b.merge_by_material('Coins'))


def build_planks():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Bottom runner skids
    for ix in (-0.45, 0.45):
        b.box('WoodDark', (ix, 0, 0.035), (0.09, 0.78, 0.07), bevel=0.006)
    # 4 tiers of beveled lumber planks
    for tier in range(4):
        sz = 0.12 + tier * 0.145
        mat = 'WoodLight' if tier % 2 == 0 else 'WoodWarm'
        for iy in (-0.26, 0.0, 0.26):
            b.box(mat, (0, iy, sz), (1.32, 0.22, 0.10), bevel=0.008)
        if tier < 3:
            for ix in (-0.42, 0.42):
                b.box('WoodDark', (ix, 0, sz + 0.072), (0.05, 0.74, 0.04), bevel=0.004)
    # Twin iron binding straps
    for ix in (-0.34, 0.34):
        b.box('IronDark', (ix, 0, 0.34), (0.035, 0.78, 0.56), bevel=0.004)
    export_prop('planks.glb', b.merge_by_material('Planks'))


def build_bricks():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Low wooden pallet
    b.box('WoodDark', (0, 0, 0.04), (1.02, 0.82, 0.08), bevel=0.006)
    # 4 alternating courses of terracotta masonry bricks
    for layer in range(4):
        sz = 0.14 + layer * 0.145
        if layer % 2 == 0:
            for ix in (-0.32, 0.0, 0.32):
                for iy in (-0.26, -0.09, 0.09, 0.26):
                    m = 'Brick' if (ix + iy > 0) else 'BrickWarm'
                    b.box(m, (ix, iy, sz), (0.29, 0.15, 0.13), bevel=0.008)
        else:
            for ix in (-0.36, -0.12, 0.12, 0.36):
                for iy in (-0.22, 0.0, 0.22):
                    m = 'BrickWarm' if (ix * iy >= 0) else 'Brick'
                    b.box(m, (ix, iy, sz), (0.21, 0.20, 0.13), bevel=0.008)
    export_prop('bricks.glb', b.merge_by_material('Bricks'))


def build_cloth():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Low timber pallet
    b.box('WoodWarm', (0, 0, 0.04), (0.94, 0.78, 0.08), bevel=0.006)
    # Lower folded textile stacks
    b.box('ClothBlue', (-0.20, 0.0, 0.17), (0.44, 0.64, 0.16), bevel=0.022)
    b.box('ClothRed', ( 0.22, 0.0, 0.17), (0.40, 0.62, 0.16), bevel=0.022)
    b.box('Cream', (-0.18, 0.0, 0.33), (0.42, 0.58, 0.15), bevel=0.022)
    # Rolled fabric bolts stacked on top
    b.cylinder('ClothGold', (0.20, 0.0, 0.36), 0.11, 0.62, axis='Y', segs=14, bevel=0.012)
    b.cylinder('ClothBlue', (-0.14, 0.0, 0.51), 0.11, 0.60, axis='Y', segs=14, bevel=0.012)
    b.cylinder('ClothRed', (0.04, 0.0, 0.63), 0.10, 0.58, axis='Y', segs=14, bevel=0.012)
    export_prop('cloth.glb', b.merge_by_material('Cloth'))


def build_parts():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Heavy metal parts tray
    b.chamfer_plate('IronDark', (0, 0, 0.06), (0.94, 0.82, 0.12), corner=0.06, bevel=0.010)
    b.box('SteelMid', (0, 0, 0.10), (0.82, 0.70, 0.06), bevel=0.006)
    # Assorted mechanical parts piled cleanly inside
    b.cylinder('Brass', (-0.18, -0.10, 0.21), 0.16, 0.10, segs=14, bevel=0.008)
    b.cylinder('IronDark', (-0.18, -0.10, 0.22), 0.06, 0.14, segs=10, bevel=0.005)
    b.cylinder('Steel', (0.20, 0.12, 0.24), 0.11, 0.36, axis='X', segs=14, rot=(0, 0, 0.4), bevel=0.010)
    b.box('Orange', (0.16, -0.16, 0.23), (0.24, 0.22, 0.22), bevel=0.014, rot=(0, 0, -0.25))
    b.cylinder('Copper', (-0.22, 0.18, 0.26), 0.09, 0.24, segs=12, rot=(0.3, 0.2, 0), bevel=0.008)
    b.cylinder('Yellow', (0.02, 0.02, 0.38), 0.12, 0.12, segs=6, rot=(0.2, -0.2, 0.5), bevel=0.008)
    export_prop('parts.glb', b.merge_by_material('Parts'))


def build_pickaxe():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Upright hardwood handle
    b.cylinder('WoodWarm', (0, 0, 0.48), 0.028, 0.96, radius_top=0.032, segs=10, bevel=0.006)
    # Dark rubber grip sleeve at bottom
    b.cylinder('Rubber', (0, 0, 0.14), 0.033, 0.24, segs=10, bevel=0.005)
    # Forged iron eye collar at top
    b.box('IronDark', (0, 0, 0.88), (0.12, 0.085, 0.11), bevel=0.010)
    # Curved forged steel pick arms (+X pointed spike, -X chisel adze)
    b.box('SteelMid', (0.20, 0, 0.85), (0.34, 0.055, 0.065), bevel=0.008,
          rot=(0, 0.22, 0), taper_top=(1.0, 1.0))
    b.box('Steel', (0.34, 0, 0.81), (0.10, 0.03, 0.03), bevel=0.005, rot=(0, 0.32, 0))
    b.box('SteelMid', (-0.19, 0, 0.85), (0.32, 0.065, 0.06), bevel=0.008, rot=(0, -0.20, 0))
    b.box('Steel', (-0.33, 0, 0.81), (0.08, 0.085, 0.024), bevel=0.004, rot=(0, -0.30, 0))
    export_prop('pickaxe.glb', b.merge_by_material('Pickaxe'))


def build_shovel():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Steel spade blade resting on Z=0
    spade_pts = [
        (0.0, 0.0), (0.13, 0.09), (0.15, 0.34), (-0.15, 0.34), (-0.13, 0.09),
    ]
    b.extrude_2d('SteelMid', spade_pts, 0.022, axis='Y', center=(0, 0, 0), bevel=0.005)
    # Riveted socket collar
    b.cylinder('IronDark', (0, 0, 0.40), 0.030, 0.14, segs=10, bevel=0.005)
    # Wooden shaft
    b.cylinder('WoodWarm', (0, 0, 0.74), 0.025, 0.62, segs=10, bevel=0.004)
    # Ergonomic D-grip handle at top
    b.box('IronDark', (0, 0, 1.07), (0.14, 0.036, 0.036), bevel=0.006)
    for sx in (-1, 1):
        b.box('IronDark', (sx * 0.062, 0, 1.125), (0.028, 0.034, 0.11), bevel=0.005)
    b.cylinder('WoodDark', (0, 0, 1.17), 0.022, 0.15, axis='X', segs=10, bevel=0.004)
    export_prop('shovel.glb', b.merge_by_material('Shovel'))


def build_hammer():
    _, col, mats = reset_scene()
    b = PropBuilder(col, mats)
    # Turned hardwood sledgehammer handle
    b.cylinder('WoodWarm', (0, 0, 0.46), 0.028, 0.92, radius_top=0.032, segs=10, bevel=0.006)
    b.cylinder('Rubber', (0, 0, 0.14), 0.034, 0.24, segs=10, bevel=0.005)
    # Heavy chamfered dark-steel sledge head
    b.box('IronDark', (0, 0, 0.85), (0.36, 0.14, 0.14), bevel=0.018)
    # Polished steel striking faces on +/-X
    for sx in (-1, 1):
        b.box('Steel', (sx * 0.188, 0, 0.85), (0.028, 0.115, 0.115), bevel=0.006)
    export_prop('hammer.glb', b.merge_by_material('Hammer'))


# ==============================================================================
# MAIN RUNNER
# ==============================================================================
BUILDERS = [
    # Group 1: Crates, Barrels & Chests (8)
    build_crate_wood,
    build_crate_metal,
    build_crate_plastic,
    build_barrel_wood,
    build_barrel_red,
    build_barrel_fuel,
    build_chest_loot,
    build_chest_scifi,
    # Group 2: Tower / Workshop / Factory Props (13)
    build_shelves,
    build_toolchest,
    build_extinguisher,
    build_propane,
    build_handtruck,
    build_generator,
    build_wetsign,
    build_k_machine,
    build_k_hopper,
    build_k_silo,
    build_k_screen,
    build_k_pipe,
    build_k_cog,
    # Group 3: Mine Camp, Dungeon & Resources (22)
    build_lantern,
    build_torch,
    build_tent,
    build_campfire,
    build_workbench,
    build_anvil,
    build_timber_support,
    build_rocks,
    build_ore_gold,
    build_ore_silver,
    build_ore_iron,
    build_ore_copper,
    build_bars_gold,
    build_bars_iron,
    build_coins,
    build_planks,
    build_bricks,
    build_cloth,
    build_parts,
    build_pickaxe,
    build_shovel,
    build_hammer,
]

if __name__ == '__main__':
    print(f'=== Building {len(BUILDERS)} Studio Props -> {OUT_DIR} ===')
    for fn in BUILDERS:
        fn()
    print(f'=== DONE ({len(BUILDERS)} models exported) ===')
