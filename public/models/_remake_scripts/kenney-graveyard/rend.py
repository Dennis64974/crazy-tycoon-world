import bpy, sys, math
from mathutils import Vector
def render_scene(out, size=256, tex=True):
    sc=bpy.context.scene
    for m in bpy.data.materials:
        if m.node_tree:
            for n in m.node_tree.nodes:
                if n.type=='TEX_IMAGE': m.node_tree.nodes.active=n
    objs=[o for o in sc.objects if o.type=='MESH']
    dg=bpy.context.evaluated_depsgraph_get()
    mn=Vector((1e9,)*3); mx=-mn
    for o in objs:
        for c in o.bound_box:
            w=o.matrix_world@Vector(c); mn=Vector(map(min,mn,w)); mx=Vector(map(max,mx,w))
    ctr=(mn+mx)/2; r=(mx-mn).length/2
    cam=bpy.data.objects.new('cam',bpy.data.cameras.new('cam')); sc.collection.objects.link(cam)
    cam.data.lens=50
    d=Vector((0.55,-1.0,0.45)).normalized()   # front (-Y) three-quarter
    cam.location=ctr+d*r*3.2
    cam.rotation_euler=(ctr-cam.location).to_track_quat('-Z','Y').to_euler()
    sc.camera=cam
    sc.render.engine='CYCLES'; sc.cycles.samples=24; sc.cycles.use_denoising=False; sc.cycles.max_bounces=3
    L=bpy.data.objects.new('sun',bpy.data.lights.new('sun','SUN')); L.data.energy=3.2; L.data.angle=0.2; L.rotation_euler=(0.7,0.15,0.5); sc.collection.objects.link(L)
    sc.render.resolution_x=size; sc.render.resolution_y=size
    sc.render.film_transparent=False
    w=sc.world or bpy.data.worlds.new('w'); sc.world=w; w.use_nodes=True; bg=w.node_tree.nodes['Background']; bg.inputs[0].default_value=(0.55,0.6,0.72,1); bg.inputs[1].default_value=0.7
    sc.render.filepath=out
    bpy.ops.render.render(write_still=True)
if __name__=='__main__':
    f,out=sys.argv[-2],sys.argv[-1]
    bpy.ops.wm.read_factory_settings(use_empty=True)
    bpy.ops.import_scene.gltf(filepath=f)
    render_scene(out, tex=f.find('/orig/')>=0)
