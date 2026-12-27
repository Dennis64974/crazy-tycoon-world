# grindstone: wooden trestle (long along y), bearing blocks; node "grindstone_wheel" (origin = axle, z 0.8) = stone, hubs, axle, crank
def build(T):
    for sx in (-1,1):
        for sy in (-1,1): box('wood_dk',(0.12,0.12,0.56),(sx*0.52,sy*0.95,0.27),rot=(sy*-8,sx*6,0),bev=0.02)
        box('wood',(0.16,2.34,0.12),(sx*0.42,0,0.56),bev=0.025)
        box('wood_dk',(0.08,0.1,0.06),(sx*0.42,1.1,0.64),bev=0.015)
        box('wood',(0.18,0.2,0.32),(sx*0.42,0,0.78),bev=0.03)
        box('steel_dk',(0.2,0.22,0.06),(sx*0.42,0,0.92),bev=0.015)
        for y in (-0.06,0.06): cyl('steel',0.015,0.02,(sx*0.42,y,0.955),n=6,bev=0)
    for sy in (-1,1): box('wood_dk',(1.0,0.1,0.08),(0,sy*0.95,0.3),bev=0.02)
    box('wood_lt',(0.62,0.4,0.05),(0,-0.95,0.645),bev=0.015)
    box('steel_dk',(0.5,0.6,0.16),(0,0,0.12),bev=0.03); box('glass',(0.42,0.52,0.02),(0,0,0.19),bev=0)
    W=dict(node='grindstone_wheel')
    lathe('stone',[(0.7,-0.12),(0.75,-0.09),(0.75,0.09),(0.7,0.12),(0.12,0.12),(0.12,-0.12)],n=36,rot=(0,90,0),loc=(0,0,0.8),**W)
    tor('stone_dk',0.5,0.012,(0.121,0,0.8),rot=(0,90,0),n=32,nm=4,**W); tor('stone_dk',0.5,0.012,(-0.121,0,0.8),rot=(0,90,0),n=32,nm=4,**W)
    for x in (-0.15,0.15): cyl('steel_dk',0.2,0.05,(x,0,0.8),rot=(0,90,0),n=8,bev=0.01,**W)
    for x in (-0.18,0.18):
        for i in range(4): a=2*math.pi*i/4+0.4; cyl('steel',0.02,0.02,(x+0.01*math.copysign(1,x),0.13*math.cos(a),0.8+0.13*math.sin(a)),rot=(0,90,0),n=6,bev=0,**W)
    cyl('steel',0.04,1.5,(0.13,0,0.8),rot=(0,90,0),n=12,bev=0.006,**W)
    cyl('steel_dk',0.06,0.06,(-0.59,0,0.8),rot=(0,90,0),n=12,bev=0.01,**W)
    box('steel_dk',(0.05,0.08,0.32),(0.9,0,0.67),bev=0.015,**W)
    cyl('wood_lt',0.04,0.28,(1.09,0,0.53),rot=(0,90,0),n=12,bev=0.012,**W); sph('wood_lt',0.05,(1.2,0,0.53),seg=12,ring=8,**W)
