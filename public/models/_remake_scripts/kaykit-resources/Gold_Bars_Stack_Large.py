# Gold_Bars_Stack_Large: 6 layers of ingots, 2 x 6 per layer, alternating direction (1.66 x 1.68 x 1.5)
import random
MAT,MAT2='gold','gold_dk'
def build(T):
    R=random.Random(7); H=0.25
    for l in range(6):
        for col in (-1,1):
            for row in range(6):
                y=-0.70+row*0.28; x=col*0.41; z=l*H
                jx,jy,jr=R.uniform(-0.012,0.012),R.uniform(-0.01,0.01),R.uniform(-2,2)
                m=MAT2 if R.random()<0.25 else MAT
                if l%2==0: trap(m,0.8,0.26,0.19,0.235,(x+jx+0.006,y+jy+0.015,z),rz=jr,seg=1,bev=0.02)
                else: trap(m,0.8,0.26,0.19,0.235,(y+jy+0.015,x+jx+0.006,z),rz=90+jr,seg=1,bev=0.02)
                if l==5: box(MAT2,(0.22,0.1,0.012),((y if l%2 else x)+0.015+jy*0,(x if l%2 else y)+0.015,z+0.238),rot=(0,0,90 if l%2 else 0),bev=0.004)
