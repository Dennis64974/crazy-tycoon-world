# usage: python3 run.py pack name   -> builds, exports to out/<pack>/<name>.<ext>, writes preview
import sys,os,importlib.util; sys.path.insert(0,'/home/claude/remake-b/scripts'); from lib import *
pack,name=sys.argv[1],sys.argv[2]
ext='.gltf' if pack=='kaykit-dungeon' else '.glb'
spec=importlib.util.spec_from_file_location('m','/home/claude/remake-b/scripts/%s/%s.py'%(pack,name)); m=importlib.util.module_from_spec(spec); spec.loader.exec_module(m)
origp='%s/%s/%s%s'%(ORIG,pack,name,ext)
reset(); imp(origp); omn,omx=bbox()
reset(); m.build()
if getattr(m,'FIT',True):
    nmn,nmx=bbox(); A=mathutils.Matrix.Identity(4)
    for i in range(3):
        s_=(omx[i]-omn[i])/max(nmx[i]-nmn[i],1e-6); A[i][i]=s_; A[i][3]=omn[i]-nmn[i]*s_
        if abs(s_-1)>0.25: print('WARN fit axis',i,round(s_,3))
    for o in [o for o in bpy.data.objects if o.type=='MESH' and not o.parent]: o.matrix_world=A@o.matrix_world
    bpy.ops.object.select_all(action='SELECT'); bpy.ops.object.transform_apply(location=True,rotation=True,scale=True)
if hasattr(m,'post'): m.post()
os.makedirs('/home/claude/remake-b/out/'+pack,exist_ok=True); os.makedirs('/home/claude/remake-b/prev/'+pack,exist_ok=True)
outp='/home/claude/remake-b/out/%s/%s%s'%(pack,name,ext); export(outp)
compare(name,'%s/%s/%s%s'%(ORIG,pack,name,ext),outp,'/home/claude/remake-b/prev/%s/%s.png'%(pack,name))
