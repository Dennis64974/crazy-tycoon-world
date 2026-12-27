# fast glb contact sheet without Blender: look.py out.jpg cols px az el files...   az 0 = seen from glTF +Z (the front)
import sys,json,struct,os,math,numpy as np
from PIL import Image,ImageDraw
def load(f):
    d=open(f,'rb').read(); n=struct.unpack('<I',d[12:16])[0]; J=json.loads(d[20:20+n]); B=d[28+n:]
    def acc(i):
        a=J['accessors'][i]; v=J['bufferViews'][a['bufferView']]; t={5120:np.int8,5121:np.uint8,5122:np.int16,5123:np.uint16,5125:np.uint32,5126:np.float32}[a['componentType']]; c={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4}[a['type']]
        o=v.get('byteOffset',0)+a.get('byteOffset',0); st=v.get('byteStride',0) or c*t().itemsize
        r=np.ndarray((a['count'],c),t,B,o,(st,t().itemsize)).astype(np.float32); return r/np.iinfo(t).max if a.get('normalized') else r
    T=[];N=[];C=[]
    def node(i,M):
        q=J['nodes'][i]; m=np.eye(4)
        if 'matrix' in q: m=np.array(q['matrix']).reshape(4,4).T
        else:
            if 'scale' in q: m=np.diag([*q['scale'],1.])
            if 'rotation' in q:
                x,y,z,w=q['rotation']; R=np.eye(4); R[:3,:3]=[[1-2*(y*y+z*z),2*(x*y-z*w),2*(x*z+y*w)],[2*(x*y+z*w),1-2*(x*x+z*z),2*(y*z-x*w)],[2*(x*z-y*w),2*(y*z+x*w),1-2*(x*x+y*y)]]; m=R@m
            if 'translation' in q: t=np.eye(4); t[:3,3]=q['translation']; m=t@m
        M=M@m
        if 'mesh' in q:
            for p in J['meshes'][q['mesh']]['primitives']:
                P=acc(p['attributes']['POSITION']); n=acc(p['attributes']['NORMAL']); ix=acc(p['indices']).astype(int).ravel() if 'indices' in p else np.arange(len(P)); mt=J['materials'][p['material']] if 'material' in p else {}; pb=mt.get('pbrMetallicRoughness',{}); col=np.array(pb.get('baseColorFactor',[1,1,1,1])[:3]); c=np.tile(col,(len(P),1))
                if 'COLOR_0' in p['attributes']: c=c*acc(p['attributes']['COLOR_0'])[:,:3]
                g=2. if 'emissiveFactor' in mt else 1.; T.append((np.c_[P,np.ones(len(P))]@M.T)[ix,:3].reshape(-1,3,3)); N.append((n@np.linalg.inv(M[:3,:3]))[ix].reshape(-1,3,3)); C.append(c[ix].reshape(-1,3,3)*g)
        for k in q.get('children',[]): node(k,M)
    for r in J['scenes'][J.get('scene',0)]['nodes']: node(r,np.eye(4))
    return np.concatenate(T),np.concatenate(N),np.concatenate(C),len(J.get('materials',[]))
def draw(f,px,az,el,SS=2,zoom=1):
    T,N,C,nm=load(f); S=px*SS; mn,mx=T.min((0,1)),T.max((0,1)); c=(mn+mx)/2; a,e=math.radians(az),math.radians(el)
    d=np.array([math.sin(a)*math.cos(e),math.sin(e),math.cos(a)*math.cos(e)]); r=np.cross([0,1,0],d); r/=np.linalg.norm(r); u=np.cross(d,r); R=np.linalg.norm(mx-mn)/2; D=R*4.6
    P=T-c; z=P@d; w=D/(D-z); x=P@r*w; y=P@u*w; k=S*.47/max(np.abs(x).max(),np.abs(y).max()*1.06)*zoom; x=S/2+x*k; y=S/2-y*k
    N=N/np.maximum(1e-9,np.linalg.norm(N,axis=2,keepdims=True)); L=np.array([.45,.75,.5]); L=L/np.linalg.norm(L); H=L+d; H/=np.linalg.norm(H)
    lam=np.clip(N@L,0,1)[...,None]; sky=(N[...,1:2]*.5+.5); sh=C*(1.05*lam+.12+.33*sky)+.10*np.clip(N@H,0,1)[...,None]**24
    img=np.tile(np.array([.36,.47,.62]),(S,S,1)); zb=np.full((S,S),-1e9)
    for i in range(len(T)):
        X,Y=x[i],y[i]; x0,x1=max(0,int(X.min())),min(S-1,int(X.max())+1); y0,y1=max(0,int(Y.min())),min(S-1,int(Y.max())+1)
        ar=(X[1]-X[0])*(Y[2]-Y[0])-(X[2]-X[0])*(Y[1]-Y[0])
        if x1<x0 or y1<y0 or ar>=-1e-9: continue
        gx,gy=np.meshgrid(np.arange(x0,x1+1)+.5,np.arange(y0,y1+1)+.5); b1=((gx-X[0])*(Y[2]-Y[0])-(X[2]-X[0])*(gy-Y[0]))/ar; b2=((X[1]-X[0])*(gy-Y[0])-(gx-X[0])*(Y[1]-Y[0]))/ar; b0=1-b1-b2
        zz=b0*z[i,0]+b1*z[i,1]+b2*z[i,2]; m=(b0>=0)&(b1>=0)&(b2>=0)&(zz>zb[y0:y1+1,x0:x1+1])
        if m.any(): zb[y0:y1+1,x0:x1+1][m]=zz[m]; img[y0:y1+1,x0:x1+1][m]=(b0[...,None]*sh[i,0]+b1[...,None]*sh[i,1]+b2[...,None]*sh[i,2])[m]
    img=np.clip(img,0,1)**(1/2.2); im=Image.fromarray((img*255).astype(np.uint8)).resize((px,px),Image.LANCZOS)
    q=ImageDraw.Draw(im); q.text((4,3),f"{os.path.basename(f)[:-4]} {len(T)}t {nm}m {os.path.getsize(f)//1024}K",fill=(255,255,255)); s=mx-mn; q.text((4,px-13),'x%.2f y%.2f z%.2f'%tuple(s),fill=(255,255,160)); return im
if __name__=='__main__':
    out,cols,px,az,el=sys.argv[1],int(sys.argv[2]),int(sys.argv[3]),float(sys.argv[4]),float(sys.argv[5]); F=[]
    for f in sys.argv[6:]:
        f,*o=f.split('@'); F.append(draw(f,px,float(o[0]) if o else az,el))
    R=(len(F)+cols-1)//cols; W=Image.new('RGB',(cols*px,R*px))
    for i,im in enumerate(F): W.paste(im,(i%cols*px,i//cols*px))
    W.save(out,quality=86)
