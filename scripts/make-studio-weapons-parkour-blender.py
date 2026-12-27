# Blender 5.x procedural Studio Weapons & Parkour/Target Props generator.
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-studio-weapons-parkour-blender.py
#
# Outputs 27 cohesive, lightweight (10-80 KB), 100% self-contained PBR .glb models
# into public/models/studio/:
#   - 12 Stylized Basement Guns (barrel along glTF -Z = Blender +Y, grip at Y ~ -0.08,
#     receiver centered near (0,0,0), total length ~0.45-0.65m)
#   - 15 Parkour & Target Props (base cleanly at glTF Y=0 = Blender Z=0, centered X=0, Z=0)
#
# Coordinate convention (Blender Z-up -> glTF Y-up with export_yup=True):
#   Blender +X -> glTF +X
#   Blender +Y -> glTF -Z  (gun barrel forward direction!)
#   Blender +Z -> glTF +Y  (height / up)

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'studio')
os.makedirs(OUT_DIR, exist_ok=True)


# ==============================================================================
# SCENE & PBR MATERIAL PALETTE
# ==============================================================================
def make_mat(name, base_color, roughness=0.40, metallic=0.15, emission=None, emission_strength=0.0):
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
    col = bpy.data.collections.new('StudioAsset')
    scene.collection.children.link(col)
    mats = {
        # Metals & polymers
        'Gunmetal':    make_mat('Gunmetal',    (0.24, 0.27, 0.31), roughness=0.34, metallic=0.78),
        'DarkSteel':   make_mat('DarkSteel',   (0.12, 0.14, 0.17), roughness=0.40, metallic=0.65),
        'BrushedSteel':make_mat('BrushedSteel',(0.68, 0.72, 0.77), roughness=0.26, metallic=0.88),
        'Chrome':      make_mat('Chrome',      (0.86, 0.89, 0.93), roughness=0.14, metallic=0.96),
        'Polymer':     make_mat('Polymer',     (0.15, 0.16, 0.19), roughness=0.58, metallic=0.06),
        'GripRubber':  make_mat('GripRubber',  (0.08, 0.09, 0.11), roughness=0.78, metallic=0.02),
        'WhiteShell':  make_mat('WhiteShell',  (0.90, 0.92, 0.95), roughness=0.30, metallic=0.08),
        'Obsidian':    make_mat('Obsidian',    (0.07, 0.06, 0.11), roughness=0.24, metallic=0.45),
        'Copper':      make_mat('Copper',      (0.82, 0.44, 0.22), roughness=0.28, metallic=0.88),
        'Brass':       make_mat('Brass',       (0.85, 0.68, 0.26), roughness=0.30, metallic=0.86),
        'Olive':       make_mat('Olive',       (0.26, 0.33, 0.22), roughness=0.48, metallic=0.18),
        'Slate':       make_mat('Slate',       (0.32, 0.38, 0.46), roughness=0.40, metallic=0.32),
        # Studio vibrant colors
        'Red':         make_mat('Red',         (0.88, 0.16, 0.16), roughness=0.34, metallic=0.10),
        'Crimson':     make_mat('Crimson',     (0.82, 0.09, 0.18), roughness=0.24, metallic=0.18,
                                emission=(0.70, 0.06, 0.14), emission_strength=0.35),
        'Green':       make_mat('Green',       (0.14, 0.76, 0.30), roughness=0.34, metallic=0.10),
        'Yellow':      make_mat('Yellow',      (0.96, 0.76, 0.08), roughness=0.32, metallic=0.12),
        'HazardYellow':make_mat('HazardYellow',(0.94, 0.64, 0.06), roughness=0.36, metallic=0.18),
        'Orange':      make_mat('Orange',      (0.95, 0.38, 0.06), roughness=0.34, metallic=0.18),
        'Blue':        make_mat('Blue',        (0.12, 0.46, 0.94), roughness=0.32, metallic=0.14),
        'IceBlue':     make_mat('IceBlue',     (0.54, 0.88, 1.00), roughness=0.14, metallic=0.10,
                                emission=(0.30, 0.78, 1.00), emission_strength=0.65),
        'Gold':        make_mat('Gold',        (0.98, 0.78, 0.16), roughness=0.22, metallic=0.88,
                                emission=(0.95, 0.72, 0.10), emission_strength=0.25),
        'CheckBlack':  make_mat('CheckBlack',  (0.08, 0.09, 0.11), roughness=0.38, metallic=0.12),
        'CheckWhite':  make_mat('CheckWhite',  (0.95, 0.96, 0.98), roughness=0.34, metallic=0.05),
        # Emissive accents
        'GlowCyan':    make_mat('GlowCyan',    (0.18, 0.92, 1.00), roughness=0.15, metallic=0.05,
                                emission=(0.18, 0.92, 1.00), emission_strength=2.6),
        'GlowBlue':    make_mat('GlowBlue',    (0.22, 0.58, 1.00), roughness=0.15, metallic=0.05,
                                emission=(0.22, 0.58, 1.00), emission_strength=2.8),
        'GlowGreen':   make_mat('GlowGreen',   (0.18, 0.96, 0.42), roughness=0.15, metallic=0.05,
                                emission=(0.18, 0.96, 0.42), emission_strength=2.4),
        'GlowOrange':  make_mat('GlowOrange',  (1.00, 0.44, 0.06), roughness=0.16, metallic=0.05,
                                emission=(1.00, 0.44, 0.06), emission_strength=2.8),
        'GlowRed':     make_mat('GlowRed',     (1.00, 0.14, 0.12), roughness=0.16, metallic=0.05,
                                emission=(1.00, 0.14, 0.12), emission_strength=2.6),
        'GlowAmber':   make_mat('GlowAmber',   (1.00, 0.76, 0.12), roughness=0.16, metallic=0.05,
                                emission=(1.00, 0.76, 0.12), emission_strength=2.4),
        'GlowViolet':  make_mat('GlowViolet',  (0.68, 0.22, 1.00), roughness=0.14, metallic=0.08,
                                emission=(0.68, 0.22, 1.00), emission_strength=3.0),
        'GemCyan':     make_mat('GemCyan',     (0.14, 0.74, 1.00), roughness=0.10, metallic=0.15,
                                emission=(0.10, 0.52, 0.95), emission_strength=0.55),
    }
    return scene, col, mats


# ==============================================================================
# STUDIO BMESH BUILDER TOOLKIT
# ==============================================================================
class StudioBuilder:
    def __init__(self, col, mats):
        self.col = col
        self.mats = mats
        self.objs = []
        self._idx = 0

    def _finish_bm(self, bm, mat_key, bevel=0.0, bevel_segs=1, smooth=True, weighted_normal=True):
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

    def box(self, mat_key, center, size, bevel=0.005, segs=1, rot=(0.0, 0.0, 0.0),
            taper_top=(1.0, 1.0), taper_bot=(1.0, 1.0), smooth=True):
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
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([verts[i] for i in f])
        xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs, smooth=smooth)

    def cylinder(self, mat_key, center, radius, depth, segs=14, axis='Z',
                 r_top=None, bevel=0.003, bevel_segs=1, rot=None, smooth=True):
        bm = bmesh.new()
        rt = radius if r_top is None else r_top
        bmesh.ops.create_cone(
            bm, cap_ends=True, cap_tris=False, segments=segs,
            radius1=radius, radius2=rt, depth=depth
        )
        if rot is not None:
            rot_m = Euler(rot, 'XYZ').to_matrix().to_4x4()
        elif axis == 'Y':
            rot_m = Matrix.Rotation(math.radians(-90.0), 4, 'X')
        elif axis == 'X':
            rot_m = Matrix.Rotation(math.radians(90.0), 4, 'Y')
        else:
            rot_m = Matrix.Identity(4)
        xform = Matrix.Translation(Vector(center)) @ rot_m
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=bevel_segs, smooth=smooth)

    def sphere(self, mat_key, center, radius, u_segs=14, v_segs=10, scale=(1.0, 1.0, 1.0), smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_uvsphere(bm, u_segments=u_segs, v_segments=v_segs, radius=radius)
        sm = Matrix.Diagonal((scale[0], scale[1], scale[2], 1.0))
        xform = Matrix.Translation(Vector(center)) @ sm
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=0.0, smooth=smooth)

    def torus(self, mat_key, center, major_r, minor_r, major_segs=24, minor_segs=10,
              axis='Z', rot=None, smooth=True):
        bm = bmesh.new()
        rings = []
        for i in range(major_segs):
            th = 2.0 * math.pi * i / major_segs
            ct, st = math.cos(th), math.sin(th)
            ring = []
            for j in range(minor_segs):
                ph = 2.0 * math.pi * j / minor_segs
                cp, sp = math.cos(ph), math.sin(ph)
                r = major_r + minor_r * cp
                ring.append(bm.verts.new((r * ct, r * st, minor_r * sp)))
            rings.append(ring)
        for i in range(major_segs):
            r0 = rings[i]
            r1 = rings[(i + 1) % major_segs]
            for j in range(minor_segs):
                jn = (j + 1) % minor_segs
                bm.faces.new((r0[j], r1[j], r1[jn], r0[jn]))
        if rot is not None:
            rot_m = Euler(rot, 'XYZ').to_matrix().to_4x4()
        elif axis == 'Y':
            rot_m = Matrix.Rotation(math.radians(90.0), 4, 'X')
        elif axis == 'X':
            rot_m = Matrix.Rotation(math.radians(90.0), 4, 'Y')
        else:
            rot_m = Matrix.Identity(4)
        xform = Matrix.Translation(Vector(center)) @ rot_m
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=0.0, smooth=smooth)

    def prism_ring(self, mat_key, center, outer_r, inner_r, depth, segs=6,
                   axis='Y', rot=None, bevel=0.002, smooth=True):
        """Polygonal hollow ring (great for sci-fi focusing rings, cryo emitters, hoops)."""
        bm = bmesh.new()
        hd = depth * 0.5
        bo, bi, to, ti = [], [], [], []
        for i in range(segs):
            a = 2.0 * math.pi * i / segs + math.pi / segs
            ca, sa = math.cos(a), math.sin(a)
            bo.append(bm.verts.new((outer_r * ca, outer_r * sa, -hd)))
            bi.append(bm.verts.new((inner_r * ca, inner_r * sa, -hd)))
            to.append(bm.verts.new((outer_r * ca, outer_r * sa,  hd)))
            ti.append(bm.verts.new((inner_r * ca, inner_r * sa,  hd)))
        for i in range(segs):
            ni = (i + 1) % segs
            bm.faces.new((bo[i], bo[ni], to[ni], to[i]))  # outer
            bm.faces.new((bi[ni], bi[i], ti[i], ti[ni]))  # inner
            bm.faces.new((to[i], to[ni], ti[ni], ti[i]))  # top
            bm.faces.new((bo[ni], bo[i], bi[i], bi[ni]))  # bot
        if rot is not None:
            rot_m = Euler(rot, 'XYZ').to_matrix().to_4x4()
        elif axis == 'Y':
            rot_m = Matrix.Rotation(math.radians(90.0), 4, 'X')
        elif axis == 'X':
            rot_m = Matrix.Rotation(math.radians(90.0), 4, 'Y')
        else:
            rot_m = Matrix.Identity(4)
        xform = Matrix.Translation(Vector(center)) @ rot_m
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=1, smooth=smooth)

    def extrude_2d(self, mat_key, pts, depth, axis='X', center=(0.0, 0.0, 0.0),
                   bevel=0.004, segs=1, rot=(0.0, 0.0, 0.0), smooth=True):
        """Extrude a 2D polygon along X, Y, or Z."""
        bm = bmesh.new()
        hd = depth * 0.5
        if axis == 'Z':
            bot = [bm.verts.new((x, y, -hd)) for x, y in pts]
            top = [bm.verts.new((x, y,  hd)) for x, y in pts]
        elif axis == 'Y':
            bot = [bm.verts.new((x, -hd, y)) for x, y in pts]
            top = [bm.verts.new((x,  hd, y)) for x, y in pts]
        else:  # 'X' -> pts are (y, z)
            bot = [bm.verts.new((-hd, x, y)) for x, y in pts]
            top = [bm.verts.new(( hd, x, y)) for x, y in pts]
        bm.faces.new(list(reversed(bot)))
        bm.faces.new(top)
        n = len(pts)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((bot[i], bot[ni], top[ni], top[i]))
        xform = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xform, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs, smooth=smooth)

    def tube(self, mat_key, points, radius, segs=10, smooth=True):
        """Swept cylindrical tube along 3D polyline."""
        bm = bmesh.new()
        pts = [Vector(p) for p in points]
        rings = []
        for idx, p in enumerate(pts):
            if idx == 0:
                t = (pts[1] - pts[0]).normalized()
            elif idx == len(pts) - 1:
                t = (pts[-1] - pts[-2]).normalized()
            else:
                t = ((pts[idx] - pts[idx - 1]).normalized() + (pts[idx + 1] - pts[idx]).normalized()).normalized()
            up = Vector((0, 0, 1)) if abs(t.z) < 0.92 else Vector((1, 0, 0))
            u = t.cross(up).normalized()
            v = t.cross(u).normalized()
            ring = []
            for s in range(segs):
                a = 2.0 * math.pi * s / segs
                ring.append(bm.verts.new(p + (u * math.cos(a) + v * math.sin(a)) * radius))
            rings.append(ring)
        for i in range(len(rings) - 1):
            r0, r1 = rings[i], rings[i + 1]
            for s in range(segs):
                sn = (s + 1) % segs
                bm.faces.new((r0[s], r0[sn], r1[sn], r1[s]))
        bm.faces.new(list(reversed(rings[0])))
        bm.faces.new(rings[-1])
        return self._finish_bm(bm, mat_key, bevel=0.0, smooth=smooth)

    def merge_by_material(self, prefix):
        by_mat = {}
        for mk, obj in self.objs:
            by_mat.setdefault(mk, []).append(obj)
        final_objs = []
        for mk, grp in by_mat.items():
            bpy.ops.object.select_all(action='DESELECT')
            for o in grp:
                o.select_set(True)
            bpy.context.view_layer.objects.active = grp[0]
            if len(grp) > 1:
                bpy.ops.object.join()
            merged = bpy.context.view_layer.objects.active
            merged.name = f'{prefix}_{mk}'
            merged.data.name = f'{prefix}_{mk}_Mesh'
            merged.data.materials.clear()
            merged.data.materials.append(self.mats[mk])
            merged.select_set(False)
            final_objs.append(merged)
        return final_objs


def export_glb(filename, final_objs, snap_base_z=True, center_xy=True):
    """Export GLB to public/models/studio/ and print verification stats."""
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
    dz_shift = -min_v.z if snap_base_z else 0.0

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

    total_tris = sum(sum(len(p.vertices) - 2 for p in o.data.polygons) for o in final_objs)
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
    # glTF dimensions: X = Blender X, Y = Blender Z, Z = -Blender Y
    gx = max_v.x - min_v.x
    gy = max_v.z - min_v.z
    gz = max_v.y - min_v.y
    print(f'[{filename:18s}] {total_tris:5d} tris | {size_kb:5.1f} KB | '
          f'glTF X={gx:.2f}m Y={gy:.2f}m Z={gz:.2f}m | '
          f'glTF_Y=[{min_v.z:+.2f},{max_v.z:+.2f}] glTF_Z=[{-max_v.y:+.2f},{-min_v.y:+.2f}]')
    return size_kb


# ==============================================================================
# SHARED GUN HELPERS (Blender +Y = barrel forward -> glTF -Z)
# ==============================================================================
def add_grip(b, y_top=-0.04, z_top=-0.025, height=0.115, width=0.044, depth=0.056,
             tilt=0.26, mat_grip='GripRubber', mat_base='DarkSteel'):
    """Ergonomic angled pistol grip centered near Z = -0.08."""
    cy = y_top - math.sin(tilt) * (height * 0.5)
    cz = z_top - math.cos(tilt) * (height * 0.5)
    b.box(mat_grip, (0.0, cy, cz), (width, depth, height), bevel=0.008, segs=1, rot=(-tilt, 0.0, 0.0))
    # Flared magwell baseplate
    by = y_top - math.sin(tilt) * height
    bz = z_top - math.cos(tilt) * height
    b.box(mat_base, (0.0, by, bz), (width + 0.008, depth + 0.012, 0.014), bevel=0.003, rot=(-tilt, 0.0, 0.0))
    # Trigger guard & trigger
    b.box(mat_base, (0.0, y_top + 0.044, z_top - 0.036), (0.014, 0.062, 0.009), bevel=0.002)
    b.box(mat_base, (0.0, y_top + 0.072, z_top - 0.018), (0.014, 0.010, 0.038), bevel=0.002)
    b.box('BrushedSteel', (0.0, y_top + 0.040, z_top - 0.016), (0.009, 0.012, 0.026), bevel=0.002, rot=(0.35, 0.0, 0.0))


def add_rail(b, y_center, length, z_top, width=0.028, notches=5, mat='DarkSteel'):
    """Top Picatinny rail with crisp slotted ribs."""
    b.box(mat, (0.0, y_center, z_top), (width, length, 0.010), bevel=0.002)
    if notches > 1:
        step = (length - 0.02) / notches
        y0 = y_center - (length - 0.02) * 0.5 + step * 0.5
        for i in range(notches):
            b.box(mat, (0.0, y0 + i * step, z_top + 0.006), (width + 0.004, step * 0.52, 0.006), bevel=0.001)


# ==============================================================================
# 12 STYLIZED BASEMENT GUNS (barrel -> +Y Blender = -Z glTF, len ~0.45-0.65m)
# ==============================================================================
def build_gun_pistol():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Sleek tactical sidearm (~0.45m long: Y from -0.15 to +0.30)
    # Lower polymer frame
    b.box('Polymer', (0.0, 0.04, -0.012), (0.052, 0.34, 0.044), bevel=0.007, segs=1)
    # Beveled upper gunmetal slide
    b.box('Gunmetal', (0.0, 0.05, 0.034), (0.056, 0.38, 0.054), bevel=0.009, segs=2, taper_top=(0.84, 0.96))
    # Slide serrations on sides
    for sx in (-1, 1):
        for i in range(4):
            b.box('DarkSteel', (sx * 0.029, -0.07 + i * 0.018, 0.034), (0.005, 0.008, 0.034), bevel=0.001)
        # Glowing cyan side trim strip
        b.box('GlowCyan', (sx * 0.028, 0.13, 0.034), (0.004, 0.09, 0.007), bevel=0.001)
    # Recessed brushed steel barrel + muzzle crown extending to Y=+0.30
    b.cylinder('BrushedSteel', (0.0, 0.255, 0.034), 0.018, 0.09, segs=12, axis='Y', bevel=0.002)
    b.cylinder('DarkSteel', (0.0, 0.298, 0.034), 0.011, 0.012, segs=10, axis='Y', bevel=0.001)
    # Under-barrel tactical laser module
    b.box('DarkSteel', (0.0, 0.16, -0.042), (0.038, 0.11, 0.028), bevel=0.004)
    b.cylinder('GlowCyan', (0.0, 0.217, -0.042), 0.008, 0.008, segs=10, axis='Y', bevel=0.001)
    # Glowing iron sights (front blade + twin rear dots)
    b.box('DarkSteel', (0.0, 0.215, 0.067), (0.012, 0.022, 0.016), bevel=0.002)
    b.box('GlowGreen', (0.0, 0.212, 0.072), (0.008, 0.012, 0.008), bevel=0.001)
    for sx in (-1, 1):
        b.box('DarkSteel', (sx * 0.015, -0.115, 0.067), (0.010, 0.018, 0.015), bevel=0.002)
        b.box('GlowGreen', (sx * 0.015, -0.123, 0.070), (0.006, 0.005, 0.007), bevel=0.001)
    # Rear hammer spur
    b.box('BrushedSteel', (0.0, -0.145, 0.022), (0.016, 0.024, 0.022), bevel=0.003, rot=(-0.4, 0.0, 0.0))
    add_grip(b, y_top=-0.065, z_top=-0.025, height=0.125, width=0.046, depth=0.062, tilt=0.26)
    export_glb('gun-pistol.glb', b.merge_by_material('GunPistol'), snap_base_z=False, center_xy=False)


def build_gun_smg():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Compact SMG (~0.49m long: Y from -0.20 to +0.29)
    # Main receiver block
    b.box('Gunmetal', (0.0, 0.02, 0.015), (0.062, 0.28, 0.078), bevel=0.008, segs=2)
    b.box('Orange', (0.0, 0.02, 0.036), (0.066, 0.16, 0.016), bevel=0.003)
    # Forward vented shroud & suppressor barrel
    b.box('Polymer', (0.0, 0.18, 0.015), (0.056, 0.09, 0.066), bevel=0.006)
    b.cylinder('DarkSteel', (0.0, 0.255, 0.018), 0.020, 0.085, segs=12, axis='Y', bevel=0.003)
    b.cylinder('BrushedSteel', (0.0, 0.292, 0.018), 0.014, 0.016, segs=10, axis='Y', bevel=0.001)
    # Extended stick magazine forward of grip
    b.box('DarkSteel', (0.0, 0.065, -0.095), (0.034, 0.044, 0.165), bevel=0.004, rot=(0.14, 0.0, 0.0))
    b.box('Orange', (0.0, 0.076, -0.175), (0.038, 0.048, 0.016), bevel=0.003, rot=(0.14, 0.0, 0.0))
    # Compact angled foregrip
    b.box('GripRubber', (0.0, 0.185, -0.052), (0.034, 0.038, 0.078), bevel=0.006, rot=(0.24, 0.0, 0.0))
    # Collapsible wire stock at rear (-Y)
    for sx in (-1, 1):
        b.cylinder('BrushedSteel', (sx * 0.024, -0.145, 0.022), 0.006, 0.10, segs=8, axis='Y', bevel=0.001)
    b.box('GripRubber', (0.0, -0.195, 0.004), (0.052, 0.022, 0.088), bevel=0.005)
    # Top rail + reflex holo sight
    add_rail(b, 0.05, 0.26, 0.058, width=0.030, notches=6)
    b.box('DarkSteel', (0.0, 0.03, 0.088), (0.042, 0.072, 0.044), bevel=0.005)
    b.box('GlowAmber', (0.0, 0.03, 0.090), (0.026, 0.010, 0.024), bevel=0.002)
    add_grip(b, y_top=-0.055, z_top=-0.020, height=0.115, width=0.044, depth=0.054, tilt=0.25)
    export_glb('gun-smg.glb', b.merge_by_material('GunSMG'), snap_base_z=False, center_xy=False)


def build_gun_shotgun():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Heavy pump-action tactical shotgun (~0.59m long: Y from -0.24 to +0.35)
    # Chunky steel receiver
    b.box('Gunmetal', (0.0, -0.01, 0.012), (0.068, 0.22, 0.076), bevel=0.008, segs=2)
    b.box('BrushedSteel', (0.034, 0.01, 0.022), (0.006, 0.068, 0.024), bevel=0.002)  # ejection port
    # Heavy upper barrel + ventilated top rib
    b.cylinder('DarkSteel', (0.0, 0.215, 0.032), 0.019, 0.27, segs=14, axis='Y', bevel=0.002)
    b.box('Gunmetal', (0.0, 0.20, 0.054), (0.018, 0.24, 0.012), bevel=0.002)
    b.box('GlowRed', (0.0, 0.335, 0.064), (0.010, 0.016, 0.010), bevel=0.002)  # front bead
    # Under-barrel magazine tube + barrel clamp
    b.cylinder('Gunmetal', (0.0, 0.205, -0.006), 0.017, 0.25, segs=12, axis='Y', bevel=0.002)
    b.box('BrushedSteel', (0.0, 0.315, 0.014), (0.042, 0.020, 0.066), bevel=0.003)
    # Ribbed pump-action forend (vibrant red-orange tactical polymer)
    b.box('Red', (0.0, 0.19, -0.012), (0.064, 0.145, 0.054), bevel=0.009, segs=2)
    for i in range(4):
        b.box('DarkSteel', (0.0, 0.14 + i * 0.032, -0.014), (0.068, 0.009, 0.056), bevel=0.001)
    # Side shell saddle with 4 red/brass shotgun shells
    b.box('DarkSteel', (-0.038, 0.00, 0.010), (0.010, 0.115, 0.036), bevel=0.002)
    for i in range(4):
        sy = -0.038 + i * 0.025
        b.cylinder('Red', (-0.046, sy, 0.016), 0.0085, 0.042, segs=10, axis='Z', bevel=0.001)
        b.cylinder('Brass', (-0.046, sy, -0.006), 0.009, 0.012, segs=10, axis='Z', bevel=0.001)
    # Heavy combat buttstock at -Y
    stock_pts = [(-0.11, 0.032), (-0.23, 0.020), (-0.235, -0.072), (-0.11, -0.022)]
    b.extrude_2d('Polymer', stock_pts, 0.048, axis='X', bevel=0.007, segs=1)
    b.box('GripRubber', (0.0, -0.238, -0.026), (0.052, 0.016, 0.096), bevel=0.004)
    add_grip(b, y_top=-0.085, z_top=-0.022, height=0.110, width=0.044, depth=0.052, tilt=0.30)
    export_glb('gun-shotgun.glb', b.merge_by_material('GunShotgun'), snap_base_z=False, center_xy=False)


def build_gun_rifle():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Sleek assault carbine (~0.60m long: Y from -0.24 to +0.36)
    # Two-tone tactical receiver
    b.box('Gunmetal', (0.0, 0.00, 0.022), (0.060, 0.24, 0.054), bevel=0.007, segs=2)
    b.box('Slate', (0.0, 0.00, -0.014), (0.056, 0.21, 0.036), bevel=0.005)
    # Vented octagonal handguard shroud
    b.box('Polymer', (0.0, 0.185, 0.016), (0.054, 0.165, 0.058), bevel=0.010, segs=1)
    for sx in (-1, 1):
        b.box('GlowGreen', (sx * 0.028, 0.185, 0.020), (0.004, 0.11, 0.008), bevel=0.001)
    # Barrel + aggressive slotted muzzle brake
    b.cylinder('DarkSteel', (0.0, 0.305, 0.022), 0.014, 0.10, segs=12, axis='Y', bevel=0.002)
    b.box('BrushedSteel', (0.0, 0.342, 0.022), (0.034, 0.044, 0.032), bevel=0.004)
    # Curved banana magazine
    b.box('DarkSteel', (0.0, 0.062, -0.072), (0.034, 0.054, 0.092), bevel=0.004, rot=(0.15, 0.0, 0.0))
    b.box('DarkSteel', (0.0, 0.082, -0.138), (0.034, 0.052, 0.072), bevel=0.004, rot=(0.35, 0.0, 0.0))
    # Tactical buttstock with cheek rest
    b.cylinder('DarkSteel', (0.0, -0.155, 0.022), 0.018, 0.09, segs=10, axis='Y', bevel=0.002)
    b.box('Polymer', (0.0, -0.205, 0.002), (0.048, 0.072, 0.094), bevel=0.007, taper_bot=(0.82, 0.78))
    b.box('GripRubber', (0.0, -0.242, 0.002), (0.050, 0.014, 0.096), bevel=0.003)
    # Top rail + tubular optic scope
    add_rail(b, 0.08, 0.34, 0.052, width=0.028, notches=7)
    for ry in (-0.035, 0.055):
        b.box('BrushedSteel', (0.0, ry, 0.072), (0.030, 0.018, 0.030), bevel=0.003)
    b.cylinder('DarkSteel', (0.0, 0.01, 0.094), 0.020, 0.16, segs=14, axis='Y', bevel=0.002)
    b.cylinder('Gunmetal', (0.0, 0.095, 0.094), 0.026, 0.040, segs=14, axis='Y', r_top=0.020, bevel=0.002)
    b.cylinder('GlowGreen', (0.0, 0.114, 0.094), 0.021, 0.006, segs=14, axis='Y', bevel=0.001)
    add_grip(b, y_top=-0.065, z_top=-0.022, height=0.115, width=0.044, depth=0.052, tilt=0.28)
    export_glb('gun-rifle.glb', b.merge_by_material('GunRifle'), snap_base_z=False, center_xy=False)


def build_gun_plasma():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Futuristic plasma rifle (~0.58m long: Y from -0.22 to +0.36)
    # Clean sci-fi white & dark-slate shell
    b.box('WhiteShell', (0.0, -0.03, 0.022), (0.076, 0.26, 0.088), bevel=0.014, segs=2, taper_top=(0.86, 0.94))
    b.box('Slate', (0.0, 0.02, -0.026), (0.062, 0.30, 0.042), bevel=0.008)
    # Open-core glowing cyan plasma canister in mid-body
    b.cylinder('GlowCyan', (0.0, 0.06, 0.026), 0.026, 0.13, segs=14, axis='Y', bevel=0.002)
    # 4 glowing copper/cyan accelerator coils along barrel
    for i in range(4):
        cy = 0.13 + i * 0.052
        b.prism_ring('Copper', (0.0, cy, 0.024), 0.038, 0.022, 0.020, segs=8, axis='Y', bevel=0.002)
        b.cylinder('GlowCyan', (0.0, cy + 0.024, 0.024), 0.016, 0.028, segs=12, axis='Y', bevel=0.001)
    # Split upper/lower magnetic containment rails
    b.box('WhiteShell', (0.0, 0.22, 0.064), (0.040, 0.25, 0.018), bevel=0.005)
    b.box('DarkSteel', (0.0, 0.22, -0.018), (0.042, 0.24, 0.020), bevel=0.005)
    # Flared plasma emitter muzzle
    b.prism_ring('BrushedSteel', (0.0, 0.345, 0.024), 0.040, 0.020, 0.032, segs=8, axis='Y', bevel=0.003)
    b.cylinder('GlowCyan', (0.0, 0.342, 0.024), 0.018, 0.018, segs=12, axis='Y', bevel=0.001)
    # Compact sci-fi rear energy stock
    b.box('WhiteShell', (0.0, -0.175, 0.002), (0.058, 0.085, 0.098), bevel=0.010, segs=2)
    b.box('GlowCyan', (0.0, -0.175, 0.024), (0.062, 0.045, 0.014), bevel=0.002)
    add_grip(b, y_top=-0.075, z_top=-0.024, height=0.112, width=0.046, depth=0.056, tilt=0.28)
    export_glb('gun-plasma.glb', b.merge_by_material('GunPlasma'), snap_base_z=False, center_xy=False)


def build_gun_rail():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Long twin-rail electromagnetic railgun (~0.64m long: Y from -0.22 to +0.42)
    # Sleek angular dark-titanium receiver
    b.box('DarkSteel', (0.0, -0.03, 0.018), (0.070, 0.26, 0.082), bevel=0.008, segs=2)
    b.box('BrushedSteel', (0.0, -0.02, 0.044), (0.074, 0.18, 0.022), bevel=0.004)
    # Twin long parallel horizontal electromagnetic rails (left/right X = +/-0.028)
    for sx in (-1, 1):
        b.box('Gunmetal', (sx * 0.030, 0.25, 0.024), (0.022, 0.34, 0.048), bevel=0.005)
        b.box('Chrome', (sx * 0.018, 0.25, 0.024), (0.006, 0.33, 0.020), bevel=0.001)
    # Glowing electric-blue central accelerator channel
    b.box('GlowBlue', (0.0, 0.25, 0.024), (0.018, 0.32, 0.014), bevel=0.002)
    # 5 angled accelerator fin-ribs along the twin rails
    for i in range(5):
        fy = 0.13 + i * 0.062
        b.box('BrushedSteel', (0.0, fy, 0.024), (0.092, 0.016, 0.068), bevel=0.003)
        b.box('GlowBlue', (0.0, fy, 0.058), (0.060, 0.008, 0.008), bevel=0.001)
    # Underslung capacitor bank
    b.cylinder('Slate', (0.0, 0.14, -0.034), 0.026, 0.15, segs=12, axis='Y', bevel=0.003)
    # Precision top holo-rangefinder optic
    b.box('DarkSteel', (0.0, 0.03, 0.082), (0.044, 0.11, 0.040), bevel=0.005)
    b.box('GlowBlue', (0.0, 0.086, 0.082), (0.028, 0.006, 0.022), bevel=0.001)
    # Heavy rear stabilizer stock
    b.box('Polymer', (0.0, -0.185, -0.002), (0.054, 0.078, 0.096), bevel=0.007)
    add_grip(b, y_top=-0.075, z_top=-0.022, height=0.112, width=0.046, depth=0.054, tilt=0.26)
    export_glb('gun-rail.glb', b.merge_by_material('GunRail'), snap_base_z=False, center_xy=False)


def build_gun_minigun():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # 6-barrel rotary gatling cannon (~0.63m long: Y from -0.22 to +0.41)
    # Heavy cylindrical armored motor housing
    b.cylinder('Gunmetal', (0.0, -0.04, 0.022), 0.068, 0.24, segs=16, axis='Y', bevel=0.008)
    b.cylinder('DarkSteel', (0.0, -0.165, 0.022), 0.058, 0.04, segs=14, axis='Y', bevel=0.005)
    for sx in (-1, 1):
        b.box('GlowAmber', (sx * 0.068, -0.04, 0.028), (0.006, 0.12, 0.014), bevel=0.001)
    # 6 distinct rotary barrels around central spindle
    ring_r = 0.036
    for i in range(6):
        a = 2.0 * math.pi * i / 6.0
        bx = math.cos(a) * ring_r
        bz = 0.022 + math.sin(a) * ring_r
        b.cylinder('BrushedSteel', (bx, 0.245, bz), 0.011, 0.33, segs=10, axis='Y', bevel=0.001)
    b.cylinder('DarkSteel', (0.0, 0.23, 0.022), 0.016, 0.30, segs=10, axis='Y', bevel=0.002)
    # 3 rotary barrel clamp discs
    for cy in (0.14, 0.27, 0.39):
        b.cylinder('DarkSteel', (0.0, cy, 0.022), 0.054, 0.018, segs=16, axis='Y', bevel=0.003)
        b.cylinder('HazardYellow', (0.0, cy, 0.022), 0.056, 0.007, segs=16, axis='Y', bevel=0.001)
    # Large underslung cylindrical ammo drum
    b.cylinder('Olive', (0.0, -0.02, -0.074), 0.056, 0.13, segs=16, axis='X', bevel=0.006)
    b.cylinder('Brass', (0.0, -0.02, -0.074), 0.059, 0.026, segs=16, axis='X', bevel=0.003)
    # Top arched chainsaw carry handle
    handle_pts = [
        (0.0, -0.12, 0.082), (0.0, -0.10, 0.135),
        (0.0,  0.06, 0.135), (0.0,  0.09, 0.082),
    ]
    b.tube('DarkSteel', handle_pts, radius=0.012, segs=10)
    # Rear trigger grip near Z = -0.08
    add_grip(b, y_top=-0.13, z_top=-0.024, height=0.112, width=0.048, depth=0.056, tilt=0.22)
    export_glb('gun-minigun.glb', b.merge_by_material('GunMinigun'), snap_base_z=False, center_xy=False)


def build_gun_flamer():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Heavy flamethrower (~0.58m long: Y from -0.20 to +0.38)
    # Industrial hazard-yellow & dark-steel receiver
    b.box('HazardYellow', (0.0, -0.01, 0.024), (0.074, 0.25, 0.082), bevel=0.010, segs=2)
    b.box('DarkSteel', (0.0, -0.01, -0.022), (0.062, 0.24, 0.026), bevel=0.004)
    # Wide perforated barrel heat shield + inner burner tube
    b.cylinder('Gunmetal', (0.0, 0.21, 0.028), 0.032, 0.22, segs=14, axis='Y', bevel=0.004)
    for cy in (0.14, 0.20, 0.26):
        b.cylinder('DarkSteel', (0.0, cy, 0.028), 0.035, 0.016, segs=14, axis='Y', bevel=0.002)
    # Flared igniter nozzle with glowing molten-orange core + curved pilot igniter
    b.cylinder('Copper', (0.0, 0.34, 0.028), 0.036, 0.055, segs=14, axis='Y', r_top=0.026, bevel=0.003)
    b.cylinder('GlowOrange', (0.0, 0.362, 0.028), 0.022, 0.018, segs=12, axis='Y', bevel=0.002)
    pilot_pts = [(0.0, 0.31, -0.012), (0.0, 0.365, -0.012), (0.0, 0.375, 0.010)]
    b.tube('BrushedSteel', pilot_pts, radius=0.006, segs=8)
    b.sphere('GlowOrange', (0.0, 0.378, 0.014), 0.010, u_segs=10, v_segs=8)
    # Chunky underslung pressurized fuel tank + feed hose
    b.cylinder('Red', (0.0, 0.14, -0.058), 0.044, 0.17, segs=14, axis='Y', bevel=0.010, bevel_segs=2)
    b.cylinder('BrushedSteel', (0.0, 0.055, -0.058), 0.046, 0.018, segs=14, axis='Y', bevel=0.002)
    b.cylinder('BrushedSteel', (0.0, 0.225, -0.058), 0.046, 0.018, segs=14, axis='Y', bevel=0.002)
    hose_pts = [(0.042, 0.08, -0.056), (0.062, 0.04, -0.032), (0.040, 0.00, 0.018)]
    b.tube('GripRubber', hose_pts, radius=0.009, segs=8)
    # Shoulder brace
    b.box('DarkSteel', (0.0, -0.17, 0.008), (0.050, 0.072, 0.088), bevel=0.006)
    add_grip(b, y_top=-0.085, z_top=-0.022, height=0.112, width=0.046, depth=0.054, tilt=0.25)
    export_glb('gun-flamer.glb', b.merge_by_material('GunFlamer'), snap_base_z=False, center_xy=False)


def build_gun_frost():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Cryo projector (~0.58m long: Y from -0.20 to +0.38)
    # Arctic-white & brushed steel sculpted body
    b.box('WhiteShell', (0.0, 0.01, 0.014), (0.074, 0.30, 0.078), bevel=0.012, segs=2)
    b.box('BrushedSteel', (0.0, 0.06, -0.022), (0.062, 0.26, 0.032), bevel=0.006)
    # Prominent top-mounted frosted ice-blue cryo canister
    b.cylinder('IceBlue', (0.0, 0.04, 0.076), 0.034, 0.18, segs=14, axis='Y', bevel=0.008)
    for cy in (-0.02, 0.04, 0.10):
        b.cylinder('BrushedSteel', (0.0, cy, 0.076), 0.037, 0.014, segs=14, axis='Y', bevel=0.002)
    # Barrel core + flared hexagonal crystal emitter
    b.cylinder('BrushedSteel', (0.0, 0.23, 0.018), 0.026, 0.16, segs=12, axis='Y', bevel=0.003)
    b.prism_ring('WhiteShell', (0.0, 0.32, 0.018), 0.048, 0.024, 0.046, segs=6, axis='Y', bevel=0.004)
    b.cylinder('GlowCyan', (0.0, 0.33, 0.018), 0.022, 0.030, segs=12, axis='Y', bevel=0.002)
    # 4 faceted glowing ice-crystal emitter prongs around muzzle
    for i in range(4):
        a = math.pi * 0.25 + i * math.pi * 0.5
        px, pz = math.cos(a) * 0.034, 0.018 + math.sin(a) * 0.034
        b.cylinder('IceBlue', (px, 0.356, pz), 0.011, 0.056, segs=5, axis='Y', r_top=0.002, bevel=0.0, smooth=False)
    # Rear coolant battery stock
    b.box('WhiteShell', (0.0, -0.165, 0.002), (0.056, 0.072, 0.090), bevel=0.008)
    b.box('GlowCyan', (0.0, -0.165, 0.024), (0.060, 0.036, 0.014), bevel=0.002)
    add_grip(b, y_top=-0.075, z_top=-0.022, height=0.112, width=0.046, depth=0.054, tilt=0.25)
    export_glb('gun-frost.glb', b.merge_by_material('GunFrost'), snap_base_z=False, center_xy=False)


def build_gun_swarm():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Micro-missile pod launcher (~0.56m long: Y from -0.22 to +0.34)
    # Bulky olive/slate rectangular launcher chassis
    b.box('Olive', (0.0, 0.06, 0.026), (0.112, 0.36, 0.112), bevel=0.012, segs=2)
    b.box('DarkSteel', (0.0, 0.245, 0.026), (0.118, 0.028, 0.118), bevel=0.006)
    b.box('HazardYellow', (0.0, 0.14, 0.026), (0.116, 0.028, 0.020), bevel=0.003)
    # 4-cell honeycombed/quad launch tubes with red-tipped warheads peeking out
    for sx in (-0.028, 0.028):
        for sz in (-0.002, 0.054):
            b.cylinder('DarkSteel', (sx, 0.265, sz), 0.023, 0.045, segs=12, axis='Y', bevel=0.002)
            b.cylinder('WhiteShell', (sx, 0.285, sz), 0.016, 0.035, segs=10, axis='Y', bevel=0.001)
            b.cylinder('Red', (sx, 0.318, sz), 0.016, 0.034, segs=10, axis='Y', r_top=0.003, bevel=0.001)
    # Side target-lock laser pod
    b.box('Slate', (0.074, 0.12, 0.034), (0.036, 0.14, 0.044), bevel=0.005)
    b.cylinder('GlowRed', (0.074, 0.192, 0.034), 0.012, 0.008, segs=10, axis='Y', bevel=0.001)
    # Top carry handle
    handle_pts = [(0.0, -0.06, 0.082), (0.0, -0.04, 0.126), (0.0, 0.12, 0.126), (0.0, 0.14, 0.082)]
    b.tube('DarkSteel', handle_pts, radius=0.011, segs=8)
    # Rear exhaust vent & shoulder pad
    b.box('DarkSteel', (0.0, -0.155, 0.020), (0.088, 0.09, 0.088), bevel=0.008)
    b.box('GripRubber', (0.0, -0.205, 0.006), (0.076, 0.022, 0.100), bevel=0.005)
    add_grip(b, y_top=-0.055, z_top=-0.024, height=0.110, width=0.048, depth=0.056, tilt=0.24)
    export_glb('gun-swarm.glb', b.merge_by_material('GunSwarm'), snap_base_z=False, center_xy=False)


def build_gun_saw():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Industrial rotary buzzsaw launcher (~0.57m long: Y from -0.20 to +0.37)
    # Heavy orange & gunmetal power-tool chassis
    b.box('Orange', (0.0, -0.01, 0.022), (0.078, 0.26, 0.092), bevel=0.010, segs=2)
    b.box('DarkSteel', (0.0, 0.00, 0.068), (0.062, 0.18, 0.020), bevel=0.004)
    # Twin forked front launch arms cradling the saw disc
    for sx in (-1, 1):
        b.box('Gunmetal', (sx * 0.036, 0.195, 0.022), (0.020, 0.20, 0.044), bevel=0.004)
        b.box('HazardYellow', (sx * 0.046, 0.24, 0.022), (0.008, 0.09, 0.018), bevel=0.002)
    # Large serrated spinning steel buzzsaw blade disc (horizontal plane, protruding forward!)
    blade_pts = []
    n_teeth = 14
    r_out, r_in = 0.098, 0.074
    for i in range(n_teeth):
        a0 = 2.0 * math.pi * i / n_teeth
        a1 = a0 + 0.35 * (2.0 * math.pi / n_teeth)
        blade_pts.append((r_out * math.cos(a0), r_out * math.sin(a0)))
        blade_pts.append((r_in * math.cos(a1), r_in * math.sin(a1)))
    b.extrude_2d('Chrome', blade_pts, 0.010, axis='Z', center=(0.0, 0.275, 0.022), bevel=0.001, smooth=False)
    # Glowing crimson-hot center hub
    b.cylinder('GlowRed', (0.0, 0.275, 0.022), 0.030, 0.018, segs=12, axis='Z', bevel=0.002)
    # Rear motor housing & heavy grip
    b.box('DarkSteel', (0.0, -0.16, 0.010), (0.064, 0.072, 0.086), bevel=0.007)
    add_grip(b, y_top=-0.075, z_top=-0.024, height=0.112, width=0.048, depth=0.056, tilt=0.25)
    export_glb('gun-saw.glb', b.merge_by_material('GunSaw'), snap_base_z=False, center_xy=False)


def build_gun_voidray():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Dark-matter void beam cannon (~0.63m long: Y from -0.21 to +0.42)
    # Sleek obsidian & chrome alien-tech body
    b.box('Obsidian', (0.0, -0.04, 0.020), (0.076, 0.26, 0.088), bevel=0.012, segs=2, taper_top=(0.82, 0.94))
    b.box('Chrome', (0.0, -0.02, 0.064), (0.032, 0.20, 0.016), bevel=0.004)
    # Open emitter cradle arms extending forward
    for sz in (-0.034, 0.072):
        b.box('Obsidian', (0.0, 0.16, sz), (0.034, 0.22, 0.018), bevel=0.004)
    # Central levitating dark-matter violet core orb
    b.sphere('GlowViolet', (0.0, 0.13, 0.020), 0.032, u_segs=14, v_segs=10)
    # 3 progressively smaller floating hexagonal prism focusing rings along +Y
    ring_specs = [
        (0.22, 0.058, 0.038, 0.022),
        (0.31, 0.048, 0.030, 0.020),
        (0.39, 0.038, 0.022, 0.018),
    ]
    for ry, ro, ri, rd in ring_specs:
        b.prism_ring('Obsidian', (0.0, ry, 0.020), ro, ri, rd, segs=6, axis='Y', bevel=0.002)
        b.prism_ring('GlowViolet', (0.0, ry, 0.020), ri + 0.004, ri - 0.003, rd + 0.004, segs=6, axis='Y', bevel=0.001)
    # Central thin void-beam core rod
    b.cylinder('GlowViolet', (0.0, 0.27, 0.020), 0.008, 0.24, segs=10, axis='Y', bevel=0.001)
    # Angular sci-fi rear fin stock
    b.box('Obsidian', (0.0, -0.175, 0.006), (0.054, 0.074, 0.096), bevel=0.008)
    b.box('GlowViolet', (0.0, -0.175, 0.028), (0.058, 0.038, 0.012), bevel=0.002)
    add_grip(b, y_top=-0.075, z_top=-0.022, height=0.112, width=0.046, depth=0.054, tilt=0.28)
    export_glb('gun-voidray.glb', b.merge_by_material('GunVoidray'), snap_base_z=False, center_xy=False)


# ==============================================================================
# 15 PARKOUR & TARGET PROPS (base at Z=0 Blender -> Y=0 glTF, centered X=0, Y=0)
# ==============================================================================
def build_pk_flag(filename, color_mat, glow_mat, height=2.4, pennant=False):
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Weighted studio circular baseplate with glowing accent ring
    b.cylinder('DarkSteel', (0.0, 0.0, 0.055), 0.34, 0.11, segs=16, axis='Z', r_top=0.26, bevel=0.014)
    b.cylinder(color_mat, (0.0, 0.0, 0.125), 0.22, 0.05, segs=16, axis='Z', r_top=0.16, bevel=0.008)
    # Tapered metallic flagpole
    pole_h = height - 0.20
    b.cylinder('BrushedSteel', (0.0, 0.0, 0.12 + pole_h * 0.5), 0.042, pole_h, segs=12, axis='Z', r_top=0.028, bevel=0.004)
    # Finial collar & glowing top orb
    b.cylinder('Chrome', (0.0, 0.0, height - 0.11), 0.052, 0.04, segs=12, axis='Z', bevel=0.004)
    b.sphere(glow_mat, (0.0, 0.0, height - 0.045), 0.075, u_segs=14, v_segs=10)
    # Stylized waving flag banner (extruded along Y, extending in +X)
    fz = height - 0.56
    if pennant:
        # Long tapered championship pennant for pk-flag-blue
        pts = [(0.03, fz + 0.36), (1.18, fz + 0.12), (0.03, fz - 0.24)]
        b.extrude_2d(color_mat, pts, 0.042, axis='Y', bevel=0.008)
        stripe = [(0.04, fz + 0.14), (0.78, fz + 0.07), (0.04, fz - 0.02)]
        b.extrude_2d('WhiteShell', stripe, 0.048, axis='Y', bevel=0.004)
    else:
        # Crisp notched waving banner flag
        pts = [
            (0.03, fz + 0.34), (0.98, fz + 0.30),
            (0.80, fz + 0.04), (0.98, fz - 0.22),
            (0.03, fz - 0.26),
        ]
        b.extrude_2d(color_mat, pts, 0.042, axis='Y', bevel=0.008)
        # Clean vertical white accent stripe
        b.box('WhiteShell', (0.24, 0.0, fz + 0.04), (0.11, 0.050, 0.54), bevel=0.005)
    # Pole mounting rings
    for rz in (fz + 0.26, fz - 0.18):
        b.cylinder('Chrome', (0.0, 0.0, rz), 0.048, 0.035, segs=12, axis='Z', bevel=0.003)
    export_glb(filename, b.merge_by_material(filename.replace('.glb', '')), snap_base_z=True, center_xy=False)


def build_pk_finish():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Grand Parkour Finish Gate (~3.6m W x 3.6m H x 0.65m D)
    half_w = 1.65
    for sx in (-1, 1):
        px = sx * half_w
        # Heavy pedestal base
        b.box('DarkSteel', (px, 0.0, 0.16), (0.56, 0.64, 0.32), bevel=0.025, segs=2, taper_top=(0.86, 0.86))
        b.box('Yellow', (px, 0.0, 0.34), (0.46, 0.52, 0.08), bevel=0.010)
        # Tall sleek column
        b.box('WhiteShell', (px, 0.0, 1.72), (0.34, 0.38, 2.72), bevel=0.022, segs=2)
        b.box('GlowCyan', (px, 0.0, 1.72), (0.36, 0.08, 2.20), bevel=0.006)
        # Column top cap
        b.box('DarkSteel', (px, 0.0, 3.12), (0.44, 0.48, 0.16), bevel=0.016)
    # Overhead finish header beam
    b.box('DarkSteel', (0.0, 0.0, 3.18), (3.82, 0.44, 0.56), bevel=0.025, segs=2)
    b.box('Yellow', (0.0, 0.0, 3.48), (3.86, 0.48, 0.09), bevel=0.012)
    b.box('Yellow', (0.0, 0.0, 2.88), (3.86, 0.48, 0.09), bevel=0.012)
    # Crisp 3D checkered finish tiles on both front & back faces (12 cols x 2 rows)
    cols, rows = 12, 2
    tile_w, tile_h = 0.28, 0.22
    x0 = -(cols - 1) * tile_w * 0.5
    z0 = 3.18 - (rows - 1) * tile_h * 0.5
    for c in range(cols):
        for r in range(rows):
            mat = 'CheckWhite' if (c + r) % 2 == 0 else 'CheckBlack'
            b.box(mat, (x0 + c * tile_w, 0.0, z0 + r * tile_h), (tile_w - 0.01, 0.47, tile_h - 0.01), bevel=0.006)
    # Crowning golden emblem crest on top center
    b.cylinder('Gold', (0.0, 0.0, 3.66), 0.24, 0.12, segs=10, axis='Y', bevel=0.014)
    b.sphere('GlowAmber', (0.0, 0.0, 3.66), 0.12, u_segs=12, v_segs=8)
    export_glb('pk-finish.glb', b.merge_by_material('PkFinish'), snap_base_z=True, center_xy=True)


def build_pk_diamond():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Faceted sapphire-cyan studio diamond (~0.95m tall, sharp crystal facets)
    bm = bmesh.new()
    segs = 8
    r_girdle = 0.36
    r_crown = 0.22
    z_bot, z_girdle, z_crown = 0.0, 0.62, 0.95
    v_bot = bm.verts.new((0.0, 0.0, z_bot))
    girdle = []
    crown = []
    for i in range(segs):
        a = 2.0 * math.pi * i / segs
        girdle.append(bm.verts.new((r_girdle * math.cos(a), r_girdle * math.sin(a), z_girdle)))
        crown.append(bm.verts.new((r_crown * math.cos(a), r_crown * math.sin(a), z_crown)))
    for i in range(segs):
        ni = (i + 1) % segs
        bm.faces.new((v_bot, girdle[ni], girdle[i]))
        bm.faces.new((girdle[i], girdle[ni], crown[ni], crown[i]))
    bm.faces.new(crown)
    b._finish_bm(bm, 'GemCyan', bevel=0.008, bevel_segs=1, smooth=False, weighted_normal=False)
    # Subtle glowing inner core & top specular rim
    b.cylinder('GlowCyan', (0.0, 0.0, 0.62), 0.375, 0.025, segs=8, axis='Z', bevel=0.003, smooth=False)
    export_glb('pk-diamond.glb', b.merge_by_material('PkDiamond'), snap_base_z=True, center_xy=True)


def build_pk_star():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Puffy beveled 5-pointed golden studio star (~1.10m tall)
    pts = []
    r_out, r_in = 0.56, 0.25
    for i in range(10):
        a = math.pi * 0.5 + i * math.pi / 5.0
        r = r_out if i % 2 == 0 else r_in
        pts.append((r * math.cos(a), r * math.sin(a)))
    b.extrude_2d('Gold', pts, 0.24, axis='Y', center=(0.0, 0.0, 0.52), bevel=0.045, segs=2)
    # Inner glowing warm-gold relief star
    pts_in = [(x * 0.58, z * 0.58) for x, z in pts]
    b.extrude_2d('GlowAmber', pts_in, 0.28, axis='Y', center=(0.0, 0.0, 0.52), bevel=0.018, segs=1)
    export_glb('pk-star.glb', b.merge_by_material('PkStar'), snap_base_z=True, center_xy=True)


def build_pk_arrow():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Directional Parkour Arrow Stand (~2.0m tall)
    b.cylinder('DarkSteel', (0.0, 0.0, 0.06), 0.36, 0.12, segs=16, axis='Z', r_top=0.28, bevel=0.014)
    b.cylinder('BrushedSteel', (0.0, 0.0, 0.72), 0.055, 1.24, segs=12, axis='Z', bevel=0.005)
    b.box('DarkSteel', (0.0, 0.0, 1.38), (0.20, 0.16, 0.16), bevel=0.012)
    # Bold 3D beveled arrow sign pointing +X
    arrow_pts = [
        (-0.56, 1.46), (0.06, 1.46), (0.06, 1.24),
        ( 0.64, 1.66), (0.06, 2.08), (0.06, 1.86),
        (-0.56, 1.86),
    ]
    b.extrude_2d('Yellow', arrow_pts, 0.12, axis='Y', bevel=0.020, segs=2)
    # Glowing inner chevron inlay
    inlay_pts = [
        (-0.42, 1.56), (0.14, 1.56), (0.14, 1.42),
        ( 0.46, 1.66), (0.14, 1.90), (0.14, 1.76),
        (-0.42, 1.76),
    ]
    b.extrude_2d('GlowAmber', inlay_pts, 0.138, axis='Y', bevel=0.008, segs=1)
    export_glb('pk-arrow.glb', b.merge_by_material('PkArrow'), snap_base_z=True, center_xy=True)


def build_pk_hoop():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Large Stylized Parkour Jump Hoop (~4.7m tall)
    # Heavy dual-foot base pedestal
    b.box('DarkSteel', (0.0, 0.0, 0.14), (1.70, 0.72, 0.28), bevel=0.030, segs=2, taper_top=(0.88, 0.85))
    b.box('WhiteShell', (0.0, 0.0, 0.44), (0.82, 0.46, 0.36), bevel=0.024, segs=2)
    # Main big circular cobalt-blue hoop (center Z = 2.68, major_r = 1.90, minor_r = 0.14 -> top = 4.72)
    cz, mr = 2.68, 1.90
    b.torus('Blue', (0.0, 0.0, cz), mr, 0.14, major_segs=32, minor_segs=10, axis='Y')
    # Inner glowing cyan energy ring
    b.torus('GlowCyan', (0.0, 0.0, cz), mr - 0.13, 0.045, major_segs=32, minor_segs=8, axis='Y')
    # 4 cardinal metallic clamp collars
    for a in (0.0, math.pi * 0.5, math.pi, math.pi * 1.5):
        cx = math.cos(a) * mr
        cz_c = cz + math.sin(a) * mr
        b.box('WhiteShell', (cx, 0.0, cz_c), (0.34, 0.34, 0.34), bevel=0.025, rot=(0.0, a, 0.0))
    export_glb('pk-hoop.glb', b.merge_by_material('PkHoop'), snap_base_z=True, center_xy=True)


def build_pk_arch():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Tall Stylized Parkour Hub Arch (~4.7m tall, ~3.8m wide)
    half_w = 1.65
    col_h = 2.75
    for sx in (-1, 1):
        px = sx * half_w
        b.box('DarkSteel', (px, 0.0, 0.18), (0.72, 0.72, 0.36), bevel=0.030, segs=2, taper_top=(0.86, 0.86))
        b.box('Yellow', (px, 0.0, 0.36 + col_h * 0.5), (0.46, 0.48, col_h), bevel=0.028, segs=2)
        b.box('WhiteShell', (px, 0.0, 1.65), (0.50, 0.52, 0.18), bevel=0.014)
    # Semicircular arch span constructed cleanly from 12 beveled segments
    n_seg = 12
    arch_r = half_w
    z_spring = 0.36 + col_h - 0.06
    for i in range(n_seg):
        a0 = math.pi * i / n_seg
        a1 = math.pi * (i + 1) / n_seg
        am = 0.5 * (a0 + a1)
        seg_len = arch_r * (a1 - a0) * 1.08
        cx = math.cos(am) * arch_r
        cz = z_spring + math.sin(am) * arch_r
        b.box('Yellow', (cx, 0.0, cz), (0.44, 0.46, seg_len), bevel=0.022, rot=(0.0, am, 0.0))
        b.box('GlowAmber', (math.cos(am) * (arch_r - 0.22), 0.0, z_spring + math.sin(am) * (arch_r - 0.22)),
              (0.06, 0.16, seg_len * 0.92), bevel=0.008, rot=(0.0, am, 0.0))
    # Keystone crown block at top
    b.box('WhiteShell', (0.0, 0.0, z_spring + arch_r + 0.04), (0.52, 0.56, 0.42), bevel=0.026, segs=2)
    export_glb('pk-arch.glb', b.merge_by_material('PkArch'), snap_base_z=True, center_xy=True)


def build_pk_rail():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Straight padded parkour safety railing (~2.0m W x 1.0m H)
    for sx in (-0.86, 0.86):
        b.cylinder('DarkSteel', (sx, 0.0, 0.04), 0.13, 0.08, segs=12, axis='Z', bevel=0.008)
        b.cylinder('BrushedSteel', (sx, 0.0, 0.46), 0.052, 0.82, segs=12, axis='Z', bevel=0.004)
    # Lower metallic crossbar
    b.cylinder('BrushedSteel', (0.0, 0.0, 0.42), 0.036, 1.72, segs=10, axis='X', bevel=0.003)
    # Thick royal-blue padded top bumper rail
    b.cylinder('Blue', (0.0, 0.0, 0.89), 0.105, 1.92, segs=14, axis='X', bevel=0.018, bevel_segs=2)
    for sx in (-0.96, 0.96):
        b.cylinder('WhiteShell', (sx, 0.0, 0.89), 0.112, 0.08, segs=14, axis='X', bevel=0.012)
    export_glb('pk-rail.glb', b.merge_by_material('PkRail'), snap_base_z=True, center_xy=True)


def build_pk_barrier():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Stylized Parkour Obstacle Barrier (~2.0m W x 1.0m H x 0.65m D)
    for sx in (-0.78, 0.78):
        # Sturdy dark-steel A-frame legs
        b.box('DarkSteel', (sx, 0.0, 0.05), (0.14, 0.64, 0.10), bevel=0.012)
        b.box('DarkSteel', (sx, -0.15, 0.48), (0.10, 0.10, 0.86), bevel=0.010, rot=(0.24, 0.0, 0.0))
        b.box('DarkSteel', (sx,  0.15, 0.48), (0.10, 0.10, 0.86), bevel=0.010, rot=(-0.24, 0.0, 0.0))
        # Top corner amber warning beacons
        b.cylinder('DarkSteel', (sx, 0.0, 0.90), 0.075, 0.06, segs=12, axis='Z', bevel=0.005)
        b.sphere('GlowAmber', (sx, 0.0, 0.955), 0.062, u_segs=12, v_segs=8)
    # Bold horizontal red-and-white striped barrier board (5 alternating segments)
    seg_w = 0.38
    for i in range(5):
        cx = (i - 2) * seg_w
        mat = 'Red' if i % 2 == 0 else 'WhiteShell'
        b.box(mat, (cx, 0.0, 0.62), (seg_w - 0.005, 0.18, 0.44), bevel=0.014, segs=1)
    # Top & bottom steel trim rails
    b.box('DarkSteel', (0.0, 0.0, 0.85), (1.96, 0.21, 0.05), bevel=0.008)
    b.box('DarkSteel', (0.0, 0.0, 0.39), (1.96, 0.21, 0.05), bevel=0.008)
    export_glb('pk-barrier.glb', b.merge_by_material('PkBarrier'), snap_base_z=True, center_xy=True)


def build_pk_heart():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Plump beveled 3D studio heart (~0.80m tall)
    pts = []
    n = 28
    for i in range(n):
        t = 2.0 * math.pi * i / n
        x = 16.0 * (math.sin(t) ** 3)
        z = 13.0 * math.cos(t) - 5.0 * math.cos(2 * t) - 2.0 * math.cos(3 * t) - math.cos(4 * t)
        pts.append((x * 0.026, z * 0.026 + 0.44))
    b.extrude_2d('Crimson', pts, 0.24, axis='Y', bevel=0.065, segs=2)
    export_glb('pk-heart.glb', b.merge_by_material('PkHeart'), snap_base_z=True, center_xy=True)


def build_pk_power():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Bold 3D beveled golden-yellow lightning bolt power-up (~1.0m tall)
    bolt_pts = [
        (-0.08, 0.00), ( 0.30, 0.52), ( 0.05, 0.52),
        ( 0.22, 1.00), (-0.26, 0.44), ( 0.00, 0.44),
    ]
    b.extrude_2d('Gold', bolt_pts, 0.16, axis='Y', bevel=0.024, segs=2)
    # Bright glowing core inlay
    in_pts = [(x * 0.62, 0.50 + (z - 0.50) * 0.68) for x, z in bolt_pts]
    b.extrude_2d('GlowAmber', in_pts, 0.185, axis='Y', bevel=0.008, segs=1)
    export_glb('pk-power.glb', b.merge_by_material('PkPower'), snap_base_z=True, center_xy=True)


def build_target_board():
    _, col, mats = reset_scene()
    b = StudioBuilder(col, mats)
    # Crisp Basement Shooting Range Target Board (~1.10m tall)
    # Sturdy dark-steel T-base stand with rear angled brace
    b.box('DarkSteel', (0.0, 0.0, 0.035), (0.64, 0.14, 0.07), bevel=0.010)
    b.box('DarkSteel', (0.0, -0.14, 0.035), (0.14, 0.44, 0.07), bevel=0.010)
    b.cylinder('BrushedSteel', (0.0, 0.0, 0.34), 0.036, 0.58, segs=12, axis='Z', bevel=0.004)
    b.box('DarkSteel', (0.0, -0.16, 0.26), (0.055, 0.055, 0.46), bevel=0.006, rot=(-0.58, 0.0, 0.0))
    # Thick circular target board centered at Z = 0.72 (radius 0.38 -> top 1.10)
    cz = 0.72
    b.cylinder('DarkSteel', (0.0, 0.0, cz), 0.385, 0.070, segs=24, axis='Y', bevel=0.008)
    # Concentric stepped bullseye rings (visible from both +Y and -Y!)
    rings = [
        ('Red',        0.355, 0.084),
        ('WhiteShell', 0.275, 0.094),
        ('Red',        0.195, 0.104),
        ('WhiteShell', 0.120, 0.114),
        ('GlowRed',    0.058, 0.126),
    ]
    for mat, rad, dep in rings:
        b.cylinder(mat, (0.0, 0.0, cz), rad, dep, segs=24, axis='Y', bevel=0.003)
    export_glb('target-board.glb', b.merge_by_material('TargetBoard'), snap_base_z=True, center_xy=True)


# ==============================================================================
# MAIN
# ==============================================================================
if __name__ == '__main__':
    print('=== Building 12 Studio Basement Guns + 15 Parkour/Target Props (Blender 5.x) ===')
    # 12 Guns
    build_gun_pistol()
    build_gun_smg()
    build_gun_shotgun()
    build_gun_rifle()
    build_gun_plasma()
    build_gun_rail()
    build_gun_minigun()
    build_gun_flamer()
    build_gun_frost()
    build_gun_swarm()
    build_gun_saw()
    build_gun_voidray()

    # 15 Parkour & Target Props
    build_pk_flag('pk-flag-red.glb',    'Red',    'GlowRed',   height=2.4, pennant=False)
    build_pk_flag('pk-flag-green.glb',  'Green',  'GlowGreen', height=2.4, pennant=False)
    build_pk_flag('pk-flag-yellow.glb', 'Yellow', 'GlowAmber', height=2.6, pennant=False)
    build_pk_flag('pk-flag-blue.glb',   'Blue',   'GlowCyan',  height=3.0, pennant=True)
    build_pk_finish()
    build_pk_diamond()
    build_pk_star()
    build_pk_arrow()
    build_pk_hoop()
    build_pk_arch()
    build_pk_rail()
    build_pk_barrier()
    build_pk_heart()
    build_pk_power()
    build_target_board()
    print('=== ALL 27 STUDIO MODELS EXPORTED ===')
