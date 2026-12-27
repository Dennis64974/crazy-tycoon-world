from lib import *
def flame(x,y,z,s=1.0):
    lathe([(0,0),(0.045*s,0.03*s),(0.05*s,0.07*s),(0.03*s,0.12*s),(0,0.17*s)],loc=(x,y,z),mat='flame',v=8)
    lathe([(0,0.01*s),(0.025*s,0.04*s),(0.02*s,0.08*s),(0,0.11*s)],loc=(x,y-0.03*s,z),mat='flame_core',v=6)
def candle(x,y,r,h,z=0,fl=True,seed=0):
    import random; rnd=random.Random(seed)
    lathe([(r*1.25,0),(r*1.3,0.02),(r*1.05,0.05),(r,0.08),(r*0.98,h-0.03),(r*0.85,h),(r*0.6,h-0.015),(0,h-0.02)],loc=(x,y,z),mat='wax',v=12)
    for k in range(3):  # drips
        a=rnd.uniform(0,6.28); L=rnd.uniform(0.08,0.2)*h/0.6
        sph(r*0.18,(x+math.cos(a)*r*0.97,y+math.sin(a)*r*0.97,z+h-0.03-L/2),'wax',sc=(1,1,L/(r*0.36)),seg=6,ring=4)
    cyl(0.008*max(1,r/0.06),0.05,(x,y,z+h),'iron_dk',bev=0,v=5)
    if fl: flame(x,y,z+h+0.02,s=max(0.7,r/0.09))
def heater(w,h):
    """heater-shield outline (XY), top edge at y=h/2, point at -h/2"""
    pts=[]; top=h/2
    for i in range(4): t=i/3; pts.append((w/2-(w*0.02)*t, top-h*0.42*t))
    for i in range(1,8):
        t=i/8; a=t*math.pi/2; pts.append((w/2*math.cos(a)*(1-0.04*t), top-h*0.42-(h*0.58)*math.sin(a)))
    pts.append((0,-h/2))
    left=[(-x,y) for x,y in reversed(pts[:-1])]
    return pts+left
def sword(L,bl_mat='iron',hilt_mat='iron_dk',grip='leather',pom='gold',w=0.1):
    """sword along +Z, guard at z=0, returns parts"""
    t=track()
    poly([(-w/2,0),(w/2,0),(w/2*0.9,L*0.82),(0,L),(-w/2*0.9,L*0.82)],0.035,(0,0.0175,0),bl_mat,bev=0.012,rot=(90,0,0))
    box(0.012,0.04,L*0.7,(0,0,L*0.38),'iron_dk',bev=0.004)  # fuller
    box(w*3.4,0.09,0.1,(0,0,-0.05),hilt_mat,bev=0.03)
    for s in (-1,1): sph(0.07,(s*w*1.75,0,-0.05),hilt_mat,seg=8,ring=6)
    cyl(0.05,L*0.2,(0,0,-0.1-L*0.1),grip,bev=0.01,v=8)
    for k in range(3): tor(0.052,0.012,(0,0,-0.14-k*L*0.055),'rope',v=10,mv=4)
    sph(0.09,(0,0,-0.12-L*0.2),pom,seg=10,ring=8)
    return t()
def sword_shield(gold=False,y0=0.0):
    """centered at origin: shield face toward -Y, wall at +Y; KayKit size: X ±1.116, Z -0.815..0.852, Y -0.25..0.085"""
    rim='gold' if gold else 'iron'; field='red' if gold else 'wood_red'; emb='gold' if gold else 'cream'; blade='iron'
    pom='gold' if gold else 'iron_dk'; hilt='gold_dk' if gold else 'iron_dk'
    L=2.0
    for s in (-1,1):
        ps=sword(L,blade,hilt,'leather',pom,w=0.2)
        grp(ps,loc=(0,0,-(0.8*L-0.21)/2))
        grp(ps,loc=(0,-0.005+0.045*(s>0),0.02),rot=(0,s*126.5,0))
    sh=heater(1.15,1.38)
    poly(sh,0.1,(0,-0.05,0.03),rim,bev=0.025,rot=(90,0,0),seg=1)
    inner=[(x*0.84,y*0.87+0.0) for x,y in sh]
    poly(inner,0.06,(0,-0.15,0.03),field,bev=0.02,rot=(90,0,0),seg=1)
    # quartered: cross emblem
    box(0.14,0.05,1.06,(0,-0.215,-0.02),emb,bev=0.015)
    box(0.86,0.05,0.14,(0,-0.215,0.22),emb,bev=0.015)
    for x,z in ((-0.36,0.5),(0.36,0.5),(-0.4,0.0),(0.4,0.0),(0,-0.52)):
        sph(0.035,(x,-0.205,z),rim,seg=8,ring=6)
    cyl(0.11,0.06,(0,-0.235,0.22),rim,bev=0.015,rot=(90,0,0),v=12)

def staves(prof,n=16,gap=1.2,mat='wood',th=0.06,alt='wood_lt'):
    for i in range(n):
        a=360*i/n; lathe(prof,mat=(alt if i%3==1 else mat),v=2,a0=a+gap/2,a1=a+360/n-gap/2,cap=False,solid=th,bev=0.014,bseg=1)
def barrel(R=0.9,H=2.0,end=0.76,n=16):
    prof=[(end+(R-end)*abs(math.sin(math.pi*t/8))**0.8, H*t/8) for t in range(0,9,2)]
    staves(prof,n)
    # inner core so gaps read dark
    lathe([(end-0.07,0.02),(R-0.08,H/2),(end-0.07,H-0.16)],mat='wood_dk',v=n)
    # lid recessed with planks
    for k,x in enumerate([-0.45,-0.15,0.15,0.45]):
        w=0.28; L=2*math.sqrt(max(end**2-(abs(x)+w/2)**2,0.05))*0.95
        box(w,L,0.06,(x,0,H-0.1),'wood_lt' if k%2 else 'wood',bev=0.015)
    # iron hoops
    def rf(z):
        t=z/H*8; return end+(R-end)*abs(math.sin(math.pi*t/8))**0.8
    for z in (0.18,0.62,H-0.62,H-0.18):
        r=rf(z)+0.03
        lathe([(r-0.04,z-0.07),(r,z-0.06),(r+0.012,z),(r,z+0.06),(r-0.04,z+0.07)],mat='iron',v=24,cap=False)
        for a in range(0,360,90):
            ar=math.radians(a+45); cyl(0.028,0.03,(math.cos(ar)*(r+0.012),math.sin(ar)*(r+0.012),z),'iron_dk',bev=0,v=6,rot=(0,90,a+45))
    # bung + tap on the front
    cyl(0.09,0.05,(0,-(R-0.005),H*0.5),'wood_dk',bev=0.015,rot=(90,0,0),v=10)
    cyl(0.08,0.05,(0.35,0.1,H-0.05),'wood_dk',bev=0.015,v=10)
def crate(s=1.0,mat='wood',frame='wood_dk',metal='iron'):
    """crate of size s, base at z=0, centered"""
    t=track(); h=s/2; b=s*0.11
    box(s*0.96,s*0.96,s*0.96,(0,0,h),mat,bev=0.02)
    for (x,y) in ((-1,-1),(-1,1),(1,-1),(1,1)):
        box(b,b,s,(x*(h-b/2+0.005),y*(h-b/2+0.005),h),frame,bev=0.015,seg=1)
    for z in (b/2,s-b/2):
        for sgn in (-1,1):
            box(s-2*b+0.01,b,b,(0,sgn*(h-b/2+0.005),z),frame,bev=0.015,seg=1)
            box(b,s-2*b+0.01,b,(sgn*(h-b/2+0.005),0,z),frame,bev=0.015,seg=1)
    L=(s-2*b)*1.38
    for sgn in (-1,1):
        box(L,b*0.8,b*0.9,(0,sgn*(h-0.005),h),frame,bev=0.012,seg=1,rot=(0,45*sgn,0))
        box(b*0.8,L,b*0.9,(sgn*(h-0.005),0,h),frame,bev=0.012,seg=1,rot=(45*sgn,0,0))
    for (x,y) in ((-1,-1),(-1,1),(1,-1),(1,1)):
        for z in (0,s):
            box(b*1.35,b*1.35,b*1.1,(x*(h-b/2+0.012),y*(h-b/2+0.012),z+(b*0.5 if z==0 else -b*0.5)),metal,bev=0.015,seg=1)
    return t()
def mug(x,y,z=0,r=0.09,h=0.17):
    lathe([(r*0.95,0),(r,0.01),(r,h),(r*0.85,h),(r*0.85,0.03),(0,0.03)],loc=(x,y,z),mat='wood_lt',v=12,cap=False)
    lathe([(r*0.86,0.03),(0,0.03)],loc=(x,y,z+h*0.75),mat='cream',v=12,cap=False)
    for zz in (0.03,h-0.03): tor(r+0.005,0.008,(x,y,z+zz),'iron',v=12,mv=4)
    tor(h*0.28,0.018,(x+r+0.03,y,z+h*0.5),'wood_lt',rot=(90,0,0),v=10,mv=4)
def bottle(x,y,z=0,r=0.08,h=0.45,mat='glass_g'):
    lathe([(r*0.9,0),(r,0.02),(r,h*0.55),(r*0.85,h*0.62),(r*0.35,h*0.72),(r*0.3,h*0.9),(r*0.36,h*0.92),(0,h*0.92)],loc=(x,y,z),mat=mat,v=12)
    cyl(r*0.27,h*0.12,(x,y,z+h*0.95),'wood_lt',bev=0.005,v=8)
def plate(x,y,z=0,r=0.2,mat='plate'):
    lathe([(r*0.55,0),(r*0.6,0.012),(r*0.62,0.012),(r,0.035),(r*0.96,0.045),(r*0.6,0.022),(0,0.022)],loc=(x,y,z),mat=mat,v=16)
def rock(r,loc,mat='stone',seed=0,sc=(1,1,1),rot=(0,0,0)):
    import random; rnd=random.Random(seed)
    o=ico(r,loc,mat,sc=sc,sub=1,rot=rot)
    for v in o.data.vertices: v.co*=rnd.uniform(0.82,1.12)
    return o
