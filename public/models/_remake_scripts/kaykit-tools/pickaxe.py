# pickaxe: handle along z (-0.225 .. 1.08), curved double head along x (+-0.724, top z 1.16), rope grip
def build(T):
    lathe('wood',[(0.0001,-0.225),(0.058,-0.215),(0.06,-0.18),(0.05,-0.15),(0.048,0.4),(0.052,1.08),(0.0001,1.09)],n=14,bev=0)
    for i in range(5): tor('rope',0.054,0.016,(0,0,-0.1+i*0.045),rot=(0,6 if i%2 else -6,0),n=14,nm=5)
    rings=[]
    N=13
    for k in range(N):
        t=-1+2*k/(N-1); x=0.724*t; a=abs(t)
        z=1.055-0.16*a**1.7; hh=0.105*(1-0.88*a**1.2)+0.008; ww=0.09*(1-0.85*a**1.4)+0.01
        rings.append([(x,ww*math.cos(2*math.pi*i/10),z+hh*math.sin(2*math.pi*i/10)) for i in range(10)])
    loft('iron',rings,bev=0)
    box('iron_dk',(0.17,0.17,0.2),(0,0,1.05),bev=0.035,seg=2)
    box('steel',(0.04,0.1,0.02),(0,0,1.155),bev=0.006)
