from parts import *
W,D,H=0.48,0.4,0.28
def build():
    box(W,D,H,(0,0,H/2),'wood',bev=0.015)
    box(W-0.06,D-0.06,0.02,(0,0,H-0.04),'gold_dk',bev=0.005)
    for k in range(7): cyl(0.035,0.012,((k%4-1.5)*0.09,(k//4-0.5)*0.1,H-0.02+0.005*(k%2)),'gold',bev=0,v=10,rot=(10*(k%3-1),0,0))
    for x in (-1,1):
        for y in (-1,1): box(0.04,0.04,H+0.01,(x*(W/2-0.01),y*(D/2-0.01),H/2),'iron',bev=0.008)
    for x in (-0.13,0.13): box(0.05,D+0.02,H+0.005,(x,0,H/2),'iron',bev=0.008)
    box(0.07,0.03,0.08,(0,-D/2-0.01,H-0.05),'gold',bev=0.008)
    finish('chest')
    t=track()
    o=cyl(D/2,W,(0,0,0),'wood_red',bev=0.012,rot=(0,90,0),v=16)
    bpy.context.view_layer.objects.active=o; bpy.ops.object.transform_apply(rotation=True)
    bm=bmesh.new(); bm.from_mesh(o.data)
    r=bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,0),plane_no=(0,0,1),clear_inner=True)
    bmesh.ops.holes_fill(bm,edges=bm.edges[:],sides=0); bm.to_mesh(o.data); bm.free()
    pass  # (lid bands dropped: plain wooden dome)
    ps=t(); grp(ps,rot=(0,0,0),loc=(0,0,0))
    for o in ps: o.rotation_euler=(0,0,0)
    # lid built around its hinge axis (x-axis through 0,0 after shift); open it back 105 degrees and put it on the back edge
    grp(ps,loc=(0,-D/2,0)); grp(ps,rot=(-100,0,0)); grp(ps,loc=(0,D/2,H))
    finish('lid',ps)
def post():
    b=bpy.data.objects['chest']; l=bpy.data.objects['lid']; h=Vector((0,0.2,0.2))
    l.data.transform(mathutils.Matrix.Translation(-h)); l.location=h; l.parent=b
