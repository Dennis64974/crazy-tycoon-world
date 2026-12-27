import bpy, bmesh, math, mathutils, os, sys
from mathutils import Vector, Matrix
D=bpy.data
def reset(): bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(p): bpy.ops.import_scene.gltf(filepath=p)
def meshes(): return [o for o in D.objects if o.type=='MESH']
def wbb(objs=None):
    objs=objs or meshes(); mn=Vector((1e9,)*3); mx=-mn
    for o in objs:
        dg=bpy.context.evaluated_depsgraph_get(); oe=o.evaluated_get(dg); me=oe.to_mesh()
        for v in me.vertices:
            w=o.matrix_world@v.co; mn=Vector(map(min,mn,w)); mx=Vector(map(max,mx,w))
        oe.to_mesh_clear()
    return mn,mx
def tris(objs=None):
    n=0
    for o in (objs or meshes()):
        dg=bpy.context.evaluated_depsgraph_get(); me=o.evaluated_get(dg).to_mesh(); me.calc_loop_triangles(); n+=len(me.loop_triangles); o.evaluated_get(dg).to_mesh_clear()
    return n
def render(path, shading='TEXTURE', res=(256,256), az=35, el=22):
    sc=bpy.context.scene; sc.render.engine='BLENDER_WORKBENCH'
    sh=sc.display.shading; sh.light='STUDIO'; sh.color_type=shading; sh.show_cavity=False; sh.show_shadows=False
    sh.show_specular_highlight=True
    sc.render.resolution_x,sc.render.resolution_y=res; sc.render.film_transparent=False
    try: sc.world=sc.world or D.worlds.new('w')
    except: pass
    sc.view_settings.view_transform='Standard'
    mn,mx=wbb(); c=(mn+mx)/2; r=(mx-mn).length/2
    cam=D.objects.get('_cam')
    if not cam:
        cam=D.objects.new('_cam',D.cameras.new('_cam')); sc.collection.objects.link(cam)
    cam.data.lens=50; d=r/math.tan(cam.data.angle/2)*1.05
    a,e=math.radians(az),math.radians(el)
    cam.location=c+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*d
    cam.rotation_euler=(c-cam.location).to_track_quat('-Z','Y').to_euler(); sc.camera=cam
    sc.render.filepath=path; bpy.ops.render.render(write_still=True)
    D.objects.remove(cam)

# ---------------- palette / materials ----------------
def hx(h): h=h.lstrip('#'); return tuple(int(h[i:i+2],16)/255 for i in (0,2,4))
PAL = {  # name: (hex, rough, metal, emit)
 'body':('#4b5d9a',0.55,0.2,0), 'body_dk':('#37447a',0.6,0.2,0), 'body_lt':('#6578b8',0.55,0.2,0),
 'steel':('#9aa3b2',0.4,1,0), 'steel_dk':('#646d7c',0.45,1,0), 'chrome':('#c9d0da',0.25,1,0),
 'orange':('#f28b22',0.5,0.1,0), 'orange_dk':('#c8661a',0.55,0.1,0), 'yellow':('#f6c21c',0.5,0.1,0),
 'black':('#262a33',0.65,0.1,0), 'rubber':('#1e2026',0.85,0,0), 'white':('#e9edf2',0.5,0,0),
 'lamp_red':('#ff3b30',0.3,0,2.5), 'lamp_amber':('#ffb020',0.3,0,2.5), 'lamp_green':('#33e07a',0.3,0,2.5),
 'lamp_orange':('#ff7a1a',0.3,0,2.5), 'screen':('#38c8ff',0.3,0,2.0), 'glass':('#20344a',0.15,0,0),
 'wood':('#a0673a',0.75,0,0), 'wood_dk':('#74472a',0.8,0,0), 'wood_lt':('#c48a52',0.7,0,0),
 'gold':('#f0b62e',0.33,1,0), 'gold_dk':('#c88a18',0.38,1,0), 'iron':('#8e98a6',0.42,1,0), 'iron_dk':('#626b78',0.48,1,0),
 'rope':('#d9b77c',0.85,0,0), 'leather':('#6e3f24',0.7,0,0), 'stone':('#9b958a',0.85,0,0), 'stone_dk':('#77736b',0.9,0,0),
 'red':('#d23a2e',0.5,0.15,0), 'red_dk':('#a32a22',0.55,0.15,0), 'copper':('#cf7a45',0.4,1,0), 'blue':('#3d7fd6',0.5,0.15,0),
 'green':('#3f9a54',0.55,0.1,0), 'cloth':('#c9b48a',0.9,0,0),
}
NAMES=list(PAL)
def mat(n):
    m=D.materials.get('pal_'+n)
    if m: return m
    m=D.materials.new('pal_'+n); m.use_nodes=True; b=m.node_tree.nodes['Principled BSDF']
    c,r,me,e=PAL[n]; col=hx(c); lin=tuple(x**2.2 for x in col)
    b.inputs['Base Color'].default_value=(*lin,1); b.inputs['Roughness'].default_value=r; b.inputs['Metallic'].default_value=me
    if e: b.inputs['Emission Color'].default_value=(*lin,1); b.inputs['Emission Strength'].default_value=e
    m.diffuse_color=(*lin,1); return m

# ---------------- primitives ----------------
PARTS=[]
def _fin(o,m,bev,seg,ang=40,node=None):
    o.data.materials.clear(); o.data.materials.append(mat(m))
    for p in o.data.polygons: p.use_smooth=True
    if bev:
        md=o.modifiers.new('b','BEVEL'); md.width=bev; md.segments=seg; md.limit_method='ANGLE'; md.angle_limit=math.radians(ang); md.harden_normals=True
        md.miter_outer='MITER_ARC'
    o['node']=node; PARTS.append(o); return o
def _place(o,loc,rot):
    o.location=loc; o.rotation_euler=[math.radians(a) for a in rot]
def box(m,dims,loc=(0,0,0),rot=(0,0,0),bev=0.015,seg=2,node=None):
    bpy.ops.mesh.primitive_cube_add(size=1); o=bpy.context.object; o.scale=dims; bpy.ops.object.transform_apply(scale=True)
    _place(o,loc,rot); return _fin(o,m,bev,seg,node=node)
def cyl(m,r,h,loc=(0,0,0),rot=(0,0,0),n=24,r2=None,bev=0.01,seg=2,node=None,cap=True):
    bpy.ops.mesh.primitive_cone_add(vertices=n,radius1=r,radius2=r if r2 is None else r2,depth=h,end_fill_type='NGON' if cap else 'NOTHING')
    o=bpy.context.object; _place(o,loc,rot); return _fin(o,m,bev,seg,node=node)
def sph(m,r,loc=(0,0,0),rot=(0,0,0),seg=16,ring=8,sc=(1,1,1),node=None):
    bpy.ops.mesh.primitive_uv_sphere_add(segments=seg,ring_count=ring,radius=r); o=bpy.context.object; o.scale=sc; bpy.ops.object.transform_apply(scale=True)
    _place(o,loc,rot); return _fin(o,m,0,0,node=node)
def tor(m,R,r,loc=(0,0,0),rot=(0,0,0),n=24,nm=8,node=None):
    bpy.ops.mesh.primitive_torus_add(major_radius=R,minor_radius=r,major_segments=n,minor_segments=nm); o=bpy.context.object
    _place(o,loc,rot); return _fin(o,m,0,0,node=node)
def frompy(m,verts,faces,loc=(0,0,0),rot=(0,0,0),bev=0.012,seg=2,node=None,ang=40,solid=0):
    me=D.meshes.new('p'); me.from_pydata(verts,[],faces); me.update()
    o=D.objects.new('p',me); bpy.context.collection.objects.link(o)
    bm=bmesh.new(); bm.from_mesh(me); bmesh.ops.recalc_face_normals(bm,faces=bm.faces); bm.to_mesh(me); bm.free()
    if solid: s=o.modifiers.new('s','SOLIDIFY'); s.thickness=solid; s.offset=-1
    _place(o,loc,rot); return _fin(o,m,bev,seg,ang,node=node)
def loft(m,rings,closed_bottom=True,closed_top=True,**kw):
    """rings: list of lists of (x,y,z) with equal counts -> side quads + caps"""
    V=[];F=[];n=len(rings[0])
    for r in rings: V+=list(r)
    for i in range(len(rings)-1):
        for j in range(n): F.append((i*n+j,i*n+(j+1)%n,(i+1)*n+(j+1)%n,(i+1)*n+j))
    if closed_bottom: F.append(tuple(reversed(range(n))))
    if closed_top: F.append(tuple(range((len(rings)-1)*n,len(rings)*n)))
    return frompy(m,V,F,**kw)
def rrect(w,d,z,rad=0.03,k=3,cx=0,cy=0):
    """rounded rectangle ring at height z"""
    pts=[]
    for (sx,sy,a0) in ((1,1,0),(-1,1,90),(-1,-1,180),(1,-1,270)):
        ccx,ccy=sx*(w/2-rad),sy*(d/2-rad)
        for i in range(k+1):
            a=math.radians(a0+90*i/k); pts.append((cx+ccx+rad*math.cos(a),cy+ccy+rad*math.sin(a),z))
    return pts
def circ(r,z,n=24,cx=0,cy=0): return [(cx+r*math.cos(2*math.pi*i/n),cy+r*math.sin(2*math.pi*i/n),z) for i in range(n)]
def lathe(m,prof,n=24,loc=(0,0,0),rot=(0,0,0),bev=0,seg=2,node=None,ang=40):
    """prof: list of (r,z) from bottom to top; r=0 endpoints close"""
    rings=[circ(max(r,1e-4),z,n) for r,z in prof]
    return loft(m,rings,closed_bottom=prof[0][0]>0,closed_top=prof[-1][0]>0,loc=loc,rot=rot,bev=bev,seg=seg,node=node,ang=ang)
def tube(m,pts,r,res=3,loc=(0,0,0),rot=(0,0,0),node=None,square=None,fill=True,poly=False):
    """round (or square-ish w/ square=(w,h)) tube along polyline pts (bezier with auto handles)"""
    cu=D.curves.new('c','CURVE'); cu.dimensions='3D'; sp=cu.splines.new('BEZIER'); sp.bezier_points.add(len(pts)-1)
    for bp,p in zip(sp.bezier_points,pts): bp.co=p; bp.handle_left_type=bp.handle_right_type=('VECTOR' if poly else 'AUTO')
    if square:
        pc=D.curves.new('pc','CURVE'); ps=pc.splines.new('POLY'); P=rrect(square[0],square[1],0,min(square)*0.3,2)
        ps.points.add(len(P)-1)
        for q,pp in zip(ps.points,P): q.co=(pp[0],pp[1],0,1)
        ps.use_cyclic_u=True; po=D.objects.new('prof',pc); bpy.context.collection.objects.link(po)
        cu.bevel_mode='OBJECT'; cu.bevel_object=po
    else: cu.bevel_depth=r; cu.bevel_resolution=res
    cu.use_fill_caps=fill; cu.resolution_u=6
    o=D.objects.new('t',cu); bpy.context.collection.objects.link(o); _place(o,loc,rot)
    bpy.context.view_layer.objects.active=o; o.select_set(True); bpy.ops.object.convert(target='MESH'); o.select_set(False)
    if square: D.objects.remove(po)
    return _fin(o,m,0,0,node=node)
def mirror_x(o): o.modifiers.new('mx','MIRROR'); return o

# ---------------- finalize ----------------
def apply_all(o):
    bpy.context.view_layer.objects.active=o
    for o2 in bpy.context.selected_objects: o2.select_set(False)
    o.select_set(True)
    for md in list(o.modifiers): bpy.ops.object.modifier_apply(modifier=md.name)
def build_into(targets):
    """targets: {node_name: original object}. Joins PARTS per node (None -> first target), puts mesh into target object local space."""
    first=[k for k,o in targets.items() if o.parent is None or o.parent.name not in targets][0]; groups={}
    for p in PARTS: groups.setdefault(p['node'] or first,[]).append(p)
    for name,parts in groups.items():
        for p in parts: apply_all(p)
        bpy.ops.object.select_all(action='DESELECT')
        for p in parts: p.select_set(True)
        bpy.context.view_layer.objects.active=parts[0]; bpy.ops.object.join(); j=bpy.context.object
        bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
        bm=bmesh.new(); bm.from_mesh(j.data); bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5); bm.to_mesh(j.data); bm.free()
        wn=j.modifiers.new('wn','WEIGHTED_NORMAL'); wn.keep_sharp=True; apply_all(j)
        t=targets[name]; j.data.transform(t.matrix_world.inverted()); old=t.data; nm=old.name
        t.data=j.data; D.objects.remove(j); D.meshes.remove(old); t.data.name=nm
    PARTS.clear()
def export(path):
    for o in list(D.objects):
        if o.type in ('CURVE',) : D.objects.remove(o)
    gl=path.endswith('.glb')
    bpy.ops.export_scene.gltf(filepath=path,export_format='GLB' if gl else 'GLTF_SEPARATE',export_yup=True,export_apply=False,
        export_animations=True,export_materials='EXPORT',use_selection=False,export_extras=False)

# ---------------- single-material palette (kenney-factory: the game merges every part with ONE shared material) --------
G8,SW=8,16
def _pal_images():
    imgs={}
    for kind in ('base','orm','emis'):
        f='/home/claude/remake-c/pal_%s.png'%kind
        if not os.path.exists(f):
            im=D.images.new('tmp_'+kind,G8*SW,G8*SW); px=[0.0]*(G8*SW*G8*SW*4)
            for i,n in enumerate(NAMES):
                c,r,me,e=PAL[n]; col=hx(c)
                v={'base':col,'orm':(1,r,me),'emis':tuple(x*e/2.5 for x in col) if e else (0,0,0)}[kind]
                gx,gy=i%G8,i//G8
                for yy in range(gy*SW,gy*SW+SW):
                    for xx in range(gx*SW,gx*SW+SW):
                        k=(yy*G8*SW+xx)*4; px[k:k+4]=[*v,1]
            im.pixels=px; im.filepath_raw=f; im.file_format='PNG'; im.save(); D.images.remove(im)
        im=D.images.load(f); im.name='remake_'+kind
        if kind=='orm': im.colorspace_settings.name='Non-Color'
        imgs[kind]=im
    return imgs
def palette_bake():
    I=_pal_images(); m=D.materials.new('remake_kit'); m.use_nodes=True; nt=m.node_tree; b=nt.nodes['Principled BSDF']
    t1=nt.nodes.new('ShaderNodeTexImage'); t1.image=I['base']; nt.links.new(t1.outputs[0],b.inputs['Base Color'])
    t2=nt.nodes.new('ShaderNodeTexImage'); t2.image=I['orm']; sp=nt.nodes.new('ShaderNodeSeparateColor'); nt.links.new(t2.outputs[0],sp.inputs[0])
    nt.links.new(sp.outputs[1],b.inputs['Roughness']); nt.links.new(sp.outputs[2],b.inputs['Metallic'])
    t3=nt.nodes.new('ShaderNodeTexImage'); t3.image=I['emis']; nt.links.new(t3.outputs[0],b.inputs['Emission Color']); b.inputs['Emission Strength'].default_value=2.5
    for t in (t1,t2,t3): t.interpolation='Closest'
    for o in meshes():
        me=o.data
        while me.uv_layers: me.uv_layers.remove(me.uv_layers[0])
        uv=me.uv_layers.new(name='UVMap')
        for p in me.polygons:
            n=me.materials[p.material_index].name[4:]; i=NAMES.index(n); u=((i%G8)+0.5)/G8; v=((i//G8)+0.5)/G8
            for li in p.loop_indices: uv.data[li].uv=(u,v)
        me.materials.clear(); me.materials.append(m)

def trap(m,L,wb,wt,h,loc=(0,0,0),rz=0,inset=0.05,bev=0.018,seg=2,node=None,rx=0,ry=0):
    """ingot: bottom L x wb, top (L-2*inset) x wt, height h; long axis = x before rz"""
    a,b,c=L/2,wb/2,wt/2; d=a-inset
    V=[(-a,-b,0),(a,-b,0),(a,b,0),(-a,b,0),(-d,-c,h),(d,-c,h),(d,c,h),(-d,c,h)]
    F=[(0,3,2,1),(4,5,6,7),(0,1,5,4),(1,2,6,5),(2,3,7,6),(3,0,4,7)]
    return frompy(m,V,F,loc=loc,rot=(rx,ry,rz),bev=bev,seg=seg,node=node,ang=30)

def group(fn,loc=(0,0,0),rot=(0,0,0),sc=1):
    """build fn() around the origin, then move/rotate all its new parts together"""
    n0=len(PARTS); fn()
    M=Matrix.Translation(loc)@mathutils.Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()@Matrix.Scale(sc,4)
    for o in PARTS[n0:]: o.matrix_world=M@o.matrix_basis
def gear(m,r,h,teeth=12,hole=0.3,mhub='steel_dk'):
    lathe(m,[(r*0.82,-h/2),(r*0.82,h/2),(r*hole,h/2),(r*hole,-h/2)],n=teeth*2,bev=0.006)
    for i in range(teeth):
        a=360*i/teeth; c,s=math.cos(math.radians(a)),math.sin(math.radians(a))
        trap(m,h,r*0.36,r*0.2,r*0.2,(c*r*0.8,s*r*0.8,0),rx=0,ry=90,rz=0,inset=0,bev=0.006,seg=1) if False else box(m,(r*0.24,r*0.26,h),(c*r*0.88,s*r*0.88,0),rot=(0,0,a),bev=0.008,seg=1)
    lathe(mhub,[(r*hole+0.005,-h/2-0.01),(r*hole+0.04,-h/2-0.01),(r*hole+0.04,h/2+0.01),(r*hole+0.005,h/2+0.01)],n=16,bev=0)
