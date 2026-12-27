# The body's analytic surfaces: torso, hips; and `patch`, a raised panel that follows them (outfits).
from bl import *
TOR=[ # z, half width, depth front, depth back, squareness
 (-.44,.236,.176,.170,2.3),(-.36,.226,.168,.164,2.3),(-.30,.203,.148,.146,2.3),(-.20,.193,.138,.134,2.35),(-.08,.203,.146,.136,2.4),(.04,.228,.160,.146,2.45),(.11,.250,.164,.153,2.5),(.165,.276,.157,.152,2.4),(.205,.294,.142,.143,2.2),(.240,.274,.122,.129,2.05),(.275,.196,.102,.115,2),(.296,.122,.086,.098,2),(.306,.092,.078,.088,2)]
def T(a,z,off=0):
    """torso surface point (Blender axes) at angle a (0 = front, + = character's left) and local height z"""
    w,df,db,n=interp(TOR,z); c,s=math.cos(a),math.sin(a); k=(abs(c)**n+abs(s)**n)**(-1/n); d=df if c>=0 else db
    f=1
    if c>0: # soft chest and a flat stomach
        ch=math.exp(-((z-.115)/.085)**2)*(math.exp(-((abs(s)-.42)/.3)**2)*.10-math.exp(-(s/.13)**2)*.03)*c; f=1+ch
    x,y=c*k*d*f,s*k*w
    if off:
        e=1e-3; nx=Vector((c*d and c*k/d,s*k/w,0)); nz=(interp(TOR,z+.004)[0]-interp(TOR,z-.004)[0])/.008; nv=Vector((nx.x,nx.y,0)).normalized(); nv.z=-nz; nv.normalize(); x+=nv.x*off; y+=nv.y*off; z+=nv.z*off*.6
    return Vector((x,y,z))
def patch(A,Bf,z0,z1,off=.014,th=.014,na=16,nz=10,m=None,soft=.012,S=T,z0f=None,z1f=None):
    """raised panel over angles A(z)..B(z), heights z0..z1 (z0f/z1f(a) override the edges); rounded rim that sinks to the skin"""
    fa=A if callable(A) else (lambda z:A); fb=Bf if callable(Bf) else (lambda z:Bf); g=[]
    us=[0,0,.02]+[i/na for i in range(1,na)]+[.98,1,1]; vs=[0,0,.03]+[i/nz for i in range(1,nz)]+[.97,1,1]; nu,nv=len(us),len(vs)
    for j,v in enumerate(vs):
        for i,u in enumerate(us):
            z=lerp(z0,z1,v); a=lerp(fa(z),fb(z),u)
            zz=lerp(z0f(a) if z0f else z0,z1f(a) if z1f else z1,v); 
            if z0f or z1f: a=lerp(fa(zz),fb(zz),u)
            e=min(i,nu-1-i,j,nv-1-j); o=off if e>=2 else (off-th*.35 if e==1 else off-th*1.6)
            g.append(S(a,zz,o))
    F=[(j*nu+i,j*nu+i+1,(j+1)*nu+i+1,(j+1)*nu+i) for j in range(nv-1) for i in range(nu-1)]
    o=mesh(g,F,m,fix=False); 
    # outward = away from the axis
    me=o.data; c=sum((p.normal.dot(Vector((p.center.x,p.center.y,0)))*p.area for p in me.polygons)); 
    if c<0: me.flip_normals()
    for p in me.polygons: p.use_smooth=True
    return o
def ringband(z0,z1,off,th,m=None,na=28,nz=2,S=T,ridge=0):
    """closed band round the torso (hem, belt, sash)"""
    rows=[(z0,off-th*1.6),(z0,off-th*.35),(lerp(z0,z1,.12),off)]+[(lerp(z0,z1,i/nz),off) for i in range(1,nz)]+[(lerp(z0,z1,.88),off),(z1,off-th*.35),(z1,off-th*1.6)]
    V=[];F=[]
    for z,o in rows:
        for i in range(na): V.append(S(2*pi*i/na,z,o+(ridge if i%2 else 0)))
    for j in range(len(rows)-1):
        for i in range(na): F.append((j*na+i,j*na+(i+1)%na,(j+1)*na+(i+1)%na,(j+1)*na+i))
    o=mesh(V,F,m,fix=False)
    for p in o.data.polygons: p.use_smooth=True
    return o
def torso(na=26): 
    zs=[-.262,-.23,-.17,-.08,.0,.06,.115,.16,.19,.215,.236,.256,.275,.290,.299,.306]; o=loft([[T(2*pi*i/na,z) for i in range(na)] for z in zs]); return smooth(o,60)
