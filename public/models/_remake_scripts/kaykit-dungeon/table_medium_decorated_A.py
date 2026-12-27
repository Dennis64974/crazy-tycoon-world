from parts import *
def build():
    for k,y in enumerate((-0.75,-0.25,0.25,0.75)): box(2.0,0.48,0.14,(0,y,0.95),'wood' if k%2 else 'wood_lt',bev=0.025)
    for x in (-0.8,0.8):
        for y in (-0.8,0.8): box(0.2,0.2,0.9,(x,y,0.45),'wood_dk',bev=0.03)
        box(0.12,1.5,0.12,(x,0,0.25),'wood_dk',bev=0.015)
    box(1.5,0.12,0.12,(0,0,0.25),'wood_dk',bev=0.015)
    box(1.92,0.12,0.12,(0,0.8,0.86),'wood_dk',bev=0.02); box(1.92,0.12,0.12,(0,-0.8,0.86),'wood_dk',bev=0.02)
    for k in range(5): plate(0.5,0.4,1.02+k*0.05,0.36)
    bottle(0.62,-0.3,1.02,0.13,0.86,'glass_g'); bottle(0.28,-0.5,1.02,0.08,0.5,'glass_r')
    mug(-0.1,-0.5,1.02,r=0.12,h=0.22)
    plate(-0.45,0.2,1.02,0.42,'wood_lt')
    lathe([(0.14,0),(0.15,0.06),(0.11,0.13),(0,0.15)],loc=(-0.5,0.3,1.05),mat='bread',v=10,rot=(0,0,0))
    poly([(0,0),(0.22,0),(0.0,0.16)],0.1,(-0.38,0.05,1.05),'cheese',bev=0.012)
    sph(0.07,(-0.3,0.4,1.12),'apple',seg=10,ring=7); sph(0.065,(-0.6,0.12,1.11),'apple',seg=10,ring=7)
    candle(-0.15,0.6,0.06,0.25,z=1.02,seed=8)
    finish('table_medium_decorated_A')
