# rend.py out.jpg az,el size file[:tier] ... : contact sheet, game-like tint and light
import bpy,sys,math,os
from mathutils import Vector
out,ae,size=sys.argv[1],sys.argv[2],int(sys.argv[3]);az,el=map(float,ae.split(','))
from PIL import Image
ims=[]
def hexl(h):return [((x/255+.055)/1.055)**2.4 for x in bytes.fromhex(h.strip('#'))]
for f in sys.argv[4:]:
    f,*t=f.split('@');tint=dict(x.split('=') for x in t[0].split(',')) if t else {}
    bpy.ops.wm.read_factory_settings(use_empty=True);sc=bpy.context.scene;bpy.ops.import_scene.gltf(filepath=f)
    for m in bpy.data.materials:
        n=m.name.split('.')[0]
        if n in tint and m.use_nodes:
            for nd in m.node_tree.nodes:
                if nd.type=='MIX':
                    for i in (6,7):
                        if not nd.inputs[i].is_linked: nd.inputs[i].default_value=(*hexl(tint[n]),1)
                if nd.type=='BSDF_PRINCIPLED':
                    if not nd.inputs['Base Color'].is_linked: nd.inputs['Base Color'].default_value=(*hexl(tint[n]),1)
                    if nd.inputs['Emission Strength'].default_value>0 and 'Emission Color' in nd.inputs: nd.inputs['Emission Color'].default_value=(*hexl(tint[n]),1)
        for nd in m.node_tree.nodes if m.use_nodes else []:
            if nd.type=='BSDF_PRINCIPLED' and nd.inputs['Emission Strength'].default_value>0: nd.inputs['Emission Strength'].default_value=1.3
    obs=[o for o in bpy.data.objects if o.type=='MESH'];P=[o.matrix_world@Vector(c) for o in obs for c in o.bound_box]
    mn=Vector(map(min,zip(*P)));mx=Vector(map(max,zip(*P)));c=(mn+mx)/2;r=(mx-mn).length/2
    w=bpy.data.worlds.new('w');sc.world=w;w.use_nodes=True;w.node_tree.nodes['Background'].inputs[0].default_value=(.42,.5,.62,1);w.node_tree.nodes['Background'].inputs[1].default_value=.8
    for loc,e in (((-3,-4,6),3.2),((4,-2,3),1.0),((0,5,4),1.2)):
        l=bpy.data.lights.new('s','SUN');l.energy=e;l.angle=.15;o=bpy.data.objects.new('s',l);sc.collection.objects.link(o);o.rotation_euler=(-Vector(loc)).to_track_quat('-Z','Y').to_euler()
    cam=bpy.data.objects.new('c',bpy.data.cameras.new('c'));sc.collection.objects.link(cam);cam.data.lens=60;d=r/math.sin(cam.data.angle/2)*.93;a,e=math.radians(az),math.radians(el)
    cam.location=c+Vector((math.sin(a)*math.cos(e),-math.cos(a)*math.cos(e),math.sin(e)))*d;cam.rotation_euler=(c-cam.location).to_track_quat('-Z','Y').to_euler();sc.camera=cam
    sc.render.engine='CYCLES';sc.cycles.samples=12;sc.cycles.use_denoising=True;sc.cycles.max_bounces=3;sc.render.resolution_x=sc.render.resolution_y=size;sc.view_settings.view_transform='Standard'
    sc.render.filepath='/tmp/ma_r.png';bpy.ops.render.render(write_still=True);ims.append(Image.open('/tmp/ma_r.png').convert('RGB'))
s=Image.new('RGB',(size*min(len(ims),6),size*((len(ims)+5)//6)))
for i,im in enumerate(ims): s.paste(im,((i%6)*size,(i//6)*size))
s.save(out,quality=88)
