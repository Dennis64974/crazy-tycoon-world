# shovel: dished spade blade at the bottom (tip z -0.933), socket, wooden shaft, T grip on top (x +-0.269, z ~0.6)
def build(T):
    V=[];F=[];NX,NZ=9,9
    for j in range(NZ):
        v=j/(NZ-1); z=-0.46-0.42*v; hw=0.2*max(0.0,1-v**3.5)**0.6+0.012
        for i in range(NX):
            u=-1+2*i/(NX-1); x=u*hw; z2=z-0.055*(1-u*u)*v**2
            V.append((x,0.055*u*u-0.025,z2))
    for j in range(NZ-1):
        for i in range(NX-1): F.append((j*NX+i,j*NX+i+1,(j+1)*NX+i+1,(j+1)*NX+i))
    frompy('iron',V,F,bev=0,solid=0.03)
    lathe('steel_dk',[(0.0001,-0.6),(0.05,-0.55),(0.045,-0.42),(0.038,-0.3),(0.0001,-0.29)],n=14)
    tube('steel_dk',[(0,-0.005,-0.55),(0,-0.012,-0.7),(0,-0.012,-0.82)],0.014,res=1)
    for z in (-0.4,-0.33): tor('steel',0.044,0.008,(0,0,z),n=14,nm=4)
    cyl('wood',0.04,0.86,(0,0,0.13),n=12,bev=0)
    for i in range(5): tor('rope',0.046,0.014,(0,0,0.0+i*0.04),rot=(0,7 if i%2 else -7,0),n=12,nm=5)
    lathe('steel_dk',[(0.04,0.52),(0.05,0.56),(0.05,0.6),(0.0001,0.6)],n=12)
    cyl('wood',0.048,0.43,(0,0,0.6),rot=(0,90,0),n=14,bev=0.012)
    for sx in (-1,1): cyl('wood_dk',0.075,0.06,(sx*0.239,0,0.6),rot=(0,90,0),n=14,bev=0.012)
    tor('rope',0.052,0.014,(0,0,0.6),rot=(0,90,0),n=12,nm=5)
