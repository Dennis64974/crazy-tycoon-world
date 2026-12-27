# Shared by every script in this folder. Scripts expect lib.py/glbtool.py in /home/claude/remake-a (edit sys.path) and the originals in ORIG.
# Shared helpers for the @remake-a Blender rebuilds (kenney-graveyard). Run with python3 (bpy module).
# Blender coords: Z up, front = -Y (exports to glTF +Y up, +Z front).
import bpy, bmesh, math
from mathutils import Vector, Matrix, Euler

def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
    MATS.clear()

def lin(h):
    h = h.lstrip('#'); c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return [x / 12.92 if x <= 0.04045 else ((x + 0.055) / 1.055) ** 2.4 for x in c]

# role -> (roughness, metallic)
ROLES = {'stone': (0.85, 0), 'wood': (0.72, 0), 'paint': (0.62, 0), 'cloth': (0.82, 0), 'skin': (0.6, 0), 'wax': (0.55, 0),
         'leaf': (0.78, 0), 'iron': (0.5, 0.85), 'metal': (0.42, 1), 'gold': (0.35, 1), 'bone': (0.65, 0), 'ghost': (0.45, 0)}
MATS = {}
def mat(role):
    if role in MATS: return MATS[role]
    m = bpy.data.materials.new(role); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    if role.startswith('glow_'):
        c = lin(role[5:]) + [1]; b.inputs['Base Color'].default_value = c
        b.inputs['Emission Color'].default_value = c; b.inputs['Emission Strength'].default_value = 2.5
        b.inputs['Roughness'].default_value = 0.5
    else:
        r, mt = ROLES[role]
        vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'
        nt.links.new(vc.outputs['Color'], b.inputs['Base Color'])
        b.inputs['Roughness'].default_value = r; b.inputs['Metallic'].default_value = mt
    MATS[role] = m; return m

# ---------- geometry (each returns a fresh bmesh) ----------
def g_box(sx, sy, sz):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
    bmesh.ops.scale(bm, vec=(sx, sy, sz), verts=bm.verts); return bm

def g_cyl(r1, r2, h, seg=16):
    bm = bmesh.new(); bmesh.ops.create_cone(bm, cap_ends=True, segments=seg, radius1=r1, radius2=r2, depth=h); return bm

def g_sphere(r, seg=16, rings=10, sc=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_uvsphere(bm, u_segments=seg, v_segments=rings, radius=r)
    bmesh.ops.scale(bm, vec=sc, verts=bm.verts); return bm

def g_ico(r, sub=1, sc=(1, 1, 1)):
    bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
    bmesh.ops.scale(bm, vec=sc, verts=bm.verts); return bm

def g_lathe(prof, seg=16, wob=None):
    """prof: [(r, z)] bottom->top; r==0 closes with a single vertex. wob(i_ring, angle)->radius factor (optional)"""
    bm = bmesh.new(); rings = []
    for k, (r, z) in enumerate(prof):
        if r < 1e-6: rings.append([bm.verts.new((0, 0, z))]); continue
        ring = []
        for i in range(seg):
            a = 2 * math.pi * i / seg; f = wob(k, a) if wob else 1
            ring.append(bm.verts.new((math.cos(a) * r * f, math.sin(a) * r * f, z)))
        rings.append(ring)
    for A, B in zip(rings, rings[1:]):
        if len(A) == 1 and len(B) == 1: continue
        for i in range(seg):
            j = (i + 1) % seg
            if len(A) == 1: bm.faces.new((A[0], B[i], B[j]))
            elif len(B) == 1: bm.faces.new((A[i], B[0], A[j]))
            else: bm.faces.new((A[i], A[j], B[j], B[i]))
    if len(rings[0]) > 1: bm.faces.new(list(reversed(rings[0])))
    if len(rings[-1]) > 1: bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def g_poly(pts, depth, inset=None, back=True):
    """outline [(x, z)] in the XZ plane (front view), extruded along Y, centred on y=0.
    inset=(border, depth): sink a panel into the front (and back) face; negative depth raises it"""
    bm = bmesh.new()
    vs = [bm.verts.new((x, -depth / 2, z)) for x, z in pts]
    f = bm.faces.new(vs)
    r = bmesh.ops.extrude_face_region(bm, geom=[f])
    bmesh.ops.translate(bm, vec=(0, depth, 0), verts=[e for e in r['geom'] if isinstance(e, bmesh.types.BMVert)])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    if inset:
        caps = [f for f in bm.faces if abs(f.normal.y) > 0.99 and (back or f.normal.y < 0)]
        for c in caps:
            res = bmesh.ops.inset_region(bm, faces=[c], thickness=inset[0], depth=0)
            bmesh.ops.translate(bm, vec=(0, -c.normal.y * inset[1], 0), verts=list(c.verts))
    return bm

def arc(cx, cz, r, a0, a1, n):
    return [(cx + r * math.cos(math.radians(a0 + (a1 - a0) * i / n)), cz + r * math.sin(math.radians(a0 + (a1 - a0) * i / n))) for i in range(n + 1)]

def g_torus(R, r, seg=16, seg2=8, arc_deg=360):
    bm = bmesh.new(); full = arc_deg >= 360; n = seg if full else seg + 1; rings = []
    for i in range(n):
        a = math.radians(arc_deg) * i / seg; c = Vector((math.cos(a), math.sin(a), 0))
        rings.append([bm.verts.new(c * (R + r * math.cos(2 * math.pi * k / seg2)) + Vector((0, 0, r * math.sin(2 * math.pi * k / seg2)))) for k in range(seg2)])
    pairs = list(zip(rings, rings[1:])) + ([(rings[-1], rings[0])] if full else [])
    for A, B in pairs:
        for k in range(seg2):
            l = (k + 1) % seg2; bm.faces.new((A[k], B[k], B[l], A[l]))
    if not full: bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

def g_tube(path, radii, seg=8, caps=True):
    """sweep a circle along a list of points (radii per point)"""
    bm = bmesh.new(); P = [Vector(p) for p in path]; rings = []
    for i, p in enumerate(P):
        t = (P[min(i + 1, len(P) - 1)] - P[max(i - 1, 0)]).normalized()
        up = Vector((0, 0, 1)) if abs(t.z) < 0.9 else Vector((1, 0, 0))
        u = t.cross(up).normalized(); v = t.cross(u)
        r = radii[i] if isinstance(radii, (list, tuple)) else radii
        rings.append([bm.verts.new(p + (u * math.cos(2 * math.pi * k / seg) + v * math.sin(2 * math.pi * k / seg)) * r) for k in range(seg)])
    for A, B in zip(rings, rings[1:]):
        for k in range(seg):
            l = (k + 1) % seg; bm.faces.new((A[k], A[l], B[l], B[k]))
    if caps: bm.faces.new(list(reversed(rings[0]))); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces); return bm

# ---------- parts ----------
def part(bm, col, role, loc=(0, 0, 0), rot=(0, 0, 0), scl=(1, 1, 1), bev=0.0, seg=2, ang=35, flat=False, grad=0.82, cuts=()):
    """make one object from a bmesh: transform, colour (vertex colour 'Col', darker towards its bottom), bevel"""
    M = Matrix.Translation(loc) @ Euler([math.radians(a) for a in rot]).to_matrix().to_4x4() @ Matrix.Diagonal((*scl, 1))
    bm.transform(M)
    me = bpy.data.meshes.new('p'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('p', me); bpy.context.scene.collection.objects.link(o)
    o.data.materials.append(mat(role))
    for cb, cl, cr in cuts:   # boolean-subtract cutters: (bmesh, loc, rot) in world space
        cb.transform(Matrix.Translation(cl) @ Euler([math.radians(a) for a in cr]).to_matrix().to_4x4())
        cm = bpy.data.meshes.new('c'); cb.to_mesh(cm); cb.free(); co = bpy.data.objects.new('c', cm); bpy.context.scene.collection.objects.link(co)
        m = o.modifiers.new('x', 'BOOLEAN'); m.operation = 'DIFFERENCE'; m.object = co; m.solver = 'EXACT'
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='x'); bpy.data.objects.remove(co)
    if bev > 0:
        m = o.modifiers.new('b', 'BEVEL'); m.width = bev; m.segments = seg; m.limit_method = 'ANGLE'; m.angle_limit = math.radians(ang)
        m.miter_outer = 'MITER_ARC'
        bpy.context.view_layer.objects.active = o; bpy.ops.object.modifier_apply(modifier='b')
    paint(o, col, grad, flat)
    return o

def paint(o, col, grad, flat):
    me = o.data; c = lin(col) if isinstance(col, str) else col
    zs = [v.co.z for v in me.vertices]; z0, z1 = min(zs), max(zs); dz = max(z1 - z0, 1e-6)
    a = me.color_attributes.get('Col') or me.color_attributes.new('Col', 'FLOAT_COLOR', 'CORNER')
    for l in me.loops:
        t = (me.vertices[l.vertex_index].co.z - z0) / dz; f = grad + (1 - grad) * t
        a.data[l.index].color = (c[0] * f, c[1] * f, c[2] * f, 1)
    if flat:
        for p in me.polygons: p.use_smooth = False

def finish(name, objs, smooth_angle=50, parent=None):
    """join parts into one smooth-shaded object with weighted normals"""
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active = objs[0]
    flat_faces = []
    if len(objs) > 1: bpy.ops.object.join()
    o = bpy.context.view_layer.objects.active; o.name = name; o.data.name = name
    flats = [p.index for p in o.data.polygons if not p.use_smooth] if False else None
    # keep per-part flat flags: parts marked flat already have use_smooth False on their faces
    flatset = set(p.index for p in o.data.polygons if not p.use_smooth)
    for p in o.data.polygons: p.use_smooth = True
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(smooth_angle))
    if flatset:
        bm = bmesh.new(); bm.from_mesh(o.data); bm.faces.ensure_lookup_table()
        for i in flatset:
            for e in bm.faces[i].edges: e.smooth = False
        bm.to_mesh(o.data); bm.free()
    m = o.modifiers.new('w', 'WEIGHTED_NORMAL'); m.keep_sharp = True; m.weight = 50
    bpy.ops.object.modifier_apply(modifier='w')
    if parent: o.parent = parent
    return o

def tris(objs=None):
    dg = bpy.context.evaluated_depsgraph_get(); n = 0
    for o in (objs or [o for o in bpy.context.scene.objects if o.type == 'MESH']):
        me = o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); n += len(me.loop_triangles)
    return n

def world_bb():
    mn = Vector((1e9,) * 3); mx = -mn
    for o in bpy.context.scene.objects:
        if o.type != 'MESH': continue
        for v in o.data.vertices:
            w = o.matrix_world @ v.co; mn = Vector(map(min, mn, w)); mx = Vector(map(max, mx, w))
    return mn, mx

def fit(objs, mn_t, mx_t):
    """scale+move the given root objects so the world bbox matches the target exactly (per axis)"""
    bpy.context.view_layer.update()
    mn, mx = world_bb(); s = [(mx_t[i] - mn_t[i]) / max(mx[i] - mn[i], 1e-6) for i in range(3)]
    for o in objs:
        for v in o.data.vertices:
            w = o.matrix_world @ v.co
            w = Vector([mn_t[i] + (w[i] - mn[i]) * s[i] for i in range(3)])
            v.co = o.matrix_world.inverted() @ w
    return s

def export(path, anim=False):
    bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True,
                              export_vertex_color='MATERIAL', export_animations=anim, export_texcoords=False,
                              export_extras=False, export_cameras=False, export_lights=False)

# ---------- node-animated characters ----------
ORIG = '/home/claude/remake-a/orig/'
def load_char(name):
    import glbtool; tmp = '/home/claude/remake-a/tmp_' + name + '.glb'
    glbtool.strip_anims(ORIG + name + '.glb', tmp); reset(); bpy.ops.import_scene.gltf(filepath=tmp)
    bpy.context.view_layer.update(); return world_bb()

def swap(objname, parts, smooth=50):
    """replace a character part's mesh: parts were built in that node's local space"""
    tgt = bpy.data.objects[objname]; o = finish('tmp_' + objname, parts, smooth)
    tgt.data = o.data; tgt.data.name = objname; bpy.data.objects.remove(o)

def rbox(sx, sy, sz, col, role, loc, bev=None, rot=(0, 0, 0), seg=3):
    return part(g_box(sx, sy, sz), col, role, loc, rot=rot, bev=bev if bev is not None else min(sx, sy, sz) * 0.28, seg=seg, ang=30)

def export_char(name, mn, mx):
    import glbtool
    objs = [o for o in bpy.context.scene.objects if o.type == 'MESH']
    s = fit(objs, mn, mx); n = tris()
    tmp = '/home/claude/remake-a/tmp_static_' + name + '.glb'; export(tmp)
    glbtool.merge(ORIG + name + '.glb', tmp, '/home/claude/remake-a/out/' + name + '.glb')
    print('scale', s, 'tris', n)
