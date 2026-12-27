# lever-single: 0.5x0.34 base plate with pivot boss (z<=0.2); node "handle" (local origin z 0.1) leans to +x, knob on top
def build(T):
    box('body_dk',(0.5,0.34,0.04),(0,0,0.02),bev=0.015)
    loft('body',[rrect(0.48,0.32,0.035,0.06,3),rrect(0.48,0.32,0.08,0.06,3),rrect(0.44,0.28,0.1,0.045,3)],bev=0.008)
    box('black',(0.3,0.08,0.012),(0,0,0.1),bev=0.004)
    box('steel_dk',(0.2,0.1,0.06),(0,0,0.13),bev=0.02)
    cyl('steel',0.06,0.1,(0,0,0.145),rot=(90,0,0),n=16,bev=0.008)
    cyl('lamp_green',0.025,0.02,(-0.19,0.1,0.104),n=12,bev=0.005); cyl('lamp_red',0.025,0.02,(0.19,0.1,0.104),n=12,bev=0.005)
    cyl('steel_dk',0.035,0.12,(0,0,0.1),rot=(90,0,0),n=12,bev=0.006,node='handle')
    tube('chrome',[(0,0,0.1),(0.05,0,0.25),(0.105,0,0.39)],0.018,res=2,node='handle')
    sph('orange',0.055,(0.115,0,0.416),seg=16,ring=10,sc=(1,1,1.05),node='handle')
