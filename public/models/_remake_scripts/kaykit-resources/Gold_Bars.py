# Gold_Bars: pyramid of 6 ingots (3-2-1, long axis along y) tied with two ropes
def build(T):
    rows=[(-0.42,0,0),(0,0,0),(0.42,0,0),(-0.21,0.245,1),(0.21,0.245,1),(0,0.49,2)]
    for i,(x,z,l) in enumerate(rows):
        trap('gold_dk' if i in (1,4) else 'gold',0.9,0.4,0.29,0.245,(x,-0.015,z),rz=90+(i%3-1)*1.5,inset=0.06)
    box('gold_dk',(0.12,0.3,0.012),(0,-0.015,0.74),bev=0.004)
    R=[(0.64,0.0),(0.585,0.255),(0.4,0.272),(0.375,0.5),(0.19,0.515),(0.165,0.745),(0,0.756)]
    path=[(-x,z) for x,z in R]+[(x,z) for x,z in reversed(R[:-1])]
    for y in (-0.24,0.21): tube('rope',[(x,y,z) for x,z in path],0.02,res=1,poly=True)
    sph('rope',0.035,(0.06,0.21,0.76),seg=8,ring=6,sc=(1,1,0.6))
