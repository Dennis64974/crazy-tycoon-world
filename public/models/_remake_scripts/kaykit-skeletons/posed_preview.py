# before/after preview of a KayKit skeleton in a posed frame of an animation from Rig_Medium_General (proves skin still deforms)
import sys; sys.path.insert(0,'/home/claude/remake-b/scripts'); from lib import *
from PIL import Image
def posed(path,out,clip='Throw',frame=12,engine='BLENDER_EEVEE'):
    reset(); new=imp(path); arm=[o for o in new if o.type=='ARMATURE'][0]
    imp(ORIG+'/kaykit-skeletons/Rig_Medium_General.glb')
    act=[a for a in bpy.data.actions if a.name.startswith(clip)][0]
    arm.animation_data_create(); arm.animation_data.action=act
    try: arm.animation_data.action_slot=act.slots[0]
    except Exception as e: print('slot',e)
    for o in list(bpy.data.objects):
        if o not in new and o.type in('MESH','ARMATURE','EMPTY'): bpy.data.objects.remove(o)
    bpy.context.scene.frame_set(frame)
    L=bpy.data.lights.new('k','SUN'); L.energy=3; lo=bpy.data.objects.new('k',L); bpy.context.scene.collection.objects.link(lo); lo.rotation_euler=(0.8,0.2,0.6)
    render(out,Vector((-1.1,-0.8,0)),Vector((1.1,0.8,2.7)),res=(256,256),engine=engine)
for n in ['Mage','Minion','Rogue','Warrior']:
    posed(ORIG+'/kaykit-skeletons/Skeleton_%s.glb'%n,'/tmp/pa.png'); posed('/home/claude/remake-b/out/kaykit-skeletons/Skeleton_%s.glb'%n,'/tmp/pb.png')
    im=Image.new('RGB',(512,256)); im.paste(Image.open('/tmp/pa.png').convert('RGB'),(0,0)); im.paste(Image.open('/tmp/pb.png').convert('RGB'),(256,0))
    import os; os.makedirs('/home/claude/remake-b/prev/kaykit-skeletons',exist_ok=True); im.save('/home/claude/remake-b/prev/kaykit-skeletons/Skeleton_%s.png'%n)
