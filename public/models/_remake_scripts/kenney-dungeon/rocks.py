from parts import *
import random
def build():
    R=random.Random(11); mats=['stone','stone_dk','stone_lt']
    for i,(x,y,r) in enumerate([(0,0,0.3),(-0.28,0.22,0.22),(0.27,-0.2,0.24),(0.25,0.27,0.18),(-0.28,-0.24,0.2),(0.05,0.34,0.14),(-0.05,-0.36,0.13),(0.38,0.05,0.12),(-0.38,0.0,0.13)]):
        rock(r,(x,y,r*0.55),mats[i%3],seed=i+20,sc=(R.uniform(1,1.3),R.uniform(0.9,1.2),R.uniform(0.75,1.0)),rot=(0,0,R.uniform(0,180)))
    o=finish('rocks',sharp=30); bm=bmesh.new(); bm.from_mesh(o.data)
    bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,0),plane_no=(0,0,1),clear_inner=True); bm.to_mesh(o.data); bm.free()
