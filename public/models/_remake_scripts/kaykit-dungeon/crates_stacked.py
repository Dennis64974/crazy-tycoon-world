from parts import *
def build():
    grp(crate(1.05),loc=(-0.5,0.55,0),rot=(0,0,4))
    grp(crate(0.95),loc=(0.5,-0.55,0),rot=(0,0,-12))
    grp(crate(0.85),loc=(-0.45,0.5,1.06),rot=(0,0,18))
    lathe([(0.15,0),(0.17,0.12),(0.15,0.25),(0.12,0.28),(0,0.28)],loc=(0.45,-0.5,0.95),mat='leather',v=10)
    tor(0.165,0.012,(0.45,-0.5,1.07),'rope',v=10,mv=4)
    finish('crates_stacked')
