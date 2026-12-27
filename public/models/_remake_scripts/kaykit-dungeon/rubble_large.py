from parts import *
import random
def build():
    R=random.Random(3); mats=['stone_dk','stone','stone_dk','stone_lt']
    core=ico(1.0,(0,0,0),'stone_dk',sc=(3.7,1.35,2.9),sub=2)
    for v in core.data.vertices: v.co*=R.uniform(0.9,1.06)
    for i in range(70):
        u=R.uniform(-1,1); a=R.uniform(0.05,math.pi-0.05); x=3.7*u; rr=math.sqrt(max(0,1-u*u))
        y=1.35*rr*math.cos(a); z=2.9*rr*math.sin(a)
        r=R.uniform(0.35,0.7) if i<45 else R.uniform(0.18,0.32)
        rock(r,(x,y,max(z,r*0.5)),mats[i%4],seed=i,sc=(R.uniform(0.9,1.4),R.uniform(0.8,1.2),R.uniform(0.6,0.9)),rot=(R.uniform(0,40),R.uniform(0,40),R.uniform(0,180)))
    box(2.6,0.22,0.22,(-1.4,-0.9,1.3),'wood_dk',bev=0.03,rot=(0,-30,12))
    box(2.0,0.2,0.2,(1.6,-0.95,1.0),'wood',bev=0.03,rot=(0,34,-8))
    lathe([(0.42,0),(0.42,1.3)],loc=(2.4,-0.8,0.42),mat='stone_lt',v=8,rot=(90,0,70),bev=0.03)
    bpy.ops.object.select_all(action='DESELECT')
    finish('rubble_large',sharp=30)
    o=bpy.context.active_object; bm=bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,0),plane_no=(0,0,1),clear_inner=True)
    bm.to_mesh(o.data); bm.free()
