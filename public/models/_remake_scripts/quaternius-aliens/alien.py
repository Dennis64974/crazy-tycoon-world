# Shared alien remake routine (@remake-d). Keeps armature/skin/animations untouched (see graft.py);
# rebuilds the skinned mesh surface (optional subdivision, clean normals), two-tone stylized vertex colours, new materials.
import sys, json, math; sys.path.insert(0, __import__('os').path.dirname(__import__('os').path.abspath(__file__)))
import bpy, bmesh, numpy as np
from mathutils import Vector
import graft
def hexlin(h): return graft.srgb(h)
def remake(src, dst, mats, subdiv=0, tone=None, extras=None, cavity=0.0):
    """mats: {orig material name: graft.M(...)} (same order as original list is kept).
    tone: {material name: (back multiplier hex, belly multiplier hex)} -> per-corner vertex colour gradient (normal facing down = belly)."""
    bpy.ops.wm.read_factory_settings(use_empty=True); bpy.ops.import_scene.gltf(filepath=src)
    j = json.load(open(src)); joints = [j['nodes'][k]['name'] for k in j['skins'][0]['joints']]
    order = [m['name'] for m in j['materials']]; order += [k for k in mats if k not in order]; new_mats = [mats[n] for n in order]; mindex = {n: i for i, n in enumerate(order)}
    nodes = {n['name']: n['mesh'] for n in j['nodes'] if 'mesh' in n}
    out = {}
    for o in [o for o in bpy.context.scene.objects if o.type == 'MESH' and o.name in nodes]:
        for md in list(o.modifiers): o.modifiers.remove(md)          # rest geometry, no armature deform
        bpy.context.view_layer.objects.active = o
        with bpy.context.temp_override(object=o, active_object=o):
            if o.data.has_custom_normals: bpy.ops.mesh.customdata_custom_splitnormals_clear()
        if extras: extras(o, joints)
        for p in o.data.polygons: p.use_smooth = True
        if subdiv:
            s = o.modifiers.new('sub', 'SUBSURF'); s.levels = subdiv; s.render_levels = subdiv; s.uv_smooth = 'PRESERVE_BOUNDARIES'
        me = o.data
        if tone:
            col = me.color_attributes.get('Color') or me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
            if col.domain != 'CORNER':
                me.color_attributes.remove(col); col = me.color_attributes.new('Color', 'BYTE_COLOR', 'CORNER')
            zs = [v.co.z for v in me.vertices]; z0, z1 = min(zs), max(zs)
            vn = [v.normal for v in me.vertices]
            cav = [0.0] * len(me.vertices)
            if cavity:                                             # curvature: + concave (crease) / - convex (ridge)
                acc = [[0.0, 0] for _ in me.vertices]
                for e in me.edges:
                    a, b = e.vertices; d = me.vertices[b].co - me.vertices[a].co; L = d.length or 1
                    acc[a][0] += d.dot(vn[a]) / L; acc[a][1] += 1; acc[b][0] -= d.dot(vn[b]) / L; acc[b][1] += 1
                cav = [x / max(1, n) for x, n in acc]
                for _ in range(2):                                 # smooth it a little
                    nb = [[0.0, 0] for _ in me.vertices]
                    for e in me.edges:
                        a, b = e.vertices; nb[a][0] += cav[b]; nb[a][1] += 1; nb[b][0] += cav[a]; nb[b][1] += 1
                    cav = [(cav[i] + x) / (1 + n) for i, (x, n) in enumerate(nb)]
            for p in me.polygons:
                nm = me.materials[p.material_index].name; t = tone.get(nm)
                for li in p.loop_indices:
                    vi = me.loops[li].vertex_index
                    if not t: col.data[li].color = (1, 1, 1, 1); continue
                    back, belly = [np.array(graft.srgb(h)) for h in t]
                    b = min(1, max(0, (-vn[vi].z + 0.7) / 1.5)) ** 1.5                 # faces down -> belly tone (soft)
                    hgt = (me.vertices[vi].co.z - z0) / (z1 - z0 or 1)
                    c = back * (1 - b) + belly * b
                    c = c * (0.88 + 0.12 * hgt)
                    k = cav[vi] * cavity; c = c * (1 - min(0.45, max(0, k)))                                       # a touch darker toward the feet
                    # BYTE_COLOR stores sRGB; we want the LINEAR multiplier, Blender converts on read/write via .color (linear)
                    col.data[li].color = (float(c[0]), float(c[1]), float(c[2]), 1.0)
        out[nodes[o.name]] = graft.mesh_prims(o, joints, mindex)
    graft.write(src, dst, out, new_mats)
    return sum(len(d['idx']) // 3 for m in out.values() for d in m.values())

def add_part(o, bm_build, bone, mat_name):
    """add a new rigid part (built by bm_build(bm)) into skinned object o, 100% weighted to bone, using material mat_name"""
    me = bpy.data.meshes.new('part'); bm = bmesh.new(); bm_build(bm); bm.to_mesh(me); bm.free()
    p = bpy.data.objects.new('part', me); bpy.context.scene.collection.objects.link(p)
    mat = bpy.data.materials.get(mat_name) or bpy.data.materials.new(mat_name)
    me.materials.append(mat)
    vg = p.vertex_groups.new(name=bone); vg.add(list(range(len(me.vertices))), 1.0, 'REPLACE')
    for poly in me.polygons: poly.use_smooth = True
    bpy.ops.object.select_all(action='DESELECT'); p.select_set(True); o.select_set(True); bpy.context.view_layer.objects.active = o
    bpy.ops.object.join()
def verts_of(o, mat_name):
    mi = [i for i, m in enumerate(o.data.materials) if m.name == mat_name][0]
    vs = {v for p in o.data.polygons if p.material_index == mi for v in p.vertices}
    return [o.data.vertices[i].co.copy() for i in vs]
