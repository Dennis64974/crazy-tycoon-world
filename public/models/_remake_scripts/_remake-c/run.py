import sys,json; sys.path.insert(0,'/home/claude/remake-c'); from lib import *
pack,name=sys.argv[sys.argv.index('--')+1:][:2]
ext='.glb' if pack=='kenney-factory' else '.gltf'
src='/home/claude/remake-c/orig/%s/%s%s'%(pack,name,ext)
reset(); imp(src); T={o.name:o for o in meshes()}
for o in T.values(): o.data.name=o.data.name  # keep
nodes0=sorted(o.name for o in D.objects); bb0=wbb(); tri0=tris()
ns=dict(globals()); exec(open('/home/claude/remake-c/scripts/%s/%s.py'%(pack,name)).read(),ns); ns['build'](T)
build_into(T)
if pack=='kenney-factory': palette_bake()
bb1=wbb(); tri1=tris()
os.makedirs('/home/claude/remake-c/out/'+pack,exist_ok=True); dst='/home/claude/remake-c/out/%s/%s%s'%(pack,name,ext)
render('/home/claude/remake-c/prev/after/%s.png'%name)
export(dst)
reset(); imp(dst); nodes1=sorted(o.name for o in D.objects); bb2=wbb()
dev=[round(max(abs(a-b) for a,b in zip(bb0[k],bb2[k])),3) for k in (0,1)]
ext0=bb0[1]-bb0[0]; ext2=bb2[1]-bb2[0]; pct=[round(100*(b/a-1),1) for a,b in zip(ext0,ext2)]
print('RESULT',name,'tris',tri0,'->',tri1,'bbdev',dev,'size%',pct,'nodes_ok',nodes0==nodes1,'acts',len(D.actions), 'meshes',[ (o.name,o.data.name) for o in meshes()])
