# hopper-high-square: open square bin (z 1.0-1.5, band 1.118 wide) on a funnel and a square chute leg
def build(T):
    box('steel_dk',(0.5,0.5,0.05),(0,0,0.025),bev=0.012)
    box('body_dk',(0.42,0.42,0.42),(0,0,0.26),bev=0.03,seg=2)
    for a in range(4):
        r=math.radians(a*90); c,s=math.cos(r),math.sin(r)
        box('body',(0.05,0.03,0.36),(c*0.0+s*0.215,-c*0.215,0.26),rot=(0,0,a*90),bev=0.008)
    box('steel_dk',(0.5,0.5,0.05),(0,0,0.495),bev=0.012)
    for sx in (-1,1):
        for sy in (-1,1): cyl('steel',0.016,0.016,(sx*0.21,sy*0.21,0.525),n=6,bev=0)
    loft('body',[rrect(0.46,0.46,0.52,0.05,2),rrect(1.0,1.0,1.0,0.08,3)],bev=0.01)
    loft('body',[rrect(1.0,1.0,0.99,0.08,3),rrect(1.0,1.0,1.44,0.08,3),rrect(0.86,0.86,1.44,0.05,3),rrect(0.86,0.86,1.06,0.05,3)],bev=0.008)
    box('black',(0.82,0.82,0.02),(0,0,1.07),bev=0.005)
    loft('steel_dk',[rrect(1.118,1.118,1.04,0.1,3),rrect(1.118,1.118,1.26,0.1,3)],bev=0.01)
    for a in range(4):
        for t in (-0.36,-0.12,0.12,0.36):
            r=math.radians(a*90); x,y=t,-0.562
            cyl('steel',0.018,0.01,(x*math.cos(r)-y*math.sin(r),x*math.sin(r)+y*math.cos(r),1.15),rot=(90,0,a*90),n=6,bev=0)
    loft('steel',[rrect(1.0,1.0,1.43,0.08,3),rrect(1.0,1.0,1.5,0.08,3),rrect(0.88,0.88,1.5,0.05,3),rrect(0.88,0.88,1.43,0.05,3)],bev=0.008)
    for sx in (-1,1):
        for sy in (-1,1): box('body_lt',(0.07,0.07,0.17),(sx*0.47,sy*0.47,1.345),bev=0.012)
