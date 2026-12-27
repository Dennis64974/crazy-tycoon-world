import sys; sys.path.insert(0,''+__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'')
from tor import *
reset(); N={}
hx_,hy_,hz_,hn=.2,.215,.19,2.6
def cap(front,side,back,puff,wave=0,wf=9,top=0,edge=.05):
    """solid blob: the skull puffed out above a hairline, tucked inside the head below it"""
    u,v=56,40; V=[];F=[]
    for j in range(v+1):
        ph=pi*j/v-pi/2
        for i in range(u):
            a=2*pi*i/u; x,y,z=math.cos(ph)*math.cos(a),math.cos(ph)*math.sin(a),math.sin(ph); q=(abs(x)**hn+abs(y)**hn+abs(z)**hn)**(-1/hn); x,y,z=x*q,y*q,z*q
            hl=side+(front-side)*x if x>=0 else side+(side-back)*x
            t=sm(hl-edge,hl+edge,z); k=.90+(puff-.90)*t+wave*math.sin(a*wf+z*4)*t*(1-sm(.5,1,z)); V.append((x*hx_*k,y*hz_*k,z*hy_*k+top*t*max(0,z)))
    for j in range(v):
        for i in range(u): F.append((j*u+i,j*u+(i+1)%u,(j+1)*u+(i+1)%u,(j+1)*u+i))
    return mesh(V,F)
def onhead(a,z,k=1.0):
    """point on the skull at angle a (deg, 0 front, + left), height fraction z"""
    r=(1-abs(z)**hn)**(1/hn) if abs(z)<1 else 0; c,s=math.cos(rad(a)),math.sin(rad(a)); q=(abs(c)**hn+abs(s)**hn)**(-1/hn); return Vector((c*q*r*hx_*k,s*q*r*hz_*k,z*hy_*k))
def lock(P,r,flat=1.7,tip=.12,up=(0,0,1),n=10,k=14,bulge=.35):
    return tube(P,lambda t:r*(sm(-.25,bulge,t)*(1-(max(0,t-bulge)/(1-bulge))**1.7*(1-tip))),n,k,flat=flat,up=up)
inside=lambda c: (abs(c.x/(hx_*.955))**hn+abs(c.y/(hz_*.94))**hn+abs(c.z/(hy_*.955))**hn)<1
def S(name,parts,tris,vox=.0065,it=4): N['hair_'+name]=sculpt(parts,vox,it,tris,cut=inside)
R=lambda a,z,k: onhead(a,z,k)
S('buzz',[cap(.62,.26,-.30,1.035,edge=.035)],520)
# short: side part, chunky fringe swept to one side, neat back
p=[cap(.60,.12,-.55,1.07,edge=.05)]
for i,(a0,a1,z1,r) in enumerate(((34,30,.50,.040),(22,14,.47,.044),(8,-6,.46,.047),(-8,-26,.47,.047),(-26,-48,.42,.045))): p.append(lock([R(60+i*4,.93,.96),R(a0+18,.92,1.07),R((a0+a1)/2,.76,1.12),R(a1,z1,1.05)],r,1.35,up=R(a1,.6,1)))
for a in (75,-75): p.append(lock([R(a,.9,1.0),R(a,.62,1.10),R(a*1.05,.1,1.045),R(a*1.05,-.12,1.0)],.052,1.5,up=R(a,.3,1)))
for a in (120,155,190,225): p.append(lock([R(a,.95,.98),R(a,.72,1.07),R(a,.2,1.07),R(a,-.42,1.01)],.055,1.6,up=R(a,.3,1)))
S('short',p,1150)
# spiky: thick swept spikes, forward and up
p=[cap(.60,.12,-.55,1.06,edge=.05)]
for a,z,dx,dz,r in ((0,.80,.10,.10,.052),(38,.76,.08,.11,.05),(-38,.76,.08,.11,.05),(20,.95,.055,.17,.056),(-22,.95,.055,.17,.056),(75,.80,.0,.12,.05),(-75,.80,.0,.12,.05),(180,.985,-.03,.17,.06),(125,.80,-.07,.11,.056),(-125,.80,-.07,.11,.056),(180,.62,-.13,.07,.058),(150,.30,-.10,.02,.05),(-150,.30,-.10,.02,.05)):
    b=R(a,z,.93); s=R(a,z,1.0); y=s.y*.45; p.append(tube([b,Vector((b.x+dx*.35,b.y+y*.4,b.z+dz*.55)),Vector((b.x+dx*1.15,b.y+y,b.z+dz*1.15))],lambda t,r=r:r*(1-t**1.25*.93),9,10))
S('spiky',p,1100,.0065,2)
# long: centre-left part, curtains to the shoulders
def longp(z2,k2):
    p=[cap(.62,.05,-.70,1.075,edge=.05)]
    for s in (1,-1):
        p.append(lock([R(s*8,.965,1.0),R(s*30,.82,1.13),R(s*58,.30,1.15),R(s*70,-.45,1.10),R(s*78,-1,1)+Vector((-.01,s*.13,-.03+z2))],.05,1.5,up=(1,0,0),tip=.3,k=18))
        for a in (92,118,146): p.append(lock([R(s*a,.95,.98),R(s*a,.6,1.12),R(s*a,-.1,1.15),R(s*a,-.6,1.16),R(s*a,-.6,k2)+Vector((0,0,-.17+z2))],.066,1.35,up=R(s*a,0,1),tip=.45,k=18))
    p.append(lock([R(180,.95,.98),R(180,.5,1.12),R(180,-.3,1.16),R(180,-.6,k2)+Vector((0,0,-.19+z2))],.072,1.4,up=(-1,0,0),tip=.45,k=18)); return p
S('long',longp(0,1.12),1500,.0072)
# bun
p=[cap(.62,.10,-.50,1.06,edge=.045)]
for a in (0,28,-28,60,-60,95,-95): p.append(lock([R(a,.58 if abs(a)<40 else .22,.99),R(a,.78,1.03),R(a,.95,1.04),Vector((-.10,.02*(1 if a>0 else -1 if a<0 else 0),.205))],.030,2.0,up=R(a,.8,1),tip=.8,bulge=.5))
S('bun',p+[tor(.050,.036,(-.150,0,.238),(0,-38,0),n=24,k=12),ell(.052,(-.156,0,.246)),ell((.05,.05,.04),(-.125,0,.205),(0,-38,0))],1150)
N['tie_bun']=smooth(xf(tor(.055,.012,n=20,k=8),(-.120,0,.197),(0,-38,0)),80)
# mohawk
p=[cap(.70,.42,.05,1.022,edge=.03)]
for i in range(7):
    a=rad(-38+i*30); c,s=math.cos(a),math.sin(a); B=Vector((-s*.165+.01,0,c*.19)); d=Vector((-s,0,c)); h=.15*(.75+.5*math.sin(pi*min(1,(i+.6)/6.5))); p.append(tube([B-d*.03,B+d*h*.5+Vector((-.004,0,0)),B+d*h+Vector((-.045,0,.012))],lambda t:.060*(1-t**1.8*.86),12,10,flat=.62,up=(1,0,0)))
S('mohawk',p,900,.0065,2)
# curly: clusters of soft curls
p=[cap(.58,.10,-.55,1.07,edge=.05)]; import random; random.seed(5)
for ring,(z,n,k,r) in enumerate(((.98,1,1.10,.062),(.86,6,1.10,.060),(.60,10,1.13,.056),(.30,9,1.10,.050),(-.05,7,1.08,.046),(-.36,5,1.05,.042))):
    for i in range(n):
        if ring<=2: a=360*i/n+ring*23
        else: lo=(62,82,104)[ring-3]; a=lo+(360-2*lo)*i/(n-1)
        q=R(a,z,k); rr=r*random.uniform(.92,1.12); p.append(ell(rr,q+Vector((0,0,.008)),u=12,v=8)); 
S('curly',p,1700,.0068,2)
# ponytail
p=[cap(.62,.10,-.55,1.06,edge=.045)]
for a in (0,30,-30,64,-64,100,-100): p.append(lock([R(a,.58 if abs(a)<40 else .18,.99),R(a,.80,1.03),R(180-a*.4,.88,1.045),Vector((-.19,.0,.10))],.030,2.0,up=R(a,.8,1),tip=.8,bulge=.5))
p+=[tube([(-.185,0,.105),(-.262,0,.135),(-.315,0,.06),(-.315,.01,-.07),(-.275,.02,-.20)],lambda t:.030+.046*math.sin(pi*min(1,t*.86+.05))*(1-t*.35)-.018*sm(.85,1,t),14,20,flat=1.15)]
p+=[tube([(-.255,s*.028,.120),(-.318,s*.040,.03),(-.312,s*.042,-.09),(-.262,s*.035,-.23)],lambda t:.036*(1-t**2*.85),10,14) for s in (1,-1)]
S('ponytail',p,1250)
N['tie_pony']=smooth(xf(tor(.036,.015,n=18,k=8),(-.215,0,.121),(0,-68,0)),80)
# afro
p=[ell((.262,.262,.235),(-.028,0,.122),u=32,v=20)]
for i in range(70):
    zz=1-2*(i+.5)/70; aa=i*2.39996; rr=math.sqrt(1-zz*zz); q=Vector((-.028+.262*rr*math.cos(aa),.262*rr*math.sin(aa),.122+.235*zz))
    if q.x>.12 and q.z<.13: continue
    p.append(ell(.052,q,u=10,v=6))
fr=box((.3,.36,.30),(.215,0,-.055),b=.05)   # keep the face clear
o=join(p); r=o.modifiers.new('r','REMESH'); r.mode='VOXEL'; r.voxel_size=.010; bake(o); b=o.modifiers.new('b','BOOLEAN'); b.object=fr; b.operation='DIFFERENCE'; bake(o); D.objects.remove(fr)
S('afro',[o],1300,.0088,5)
# waves: chin-length, wavy
p=[cap(.60,.05,-.60,1.075,edge=.05)]
for s in (1,-1):
    for a,l in ((58,.0),(86,-.02),(114,-.03),(142,-.035),(168,-.04)):
        P=[R(s*a*.55,.95,1.0)]+[R(s*a,z,1.0+k)+Vector((0,0,0)) for z,k in ((.62,.15),(.18,.11),(-.25,.20),(-.62,.13))]; P.append(R(s*a,-.62,1.24)+Vector((0,0,-.055+l))); p.append(lock(P,.058,1.35,up=R(s*a,0,1),tip=.42,k=20))
for a0,a1 in ((30,-14),(18,-36),(40,12)): p.append(lock([R(70,.92,1.0),R(a0+14,.90,1.12),R((a0+a1)/2,.72,1.16),R(a1,.36,1.08)],.05,1.4,up=R(a1,.6,1)))
S('waves',p,1500,.007)
# undercut: shaved sides, long swept-back top
p=[cap(.60,.10,-.45,1.025,edge=.03)]
for i,y in enumerate((-.115,-.07,-.024,.024,.07,.115)): h=.085-abs(y)*.30; p.append(lock([(.165,y*.92,.130),(.185,y,.205+h*.55),(.09,y*1.05,.238+h),(-.06,y,.232+h*.6),(-.185,y*.8,.150)],.046,1.15,up=(0,0,1),tip=.3,k=18,bulge=.3))
S('undercut',p,1100)
save(''+OUT+'hair.glb',N)
