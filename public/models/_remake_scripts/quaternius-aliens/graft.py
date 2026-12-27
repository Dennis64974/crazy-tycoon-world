# Rigged-model helper (@remake-d): write edited Blender meshes back INTO the original glTF.
# Nodes, skin (joints + inverse bind matrices) and animations are copied byte-for-byte; only mesh primitives
# (+ materials) are replaced. Joint indices are mapped by bone NAME to the original skin joint order.
import bpy, json, struct, os, math
import numpy as np
def mesh_prims(o, joint_names, mat_index):
    """evaluated mesh of object o (armature modifier must be off) -> list of (material_index, dict of arrays)"""
    dg = bpy.context.evaluated_depsgraph_get(); oe = o.evaluated_get(dg); me = oe.to_mesh()
    me.calc_loop_triangles()
    gname = {g.index: g.name for g in o.vertex_groups}; jidx = {n: i for i, n in enumerate(joint_names)}
    vw = []
    for v in me.vertices:
        w = sorted(((g.weight, jidx[gname[g.group]]) for g in v.groups if g.weight > 1e-4 and gname.get(g.group) in jidx), reverse=True)[:4]
        s = sum(x[0] for x in w) or 1; w = [(a / s, j) for a, j in w] + [(0.0, 0)] * (4 - len(w)); vw.append(w)
    col = me.color_attributes.get('Color'); uv = me.uv_layers.active
    cn = me.corner_normals
    out = {}
    for t in me.loop_triangles:
        mi = mat_index[me.materials[t.material_index].name]
        P = out.setdefault(mi, {'key': {}, 'pos': [], 'nrm': [], 'uv': [], 'col': [], 'j': [], 'w': [], 'idx': []})
        for li in t.loops:
            vi = me.loops[li].vertex_index; n = cn[li].vector
            c = tuple(col.data[li].color) if col and col.domain == 'CORNER' else (tuple(col.data[vi].color) if col else (1, 1, 1, 1))
            u = tuple(uv.data[li].uv) if uv else (0, 0)
            k = (vi, round(n.x, 3), round(n.y, 3), round(n.z, 3), round(c[0], 3), round(c[1], 3), round(c[2], 3), round(u[0], 4), round(u[1], 4))
            if k not in P['key']:
                P['key'][k] = len(P['pos']); p = me.vertices[vi].co
                P['pos'].append((p.x, p.z, -p.y)); P['nrm'].append((n.x, n.z, -n.y)); P['uv'].append((u[0], 1 - u[1]))
                P['col'].append(c); P['j'].append([j for _, j in vw[vi]]); P['w'].append([a for a, _ in vw[vi]])
            P['idx'].append(P['key'][k])
    oe.to_mesh_clear()
    return out
def write(orig, dst, meshes, materials):
    """meshes: {mesh_index: {mat_index: arrays}}; materials: full new materials list (glTF dicts)"""
    j = json.load(open(orig)); base = os.path.dirname(orig)
    raw = open(os.path.join(base, j['buffers'][0]['uri']), 'rb').read()
    keep = set()
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: keep.add(s['inverseBindMatrices'])
    for a in j.get('animations', []):
        for sm in a['samplers']: keep.update((sm['input'], sm['output']))
    blob = bytearray(); views = []; accs = []; remap = {}
    def add_view(data, target=None):
        while len(blob) % 4: blob.append(0)
        v = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(data)}
        if target: v['target'] = target
        blob.extend(data); views.append(v); return len(views) - 1
    for ai in sorted(keep):
        a = dict(j['accessors'][ai]); bv = j['bufferViews'][a['bufferView']]
        size = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}[a['type']] * {5126: 4, 5123: 2, 5121: 1, 5125: 4}[a['componentType']]
        st = bv.get('byteStride', size); off = bv.get('byteOffset', 0) + a.get('byteOffset', 0)
        data = b''.join(raw[off + i*st: off + i*st + size] for i in range(a['count']))
        a['bufferView'] = add_view(data); a.pop('byteOffset', None); accs.append(a); remap[ai] = len(accs) - 1
    for s in j.get('skins', []):
        if 'inverseBindMatrices' in s: s['inverseBindMatrices'] = remap[s['inverseBindMatrices']]
    for a in j.get('animations', []):
        for sm in a['samplers']: sm['input'] = remap[sm['input']]; sm['output'] = remap[sm['output']]
    def acc(arr, ctype, typ, target, norm=False, minmax=False):
        arr = np.asarray(arr); v = add_view(arr.tobytes(), target)
        a = {'bufferView': v, 'componentType': ctype, 'count': len(arr), 'type': typ}
        if norm: a['normalized'] = True
        if minmax: a['min'] = arr.min(0).tolist(); a['max'] = arr.max(0).tolist()
        accs.append(a); return len(accs) - 1
    for mi, prims in meshes.items():
        P = []
        for mat, d in sorted(prims.items()):
            nv = len(d['pos']); it = np.uint16 if nv < 65536 else np.uint32
            attrs = {'POSITION': acc(np.float32(d['pos']), 5126, 'VEC3', 34962, minmax=True), 'NORMAL': acc(np.float32([np.array(n) / (np.linalg.norm(n) or 1) for n in d['nrm']]), 5126, 'VEC3', 34962),
                     'TEXCOORD_0': acc(np.float32(d['uv']), 5126, 'VEC2', 34962),
                     'COLOR_0': acc(np.uint16(np.clip(np.float32(d['col']), 0, 1) * 65535 + 0.5), 5123, 'VEC4', 34962, norm=True),
                     'JOINTS_0': acc(np.uint8(d['j']), 5121, 'VEC4', 34962), 'WEIGHTS_0': acc(np.float32(d['w']), 5126, 'VEC4', 34962)}
            P.append({'attributes': attrs, 'indices': acc(np.array(d['idx'], it), 5123 if it == np.uint16 else 5125, 'SCALAR', 34963), 'material': mat})
        j['meshes'][mi]['primitives'] = P
    j['accessors'] = accs; j['bufferViews'] = views; j['materials'] = materials
    j.pop('textures', None); j.pop('images', None); j.pop('samplers', None)
    binname = os.path.basename(dst)[:-5] + '.bin'; j['buffers'] = [{'uri': binname, 'byteLength': len(blob)}]
    used = set()
    for m in materials: used.update(m.get('extensions', {}).keys())
    if used: j['extensionsUsed'] = sorted(used)
    else: j.pop('extensionsUsed', None)
    j['asset']['generator'] = 'Crazy Tycoon remake (@remake-d) on ' + j['asset'].get('generator', '')
    os.makedirs(os.path.dirname(dst), exist_ok=True)
    open(os.path.join(os.path.dirname(dst), binname), 'wb').write(blob); json.dump(j, open(dst, 'w'), separators=(',', ':'))
def srgb(h):
    h = h.lstrip('#'); c = [int(h[i:i+2], 16)/255 for i in (0, 2, 4)]
    return [round(x/12.92 if x <= 0.04045 else ((x+0.055)/1.055)**2.4, 4) for x in c]
def M(name, col, rough=0.55, metal=0.0, emit=None, strength=1.0):
    m = {'name': name, 'doubleSided': True, 'pbrMetallicRoughness': {'baseColorFactor': srgb(col) + [1], 'roughnessFactor': rough, 'metallicFactor': metal}}
    if emit:
        m['emissiveFactor'] = srgb(emit)
        if strength > 1: m['extensions'] = {'KHR_materials_emissive_strength': {'emissiveStrength': strength}}
    return m
