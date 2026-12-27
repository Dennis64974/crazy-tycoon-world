# Shared Blender helpers for @model-f: author in Blender axes (X = front, Z = up, Y = -game z), sculpt by voxel remesh,
# write small quantised .glb files (int16 positions, int8 normals, optional uv / vertex colours) without the glTF exporter.
import os; OUT=os.environ.get('OUT','./')   # where the .glb files are written
import bpy, bmesh, math, json, struct, numpy as np
from mathutils import Vector, Matrix, Euler
D=bpy.data; C=bpy.context; pi=math.pi
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def rad(a): return math.radians(a)
def clamp(v,a=0,b=1): return max(a,min(b,v))
def sm(a,b,v):
    t=clamp((v-a)/(b-a)) if a!=b else float(v>a); return t*t*(3-2*t)
def lerp(a,b,t): return a+(b-a)*t
def interp(tab,x):
    """piecewise smooth table [(x,v..)]: Catmull-like via cosine-free linear on dense tables"""
    xs=[t[0] for t in tab]
    if x<=xs[0]: return tab[0][1:]
    if x>=xs[-1]: return tab[-1][1:]
    for i in range(len(tab)-1):
        if xs[i]<=x<=xs[i+1]:
            t=(x-xs[i])/(xs[i+1]-xs[i]); p1,p2=tab[i],tab[i+1]; p0=tab[i-1] if i else p1; p3=tab[i+2] if i+2<len(tab) else p2; r=[]
            for k in range(1,len(p1)):
                h=xs[i+1]-xs[i]; m1=(p2[k]-p0[k])/((p2[0]-p0[0]) or 1)*h; m2=(p3[k]-p1[k])/((p3[0]-p1[0]) or 1)*h
                r.append((2*t**3-3*t*t+1)*p1[k]+(t**3-2*t*t+t)*m1+(-2*t**3+3*t*t)*p2[k]+(t**3-t*t)*m2)
            return r
# ---------------------------------------------------------------- objects
def link(me,m=None):
    o=D.objects.new('o',me); C.collection.objects.link(o); o['m']=m or 'x'; return o
def mesh(V,F,m=None,fix=True):
    me=D.meshes.new('m'); me.from_pydata([tuple(v) for v in V],[],F); me.update()
    if fix:
        bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    return link(me,m)
def bake(o):
    """apply modifiers + transform into the mesh"""
    dg=C.evaluated_depsgraph_get(); me=D.meshes.new_from_object(o.evaluated_get(dg)); me.transform(o.matrix_world); o.modifiers.clear(); old=o.data; o.data=me; o.matrix_world=Matrix(); 
    if old.users==0: D.meshes.remove(old)
    C.view_layer.update(); return o
def xf(o,loc=(0,0,0),rot=(0,0,0),sc=1):
    s=(sc,)*3 if not hasattr(sc,'__len__') else sc
    M=Matrix.Translation(loc)@Euler([rad(a) for a in rot]).to_matrix().to_4x4()@Matrix.Diagonal((*s,1)); o.data.transform(M)
    if s[0]*s[1]*s[2]<0: o.data.flip_normals()
    o.data.update(); return o
def copy(o): q=o.copy(); q.data=o.data.copy(); C.collection.objects.link(q); return q
def mirror(o,ax=1): q=copy(o); s=[1,1,1]; s[ax]=-1; return xf(q,sc=s)
def bev(o,w,seg=2,ang=35):
    md=o.modifiers.new('b','BEVEL'); md.width=w; md.segments=seg; md.limit_method='ANGLE'; md.angle_limit=rad(ang); md.use_clamp_overlap=True; return bake(o)
def ell(r,loc=(0,0,0),rot=(0,0,0),m=None,u=16,v=10):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=u,ring_count=v,radius=1); o=C.object; o['m']=m or 'x'; r=(r,)*3 if not hasattr(r,'__len__') else r
    return xf(o,loc,rot,r)
def box(d,loc=(0,0,0),rot=(0,0,0),m=None,b=.01,seg=2,taper=1):
    bpy.ops.mesh.primitive_cube_add(size=1); o=C.object; o['m']=m or 'x'
    for v in o.data.vertices:
        k=taper if v.co.z>0 else 1; v.co=(v.co.x*d[0]*k,v.co.y*d[1]*k,v.co.z*d[2])
    if b: bev(o,min(b,min(d)*.48),seg)
    return xf(o,loc,rot)
def lathe(prof,n=20,loc=(0,0,0),rot=(0,0,0),m=None,b=0,seg=2,sq=None,a0=0):
    """prof [(r,z)] bottom to top; ends with r<=0 close to a point, else flat caps. sq=(sx,sy) scales the section"""
    V=[];F=[];sx,sy=sq or (1,1); rings=[]
    for r,z in prof:
        if r<=1e-6: rings.append([len(V)]); V.append((0,0,z))
        else: rings.append(list(range(len(V),len(V)+n))); V+=[(r*sx*math.cos(a0+2*pi*i/n),r*sy*math.sin(a0+2*pi*i/n),z) for i in range(n)]
    for a,c in zip(rings,rings[1:]):
        for i in range(n):
            j=(i+1)%n
            if len(a)==1 and len(c)==1: continue
            if len(a)==1: F.append((a[0],c[j],c[i]))
            elif len(c)==1: F.append((a[i],a[j],c[0]))
            else: F.append((a[i],a[j],c[j],c[i]))
    if len(rings[0])>1: F.append(tuple(reversed(rings[0])))
    if len(rings[-1])>1: F.append(tuple(rings[-1]))
    o=mesh(V,F,m)
    if b: bev(o,b,seg)
    return xf(o,loc,rot)
def cyl(r,h,loc=(0,0,0),rot=(0,0,0),m=None,n=20,b=.008,seg=2,r2=None): return lathe([(r,-h/2),(r if r2 is None else r2,h/2)],n,loc,rot,m,b,seg)
def tor(R,r,loc=(0,0,0),rot=(0,0,0),m=None,n=24,k=8,sc=(1,1,1)):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=n,minor_segments=k); o=C.object; o['m']=m or 'x'; return xf(o,loc,rot,sc)
def loft(rings,m=None,cap=True):
    V=[p for r in rings for p in r]; n=len(rings[0]); F=[]
    for i in range(len(rings)-1):
        for j in range(n): F.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    if cap: F+= [tuple(reversed(range(n))),tuple(range((len(rings)-1)*n,len(rings)*n))]
    return mesh(V,F,m)
def spline(P,k):
    P=[Vector(p) for p in P]; out=[]; n=len(P)-1
    for i in range(k+1):
        t=i/k*n; s=min(int(t),n-1); f=t-s; p1,p2=P[s],P[s+1]; p0=P[s-1] if s else p1*2-p2; p3=P[s+2] if s+2<=n else p2*2-p1
        out.append(.5*((2*p1)+(p2-p0)*f+(2*p0-5*p1+4*p2-p3)*f*f+(3*p1-p0-3*p2+p3)*f**3))
    return out
def tube(P,r,n=8,k=12,m=None,flat=1,up=(0,0,1),cap=True):
    """swept tube; r = number or fn(t); flat = width factor along `side` (perp. to up)"""
    Q=spline(P,k); rings=[]; up=Vector(up)
    for i,q in enumerate(Q):
        T=(Q[min(i+1,k)]-Q[max(i-1,0)]).normalized(); S=T.cross(up)
        if S.length<1e-3: S=T.cross(Vector((1,0,0)))
        S.normalize(); U=S.cross(T).normalized(); R=r(i/k) if callable(r) else r; R=max(R,1e-4)
        rings.append([q+S*math.cos(2*pi*j/n)*R*flat+U*math.sin(2*pi*j/n)*R for j in range(n)])
    return loft(rings,m,cap)
def prism(pts,h,m=None,b=.008,seg=2,loc=(0,0,0),rot=(0,0,0)):
    """outline in XZ plane, thickness h along Y (centred)"""
    n=len(pts); V=[(x,-h/2,z) for x,z in pts]+[(x,h/2,z) for x,z in pts]; F=[tuple(range(n)),tuple(range(2*n-1,n-1,-1))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    o=mesh(V,F,m)
    if b: bev(o,b,seg)
    return xf(o,loc,rot)
def join(objs,m=None):
    objs=[o for o in objs if o]; bpy.ops.object.select_all(action='DESELECT')
    names=[]
    for o in objs:
        k=o.get('m','x'); mt=D.materials.get(k) or D.materials.new(k)
        if not (len(o.data.materials)): o.data.materials.append(mt)
        o.select_set(True)
    C.view_layer.objects.active=objs[0]; bpy.ops.object.join(); o=C.object
    if m: o['m']=m; o.data.materials.clear()
    return o
def smooth(o,ang=40):
    for p in o.data.polygons: p.use_smooth=True
    o.data.set_sharp_from_angle(angle=rad(ang)); return o
def deci(o,k):
    "fewer triangles, same look: collapse, keep the dense mesh's normals"
    for p in o.data.polygons: p.use_smooth=True
    d=o.modifiers.new('d','DECIMATE'); d.ratio=k; d.use_symmetry=False; return bake(o)
def ntris(o): o.data.calc_loop_triangles(); return len(o.data.loop_triangles)
def sculpt(objs,vox=.007,it=4,tris=800,m=None,cut=None,fac=.5):
    """union closed blobs into one skin: voxel remesh, smooth, decimate, then take the smooth normals from the dense mesh"""
    o=join(objs,m or objs[0].get('m')) if len(objs)>1 else objs[0]
    r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=vox; r.use_smooth_shade=True
    if it: s=o.modifiers.new('s','SMOOTH'); s.factor=fac; s.iterations=it
    bake(o)
    if cut:   # drop hidden faces: cut(Vector centre) -> True removes
        bm=bmesh.new(); bm.from_mesh(o.data); bmesh.ops.delete(bm,geom=[f for f in bm.faces if cut(f.calc_center_median())],context='FACES'); bm.to_mesh(o.data); bm.free()
    for p in o.data.polygons: p.use_smooth=True
    hi=copy(o); n=ntris(o)
    if n>tris: d=o.modifiers.new('d','DECIMATE'); d.ratio=tris/n; bake(o)
    for p in o.data.polygons: p.use_smooth=True
    t=o.modifiers.new('n','DATA_TRANSFER'); t.object=hi; t.use_loop_data=True; t.data_types_loops={'CUSTOM_NORMAL'}; t.loop_mapping='POLYINTERP_NEAREST'; bake(o)
    D.objects.remove(hi); o['sculpt']=1; return o
# ---------------------------------------------------------------- glb writer
def hx(h): h=h.lstrip('#'); return [((int(h[i:i+2],16)/255+.055)/1.055)**2.4 if int(h[i:i+2],16)>10 else int(h[i:i+2],16)/255/12.92 for i in (0,2,4)]
def save(path,nodes,mats=None,uv=None,vcol=None):
    """nodes {name:obj} (mesh in its own pivot space) or {name:(obj,(x,y,z) pivot game coords)}.
    mats: {materialName:{'color','rough','metal','emit'}}: one primitive per glTF material. vcol: {matName:(gltfMatName,'#hex')} merges
    many colours into one material with vertex colours. uv: fn(gamePos)->(u,v) or None"""
    B=bytearray(); J=dict(asset={'version':'2.0','generator':'crazy-tycoon model-f'},scene=0,scenes=[{'nodes':[]}],nodes=[],meshes=[],accessors=[],bufferViews=[],buffers=[],extensionsUsed=['KHR_mesh_quantization'],extensionsRequired=['KHR_mesh_quantization'])
    if mats is not None:
        J['materials']=[]; mi={}
        for k,q in mats.items():
            mi[k]=len(J['materials']); e={'name':k,'pbrMetallicRoughness':{'baseColorFactor':[*hx(q.get('color','#ffffff')),q.get('alpha',1)],'metallicFactor':q.get('metal',0),'roughnessFactor':q.get('rough',.6)}}
            if q.get('emit'): e['emissiveFactor']=hx(q['color']); e['extensions']={'KHR_materials_emissive_strength':{'emissiveStrength':q['emit']}}; J['extensionsUsed']=sorted(set(J['extensionsUsed']+['KHR_materials_emissive_strength']))
            if q.get('alpha',1)<1: e['alphaMode']='BLEND'
            J['materials'].append(e)
    def view(data,target,stride=None):
        while len(B)%4: B.append(0)
        v={'buffer':0,'byteOffset':len(B),'byteLength':len(data),'target':target}
        if stride: v['byteStride']=stride
        B.extend(data); J['bufferViews'].append(v); return len(J['bufferViews'])-1
    def acc(**k): J['accessors'].append(k); return len(J['accessors'])-1
    tot=0; rep={}
    for name,o in nodes.items():
        piv=(0,0,0)
        if isinstance(o,tuple): o,piv=o
        me=o.data; me.calc_loop_triangles(); nt=len(me.loop_triangles); tot+=nt; rep[name]=nt
        co=np.empty(len(me.vertices)*3,np.float32); me.vertices.foreach_get('co',co); co=co.reshape(-1,3); co=np.stack([co[:,0],co[:,2],-co[:,1]],1)
        cn=np.empty(len(me.loops)*3,np.float32); me.corner_normals.foreach_get('vector',cn); cn=cn.reshape(-1,3); cn=np.stack([cn[:,0],cn[:,2],-cn[:,1]],1)
        li=np.empty(nt*3,np.int32); me.loop_triangles.foreach_get('loops',li); lv=np.empty(len(me.loops),np.int32); me.loops.foreach_get('vertex_index',lv)
        pm=np.empty(nt,np.int32); me.loop_triangles.foreach_get('material_index',pm)
        slot=[s.name if s else o.get('m','x') for s in me.materials] or [o.get('m','x')]
        mn,mx=co.min(0),co.max(0); cen=(mn+mx)/2; S=float((mx-mn).max()/2) or 1
        qp=np.round((co-cen)/S*32767).astype(np.int16); prims=[]
        groups={}
        for i,s in enumerate(slot):
            g=(vcol[s][0] if vcol and s in vcol else s) if mats is not None else None
            groups.setdefault(g,[]).append(i)
        for g,ids in groups.items():
            sel=np.isin(pm,ids); 
            if not sel.any(): continue
            L=li.reshape(-1,3)[sel].reshape(-1); vi=lv[L]; nn=np.round(np.clip(cn[L],-1,1)*127).astype(np.int8)
            cols=[qp[vi].astype(np.int32),nn.astype(np.int32)]
            if uv: U=np.array([uv(p) for p in co[vi]]); U=np.round(np.clip(U,0,1)*65535).astype(np.int32); cols.append(U)
            isv=bool(vcol and mats is not None and any(slot[i] in vcol for i in ids))
            if isv:
                tab=np.array([[round(c*255) for c in hx(vcol[s][1])]+[255] if s in vcol else [255]*4 for s in slot]); K=np.repeat(tab[pm[sel]],3,0).astype(np.int32); cols.append(K)
            A=np.concatenate(cols,1); uq,inv=np.unique(A,axis=0,return_inverse=True); inv=inv.reshape(-1)
            # keep first-use order for the vertex cache
            _,first=np.unique(inv,return_index=True); order=np.argsort(first); rank=np.empty_like(order); rank[order]=np.arange(len(order)); uq=uq[order]; inv=rank[inv]
            n=len(uq); pad=np.zeros((n,1),np.int16); pb=np.concatenate([uq[:,:3].astype(np.int16),pad],1); at={}
            at['POSITION']=acc(bufferView=view(pb.tobytes(),34962,8),componentType=5122,normalized=True,count=n,type='VEC3',min=[int(x) for x in uq[:,:3].min(0)],max=[int(x) for x in uq[:,:3].max(0)])
            nb=np.concatenate([uq[:,3:6].astype(np.int8),np.zeros((n,1),np.int8)],1); at['NORMAL']=acc(bufferView=view(nb.tobytes(),34962,4),componentType=5120,normalized=True,count=n,type='VEC3'); c=6
            if uv: at['TEXCOORD_0']=acc(bufferView=view(uq[:,c:c+2].astype(np.uint16).tobytes(),34962,4),componentType=5123,normalized=True,count=n,type='VEC2'); c+=2
            if isv: at['COLOR_0']=acc(bufferView=view(uq[:,c:c+4].astype(np.uint8).tobytes(),34962,4),componentType=5121,normalized=True,count=n,type='VEC4')
            big=n>65535; ix=acc(bufferView=view(inv.astype(np.uint32 if big else np.uint16).tobytes(),34963),componentType=5125 if big else 5123,count=len(inv),type='SCALAR')
            pr={'attributes':at,'indices':ix}
            if mats is not None: pr['material']=mi[g]
            prims.append(pr)
        J['meshes'].append({'name':name,'primitives':prims}); t=[float(cen[i]) for i in range(3)]
        if any(piv):   # a moving part: pivot node > mesh node
            J['nodes'].append({'name':name+'_mesh','mesh':len(J['meshes'])-1,'translation':t,'scale':[S]*3}); J['nodes'].append({'name':name,'translation':list(piv),'children':[len(J['nodes'])-1]})
        else: J['nodes'].append({'name':name,'mesh':len(J['meshes'])-1,'translation':t,'scale':[S]*3})
        J['scenes'][0]['nodes'].append(len(J['nodes'])-1)
    while len(B)%4: B.append(0)
    J['buffers']=[{'byteLength':len(B)}]; j=json.dumps(J,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    open(path,'wb').write(struct.pack('<III',0x46546C67,2,12+8+len(j)+8+len(B))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(B),0x004E4942)+bytes(B))
    print(path.split('/')[-1],'tris',tot,'KB',round((len(B)+len(j))/1024,1),rep); return tot
