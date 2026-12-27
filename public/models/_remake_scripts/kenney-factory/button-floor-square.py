# button-floor-square: 1x1 base (z 0-0.1); node "button" = the press pad (0.9x0.9, z 0.099-0.174)
def build(T):
    box('body_dk',(1.0,1.0,0.05),(0,0,0.025),bev=0.025)
    loft('body',[rrect(0.97,0.97,0.045,0.09,3),rrect(0.97,0.97,0.075,0.09,3),rrect(0.93,0.93,0.1,0.07,3)],bev=0.01)
    for sx in (-1,1):
        for sy in (-1,1): cyl('steel',0.022,0.012,(sx*0.455,sy*0.455,0.081),n=8,bev=0.004)
    box('orange_dk',(0.9,0.9,0.03),(0,0,0.114),bev=0.012,node='button')
    loft('orange',[rrect(0.88,0.88,0.128,0.06,3),rrect(0.88,0.88,0.158,0.06,3),rrect(0.8,0.8,0.166,0.04,3)],bev=0.008,node='button')
    loft('yellow',[rrect(0.6,0.6,0.164,0.05,3),rrect(0.6,0.6,0.174,0.05,3)],bev=0.004,node='button')
