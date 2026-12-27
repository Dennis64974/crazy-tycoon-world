# button-floor-round: square plinth with a round collar; node "button" = the press cap (r 0.2, z 0.099-0.149)
def build(T):
    box('body_dk',(0.5,0.5,0.05),(0,0,0.025),bev=0.02)
    loft('body',[rrect(0.48,0.48,0.045,0.07,3),rrect(0.48,0.48,0.07,0.07,3),rrect(0.44,0.44,0.1,0.05,3)],bev=0.01)
    lathe('steel_dk',[(0.205,0.06),(0.235,0.06),(0.235,0.1),(0.205,0.1)],n=24,bev=0.006)
    for sx in (-1,1):
        for sy in (-1,1): cyl('steel',0.018,0.012,(sx*0.19,sy*0.19,0.103),n=8,bev=0.004)
    lathe('orange_dk',[(0.2,0.099),(0.2,0.12),(0.0001,0.12)],n=24,node='button')
    lathe('orange',[(0.19,0.12),(0.192,0.137),(0.17,0.149),(0.0001,0.149)],n=24,node='button')
