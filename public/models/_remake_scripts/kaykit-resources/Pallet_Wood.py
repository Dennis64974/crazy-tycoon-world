# Pallet_Wood: 1.55 x 1.5 x 0.3: bottom boards, 9 blocks, stringers, 6 top boards with nail heads
import random
def build(T):
    R=random.Random(3)
    for x in (-0.65,0,0.65): box('wood_dk',(0.24,1.5,0.045),(x,0,0.0225),bev=0.012)
    for x in (-0.65,0,0.65):
        for y in (-0.63,0,0.63): box('wood',(0.22,0.22,0.13),(x,y,0.11),bev=0.015,rot=(0,0,R.uniform(-2,2)))
    for y in (-0.63,0,0.63): box('wood_dk',(1.5,0.22,0.05),(0,y,0.2),bev=0.012)
    for i in range(6):
        y=-0.635+i*0.254; m='wood_lt' if i%2 else 'wood'
        box(m,(1.55+R.uniform(-0.03,0),0.22,0.055),(R.uniform(-0.01,0.01),y,0.2725),rot=(0,0,R.uniform(-0.8,0.8)),bev=0.014)
        for x in (-0.65,0,0.65):
            for dy in (-0.05,0.05): cyl('steel_dk',0.012,0.012,(x+R.uniform(-0.03,0.03),y+dy,0.3),n=6,bev=0)
