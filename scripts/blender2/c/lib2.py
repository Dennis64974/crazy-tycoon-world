# Mine models toolkit (@model-c). Vertex colours + 3 shared materials (paint / metal / glow), baked soft AO, own tiny GLB writer.
# Colour strings: '#hex' = paint, 'm#hex' = metal, 'g#hex' = glow. Blender Z up, front = -Y; tools point +Y.
import bpy, bmesh, math, mathutils, os, struct, json, random
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree
D=bpy.data
PARTS=[]; PIV={}
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True); PARTS.clear(); PIV.clear()
def _fin(o,m,bev,seg,ang=35,node=None,flat=False):
    for p in o.data.polygons: p.use_smooth=not flat
    if bev:
        md=o.modifiers.new('b','BEVEL'); md.width=bev; md.segments=seg; md.limit_method='ANGLE'; md.angle_limit=math.radians(ang); md.harden_normals=not flat
    o['m']=m; o['node']=node or 'body'; o['flat']=flat; PARTS.append(o); return o
def _place(o,loc,rot): o.location=loc; o.rotation_euler=[math.radians(a) for a in rot]
def frompy(m,V,F,loc=(0,0,0),rot=(0,0,0),bev=0,seg=1,node=None,ang=35,flat=False):
    me=D.meshes.new('p'); me.from_pydata(V,[],F); me.update()
    o=D.objects.new('p',me); bpy.context.collection.objects.link(o)
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    _place(o,loc,rot); return _fin(o,m,bev,seg,ang,node,flat)
def box(m,d,loc=(0,0,0),rot=(0,0,0),bev=None,seg=1,node=None,taper=None):
    a,b,c=d[0]/2,d[1]/2,d[2]/2; tx,ty=taper or (1,1)
    V=[(-a,-b,-c),(a,-b,-c),(a,b,-c),(-a,b,-c),(-a*tx,-b*ty,c),(a*tx,-b*ty,c),(a*tx,b*ty,c),(-a*tx,b*ty,c)]
    F=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return frompy(m,V,F,loc,rot,min(d)*0.18 if bev is None else bev,seg,node)
def lathe(m,prof,n=16,loc=(0,0,0),rot=(0,0,0),bev=0,seg=1,node=None,flat=False,ph=0,arc=360):
    V=[];F=[];closed=arc>=360; k=n if closed else n+1
    for r,z in prof:
        for i in range(k):
            a=math.radians(ph+arc*i/n); V.append((max(r,0)*math.cos(a),max(r,0)*math.sin(a),z))
    for i in range(len(prof)-1):
        for j in range(n):
            q=(j+1)%k; F.append((i*k+j,i*k+q,(i+1)*k+q,(i+1)*k+j))
    if closed:
        if prof[0][0]>1e-4: F.append(tuple(reversed(range(k))))
        if prof[-1][0]>1e-4: F.append(tuple(range((len(prof)-1)*k,len(prof)*k)))
    me=D.meshes.new('p'); me.from_pydata(V,[],F); me.update(); o=D.objects.new('p',me); bpy.context.collection.objects.link(o)
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-6); bmesh.ops.dissolve_degenerate(bm,edges=bm.edges,dist=1e-6); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    _place(o,loc,rot); o2=_fin(o,m,bev,seg,35,node,flat); o2['sharp']=1
    if n in (7,8,9): o2['cr']=0.8
    return o2
def cyl(m,r,h,loc=(0,0,0),rot=(0,0,0),n=16,r2=None,bev=None,node=None):
    return lathe(m,[(r,-h/2),(r if r2 is None else r2,h/2)],n,loc,rot,(min(r,h)*0.14 if bev is None else bev),1,node)
FY=(-90,0,0)   # local z -> +Y
FX=(0,90,0)    # local z -> +X
def cy(m,r,h,loc=(0,0,0),**k): return cyl(m,r,h,loc,FY,**k)
def cx(m,r,h,loc=(0,0,0),**k): return cyl(m,r,h,loc,FX,**k)
def ly(m,prof,loc=(0,0,0),**k): return lathe(m,prof,loc=loc,rot=FY,**k)
def ring(m,R,w,h,loc=(0,0,0),rot=(0,0,0),n=20,node=None,bev=0):
    """flat ring (tube with square section): inner R-w, outer R, height h along local z"""
    V=[];F=[]
    for r,z in ((R-w,-h/2),(R,-h/2),(R,h/2),(R-w,h/2)):
        for i in range(n): a=2*math.pi*i/n; V.append((r*math.cos(a),r*math.sin(a),z))
    for s in range(4):
        for j in range(n): F.append((s*n+j,s*n+(j+1)%n,((s+1)%4)*n+(j+1)%n,((s+1)%4)*n+j))
    o=frompy(m,V,F,loc,rot,bev,1,node); o['sharp']=1; return o
def tor(m,R,r,loc=(0,0,0),rot=(0,0,0),n=20,k=6,node=None,arc=360):
    V=[];F=[];cl=arc>=360; N=n if cl else n+1
    for i in range(N):
        a=math.radians(arc*i/n)
        for j in range(k):
            b=2*math.pi*j/k; R2=R+r*math.cos(b); V.append((R2*math.cos(a),R2*math.sin(a),r*math.sin(b)))
    for i in range(n):
        for j in range(k): F.append((i*k+j,((i+1)%N)*k+j,((i+1)%N)*k+(j+1)%k,i*k+(j+1)%k))
    if not cl: F+= [tuple(range(k)),tuple(reversed(range(n*k,n*k+k)))]
    return frompy(m,V,F,loc,rot,0,1,node)
def sph(m,r,loc=(0,0,0),rot=(0,0,0),n=14,k=8,sc=(1,1,1),node=None,flat=False):
    pr=[(r*math.sin(math.pi*i/k),-r*math.cos(math.pi*i/k)) for i in range(k+1)]
    o=lathe(m,pr,n,loc,rot,0,1,node,flat); o.scale=sc; o['sharp']=0; return o
def ico(m,r,loc=(0,0,0),rot=(0,0,0),sub=1,sc=(1,1,1),node=None,flat=True,jit=0,seed=1):
    bm=bmesh.new(); bmesh.ops.create_icosphere(bm,subdivisions=sub,radius=r); R=random.Random(seed)
    for v in bm.verts: v.co*=1+R.uniform(-jit,jit); v.co=Vector((v.co.x*sc[0],v.co.y*sc[1],v.co.z*sc[2]))
    me=D.meshes.new('i'); bm.to_mesh(me); bm.free(); o=D.objects.new('i',me); bpy.context.collection.objects.link(o)
    _place(o,loc,rot); return _fin(o,m,0,1,35,node,flat)
def tube(m,pts,r,k=8,loc=(0,0,0),rot=(0,0,0),node=None,step=5,r2=None,cap=True):
    """smooth round tube through pts (Catmull-Rom)"""
    P=[Vector(p) for p in pts]; Q=[]
    if len(P)==2: Q=P
    else:
        E=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]
        for i in range(1,len(E)-2):
            a,b,c,d=E[i-1:i+3]
            for s in range(step):
                t=s/step; Q.append(0.5*((2*b)+(c-a)*t+(2*a-5*b+4*c-d)*t*t+(3*b-a-3*c+d)*t**3))
        Q.append(P[-1])
    V=[];F=[];up=None
    for i,q in enumerate(Q):
        T=(Q[min(i+1,len(Q)-1)]-Q[max(i-1,0)]).normalized()
        if up is None: up=T.orthogonal().normalized()
        up=(up-T*up.dot(T)).normalized(); sd=T.cross(up); rr=r if r2 is None else r+(r2-r)*i/(len(Q)-1)
        for j in range(k): a=2*math.pi*j/k; V.append(tuple(q+(up*math.cos(a)+sd*math.sin(a))*rr))
    for i in range(len(Q)-1):
        for j in range(k): F.append((i*k+j,i*k+(j+1)%k,(i+1)*k+(j+1)%k,(i+1)*k+j))
    if cap: F+=[tuple(range(k)),tuple(range((len(Q)-1)*k,len(Q)*k))]
    o=frompy(m,V,F,loc,rot,0,1,node); o['sharp']=1; return o
def helix(m,rin,rout,L,turns,th,loc=(0,0,0),n=12,node=None,pitch_t=None):
    """auger flight along +Y; rin/rout = functions of t in 0..1"""
    V=[];F=[];N=int(n*turns)
    for i in range(N+1):
        t=i/N; a=2*math.pi*turns*t; y=L*t; c,s=math.cos(a),math.sin(a)
        for r,dy in ((rin(t),-th/2),(rout(t),-th*0.22),(rout(t),th*0.22),(rin(t),th/2)): V.append((r*c,y+dy,r*s))
    for i in range(N):
        for j in range(3): F.append((i*4+j,i*4+j+1,(i+1)*4+j+1,(i+1)*4+j))
    F+=[(0,1,2,3),tuple(N*4+j for j in (3,2,1,0))]
    o=frompy(m,V,F,loc,(0,0,0),0,1,node); o['sharp']=1; return o
def crystal(m,r,h,loc=(0,0,0),rot=(0,0,0),n=6,tip=0.35,base=0.8,node=None,ph=None):
    o=lathe(m,[(r*base,0),(r,h*(1-tip)*0.9),(r*0.0,h)],n,loc,rot,0,1,node,True,ph if ph is not None else random.uniform(0,60)); return o
def extr(m,poly,th,loc=(0,0,0),rot=(0,0,0),bev=0.004,node=None,seg=1):
    """2D polygon (x,z) extruded along y, centred"""
    n=len(poly); V=[(x,-th/2,z) for x,z in poly]+[(x,th/2,z) for x,z in poly]
    F=[tuple(range(n)),tuple(reversed(range(n,2*n)))]+[(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    return frompy(m,V,F,loc,rot,bev,seg,node)
def gearw(m,r,th,teeth=12,loc=(0,0,0),rot=(0,0,0),node=None,hub='m#56616f',bev=0.006):
    P=[]
    for i in range(teeth):
        for f,rr in ((-.32,.84),(-.17,1),(.17,1),(.32,.84)): a=2*math.pi*(i+f)/teeth; P.append((r*rr*math.cos(a),r*rr*math.sin(a)))
    grp=len(PARTS); extr(m,P,th,rot=(90,0,0),bev=bev,node=node); cyl(hub,r*0.42,th*1.5,node=node); cyl('m#c9d2dc',r*0.16,th*2,node=node,n=10)
    M=Matrix.Translation(loc)@mathutils.Euler([math.radians(a) for a in rot]).to_matrix().to_4x4(); xf(grp,M)
def xf(i0,M):
    for o in PARTS[i0:]: o.matrix_world=M@o.matrix_basis
def TRS(loc=(0,0,0),rot=(0,0,0),s=1): return Matrix.Translation(loc)@mathutils.Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()@Matrix.Scale(s,4)
def bolts(m,r,pts,h=0.01,axis='z',node=None):
    for p in pts: cyl(m,r,h,p,{'z':(0,0,0),'y':(90,0,0),'x':(0,90,0)}[axis],n=6,bev=0,node=node)
def around(k,R,f,ph=0):
    for i in range(k):
        a=2*math.pi*i/k+math.radians(ph); f(i,R*math.cos(a),R*math.sin(a),math.degrees(a))

def lin(h): h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]; return [x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in c]
def save(path,ao=0.4,aostr=0.55,rays=14,tint=None,ground=None,warp=None,quant=True):
    """bake, group per node + class, write the glb. ao = reach in metres; tint(p,n)->factor for extra gradients"""
    dg=bpy.context.evaluated_depsgraph_get(); dg.update(); data=[]; AV=[];AF=[]
    for o in PARTS:
        oe=o.evaluated_get(dg); me=oe.to_mesh(); 
        if o.get('sharp') or o.modifiers:
            pass
        me.calc_loop_triangles(); W=o.matrix_world.copy(); N=W.to_3x3().inverted().transposed(); flip=W.determinant()<0
        flat=o.get('flat'); cr=o.get('cr',0.69)
        # smooth with a 40 degree crease
        bm=bmesh.new(); bm.from_mesh(me); bm.faces.ensure_lookup_table(); bmesh.ops.triangulate(bm,faces=bm.faces) if False else None
        fn=[f.normal.copy()*f.calc_area()**0.5 if False else f.normal.copy() for f in bm.faces]; ar=[f.calc_area() for f in bm.faces]; cn={}
        if flat:
            for f in bm.faces:
                for v in f.verts: cn[(f.index,v.index)]=f.normal.copy()
        else:
            for v in bm.verts:   # faces round a vertex joined into smoothing groups across soft edges
                L=list(v.link_faces); grp=list(range(len(L)))
                def fd(a):
                    while grp[a]!=a: a=grp[a]
                    return a
                for a in range(len(L)):
                    for b in range(a+1,len(L)):
                        if fn[L[a].index].dot(fn[L[b].index])>cr: grp[fd(a)]=fd(b)
                for g in set(fd(a) for a in range(len(L))):
                    M=[f for a,f in enumerate(L) if fd(a)==g]; n=Vector((0,0,0))
                    for f in M: n+=fn[f.index]*(ar[f.index]+1e-9)
                    n=n.normalized() if n.length>0 else M[0].normal.copy()
                    for f in M: cn[(f.index,v.index)]=n
        T=[]
        for t in me.loop_triangles:
            vs=[warp(W@me.vertices[i].co) if warp else W@me.vertices[i].co for i in t.vertices]; ns=[(N@cn[(t.polygon_index,i)]).normalized() for i in t.vertices]
            if flip: vs.reverse(); ns.reverse()
            if (vs[1]-vs[0]).cross(vs[2]-vs[0]).length<1e-10: continue
            T.append((vs,ns)); b=len(AV); AV+=vs; AF.append((b,b+1,b+2))
        bm.free(); oe.to_mesh_clear(); data.append((o['node'],o['m'],T))
    if warp:
        for k in PIV: PIV[k]=tuple(warp(Vector(PIV[k])))
    bvh=BVHTree.FromPolygons(AV,AF); R=random.Random(5); dirs=[]
    for i in range(rays):
        z=1-(i+0.5)/rays*0.92; p=i*2.39996; s=math.sqrt(1-z*z); dirs.append(Vector((s*math.cos(p),s*math.sin(p),z)))
    # drop triangles buried inside other solids of the same node (every short ray from them hits a back face)
    nb={}
    for node,m,T in data:
        A,B=nb.setdefault(node,([],[]))
        for vs,ns in T: b=len(A); A+=vs; B.append((b,b+1,b+2))
    nb={k:BVHTree.FromPolygons(*v) for k,v in nb.items()}; six=dirs[::3]+[Vector((0,0,1))]; e0=ao*0.004
    def inside(bv,p,n):
        q=n.to_track_quat('Z','Y')
        for d in six:
            w=q@d; h=bv.ray_cast(p+n*e0,w)
            if h[0] is None or h[1].dot(w)<=0: return False
        return True
    nd=[]; AV=[];AF=[]
    for node,m,T in data:
        K=[]
        for vs,ns in T:
            n=(vs[1]-vs[0]).cross(vs[2]-vs[0]).normalized(); c=(vs[0]+vs[1]+vs[2])/3
            if all(inside(nb[node],p,n) for p in [c]+[(vs[0]*i+vs[1]*j+vs[2]*(6-i-j))/6*0.96+c*0.04 for i in range(7) for j in range(7-i)]): continue
            K.append((vs,ns)); b=len(AV); AV+=vs; AF.append((b,b+1,b+2))
        nd.append((node,m,K))
    data=nd; cache={}
    def occ(p,n):
        k=(round(p.x,4),round(p.y,4),round(p.z,4),round(n.x,1),round(n.y,1),round(n.z,1)); v=cache.get(k)
        if v is None:
            q=n.to_track_quat('Z','Y'); h=0
            for d in dirs:
                w=q@d; hit=bvh.ray_cast(p+n*ao*0.012+w*ao*0.004,w,ao)
                if hit[0] is not None: h+=1-hit[3]/ao*0.7
                elif ground is not None and w.z<-0.05 and (p.z-ground)/-w.z<ao: h+=1-(p.z-ground)/-w.z/ao*0.7
            v=cache[k]=1-aostr*round(h/len(dirs)*24)/24
        return v
    CL=['paint','metal','glow']; groups={}
    for node,m,T in data:
        cl='metal' if m[0]=='m' else 'glow' if m[0]=='g' else 'paint'; c=lin(m[m.index('#'):]); G=groups.setdefault(node,{}).setdefault(cl,([],{},[]))
        pv=Vector(PIV.get(node,(0,0,0)))
        for vs,ns in T:
            for p,n in zip(vs,ns):
                k=1 if cl=='glow' else occ(p,n)
                if tint: k*=tint(p,n)
                q=p-pv; key=struct.pack('<3f4b4B',round(q.x,5),round(q.z,5),round(-q.y,5),*[max(-127,min(127,round(x*127))) for x in (n.x,n.z,-n.y)],0,*[max(0,min(255,round(x*k*255))) for x in c],255)
                i=G[1].get(key)
                if i is None: i=G[1][key]=len(G[0]); G[0].append(key)
                G[2].append(i)
    # ---- glb
    bufs=b''; views=[];acc=[];meshes=[];nodes=[]; tri=0; used=[]
    qs={nd:max(abs(c) for G in groups[nd].values() for v in G[0] for c in struct.unpack('<3f',v[:12])) for nd in groups}
    for node in groups:
        prims=[]
        for cl in CL:
            if cl not in groups[node]: continue
            V,_,I=groups[node][cl]; n=len(V); tri+=len(I)//3; vb=b''.join(V); u16=n<65536
            xs=[struct.unpack('<3f',v[:12]) for v in V]; mn=[min(x[a] for x in xs) for a in range(3)]; mx=[max(x[a] for x in xs) for a in range(3)]
            if quant:
                S=qs[node]; vb=b''.join(struct.pack('<4h',*[round(c/S*32767) for c in struct.unpack('<3f',v[:12])],0)+v[12:] for v in V); mn=[round(a/S*32767) for a in mn]; mx=[round(a/S*32767) for a in mx]
            P0=8 if quant else 12
            v0=len(views); views.append({'buffer':0,'byteOffset':len(bufs),'byteLength':len(vb),'byteStride':P0+8,'target':34962}); bufs+=vb
            ib=struct.pack('<%d%s'%(len(I),'H' if u16 else 'I'),*I); ib+=b'\0'*(-len(ib)%4); views.append({'buffer':0,'byteOffset':len(bufs),'byteLength':len(ib),'target':34963}); bufs+=ib
            a0=len(acc); acc+=[{'bufferView':v0,**({'componentType':5122,'normalized':True} if quant else {'componentType':5126}),'count':n,'type':'VEC3','min':mn,'max':mx},{'bufferView':v0,'byteOffset':P0,'componentType':5120,'normalized':True,'count':n,'type':'VEC3'},{'bufferView':v0,'byteOffset':P0+4,'componentType':5121,'normalized':True,'count':n,'type':'VEC4'},{'bufferView':v0+1,'componentType':5123 if u16 else 5125,'count':len(I),'type':'SCALAR'}]
            if cl not in used: used.append(cl)
            prims.append({'attributes':{'POSITION':a0,'NORMAL':a0+1,'COLOR_0':a0+2},'indices':a0+3,'material':used.index(cl)})
        meshes.append({'name':node,'primitives':prims}); p=PIV.get(node,(0,0,0)); nodes.append({'name':node,'mesh':len(meshes)-1,'translation':[p[0],p[2],-p[1]],**({'scale':[qs[node]]*3} if quant else {})})
    MT={'paint':(0,.58,None),'metal':(.55,.34,None),'glow':(0,.4,[.8,.8,.8])}
    mats=[]
    for cl in used:
        me,ro,em=MT[cl]; d={'name':cl,'pbrMetallicRoughness':{'metallicFactor':me,'roughnessFactor':ro}}
        if em: d['emissiveFactor']=em
        mats.append(d)
    js={'asset':{'version':'2.0','generator':'Crazy Tycoon World mine models (Blender '+bpy.app.version_string+')'},'extensionsUsed':['KHR_mesh_quantization'],'extensionsRequired':['KHR_mesh_quantization'],'scene':0,'scenes':[{'nodes':list(range(len(nodes)))}],'nodes':nodes,'meshes':meshes,'materials':mats,'accessors':acc,'bufferViews':views,'buffers':[{'byteLength':len(bufs)}]}
    j=json.dumps(js,separators=(',',':')).encode(); j+=b' '*(-len(j)%4)
    with open(path,'wb') as f: f.write(struct.pack('<III',0x46546C67,2,28+len(j)+len(bufs))+struct.pack('<II',len(j),0x4E4F534A)+j+struct.pack('<II',len(bufs),0x004E4942)+bufs)
    allp=[p for v in AV for p in (v,)]; lo=[min(p[a] for p in allp) for a in range(3)]; hi=[max(p[a] for p in allp) for a in range(3)]
    zf=coplanar(AV,AF)
    print('%-14s %5d tris %4d KB  size %.2f %.2f %.2f  z0 %.2f %s'%(os.path.basename(path),tri,os.path.getsize(path)//1024,hi[0]-lo[0],hi[2]-lo[2],hi[1]-lo[1],lo[2],('COPLANAR %d %s'%(len(zf),zf[:12])) if zf else ''))
def coplanar(V,F):
    """same-facing coplanar overlapping triangles from different places = z-fighting"""
    from collections import defaultdict
    B=defaultdict(list); out=[]
    for f in F:
        a,b,c=(V[i] for i in f); n=(b-a).cross(c-a); ar=n.length/2
        if ar<2e-5: continue
        n.normalize(); d=n.dot(a); B[(round(n.x*50),round(n.y*50),round(n.z*50),round(d*700))].append((a,b,c,n))
    for L in B.values():
        if len(L)<2 or len(L)>600: continue
        n=L[0][3]; u=n.orthogonal().normalized(); w=n.cross(u); T=[]
        for a,b,c,_ in L: T.append([(p.dot(u),p.dot(w)) for p in (a,b,c)])
        for i in range(len(T)):
            for j in range(i+1,len(T)):
                if tri2(T[i],T[j]): 
                    p=(L[i][0]+L[i][1]+L[i][2])/3; out.append(tuple(round(x,2) for x in p)+tuple(round(x) for x in n)); break
    return out
def tri2(A,B):
    s=max(max(p[0] for p in A)-min(p[0] for p in A),max(p[1] for p in A)-min(p[1] for p in A)); e=s*0.03
    for P,Q in ((A,B),(B,A)):
        o=1 if (P[1][0]-P[0][0])*(P[2][1]-P[0][1])-(P[1][1]-P[0][1])*(P[2][0]-P[0][0])>0 else -1
        for i in range(3):
            a,b=P[i],P[(i+1)%3]; ex,ey=b[0]-a[0],b[1]-a[1]; l=math.hypot(ex,ey) or 1
            if all(o*(ex*(q[1]-a[1])-ey*(q[0]-a[0]))/l<=e for q in Q): return False
    return True
