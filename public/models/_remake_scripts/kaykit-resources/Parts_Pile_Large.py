# Parts_Pile_Large: heap of scrap (1.74 x 1.57 x 0.72): riveted plates leaning on a core, a big cog standing up, pipes, an I-beam, nuts, a copper coil
def build(T):
    def plate(m,w,d):
        box(m,(w,d,0.045),bev=0.012)
        for sx in (-1,1):
            for sy in (-1,1): cyl('steel',0.022,0.012,(sx*(w/2-0.06),sy*(d/2-0.06),0.027),n=6,bev=0)
    box('iron_dk',(0.6,0.5,0.32),(0.15,0.25,0.16),rot=(0,0,12),bev=0.03)                 # core block (engine block)
    for i in range(3): cyl('steel_dk',0.06,0.04,(0.05+i*0.12,0.27,0.33),n=12,bev=0.008)
    group(lambda: plate('iron',0.8,0.6),(0.48,0.38,0.33),(0,-38,8))
    group(lambda: plate('steel',0.72,0.5),(-0.2,0.45,0.22),(18,12,-15))
    group(lambda: plate('copper',0.42,0.36),(0.55,-0.32,0.09),(-8,6,30))
    group(lambda: plate('iron_dk',0.55,0.4),(-0.05,0.1,0.42),(-14,8,40))
    group(lambda: gear('iron',0.34,0.09,12),(-0.45,0.12,0.355),(78,0,25))
    group(lambda: gear('steel',0.17,0.06,10),(0.22,-0.05,0.37),(15,-10,0))
    def pipe(L):
        cyl('steel_dk',0.07,L,rot=(0,90,0),n=14,bev=0.006)
        for x in (-L/2+0.03,L/2-0.03): cyl('iron',0.095,0.05,(x,0,0),rot=(0,90,0),n=14,bev=0.008)
    group(lambda: pipe(1.5),(-0.04,-0.62,0.095),(0,0,3))
    group(lambda: pipe(1.0),(-0.3,-0.45,0.25),(0,-8,-6))
    def ibeam():
        box('iron_dk',(1.0,0.2,0.03),(0,0,0.015),bev=0.008); box('iron_dk',(1.0,0.2,0.03),(0,0,0.165),bev=0.008); box('iron_dk',(1.0,0.03,0.15),(0,0,0.09),bev=0)
    group(ibeam,(0.75,0.3,0.0),(0,0,88))
    tube('steel',[(-0.8,-0.2,0.03),(-0.6,-0.1,0.1),(-0.45,-0.25,0.45),(-0.3,-0.15,0.6)],0.025,res=1)
    for (x,y,z) in ((0.45,-0.6,0.03),(0.65,-0.62,0.03),(-0.72,-0.3,0.03),(0.33,0.0,0.56),(-0.7,0.4,0.03)):
        cyl('steel',0.05,0.04,(x,y,z),n=6,bev=0.008); cyl('black',0.022,0.042,(x,y,z),n=8,bev=0)
    tor('copper',0.11,0.025,(-0.62,0.6,0.03),n=16,nm=6); tor('copper',0.11,0.025,(-0.6,0.61,0.075),rot=(8,0,0),n=16,nm=6)
