# Shared helpers for @remake-d model scripts. Coordinates are glTF style: (x, y up, z front).
import bpy, bmesh, math, os, sys
from mathutils import Vector, Euler
def B(p): return Vector((p[0], -p[2], p[1]))          # gltf -> blender
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
_M = {}
def hexc(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return [x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4 for x in c] + [1]
def mat(name, col, rough=0.6, metal=0.0, emit=None, strength=0.0):
    if name in _M: return _M[name]
    m = bpy.data.materials.new(name); m.use_nodes = True
    p = m.node_tree.nodes['Principled BSDF']
    p.inputs['Base Color'].default_value = hexc(col); p.inputs['Roughness'].default_value = rough; p.inputs['Metallic'].default_value = metal
    if emit:
        p.inputs['Emission Color'].default_value = hexc(emit); p.inputs['Emission Strength'].default_value = strength
    m.diffuse_color = hexc(emit or col); m.roughness = rough; m.metallic = metal
    _M[name] = m; return m
def _fin(o, m, bev, segs, rot):
    o.data.materials.append(m)
    if rot: o.rotation_euler = Euler((rot[0], -rot[2], rot[1]), 'XYZ') if len(rot) == 3 else rot
    bpy.context.view_layer.objects.active = o
    if bev > 0:
        md = o.modifiers.new('bv', 'BEVEL'); md.width = bev; md.segments = segs; md.limit_method = 'ANGLE'; md.angle_limit = math.radians(35)
        bpy.ops.object.modifier_apply(modifier='bv')
    return o
def _new(name, bm):
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o); return o
def box(size, loc, m, bev=0.02, segs=2, rot=None, taper=None):
    """size/loc gltf (sx, sy, sz). taper=(fx,fz): scale of the TOP face."""
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    for v in bm.verts:
        if taper and v.co.z > 0: v.co.x *= taper[0]; v.co.y *= taper[1]
        v.co.x *= size[0]; v.co.y *= size[2]; v.co.z *= size[1]
    o = _new('b', bm); o.location = B(loc); return _fin(o, m, bev, segs, rot)
def cyl(r, h, loc, m, n=24, bev=0.01, segs=2, axis='y', r2=None, rot=None):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=n, radius1=r, radius2=r if r2 is None else r2, depth=h)
    o = _new('c', bm); o.location = B(loc)
    if axis == 'x': o.rotation_euler = (0, math.pi/2, 0)
    if axis == 'z': o.rotation_euler = (math.pi/2, 0, 0)
    return _fin(o, m, bev, segs, rot)
def torus(R, r, loc, m, axis='y', n=32, k=10):
    bpy.ops.mesh.primitive_torus_add(major_radius=R, minor_radius=r, major_segments=n, minor_segments=k, location=B(loc))
    o = bpy.context.active_object
    if axis == 'x': o.rotation_euler = (0, math.pi/2, 0)
    if axis == 'z': o.rotation_euler = (math.pi/2, 0, 0)
    o.data.materials.append(m); return o
def prism(pts, depth, loc, m, axis='x', bev=0.015, segs=2):
    """2D profile pts (u,v) extruded along axis. axis x: pts are (z, y)."""
    bm = bmesh.new()
    vs = [bm.verts.new((0, -u, v)) for u, v in pts] if axis == 'x' else [bm.verts.new((u, 0, v)) for u, v in pts]
    f = bm.faces.new(vs); bmesh.ops.recalc_face_normals(bm, faces=[f])
    d = Vector((depth, 0, 0)) if axis == 'x' else Vector((0, -depth, 0))
    r = bmesh.ops.extrude_face_region(bm, geom=[f]); 
    bmesh.ops.translate(bm, vec=d, verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.translate(bm, vec=-d/2, verts=bm.verts); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _new('p', bm); o.location = B(loc); return _fin(o, m, bev, segs, None)
def mirror_x(objs):
    out = []
    for o in objs:
        c = o.copy(); c.data = o.data.copy(); bpy.context.scene.collection.objects.link(c)
        c.location.x = -o.location.x; c.rotation_euler.y = -o.rotation_euler.y; c.rotation_euler.z = -o.rotation_euler.z; out.append(c)
    return out
def finish(name, node_rot=None, smooth=40):
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    bpy.ops.object.join(); o = bpy.context.active_object; o.name = name; o.data.name = name
    bpy.ops.object.mode_set(mode='EDIT'); bpy.ops.mesh.select_all(action='SELECT'); bpy.ops.mesh.remove_doubles(threshold=1e-5); bpy.ops.object.mode_set(mode='OBJECT')
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth))
    if node_rot: o.rotation_mode = 'QUATERNION'; o.rotation_quaternion = node_rot
    return o
def export(path):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLTF_SEPARATE', export_yup=True, export_apply=True,
                              export_animations=False, export_extras=False, export_cameras=False, export_lights=False)
def tri(R, h, loc, m, round_=0.08, bev=0.015, segs=2, R2=None):
    """rounded triangular prism / frustum (3-fold symmetric), one corner toward gltf -z."""
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=3, radius1=R, radius2=R if R2 is None else R2, depth=h)
    bmesh.ops.rotate(bm, verts=bm.verts, cent=(0, 0, 0), matrix=__import__('mathutils').Matrix.Rotation(math.pi/2, 3, 'Z'))
    vert_e = [e for e in bm.edges if abs((e.verts[0].co - e.verts[1].co).normalized().z) > 0.3]
    if round_ > 0: bmesh.ops.bevel(bm, geom=vert_e, offset=round_, segments=5, affect='EDGES', profile=0.5)
    o = _new('t', bm); o.location = B(loc); return _fin(o, m, bev, segs, None)
def fit(o, mn, mx):
    """scale/move object o (blender) so its local bbox equals gltf mn/mx."""
    import numpy as np
    vs = [B(v) for v in (mn, mx)]; tmn = Vector([min(a, b) for a, b in zip(*vs)]); tmx = Vector([max(a, b) for a, b in zip(*vs)])
    co = [v.co.copy() for v in o.data.vertices]; cmn = Vector([min(c[i] for c in co) for i in range(3)]); cmx = Vector([max(c[i] for c in co) for i in range(3)])
    for v in o.data.vertices:
        for i in range(3): v.co[i] = tmn[i] + (v.co[i] - cmn[i]) / (cmx[i] - cmn[i]) * (tmx[i] - tmn[i])
def rtri_pts(d, r, n=6):
    pts = []
    for k in range(3):
        t = math.pi + k * 2 * math.pi / 3; cx, cz = d * math.sin(t), d * math.cos(t)
        for i in range(n + 1):
            p = t - math.pi/3 + i * (2*math.pi/3) / n; pts.append((cx + r*math.sin(p), cz + r*math.cos(p)))
    return pts
def rtri(d, r, h, y, m, d2=None, r2=None, bev=0.015, segs=2, n=6):
    """rounded triangle frustum: corner centres at distance d (bottom) / d2 (top), corner radius r / r2; one corner toward gltf -z."""
    bm = bmesh.new(); lo = rtri_pts(d, r, n); hi = rtri_pts(d if d2 is None else d2, r if r2 is None else r2, n)
    a = [bm.verts.new(B((x, y - h/2, z))) for x, z in lo]; b = [bm.verts.new(B((x, y + h/2, z))) for x, z in hi]
    N = len(a)
    for i in range(N): bm.faces.new((a[i], a[(i+1) % N], b[(i+1) % N], b[i]))
    bm.faces.new(a); bm.faces.new(b); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    o = _new('rt', bm); return _fin(o, m, bev, segs, None)
