import sys; sys.path.insert(0,''+__import__('os').path.dirname(__import__('os').path.abspath(__file__))+'')
from tor import *
reset(); N={}
def J(name,parts,ang=55): 
    o=join(parts); n=ntris(o)
    if n>150: deci(o,.52 if n>900 else .62)
    N[name]=smooth(o,ang); return o
def skirt(z0,z1,w0,d0,w1,d1,fold=.012,nf=12,na=48,nz=5,cx=0,cx1=0,th=.014,gap=0,sq=2.2):
    """open cloth cone from the waist (z1) to the hem (z0) with soft folds and a rounded hem; inside faces included at the hem only"""
    V=[];F=[]; rows=[]
    for j in range(nz+1): t=j/nz; rows.append((lerp(z1,z0,t),t,0))
    rows+= [(z0-.006,1,-.004),(z0-.004,1,-th),(z0+.05,.92,-th)]
    for z,t,o in rows:
        e=t**1.25; w=lerp(w0,w1,e)+o; d=lerp(d0,d1,e)+o; c0=lerp(cx,cx1,e)
        for i in range(na):
            a=2*pi*i/na; c,s=math.cos(a),math.sin(a); k=(abs(c)**sq+abs(s)**sq)**(-1/sq); f=1+fold*t*math.cos(nf*a)/.25; V.append((c0+c*k*d*f,s*k*w*f,z))
    for j in range(len(rows)-1):
        for i in range(na): F.append((j*na+i,(j+1)*na+i,(j+1)*na+(i+1)%na,j*na+(i+1)%na))
    o=mesh(V,F,fix=False)
    for p in o.data.polygons: p.use_smooth=True
    return o
# neckline rib for tees
def necktube(z,k,r,n=22,tilt=.10):
    P=[]; V=[];F=[]
    for i in range(n):
        a=2*pi*i/n; w,df,db,q=interp(TOR,z); d=df if math.cos(a)>0 else db; P.append(Vector((math.cos(a)*d*k,math.sin(a)*w*k,z-math.cos(a)*tilt*.1)))
    m=7
    for i,p in enumerate(P):
        o=Vector((p.x,p.y,0)).normalized()
        for j in range(m): b=2*pi*j/m; V.append(p+o*math.cos(b)*r+Vector((0,0,1))*math.sin(b)*r*1.15)
    for i in range(n):
        for j in range(m): F.append((i*m+j,((i+1)%n)*m+j,((i+1)%n)*m+(j+1)%m,i*m+(j+1)%m))
    return mesh(V,F)
J('collar',[necktube(.293,1.0,.0125)])
# ------------------------------------------------------------ jacket: open front, stand collar, ribbed hem, zip
def edge(z): return rad(20+10*sm(.0,.25,z))
sh=patch(edge,lambda z:2*pi-edge(z),-.385,.278,.017,.016,na=40,nz=9)
def band(A,B,z0,z1,off,th,**k): return patch(A,B,z0,z1,off,th,**k)
hemb=patch(rad(22),2*pi-rad(22),-.425,-.36,.024,.016,na=44,nz=2)
def collar(z0,h,a0,lean,th=.013,n=26,k=1.0,drop=.02):
    V=[];F=[]
    rows=[(0,-th),(0,0),(.55,.004),(.96,.0),(1,-th*.5),(.96,-th),(.4,-th)]
    for t,o in rows:
        for i in range(n+1):
            a=lerp(a0,2*pi-a0,i/n); w,df,db,q=interp(TOR,z0); d=df if math.cos(a)>0 else db; f=.5+.5*math.cos(a); l=lean*t; V.append((math.cos(a)*(d*k+l+o),math.sin(a)*(w*k+l+o),z0+h*t*(1-.25*f)-f*drop))
    m=n+1
    for j in range(len(rows)-1):
        for i in range(n): F.append((j*m+i,j*m+i+1,(j+1)*m+i+1,(j+1)*m+i))
    o=mesh(V,F); 
    return o
pk=[patch(s*rad(38)-rad(13),s*rad(38)+rad(13),-.27,-.255,.026,.012,na=6,nz=1) for s in (1,-1)]
J('jacket_a',[sh,hemb,collar(.262,.085,rad(38),.020,k=1.05)]+pk)
zp=[]
for s in (1,-1): zp.append(patch(lambda z,s=s:s*edge(z)-rad(1.6),lambda z,s=s:s*edge(z)+rad(1.6),-.40,.255,.0225,.010,na=2,nz=9))
J('jacket_c',zp)
# ------------------------------------------------------------ suit: buttoned jacket, notched lapels, shirt + tie, pocket square
B0=-.10
def op(z): return rad(1.2+31*sm(B0-.02,.27,z)**.8) if z>B0 else rad(1.2+5*sm(B0,-.42,z))
J('suit_a',[patch(op,lambda z:2*pi-op(z),-.430,.280,.017,.016,na=42,nz=13)]+[patch(s*rad(47)-rad(15),s*rad(47)+rad(15),-.255,-.215,.026,.012,na=5,nz=1) for s in (1,-1)])
lp=[]
for s in (1,-1):
    for z0,z1,wd,oo in ((B0+.005,.165,lambda z:rad(3+18*sm(B0,.15,z)),.0275),(.150,.272,lambda z:rad(13+7*sm(.15,.27,z)),.0245)):
        f0=lambda z,s=s:s*(op(z)-rad(1)); f1=lambda z,s=s,wd=wd:s*(op(z)+wd(z)); lp.append(patch(f0 if s>0 else f1,f1 if s>0 else f0,z0,z1,oo,.012,na=4,nz=9))
J('suit_b',lp+[collar(.272,.05,rad(52),.022,k=1.07,drop=.01)]+[lathe([(.0,-.004),(.011,-.004),(.012,.002),(.008,.006),(0,.005)],10,T(0,z,.020),(0,90,0)) for z in (B0-.015,B0-.075)])
def tieS(a,z,off=0): return T(a,z,off)
ty=[(.225,.017),(.15,.021),(.05,.029),(-.05,.037),(-.085,.038),(-.125,.004)]
rows=[]
for z,w in ty:
    p=T(0,z,.016); rows.append([p+Vector((0,-w,0)),p+Vector((.010,-w*.45,0)),p+Vector((.013,0,0)),p+Vector((.010,w*.45,0)),p+Vector((0,w,0)),p+Vector((-.012,0,0))])
kn=T(0,.246,.018); J('suit_c',[loft(rows),bev(mesh([kn+Vector(v) for v in ((-.01,-.026,.022),(.018,-.020,.022),(.018,.020,.022),(-.01,.026,.022),(-.01,-.014,-.024),(.014,-.012,-.024),(.014,.012,-.024),(-.01,.014,-.024))],[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]),.006,2)],50)
q=T(rad(50),.125,.022); sq=[box((.010,.050,.034),q+Vector((0,0,-.002)),(0,0,50),b=.004,seg=1),box((.010,.026,.026),q+Vector((0,0,.016)),(45,0,50),b=.004,seg=1)]
fl=[]
for s in (1,-1): fl.append(bev(mesh([T(rad(s*3),.272,.014),T(rad(s*42),.292,.010),T(rad(s*40),.255,.022),T(rad(s*15),.222,.026)]+[T(rad(s*3),.272,.004),T(rad(s*42),.292,.0),T(rad(s*40),.255,.010),T(rad(s*15),.222,.012)],[(0,1,2,3),(7,6,5,4),(0,4,5,1),(1,5,6,2),(2,6,7,3),(3,7,4,0)]),.003,1))
J('suit_d',sq+fl+[collar(.270,.045,rad(14),.004,k=.92,drop=.012)],50)
# ------------------------------------------------------------ hoodie
hood=sculpt([tube([(.075,.135,.235),(-.03,.158,.275),(-.130,.125,.262),(-.170,0,.235),(-.130,-.125,.262),(-.03,-.158,.275),(.075,-.135,.235)],lambda t:.040+.016*math.sin(pi*t),12,26,up=(0,0,1)),ell((.075,.115,.070),(-.150,0,.195),(0,18,0))],.0075,5,560)
def pz1(a): return -.10-.075*sm(rad(17),rad(33),abs(a))
pock=patch(rad(-36),rad(36),-.285,-.10,.030,.020,na=16,nz=5,z1f=pz1)
J('hoodie_a',[hood,ringband(-.43,-.355,.022,.016,na=40),patch(0,2*pi,-.405,-.22,.012,.012,na=40,nz=3),pock],60)
cd=[]
for s in (1,-1):
    pts=[T(rad(s*17),.262,.018),T(rad(s*17),.19,.012),T(rad(s*16),.10,.012),T(rad(s*17),.045,.013)]; cd.append(tube(pts,.0072,7,10,up=(1,0,0))); cd.append(cyl(.0098,.034,pts[-1],(0,0,0),n=8,b=.003,seg=1))
J('hoodie_c',cd)
# ------------------------------------------------------------ armour: breast + back plate, gorget, layered pauldrons, tassets
def AB(a,z,off=0): p=T(a,z,off); k=math.exp(-((z-.08)/.13)**2)*max(0,math.cos(a))**2; p.x+=.030*k*(1-.35*abs(math.sin(a))); return p
ar=[patch(rad(-86),rad(86),-.20,.268,.030,.022,na=22,nz=9,S=AB),patch(rad(94),rad(266),-.20,.272,.028,.022,na=18,nz=8),collar(.272,.052,rad(8),.012,th=.016,k=1.10,drop=.004)]
for s in (1,-1):
    for i,(k,z,y) in enumerate(((1.0,.245,.318),(.94,.202,.338))): 
        o=lathe([(.124*k,-.004),(.130*k,.004),(.122*k,.040),(.088*k,.078),(.045*k,.096),(0,.102)],18); ar.append(xf(o,(0,s*y,z-.012),(s*-26,0,0),(1.02,.94,1)))
for i,(z0,z1,o) in enumerate(((-.285,-.20,.020),(-.37,-.275,.030))): ar.append(ringband(z0,z1,o,.018,na=32))
J('armour_a',ar,50)
def rib(A,B,n=14,w=.011,S=AB,off=.032): return tube([S(lerp(A[0],B[0],i/n),lerp(A[1],B[1],i/n),off) for i in range(n+1)],w,6,n)
br=[]
for s in (1,-1):
    br.append(tor(.1265,.0115,(0,s*.318,.232),(s*-26,0,0),n=26,k=7,sc=(1.02,.94,1))); br.append(rib((rad(0),-.02),(rad(s*64),.17))); 
br.append(xf(prism([(0,.060),(.034,.026),(.034,-.018),(0,-.058),(-.034,-.018),(-.034,.026)],.022,b=.006),AB(0,.105,.036),(0,-6,90)))
br+=[ringband(-.212,-.186,.036,.014,na=32),box((.026,.10,.066),T(0,-.200,.040),b=.010)]
J('armour_b',br,50)
# ------------------------------------------------------------ tactical vest: plate carrier, straps, pouches
v=[patch(rad(-58),rad(58),-.19,.205,.036,.030,na=16,nz=7),patch(rad(122),rad(238),-.19,.215,.036,.030,na=16,nz=7),ringband(-.155,-.045,.022,.018,na=36)]
J('vest_a',v,55)
pt=[]
for a in (-38,0,38): p=T(rad(a),-.115,.052); pt.append(box((.040,.092,.108),p,(0,0,a),b=.010)); p2=T(rad(a),-.068,.060); pt.append(box((.046,.098,.030),p2,(0,0,a),b=.009))
p=T(rad(34),.105,.044); pt.append(box((.030,.075,.066),p,(0,0,34),b=.009))
J('vest_c',pt,55)
st=[]
for s in (1,-1): st.append(tube([T(rad(s*42),.17,.040),T(rad(s*52),.245,.034),(0,s*.178,.305),T(rad(s*132),.245,.034),T(rad(s*140),.17,.040)],.0125,8,18,flat=2.5,up=(0,0,1)))
for z in (.15,.105): st.append(patch(rad(-52),rad(8),z-.012,z+.012,.044,.012,na=8,nz=1))
J('vest_b',st,55)
# ------------------------------------------------------------ robe, poncho, jersey, kimono
J('robe_a',[skirt(-.615,-.07,.212,.152,.330,.262,fold=.010,nf=11),patch(0,2*pi,-.12,.275,.012,.012,na=36,nz=7),collar(.262,.062,rad(16),.026,k=1.05)],60)
rb=[ringband(-.150,-.075,.028,.018,na=36)]
for s in (1,-1):
    rb.append(patch(lambda z,s=s:s*rad(17)-rad(8),lambda z,s=s:s*rad(17)+rad(8),-.09,.262,.024,.014,na=4,nz=8))
    for x,y,l in ((.0,.030,.34),):
        P=[Vector((.196,s*.036,-.12)),Vector((.232,s*.044,-.26)),Vector((.262,s*.052,-.44))]; rb.append(tube(P,.010,6,8,flat=2.6,up=(1,0,0)))
rb.append(ell((.028,.036,.034),(.190,0,-.112),u=14,v=8)); J('robe_b',rb,60)
def PN(a,z): # poncho: diamond drape, long front and back
    t=clamp((.285-z)/.42); c,s=math.cos(a),math.sin(a); return t
def poncho(off=0,rows=None,na=40):
    V=[];F=[]; rows=rows or [(0,0),(.12,0),(.28,0),(.45,0),(.65,0),(.85,0),(1,0),(1.01,-.008),(.93,-.016)]
    for t,o in rows:
        for i in range(na):
            a=2*pi*i/na; c,s=math.cos(a),math.sin(a); w=lerp(.105,.415,min(1,t)**.62)+o+off; d=lerp(.090,.285,min(1,t)**.80)+o+off; ln=.20+.17*abs(c)**1.6; f=1+.018*t*math.cos(10*a); V.append((c*d*f,s*w*f,.300-ln*t**(1.15 if abs(c)>.5 else 1.35)+ (.012*math.exp(-((t-.45)/.25)**2)*abs(s))))
    for j in range(len(rows)-1):
        for i in range(na): F.append((j*na+i,(j+1)*na+i,(j+1)*na+(i+1)%na,j*na+(i+1)%na))
    o=mesh(V,F,fix=False)
    for p in o.data.polygons: p.use_smooth=True
    return o
J('poncho_a',[poncho(),collar(.268,.060,rad(20),.020,k=1.04)],70)
J('poncho_b',[poncho(.0055,[(.60,-.012),(.61,-.002),(.63,0),(.70,0),(.72,-.002),(.73,-.012)]),poncho(.0055,[(.86,-.012),(.87,-.002),(.885,0),(.97,0),(.985,-.002),(.995,-.012)])],70)
jb=[necktube(.293,1.0,.015),]
for s in (1,-1): jb.append(patch(rad(s*90)-rad(17),rad(s*90)+rad(17),-.28,.14,.008,.010,na=6,nz=7))
# chest number 1 on a shield
jb.append(patch(rad(-31),rad(31),-.02,.185,.009,.010,na=10,nz=6,z0f=lambda a:-.055+.085*(abs(a)/rad(31))**1.4))
J('jersey_b',jb,60)
J('jersey_c',[box((.012,.026,.110),T(0,.085,.012),(0,4,0),b=.004,seg=1),box((.012,.070,.024),T(0,.028,.012),(0,4,0),b=.004,seg=1),box((.012,.034,.022),T(rad(-5),.125,.012)+Vector((0,-.004,0)),(38,4,0),b=.004,seg=1)],50)
kb=[]
for s,o in ((1,.021),(-1,.030)):   # crossed collar: the left side over the right
    f=lambda z,s=s:s*rad(lerp(-13,37,sm(-.10,.27,z))); kb.append(patch(lambda z,f=f:f(z)-rad(9),lambda z,f=f:f(z)+rad(9),-.10,.272,o,.013,na=4,nz=9))
kb+=[ringband(-.215,-.085,.030,.022,na=36),collar(.268,.040,rad(48),.012,k=1.06,drop=.006)]
bw=[ell((.040,.085,.075),(-.215,s*.075,-.125),(0,0,0),u=16,v=10) for s in (1,-1)]
J('kimono_b',kb+bw,60)
J('kimono_a',[skirt(-.60,-.17,.215,.155,.262,.205,fold=.004,nf=6,na=40),box((.060,.050,.080),(-.232,0,-.125),b=.014),tube([(-.225,.02,-.17),(-.250,.05,-.27),(-.262,.055,-.38)],.012,6,8,flat=2.6,up=(-1,0,0)),tube([(-.225,-.02,-.17),(-.248,-.045,-.25),(-.262,-.055,-.33)],.012,6,8,flat=2.6,up=(-1,0,0))],60)
# ------------------------------------------------------------ legs (hip pivot at .88: hips node is AV.hip-local)
def kilt(z0=-.300,z1=.105,na=72):
    V=[];F=[]; rows=[(0,0),(.12,0),(.3,0),(.55,0),(.8,0),(1,0),(1.012,-.004),(1.0,-.014),(.9,-.014)]
    for t,o in rows:
        e=t**1.2; w=lerp(.215,.312,e)+o; d=lerp(.158,.245,e)+o
        for i in range(na):
            a=2*pi*i/na; c,s=math.cos(a),math.sin(a); fr=sm(.70,.90,c); pl=(1-fr)*((i%4)/4)*.024*min(1,t*2.5); V.append((c*(d-pl),s*(w-pl),z1+(z0-z1)*t))
    for j in range(len(rows)-1):
        for i in range(na): F.append((j*na+i,(j+1)*na+i,(j+1)*na+(i+1)%na,j*na+(i+1)%na))
    return mesh(V,F,fix=False)
o=kilt(); N['kilt_a']=smooth(o,24)
def KS(a,z,off=0): t=clamp((.105-z)/.405); e=t**1.2; return Vector((math.cos(a)*(lerp(.158,.245,e)+off),math.sin(a)*(lerp(.215,.312,e)+off),z))
J('kilt_b',[ringband(-.268,-.240,.007,.008,na=40,S=KS),ringband(-.225,-.212,.007,.008,na=40,S=KS),ringband(.055,.100,.010,.010,na=36,S=KS)],60)
sp=[xf(lathe([(0,-.058),(.030,-.054),(.046,-.030),(.047,.010),(.040,.034),(0,.040)],16,sq=(.55,1)),KS(0,-.085,.020),(0,14,0))]; sp+=[tube([KS(rad(s*52),.055,.012),KS(rad(s*30),-.0,.014),KS(rad(s*9),-.048,.022)],.007,6,8) for s in (1,-1)]; sp+=[cyl(.007,.05,KS(rad(a),-.155,.030),n=8,b=.002,seg=1) for a in (-3.5,0,3.5)]
J('kilt_c',sp,60)
YO=-1  # +z game side is -y here
J('cargo',[box((.120,.036,.130),(.004,YO*.108,-.225),(YO*3,0,0),b=.013),box((.130,.046,.036),(.004,YO*.111,-.160),(YO*3,0,0),b=.010),lathe([(0,-.004),(.009,-.004),(.009,.003),(0,.005)],8,(.004,YO*.136,-.168),(90*-YO,0,0)),box((.012,.008,.11),(.004,YO*.128,-.232),(YO*3,0,0),b=.003,seg=1)],50)
def LS(tab):
    def S(a,z,off=0): rx,ry,cx=interp(tab,z); return Vector((cx+math.cos(a)*(rx+off),math.sin(a)*(ry+off),z))
    return S
TH=LS([(-.42,.0795,.0775,0),(-.29,.087,.082,.004),(-.17,.096,.090,.005),(-.07,.109,.0975,.003),(.0,.111,.0985,0)]); SH=LS([(-.346,.086,.082,.002),(-.335,.0855,.0815,.002),(-.26,.0775,.074,-.001),(-.17,.079,.074,-.004),(-.08,.0805,.077,-.004),(0,.0785,.0785,0)])
J('jogThigh',[patch(rad(-90)-rad(9),rad(-90)+rad(9),-.375,-.035,.0105,.011,na=3,nz=8,S=TH)],60)
J('jogShin',[patch(rad(-90)-rad(10),rad(-90)+rad(10),-.285,-.045,.0105,.011,na=3,nz=6,S=SH),ringband(-.341,-.300,.008,.012,na=20,S=SH)],60)
def GS(a,z,off=0): p=SH(a,z,off); p.x+=.010*math.cos(a)*max(0,math.cos(a))*(1+math.exp(-((z+.12)/.08)**2)); return p
J('greave',[patch(rad(-100),rad(100),-.315,-.065,.018,.016,na=16,nz=6,S=GS),ell((.052,.078,.066),(.048,0,-.005),(0,-6,0),u=18,v=12),tube([GS(0,z,.021) for z in (-.30,-.2,-.09)],.009,6,8)],50)
J('greaveStrap',[ringband(z-.012,z+.012,.012,.012,na=20,S=SH) for z in (-.115,-.255)],60)
N['platedRune']=smooth(join([box((.050,.060,.012),(.125,0,-.340),(0,18,0),b=.004,seg=1),tor(.0935,.008,(-.004,0,-.222),n=20,k=6)]),50)
# ------------------------------------------------------------ hands (hand space: thumb +x, back of the hand -y (outward), fingers down)
J('gloveCuff',[lathe([(.043,-.002),(.056,.004),(.0645,.028),(.070,.066),(.068,.072),(.060,.070)],18,(0,0,.012))],60)
J('gloveTrim',[tor(.0695,.0072,(0,0,.076),n=20,k=6),box((.070,.016,.026),(.004,-.026,-.052),(8,0,0),b=.007),box((.050,.012,.020),(0,-.060,.044),(0,0,0),b=.005,seg=1)],60)
J('gauntlet',[lathe([(.046,-.006),(.062,.006),(.074,.045),(.092,.094),(.090,.101),(.078,.096)],18,(0,0,.006)),box((.098,.030,.062),(.002,-.017,-.032),(6,0,0),b=.013)]+[box((.096,.026,.020),(.002,-.020,-.066-.021*i),(4-10*i,0,0),b=.008) for i in range(3)],50)
J('gauntletTrim',[tor(.0905,.0075,(0,0,.102),n=22,k=6),tor(.0525,.0085,(0,0,.008),n=20,k=6)]+[ell(.0088,(x,-.034,-.044),u=8,v=6) for x in (-.034,-.011,.012,.035)],60)
J('powerCore',[cyl(.030,.020,(.002,-.034,-.030),(90,0,0),n=18,b=.005)]+[cyl(.011,.052,(s*.052,-.050,.062),(0,s*14,0),n=10,b=.004) for s in (1,-1)],50)
J('powerGlow',[cyl(.019,.012,(.002,-.0445,-.030),(90,0,0),n=16,b=.003),tor(.0845,.0058,(0,0,.078),n=22,k=6)],60)
J('robotPlate',[box((.084,.026,.070),(.002,-.018,-.028),(6,0,0),b=.007),lathe([(.044,0),(.058,.004),(.060,.046),(.050,.05)],16,(0,0,.010))]+[cyl(.0205,.013,(x,-.004,-.092-.004*abs(i-1)),n=12,b=.003,seg=1) for i,x in enumerate((.0385,.0128,-.0128,-.0375))],45)
J('robotGlow',[box((.052,.008,.012),(.002,-.0315,-.030),(6,0,0),b=.003,seg=1),tor(.0598,.0052,(0,0,.036),n=20,k=6)]+[ell(.0062,(x,-.026,-.058),u=8,v=6) for x in (-.026,.002,.030)],60)
fx=((.0385,-.132),(.0131,-.142),(-.0130,-.138),(-.038,-.122))
J('claws',[tube([(x,.016,z+.012),(x,.004,z-.030),(x*1.03,.030,z-.070)],lambda t:.0125*(1-t**1.3*.93),8,8) for x,z in fx],70)
J('ring',[tor(.0188,.0050,(-.0129,.000,-.083),(4,0,0),n=18,k=8)],80); J('ringGem',[bev(lathe([(0,-.004),(.0085,0),(.0095,.004),(.006,.009),(0,.009)],8,(-.0129,-.0215,-.083),(90,0,0)),.0008,1)],30)
J('watchBand',[lathe([(.040,-.014),(.0505,-.016),(.052,-.012),(.052,.012),(.0505,.016),(.040,.014)],20,(0,0,.050))],50); J('watchFace',[box((.044,.014,.044),(0,-.054,.050),b=.006)],50)
o=sculpt([ell((.0545,.0305,.055),(.002,0,-.031)),ell((.0445,.0285,.032),(0,0,.018))]+[tube([(x,0,-.050),(x*1.04,-.002,-.055-l*.42)],r+.0045,10,4) for x,l,r in ((.037,.078,.0172),(.0125,.088,.0180),(-.0125,.084,.0174),(-.0365,.068,.0155))]+[tube([(.030,.006,-.008),(.052,.011,-.026),(.060,.013,-.036)],.0232,10,6)],.005,3,460); N['fingerless']=o
J('mitCuff',[tor(.0565,.022,(0,0,.050),n=22,k=9),tor(.0585,.018,(0,0,.082),n=22,k=8)],80)
J('boxCuff',[lathe([(.050,-.006),(.064,0),(.070,.012),(.074,.074),(.068,.082),(.05,.078)],20,(0,0,.018)),box((.016,.060,.034),(.066,0,.060),b=.006)],55)
tops={k:o for k,o in N.items() if k.split('_')[0] in ('jacket','suit','hoodie','armour','vest','robe','poncho','jersey')}
for k in ('ring','ringGem','watchBand','watchFace','gloveCuff','gloveTrim','gauntlet','gauntletTrim','powerCore','powerGlow','robotPlate','robotGlow','claws','fingerless'): xf(N[k],(0,0,.004),(0,0,0),1.16)
save(''+OUT+'tops.glb',tops); save(''+OUT+'extras.glb',{k:o for k,o in N.items() if k not in tops})
