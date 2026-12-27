from parts import *
def build():
    box(1.0,0.5,0.08,(0,-0.25,0),'wood',bev=0.02)
    box(1.0,0.06,0.05,(0,-0.47,0.06),'wood_dk',bev=0.012)
    for x in (-0.34,0.34):
        box(0.06,0.04,0.3,(x,-0.02,-0.15),'iron_dk',bev=0.01)
        box(0.05,0.05,0.44,(x,-0.17,-0.15),'iron_dk',bev=0.01,rot=(-45,0,0))
        for z in (-0.06,-0.24): sph(0.02,(x,-0.045,z),'iron',seg=6,ring=4)
    lathe([(0.16,0),(0.17,0.02),(0.12,0.03),(0,0.03)],loc=(-0.22,-0.27,0.04),mat='iron',v=12)
    candle(-0.22,-0.27,0.08,0.36,z=0.06,seed=5); candle(0.1,-0.3,0.07,0.24,z=0.04,seed=6); candle(0.32,-0.2,0.085,0.42,z=0.04,seed=7)
    finish('shelf_small_candles')
