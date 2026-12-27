from parts import *
def build():
    box(1.5,1.5,0.25,(0,0,0.125),'stone_dk',bev=0.04); box(1.3,1.3,0.2,(0,0,0.35),'stone',bev=0.04)
    for k in range(4):
        lathe([(0.6,0.45+k*0.75),(0.6,0.45+k*0.75+0.71)],mat='stone_lt' if k%2 else 'stone',v=8,rot=(0,0,22.5),bev=0.03)
    for k in range(1,4): lathe([(0.63,0.43+k*0.75),(0.63,0.47+k*0.75)],mat='stone_dk',v=8,rot=(0,0,22.5),cap=False)
    box(1.3,1.3,0.2,(0,0,3.55),'stone',bev=0.04); box(1.5,1.5,0.25,(0,0,3.775),'stone_dk',bev=0.04)
    lathe([(0.6,3.35),(0.72,3.45)],mat='stone_dk',v=8,rot=(0,0,22.5),cap=False)
    t=track(); sword_shield(False); grp(t(),loc=(0,-0.665,2.1))
    finish('pillar_decorated')
