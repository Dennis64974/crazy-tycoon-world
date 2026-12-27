from parts import *
from lib import _fin
def cloth(x0,x1,z1,zb,mat,nx=4,nz=6,th=0.035):
    me=bpy.data.meshes.new('c'); bm=bmesh.new(); vs=[]
    for i in range(nx+1):
        x=x0+(x1-x0)*i/nx; z0=zb(x); col=[]
        for j in range(nz+1):
            z=z0+(z1-z0)*j/nz; y=-0.53+0.035*math.sin(x*4.2+0.6)*(1-0.6*(z-0.5)/3.2)
            col.append(bm.verts.new((x,y,z)))
        vs.append(col)
    for i in range(nx):
        for j in range(nz): bm.faces.new((vs[i][j],vs[i+1][j],vs[i+1][j+1],vs[i][j+1]))
    bm.to_mesh(me); bm.free(); o=bpy.data.objects.new('c',me); bpy.context.scene.collection.objects.link(o)
    _fin(o,mat,0); s_=o.modifiers.new('s','SOLIDIFY'); s_.thickness=th; s_.offset=0
    b=o.modifiers.new('b','BEVEL'); b.width=0.01; b.segments=1; b.limit_method='ANGLE'
    return o
def build():
    zb=lambda x: 0.6+0.35*(abs(x)/0.68)          # V-cut bottom
    top=3.5; cols=[(-0.68,-0.227),(-0.227,0.227),(0.227,0.68)]; rows=[top-0.55*k for k in range(5)]
    for ci,(a,b) in enumerate(cols):
        for ri in range(len(rows)):
            z1=rows[ri]; z0=(lambda x,ri=ri: rows[ri+1]) if ri+1<len(rows) else zb
            if ri+1<len(rows) and False: pass
            cloth(a,b,z1,z0,'red' if (ci+ri)%2==0 else 'cream',nx=2,nz=2 if ri+1<len(rows) else 3)
    for x in (-0.715,0.715): cloth(x-0.035,x+0.035,top,zb,'gold',nx=1,nz=8,th=0.075)
    # emblem
    lathe([(0.2,0),(0.2,0.05),(0,0.05)],loc=(0,-0.59,2.65),mat='gold',v=16,rot=(90,0,0))
    lathe([(0.13,0),(0.13,0.05),(0,0.05)],loc=(0,-0.625,2.65),mat='red_dk',v=6,rot=(90,0,0))
    # rod + sleeve + finials + wall brackets
    cyl(0.085,1.44,(0,-0.53,top+0.06),'red_dk',bev=0.02,rot=(0,90,0),v=12)
    cyl(0.04,1.66,(0,-0.53,top+0.06),'wood_dk',bev=0.01,rot=(0,90,0),v=8)
    for x in (-0.81,0.81): sph(0.07,(x*1.02,-0.53,top+0.06),'gold',seg=10,ring=6)
    for x in (-0.5,0.5):
        box(0.05,0.2,0.05,(x,-0.43,top+0.06),'iron_dk',bev=0.012)
        box(0.12,0.03,0.2,(x,-0.39,top+0.06),'iron_dk',bev=0.01)
    for x in (-0.7,0,0.7): sph(0.06,(x,-0.53,zb(x)-0.04),'gold',sc=(1,1,1.5),seg=8,ring=6)
    finish('banner_patternA_red')
