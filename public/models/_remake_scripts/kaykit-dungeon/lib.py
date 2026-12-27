import bpy, bmesh, math, os, mathutils
from mathutils import Vector
ORIG='/home/claude/remake-b/orig'
def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)
def imp(path):
    before=set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=path)
    return [o for o in bpy.data.objects if o not in before]
def bbox(objs=None):
    objs=objs or [o for o in bpy.data.objects if o.type=='MESH']
    dg=bpy.context.evaluated_depsgraph_get()
    mn=Vector((1e9,)*3); mx=Vector((-1e9,)*3)
    for o in objs:
        if o.type!='MESH': continue
        e=o.evaluated_get(dg); m=e.to_mesh()
        for v in m.vertices:
            w=o.matrix_world@v.co
            for i in range(3): mn[i]=min(mn[i],w[i]); mx[i]=max(mx[i],w[i])
        e.to_mesh_clear()
    return mn,mx
def tris(objs=None):
    objs=objs or [o for o in bpy.data.objects if o.type=='MESH']
    dg=bpy.context.evaluated_depsgraph_get(); n=0
    for o in objs:
        e=o.evaluated_get(dg); m=e.to_mesh(); m.calc_loop_triangles(); n+=len(m.loop_triangles); e.to_mesh_clear()
    return n
def render(path, mn=None, mx=None, res=(256,256), engine='BLENDER_WORKBENCH'):
    sc=bpy.context.scene
    if mn is None: mn,mx=bbox()
    c=(mn+mx)/2; size=max((mx-mn).length,0.01)
    cam=bpy.data.objects.get('_cam')
    if not cam:
        cd=bpy.data.cameras.new('_cam'); cam=bpy.data.objects.new('_cam',cd); sc.collection.objects.link(cam)
    cam.data.type='ORTHO'; cam.data.ortho_scale=size*1.05
    d=Vector((0.75,-1.0,0.6)).normalized()  # blender coords: front is -Y (gltf +Z)
    cam.location=c+d*size*3; cam.rotation_euler=(-d).to_track_quat('-Z','Y').to_euler()
    cam.data.clip_end=size*10
    sc.camera=cam
    sc.render.engine=engine
    sc.render.resolution_x,sc.render.resolution_y=res; sc.render.resolution_percentage=100
    if engine=='BLENDER_WORKBENCH':
        s=sc.display.shading; s.light='STUDIO'; s.color_type='TEXTURE'; s.show_cavity=True; s.cavity_type='BOTH'; s.show_shadows=False
        s.show_object_outline=False
        sc.display.render_aa='8'
    else:
        sc.eevee.taa_render_samples=16
    w=bpy.data.worlds.get('W') or bpy.data.worlds.new('W'); sc.world=w; w.color=(0.18,0.18,0.2)
    sc.view_settings.view_transform='Standard'
    sc.render.film_transparent=False
    sc.render.filepath=path; bpy.ops.render.render(write_still=True)

# ---------------- builder helpers ----------------
def _lin(h):
    h=h.lstrip('#'); c=[int(h[i:i+2],16)/255 for i in (0,2,4)]
    return [x/12.92 if x<=0.04045 else ((x+0.055)/1.055)**2.4 for x in c]+[1]
PAL={ # name: (hex, rough, metal, emissive strength)
 'wood':('#9a6238',0.75,0),'wood_dk':('#6e4024',0.8,0),'wood_lt':('#b98352',0.7,0),'wood_red':('#8e4a2c',0.75,0),
 'iron':('#a3acb6',0.45,0.85),'iron_dk':('#6a727d',0.5,0.85),'gold':('#f2b632',0.35,1),'gold_dk':('#c98a1e',0.4,1),
 'red':('#c8372d',0.85,0),'red_dk':('#8f2320',0.85,0),'cream':('#f3e6c8',0.6,0),'wax':('#efe2c2',0.55,0),
 'flame':('#ffb347',0.5,0,3.0),'flame_core':('#fff1b0',0.5,0,3.0),'stone':('#9b968f',0.85,0),'stone_dk':('#77726c',0.85,0),
 'stone_lt':('#b7b1a8',0.85,0),'glass_g':('#2fae7f',0.2,0),'glass_b':('#3b8fd9',0.2,0),'glass_r':('#d0485a',0.2,0),'leather':('#7d4428',0.8,0),
 'cloth_w':('#e9e1cf',0.85,0),'plate':('#d9d4cb',0.5,0),'food':('#e0a23a',0.7,0),'apple':('#c9372c',0.5,0),'bread':('#c98b45',0.8,0),
 'cheese':('#f2c94c',0.7,0),'rope':('#c9a36a',0.9,0),'bone':('#ebe3cf',0.7,0),'blue':('#2f5fb0',0.8,0),'purple':('#6b3fa0',0.8,0),
}
_mats={}
def M(n):
    if n in _mats and _mats[n].name in bpy.data.materials: return _mats[n]
    p=PAL[n]; m=bpy.data.materials.new(n); m.use_nodes=True
    b=m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value=_lin(p[0]); b.inputs['Roughness'].default_value=p[1]; b.inputs['Metallic'].default_value=p[2]
    if len(p)>3:
        b.inputs['Emission Color'].default_value=_lin(p[0]); b.inputs['Emission Strength'].default_value=p[3]
    m.diffuse_color=_lin(p[0]); _mats[n]=m; return m
def _fin(o,mat,bev,seg=2,loc=None,rot=None):
    if loc: o.location=loc
    if rot: o.rotation_euler=[math.radians(a) for a in rot]
    o.data.materials.clear(); o.data.materials.append(M(mat) if isinstance(mat,str) else mat)
    if bev:
        b=o.modifiers.new('bev','BEVEL'); b.width=bev; b.segments=seg; b.limit_method='ANGLE'; b.angle_limit=math.radians(40); b.harden_normals=False
    return o
def _new(op,**kw):
    op(**kw); o=bpy.context.active_object; return o
def box(sx,sy,sz,loc=(0,0,0),mat='wood',bev=0.02,rot=None,seg=2):
    o=_new(bpy.ops.mesh.primitive_cube_add,size=1); o.scale=(sx,sy,sz); bpy.ops.object.transform_apply(scale=True)
    return _fin(o,mat,min(bev,min(sx,sy,sz)*0.3),seg,loc,rot)
def cyl(r,h,loc=(0,0,0),mat='wood',bev=0.02,rot=None,v=16,r2=None,seg=2):
    if r2 is None: o=_new(bpy.ops.mesh.primitive_cylinder_add,vertices=v,radius=r,depth=h)
    else: o=_new(bpy.ops.mesh.primitive_cone_add,vertices=v,radius1=r,radius2=r2,depth=h)
    return _fin(o,mat,min(bev,h*0.3,r*0.3) if bev else 0,seg,loc,rot)
def sph(r,loc=(0,0,0),mat='wood',sc=(1,1,1),seg=12,ring=8,rot=None):
    o=_new(bpy.ops.mesh.primitive_uv_sphere_add,segments=seg,ring_count=ring,radius=r); o.scale=sc; bpy.ops.object.transform_apply(scale=True)
    return _fin(o,mat,0,2,loc,rot)
def ico(r,loc=(0,0,0),mat='stone',sc=(1,1,1),sub=1,rot=None,bev=0.0):
    o=_new(bpy.ops.mesh.primitive_ico_sphere_add,subdivisions=sub,radius=r); o.scale=sc; bpy.ops.object.transform_apply(scale=True)
    return _fin(o,mat,bev,2,loc,rot)
def tor(R,r,loc=(0,0,0),mat='iron',rot=None,v=24,mv=8,sc=(1,1,1)):
    o=_new(bpy.ops.mesh.primitive_torus_add,major_radius=R,minor_radius=r,major_segments=v,minor_segments=mv); o.scale=sc; bpy.ops.object.transform_apply(scale=True)
    return _fin(o,mat,0,2,loc,rot)
def lathe(prof,loc=(0,0,0),mat='wood',v=20,a0=0,a1=360,rot=None,cap=True,solid=0,bev=0,bseg=2):
    """prof=[(r,z),...] bottom->top; full or partial revolve"""
    me=bpy.data.meshes.new('lathe'); bm=bmesh.new(); full=(a1-a0)>=359.9
    n=v if full else v+1; rings=[]
    for (r,z) in prof:
        ring=[]
        for i in range(n):
            a=math.radians(a0+(a1-a0)*i/v); ring.append(bm.verts.new((r*math.cos(a),r*math.sin(a),z)))
        rings.append(ring)
    for j in range(len(rings)-1):
        for i in range(v):
            i2=(i+1)%n if full else i+1
            bm.faces.new((rings[j][i],rings[j][i2],rings[j+1][i2],rings[j+1][i]))
    if cap and full:
        if prof[0][0]>1e-4: bm.faces.new(list(reversed(rings[0])))
        if prof[-1][0]>1e-4: bm.faces.new(rings[-1])
    bmesh.ops.remove_doubles(bm,verts=bm.verts,dist=1e-5)
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('lathe',me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active=o
    _fin(o,mat,0,2,loc,rot)
    if solid:
        s=o.modifiers.new('sol','SOLIDIFY'); s.thickness=solid; s.offset=-1
        o.modifiers.move(len(o.modifiers)-1,0)
    if bev:
        b=o.modifiers.new('bev','BEVEL'); b.width=bev; b.segments=bseg; b.limit_method='ANGLE'; b.angle_limit=math.radians(40)
    return o
def poly(pts,h,loc=(0,0,0),mat='wood',bev=0.02,rot=None,seg=2):
    """extruded 2D polygon pts in XY, height h along Z (from 0..h)"""
    me=bpy.data.meshes.new('poly'); bm=bmesh.new()
    vs=[bm.verts.new((x,y,0)) for x,y in pts]; f=bm.faces.new(vs)
    if f.normal.z<0: f.normal_flip()
    r=bmesh.ops.extrude_face_region(bm,geom=[f]); top=[e for e in r['geom'] if isinstance(e,bmesh.types.BMVert)]
    bmesh.ops.translate(bm,verts=top,vec=(0,0,h)); bmesh.ops.recalc_face_normals(bm,faces=bm.faces)
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('poly',me); bpy.context.scene.collection.objects.link(o)
    bpy.context.view_layer.objects.active=o
    return _fin(o,mat,bev,seg,loc,rot)
def grp(objs,loc=(0,0,0),rot=(0,0,0),sc=1):
    """move/rotate a set of already-made parts as one (about origin)"""
    R=mathutils.Euler([math.radians(a) for a in rot]).to_matrix().to_4x4()
    T=mathutils.Matrix.Translation(loc)@R@mathutils.Matrix.Scale(sc,4)
    for o in objs: o.matrix_world=T@o.matrix_world
    return objs
def track():
    """returns func giving objects created since"""
    s=set(bpy.data.objects); return lambda: [o for o in bpy.data.objects if o not in s and o.type=='MESH']
def finish(name, objs=None, sharp=35):
    objs=objs or [o for o in bpy.data.objects if o.type=='MESH']
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.context.view_layer.objects.active=objs[0]
    bpy.ops.object.convert(target='MESH')
    bpy.ops.object.join(); o=bpy.context.active_object; o.name=name; o.data.name=name
    bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
    bpy.ops.object.shade_smooth_by_angle(angle=math.radians(sharp))
    return o
def export(path,fmt=None):
    fmt=fmt or ('GLTF_SEPARATE' if path.endswith('.gltf') else 'GLB')
    for c in [o for o in bpy.data.objects if o.type=='CAMERA']: c.hide_select=False
    bpy.ops.object.select_all(action='SELECT')
    for c in bpy.data.objects:
        if c.type=='CAMERA': c.select_set(False)
    bpy.ops.export_scene.gltf(filepath=path,export_format=fmt,use_selection=True,export_texcoords=False,export_yup=True,export_apply=True,export_animations=False)
def compare(name,orig_path,new_path,outpng):
    """render orig and new side by side with the same camera (from union bbox); print stats"""
    from PIL import Image
    reset(); imp(orig_path); mn0,mx0=bbox(); t0=tris()
    reset(); imp(new_path); mn1,mx1=bbox(); t1=tris()
    mn=Vector([min(a,b) for a,b in zip(mn0,mn1)]); mx=Vector([max(a,b) for a,b in zip(mx0,mx1)])
    reset(); imp(orig_path); render('/tmp/rb_a.png',mn,mx)
    reset(); imp(new_path); render('/tmp/rb_b.png',mn,mx)
    im=Image.new('RGB',(512,256)); im.paste(Image.open('/tmp/rb_a.png').convert('RGB'),(0,0)); im.paste(Image.open('/tmp/rb_b.png').convert('RGB'),(256,0)); im.save(outpng)
    ext0=mx0-mn0; ext1=mx1-mn1
    dev=[ (e1/e0-1) if e0>1e-4 else 0 for e0,e1 in zip(ext0,ext1)]
    print('CMP %s tris %d->%d  ext %s -> %s dev%% %s  min %s -> %s'%(name,t0,t1,[round(x,3) for x in ext0],[round(x,3) for x in ext1],[round(d*100,1) for d in dev],[round(x,3) for x in mn0],[round(x,3) for x in mn1]))
