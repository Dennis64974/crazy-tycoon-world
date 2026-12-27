# warning-orange: beacon post (r 0.2, z 0-1.29): weighted base, pole, collar, orange dome with a wire cage
def post():
    lathe('steel_dk',[(0.14,0),(0.14,0.03),(0.1,0.07),(0.05,0.1),(0.0001,0.1)],n=20,bev=0.006)
    cyl('steel',0.045,0.74,(0,0,0.45),n=12,bev=0)
    lathe('body',[(0.06,0.78),(0.08,0.82),(0.08,0.86),(0.2,0.94),(0.2,1.05),(0.0001,1.05)],n=24,bev=0.006)
    tor('steel_dk',0.19,0.01,(0,0,1.0),n=24,nm=6)
def build(T):
    post()
    lathe('lamp_orange',[(0.15,1.04),(0.15,1.16),(0.12,1.24),(0.06,1.285),(0.0001,1.29)],n=24)
    for i in range(4):
        a=2*math.pi*(i+0.5)/4; c,s=math.cos(a),math.sin(a)
        tube('steel_dk',[(0.165*c,0.165*s,1.05),(0.165*c,0.165*s,1.17),(0.1*c,0.1*s,1.27)],0.01,res=1)
    tor('steel_dk',0.163,0.011,(0,0,1.12),n=24,nm=6)
