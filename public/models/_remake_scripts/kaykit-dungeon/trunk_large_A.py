from parts import *
W,D,H=1.44,1.24,0.6
def build():
    box(W,D,H,(0,0,H/2),'wood_red',bev=0.03)
    cyl(D/2,W,(0,0,H),'wood',bev=0.03,rot=(0,90,0),v=20)
    for x in (-0.42,0.42):
        box(0.12,D+0.04,H,(x,0,H/2),'iron',bev=0.02); cyl(D/2+0.02,0.12,(x,0,H),'iron',bev=0.015,rot=(0,90,0),v=20)
    for x in (-1,1):
        for y in (-1,1): box(0.1,0.1,H+0.02,(x*(W/2-0.03),y*(D/2-0.03),H/2),'iron_dk',bev=0.02)
        lathe([(D/2-0.07,0),(D/2+0.015,0),(D/2+0.015,0.06),(D/2-0.07,0.06),(D/2-0.07,0)],loc=(x*(W/2-0.05),0,H),mat='iron_dk',v=20,rot=(0,90,0),cap=False)
        tor(0.1,0.022,(x*(W/2+0.04),0,H*0.62),'iron_dk',rot=(0,90,0),v=12,mv=5)
    box(W+0.03,D+0.03,0.05,(0,0,H-0.02),'iron_dk',bev=0.012)
    box(0.22,0.06,0.28,(0,-D/2-0.02,H-0.05),'gold',bev=0.02); box(0.05,0.03,0.09,(0,-D/2-0.055,H-0.08),'wood_dk',bev=0.008)
    for x in (-0.42,0.42):
        for z in (0.15,0.4): sph(0.02,(x,-D/2-0.035,z),'iron_dk',seg=6,ring=4)
    finish('trunk_large_A')
