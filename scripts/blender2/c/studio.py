# Studio props of the mine camp: ore-*, pickaxe, shovel, timber-support, anvil. Fitted to the size of the files they replace.
from lib2 import *
from tools import t1
import sys
OUT=os.environ.get('OUT','/home/claude/model-c/work/out')+'/studio'; os.makedirs(OUT,exist_ok=True)
DS,ST,ED='m#4c5665','m#8391a3','m#dbe2ea'; W,W2,W3='#a5682f','#74451f','#c98c4e'
BB={'ore':((-.416,0,-.319),(.418,.425,.323)),'pickaxe':((-.42,.02,-.0425),(.42,.95,.0425)),'shovel':((-.15,0,-.03),(.15,1.2,.03)),'timber-support':((-1.28,0,-.19),(1.28,2.99,.19)),'anvil':((-.61,0,-.29),(.415,.944,.29))}
def ore(mc,ml,acc=None):
    S=['#7d8089','#696c75','#8c8f98','#5d6069']
    for i,(x,y,z,r,sx) in enumerate(((-.08,.05,.13,.27,1.15),(.2,-.08,.09,.2,1.1),(.02,-.2,.05,.14,1.3),(-.3,-.08,.05,.13,1),(.3,.14,.06,.13,1),(-.12,.22,.07,.15,1))): ico(S[i%4],r,(x,y,z),(i*47,i*31,i*19),sub=2 if i<2 else 1,jit=0.09 if i<2 else .14,seed=i+4,sc=(sx,1,.85))
    R=random.Random(3)
    for i,(x,y,z,r) in enumerate(((-.1,-.12,.3,.115),(.04,-.03,.34,.09),(-.22,-.02,.27,.085),(.24,-.17,.21,.09),(-.02,-.24,.16,.075),(.2,.08,.24,.075),(-.3,-.17,.1,.06),(-.06,.18,.29,.08),(.11,-.26,.08,.05),(.36,.02,.12,.06),(-.33,.09,.14,.055))): ico((mc,ml,mc,acc or ml)[i%4],r,(x,y,z),(i*67,i*41,i*23),sub=1,jit=.16,seed=i+20)
def oregold(): ore('m#f0b62e','m#ffd65c')
def oreiron(): ore('m#b9846a','m#d9b3a0')
def oresilver(): ore('m#cfdbe8','m#f1f6fb')
def orecopper(): ore('m#d0713a','m#ef9a62','#4fae93')
def pickaxe():
    t1(); xf(0,TRS((0,0,0.37),(0,0,90)))
def shovel():
    lathe(W,[(.021,.34),(.019,.6),(.018,1.0),(.021,1.09)],12); lathe('#40271a',[(.0215,.72),(.0245,.75),(.0245,.93),(.0215,.96)],12)
    tube(DS,[(0,0,1.06),(-.03,0,1.1),(-.058,0,1.14),(-.062,0,1.18)],.011,8); tube(DS,[(0,0,1.06),(.03,0,1.1),(.058,0,1.14),(.062,0,1.18)],.011,8); cx(W2,.017,.15,(0,0,1.18),n=12); lathe(DS,[(.021,1.03),(.026,1.04),(.024,1.08)],12)
    lathe(DS,[(.03,.26),(.029,.33),(.0245,.44)],12); 
    # dished blade
    P=[(0,0),(.07,.045),(.125,.12),(.148,.22),(.15,.3),(.13,.325),(.03,.33)]; xs=[-1,-.5,0,.5,1]
    rows=[(0.0,.012),(.04,.07),(.1,.118),(.18,.142),(.27,.15),(.322,.135)]
    for m,a,b in ((ED,0,2),(ST,1,6)):
        V=[];F=[];n=5;K=rows[a:b]
        for s in (0,1):
            for z,w in K:
                for x in xs: V.append((x*w,-.028+.05*x*x+(.007 if s else 0)+(0 if a else -.0012+.0024*s),z))
        k=len(K)
        for i in range(k-1):
            for j in range(4): o=i*5+j; F+=[(o,o+1,o+6,o+5),(k*5+o,k*5+o+5,k*5+o+6,k*5+o+1)]
        ring_=[i for i in range(5)]+[i*5+4 for i in range(1,k)]+[(k-1)*5+j for j in (3,2,1,0)]+[i*5 for i in range(k-2,0,-1)]
        for i in range(len(ring_)): p,q=ring_[i],ring_[(i+1)%len(ring_)]; F.append((q,p,k*5+p,k*5+q))
        frompy(m,V,F)
    extr(DS,[(-.02,.12),(.02,.12),(.03,.3),(-.03,.3)],.014,(0,-.03,0),bev=.004)
def timber():
    for s in (-1,1):
        box(W,(.26,.28,2.72),(s*1.06,0,1.42),bev=.035); box('#77736b',(.42,.38,.14),(s*1.06,0,.07),bev=.04)
        for z in (.35,2.35): box(DS,(.285,.305,.07),(s*1.06,0,z),bev=.012); bolts('m#aab4c2',.018,[(s*1.06+d,-.156,z) for d in (-.07,.07)],.014,'y')
        n0=len(PARTS); box(W3,(.16,.2,.86),(0,0,0),bev=.025); xf(n0,TRS((s*.74,0,2.45),(0,-s*42,0)))
        n0=len(PARTS); box(DS,(.18,.225,.09),(0,0,-.3),bev=.012); xf(n0,TRS((s*.74,0,2.45),(0,-s*42,0)))
        box(DS,(.09,.325,.27),(s*.96,0,2.83),bev=.012); bolts('m#aab4c2',.02,[(s*.96,-.168,2.77),(s*.96,-.168,2.89)],.016,'y')
        box(W2,(.012,.284,.5),(s*1.06+.04,0,1.3),bev=0); box(W2,(.012,.284,.34),(s*1.06-.05,0,1.75),bev=0)   # grain
    box(W,(2.56,.3,.27),(0,0,2.835),bev=.035)
    for x,l in ((-.35,.6),(.3,.8)): box(W2,(l,.304,.012),(x,0,2.87+.05*(x>0)),bev=0)
    for x in (-1.283,1.283): cx(W3,.105,.02,(x*.998,0,2.85),n=12,bev=0)
    for x in (-.5,0,.5): box(W3,(.24,.34,.05),(x,0,2.965),bev=.012)
def anvil():
    lathe(W2,[(.29,0),(.275,.04),(.255,.2),(.255,.36),(.27,.43)],14,bev=0); cyl(W3,.262,.02,(0,0,.436),n=14,bev=0); cyl(W2,.17,.012,(0,0,.446),n=12,bev=0); cyl(W3,.1,.012,(0,0,.451),n=12,bev=0)
    for z in (.09,.36): ring(DS,.283 if z<.2 else .272,.02,.045,(0,0,z),n=16,bev=.004)
    A=[(-.24,.45),(.24,.45),(.22,.52),(.12,.565),(.105,.66),(.2,.735),(.41,.75),(.41,.92),(-.2,.92),(-.2,.75),(-.12,.7),(-.105,.62),(-.12,.565),(-.22,.52)]
    extr('m#5f6b7b',A,.25,bev=.022,seg=2); box(ED,(.62,.262,.03),(.105,0,.925),bev=.01)
    lathe('m#5f6b7b',[(.115,0),(.1,.12),(.062,.28),(.012,.4)],14,(-.19,0,.835),(0,-94,0)); cyl(BK if 0 else '#15191f',.022,.012,(.33,.05,.94),n=8,bev=0)
    box('#8a3b22',(.18,.27,.02),(0,0,.6),bev=0) if 0 else None
    n0=len(PARTS); lathe(W3,[(.016,0),(.018,.18),(.016,.36)],10); box('m#4c5665',(.17,.075,.075),(0,0,.36),bev=.014); box(ED,(.02,.077,.077),(-.088,0,.36),bev=.004); xf(n0,TRS((.02,-.2,.45),(0,0,0))) if 0 else xf(n0,TRS((.24,-.27,.0),(-6,14,20)))
FN={'ore-gold':oregold,'ore-iron':oreiron,'ore-copper':orecopper,'ore-silver':oresilver,'pickaxe':pickaxe,'shovel':shovel,'timber-support':timber,'anvil':anvil}
if __name__=='__main__':
    for k in sys.argv[1:] or FN:
        reset(); random.seed(3); FN[k](); mn,mx=BB['ore' if k[:3]=='ore' else k]
        dg=bpy.context.evaluated_depsgraph_get(); P=[]
        for o in PARTS: oe=o.evaluated_get(dg); P+=[o.matrix_world@v.co for v in oe.to_mesh().vertices]; oe.to_mesh_clear()
        lo=[min(p[a] for p in P) for a in range(3)]; hi=[max(p[a] for p in P) for a in range(3)]
        T0=(mn[0],-mx[2],mn[1]); T1=(mx[0],-mn[2],mx[1]); f=[(T1[a]-T0[a])/(hi[a]-lo[a]) for a in range(3)]; print(k,'fit',[round(x,2) for x in f])
        save(f'{OUT}/{k}.glb',ao=.2 if k!='timber-support' else .4,aostr=.6,warp=lambda p:Vector([T0[a]+(p[a]-lo[a])*f[a] for a in range(3)]))
