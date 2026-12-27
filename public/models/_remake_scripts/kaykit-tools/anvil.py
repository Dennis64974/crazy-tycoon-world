# anvil: horn to -x (tip x -0.905), face block to +x 0.712, waist, splayed feet (z 0-0.8)
def build(T):
    loft('iron_dk',[rrect(1.0,0.75,0.0,0.08,2,cx=-0.05),rrect(1.0,0.75,0.07,0.08,2,cx=-0.05),rrect(0.82,0.6,0.16,0.08,2,cx=-0.05),rrect(0.46,0.32,0.36,0.08,2,cx=-0.05),rrect(0.92,0.46,0.58,0.08,2,cx=0.0)],bev=0.02,ang=25)
    loft('iron_dk',[rrect(1.0,0.4,0.54,0.05,2,cx=0.14),rrect(1.12,0.5,0.66,0.05,2,cx=0.14),rrect(1.12,0.5,0.76,0.05,2,cx=0.14)],bev=0.025)
    box('steel',(1.12,0.46,0.04),(0.14,0,0.78),bev=0.015)
    box('black',(0.07,0.07,0.01),(0.55,0,0.8),bev=0)
    rings=[]
    for x,h,w,z in ((-0.4,0.2,0.46,0.67),(-0.58,0.16,0.32,0.69),(-0.74,0.1,0.18,0.72),(-0.86,0.045,0.07,0.745),(-0.905,0.012,0.015,0.755)):
        rings.append([(x,y*w/2,z+zz*h/2) for (y,zz) in [(math.cos(2*math.pi*i/12),math.sin(2*math.pi*i/12)) for i in range(12)]])
    loft('steel_dk',rings,bev=0)
    for sx in (-1,1):
        for sy in (-1,1): box('iron_dk',(0.2,0.14,0.07),(-0.05+sx*0.42,sy*0.285,0.035),rot=(0,0,sx*sy*20),bev=0.02)
