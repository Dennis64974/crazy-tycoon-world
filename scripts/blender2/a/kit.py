# Tiny hard-surface kit for the tower models (@model-a). Authoring space = the game's: x right, y up, z toward the viewer.
# Every part goes into (node, material); a node is one object with its own pivot, so the game can move it.
# Vertex colours carry the second tone of a material (multiplied with the tint the game sets).
import bpy, bmesh, math, json, struct, os
from mathutils import Vector, Matrix, Euler
R = math.radians
class Kit:
    def __init__(s, mats, q=1.):
        bpy.ops.wm.read_factory_settings(use_empty=True)
        s.q = q; s.mats = {}; s.order = list(mats); s.nodes = {}; s.piv = {}; s.cur = None
        for n, (c, rough, metal, e) in mats.items():
            m = bpy.data.materials.new(n); m.use_nodes = True; nt = m.node_tree; b = nt.nodes['Principled BSDF']
            lin = [((x/255+.055)/1.055)**2.4 if x > 10 else x/255/12.92 for x in bytes.fromhex(c[1:])]
            b.inputs['Base Color'].default_value = (*lin, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
            if e: b.inputs['Emission Color'].default_value = (*lin, 1); b.inputs['Emission Strength'].default_value = e
            m['lin'] = lin; s.mats[n] = m
        s.node('Body')
    def node(s, name, piv=(0, 0, 0)):
        s.cur = name
        if name not in s.nodes: s.nodes[name] = {}; s.piv[name] = Vector(piv)
    def _add(s, bm, mat, pos, rot, v, bev, seg, ang=35):
        if bev:
            es = [e for e in bm.edges if e.is_boundary or (len(e.link_faces) == 2 and e.calc_face_angle(0) > R(ang))]
            bmesh.ops.bevel(bm, geom=es, offset=bev, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
        M = Matrix.Translation(Vector(pos)) @ Euler([R(a) for a in rot], 'XYZ').to_matrix().to_4x4()
        bm.transform(M)
        c = (v, v, v, 1) if isinstance(v, (int, float)) else (*v, 1)
        s.nodes[s.cur].setdefault(mat, []).append((bm, c))
    def box(s, mat, dims, pos, bev=.025, seg=2, rot=(0, 0, 0), v=1., top=(1, 1), shift=(0, 0)):
        if s.q < 1 and min(dims) < .2: seg = 1
        bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1)
        for q in bm.verts:
            t = q.co.y > 0
            q.co = Vector((q.co.x*dims[0]*(top[0] if t else 1)+(shift[0] if t else 0), q.co.y*dims[1], q.co.z*dims[2]*(top[1] if t else 1)+(shift[1] if t else 0)))
        s._add(bm, mat, pos, rot, v, min(bev, min(dims)*.45), seg)
    def lathe(s, mat, prof, pos=(0, 0, 0), axis='y', n=20, rot=None, v=1., bev=0, seg=2, squash=(1, 1), a0=0):   # a closed profile gives a tube, an open one is capped
        if n >= 12: n = max(8, round(n*s.q))
        bm = bmesh.new(); rings = []
        for r, y in prof:
            if r < 1e-5: rings.append([bm.verts.new((0, y, 0))])
            else: rings.append([bm.verts.new((r*math.cos(R(a0)+2*math.pi*i/n)*squash[0], y, r*math.sin(R(a0)+2*math.pi*i/n)*squash[1])) for i in range(n)])
        for a, b in zip(rings, rings[1:]):
            for i in range(n):
                j = (i+1) % n
                f = [a[i % len(a)], a[j % len(a)], b[j % len(b)], b[i % len(b)]]; f = list(dict.fromkeys(f))
                if len(f) > 2: bm.faces.new(f)
        for q in (rings[0], rings[-1]) if tuple(prof[0]) != tuple(prof[-1]) else ():
            if len(q) > 2: bm.faces.new(q)
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s._add(bm, mat, pos, rot or {'y': (0, 0, 0), 'x': (0, 0, -90), 'z': (90, 0, 0)}[axis], v, bev, seg)
    def cyl(s, mat, r, h, pos, axis='y', n=18, r2=None, bev=.012, seg=1, rot=None, v=1.):
        r2 = r if r2 is None else r2; bev = 0 if r < .06 and s.q < 1 else bev
        if r < .06 and s.q < 1: n = min(n, 8)
        s.lathe(mat, [(r, -h/2), (r2, h/2)], pos, axis, n, rot, v, bev, seg)
    def ring(s, mat, ro, ri, h, pos, axis='y', n=22, bev=.01, seg=1, rot=None, v=1.):   # flat washer / collar
        if n >= 12: n = max(8, round(n*s.q))
        bm = bmesh.new(); L = []
        for r, y in ((ro, -h/2), (ro, h/2), (ri, h/2), (ri, -h/2)): L.append([bm.verts.new((r*math.cos(2*math.pi*i/n), y, r*math.sin(2*math.pi*i/n))) for i in range(n)])
        for k in range(4):
            for i in range(n): j = (i+1) % n; bm.faces.new((L[k][i], L[k][j], L[(k+1) % 4][j], L[(k+1) % 4][i]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s._add(bm, mat, pos, rot or {'y': (0, 0, 0), 'x': (0, 0, -90), 'z': (90, 0, 0)}[axis], v, bev, seg)
    def tor(s, mat, Ro, r, pos, axis='y', n=24, m=8, rot=None, v=1.):
        if n >= 12: n = max(8, round(n*s.q))
        bm = bmesh.new(); V = [[bm.verts.new(((Ro+r*math.cos(2*math.pi*j/m))*math.cos(2*math.pi*i/n), r*math.sin(2*math.pi*j/m), (Ro+r*math.cos(2*math.pi*j/m))*math.sin(2*math.pi*i/n))) for j in range(m)] for i in range(n)]
        for i in range(n):
            for j in range(m): bm.faces.new((V[i][j], V[i][(j+1) % m], V[(i+1) % n][(j+1) % m], V[(i+1) % n][j]))
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s._add(bm, mat, pos, rot or {'y': (0, 0, 0), 'x': (0, 0, -90), 'z': (90, 0, 0)}[axis], v, 0, 1)
    def sph(s, mat, r, pos, sc=(1, 1, 1), n=16, m=9, rot=(0, 0, 0), v=1., lo=-90, hi=90):   # lo/hi latitude: domes
        P = [(max(0, r*math.cos(R(lo+(hi-lo)*i/m))), r*math.sin(R(lo+(hi-lo)*i/m))) for i in range(m+1)]
        P = [(0 if q < 1e-4 else q, y) for q, y in P]
        k = len(s.nodes[s.cur].get(mat, [])); s.lathe(mat, P, (0, 0, 0), 'y', n, None, v)
        bm = s.nodes[s.cur][mat][k][0]; bm.transform(Matrix.Diagonal((*sc, 1))); bm.transform(Matrix.Translation(Vector(pos)) @ Euler([R(a) for a in rot], 'XYZ').to_matrix().to_4x4())
    def tube(s, mat, pts, r, n=8, v=1., steps=5, r2=None):   # smooth pipe through the points
        P = [Vector(p) for p in pts]; C = []
        for i in range(len(P)-1):
            a, b, c, d = P[max(i-1, 0)], P[i], P[i+1], P[min(i+2, len(P)-1)]
            for k in range(steps if len(P) > 2 else 1):
                t = k/(steps if len(P) > 2 else 1); C.append(.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
        C.append(P[-1]); bm = bmesh.new(); L = []; up = None
        for i, p in enumerate(C):
            T = (C[min(i+1, len(C)-1)]-C[max(i-1, 0)]).normalized()
            if up is None: up = T.orthogonal().normalized()
            up = (up-T*up.dot(T)).normalized(); w = T.cross(up); rr = r if r2 is None else r+(r2-r)*i/(len(C)-1)
            L.append([bm.verts.new(p+up*rr*math.cos(2*math.pi*j/n)+w*rr*math.sin(2*math.pi*j/n)) for j in range(n)])
        for a, b in zip(L, L[1:]):
            for j in range(n): bm.faces.new((a[j], a[(j+1) % n], b[(j+1) % n], b[j]))
        bm.faces.new(L[0]); bm.faces.new(L[-1]); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s._add(bm, mat, (0, 0, 0), (0, 0, 0), v, 0, 1)
    def ext(s, mat, outline, depth, pos, axis='z', bev=.015, seg=1, rot=None, v=1.):   # extruded outline (x,y); axis = direction of depth
        bm = bmesh.new(); a = [bm.verts.new((x, y, -depth/2)) for x, y in outline]; b = [bm.verts.new((x, y, depth/2)) for x, y in outline]; n = len(a)
        for i in range(n): bm.faces.new((a[i], a[(i+1) % n], b[(i+1) % n], b[i]))
        bm.faces.new(a); bm.faces.new(b); bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        s._add(bm, mat, pos, rot or {'z': (0, 0, 0), 'x': (0, 90, 0), 'y': (-90, 0, 0)}[axis], v, bev, seg)
    def finish(s, path):
        n = 0
        for name, parts in s.nodes.items():
            if not parts: continue
            me = bpy.data.meshes.new(name); out = bmesh.new(); col = out.loops.layers.float_color.new('Col'); mk = [m for m in s.order if m in parts]
            for mi, mat in enumerate(mk):
                for bm, c in parts[mat]:
                    t = bpy.data.meshes.new('t'); bm.to_mesh(t); bm.free(); k = len(out.faces); out.from_mesh(t); bpy.data.meshes.remove(t); out.faces.ensure_lookup_table()
                    for f in out.faces[k:]:
                        f.material_index = mi; f.smooth = True
                        for l in f.loops: l[col] = c
            piv = s.piv[name]; out.transform(Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1))) @ Matrix.Translation(-piv))
            out.normal_update(); bmesh.ops.triangulate(out, faces=out.faces[:], quad_method='BEAUTY', ngon_method='EAR_CLIP'); out.to_mesh(me); out.free()
            for m in mk: me.materials.append(s.mats[m])
            me.set_sharp_from_angle(angle=R(38)); o = bpy.data.objects.new(name, me); bpy.context.scene.collection.objects.link(o)
            o.location = (piv.x, -piv.z, piv.y); w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 60
            bpy.context.view_layer.objects.active = o; o.select_set(True); bpy.ops.object.modifier_apply(modifier='w')
            me.calc_loop_triangles(); n += len(me.loop_triangles); me.color_attributes.active_color = me.color_attributes['Col']; me.color_attributes.render_color_index = 0
        for m in s.mats.values():
            nt = m.node_tree; b = nt.nodes['Principled BSDF']; vc = nt.nodes.new('ShaderNodeVertexColor'); vc.layer_name = 'Col'; mx = nt.nodes.new('ShaderNodeMix'); mx.data_type = 'RGBA'; mx.blend_type = 'MULTIPLY'
            mx.inputs[0].default_value = 1; mx.inputs[7].default_value = (*m['lin'], 1); nt.links.new(vc.outputs[0], mx.inputs[6]); nt.links.new(mx.outputs[2], b.inputs['Base Color'])
        bpy.ops.export_scene.gltf(filepath=path, export_format='GLB', export_yup=True, export_apply=True, export_texcoords=False, export_tangents=False, export_animations=False, export_vertex_color='ACTIVE', export_all_vertex_colors=False, export_active_vertex_color_when_no_material=False)
        pack(path); print('%-22s %5d tris %6.1f KB' % (os.path.basename(path), n, os.path.getsize(path)/1024), bbox(path)); return n
def _rd(p): b = open(p, 'rb').read(); n = struct.unpack('<I', b[12:16])[0]; return json.loads(b[20:20+n]), b[28+n:]
def bbox(p):
    j, _ = _rd(p); mn = [9e9]*3; mx = [-9e9]*3
    for nd in j['nodes']:
        if 'mesh' not in nd: continue
        t = nd.get('translation', [0, 0, 0])
        for pr in j['meshes'][nd['mesh']]['primitives']:
            a = j['accessors'][pr['attributes']['POSITION']]
            for i in range(3): mn[i] = min(mn[i], a['min'][i]+t[i]); mx[i] = max(mx[i], a['max'][i]+t[i])
    return [round(x, 2) for x in mn], [round(x, 2) for x in mx]
def pack(p):   # normals -> int8, colours -> uint8 (KHR_mesh_quantization), positions stay float; about 40% smaller
    import array
    j, B = _rd(p); out = bytearray(); views = []; F = {5126: 'f', 5123: 'H', 5125: 'I', 5121: 'B'}; N = {'SCALAR': 1, 'VEC3': 3, 'VEC4': 4}; done = {}
    def rd(i):
        a = j['accessors'][i]; v = j['bufferViews'][a['bufferView']]; d = array.array(F[a['componentType']]); k = N[a['type']]; d.frombytes(B[v.get('byteOffset', 0)+a.get('byteOffset', 0):][:a['count']*k*d.itemsize]); return d, k
    def put(i, data, tgt, **kw):
        while len(out) % 4: out.append(0)
        views.append({'buffer': 0, 'byteOffset': len(out), 'byteLength': len(data), 'target': tgt, **({'byteStride': kw['st']} if 'st' in kw else {})}); out.extend(data); a = j['accessors'][i]; a['bufferView'] = len(views)-1; a.pop('byteOffset', None); done[i] = 1
    for me in j['meshes']:
        for pr in me['primitives']:
            for sem, i in list(pr['attributes'].items()):
                if i in done: continue
                a = j['accessors'][i]
                if sem == 'POSITION': d, k = rd(i); put(i, d.tobytes(), 34962, st=12)
                elif sem == 'NORMAL':
                    d, k = rd(i); o = array.array('b'); [o.extend((round(d[q]*127), round(d[q+1]*127), round(d[q+2]*127), 0)) for q in range(0, len(d), 3)]; put(i, o.tobytes(), 34962, st=4); a['componentType'] = 5120; a['normalized'] = True
                elif sem == 'COLOR_0':
                    d, k = rd(i); sc = 1/255 if a['componentType'] == 5121 else 1/65535 if a['componentType'] == 5123 else 1; o = array.array('B')
                    for q in range(0, len(d), k): o.extend([max(0, min(255, round(d[q+w]*sc*255))) for w in range(3)]+[255])
                    put(i, o.tobytes(), 34962, st=4); a['componentType'] = 5121; a['normalized'] = True; a['type'] = 'VEC4'; a.pop('min', None); a.pop('max', None)
                else: pr['attributes'].pop(sem)
            i = pr['indices']
            if i not in done: d, k = rd(i); put(i, array.array('H' if max(d) < 65535 else 'I', d).tobytes(), 34963); j['accessors'][i]['componentType'] = 5123 if max(d) < 65535 else 5125
    j['bufferViews'] = views; j['buffers'] = [{'byteLength': len(out)}]; j['extensionsUsed'] = sorted(set(j.get('extensionsUsed', []) + ['KHR_mesh_quantization'])); j['extensionsRequired'] = sorted(set(j.get('extensionsRequired', []) + ['KHR_mesh_quantization']))
    J = json.dumps(j, separators=(',', ':')).encode(); J += b' '*(-len(J) % 4); out += b'\0'*(-len(out) % 4)
    open(p, 'wb').write(struct.pack('<III', 0x46546C67, 2, 28+len(J)+len(out))+struct.pack('<II', len(J), 0x4E4F534A)+J+struct.pack('<II', len(out), 0x004E4942)+bytes(out))
ROBOT = {'Armor': ('#c2d1e6', .42, .2, 0), 'Trim': ('#f2ad2e', .35, .45, 0), 'DarkMetal': ('#212630', .5, .4, 0), 'CoreGlow': ('#33e0ff', .3, 0, 2), 'VisorGlow': ('#8af4ff', .3, 0, 2.5)}
MACH = {'Chassis': ('#8a96a8', .5, .2, 0), 'Metal': ('#b4bcc9', .35, .7, 0), 'Accent': ('#eb9424', .4, .25, 0), 'Emissive': ('#33e0ff', .3, 0, 2)}
def star(n, ro, ri, a0=90): return [((ro if i % 2 == 0 else ri)*math.cos(R(a0+180*i/n)), (ro if i % 2 == 0 else ri)*math.sin(R(a0+180*i/n))) for i in range(2*n)]
def gear(n, ro, ri, k=.32):   # toothed outline
    P = []
    for i in range(n):
        for f, r in ((-.5+k*.55, ri), (-k*.6, ro), (k*.6, ro), (.5-k*.55, ri)): a = 2*math.pi*(i+f)/n; P.append((r*math.cos(a), r*math.sin(a)))
    return P
def arrow(w, h, sw=.45, hh=.5): return [(-w/2, h/2-h*hh), (0, h/2), (w/2, h/2-h*hh), (w*sw/2, h/2-h*hh), (w*sw/2, -h/2), (-w*sw/2, -h/2), (-w*sw/2, h/2-h*hh)]
def chev(w, h, t): return [(-w/2, -h/2), (0, h/2-t), (w/2, -h/2), (w/2, -h/2+t), (0, h/2), (-w/2, -h/2+t)]
def arc(ro, ri, a0, a1, k=8): return [(ro*math.cos(R(a0+(a1-a0)*i/k)), ro*math.sin(R(a0+(a1-a0)*i/k))) for i in range(k+1)]+[(ri*math.cos(R(a1+(a0-a1)*i/k)), ri*math.sin(R(a1+(a0-a1)*i/k))) for i in range(k+1)]
def rr(w, h, r, k=3): return [(sx*(w/2-r)+r*math.cos(R(a+90*i/k)), sy*(h/2-r)+r*math.sin(R(a+90*i/k))) for sx, sy, a in ((1, 1, 0), (-1, 1, 90), (-1, -1, 180), (1, -1, 270)) for i in range(k+1)]
