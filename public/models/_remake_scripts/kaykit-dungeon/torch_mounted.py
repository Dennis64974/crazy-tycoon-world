from parts import *
def build():
    box(0.26,0.05,0.42,(0,-0.025,0.0),'iron_dk',bev=0.015)
    for x in (-0.08,0.08):
        for z in (-0.15,0.15): sph(0.022,(x,-0.05,z),'iron',seg=6,ring=4)
    box(0.06,0.36,0.06,(0,-0.2,0.06),'iron_dk',bev=0.012)
    tor(0.085,0.018,(0,-0.4,0.06),'iron',v=12,mv=5)
    t=track()
    cyl(0.045,0.66,(0,0,-0.03),'wood',bev=0.01,v=8)
    lathe([(0.05,0.12),(0.1,0.16),(0.19,0.26),(0.21,0.3),(0.17,0.3),(0.09,0.2),(0,0.2)],mat='iron_dk',v=12)
    for k in range(6):
        a=math.radians(k*60); box(0.04,0.03,0.2,(math.cos(a)*0.21,math.sin(a)*0.21,0.36),'iron_dk',bev=0.01,rot=(0,0,k*60+90))
        sph(0.03,(math.cos(a)*0.23,math.sin(a)*0.23,0.46),'iron',seg=6,ring=4)
    lathe([(0.0,0.2),(0.12,0.24),(0.17,0.32),(0.1,0.45),(0.04,0.56),(0,0.62)],mat='flame',v=10)
    lathe([(0.0,0.25),(0.08,0.3),(0.05,0.42),(0,0.5)],loc=(0,-0.06,0),mat='flame_core',v=8)
    tor(0.06,0.015,(0,0,0.0),'rope',v=10,mv=4); tor(0.06,0.015,(0,0,-0.08),'rope',v=10,mv=4)
    ps=t(); grp(ps,rot=(-18,0,0)); grp(ps,loc=(0,-0.4,0.0))
    finish('torch_mounted')
