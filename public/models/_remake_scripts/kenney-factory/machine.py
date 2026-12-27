# machine: 1.2 x 1.5 x 1.3 cabinet (front = -y): plinth, body with a recessed window, side control panel, hood with vents, back pipes
def build(T):
    box('steel_dk',(1.2,1.4,0.08),(0,0,0.04),bev=0.02)
    box('black',(1.12,1.32,0.14),(0,0,0.15),bev=0.02)
    for y in (-0.7,0.7):
        box('orange',(1.0,0.05,0.08),(0,y*1.0+(0.025 if y>0 else -0.025),0.15),bev=0.012)
        for i in range(5): box('black',(0.05,0.012,0.09),(-0.4+i*0.2,y+(0.05 if y>0 else -0.05),0.15),rot=(0,40,0),bev=0)
    box('body',(1.0,1.4,0.78),(0,0,0.61),bev=0.035,seg=3)
    # front window (recessed glass + frame bars)
    box('glass',(0.56,0.04,0.36),(0,-0.705,0.65),bev=0.006)
    box('screen',(0.4,0.01,0.03),(0,-0.73,0.52),bev=0)
    for (w,h,x,z) in ((0.66,0.06,0,0.86),(0.66,0.06,0,0.44),(0.06,0.48,-0.3,0.65),(0.06,0.48,0.3,0.65)):
        box('body_lt',(w,0.05,h),(x,-0.725,z),bev=0.015)
    # side panels: x+ control panel, x- vents
    box('black',(0.04,0.5,0.34),(0.51,-0.15,0.66),bev=0.01)
    for i,m in enumerate(('lamp_green','lamp_amber','lamp_red')): cyl(m,0.028,0.03,(0.535,-0.3+i*0.1,0.75),rot=(0,90,0),n=12,bev=0.005)
    box('screen',(0.012,0.3,0.1),(0.535,-0.15,0.58),bev=0.004)
    cyl('orange',0.045,0.04,(0.545,0.2,0.66),rot=(0,90,0),n=16,bev=0.01)
    for i in range(5): box('black',(0.04,0.7,0.035),(-0.505,0,0.42+i*0.08),bev=0.008)
    # hood
    loft('body_lt',[rrect(1.2,1.5,1.0,0.06,3),rrect(1.2,1.5,1.06,0.06,3),rrect(1.0,1.24,1.26,0.05,3),rrect(0.96,1.2,1.28,0.04,3)],bev=0.01)
    for i in range(4): box('black',(0.6,0.05,0.025),(0,-0.36+i*0.24,1.285),bev=0.008)
    # back pipes
    for x in (-0.3,0.3):
        tube('steel',[(x,0.7,0.3),(x,0.715,0.4),(x,0.715,0.85),(x,0.7,0.95)],0.035,res=2)
        for z in (0.45,0.8): box('steel_dk',(0.1,0.03,0.04),(x,0.705,z),bev=0.008)
