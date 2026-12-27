import sys; sys.path.insert(0,''+__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'')
from tor import *
reset(); N={}
def lim(tab,n=16,cap=True,sq=2.0,m=None):
    """limb: [(z, rx, ry, cx, cy)] top to bottom or bottom to top"""
    tab=sorted(tab); R=[]
    for z,rx,ry,cx,cy in tab:
        r=[]
        for i in range(n):
            a=2*pi*i/n; c,s=math.cos(a),math.sin(a); k=(abs(c)**sq+abs(s)**sq)**(-1/sq); r.append((cx+c*k*rx,cy+s*k*ry,z))
        R.append(r)
    return smooth(loft(R,m,cap),70)
def ball_end(z,r,rx=1,ry=1,up=True,cx=0,cy=0,k=(20,45,68,84)):
    s=1 if up else -1; return [(z+s*r*math.sin(rad(a)),r*rx*math.cos(rad(a)),r*ry*math.cos(rad(a)),cx,cy) for a in k]
# ------------------------------------------------------------ trunk
N['torso']=torso()
N['neck']=smooth(lathe([(.098,-.085),(.074,-.05),(.064,-.01),(.063,.05),(.074,.10)],18,sq=(1,1)),70)
def H(a,z):
    w,d,n=interp([(-.120,.075,.040,2),(-.110,.125,.072,2.1),(-.085,.172,.100,2.2),(-.045,.203,.122,2.35),(0,.212,.140,2.4),(.06,.205,.146,2.35),(.13,.194,.137,2.3)],z)
    c,s=math.cos(a),math.sin(a); k=(abs(c)**n+abs(s)**n)**(-1/n); b=1+(.07*math.exp(-((z+.02)/.06)**2)*math.exp(-((abs(s)-.45)/.3)**2) if c<0 else 0); return (c*k*d*b,s*k*w,z)
N['hips']=smooth(loft([[H(2*pi*i/26,z) for i in range(26)] for z in (-.120,-.110,-.085,-.045,0,.05,.13)]),60)
# belt: rounded strap + loops; buckle separate
def BT(a,z,off=0):
    c,s=math.cos(a),math.sin(a); n=2.35; k=(abs(c)**n+abs(s)**n)**(-1/n); return Vector((c*k*(.1405+off),s*k*(.1985+off),z))
belt=[ringband(-.029,.029,.016,.009,na=30,S=BT)]
for a in (35,-35,90,-90,145,-145): p=BT(rad(a),0,.017); belt.append(box((.012,.02,.074),p,(0,0,a),b=.004,seg=1))
N['belt']=smooth(join(belt),50)
fr=prism([(-.05,-.036),(.05,-.036),(.05,.036),(-.05,.036)],.016,b=.0065); 
bk=[xf(fr,rot=(0,0,90)),box((.012,.066,.040),(.0055,0,0),b=.004,seg=1),box((.013,.012,.05),(.011,.018,0),b=.004,seg=1)]
N['buckle']=smooth(join(bk),45)
# ------------------------------------------------------------ head: skull, brow, lids, nose, ears in one skin
hx_,hy_,hz_,hn=.2,.215,.19,2.6
def skull(k=1,off=0,u=40,v=28,f=None):
    V=[];F=[]
    for j in range(v+1):
        ph=pi*j/v-pi/2
        for i in range(u):
            a=2*pi*i/u; x,y,z=math.cos(ph)*math.cos(a),math.cos(ph)*math.sin(a),math.sin(ph); q=(abs(x)**hn+abs(y)**hn+abs(z)**hn)**(-1/hn); x,y,z=x*q,y*q,z*q
            m=f(x,y,z) if f else 1; lo=sm(-.25,-1,z); mz=1-lo*.10; cheek=sm(.1,.7,x)*math.exp(-((z+.28)/.26)**2)*math.exp(-((abs(y)-.7)/.3)**2)
            X=x*hx_*(1-sm(-.1,-.8,x)*sm(-.35,-.9,z)*.12+sm(-.1,-.8,x)*math.exp(-((z-.25)/.45)**2)*.03)+sm(.2,.8,x)*sm(-.6,-.95,z)*.006
            V.append((X*m*k,y*hz_*(mz+cheek*.035)*m*k,z*hy_*m*k))
    for j in range(v):
        for i in range(u): F.append((j*u+i,j*u+(i+1)%u,(j+1)*u+(i+1)%u,(j+1)*u+i))
    return mesh(V,F)
parts=[skull()]
def headX(z,y): return hx_*max(0,1-abs(z/hy_)**hn-abs(y/hz_)**hn)**(1/hn)
parts+=[ell((.030,.027,.023),(.200,0,-.022)),ell((.016,.016,.05),(.190,0,.02),(0,-8,0)),ell((.015,.014,.013),(.196,.020,-.031)),ell((.015,.014,.013),(.196,-.020,-.031))]
for s in (1,-1):
    e=ell((.027,.0455,.058),(0,0,0),u=20,v=14)   # upper eyelid: the top slice of a slightly bigger eye
    bm=bmesh.new(); bm.from_mesh(e.data); r=bmesh.ops.bisect_plane(bm,geom=bm.verts[:]+bm.edges[:]+bm.faces[:],plane_co=(0,0,.024),plane_no=(.42,0,-1),clear_outer=True); bmesh.ops.edgeloop_fill(bm,edges=[x for x in r['geom_cut'] if isinstance(x,bmesh.types.BMEdge)]); bm.to_mesh(e.data); bm.free()
    xf(e,(headX(.045,.082)-.008,s*.082,.045),(0,0,s*18)); parts.append(e)
    ear=[tor(.036,.0125,(0,0,0),(90,0,0),n=20,k=8,sc=(.92,1,1.22)),ell((.032,.009,.043)),ell((.017,.013,.016),(-.002,0,-.043)),ell((.010,.012,.013),(.027,s*.004,-.004))]
    for q in ear: xf(q,(-.018,s*.197,.004),(0,-8,s*-20)); parts.append(q)
N['head']=sculpt(parts,.0052,3,1700)
bw=[]
for s in (1,-1):
    P=[(headX(.112,y)+.004,s*y,z) for y,z in ((.042,.112),(.066,.124),(.092,.127),(.118,.114))]; bw.append(tube(P,lambda t:.0125*(math.sin(pi*(.16+.76*t)))**.6*(1.12-.45*t),8,9,flat=.75))
N['brows']=smooth(join(bw),80)
P=[(headX(-.078-.024*math.cos(t*pi/2)+0,abs(t)*.05)+.0015,t*.052,-.078-.022*math.cos(t*pi/2)) for t in (-1,-.6,-.2,.2,.6,1)]
N['mouth']=smooth(tube(P,lambda t:.0085*(max(0,math.sin(pi*(.08+.84*t))))**.55,8,12,flat=.9),80)
# ------------------------------------------------------------ arms (pivot = shoulder / elbow). Blender -y is outward (side +1)
IN=.018
def arm(d,b,e,top=.0): return [(-.32-e*.98*math.sin(rad(a)),e*math.cos(rad(a)),e*math.cos(rad(a)),0,0) for a in (84,60,30)]+[(-.32,e,e,0,0),(-.25,b*.93,b*.90,.002,.002),(-.17,b,b*.95,.004,.006),(-.10,(b+d)/2,(b+d)/2*.97,.002,.012),(-.060,d,d,0,IN),(-.030,d*.985,d*.99,0,IN+.002),(-.004,d*.89,d*.90,0,IN+.007),(.017,d*.68,d*.72,0,IN+.016),(.029,d*.38,d*.44,0,IN+.026)]
N['armSkin']=lim(arm(.080,.067,.057)); N['armCloth']=lim(arm(.086,.075,.066))
def hem(z,rx,ry,cx=0,cy=0,th=.012,h=.018): # turned-in cuff rows, bottom first
    return [(z+.004,rx-th,ry-th,cx,cy),(z,rx-.004,ry-.004,cx,cy),(z+.004,rx,ry,cx,cy),(z+h,rx+.001,ry+.001,cx,cy),(z+h+.004,rx-.004,ry-.004,cx,cy)]
N['sleeve']=lim(hem(-.185,.0865,.0835,.002,.006)+[(-.13,.0845,.083,.002,.009),(-.075,.088,.087,0,.016),(-.032,.0885,.088,0,IN+.002),(-.003,.081,.081,0,IN+.007),(.020,.063,.066,0,IN+.016),(.034,.036,.041,0,IN+.026)],18)
def fore(e,b,w): return ball_end(0,e,k=(84,60,30))+[(0,e,e,0,0),(-.07,b,b*.94,.004,0),(-.15,b*.92,b*.86,.004,0),(-.25,(b+w)/2,(b+w)/2*.92,.002,0),(-.325,w,w*.92,0,0),(-.345,w*.8,w*.72,0,0)]
N['foreSkin']=lim(fore(.0535,.061,.046)); 
N['foreCloth']=lim(ball_end(0,.0625,k=(84,60,30))+[(0,.0625,.0625,0,0),(-.09,.068,.064,.004,0),(-.20,.064,.060,.002,0),(-.262,.061,.058,0,0),(-.270,.056,.053,0,0),(-.274,.0615,.0585,0,0),(-.318,.061,.058,0,0),(-.326,.056,.053,0,0),(-.322,.044,.041,0,0)],16)
# hand (origin 5 cm above the knuckle line like the old one): palm to the body, thumb forward, relaxed fingers
hp=[ell((.050,.026,.052),(.002,0,-.030)),ell((.040,.024,.030),(0,0,.018)),ell((.024,.023,.034),(.034,.007,-.022),(0,-25,0))]
for i,(x,l,r) in enumerate(((.037,.078,.0172),(.0125,.088,.0180),(-.0125,.084,.0174),(-.0365,.068,.0155))):
    hp.append(tube([(x,0,-.055),(x*1.04,-.002,-.055-l*.45),(x*1.05,.008,-.055-l*.80),(x*1.04,.022,-.055-l*1.0)],lambda t,r=r:r*(1 if t<.8 else math.sqrt(max(.03,1-((t-.8)/.2)**2))),10,12))
hp.append(tube([(.030,.006,-.008),(.058,.012,-.032),(.071,.016,-.062),(.072,.021,-.086)],lambda t:.0185*(1 if t<.75 else math.sqrt(max(.03,1-((t-.75)/.25)**2))),10,12))
N['hand']=sculpt([xf(q,(0,0,.004),(0,0,0),1.16) for q in hp],.005,3,700)
# mitten + boxing glove
mt=[ell((.078,.050,.088),(.0,0,-.062)),ell((.060,.045,.05),(0,0,.0)),ell((.030,.030,.056),(.070,.008,-.036),(0,-32,0))]; N['mitten']=sculpt(mt,.007,5,420)
bx=[ell((.100,.078,.088),(.004,0,-.078)),ell((.088,.066,.055),(.03,-.004,-.118)),ell((.062,.056,.055),(0,0,.0)),ell((.036,.036,.064),(.078,.035,-.055),(0,-18,0))]; N['boxing']=sculpt(bx,.008,4,560)
# ------------------------------------------------------------ legs
N['thigh']=lim(ball_end(0,.0975,1.10,1,k=(20,45,70))+[(0,.111,.0985,0,0),(-.07,.109,.0975,.003,0),(-.17,.096,.090,.005,0),(-.29,.087,.082,.004,0),(-.40,.0795,.0775,0,0)]+[(-.40-.0775*math.sin(rad(a)),.0775*math.cos(rad(a)),.0775*math.cos(rad(a)),0,0) for a in (30,58,82)],18)
N['short']=lim(hem(-.275,.108,.104,.003,0,.014,.02)+[(-.20,.107,.103,.004,0),(-.10,.1115,.103,.003,0),(0,.1135,.1015,0,0)]+ball_end(0,.1005,1.11,1,k=(20,45,70)),18)
N['shinPants']=lim(ball_end(0,.0745,k=(82,58,30))+[(0,.0745,.0745,0,0),(-.09,.0795,.076,-.004,0),(-.17,.079,.074,-.004,0),(-.26,.0775,.074,-.001,0),(-.335,.0855,.0815,.002,0),(-.346,.086,.082,.002,0),(-.351,.081,.077,.002,0),(-.340,.064,.060,.002,0)],16)
N['shinSkin']=lim(ball_end(0,.0735,k=(82,58,30))+[(0,.0735,.0735,0,0),(-.045,.0725,.0695,-.002,0),(-.11,.076,.071,-.013,0),(-.19,.066,.061,-.009,0),(-.28,.049,.047,-.002,0),(-.36,.047,.045,0,0)],16)
# ------------------------------------------------------------ shoes (knee space, floor side at -.453)
def sole(z0,z1,L0,L1,w,off=0,heel=1):
    n=30; R=[]
    def out(k,z):
        r=[]
        for i in range(n):
            a=2*pi*i/n; c,s=math.cos(a),math.sin(a); x=(L0+L1)/2+(L1-L0)/2*(abs(c)**.86)*(1 if c>0 else -1); t=(x-L0)/(L1-L0); ww=w*(.80+.24*sm(.35,.78,t)-.0*t); y=ww*(abs(s)**.80)*(1 if s>0 else -1); r.append(((x-.055)*k+.055,y*k,z+(max(0,t-.72)**2*.22 if z<(z0+z1)/2 else max(0,t-.72)**2*.10)))
        return r
    return [out(.93,z0),out(.985,z0+.006),out(1,z0+.014),out(1,z1-.008),out(.97,z1)]
N['sole']=smooth(loft(sole(-.453,-.408,-.092,.196,.098)),50)
up=[ell((.090,.078,.070),(-.010,0,-.368)),ell((.108,.082,.052),(.088,0,-.392)),ell((.062,.080,.044),(.140,0,-.398)),cyl(.074,.08,(0,0,-.335),n=20,b=.02),ell((.080,.040,.040),(.055,0,-.352),(0,24,0))]
fl=lambda c: c.z<-.417
N['sneaker']=sculpt(up,.0068,4,620,cut=fl)
lc=[tor(.0635,.015,(-.002,0,-.309),(0,0,0),n=18,k=6,sc=(1.03,.98,1))]
N['sneakerCollar']=smooth(join(lc),80)
tr=[]
for i,(x,z,w) in enumerate(((.063,-.3185,.036),(.087,-.3315,.040),(.110,-.3445,.042))): tr.append(tube([(x-.004,-w,z-.012),(x,-w*.5,z+.0015),(x+.001,0,z+.004),(x,w*.5,z+.0015),(x-.004,w,z-.012)],.0068,6,8))
tr.append(sculpt([ell((.055,.083,.022),(.152,0,-.411))],.006,2,130)); 
tr.append(box((.018,.040,.050),(-.090,0,-.352),(0,-6,0),b=.007,seg=1))
N['sneakerTrim']=smooth(join(tr),60)
bt=[ell((.088,.080,.066),(-.006,0,-.378)),ell((.105,.084,.060),(.085,0,-.388)),ell((.070,.084,.054),(.132,0,-.392)),cyl(.086,.19,(-.002,0,-.300),n=22,b=.03,r2=.090),ell((.075,.05,.05),(.045,0,-.345),(0,30,0))]
N['boot']=sculpt(bt,.0072,4,640,cut=fl)
bb=[tor(.088,.017,(-.002,0,-.207),n=22,k=8)]
for i in range(4): x,z=((.090,-.248),(.094,-.283),(.106,-.316),(.128,-.337))[i]; bb.append(tube([(x-.022,-.045,z-.004),(x-.002,-.02,z+.003),(x-.002,.02,z+.003),(x-.022,.045,z-.004)],.0085,6,6))
bb.append(sculpt([ell((.050,.088,.030),(.158,0,-.402))],.006,2,130)); bb.append(box((.02,.05,.10),(-.092,0,-.33),b=.008,seg=1))
N['bootTrim']=smooth(join(bb),60)
# plated sabaton: overlapping lames
pl=[]
for i,(x,z,rx,rz,w) in enumerate(((.02,-.352,.075,.060,.089),(.066,-.368,.070,.052,.093),(.110,-.384,.064,.046,.095),(.152,-.397,.064,.036,.090))): pl.append(ell((rx,w,rz),(x,0,z),(0,12,0),u=18,v=10))
pl.append(ell((.050,.05,.024),(.200,0,-.402),(0,6,0))); pl.append(cyl(.098,.13,(-.004,0,-.270),n=18,b=.012,r2=.088)); pl.append(ell((.07,.082,.05),(-.03,0,-.385)))
N['plated']=smooth(join(pl),45)
if __name__=='__main__':
    for k,o in N.items():
        if k in ('belt','buckle','brows','mouth','sneakerTrim','bootTrim','plated'): deci(o,.55 if k!='plated' else .45); smooth(o,50)
        if not o.get('sculpt'): 
            for p in o.data.polygons: p.use_smooth=True
    save(''+OUT+'body.glb',N)
