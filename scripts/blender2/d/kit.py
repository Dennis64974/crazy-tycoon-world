# Model kit for the city models (Blender 5.x as a Python module). Blender Z up, front = -Y (glTF +Z).
# One vertex-coloured mesh per material slot, so a model is at most 4 draw calls. Own compact .glb writer (int8 normals).
#   b = Kit(); b.box(...); b.save('st-bin.glb', fit=(x,y,z))        (fit = glTF width, height, depth of the model it replaces)
import bpy, bmesh, math, json, struct, os
import numpy as np
from mathutils import Vector, Matrix, Euler
OUT = os.environ.get('OUT', os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..', '..', 'public', 'models'))
# slot: (roughness, metalness, emissive, opacity)
SLOTS = {'B': (.72, .02, None, 1), 'M': (.38, .72, None, 1), 'P': (.3, .12, None, 1), 'W': (.12, .5, None, 1), 'G': (.4, 0, (1, .82, .5), 1), 'C': (.4, 0, (.25, .8, 1), 1), 'R': (.4, 0, (1, .16, .12), 1), 'O': (.32, .85, None, 1)}
def lin(h):
    if isinstance(h, str): h = h.lstrip('#'); c = [int(h[i:i+2], 16) / 255 for i in (0, 2, 4)]
    else: c = h
    return tuple(x / 12.92 if x <= .04045 else ((x + .055) / 1.055) ** 2.4 for x in c)
D2R = math.pi / 180
class Kit:
    def __init__(s, bev=.02): s.parts = []; s.bev = bev; s.piv = {}; s.node = 'model'; s.slots = dict(SLOTS)
    def _add(s, bm, col, slot, bev, seg, at, rot, ang=40, grad=None, flat=False):
        bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
        if bev:
            es = [e for e in bm.edges if len(e.link_faces) == 2 and e.calc_face_angle(0) > ang * D2R]
            if es: bmesh.ops.bevel(bm, geom=es, offset=bev, segments=seg, profile=.5, affect='EDGES', clamp_overlap=True)
        bmesh.ops.dissolve_degenerate(bm, dist=1e-5, edges=bm.edges)
        m = Matrix.Translation(Vector(at)) @ Euler([r * D2R for r in rot]).to_matrix().to_4x4()
        bmesh.ops.transform(bm, matrix=m, verts=bm.verts)
        s.parts.append([bm, lin(col), slot, s.node, grad, flat]); return s
    def box(s, at, size, col, bev=None, seg=1, rot=(0, 0, 0), slot='B', top=(1, 1), shift=(0, 0), grad=None):
        bm = bmesh.new(); x, y, z = [q / 2 for q in size]
        v = [bm.verts.new((a * x * (top[0] if c > 0 else 1) + (shift[0] if c > 0 else 0), b * y * (top[1] if c > 0 else 1) + (shift[1] if c > 0 else 0), c * z)) for c in (-1, 1) for b in (-1, 1) for a in (-1, 1)]
        for f in ((0, 2, 3, 1), (4, 5, 7, 6), (0, 1, 5, 4), (2, 6, 7, 3), (0, 4, 6, 2), (1, 3, 7, 5)): bm.faces.new([v[i] for i in f])
        return s._add(bm, col, slot, min(s.bev if bev is None else bev, min(size) * .3), seg, at, rot, grad=grad)
    def lathe(s, prof, col, at=(0, 0, 0), n=12, rot=(0, 0, 0), slot='B', bev=0, a0=0, grad=None, flat=False, seg=1):
        bm = bmesh.new(); rings = []
        for r, z in prof: rings.append([bm.verts.new((0, 0, z))] if r < 1e-5 else [bm.verts.new((r * math.cos(a0 * D2R + k / n * math.tau), r * math.sin(a0 * D2R + k / n * math.tau), z)) for k in range(n)])
        for p, q in zip(rings, rings[1:]):
            for k in range(n):
                f = [p[k % len(p)], p[(k + 1) % len(p)], q[(k + 1) % len(q)], q[k % len(q)]]; f = list(dict.fromkeys(f))
                if len(f) > 2: bm.faces.new(f)
        if len(rings[0]) > 2: bm.faces.new(rings[0][::-1])
        if len(rings[-1]) > 2: bm.faces.new(rings[-1])
        return s._add(bm, col, slot, bev, seg, at, rot, grad=grad, flat=flat)
    def cyl(s, at, r, h, col, n=12, r2=None, rot=(0, 0, 0), slot='B', bev=0, a0=0, grad=None, flat=False):
        return s.lathe([(r, -h / 2), (r if r2 is None else r2, h / 2)], col, at, n, rot, slot, bev, a0, grad, flat)
    def rod(s, p, q, r, col, n=6, slot='B', r2=None):
        p, q = Vector(p), Vector(q); d = q - p; e = d.to_track_quat('Z', 'Y').to_euler()
        return s.cyl((p + q) / 2, r, d.length, col, n, r2, [a / D2R for a in e], slot)
    def bar(s, p, q, w, h, col, slot='B', bev=0):   # square bar between two points
        p, q = Vector(p), Vector(q); d = q - p; e = d.to_track_quat('Y', 'Z').to_euler()
        return s.box((p + q) / 2, (w, d.length, h), col, bev, rot=[a / D2R for a in e], slot=slot)
    def tube(s, pts, r, col, n=6, slot='B', closed=False):
        P = [Vector(p) for p in pts]; bm = bmesh.new(); rings = []; N = len(P); up = None
        for i, p in enumerate(P):
            a = P[(i - 1) % N] if closed or i else p; c = P[(i + 1) % N] if closed or i < N - 1 else p; t = (c - a).normalized()
            if up is None: up = t.orthogonal().normalized()
            up = (up - t * up.dot(t)).normalized(); w = t.cross(up)
            rings.append([bm.verts.new(p + (up * math.cos(k / n * math.tau) + w * math.sin(k / n * math.tau)) * r) for k in range(n)])
        for i in range(N if closed else N - 1):
            p, q = rings[i], rings[(i + 1) % N]
            for k in range(n): bm.faces.new((p[k], p[(k + 1) % n], q[(k + 1) % n], q[k]))
        if not closed: bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
        return s._add(bm, col, slot, 0, 1, (0, 0, 0), (0, 0, 0))
    def torus(s, at, R, r, col, n=24, m=6, rot=(0, 0, 0), slot='B', sq=False):
        bm = bmesh.new(); off = .5 if sq else 0
        v = [[bm.verts.new(((R + r * math.cos((j + off) / m * math.tau)) * math.cos(i / n * math.tau), (R + r * math.cos((j + off) / m * math.tau)) * math.sin(i / n * math.tau), r * math.sin((j + off) / m * math.tau))) for j in range(m)] for i in range(n)]
        for i in range(n):
            for j in range(m): bm.faces.new((v[i][j], v[(i + 1) % n][j], v[(i + 1) % n][(j + 1) % m], v[i][(j + 1) % m]))
        return s._add(bm, col, slot, 0, 1, at, rot)
    def ico(s, at, r, col, sub=2, sc=(1, 1, 1), rot=(0, 0, 0), slot='B', noise=0, grad=None, flat=False, seed=0):
        bm = bmesh.new(); bmesh.ops.create_icosphere(bm, subdivisions=sub, radius=r)
        for v in bm.verts:
            if noise: d = v.co.normalized(); v.co *= 1 + noise * (math.sin(d.x * 5 + seed) + math.sin(d.y * 6 + seed * 2.3) + math.sin(d.z * 5.5 + seed * 1.7)) / 3
            v.co = Vector((v.co.x * sc[0], v.co.y * sc[1], v.co.z * sc[2]))
        return s._add(bm, col, slot, 0, 1, at, rot, grad=grad, flat=flat)
    def prism(s, pts, depth, col, at=(0, 0, 0), axis='Y', bev=None, seg=1, rot=(0, 0, 0), slot='B', cuts=0, warp=None, grad=None):
        """extrude a 2D outline: axis X -> pts are (y,z), Y -> (x,z), Z -> (x,y); warp(v) moves points of the cut slices"""
        bm = bmesh.new(); rows = []
        for i in range(cuts + 2):
            d = depth * (i / (cuts + 1) - .5); rows.append([bm.verts.new({'X': (d, u, v), 'Y': (u, d, v), 'Z': (u, v, d)}[axis]) for u, v in pts])
        n = len(pts); bm.faces.new(rows[0][::-1]); bm.faces.new(rows[-1])
        for p, q in zip(rows, rows[1:]):
            for i in range(n): bm.faces.new((p[i], p[(i + 1) % n], q[(i + 1) % n], q[i]))
        if warp:
            for v in bm.verts: warp(v.co)
        return s._add(bm, col, slot, s.bev if bev is None else bev, seg, at, rot, grad=grad, ang=28)
    def pivot(s, name, at=(0, 0, 0)): s.node = name; s.piv[name] = Vector(at); return s
    def hit(s, p, d):   # where a ray from p along d first meets the parts so far
        from mathutils.bvhtree import BVHTree
        best = None
        for q in s.parts:
            h = BVHTree.FromBMesh(q[0]).ray_cast(Vector(p), Vector(d).normalized())
            if h[0] is not None and (best is None or h[3] < best[1]): best = (h[0], h[3])
        return best and best[0]
    # ---- finish: smooth + weighted normals, soft darkening towards the ground, write
    def meshes(s, ao=.22):
        zs = [v.co.z for p in s.parts for v in p[0].verts]; z0, z1 = min(zs), max(zs); g = {}
        for i, (bm, col, slot, node, grad, flat) in enumerate(s.parts):
            me = bpy.data.meshes.new('p'); bmesh.ops.triangulate(bm, faces=[f for f in bm.faces if len(f.verts) > 4]); bm.to_mesh(me); bm.free()
            for p in me.polygons: p.use_smooth = not flat
            me.set_sharp_from_angle(angle=52 * D2R); o = bpy.data.objects.new('o', me); bpy.context.scene.collection.objects.link(o)
            if not flat: w = o.modifiers.new('w', 'WEIGHTED_NORMAL'); w.keep_sharp = True; w.weight = 60
            m2 = bpy.data.meshes.new_from_object(o.evaluated_get(bpy.context.evaluated_depsgraph_get())); m2.calc_loop_triangles()
            n = len(m2.loop_triangles); li = np.empty(n * 3, np.int32); m2.loop_triangles.foreach_get('loops', li)
            vi = np.empty(len(m2.loops), np.int32); m2.loops.foreach_get('vertex_index', vi); co = np.empty(len(m2.vertices) * 3, np.float32); m2.vertices.foreach_get('co', co); co = co.reshape(-1, 3)
            nr = np.empty(len(m2.loops) * 3, np.float32); m2.corner_normals.foreach_get('vector', nr); nr = nr.reshape(-1, 3)
            P, N = co[vi[li]], nr[li]; c = np.tile(np.array(col, np.float32), (len(P), 1))
            if grad: lo, hi = np.array(lin(grad[0])), np.array(lin(grad[1])); a, b = co[:, 2].min(), co[:, 2].max(); t = ((P[:, 2:3] - a) / max(1e-6, b - a)); c = (lo * (1 - t) + hi * t).astype(np.float32)
            if slot not in 'GCR': c = c * (1 - ao + ao * np.clip((P[:, 2:3] - z0) / max(.01, (z1 - z0) * .45), 0, 1))
            g.setdefault(node, {}).setdefault(slot, []).append((P, N, c, i)); bpy.data.objects.remove(o); bpy.data.meshes.remove(me); bpy.data.meshes.remove(m2)
        return g
    def save(s, path, fit=None, ao=.22, centre=True, quiet=False):
        g = s.meshes(ao); allp = np.concatenate([q[0] for nd in g.values() for L in nd.values() for q in L]); mn, mx = allp.min(0), allp.max(0)
        k = np.ones(3)
        if fit: k = np.array([fit[0], fit[2], fit[1]]) / (mx - mn); print('   fit', np.round(k, 3)) if abs(k / k[2] - 1).max() > .12 else None
        off = np.array([-(mn[0] + mx[0]) / 2, -(mn[1] + mx[1]) / 2, -mn[2]]) if centre else np.zeros(3)
        T = lambda P: (P + off) * k
        declash(g, T, path); acc, bv, blob, prims, mats, nodes = [], [], bytearray(), {}, [], []; tri = 0; slots = sorted({x for nd in g.values() for x in nd})
        for x in slots:
            r, m, e, op = s.slots[x]; q = {'name': x, 'pbrMetallicRoughness': {'baseColorFactor': [1, 1, 1, op], 'metallicFactor': m, 'roughnessFactor': r}}
            if e: q['emissiveFactor'] = list(e)
            if op < 1: q['alphaMode'] = 'BLEND'; q['doubleSided'] = True
            mats.append(q)
        def put(a, tgt, comp, typ, norm=False, mm=False):
            while len(blob) % 4: blob.append(0)
            d = a.tobytes(); bv.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': len(d), 'target': tgt, **({'byteStride': len(d) // len(a)} if tgt == 34962 else {})}); blob.extend(d)
            q = {'bufferView': len(bv) - 1, 'componentType': comp, 'count': len(a), 'type': typ}
            if norm: q['normalized'] = True
            if mm: q['min'] = [float(v) for v in a.min(0)]; q['max'] = [float(v) for v in a.max(0)]
            acc.append(q); return len(acc) - 1
        ms = []
        for name, nd in g.items():
            pv = np.array(s.piv.get(name, (0, 0, 0)), np.float64); pr = []; pvt = T(pv) if centre else pv * k
            for x in sorted(nd):
                P = T(np.concatenate([q[0] for q in nd[x]])) - (pvt if name in s.piv else 0); N = np.concatenate([q[1] for q in nd[x]]) / k; N /= np.maximum(1e-9, np.linalg.norm(N, axis=1, keepdims=True)); C = np.clip(np.concatenate([q[2] for q in nd[x]]), 0, 1)
                P = np.stack([P[:, 0], P[:, 2], -P[:, 1]], 1); N = np.stack([N[:, 0], N[:, 2], -N[:, 1]], 1)
                key = np.concatenate([np.round(P * 2e4).astype(np.int32), np.round(N * 127).astype(np.int32), np.round(C * 65535).astype(np.int32)], 1); u, ix, inv = np.unique(key, axis=0, return_index=True, return_inverse=True); inv = inv.reshape(-1)
                P = P[ix].astype('<f4'); N4 = np.zeros((len(ix), 4), np.int8); N4[:, :3] = np.round(N[ix] * 127); C4 = np.full((len(ix), 4), 65535, np.uint16); C4[:, :3] = np.round(C[ix] * 65535)
                t3 = inv.reshape(-1, 3); t3 = t3[(t3[:, 0] != t3[:, 1]) & (t3[:, 1] != t3[:, 2]) & (t3[:, 0] != t3[:, 2])]; tri += len(t3); idx = t3.reshape(-1).astype(np.uint16 if len(ix) < 65535 else np.uint32)
                a = {'POSITION': put(P, 34962, 5126, 'VEC3', mm=True)}
                while len(blob) % 4: blob.append(0)
                bv.append({'buffer': 0, 'byteOffset': len(blob), 'byteLength': N4.nbytes, 'byteStride': 4, 'target': 34962}); blob.extend(N4.tobytes()); acc.append({'bufferView': len(bv) - 1, 'componentType': 5120, 'normalized': True, 'count': len(ix), 'type': 'VEC3'}); a['NORMAL'] = len(acc) - 1
                a['COLOR_0'] = put(C4, 34962, 5123, 'VEC4', norm=True); pr.append({'attributes': a, 'indices': put(idx, 34963, 5123 if idx.dtype == np.uint16 else 5125, 'SCALAR'), 'material': slots.index(x)})
            ms.append({'name': name, 'primitives': pr}); nodes.append({'name': name, 'mesh': len(ms) - 1, **({'translation': [float(pvt[0]), float(pvt[2]), float(-pvt[1])]} if name in s.piv else {})})
        while len(blob) % 4: blob.append(0)
        J = {'asset': {'version': '2.0', 'generator': 'Crazy Tycoon World city kit (Blender)'}, 'extensionsUsed': ['KHR_mesh_quantization'], 'extensionsRequired': ['KHR_mesh_quantization'], 'scene': 0, 'scenes': [{'nodes': list(range(len(nodes)))}], 'nodes': nodes, 'meshes': ms, 'materials': mats, 'accessors': acc, 'bufferViews': bv, 'buffers': [{'byteLength': len(blob)}]}
        j = json.dumps(J, separators=(',', ':')).encode(); j += b' ' * (-len(j) % 4); f = os.path.join(OUT, path); os.makedirs(os.path.dirname(f), exist_ok=True)
        open(f, 'wb').write(struct.pack('<4sII', b'glTF', 2, 20 + len(j) + 8 + len(blob)) + struct.pack('<I4s', len(j), b'JSON') + j + struct.pack('<I4s', len(blob), b'BIN\0') + blob)
        d = (mx - mn) * k; print(f'{path:26s} {tri:5d} tri {len(slots)} mat {os.path.getsize(f)/1024:5.1f} KB  x{d[0]:.2f} y{d[2]:.2f} z{d[1]:.2f}')
def declash(g, T, path, eps=.008):
    """z-fighting guard: parts with visible faces in the same plane, facing the same way and overlapping get pushed 11 mm apart"""
    moved = 0
    for it in range(8):
        hits = coplanar(g, T, eps)
        if not hits: break
        done = set()
        for (i, j), (n, si, sj) in hits.items():
            k = i if si < sj else j
            if i in done or j in done: continue
            done.add(k); moved += 1
            for nd in g.values():
                for q in nd.values():
                    for e in q:
                        if e[3] == k: e[0][:] += (n * (.011 + .002 * it)).astype(np.float32)
    if moved: print(f'   {path}: {moved} nudges' + (f', {len(hits)} LEFT {[(k, np.round(v[0], 1).tolist()) for k, v in list(hits.items())[:4]]}' if hits else ''))
def coplanar(g, T, eps, amin=.0015):
    from mathutils.bvhtree import BVHTree
    L = []; size = {}; V = []
    for nd in g.values():
        for q in nd.values():
            for P, N, c, i in q:
                t = T(P).reshape(-1, 3, 3); V.append(t); size[i] = float(np.linalg.norm(P.max(0) - P.min(0))); n = np.cross(t[:, 1] - t[:, 0], t[:, 2] - t[:, 0]); a = np.linalg.norm(n, axis=1) / 2
                for k in np.where(a > amin)[0]: L.append((i, n[k] / (2 * a[k]), t[k]))
    V = np.concatenate(V).reshape(-1, 3); tree = BVHTree.FromPolygons([tuple(v) for v in V.tolist()], [(k, k + 1, k + 2) for k in range(0, len(V), 3)])
    by = {}; seen = {}
    for i, n, t in L:
        if n[2] < -.98 and t[:, 2].max() < .02: continue
        by.setdefault(tuple((np.round(n, 1) + 0.).tolist()), []).append((i, n, t, float(n @ t[0])))
    dirs = [Vector((math.sin(a) * math.cos(e), math.cos(a) * math.cos(e), math.sin(e))) for a in [k * math.pi / 5 for k in range(10)] for e in (-.7, 0, .5, 1.1)]
    for q in by.values():
        q.sort(key=lambda e: e[3])
        for a in range(len(q)):
            for b in range(a + 1, len(q)):
                if q[b][3] - q[a][3] > .03: break
                if q[a][0] == q[b][0] or q[a][1] @ q[b][1] < .9995 or (q[a][0], q[b][0]) in seen or (q[b][0], q[a][0]) in seen: continue
                if np.abs((q[b][2] - q[a][2][0]) @ q[a][1]).max() > eps: continue
                ar, c = clip(q[a][2], q[b][2], q[a][1])
                if ar < amin: continue
                n = Vector(q[a][1]); p = Vector(c) + n * (eps + .004)
                if any(d.dot(n) > .15 and tree.ray_cast(p, d)[0] is None for d in dirs): seen[(q[a][0], q[b][0])] = (q[a][1], size[q[a][0]], size[q[b][0]])
    return seen
def clip(A, B, n):
    e = A[1] - A[0]; e = e / np.linalg.norm(e); f = np.cross(n, e); p = [((v - A[0]) @ e, (v - A[0]) @ f) for v in B]; C = [((v - A[0]) @ e, (v - A[0]) @ f) for v in A]
    for i in range(3):
        a, b = C[i], C[(i + 1) % 3]; s = lambda q: (b[0] - a[0]) * (q[1] - a[1]) - (b[1] - a[1]) * (q[0] - a[0]); r = []
        for j in range(len(p)):
            u, v = p[j], p[(j + 1) % len(p)]; su, sv = s(u), s(v)
            if su >= 0: r.append(u)
            if (su > 0 > sv) or (su < 0 < sv): t = su / (su - sv); r.append((u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t))
        p = r
        if len(p) < 3: return 0, None
    m = A[0] + e * (sum(q[0] for q in p) / len(p)) + f * (sum(q[1] for q in p) / len(p))
    return abs(sum(p[i][0] * p[(i + 1) % len(p)][1] - p[(i + 1) % len(p)][0] * p[i][1] for i in range(len(p)))) / 2, m
