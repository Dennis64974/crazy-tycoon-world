from parts import *
W,D,H=1.56,1.1,0.8
def build():
    for k,z in enumerate((0.04,0.29,0.54)):
        box(W-0.04,D-0.04,0.24,(0,0,z+0.12),'wood' if k%2 else 'wood_red',bev=0.025)
    box(W-0.1,D-0.1,0.8,(0,0,0.4),'wood_dk',bev=0)
    for x in (-0.48,0.48): box(0.14,D+0.04,H+0.02,(x,0,H/2),'gold',bev=0.02)
    for x in (-1,1):
        for y in (-1,1): box(0.12,0.12,H+0.04,(x*(W/2-0.04),y*(D/2-0.04),H/2),'gold',bev=0.02)
    box(W+0.04,D+0.04,0.06,(0,0,H-0.03),'gold_dk',bev=0.015)
    box(0.28,0.07,0.34,(0,-D/2-0.03,H-0.15),'gold',bev=0.025)
    box(0.05,0.03,0.1,(0,-D/2-0.07,H-0.18),'wood_dk',bev=0.01)
    for x in (-1,1): tor(0.1,0.02,(x*(W/2+0.04),0,H*0.6),'iron_dk',rot=(0,90,0),v=12,mv=5)
    finish('chest_gold')
    t=track()
    cyl(D/2,W-0.04,(0,0,H),'wood_red',bev=0.02,rot=(0,90,0),v=20)
    for x in (-0.48,0.48): cyl(D/2+0.025,0.14,(x,0,H),'gold',bev=0.015,rot=(0,90,0),v=20)
    for x in (-1,1): cyl(D/2+0.02,0.07,(x*(W/2-0.02),0,H),'gold',bev=0.015,rot=(0,90,0),v=20)
    for x in (-0.48,0.48):
        for a in (30,60,90,120,150): sph(0.025,(x,-math.cos(math.radians(a))*(D/2+0.035),H+math.sin(math.radians(a))*(D/2+0.035)),'gold_dk',seg=6,ring=4)
    box(0.24,0.06,0.16,(0,-D/2-0.01,H+0.05),'gold',bev=0.02)
    finish('chest_gold_lid',t())
def post():
    body=bpy.data.objects['chest_gold']; lid=bpy.data.objects['chest_gold_lid']
    h=Vector((0,0.565,0.5)); lid.data.transform(mathutils.Matrix.Translation(-h)); lid.location=h; lid.parent=body
