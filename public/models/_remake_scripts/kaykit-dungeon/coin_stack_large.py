from parts import *
import random
def build():
    R=random.Random(7)
    lathe([(0.7,0),(0.66,0.05),(0.5,0.12),(0.25,0.17),(0,0.18)],mat='gold_dk',v=16)   # heap of loose coins
    stacks=[(0,0,20),(0.3,0.22,14),(-0.3,0.25,11),(0.33,-0.25,8),(-0.32,-0.22,16),(0.02,0.45,6),(0.05,-0.47,5),(-0.55,0.0,4),(0.55,0.02,3)]
    for (x,y,n) in stacks:
        z=0.13 if abs(x)+abs(y)<0.6 else 0.05
        for k in range(n):
            cyl(0.13,0.05,(x+R.uniform(-0.012,0.012),y+R.uniform(-0.012,0.012),z+0.025+k*0.05),'gold' if k%2 else 'gold_dk',bev=0,v=12,rot=(0,0,R.uniform(0,30)))
    for k in range(10):
        a=R.uniform(0,6.28); d=R.uniform(0.55,0.75)
        cyl(0.13,0.045,(math.cos(a)*d,math.sin(a)*d*1.1,0.06),'gold',bev=0,v=12,rot=(R.uniform(-25,25),R.uniform(-25,25),0))
    for (x,y,m) in ((0.18,-0.05,'glass_r'),(-0.15,0.08,'glass_b'),(0.2,0.55,'glass_g')):
        ico(0.08,(x,y,0.2 if y<0.5 else 0.1),m,sc=(1,1,1.3),sub=1)
    finish('coin_stack_large')
