# glb helpers for the node-animated Kenney characters: strip animations (for a clean rest-pose import) and graft the
# ORIGINAL animations + node tree onto newly exported meshes, so every clip stays byte-identical.
import json, struct, copy

def read(p):
    b = open(p, 'rb').read(); off = 12; J = B = None
    while off < len(b):
        ln, ty = struct.unpack('<II', b[off:off + 8]); d = b[off + 8: off + 8 + ln]
        if ty == 0x4E4F534A: J = json.loads(d)
        else: B = d
        off += 8 + ln
    return J, B or b''

def write(p, J, B):
    js = json.dumps(J, separators=(',', ':')).encode(); js += b' ' * (-len(js) % 4); B = B + b'\0' * (-len(B) % 4)
    out = struct.pack('<III', 0x46546C67, 2, 12 + 8 + len(js) + 8 + len(B)) + struct.pack('<II', len(js), 0x4E4F534A) + js + struct.pack('<II', len(B), 0x004E4942) + B
    open(p, 'wb').write(out)

def strip_anims(src, dst):
    J, B = read(src); J.pop('animations', None); write(dst, J, B)

def merge(orig, new, out):
    O, OB = read(orig); N, NB = read(new)
    R = {'asset': O['asset'], 'scene': O.get('scene', 0), 'scenes': O['scenes'], 'nodes': copy.deepcopy(O['nodes']),
         'meshes': N['meshes'], 'materials': N.get('materials', []), 'accessors': [], 'bufferViews': [], 'buffers': []}
    blob = bytearray(); bvmap = {}
    def addbv(src_json, src_bin, i, tag):
        if (tag, i) in bvmap: return bvmap[(tag, i)]
        bv = dict(src_json['bufferViews'][i]); s = bv.get('byteOffset', 0); d = src_bin[s:s + bv['byteLength']]
        while len(blob) % 4: blob.append(0)
        bv['byteOffset'] = len(blob); bv['buffer'] = 0; blob.extend(d)
        R['bufferViews'].append(bv); bvmap[(tag, i)] = len(R['bufferViews']) - 1; return bvmap[(tag, i)]
    for a in N['accessors']:                       # new geometry accessors keep their indices
        a = dict(a); a['bufferView'] = addbv(N, NB, a['bufferView'], 'n'); R['accessors'].append(a)
    newmesh = {n['name']: n['mesh'] for n in N['nodes'] if 'mesh' in n}
    for n in R['nodes']:
        if 'mesh' in n: n['mesh'] = newmesh[n['name']]
    acc = {}
    def adda(i):
        if i not in acc:
            a = dict(O['accessors'][i]); a['bufferView'] = addbv(O, OB, a['bufferView'], 'o'); R['accessors'].append(a); acc[i] = len(R['accessors']) - 1
        return acc[i]
    anims = copy.deepcopy(O.get('animations', []))
    for an in anims:
        for s in an['samplers']: s['input'] = adda(s['input']); s['output'] = adda(s['output'])
    if anims: R['animations'] = anims
    R['buffers'] = [{'byteLength': len(blob)}]
    write(out, R, bytes(blob))

def quantize_colors(p):
    """COLOR_0 float VEC4 -> normalized unsigned byte (4x smaller); repacks every accessor into its own bufferView"""
    import array
    J, B = read(p); col = set()
    for m in J['meshes']:
        for pr in m['primitives']:
            if 'COLOR_0' in pr['attributes']: col.add(pr['attributes']['COLOR_0'])
    SZ = {5126: 4, 5125: 4, 5123: 2, 5121: 1, 5122: 2, 5120: 1}; NC = {'SCALAR': 1, 'VEC2': 2, 'VEC3': 3, 'VEC4': 4, 'MAT4': 16}
    blob = bytearray(); views = []
    for i, a in enumerate(J['accessors']):
        bv = J['bufferViews'][a['bufferView']]; n = a['count'] * NC[a['type']]; es = SZ[a['componentType']]
        assert not bv.get('byteStride') or bv['byteStride'] == es * NC[a['type']]
        s = bv.get('byteOffset', 0) + a.get('byteOffset', 0); d = B[s:s + n * es]
        if i in col and a['componentType'] == 5126:
            f = array.array('f'); f.frombytes(d); nc = NC[a['type']]
            out = bytearray()
            for k in range(a['count']):
                v = [max(0, min(255, round(x * 255))) for x in f[k * nc:(k + 1) * nc]]
                out.extend(v + ([255] if nc == 3 else []))
            d = bytes(out); a['componentType'] = 5121; a['normalized'] = True; a['type'] = 'VEC4'
            a.pop('min', None); a.pop('max', None)
        while len(blob) % 4: blob.append(0)
        nv = {'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(d)}
        if 'target' in bv: nv['target'] = bv['target']
        views.append(nv); a['bufferView'] = len(views) - 1; a.pop('byteOffset', None); blob.extend(d)
    J['bufferViews'] = views; J['buffers'] = [{'byteLength': len(blob)}]
    write(p, J, bytes(blob))
