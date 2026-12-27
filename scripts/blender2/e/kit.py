# Small modelling kit for the combat models (@model-e). Everything is written in three.js space: x right, y up, z towards
# the viewer (guns: barrel to -z). Parts are bevelled, coloured per vertex, shaded with baked ambient occlusion and joined
# to one mesh per joint and material: p = painted, m = metal, g / g2 = glow, t = see-through, drv = follows the game's material.
import bpy, bmesh, math, random, json, os, sys
from mathutils import Vector, Matrix, noise
from mathutils.bvhtree import BVHTree
R_=math.radians
HERE=os.path.dirname(os.path.abspath(__file__))
ROOT=os.environ.get('CT_ROOT') or os.path.abspath(os.path.join(HERE,'..','..','..'))
PARTS=[]; AT=['root']; XF=[Matrix.Identity(4)]
def lin(h):
    h=h.lstrip('#'); return tuple(((c/12.92) if c<=.04045 else ((c+.055)/1.055)**2.4) for c in (int(h[i:i+2],16)/255 for i in (0,2,4)))
def rot(r): return Matrix.Rotation(R_(r[0]),4,'X')@Matrix.Rotation(R_(r[1]),4,'Y')@Matrix.Rotation(R_(r[2]),4,'Z')
class at:
    """with at('legs0'): parts go to that joint (in its local space)"""
    def __init__(s,n): s.n=n
    def __enter__(s): AT.append(s.n)
    def __exit__(s,*a): AT.pop()
class xf:
    """with xf(pos, rot, scale): move everything built inside"""
    def __init__(s,p=(0,0,0),r=(0,0,0),k=1): s.m=Matrix.Translation(p)@rot(r)@(Matrix.Scale(k,4) if isinstance(k,(int,float)) else Matrix.Diagonal((*k,1)))
    def __enter__(s): XF.append(XF[-1]@s.m)
    def __exit__(s,*a): XF.pop()
def fin(bm,c,pos,r,bev=0,seg=2,m='p',ang=35,flat=False,grad=.16,c2=None):
    bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    if bev:
        es=[e for e in bm.edges if len(e.link_faces)==2 and e.calc_face_angle(0)>R_(ang)]
        if es: bmesh.ops.bevel(bm,geom=es,offset=bev,segments=seg,profile=.5,affect='EDGES',clamp_overlap=True)
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
    ys=[v.co.y for v in bm.verts]; y0,y1=min(ys),max(ys); a=lin(c); b=lin(c2) if c2 else None
    cols=[]
    for v in bm.verts:
        f=(v.co.y-y0)/max(1e-6,y1-y0); k=1+grad*(f*2-1); q=a if b is None else tuple(a[i]*(f)+b[i]*(1-f) for i in range(3)); cols.append(tuple(min(1,x*k) for x in q))
    M=XF[-1]@Matrix.Translation(pos)@rot(r); bm.verts.index_update(); neg=M.determinant()<0
    vs=[M@v.co for v in bm.verts]; fs=[[v.index for v in (reversed(f.verts) if neg else f.verts)] for f in bm.faces]
    sharp=set()
    if not flat:
        for e in bm.edges:
            if len(e.link_faces)!=2 or e.calc_face_angle(0)>R_(55): sharp.add(tuple(sorted((e.verts[0].index,e.verts[1].index))))
    PARTS.append(dict(at=AT[-1],m=m,v=vs,f=fs,c=cols,flat=flat,sharp=sharp)); bm.free()
def box(c,d,pos=(0,0,0),r=(0,0,0),bev=None,seg=1,m='p',t=(1,1),b=(1,1),sh=(0,0),**k):
    """d=(w,h,d); t / b = top / bottom scale (x,z); sh = top shift (x,z)"""
    bm=bmesh.new(); w,h,q=d[0]/2,d[1]/2,d[2]/2
    V=[bm.verts.new((sx*w*(t[0] if y>0 else b[0])+(sh[0] if y>0 else 0),y*h,sz*q*(t[1] if y>0 else b[1])+(sh[1] if y>0 else 0))) for y in(-1,1) for sx,sz in((-1,-1),(1,-1),(1,1),(-1,1))]
    for f in((0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)): bm.faces.new([V[i] for i in f])
    fin(bm,c,pos,r,min(d)*.18 if bev is None else bev,seg,m,**k)
def lathe(c,prof,pos=(0,0,0),r=(0,0,0),n=14,m='p',bev=0,sx=1,sz=1,**k):
    """prof = [(radius,y)...] bottom to top"""
    bm=bmesh.new(); rings=[]
    for R,y in prof:
        if R<=1e-6: rings.append([bm.verts.new((0,y,0))])
        else: rings.append([bm.verts.new((R*math.cos(2*math.pi*i/n)*sx,y,R*math.sin(2*math.pi*i/n)*sz)) for i in range(n)])
    for a,b in zip(rings,rings[1:]):
        for i in range(n):
            j=(i+1)%n; q=[a[i%len(a)],a[j%len(a)],b[j%len(b)],b[i%len(b)]]; u=[]
            for v in q:
                if v not in u: u.append(v)
            if len(u)>2: bm.faces.new(u)
    if len(rings[0])>1: bm.faces.new(rings[0])
    if len(rings[-1])>1: bm.faces.new(rings[-1][::-1])
    fin(bm,c,pos,r,bev,1,m,**k)
def cyl(c,rb,h,pos=(0,0,0),r=(0,0,0),rt=None,n=12,bev=None,m='p',**k):
    rt=rb if rt is None else rt; e=min(max(min(rb,rt),.0)*.25,h*.2) if bev is None else bev; e=max(0,min(e,min(rb,rt)*.6,h*.45))
    P=[(rb-e,-h/2),(rb,-h/2+e),(rt,h/2-e),(rt-e,h/2)] if e>0 else [(rb,-h/2),(rt,h/2)]
    lathe(c,P,pos,r,n,m,**k)
def cone(c,rb,h,pos=(0,0,0),r=(0,0,0),n=8,m='p',tip=.12,**k): lathe(c,[(rb*.8,-h/2),(rb,-h/2+h*.05),(rb*tip,h/2-rb*tip*.6),(0,h/2)],pos,r,n,m,**k)
def sph(c,R,pos=(0,0,0),s=(1,1,1),r=(0,0,0),n=14,q=8,m='p',lo=-90,hi=90,**k):
    """lo / hi = latitudes in degrees (a dome: lo=0)"""
    P=[]
    for i in range(q+1):
        a=R_(lo+(hi-lo)*i/q); P.append((max(0,R*math.cos(a)) if abs(abs(lo+(hi-lo)*i/q)-90)>.1 else 0,R*math.sin(a)*s[1]))
    lathe(c,P,pos,r,n,m,sx=s[0],sz=s[2],**k)
def tor(c,R,t,pos=(0,0,0),r=(0,0,0),n=20,q=6,m='p',arc=360,sy=1,**k):
    """ring around the z axis"""
    bm=bmesh.new(); full=arc>=360; N=n if full else n+1; rs=[]
    for i in range(N):
        a=R_(arc*i/n); rs.append([bm.verts.new(((R+t*math.cos(b))*math.cos(a),(R+t*math.cos(b))*math.sin(a)*sy,t*math.sin(b))) for b in(2*math.pi*j/q for j in range(q))])
    for i in range(n):
        A,B=rs[i],rs[(i+1)%N]
        for j in range(q): bm.faces.new((A[j],B[j],B[(j+1)%q],A[(j+1)%q]))
    if not full: bm.faces.new(rs[0]); bm.faces.new(rs[-1][::-1])
    fin(bm,c,pos,r,0,1,m,**k)
def tube(c,pts,r0,r1=None,n=7,sub=3,pos=(0,0,0),r=(0,0,0),m='p',tip=False,**k):
    """smooth tapered tube through pts"""
    r1=r0 if r1 is None else r1; P=[Vector(p) for p in pts]; Q=[]
    if sub>1 and len(P)>2:
        E=[P[0]*2-P[1]]+P+[P[-1]*2-P[-2]]
        for i in range(1,len(E)-2):
            for s in range(sub):
                u=s/sub; a,b,cc,d=E[i-1:i+3]; Q.append(.5*((2*b)+(-a+cc)*u+(2*a-5*b+4*cc-d)*u*u+(-a+3*b-3*cc+d)*u**3))
        Q.append(P[-1])
    else: Q=P
    bm=bmesh.new(); rs=[]; ref=None
    for i,p in enumerate(Q):
        t=(Q[min(i+1,len(Q)-1)]-Q[max(i-1,0)]).normalized()
        if ref is None: ref=t.orthogonal().normalized()
        ref=(ref-t*ref.dot(t)).normalized(); w=t.cross(ref); R=r0+(r1-r0)*i/(len(Q)-1)
        rs.append([bm.verts.new(p+(ref*math.cos(a)+w*math.sin(a))*R) for a in(2*math.pi*j/n for j in range(n))])
    for A,B in zip(rs,rs[1:]):
        for j in range(n): bm.faces.new((A[j],A[(j+1)%n],B[(j+1)%n],B[j]))
    bm.faces.new(rs[0][::-1]); bm.faces.new(rs[-1]); fin(bm,c,pos,r,0,1,m,**k)
def ext(c,pts,d,pos=(0,0,0),r=(0,0,0),bev=.02,seg=1,m='p',**k):
    """outline (x,y) pulled out d along z"""
    bm=bmesh.new(); A=[bm.verts.new((x,y,-d/2)) for x,y in pts]; B=[bm.verts.new((x,y,d/2)) for x,y in pts]; n=len(pts); bm.faces.new(A[::-1]); bm.faces.new(B)
    for i in range(n): bm.faces.new((A[i],A[(i+1)%n],B[(i+1)%n],B[i]))
    fin(bm,c,pos,r,bev,seg,m,**k)
def rock(c,R,pos=(0,0,0),s=(1,1,1),r=(0,0,0),seed=1,m='p',bev=.05,cut=0,**k):
    """chunky faceted stone with soft edges"""
    bm=bmesh.new(); bmesh.ops.create_cube(bm,size=2.4); rnd=random.Random(seed); N=cut or 13
    # flat cuts from all sides (spread evenly, then jittered) make big readable planes
    for i in range(N):
        y=1-2*(i+.5)/N; q=math.sqrt(1-y*y); a=i*2.39996; n=(Vector((math.cos(a)*q,y,math.sin(a)*q))+Vector((rnd.uniform(-1,1),rnd.uniform(-1,1),rnd.uniform(-1,1)))*.22).normalized(); d=rnd.uniform(.8,.96)
        g=bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=n*d,plane_no=n,clear_outer=True); ed=[e for e in g['geom_cut'] if isinstance(e,bmesh.types.BMEdge)]
        if ed: bmesh.ops.edgeloop_fill(bm,edges=ed)
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=.06)
    for v in bm.verts: v.co=Vector((v.co.x*s[0],v.co.y*s[1],v.co.z*s[2]))*R
    fin(bm,c,pos,r,bev*R,1,m,ang=20,**k)
def crys(c,R,h,pos=(0,0,0),r=(0,0,0),n=6,m='p',bev=.1,tip=.35,low=.55,**k):
    """crystal shard standing on its foot (y=0) with a pointed top"""
    lathe(c,[(R*low,0),(R,h*(1-tip)*.75),(R*.82,h*(1-tip)),(0,h)],pos,r,n,m,flat=True,**k)
def crack(c,pts,r=.05,frm='z',m='g',seg=.12):
    """a glowing seam laid over what is already built at this joint; pts = (x,y) seen from the front (z), (x,z) from the top (y)"""
    V=[];F=[]
    for p in PARTS:
        if p['at']==AT[-1] and p['m']!=m: n0=len(V); V+=p['v']; F+=[[i+n0 for i in f] for f in p['f']]
    t=BVHTree.FromPolygons(V,F); Q=[]
    for a,b in zip(pts,pts[1:]):
        n=max(1,int(math.dist(a,b)/seg))
        for i in range(n): Q.append([a[j]+(b[j]-a[j])*i/n for j in(0,1)])
    Q.append(pts[-1]); run=[]
    for u,v in Q:
        h=t.ray_cast(Vector((u,v,9)),Vector((0,0,-1))) if frm=='z' else t.ray_cast(Vector((u,9,v)),Vector((0,-1,0)))
        if h[0] is not None: run.append(h[0]+h[1]*r*.15)
    if len(run)>1: tube(c,run,r,r*.45,n=5,sub=1,m=m)
MATS={}
def mat(k,o):
    m=bpy.data.materials.new({'accent':'accent','drv':'drv'}.get(k,o['name']+'_'+k)); m.use_nodes=True; N=m.node_tree; b=N.nodes['Principled BSDF']; b.inputs['IOR'].default_value=1.5
    if k in('p','m','t'):
        v=N.nodes.new('ShaderNodeVertexColor'); v.layer_name='Col'; N.links.new(v.outputs[0],b.inputs['Base Color'])
        b.inputs['Roughness'].default_value={'p':o.get('rough',.5),'m':o.get('mrough',.32),'t':.12}[k]; b.inputs['Metallic'].default_value={'p':o.get('pmetal',.08),'m':.78,'t':.02}[k]
        if o.get('sheen') and k=='p':
            e=lin(o['sheen'][0]); b.inputs['Emission Color'].default_value=(*e,1); b.inputs['Emission Strength'].default_value=o['sheen'][1]
        if k=='t':
            b.inputs['Alpha'].default_value=o.get('alpha',.62)
            if o.get('tglow'): e=lin(o['tglow'][0]); b.inputs['Emission Color'].default_value=(*e,1); b.inputs['Emission Strength'].default_value=o['tglow'][1]
    else:
        col,st=o.get(k,('#ffffff',2)); e=lin(col); b.inputs['Base Color'].default_value=(*[x*.6 for x in e],1); b.inputs['Emission Color'].default_value=(*e,1); b.inputs['Emission Strength'].default_value=st*.6; b.inputs['Roughness'].default_value=.4
    return m
C3=Matrix(((1,0,0,0),(0,0,-1,0),(0,1,0,0),(0,0,0,1)))   # three.js -> Blender
def finish(name,path,joints=None,share=None,ao=.55,aolen=.32,decimate=None,**o):
    """joints: {name: 16 numbers (three.js matrixWorld)}; share: {joint: joint whose mesh it reuses}"""
    o['name']=name; J={}
    if o.get('nom'):
        for p in PARTS: p['m']='p' if p['m']=='m' else p['m']
    for k,e in (joints or {}).items(): J[k]=Matrix([[e[c*4+r] for c in range(4)] for r in range(4)])
    J.setdefault('root',Matrix.Identity(4))
    if o.get('bb'):   # stretch gently so the model fills exactly the box of the file it replaces
        lo,hi=o['bb']; W=[J[p['at']]@v for p in PARTS for v in p['v']]; a=[min(v[i] for v in W) for i in range(3)]; b=[max(v[i] for v in W) for i in range(3)]
        K=[1 if i==0 else (hi[i]-lo[i])/(b[i]-a[i]) for i in range(3)]; T=[0 if i==0 else lo[i]-a[i]*K[i] for i in range(3)]; print('   fit y %.2f z %.2f  x %.3f..%.3f was %.3f..%.3f'%(K[1],K[2],a[0],b[0],lo[0],hi[0]))
        S=Matrix.Diagonal((*K,1))
        for p in PARTS: p['v']=[S@v for v in p['v']]
        for n in J: J[n]=Matrix.Translation([J[n].translation[i]*K[i]+T[i] for i in range(3)])
    # ambient occlusion in the assembled pose
    V=[];F=[]; allp=[]
    src=list(PARTS)
    for d,s in (share or {}).items(): src+=[dict(p,at=d) for p in PARTS if p['at']==s]
    for p in src:
        if p['m'] in('t',): continue
        M=J.get(p['at'],J['root']); n0=len(V); V+=[M@v for v in p['v']]; F+=[[i+n0 for i in f] for f in p['f']]
    size=max(max(v[i] for v in V)-min(v[i] for v in V) for i in range(3)); L=size*aolen
    bvh=BVHTree.FromPolygons(V,F); rnd=random.Random(7); dirs=[]
    while len(dirs)<22:
        v=Vector((rnd.uniform(-1,1),rnd.uniform(-1,1),rnd.uniform(-1,1)))
        if .1<v.length<1: dirs.append(v.normalized())
    bpy.ops.wm.read_factory_settings(use_empty=True); mats={}; sc=bpy.context.scene.collection; groups={}; order=[]
    for p in PARTS:
        k=(p['at'],p['m'])
        if k not in groups: groups[k]=[]; order.append(k)
        groups[k].append(p)
    emp={}; tris=0; objs={}
    for a,mk in order:
        vs=[];fs=[];cs=[];sm=[];sh=set(); M=J.get(a,J['root'])
        if a not in J: print('  !! no joint',a,'in',name)
        for p in groups[(a,mk)]:
            n0=len(vs); vs+=p['v']; fs+=[[i+n0 for i in f] for f in p['f']]; sm+=[not p['flat']]*len(p['f']); sh|={(x+n0,y+n0) for x,y in p['sharp']}
            if mk in('p','m'):
                nrm=[Vector() for _ in p['v']]
                for f in p['f']:
                    q=[p['v'][i] for i in f]; nn=(q[1]-q[0]).cross(q[2]-q[0])
                    for i in f: nrm[i]+=nn
                for v,n,c in zip(p['v'],nrm,p['c']):
                    if n.length<1e-12: cs.append(c); continue
                    n=(M.to_3x3()@n).normalized(); w=M@v+n*size*.004; hit=0; tot=0
                    for d in dirs:
                        dd=(d+n).normalized() if (d+n).length>.05 else n
                        h=bvh.ray_cast(w,dd,L); tot+=1
                        if h[0] is not None: hit+=1-(h[3]/L)*.7
                    k=1-ao*min(1,1.25*hit/tot); cs.append((c[0]*k,c[1]*k,c[2]*k))
            else: cs+=p['c']
        me=bpy.data.meshes.new(a+'_'+mk); me.from_pydata([C3@v for v in vs],[],fs); me.update()
        for f,s in zip(me.polygons,sm): f.use_smooth=s
        if sh:
            for e in me.edges:
                if tuple(sorted(e.vertices)) in sh: e.use_edge_sharp=True
        if mk in('p','m','t'):
            ca=me.color_attributes.new('Col','FLOAT_COLOR','POINT')
            for i,c in enumerate(cs): ca.data[i].color=(*c,1)
        if mk not in mats: mats[mk]=mat(mk,o)
        me.materials.append(mats[mk]); ob=bpy.data.objects.new(a+'_'+mk,me); sc.objects.link(ob)
        wn=ob.modifiers.new('w','WEIGHTED_NORMAL'); wn.keep_sharp=True; bpy.context.view_layer.objects.active=ob; bpy.ops.object.modifier_apply(modifier='w')
        if a not in emp:
            e=bpy.data.objects.new(a,None); sc.objects.link(e); e.matrix_world=C3@M@C3.inverted(); emp[a]=e
        ob.parent=emp[a]; objs.setdefault(a,[]).append(ob); ob.data.calc_loop_triangles(); tris+=len(ob.data.loop_triangles)
    for d in o.get('empties',[]): e=bpy.data.objects.new(d,None); sc.objects.link(e); e.matrix_world=C3@J[d]@C3.inverted()
    for d,s in (share or {}).items():
        e=bpy.data.objects.new(d,None); sc.objects.link(e); e.matrix_world=C3@J[d]@C3.inverted()
        for q in objs[s]: c=bpy.data.objects.new(d+q.name[len(s):],q.data); sc.objects.link(c); c.parent=e; tris+=len(q.data.loop_triangles)
    os.makedirs(os.path.dirname(path),exist_ok=True)
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB',export_yup=True,export_animations=False,export_vertex_color='MATERIAL',export_extras=False,export_materials='EXPORT')
    print(f'{name}: {tris} tris {os.path.getsize(path)//1024} KB {len(mats)} mats'); PARTS.clear()
