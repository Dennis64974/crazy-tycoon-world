import sys; sys.path.insert(0,'/home/claude/remake-b/scripts/kaykit-skeletons'); from glb import *
import numpy as np
for n in ['Mage','Minion','Rogue','Warrior']:
    a,ab=load('/home/claude/remake-b/orig/kaykit-skeletons/Skeleton_%s.glb'%n); c,cb=load('/home/claude/remake-b/out/kaykit-skeletons/Skeleton_%s.glb'%n)
    ok=a['nodes']==c['nodes'] and a['skins']==c['skins'] and a['meshes']==c['meshes'] and a.get('animations')==c.get('animations')
    same=all(np.array_equal(acc(a,ab,i),acc(c,cb,i)) for i in range(len(a['accessors'])))
    jn=[a['nodes'][k]['name'] for k in a['skins'][0]['joints']]; jn2=[c['nodes'][k]['name'] for k in c['skins'][0]['joints']]
    print(n,'nodes/skins/meshes identical:',ok,'all accessor data identical:',same,'bones',len(jn2),jn==jn2)
