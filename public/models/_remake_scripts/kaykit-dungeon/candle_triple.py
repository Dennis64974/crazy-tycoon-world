from parts import *
def build():
    lathe([(0.18,0),(0.19,0.01),(0.16,0.025),(0,0.03)],loc=(0.08,-0.03,0),mat='wax',v=16)  # wax puddle
    candle(0.11,0.02,0.11,0.62,seed=1)
    candle(-0.07,-0.105,0.09,0.44,seed=2)
    candle(0.23,-0.125,0.085,0.30,seed=3)
    finish('candle_triple')
