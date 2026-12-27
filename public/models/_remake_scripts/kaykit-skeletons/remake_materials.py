# KayKit skeletons: keep every node, skin, bone and mesh byte-for-byte; only the materials change.
# New: 512px palette atlas (a touch more saturated/contrasty), a per-swatch metallic-roughness map
# (armour/helmet swatches metallic, bone semi-matte, cloth matte, leather mid), brighter glowing eyes.
import sys,io,copy; sys.path.insert(0,'/home/claude/remake-b/scripts/kaykit-skeletons'); from glb import *
from PIL import Image, ImageEnhance
METAL={(3,0),(4,0),(3,1),(4,1),(7,2)}; GOLD={(1,3),(2,3),(7,3)}
CLOTH={(2,2),(5,0),(1,2),(2,1),(5,1),(4,2),(0,2),(5,2)}; LEATHER={(6,0),(7,0),(6,1),(7,1),(6,2),(3,2)}
BONE={(1,1),(0,0),(0,1),(2,0)}
def rm_for(c):
    if c in METAL: return 0.42,0.7
    if c in GOLD: return 0.35,1.0
    if c in CLOTH: return 0.9,0.0
    if c in LEATHER: return 0.72,0.0
    if c in BONE: return 0.58,0.0
    return 0.7,0.0
def process(src,dst):
    j,b=load(src)
    img=j['images'][0]; bv=j['bufferViews'][img['bufferView']]
    im=Image.open(io.BytesIO(bytes(b[bv.get('byteOffset',0):bv.get('byteOffset',0)+bv['byteLength']]))).convert('RGB').resize((512,512),Image.LANCZOS)
    im=ImageEnhance.Color(im).enhance(1.15); im=ImageEnhance.Contrast(im).enhance(1.06)
    mr=Image.new('RGB',(512,512))
    for cx in range(8):
        for cy in range(4):
            r,m=rm_for((cx,cy)); mr.paste((0,int(r*255),int(m*255)),(cx*64,cy*128,cx*64+64,cy*128+128))
    def png(i): o=io.BytesIO(); i.save(o,'PNG',optimize=True); return o.getvalue()
    # replace the old image data with a new view (old bytes stay unused in the buffer -> rebuild buffer without it would shift offsets; just point to the new view)
    img['bufferView']=add_view(j,b,png(im))
    j['images'].append({'name':'skeleton_mr','mimeType':'image/png','bufferView':add_view(j,b,png(mr))})
    j['textures'].append({'sampler':0,'source':len(j['images'])-1})
    m=j['materials'][0]; pbr=m['pbrMetallicRoughness']
    pbr['metallicFactor']=1.0; pbr['roughnessFactor']=1.0; pbr['metallicRoughnessTexture']={'index':len(j['textures'])-1}
    g=[x for x in j['materials'] if x['name']=='Glow'][0]
    g['emissiveFactor']=[1,0.92,0.35]; g.setdefault('extensions',{})['KHR_materials_emissive_strength']={'emissiveStrength':2.6}
    g['pbrMetallicRoughness']={'baseColorFactor':[1,0.9,0.35,1],'metallicFactor':0,'roughnessFactor':0.4}
    j.setdefault('extensionsUsed',[]); 
    if 'KHR_materials_emissive_strength' not in j['extensionsUsed']: j['extensionsUsed'].append('KHR_materials_emissive_strength')
    # drop the old (now unreferenced) 1024px image bytes: compact the buffer
    used=set(x.get('bufferView') for x in j['accessors'])|set(x.get('bufferView') for x in j['images'])
    nb=bytearray(); remap={}; newviews=[]
    for i,v in enumerate(j['bufferViews']):
        if i not in used: continue
        while len(nb)%4: nb.append(0)
        o=v.get('byteOffset',0); d=b[o:o+v['byteLength']]; v=dict(v); v['byteOffset']=len(nb); nb.extend(d); remap[i]=len(newviews); newviews.append(v)
    j['bufferViews']=newviews
    for x in j['accessors']: x['bufferView']=remap[x['bufferView']]
    for x in j['images']: x['bufferView']=remap[x['bufferView']]
    save(dst,j,nb)
if __name__=='__main__':
    import os; os.makedirs('/home/claude/remake-b/out/kaykit-skeletons',exist_ok=True)
    for n in ['Mage','Minion','Rogue','Warrior']:
        process('/home/claude/remake-b/orig/kaykit-skeletons/Skeleton_%s.glb'%n,'/home/claude/remake-b/out/kaykit-skeletons/Skeleton_%s.glb'%n)
