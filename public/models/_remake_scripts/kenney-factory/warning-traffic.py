# warning-traffic: stack light post (r 0.2, z 0-1.55): green / amber / red tiers and a cap
exec(open('/home/claude/remake-c/scripts/kenney-factory/warning-orange.py').read().split('def build')[0])
def build(T):
    post()
    z=1.05
    for m in ('lamp_green','lamp_amber','lamp_red'):
        lathe(m,[(0.13,z),(0.14,z+0.015),(0.14,z+0.1),(0.13,z+0.115),(0.0001,z+0.115)],n=24)
        tor('steel',0.14,0.009,(0,0,z+0.115),n=24,nm=6); z+=0.122
    lathe('black',[(0.15,1.415),(0.17,1.43),(0.17,1.5),(0.14,1.54),(0.0001,1.551)],n=24,bev=0)
