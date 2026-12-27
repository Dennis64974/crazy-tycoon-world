# Blender 5.x procedural Studio City Asset Suite for Crazy Tycoon World.
# Run:
#   "C:\Program Files (x86)\Steam\steamapps\common\Blender\blender.exe" --background --python scripts/make-studio-city-blender.py
#
# Exports 36 cohesive, clean, beveled, smooth-shaded PBR .glb models into:
#   public/models/studio/
#
# All exports:
#   - glTF 2.0 binary (.glb), Y-up (export_yup=True)
#   - Centered at X = 0, Z = 0, base sitting cleanly at Y = 0
#   - Zero external textures (100% self-contained Principled BSDF PBR)
#   - Lightweight (~10-80 KB each), merged by material for minimal draw calls
#
# Coordinate convention (Blender Z-up -> glTF Y-up):
#   Blender +X -> glTF +X
#   Blender +Y -> glTF -Z
#   Blender +Z -> glTF +Y (up)

import math
import os
import bpy
import bmesh
from mathutils import Vector, Matrix, Euler

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..'))
OUT_DIR = os.path.join(ROOT, 'public', 'models', 'studio')
os.makedirs(OUT_DIR, exist_ok=True)


# ==============================================================================
# COHESIVE STUDIO PBR MATERIAL PALETTE
# ==============================================================================
PALETTE = {
    # Car paints (glossy studio clearcoat lacquer)
    'CarBlue':      ((0.14, 0.42, 0.82), 0.22, 0.30, None, 0.0),
    'CarRed':       ((0.84, 0.14, 0.16), 0.20, 0.35, None, 0.0),
    'CarNavy':      ((0.15, 0.23, 0.36), 0.24, 0.32, None, 0.0),
    'CarYellow':    ((0.95, 0.72, 0.08), 0.22, 0.22, None, 0.0),
    'CarWhite':     ((0.92, 0.94, 0.96), 0.24, 0.15, None, 0.0),
    'CarMint':      ((0.16, 0.66, 0.62), 0.24, 0.22, None, 0.0),
    'CarBlack':     ((0.08, 0.09, 0.11), 0.22, 0.35, None, 0.0),
    'CarOrange':    ((0.90, 0.42, 0.10), 0.24, 0.25, None, 0.0),

    # Automotive details
    'GlassTint':    ((0.10, 0.16, 0.24), 0.08, 0.65, None, 0.0),
    'Rubber':       ((0.07, 0.075, 0.085), 0.82, 0.02, None, 0.0),
    'Chrome':       ((0.84, 0.87, 0.90), 0.18, 0.92, None, 0.0),
    'DarkTrim':     ((0.14, 0.15, 0.18), 0.50, 0.20, None, 0.0),
    'Headlight':    ((1.00, 0.96, 0.84), 0.12, 0.05, (1.00, 0.95, 0.80), 2.4),
    'Taillight':    ((0.95, 0.10, 0.10), 0.15, 0.05, (0.98, 0.12, 0.10), 2.0),
    'SirenRed':     ((0.98, 0.12, 0.14), 0.14, 0.05, (1.00, 0.14, 0.16), 2.8),
    'SirenBlue':    ((0.12, 0.46, 1.00), 0.14, 0.05, (0.14, 0.50, 1.00), 2.8),
    'AmberGlow':    ((1.00, 0.66, 0.08), 0.16, 0.05, (1.00, 0.68, 0.10), 2.2),
    'GreenGlow':    ((0.12, 0.92, 0.34), 0.16, 0.05, (0.14, 0.95, 0.36), 2.2),
    'LampGlow':     ((1.00, 0.93, 0.76), 0.15, 0.00, (1.00, 0.92, 0.72), 2.6),
    'WindowWarm':   ((0.96, 0.84, 0.56), 0.16, 0.15, (0.96, 0.82, 0.50), 0.9),
    'WindowCool':   ((0.28, 0.46, 0.62), 0.12, 0.50, (0.35, 0.58, 0.76), 0.25),

    # Architecture & industrial
    'StuccoCream':  ((0.92, 0.89, 0.82), 0.68, 0.02, None, 0.0),
    'StuccoSage':   ((0.68, 0.78, 0.74), 0.64, 0.04, None, 0.0),
    'StuccoSand':   ((0.88, 0.80, 0.68), 0.66, 0.02, None, 0.0),
    'StuccoWhite':  ((0.94, 0.95, 0.96), 0.55, 0.04, None, 0.0),
    'RoofTerra':    ((0.72, 0.30, 0.20), 0.62, 0.06, None, 0.0),
    'RoofSlate':    ((0.22, 0.27, 0.34), 0.52, 0.18, None, 0.0),
    'RoofCoral':    ((0.82, 0.38, 0.28), 0.55, 0.08, None, 0.0),
    'Concrete':     ((0.64, 0.66, 0.68), 0.78, 0.04, None, 0.0),
    'ConcreteDark': ((0.40, 0.43, 0.46), 0.76, 0.06, None, 0.0),
    'Brick':        ((0.62, 0.26, 0.20), 0.78, 0.02, None, 0.0),
    'WoodWarm':     ((0.56, 0.34, 0.18), 0.66, 0.02, None, 0.0),
    'WoodDark':     ((0.34, 0.21, 0.12), 0.70, 0.02, None, 0.0),
    'SteelLight':   ((0.72, 0.76, 0.80), 0.32, 0.82, None, 0.0),
    'SteelMid':     ((0.46, 0.51, 0.57), 0.38, 0.78, None, 0.0),
    'SteelDark':    ((0.20, 0.23, 0.27), 0.42, 0.72, None, 0.0),
    'IndBlue':      ((0.16, 0.38, 0.64), 0.42, 0.28, None, 0.0),
    'IndOrange':    ((0.84, 0.34, 0.14), 0.42, 0.22, None, 0.0),
    'IndGreen':     ((0.16, 0.48, 0.32), 0.44, 0.24, None, 0.0),
    'IndYellow':    ((0.92, 0.70, 0.10), 0.38, 0.16, None, 0.0),
    'IndRed':       ((0.80, 0.16, 0.16), 0.38, 0.18, None, 0.0),
    'SolarCell':    ((0.08, 0.18, 0.38), 0.14, 0.55, None, 0.0),

    # Streets & signage
    'SafetyOrange': ((0.96, 0.34, 0.06), 0.36, 0.05, None, 0.0),
    'SafetyWhite':  ((0.95, 0.96, 0.97), 0.34, 0.05, None, 0.0),
    'SignRed':      ((0.82, 0.12, 0.14), 0.30, 0.12, None, 0.0),
    'SignYellow':   ((0.95, 0.74, 0.06), 0.30, 0.12, None, 0.0),
    'DumpGreen':    ((0.14, 0.40, 0.28), 0.46, 0.30, None, 0.0),
    'Ceramic':      ((0.78, 0.84, 0.88), 0.20, 0.10, None, 0.0),

    # Nature
    'Bark':         ((0.40, 0.26, 0.16), 0.84, 0.00, None, 0.0),
    'Soil':         ((0.24, 0.17, 0.12), 0.90, 0.00, None, 0.0),
    'LeafDark':     ((0.16, 0.46, 0.20), 0.66, 0.00, None, 0.0),
    'LeafMid':      ((0.24, 0.58, 0.24), 0.62, 0.00, None, 0.0),
    'LeafLight':    ((0.38, 0.70, 0.28), 0.58, 0.00, None, 0.0),
    'Blossom':      ((0.94, 0.44, 0.52), 0.50, 0.00, None, 0.0),
}


def make_mat(name):
    base_color, roughness, metallic, emission, emission_strength = PALETTE[name]
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    bsdf = m.node_tree.nodes.get('Principled BSDF')
    if bsdf:
        bsdf.inputs['Base Color'].default_value = (*base_color, 1.0)
        bsdf.inputs['Roughness'].default_value = roughness
        bsdf.inputs['Metallic'].default_value = metallic
        if name.startswith('Car') and 'Coat Weight' in bsdf.inputs:
            bsdf.inputs['Coat Weight'].default_value = 0.65
            bsdf.inputs['Coat Roughness'].default_value = 0.08
        if emission is not None and 'Emission Color' in bsdf.inputs:
            bsdf.inputs['Emission Color'].default_value = (*emission, 1.0)
            bsdf.inputs['Emission Strength'].default_value = emission_strength
    return m


def reset_scene():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    scene = bpy.context.scene
    col = bpy.data.collections.new('StudioAsset')
    scene.collection.children.link(col)
    return scene, col


# ==============================================================================
# STUDIO BMESH BUILDER
# ==============================================================================
class StudioBuilder:
    def __init__(self, col):
        self.col = col
        self.mats = {}
        self.objs = []
        self._idx = 0

    def _get_mat(self, key):
        if key not in self.mats:
            self.mats[key] = make_mat(key)
        return self.mats[key]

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

    def box(self, mat_key, center, size, bevel=0.016, segs=1, rot=(0.0, 0.0, 0.0),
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
        for f in ((0, 3, 2, 1), (4, 5, 6, 7), (0, 1, 5, 4), (1, 2, 6, 5), (2, 3, 7, 6), (3, 0, 4, 7)):
            bm.faces.new([verts[i] for i in f])
        xf = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs)

    def extrude_2d(self, mat_key, pts, depth, axis='Z', center=(0.0, 0.0, 0.0),
                   bevel=0.015, segs=1, rot=(0.0, 0.0, 0.0)):
        """Extrude a 2D polygon along X, Y, or Z centered at +/-depth/2."""
        bm = bmesh.new()
        hd = depth * 0.5
        v0 = []
        v1 = []
        for u, v in pts:
            if axis == 'Z':
                v0.append(bm.verts.new((u, v, -hd)))
                v1.append(bm.verts.new((u, v,  hd)))
            elif axis == 'Y':
                v0.append(bm.verts.new((u, -hd, v)))
                v1.append(bm.verts.new((u,  hd, v)))
            else:  # 'X'
                v0.append(bm.verts.new((-hd, u, v)))
                v1.append(bm.verts.new(( hd, u, v)))
        n = len(pts)
        bm.faces.new(list(reversed(v0)))
        bm.faces.new(v1)
        for i in range(n):
            ni = (i + 1) % n
            bm.faces.new((v0[i], v0[ni], v1[ni], v1[i]))
        xf = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=segs)

    def lathe(self, mat_key, profile, center=(0.0, 0.0, 0.0), segs=16,
              rot=(0.0, 0.0, 0.0), cap_bot=True, cap_top=True, bevel=0.0, bevel_segs=1):
        """Revolve list of (radius, z) around Z axis."""
        bm = bmesh.new()
        rings = []
        for r, z in profile:
            if r <= 1e-5:
                rings.append([bm.verts.new((0.0, 0.0, z))])
            else:
                ring = []
                for k in range(segs):
                    a = (k / segs) * math.pi * 2.0
                    ring.append(bm.verts.new((r * math.cos(a), r * math.sin(a), z)))
                rings.append(ring)
        for s in range(len(rings) - 1):
            r0, r1 = rings[s], rings[s + 1]
            if len(r0) == 1 and len(r1) > 1:
                for k in range(segs):
                    bm.faces.new((r0[0], r1[(k + 1) % segs], r1[k]))
            elif len(r0) > 1 and len(r1) == 1:
                for k in range(segs):
                    bm.faces.new((r0[k], r0[(k + 1) % segs], r1[0]))
            elif len(r0) > 1 and len(r1) > 1:
                for k in range(segs):
                    nk = (k + 1) % segs
                    bm.faces.new((r0[k], r0[nk], r1[nk], r1[k]))
        if cap_bot and len(rings[0]) > 2:
            bm.faces.new(list(reversed(rings[0])))
        if cap_top and len(rings[-1]) > 2:
            bm.faces.new(rings[-1])
        xf = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=bevel, bevel_segs=bevel_segs)

    def cylinder(self, mat_key, center, radius, height, segs=14, rot=(0.0, 0.0, 0.0),
                 bevel=0.010, bevel_segs=1):
        hh = height * 0.5
        return self.lathe(mat_key, [(radius, -hh), (radius, hh)], center=center, segs=segs,
                          rot=rot, cap_bot=True, cap_top=True, bevel=bevel, bevel_segs=bevel_segs)

    def frustum(self, mat_key, center, r_bot, r_top, height, segs=14, rot=(0.0, 0.0, 0.0),
                bevel=0.008, bevel_segs=1):
        hh = height * 0.5
        return self.lathe(mat_key, [(r_bot, -hh), (r_top, hh)], center=center, segs=segs,
                          rot=rot, cap_bot=True, cap_top=True, bevel=bevel, bevel_segs=bevel_segs)

    def sphere(self, mat_key, center, radius, scale=(1.0, 1.0, 1.0), subdivisions=2,
               rot=(0.0, 0.0, 0.0), smooth=True):
        bm = bmesh.new()
        bmesh.ops.create_icosphere(bm, subdivisions=subdivisions, radius=radius)
        sx, sy, sz = scale
        for v in bm.verts:
            v.co.x *= sx
            v.co.y *= sy
            v.co.z *= sz
        xf = Matrix.Translation(Vector(center)) @ Euler(rot, 'XYZ').to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=xf, verts=bm.verts)
        return self._finish_bm(bm, mat_key, bevel=0.0, weighted_normal=False, smooth=smooth)

    def tube(self, mat_key, points, radius, segs=10, cap_ends=True, collars=None):
        pts = [Vector(p) for p in points]
        if len(pts) < 2:
            return None
        bm = bmesh.new()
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
            prev_t, cur_t = tangents[i - 1], tangents[i]
            prev_n, _ = frames[-1]
            axis = prev_t.cross(cur_t)
            if axis.length > 1e-6:
                rot_m = Matrix.Rotation(prev_t.angle(cur_t), 3, axis.normalized())
                cur_n = (rot_m @ prev_n).normalized()
            else:
                cur_n = prev_n.copy()
            frames.append((cur_n, cur_t.cross(cur_n).normalized()))

        rings = []
        for i, p in enumerate(pts):
            n, b = frames[i]
            r = radius * (1.25 if (collars and i in collars) else 1.0)
            rings.append([
                bm.verts.new(p + (n * math.cos(k / segs * math.tau) + b * math.sin(k / segs * math.tau)) * r)
                for k in range(segs)
            ])
        for s in range(len(rings) - 1):
            for k in range(segs):
                nk = (k + 1) % segs
                bm.faces.new((rings[s][k], rings[s][nk], rings[s + 1][nk], rings[s + 1][k]))
        if cap_ends:
            bm.faces.new(list(reversed(rings[0])))
            bm.faces.new(rings[-1])
        return self._finish_bm(bm, mat_key, bevel=0.0, weighted_normal=True)

    def wheel(self, center, radius=0.33, width=0.22, segs=14):
        """Sculpted stylized wheel: beveled tire + recessed rim + hubcap, axle along X."""
        cx, cy, cz = center
        hw = width * 0.5
        # Tire profile with slight sidewall bevel
        tire_prof = [
            (radius * 0.62, -hw),
            (radius * 0.94, -hw),
            (radius,        -hw * 0.72),
            (radius,         hw * 0.72),
            (radius * 0.94,  hw),
            (radius * 0.62,  hw),
        ]
        rot_x = (0.0, math.pi * 0.5, 0.0)
        self.lathe('Rubber', tire_prof, center=(cx, cy, cz), segs=segs, rot=rot_x,
                   cap_bot=True, cap_top=True, bevel=0.0)
        # Rim + hubcap
        self.cylinder('Chrome', (cx, cy, cz), radius * 0.60, width * 0.86, segs=segs,
                      rot=rot_x, bevel=0.012, bevel_segs=1)
        side = 1.0 if cx >= 0 else -1.0
        self.cylinder('DarkTrim', (cx + side * (hw * 0.42), cy, cz), radius * 0.24, 0.05,
                      segs=10, rot=rot_x, bevel=0.008, bevel_segs=1)

    def merge_by_material(self, prefix):
        grouped = {}
        for mat_key, obj in self.objs:
            grouped.setdefault(mat_key, []).append(obj)
        final_objs = []
        for mat_key in sorted(grouped.keys()):
            olist = grouped[mat_key]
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


def export_asset(filename, final_objs, center_xy=True):
    """Center at X=0, Y=0 (glTF X=0, Z=0), snap base Z=0 (glTF Y=0), export GLB."""
    min_v = Vector(( 1e9,  1e9,  1e9))
    max_v = Vector((-1e9, -1e9, -1e9))
    for obj in final_objs:
        for v in obj.data.vertices:
            w = obj.matrix_world @ v.co
            min_v.x = min(min_v.x, w.x); max_v.x = max(max_v.x, w.x)
            min_v.y = min(min_v.y, w.y); max_v.y = max(max_v.y, w.y)
            min_v.z = min(min_v.z, w.z); max_v.z = max(max_v.z, w.z)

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
    w, d, h = max_v.x - min_v.x, max_v.y - min_v.y, max_v.z - min_v.z
    print(f'[{filename:20s}] {total_tris:5d} tris | {size_kb:5.1f} KB | '
          f'W={w:.2f} H={h:.2f} D={d:.2f} | baseY={min_v.z:.4f}')
    return size_kb


# ==============================================================================
# 1. VEHICLES (7): sleek beveled stylized cars
#    Length along Y (front at +Y -> glTF -Z), width along X, height along Z
# ==============================================================================
def _build_car_base(b, paint_mat, length=3.8, width=1.68, body_h=0.58, ground_z=0.28,
                    wheel_r=0.32, wheel_w=0.22, wheelbase=2.36,
                    hood_len=0.95, trunk_len=0.65, cab_h=0.56, cab_w_scale=0.86,
                    sporty=False, bumper_color='DarkTrim', grille_w=0.82):
    hl = length * 0.5
    hw = width * 0.5
    wb_h = wheelbase * 0.5

    # Undercarriage chassis tray
    b.box('DarkTrim', (0.0, 0.0, ground_z + 0.06), (width * 0.88, length * 0.90, 0.14), bevel=0.02, segs=1)

    # Sculpted lower body profile in YZ extruded along X
    nose_z = ground_z + (0.36 if sporty else 0.44)
    belt_z = ground_z + body_h
    rear_z = ground_z + (0.50 if sporty else 0.52)
    body_yz = [
        (-hl + 0.04, ground_z + 0.06),
        ( hl - 0.06, ground_z + 0.06),
        ( hl,        ground_z + 0.22),
        ( hl - 0.08, nose_z),
        ( hl - hood_len, belt_z),
        (-hl + trunk_len * 0.4, belt_z),
        (-hl + 0.04, rear_z),
        (-hl,        ground_z + 0.24),
    ]
    b.extrude_2d(paint_mat, body_yz, width, axis='X', center=(0.0, 0.0, 0.0), bevel=0.065, segs=2)

    # Sculpted wheel arch flares
    for sx in (-1, 1):
        for wy in (-wb_h, wb_h):
            b.cylinder(paint_mat, (sx * (hw - 0.02), wy, wheel_r + 0.03),
                       wheel_r + 0.10, 0.14, segs=12, rot=(0.0, math.pi * 0.5, 0.0), bevel=0.02, bevel_segs=1)
            b.cylinder('DarkTrim', (sx * (hw - 0.06), wy, wheel_r + 0.01),
                       wheel_r + 0.055, 0.12, segs=12, rot=(0.0, math.pi * 0.5, 0.0), bevel=0.0)
            b.wheel((sx * (hw - 0.06), wy, wheel_r), radius=wheel_r, width=wheel_w, segs=14)

    # Cabin greenhouse (extruded YZ profile along X, slightly narrower)
    cab_front = hl - hood_len
    cab_rear = -hl + trunk_len
    cab_w = width * cab_w_scale
    roof_z = belt_z + cab_h
    cab_yz = [
        (cab_rear - 0.18, belt_z - 0.04),
        (cab_front + 0.10, belt_z - 0.04),
        (cab_front - 0.42, roof_z),
        (cab_rear + 0.24, roof_z),
    ]
    b.extrude_2d(paint_mat, cab_yz, cab_w, axis='X', center=(0.0, 0.0, 0.0), bevel=0.055, segs=2)

    # Recessed tinted glass wrap (slightly proud on sides/front/rear)
    glass_yz = [
        (cab_rear - 0.10, belt_z + 0.04),
        (cab_front + 0.02, belt_z + 0.04),
        (cab_front - 0.38, roof_z - 0.06),
        (cab_rear + 0.22, roof_z - 0.06),
    ]
    b.extrude_2d('GlassTint', glass_yz, cab_w + 0.03, axis='X', center=(0.0, 0.0, 0.0), bevel=0.025, segs=1)
    # Center roof cap over glass
    b.box(paint_mat, (0.0, 0.5 * (cab_front - 0.40 + cab_rear + 0.23), roof_z - 0.01),
          (cab_w * 0.86, abs((cab_front - 0.40) - (cab_rear + 0.23)) + 0.04, 0.07), bevel=0.025, segs=1)

    # Front & rear bumpers
    b.box(bumper_color, (0.0, hl + 0.02, ground_z + 0.14), (width * 0.94, 0.14, 0.16), bevel=0.03, segs=1)
    b.box(bumper_color, (0.0, -hl - 0.02, ground_z + 0.15), (width * 0.94, 0.14, 0.16), bevel=0.03, segs=1)
    # Front grille
    b.box('DarkTrim', (0.0, hl + 0.01, ground_z + 0.30), (grille_w, 0.08, 0.14), bevel=0.016, segs=1)
    b.box('Chrome', (0.0, hl + 0.04, ground_z + 0.30), (grille_w * 0.86, 0.03, 0.03), bevel=0.006, segs=1)

    # Glowing headlights & taillights
    for sx in (-1, 1):
        b.box('Headlight', (sx * (hw - 0.24), hl - 0.01, ground_z + 0.32), (0.30, 0.10, 0.13), bevel=0.02, segs=1)
        b.box('Taillight', (sx * (hw - 0.24), -hl + 0.01, ground_z + 0.36), (0.32, 0.10, 0.12), bevel=0.02, segs=1)
        # Side mirrors
        b.box(paint_mat, (sx * (hw + 0.05), cab_front - 0.10, belt_z + 0.06), (0.14, 0.12, 0.09), bevel=0.02, segs=1)

    return belt_z, roof_z


def build_car_sedan():
    _, col = reset_scene()
    b = StudioBuilder(col)
    _build_car_base(b, 'CarBlue', length=3.85, width=1.70, body_h=0.58, cab_h=0.54)
    export_asset('car-sedan.glb', b.merge_by_material('CarSedan'))


def build_car_sport():
    _, col = reset_scene()
    b = StudioBuilder(col)
    belt_z, roof_z = _build_car_base(
        b, 'CarRed', length=3.95, width=1.82, body_h=0.48, ground_z=0.22,
        wheel_r=0.31, wheel_w=0.25, wheelbase=2.44, hood_len=1.18, trunk_len=0.62,
        cab_h=0.44, cab_w_scale=0.82, sporty=True, grille_w=0.96
    )
    # Racing stripe
    b.box('CarWhite', (0.0, 0.25, belt_z + 0.01), (0.28, 3.65, 0.04), bevel=0.01, segs=1)
    # Rear aerodynamic spoiler
    for sx in (-0.54, 0.54):
        b.box('DarkTrim', (sx, -1.78, belt_z + 0.10), (0.06, 0.16, 0.22), bevel=0.01, segs=1)
    b.box('CarRed', (0.0, -1.82, belt_z + 0.22), (1.66, 0.26, 0.06), bevel=0.018, segs=1)
    # Twin chrome exhaust tips
    for sx in (-0.34, 0.34):
        b.cylinder('Chrome', (sx, -1.98, 0.30), 0.055, 0.14, segs=10, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.008)
    export_asset('car-sport.glb', b.merge_by_material('CarSport'))


def build_car_suv():
    _, col = reset_scene()
    b = StudioBuilder(col)
    belt_z, roof_z = _build_car_base(
        b, 'CarNavy', length=4.05, width=1.84, body_h=0.64, ground_z=0.34,
        wheel_r=0.37, wheel_w=0.25, wheelbase=2.50, hood_len=1.02, trunk_len=0.22,
        cab_h=0.66, cab_w_scale=0.88, grille_w=0.94
    )
    # Roof rails
    for sx in (-0.64, 0.64):
        b.box('Chrome', (sx, -0.35, roof_z + 0.07), (0.05, 1.85, 0.05), bevel=0.012, segs=1)
        for ry in (-1.10, 0.40):
            b.box('DarkTrim', (sx, ry, roof_z + 0.02), (0.06, 0.10, 0.08), bevel=0.01, segs=1)
    # Rear spare wheel cover
    b.cylinder('DarkTrim', (0.0, -2.08, 0.86), 0.34, 0.20, segs=14, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.03)
    b.cylinder('CarNavy', (0.0, -2.14, 0.86), 0.26, 0.12, segs=14, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.02)
    export_asset('car-suv.glb', b.merge_by_material('CarSuv'))


def build_car_taxi():
    _, col = reset_scene()
    b = StudioBuilder(col)
    belt_z, roof_z = _build_car_base(
        b, 'CarYellow', length=3.88, width=1.72, body_h=0.58, cab_h=0.55
    )
    # Side dark taxi accent strip
    for sx in (-1, 1):
        b.box('DarkTrim', (sx * 0.865, 0.0, 0.62), (0.03, 2.70, 0.09), bevel=0.008, segs=1)
    # Glowing TAXI roof beacon
    b.box('DarkTrim', (0.0, -0.05, roof_z + 0.04), (0.58, 0.22, 0.07), bevel=0.015, segs=1)
    b.box('AmberGlow', (0.0, -0.05, roof_z + 0.12), (0.52, 0.18, 0.14), bevel=0.025, segs=1)
    export_asset('car-taxi.glb', b.merge_by_material('CarTaxi'))


def build_car_van():
    _, col = reset_scene()
    b = StudioBuilder(col)
    length, width, ground_z, wheel_r, wb_h = 4.25, 1.84, 0.30, 0.35, 1.32
    hl, hw = length * 0.5, width * 0.5
    b.box('DarkTrim', (0.0, 0.0, ground_z + 0.06), (width * 0.90, length * 0.92, 0.14), bevel=0.02)
    # Lower van body (two-tone mint lower + white upper)
    lower_yz = [
        (-hl, ground_z + 0.08),
        ( hl, ground_z + 0.08),
        ( hl, ground_z + 0.56),
        ( hl - 0.42, ground_z + 0.72),
        (-hl, ground_z + 0.72),
    ]
    b.extrude_2d('CarMint', lower_yz, width, axis='X', bevel=0.055, segs=2)
    upper_yz = [
        (-hl + 0.02, ground_z + 0.68),
        ( hl - 0.36, ground_z + 0.68),
        ( hl - 0.70, ground_z + 1.54),
        (-hl + 0.08, ground_z + 1.54),
    ]
    b.extrude_2d('CarWhite', upper_yz, width * 0.96, axis='X', bevel=0.06, segs=2)
    # Windshield & front side windows
    b.box('GlassTint', (0.0, hl - 0.54, ground_z + 1.12), (width * 0.84, 0.10, 0.58),
          bevel=0.02, rot=(math.radians(-22), 0.0, 0.0))
    for sx in (-1, 1):
        b.box('GlassTint', (sx * (hw - 0.03), 0.85, ground_z + 1.12), (0.06, 0.95, 0.50), bevel=0.015)
        b.box('GlassTint', (sx * (hw - 0.03), -0.55, ground_z + 1.12), (0.06, 1.30, 0.50), bevel=0.015)
        for wy in (-wb_h, wb_h):
            b.wheel((sx * (hw - 0.06), wy, wheel_r), radius=wheel_r, width=0.24, segs=14)
        b.box('Headlight', (sx * (hw - 0.25), hl + 0.01, ground_z + 0.34), (0.30, 0.08, 0.15), bevel=0.02)
        b.box('Taillight', (sx * (hw - 0.22), -hl - 0.01, ground_z + 0.44), (0.18, 0.08, 0.34), bevel=0.02)
    b.box('DarkTrim', (0.0, hl + 0.02, ground_z + 0.16), (width * 0.95, 0.14, 0.16), bevel=0.03)
    b.box('DarkTrim', (0.0, -hl - 0.02, ground_z + 0.16), (width * 0.95, 0.14, 0.16), bevel=0.03)
    b.box('DarkTrim', (0.0, hl + 0.02, ground_z + 0.34), (0.86, 0.06, 0.16), bevel=0.015)
    export_asset('car-van.glb', b.merge_by_material('CarVan'))


def build_car_police():
    _, col = reset_scene()
    b = StudioBuilder(col)
    belt_z, roof_z = _build_car_base(
        b, 'CarBlack', length=3.95, width=1.74, body_h=0.58, cab_h=0.54
    )
    # Crisp white cruiser doors & roof cap
    b.box('CarWhite', (0.0, -0.10, 0.58), (1.76, 1.55, 0.46), bevel=0.03, segs=1)
    b.box('CarWhite', (0.0, -0.22, roof_z + 0.01), (1.30, 1.15, 0.06), bevel=0.02, segs=1)
    # Front push bar
    for sx in (-0.36, 0.36):
        b.box('DarkTrim', (sx, 2.05, 0.50), (0.07, 0.14, 0.38), bevel=0.012)
    b.box('DarkTrim', (0.0, 2.09, 0.58), (0.82, 0.07, 0.07), bevel=0.012)
    b.box('DarkTrim', (0.0, 2.09, 0.42), (0.82, 0.07, 0.07), bevel=0.012)
    # Red + Blue glowing roof lightbar
    b.box('DarkTrim', (0.0, -0.05, roof_z + 0.06), (0.98, 0.22, 0.06), bevel=0.012)
    b.box('SirenRed', (-0.26, -0.05, roof_z + 0.13), (0.40, 0.18, 0.11), bevel=0.02)
    b.box('SirenBlue', (0.26, -0.05, roof_z + 0.13), (0.40, 0.18, 0.11), bevel=0.02)
    b.box('CarWhite', (0.0, -0.05, roof_z + 0.13), (0.12, 0.19, 0.11), bevel=0.015)
    export_asset('car-police.glb', b.merge_by_material('CarPolice'))


def build_car_truck():
    _, col = reset_scene()
    b = StudioBuilder(col)
    length, width, ground_z, wheel_r = 4.50, 1.92, 0.34, 0.38
    hl, hw = length * 0.5, width * 0.5
    # Heavy ladder frame
    b.box('SteelDark', (0.0, 0.0, ground_z + 0.08), (width * 0.74, length * 0.94, 0.18), bevel=0.02)
    # Cab-over stylized truck cab (front +Y)
    cab_yz = [
        (0.55, ground_z + 0.14),
        (hl,   ground_z + 0.14),
        (hl,   ground_z + 0.86),
        (hl - 0.22, ground_z + 1.56),
        (0.55, ground_z + 1.56),
    ]
    b.extrude_2d('CarOrange', cab_yz, width * 0.94, axis='X', bevel=0.055, segs=2)
    # Windshield & side windows
    b.box('GlassTint', (0.0, hl - 0.08, ground_z + 1.18), (width * 0.80, 0.10, 0.52),
          bevel=0.02, rot=(math.radians(-16), 0.0, 0.0))
    for sx in (-1, 1):
        b.box('GlassTint', (sx * (hw * 0.94), 1.38, ground_z + 1.18), (0.06, 0.82, 0.46), bevel=0.015)
        b.box('Headlight', (sx * (hw - 0.28), hl + 0.01, ground_z + 0.38), (0.30, 0.08, 0.14), bevel=0.02)
        b.box('Taillight', (sx * (hw - 0.28), -hl - 0.01, ground_z + 0.36), (0.28, 0.08, 0.12), bevel=0.02)
    b.box('DarkTrim', (0.0, hl + 0.03, ground_z + 0.20), (width * 0.96, 0.14, 0.18), bevel=0.03)
    b.box('DarkTrim', (0.0, hl + 0.02, ground_z + 0.52), (1.02, 0.06, 0.22), bevel=0.015)
    # Rear cargo box with crisp horizontal ribs
    b.box('CarWhite', (0.0, -0.88, ground_z + 1.02), (width, 2.66, 1.62), bevel=0.045, segs=2)
    b.box('SteelMid', (0.0, -0.88, ground_z + 0.22), (width + 0.04, 2.68, 0.10), bevel=0.015)
    for sx in (-1, 1):
        for rz in (0.95, 1.35, 1.75):
            b.box('SteelLight', (sx * (hw + 0.01), -0.88, rz), (0.03, 2.46, 0.06), bevel=0.008)
        for wy in (-1.35, 1.35):
            b.wheel((sx * (hw - 0.08), wy, wheel_r), radius=wheel_r, width=0.26, segs=14)
    export_asset('car-truck.glb', b.merge_by_material('CarTruck'))


# ==============================================================================
# 2. BUILDINGS & INDUSTRIAL (12)
# ==============================================================================
def _add_window(b, center, w=0.82, h=0.92, axis='Y', sign=1, frame_mat='StuccoWhite',
                glass_mat='WindowWarm', mullion=True):
    cx, cy, cz = center
    t = 0.10
    if axis == 'Y':
        b.box(frame_mat, (cx, cy, cz), (w + 0.12, t, h + 0.12), bevel=0.016)
        b.box(glass_mat, (cx, cy + sign * 0.02, cz), (w - 0.04, 0.06, h - 0.04), bevel=0.008)
        b.box(frame_mat, (cx, cy + sign * 0.05, cz - h * 0.5 - 0.04), (w + 0.20, 0.14, 0.07), bevel=0.012)
        if mullion:
            b.box(frame_mat, (cx, cy + sign * 0.04, cz), (0.05, 0.05, h), bevel=0.006)
            b.box(frame_mat, (cx, cy + sign * 0.04, cz), (w, 0.05, 0.05), bevel=0.006)
    else:
        b.box(frame_mat, (cx, cy, cz), (t, w + 0.12, h + 0.12), bevel=0.016)
        b.box(glass_mat, (cx + sign * 0.02, cy, cz), (0.06, w - 0.04, h - 0.04), bevel=0.008)
        b.box(frame_mat, (cx + sign * 0.05, cy, cz - h * 0.5 - 0.04), (0.14, w + 0.20, 0.07), bevel=0.012)
        if mullion:
            b.box(frame_mat, (cx + sign * 0.04, cy, cz), (0.05, 0.05, h), bevel=0.006)
            b.box(frame_mat, (cx + sign * 0.04, cy, cz), (0.05, w, 0.05), bevel=0.006)


def build_house_a():
    """Cozy pitched-roof suburban cottage."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Stone plinth
    b.box('Concrete', (0.0, 0.0, 0.18), (4.6, 4.0, 0.36), bevel=0.025)
    # Main stucco walls
    b.box('StuccoCream', (0.0, 0.0, 1.56), (4.3, 3.7, 2.40), bevel=0.03)
    # Gable triangle fill
    gable_xz = [(-2.15, 2.74), (2.15, 2.74), (0.0, 4.18)]
    b.extrude_2d('StuccoCream', gable_xz, 3.7, axis='Y', bevel=0.02)
    # Overhanging pitched roof slabs
    roof_xz = [
        (-2.55, 2.58), (0.0, 4.35), (2.55, 2.58),
        (2.40, 2.40), (0.0, 4.05), (-2.40, 2.40),
    ]
    b.extrude_2d('RoofTerra', roof_xz, 4.25, axis='Y', bevel=0.03, segs=2)
    # Chimney
    b.box('Brick', (1.35, -0.75, 3.65), (0.58, 0.58, 1.50), bevel=0.02)
    b.box('ConcreteDark', (1.35, -0.75, 4.44), (0.68, 0.68, 0.12), bevel=0.015)
    # Front door + porch step + canopy
    b.box('WoodWarm', (-0.85, 1.86, 1.15), (0.86, 0.10, 1.62), bevel=0.02)
    b.box('StuccoWhite', (-0.85, 1.84, 1.18), (1.02, 0.08, 1.72), bevel=0.015)
    b.box('Concrete', (-0.85, 2.18, 0.16), (1.30, 0.72, 0.32), bevel=0.02)
    b.box('RoofTerra', (-0.85, 2.22, 2.16), (1.36, 0.78, 0.14), bevel=0.02, rot=(math.radians(12), 0.0, 0.0))
    # Front & side windows
    _add_window(b, (0.95, 1.86, 1.48), w=1.05, h=0.98, axis='Y', sign=1)
    _add_window(b, (0.0, -1.86, 1.48), w=1.20, h=0.95, axis='Y', sign=-1)
    _add_window(b, (2.16, 0.10, 1.48), w=0.95, h=0.95, axis='X', sign=1)
    _add_window(b, (-2.16, 0.10, 1.48), w=0.95, h=0.95, axis='X', sign=-1)
    export_asset('house-a.glb', b.merge_by_material('HouseA'))


def build_house_b():
    """Two-story contemporary townhouse with balcony."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.box('ConcreteDark', (0.0, 0.0, 0.18), (4.7, 4.3, 0.36), bevel=0.025)
    # Two-story main mass
    b.box('StuccoSage', (0.0, 0.0, 2.56), (4.4, 4.0, 4.40), bevel=0.03)
    # Horizontal floor belt trim
    b.box('StuccoWhite', (0.0, 0.0, 2.56), (4.54, 4.14, 0.16), bevel=0.02)
    # Hipped/tapered studio roof
    b.box('RoofSlate', (0.0, 0.0, 5.18), (4.9, 4.5, 0.90), bevel=0.035, segs=2, taper_top=(0.55, 0.55))
    # Front upper balcony
    b.box('Concrete', (0.0, 2.38, 2.56), (2.70, 0.88, 0.16), bevel=0.02)
    b.box('SteelDark', (0.0, 2.78, 3.04), (2.68, 0.06, 0.06), bevel=0.01)
    for sx in (-1.30, 1.30):
        b.box('SteelDark', (sx, 2.38, 3.04), (0.06, 0.84, 0.06), bevel=0.01)
    for px in (-1.30, -0.65, 0.0, 0.65, 1.30):
        b.box('SteelDark', (px, 2.78, 2.82), (0.05, 0.05, 0.44), bevel=0.008)
    # Front door + windows
    b.box('WoodDark', (-1.05, 2.02, 1.15), (0.86, 0.10, 1.62), bevel=0.02)
    b.box('RoofSlate', (-1.05, 2.28, 2.08), (1.16, 0.58, 0.10), bevel=0.015)
    _add_window(b, (0.92, 2.02, 1.42), w=1.10, h=0.95, axis='Y', sign=1)
    _add_window(b, (-0.95, 2.02, 3.58), w=0.95, h=1.05, axis='Y', sign=1)
    _add_window(b, (0.95, 2.02, 3.58), w=0.95, h=1.05, axis='Y', sign=1)
    for sx in (-1, 1):
        _add_window(b, (sx * 2.22, 0.0, 1.42), w=1.0, h=0.92, axis='X', sign=sx)
        _add_window(b, (sx * 2.22, 0.0, 3.58), w=1.0, h=0.92, axis='X', sign=sx)
    export_asset('house-b.glb', b.merge_by_material('HouseB'))


def build_house_c():
    """Modern stepped-parapet architectural villa."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.box('Concrete', (0.0, 0.0, 0.16), (5.3, 4.5, 0.32), bevel=0.025)
    # Lower wide wing
    b.box('StuccoSand', (-0.20, 0.0, 1.56), (4.7, 4.0, 2.50), bevel=0.03)
    # Upper offset modern cube
    b.box('StuccoWhite', (0.75, -0.25, 3.62), (3.1, 3.3, 1.80), bevel=0.03)
    # Parapet roof trims
    b.box('RoofSlate', (-0.20, 0.0, 2.86), (4.94, 4.24, 0.18), bevel=0.025)
    b.box('RoofSlate', (0.75, -0.25, 4.58), (3.30, 3.50, 0.18), bevel=0.025)
    # Coral accent architectural wall & cantilever canopy
    b.box('RoofCoral', (-1.85, 2.06, 1.56), (1.15, 0.14, 2.48), bevel=0.02)
    b.box('RoofSlate', (-1.20, 2.38, 2.35), (2.40, 0.90, 0.14), bevel=0.02)
    b.box('SteelDark', (-2.25, 2.72, 1.32), (0.12, 0.12, 2.04), bevel=0.015)
    # Door & modern wide windows
    b.box('WoodWarm', (-0.85, 2.02, 1.16), (0.90, 0.10, 1.66), bevel=0.02)
    _add_window(b, (1.05, 2.02, 1.48), w=1.50, h=1.15, axis='Y', sign=1, frame_mat='SteelDark')
    _add_window(b, (0.75, 1.42, 3.62), w=1.85, h=1.05, axis='Y', sign=1, frame_mat='SteelDark')
    _add_window(b, (2.32, -0.25, 3.62), w=1.40, h=1.05, axis='X', sign=1, frame_mat='SteelDark')
    _add_window(b, (-2.56, 0.0, 1.48), w=1.30, h=1.05, axis='X', sign=-1, frame_mat='SteelDark')
    # Rooftop AC unit
    b.box('SteelLight', (0.05, -0.55, 4.88), (0.78, 0.62, 0.44), bevel=0.02)
    b.cylinder('SteelDark', (0.05, -0.55, 5.11), 0.22, 0.04, segs=12, bevel=0.006)
    export_asset('house-c.glb', b.merge_by_material('HouseC'))


def build_ind_watertower():
    """Classic industrial steel water tower."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # 4 angled steel legs on concrete footings
    leg_bot = 1.65
    leg_top = 1.10
    plat_z = 6.20
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box('Concrete', (sx * leg_bot, sy * leg_bot, 0.24), (0.64, 0.64, 0.48), bevel=0.025)
            b.tube('SteelMid', [(sx * leg_bot, sy * leg_bot, 0.42), (sx * leg_top, sy * leg_top, plat_z)],
                   radius=0.12, segs=8)
    # Horizontal & diagonal cross braces at 2 levels
    for frac in (0.38, 0.70):
        r = leg_bot + (leg_top - leg_bot) * frac
        z = 0.42 + (plat_z - 0.42) * frac
        pts = [(-r, -r, z), (r, -r, z), (r, r, z), (-r, r, z)]
        for i in range(4):
            b.tube('SteelDark', [pts[i], pts[(i + 1) % 4]], radius=0.055, segs=6)
    # Central riser pipe
    b.cylinder('SteelLight', (0.0, 0.0, 3.25), 0.30, 6.20, segs=12, bevel=0.015)
    b.cylinder('Concrete', (0.0, 0.0, 0.22), 0.56, 0.44, segs=12, bevel=0.02)
    # Platform & catwalk railing
    b.cylinder('SteelDark', (0.0, 0.0, plat_z), 2.15, 0.18, segs=16, bevel=0.02)
    for k in range(12):
        a = k / 12 * math.tau
        b.cylinder('SteelMid', (2.06 * math.cos(a), 2.06 * math.sin(a), plat_z + 0.50), 0.035, 0.88, segs=6, bevel=0.0)
    rail_pts = [(2.06 * math.cos(k / 16 * math.tau), 2.06 * math.sin(k / 16 * math.tau), plat_z + 0.92) for k in range(17)]
    b.tube('SteelMid', rail_pts, radius=0.04, segs=6, cap_ends=False)
    # Cylindrical water tank with steel hoops & accent band
    b.cylinder('IndBlue', (0.0, 0.0, plat_z + 1.55), 1.65, 2.95, segs=18, bevel=0.04, bevel_segs=2)
    for hz in (plat_z + 0.55, plat_z + 1.55, plat_z + 2.55):
        b.cylinder('SteelLight', (0.0, 0.0, hz), 1.69, 0.12, segs=18, bevel=0.01)
    # Conical roof + finial
    b.lathe('SteelMid', [(1.82, plat_z + 3.00), (0.0, plat_z + 4.25)], segs=18, cap_bot=True, cap_top=False)
    b.cylinder('IndRed', (0.0, 0.0, plat_z + 4.35), 0.08, 0.35, segs=8, bevel=0.01)
    export_asset('ind-watertower.glb', b.merge_by_material('IndWaterTower'))


def build_ind_windmill():
    """Sleek modern studio wind turbine."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Octagonal concrete pad
    b.cylinder('Concrete', (0.0, 0.0, 0.22), 1.45, 0.44, segs=8, bevel=0.04)
    # Tapered tower mast
    b.frustum('StuccoWhite', (0.0, 0.0, 4.95), 0.62, 0.28, 9.10, segs=16, bevel=0.02)
    # Red safety accent band near base
    b.frustum('IndRed', (0.0, 0.0, 1.35), 0.60, 0.56, 0.72, segs=16, bevel=0.01)
    # Streamlined nacelle
    b.box('StuccoWhite', (0.0, -0.18, 9.65), (0.74, 1.68, 0.70), bevel=0.14, segs=2)
    b.box('SteelMid', (0.0, -0.78, 9.65), (0.58, 0.32, 0.52), bevel=0.05)
    # Aviation beacon on top of nacelle
    b.cylinder('SirenRed', (0.0, -0.52, 10.12), 0.08, 0.20, segs=10, bevel=0.02)
    # Nose cone hub
    hub_y, hub_z = 0.74, 9.65
    b.lathe('StuccoWhite', [(0.34, 0.0), (0.30, 0.28), (0.14, 0.56), (0.0, 0.68)],
            center=(0.0, hub_y, hub_z), segs=14, rot=(-math.pi * 0.5, 0.0, 0.0), cap_bot=True, cap_top=False)
    # 3 aerodynamic blades
    blade_xz = [
        (-0.08, 0.20), (0.08, 0.20),
        (0.24, 1.05), (0.14, 3.25),
        (0.03, 3.55), (-0.05, 3.50),
        (-0.12, 1.15),
    ]
    for i in range(3):
        ang = i * (math.tau / 3.0) + math.radians(15)
        b.extrude_2d('StuccoWhite', blade_xz, 0.09, axis='Y', center=(0.0, hub_y + 0.14, hub_z),
                     bevel=0.022, segs=1, rot=(0.0, ang, 0.0))
        # Red tip stripe
        tip_xz = [(-0.06, 2.95), (0.12, 2.95), (0.05, 3.52), (-0.05, 3.48)]
        b.extrude_2d('IndRed', tip_xz, 0.105, axis='Y', center=(0.0, hub_y + 0.14, hub_z),
                     bevel=0.015, segs=1, rot=(0.0, ang, 0.0))
    export_asset('ind-windmill.glb', b.merge_by_material('IndWindmill'))


def build_ind_tank():
    """Pressurized industrial storage tank with dome, gauge & pipe."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.box('Concrete', (0.0, 0.0, 0.16), (3.10, 3.10, 0.32), bevel=0.03)
    # 4 short support legs
    for k in range(4):
        a = k * math.pi * 0.5 + math.pi * 0.25
        b.cylinder('SteelDark', (0.98 * math.cos(a), 0.98 * math.sin(a), 0.52), 0.16, 0.52, segs=10, bevel=0.015)
    # Main domed silo tank
    tank_prof = [
        (0.0,  0.60),
        (1.18, 0.72),
        (1.30, 0.96),
        (1.30, 3.45),
        (1.18, 3.85),
        (0.76, 4.18),
        (0.0,  4.32),
    ]
    b.lathe('SteelLight', tank_prof, segs=18, cap_bot=False, cap_top=False)
    # Yellow warning band + steel ribs
    b.cylinder('IndYellow', (0.0, 0.0, 2.25), 1.325, 0.42, segs=18, bevel=0.01)
    for rz in (1.25, 3.25):
        b.cylinder('SteelMid', (0.0, 0.0, rz), 1.33, 0.10, segs=18, bevel=0.01)
    # Top hatch & safety valve
    b.cylinder('SteelDark', (0.0, 0.0, 4.38), 0.36, 0.18, segs=12, bevel=0.02)
    # Side outlet pipe & valve wheel
    b.tube('SteelMid', [(1.15, 0.0, 1.35), (1.58, 0.0, 1.35), (1.58, 0.0, 0.32)], radius=0.11, segs=10, collars={1})
    b.cylinder('IndRed', (1.58, 0.18, 1.35), 0.18, 0.05, segs=12, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.01)
    export_asset('ind-tank.glb', b.merge_by_material('IndTank'))


def _build_container(filename, prefix, main_mat, accent_mat, side_panel=False):
    _, col = reset_scene()
    b = StudioBuilder(col)
    w, l, h = 2.44, 5.80, 2.58
    # Main structural box
    b.box(main_mat, (0.0, 0.0, h * 0.5), (w - 0.10, l - 0.10, h - 0.08), bevel=0.03)
    # Top & bottom steel frame rails
    for sz in (0.10, h - 0.10):
        b.box(accent_mat, (0.0, 0.0, sz), (w, l, 0.18), bevel=0.02)
    # Corner posts & castings
    for sx in (-1, 1):
        for sy in (-1, 1):
            b.box(accent_mat, (sx * (w * 0.5 - 0.09), sy * (l * 0.5 - 0.09), h * 0.5),
                  (0.20, 0.20, h), bevel=0.02)
    # Corrugated side ribs
    for i in range(-5, 6):
        ry = i * 0.46
        for sx in (-1, 1):
            b.box(main_mat, (sx * (w * 0.5 - 0.02), ry, h * 0.5), (0.08, 0.20, h - 0.44), bevel=0.012)
    # Double cargo doors on +Y end with vertical chrome lock bars
    b.box(main_mat, (0.0, l * 0.5 - 0.02, h * 0.5), (w - 0.42, 0.08, h - 0.40), bevel=0.015)
    for lx in (-0.42, -0.16, 0.16, 0.42):
        b.cylinder('Chrome', (lx, l * 0.5 + 0.04, h * 0.5), 0.028, h - 0.48, segs=8, bevel=0.0)
    if side_panel:
        for sx in (-1, 1):
            b.box('IndYellow', (sx * (w * 0.5 + 0.02), 0.0, h * 0.52), (0.04, 1.40, 0.48), bevel=0.01)
    export_asset(filename, b.merge_by_material(prefix))


def build_ind_containers():
    _build_container('ind-container-a.glb', 'IndContainerA', 'IndBlue',   'SteelDark', side_panel=False)
    _build_container('ind-container-b.glb', 'IndContainerB', 'IndOrange', 'SteelDark', side_panel=False)
    _build_container('ind-container-c.glb', 'IndContainerC', 'IndGreen',  'SteelDark', side_panel=True)


def build_ind_chimney():
    """Tall brick-and-steel industrial smokestack with safety bands."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Heavy octagonal concrete plinth + square brick furnace base
    b.box('ConcreteDark', (0.0, 0.0, 0.24), (2.60, 2.60, 0.48), bevel=0.04)
    b.box('Brick', (0.0, 0.0, 1.44), (2.10, 2.10, 2.00), bevel=0.04, taper_top=(0.86, 0.86))
    b.box('Concrete', (0.0, 0.0, 2.52), (2.06, 2.06, 0.20), bevel=0.03)
    # Flue intake housing on +Y side
    b.box('SteelMid', (0.0, 1.15, 1.15), (0.95, 0.65, 1.10), bevel=0.03)
    # Tapered stack
    b.frustum('Concrete', (0.0, 0.0, 5.75), 0.86, 0.50, 6.40, segs=16, bevel=0.02)
    # Red & white aviation warning bands near top
    b.frustum('IndRed', (0.0, 0.0, 7.80), 0.61, 0.56, 0.90, segs=16, bevel=0.01)
    b.frustum('StuccoWhite', (0.0, 0.0, 6.90), 0.66, 0.61, 0.90, segs=16, bevel=0.01)
    b.frustum('IndRed', (0.0, 0.0, 6.00), 0.71, 0.66, 0.90, segs=16, bevel=0.01)
    # Steel reinforcing rings & top crown
    for rz, rr in ((3.6, 0.84), (5.0, 0.76), (8.6, 0.54)):
        b.cylinder('SteelDark', (0.0, 0.0, rz), rr, 0.12, segs=16, bevel=0.01)
    b.cylinder('SteelDark', (0.0, 0.0, 8.98), 0.58, 0.22, segs=16, bevel=0.02)
    export_asset('ind-chimney.glb', b.merge_by_material('IndChimney'))


def build_ind_solar():
    """Commercial tilted solar panel array."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Concrete footing blocks & steel stanchions
    for sx in (-1.20, 0.0, 1.20):
        b.box('Concrete', (sx, 0.0, 0.10), (0.36, 1.50, 0.20), bevel=0.02)
        b.cylinder('SteelMid', (sx, -0.45, 0.68), 0.06, 1.05, segs=8, bevel=0.008)
        b.cylinder('SteelMid', (sx,  0.45, 0.42), 0.06, 0.52, segs=8, bevel=0.008)
    # Horizontal support beam
    b.box('SteelDark', (0.0, 0.0, 0.76), (3.30, 0.12, 0.10), bevel=0.012)
    # Tilted solar array frame & cells
    tilt = (math.radians(-26.0), 0.0, 0.0)
    b.box('SteelLight', (0.0, 0.0, 1.02), (3.55, 1.88, 0.08), bevel=0.016, rot=tilt)
    b.box('SolarCell', (0.0, 0.02, 1.06), (3.36, 1.70, 0.04), bevel=0.008, rot=tilt)
    # Crisp aluminum cell grid dividers
    for gx in (-1.12, 0.0, 1.12):
        b.box('SteelLight', (gx, 0.02, 1.08), (0.045, 1.72, 0.03), bevel=0.005, rot=tilt)
    b.box('SteelLight', (0.0, 0.02, 1.08), (3.38, 0.045, 0.03), bevel=0.005, rot=tilt)
    # Small inverter box underneath
    b.box('IndYellow', (0.0, -0.52, 0.56), (0.42, 0.24, 0.34), bevel=0.02)
    export_asset('ind-solar.glb', b.merge_by_material('IndSolar'))


def build_ind_building():
    """Stylized industrial warehouse / factory hall."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Concrete slab foundation
    b.box('ConcreteDark', (0.0, 0.0, 0.20), (7.6, 6.4, 0.40), bevel=0.03)
    # Main factory hall body
    b.box('Concrete', (0.0, 0.0, 2.80), (7.2, 6.0, 4.80), bevel=0.04)
    # Lower painted industrial dado stripe
    b.box('IndBlue', (0.0, 0.0, 1.10), (7.28, 6.08, 1.40), bevel=0.025)
    # Sawtooth industrial roof (2 dramatic skylights)
    saw_xz = [
        (-3.65, 5.20), (-3.65, 6.85), (-0.05, 5.20),
        (-0.05, 6.85), ( 3.65, 5.20),
    ]
    b.extrude_2d('RoofSlate', saw_xz, 6.20, axis='Y', bevel=0.03)
    # Clerestory skylight glass on vertical faces of sawtooth
    for sx in (-3.67, -0.07):
        b.box('WindowCool', (sx, 0.0, 6.02), (0.10, 5.20, 1.15), bevel=0.015)
    # Large rolling shutter bay door on +Y front
    b.box('SteelDark', (-1.20, 3.02, 1.85), (2.70, 0.14, 3.00), bevel=0.02)
    for rz in (0.75, 1.25, 1.75, 2.25, 2.75):
        b.box('SteelLight', (-1.20, 3.08, rz), (2.46, 0.05, 0.36), bevel=0.01)
    # Personnel door & front awning
    b.box('IndOrange', (1.80, 3.02, 1.25), (1.05, 0.10, 1.90), bevel=0.02)
    b.box('SteelDark', (1.80, 3.36, 2.35), (1.45, 0.72, 0.12), bevel=0.018)
    # Upper front & side industrial windows
    _add_window(b, (1.80, 3.02, 3.85), w=1.70, h=0.95, axis='Y', sign=1, frame_mat='SteelDark', glass_mat='WindowCool')
    for sx in (-1, 1):
        for wy in (-1.50, 1.50):
            _add_window(b, (sx * 3.62, wy, 3.85), w=1.60, h=0.95, axis='X', sign=sx, frame_mat='SteelDark', glass_mat='WindowCool')
    # Exterior vertical steel exhaust duct on +X side
    b.tube('SteelMid', [(3.62, -2.0, 1.60), (4.05, -2.0, 1.60), (4.05, -2.0, 7.20)], radius=0.22, segs=10, collars={1})
    b.cylinder('SteelDark', (4.05, -2.0, 7.35), 0.30, 0.22, segs=10, bevel=0.02)
    export_asset('ind-building.glb', b.merge_by_material('IndBuilding'))


# ==============================================================================
# 3. STREETS & NATURE (17)
# ==============================================================================
def build_st_lamp():
    """Curved gooseneck modern streetlamp."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Flared base & pole
    b.frustum('SteelDark', (0.0, 0.0, 0.42), 0.22, 0.11, 0.84, segs=10, bevel=0.02)
    b.cylinder('SteelDark', (0.0, 0.0, 0.06), 0.28, 0.12, segs=10, bevel=0.015)
    # Curved pole + arm
    pts = [
        (0.0, 0.0, 0.80),
        (0.0, 0.0, 3.60),
        (0.08, 0.0, 4.10),
        (0.32, 0.0, 4.42),
        (0.72, 0.0, 4.52),
        (1.08, 0.0, 4.46),
    ]
    b.tube('SteelMid', pts, radius=0.065, segs=10)
    # Sleek luminaire head + glowing LED panel
    b.box('SteelDark', (1.22, 0.0, 4.44), (0.58, 0.28, 0.12), bevel=0.03, segs=2)
    b.box('LampGlow', (1.24, 0.0, 4.37), (0.44, 0.20, 0.05), bevel=0.01)
    export_asset('st-lamp.glb', b.merge_by_material('StLamp'))


def build_st_lamp2():
    """Double-headed boulevard streetlamp."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('SteelDark', (0.0, 0.0, 0.06), 0.30, 0.12, segs=10, bevel=0.015)
    b.frustum('SteelDark', (0.0, 0.0, 0.45), 0.23, 0.12, 0.88, segs=10, bevel=0.02)
    b.frustum('SteelMid', (0.0, 0.0, 2.55), 0.10, 0.075, 3.45, segs=10, bevel=0.01)
    b.cylinder('SteelDark', (0.0, 0.0, 4.32), 0.12, 0.20, segs=10, bevel=0.015)
    for sx in (-1, 1):
        b.tube('SteelMid', [(0.0, 0.0, 4.28), (sx * 0.42, 0.0, 4.46), (sx * 0.92, 0.0, 4.46)], radius=0.055, segs=8)
        b.box('SteelDark', (sx * 1.06, 0.0, 4.46), (0.52, 0.30, 0.13), bevel=0.028, segs=2)
        b.box('LampGlow', (sx * 1.06, 0.0, 4.38), (0.40, 0.22, 0.05), bevel=0.01)
    export_asset('st-lamp2.glb', b.merge_by_material('StLamp2'))


def build_st_hydrant():
    """Stylized fire hydrant."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    prof = [
        (0.21, 0.00), (0.21, 0.07), (0.16, 0.10),
        (0.15, 0.56), (0.19, 0.59), (0.19, 0.65),
        (0.15, 0.68), (0.12, 0.76), (0.06, 0.80), (0.00, 0.82),
    ]
    b.lathe('IndRed', prof, segs=14, cap_bot=True, cap_top=False)
    # Top pentagon nut
    b.cylinder('Chrome', (0.0, 0.0, 0.83), 0.055, 0.07, segs=6, bevel=0.008)
    # Side hose nozzles
    for sx in (-1, 1):
        b.cylinder('IndRed', (sx * 0.18, 0.0, 0.44), 0.072, 0.14, segs=10, rot=(0.0, math.pi * 0.5, 0.0), bevel=0.012)
        b.cylinder('Chrome', (sx * 0.25, 0.0, 0.44), 0.052, 0.05, segs=6, rot=(0.0, math.pi * 0.5, 0.0), bevel=0.008)
    # Front steamer nozzle
    b.cylinder('IndRed', (0.0, 0.17, 0.38), 0.095, 0.14, segs=12, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.014)
    b.cylinder('Chrome', (0.0, 0.24, 0.38), 0.065, 0.05, segs=6, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.008)
    export_asset('st-hydrant.glb', b.merge_by_material('StHydrant'))


def build_st_traffic():
    """Modern cantilevered street traffic light."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('SteelDark', (0.0, 0.0, 0.08), 0.26, 0.16, segs=10, bevel=0.02)
    b.frustum('SteelDark', (0.0, 0.0, 1.90), 0.11, 0.08, 3.60, segs=10, bevel=0.01)
    # Cantilever arm
    b.tube('SteelDark', [(0.0, 0.0, 3.55), (0.95, 0.0, 3.55)], radius=0.065, segs=8)
    # Signal housing
    hx = 0.88
    b.box('DarkTrim', (hx, 0.0, 3.05), (0.38, 0.32, 1.02), bevel=0.035, segs=2)
    # 3 visored lights (Red, Amber, Green)
    for lz, mat in ((3.36, 'SirenRed'), (3.05, 'AmberGlow'), (2.74, 'GreenGlow')):
        b.cylinder(mat, (hx, 0.16, lz), 0.105, 0.05, segs=12, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.01)
        # Sun visor hood
        b.box('DarkTrim', (hx, 0.24, lz + 0.09), (0.24, 0.16, 0.04), bevel=0.008)
    export_asset('st-traffic.glb', b.merge_by_material('StTraffic'))


def build_st_bench():
    """Park & boulevard bench with sculpted cast-metal frames & warm timber slats."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    for sx in (-0.74, 0.74):
        # Front & back legs + curved armrest frame
        b.tube('SteelDark', [
            (sx,  0.24, 0.0), (sx,  0.24, 0.62),
            (sx, -0.22, 0.62), (sx, -0.26, 0.42), (sx, -0.26, 0.0)
        ], radius=0.036, segs=8)
        b.tube('SteelDark', [(sx, -0.22, 0.42), (sx, -0.32, 0.90)], radius=0.036, segs=8)
        b.tube('SteelDark', [(sx,  0.24, 0.42), (sx, -0.26, 0.42)], radius=0.034, segs=8)
    # 3 seat slats
    for sy in (-0.14, 0.04, 0.22):
        b.box('WoodWarm', (0.0, sy, 0.45), (1.76, 0.13, 0.05), bevel=0.012)
    # 3 backrest slats
    for idx, (sy, sz) in enumerate(((-0.24, 0.58), (-0.27, 0.72), (-0.30, 0.86))):
        b.box('WoodWarm', (0.0, sy, sz), (1.76, 0.05, 0.11), bevel=0.012, rot=(math.radians(-12), 0.0, 0.0))
    export_asset('st-bench.glb', b.merge_by_material('StBench'))


def build_st_bin():
    """Modern city street trash bin."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('ConcreteDark', (0.0, 0.0, 0.05), 0.28, 0.10, segs=14, bevel=0.015)
    b.cylinder('SteelDark', (0.0, 0.0, 0.42), 0.24, 0.68, segs=14, bevel=0.02)
    # Accent brushed stainless collar & vertical ribs
    b.cylinder('SteelLight', (0.0, 0.0, 0.74), 0.26, 0.07, segs=14, bevel=0.012)
    for k in range(8):
        a = k / 8 * math.tau
        b.box('SteelMid', (0.24 * math.cos(a), 0.24 * math.sin(a), 0.42), (0.04, 0.05, 0.56),
              bevel=0.008, rot=(0.0, 0.0, a))
    # Hooded dome with open trash slot
    b.cylinder('SteelDark', (-0.18, 0.0, 0.84), 0.035, 0.22, segs=8, bevel=0.006)
    b.cylinder('SteelDark', ( 0.18, 0.0, 0.84), 0.035, 0.22, segs=8, bevel=0.006)
    b.lathe('SteelMid', [(0.26, 0.90), (0.24, 0.97), (0.14, 1.03), (0.0, 1.05)], segs=14, cap_bot=True, cap_top=False)
    export_asset('st-bin.glb', b.merge_by_material('StBin'))


def build_st_cone():
    """High-visibility stylized traffic cone."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Weighted octagonal rubber base
    b.cylinder('Rubber', (0.0, 0.0, 0.03), 0.22, 0.06, segs=8, bevel=0.012)
    # Tapered orange cone + 2 crisp reflective white bands
    b.frustum('SafetyOrange', (0.0, 0.0, 0.14), 0.145, 0.118, 0.16, segs=14, bevel=0.005)
    b.frustum('SafetyWhite',  (0.0, 0.0, 0.27), 0.119, 0.100, 0.11, segs=14, bevel=0.004)
    b.frustum('SafetyOrange', (0.0, 0.0, 0.38), 0.100, 0.080, 0.11, segs=14, bevel=0.004)
    b.frustum('SafetyWhite',  (0.0, 0.0, 0.48), 0.081, 0.063, 0.10, segs=14, bevel=0.004)
    b.frustum('SafetyOrange', (0.0, 0.0, 0.59), 0.063, 0.036, 0.13, segs=14, bevel=0.008)
    export_asset('st-cone.glb', b.merge_by_material('StCone'))


def build_st_barrier():
    """Roadwork A-frame barricade with hazard stripes & amber beacons."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # A-frame legs on both ends
    for sx in (-0.64, 0.64):
        b.tube('SteelDark', [(sx, -0.26, 0.0), (sx, 0.0, 0.88), (sx, 0.26, 0.0)], radius=0.034, segs=8)
        b.box('Rubber', (sx, -0.26, 0.03), (0.10, 0.12, 0.06), bevel=0.012)
        b.box('Rubber', (sx,  0.26, 0.03), (0.10, 0.12, 0.06), bevel=0.012)
        # Top amber warning beacon
        b.cylinder('DarkTrim', (sx, 0.0, 0.90), 0.055, 0.06, segs=10, bevel=0.008)
        b.cylinder('AmberGlow', (sx, 0.0, 0.98), 0.052, 0.10, segs=10, bevel=0.015)
    # Horizontal striped barricade board (alternating orange & white segments)
    for i in range(7):
        x = -0.66 + i * 0.22
        mat = 'SafetyOrange' if i % 2 == 0 else 'SafetyWhite'
        b.box(mat, (x, 0.0, 0.68), (0.225, 0.07, 0.26), bevel=0.01)
    # Lower brace bar
    b.box('SteelMid', (0.0, 0.0, 0.30), (1.36, 0.05, 0.07), bevel=0.01)
    export_asset('st-barrier.glb', b.merge_by_material('StBarrier'))


def build_st_dumpster():
    """Commercial steel dumpster with split black lids & casters."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # 4 caster wheels
    for sx in (-0.68, 0.68):
        for sy in (-0.42, 0.42):
            b.cylinder('Rubber', (sx, sy, 0.08), 0.08, 0.06, segs=10, rot=(0.0, math.pi * 0.5, 0.0), bevel=0.01)
    # Main tapered steel tub
    b.box('DumpGreen', (0.0, 0.0, 0.66), (1.76, 1.12, 1.02), bevel=0.035, segs=2, taper_bot=(0.90, 0.88))
    # Top rim collar
    b.box('SteelDark', (0.0, 0.0, 1.16), (1.84, 1.20, 0.09), bevel=0.02)
    # Side fork pockets & vertical stiffening ribs
    for sx in (-1, 1):
        b.box('SteelDark', (sx * 0.92, 0.0, 0.66), (0.14, 0.26, 0.18), bevel=0.015)
    for rx in (-0.52, 0.0, 0.52):
        for sy in (-1, 1):
            b.box('DumpGreen', (rx, sy * 0.56, 0.66), (0.08, 0.06, 0.82), bevel=0.01)
    # Split angled black plastic lids
    for sx in (-0.44, 0.44):
        b.box('Rubber', (sx, 0.0, 1.24), (0.84, 1.16, 0.09), bevel=0.025, rot=(math.radians(6), 0.0, 0.0))
    export_asset('st-dumpster.glb', b.merge_by_material('StDumpster'))


def build_st_pole():
    """Utility / electricity pole with crossarms, insulators & transformer."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.frustum('WoodDark', (0.0, 0.0, 3.75), 0.20, 0.12, 7.50, segs=12, bevel=0.015)
    # Upper & lower crossarms with angled steel braces + ceramic insulators
    for cz, cw in ((6.95, 2.20), (6.15, 1.70)):
        b.box('WoodWarm', (0.0, 0.14, cz), (cw, 0.12, 0.14), bevel=0.016)
        for sx in (-1, 1):
            b.tube('SteelMid', [(0.0, 0.10, cz - 0.52), (sx * (cw * 0.34), 0.14, cz - 0.04)], radius=0.024, segs=6)
        for ix in (-cw * 0.42, -cw * 0.16, cw * 0.16, cw * 0.42):
            b.cylinder('Ceramic', (ix, 0.14, cz + 0.14), 0.055, 0.16, segs=10, bevel=0.015)
    # Pole-mounted cylindrical transformer
    b.cylinder('SteelMid', (0.0, -0.44, 5.15), 0.30, 0.86, segs=14, bevel=0.025)
    b.box('SteelDark', (0.0, -0.18, 5.15), (0.14, 0.30, 0.52), bevel=0.015)
    for tx in (-0.12, 0.12):
        b.cylinder('Ceramic', (tx, -0.44, 5.66), 0.042, 0.18, segs=8, bevel=0.01)
    export_asset('st-pole.glb', b.merge_by_material('StPole'))


def build_st_sign_stop():
    """Octagonal STOP road sign."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('Concrete', (0.0, 0.0, 0.06), 0.16, 0.12, segs=10, bevel=0.015)
    b.cylinder('SteelLight', (0.0, 0.0, 1.05), 0.042, 2.00, segs=10, bevel=0.006)
    # Octagonal sign plate (facing +Y)
    r = 0.38
    oct_pts = [(r * math.cos(k * math.tau / 8 + math.pi / 8), r * math.sin(k * math.tau / 8 + math.pi / 8)) for k in range(8)]
    b.extrude_2d('SignRed', oct_pts, 0.04, axis='Y', center=(0.0, 0.05, 2.04), bevel=0.01)
    # Crisp white inner border ring + central bar emblem
    r_in = 0.33
    oct_in = [(r_in * math.cos(k * math.tau / 8 + math.pi / 8), r_in * math.sin(k * math.tau / 8 + math.pi / 8)) for k in range(8)]
    b.extrude_2d('SafetyWhite', oct_in, 0.015, axis='Y', center=(0.0, 0.072, 2.04), bevel=0.004)
    r_core = 0.285
    oct_core = [(r_core * math.cos(k * math.tau / 8 + math.pi / 8), r_core * math.sin(k * math.tau / 8 + math.pi / 8)) for k in range(8)]
    b.extrude_2d('SignRed', oct_core, 0.016, axis='Y', center=(0.0, 0.076, 2.04), bevel=0.004)
    # Bold stylized white horizontal text bar
    b.box('SafetyWhite', (0.0, 0.088, 2.04), (0.38, 0.016, 0.11), bevel=0.005)
    export_asset('st-sign-stop.glb', b.merge_by_material('StSignStop'))


def build_st_sign_warn():
    """Diamond warning road sign with exclamation emblem."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('Concrete', (0.0, 0.0, 0.06), 0.16, 0.12, segs=10, bevel=0.015)
    b.cylinder('SteelLight', (0.0, 0.0, 1.05), 0.042, 2.00, segs=10, bevel=0.006)
    # Diamond plate
    b.box('SignYellow', (0.0, 0.05, 2.04), (0.54, 0.04, 0.54), bevel=0.016, rot=(0.0, math.pi * 0.25, 0.0))
    b.box('DarkTrim',   (0.0, 0.072, 2.04), (0.47, 0.015, 0.47), bevel=0.006, rot=(0.0, math.pi * 0.25, 0.0))
    b.box('SignYellow', (0.0, 0.076, 2.04), (0.41, 0.016, 0.41), bevel=0.006, rot=(0.0, math.pi * 0.25, 0.0))
    # Exclamation mark
    b.box('DarkTrim', (0.0, 0.088, 2.11), (0.075, 0.018, 0.23), bevel=0.008)
    b.cylinder('DarkTrim', (0.0, 0.088, 1.91), 0.045, 0.02, segs=10, rot=(math.pi * 0.5, 0.0, 0.0), bevel=0.005)
    export_asset('st-sign-warn.glb', b.merge_by_material('StSignWarn'))


def build_st_bollard():
    """Architectural illuminated street bollard."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.cylinder('SteelDark', (0.0, 0.0, 0.03), 0.145, 0.06, segs=14, bevel=0.01)
    b.cylinder('SteelDark', (0.0, 0.0, 0.38), 0.105, 0.64, segs=14, bevel=0.01)
    # Glowing LED light ring
    b.cylinder('LampGlow', (0.0, 0.0, 0.74), 0.098, 0.085, segs=14, bevel=0.008)
    # Stainless accent collar & domed cap
    b.cylinder('Chrome', (0.0, 0.0, 0.69), 0.112, 0.03, segs=14, bevel=0.005)
    b.lathe('SteelDark', [(0.108, 0.78), (0.108, 0.85), (0.075, 0.89), (0.0, 0.91)], segs=14, cap_bot=True, cap_top=False)
    export_asset('st-bollard.glb', b.merge_by_material('StBollard'))


def build_tree_lg():
    """Stylized studio large deciduous tree with multi-cluster sculpted canopy."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Tapered trunk with root flare + 2 upper fork branches
    b.frustum('Bark', (0.0, 0.0, 0.16), 0.42, 0.28, 0.32, segs=10, bevel=0.02)
    b.frustum('Bark', (0.0, 0.0, 1.20), 0.28, 0.17, 1.85, segs=10, bevel=0.02)
    b.tube('Bark', [(0.0, 0.0, 1.80), (0.58, 0.22, 2.55)], radius=0.11, segs=8)
    b.tube('Bark', [(0.0, 0.0, 1.90), (-0.52, -0.26, 2.60)], radius=0.10, segs=8)
    # Layered studio foliage puffs (3 complementary greens)
    puffs = [
        ('LeafDark',  ( 0.00,  0.00, 2.75), 1.05, (1.15, 1.10, 0.88)),
        ('LeafMid',   ( 0.78,  0.34, 2.90), 0.84, (1.05, 1.00, 0.90)),
        ('LeafMid',   (-0.76, -0.32, 2.95), 0.86, (1.02, 1.06, 0.90)),
        ('LeafDark',  (-0.35,  0.76, 2.82), 0.78, (1.08, 0.98, 0.88)),
        ('LeafMid',   ( 0.44, -0.74, 2.86), 0.76, (1.02, 1.02, 0.88)),
        ('LeafLight', ( 0.10,  0.12, 3.68), 0.92, (1.08, 1.05, 0.92)),
        ('LeafLight', (-0.48,  0.22, 3.45), 0.68, (1.00, 1.00, 0.92)),
    ]
    for mat, pos, rad, sc in puffs:
        b.sphere(mat, pos, rad, scale=sc, subdivisions=2, smooth=True)
    export_asset('tree-lg.glb', b.merge_by_material('TreeLg'))


def build_tree_sm():
    """Stylized studio compact ornamental tree."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    b.frustum('Bark', (0.0, 0.0, 0.68), 0.20, 0.11, 1.36, segs=10, bevel=0.015)
    puffs = [
        ('LeafDark',  ( 0.00,  0.00, 1.72), 0.88, (1.05, 1.05, 0.82)),
        ('LeafMid',   ( 0.32,  0.22, 2.22), 0.68, (1.00, 1.00, 0.88)),
        ('LeafMid',   (-0.34, -0.18, 2.18), 0.66, (1.02, 0.98, 0.88)),
        ('LeafLight', ( 0.00,  0.00, 2.74), 0.64, (0.95, 0.95, 0.96)),
        ('LeafLight', ( 0.00,  0.00, 3.16), 0.36, (0.92, 0.92, 1.05)),
    ]
    for mat, pos, rad, sc in puffs:
        b.sphere(mat, pos, rad, scale=sc, subdivisions=2, smooth=True)
    export_asset('tree-sm.glb', b.merge_by_material('TreeSm'))


def build_bush():
    """Lush stylized street bush with subtle blossom accents."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    puffs = [
        ('LeafDark',  ( 0.00,  0.00, 0.44), 0.50, (1.15, 1.10, 0.86)),
        ('LeafMid',   ( 0.40,  0.16, 0.38), 0.38, (1.05, 1.02, 0.88)),
        ('LeafMid',   (-0.38, -0.14, 0.40), 0.40, (1.02, 1.05, 0.88)),
        ('LeafLight', ( 0.08, -0.26, 0.56), 0.34, (1.00, 1.00, 0.92)),
        ('LeafLight', (-0.14,  0.26, 0.58), 0.32, (1.00, 1.00, 0.90)),
    ]
    for mat, pos, rad, sc in puffs:
        b.sphere(mat, pos, rad, scale=sc, subdivisions=2, smooth=True)
    # Subtle stylized flower buds
    for bx, by, bz in ((0.26, 0.24, 0.68), (-0.28, -0.18, 0.70), (0.04, -0.36, 0.72), (-0.08, 0.32, 0.78)):
        b.sphere('Blossom', (bx, by, bz), 0.075, subdivisions=1, smooth=True)
    export_asset('bush.glb', b.merge_by_material('Bush'))


def build_planter():
    """Architectural precast street planter with manicured shrub."""
    _, col = reset_scene()
    b = StudioBuilder(col)
    # Stepped concrete planter box
    b.box('ConcreteDark', (0.0, 0.0, 0.06), (1.08, 1.08, 0.12), bevel=0.018)
    b.box('Concrete',     (0.0, 0.0, 0.28), (1.14, 1.14, 0.34), bevel=0.025, taper_bot=(0.94, 0.94))
    b.box('StuccoWhite',  (0.0, 0.0, 0.47), (1.22, 1.22, 0.08), bevel=0.02)
    # Recessed soil bed
    b.box('Soil', (0.0, 0.0, 0.49), (1.00, 1.00, 0.06), bevel=0.01)
    # Manicured boxwood foliage cluster
    b.sphere('LeafDark',  ( 0.00,  0.00, 0.68), 0.32, scale=(1.12, 1.12, 0.85), subdivisions=2)
    b.sphere('LeafMid',   ( 0.24,  0.18, 0.64), 0.22, scale=(1.00, 1.00, 0.90), subdivisions=2)
    b.sphere('LeafMid',   (-0.24, -0.16, 0.64), 0.23, scale=(1.00, 1.00, 0.90), subdivisions=2)
    b.sphere('LeafLight', ( 0.00,  0.00, 0.82), 0.20, scale=(1.05, 1.05, 0.88), subdivisions=2)
    export_asset('planter.glb', b.merge_by_material('Planter'))


# ==============================================================================
# MAIN ENTRYPOINT
# ==============================================================================
if __name__ == '__main__':
    print('=== Building 36 Studio City Assets (Blender 5.x) ===')
    builders = [
        # Vehicles (7)
        build_car_sedan,
        build_car_sport,
        build_car_suv,
        build_car_taxi,
        build_car_van,
        build_car_police,
        build_car_truck,
        # Buildings & Industrial (12)
        build_house_a,
        build_house_b,
        build_house_c,
        build_ind_watertower,
        build_ind_windmill,
        build_ind_tank,
        build_ind_containers,
        build_ind_chimney,
        build_ind_solar,
        build_ind_building,
        # Streets & Nature (17)
        build_st_lamp,
        build_st_lamp2,
        build_st_hydrant,
        build_st_traffic,
        build_st_bench,
        build_st_bin,
        build_st_cone,
        build_st_barrier,
        build_st_dumpster,
        build_st_pole,
        build_st_sign_stop,
        build_st_sign_warn,
        build_st_bollard,
        build_tree_lg,
        build_tree_sm,
        build_bush,
        build_planter,
    ]
    for fn in builders:
        fn()
    print('=== ALL 36 STUDIO CITY ASSETS EXPORTED ===')
