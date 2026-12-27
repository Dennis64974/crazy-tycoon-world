import json,struct,numpy as np
CT={5126:np.float32,5123:np.uint16,5125:np.uint32,5121:np.uint8}
NC={'SCALAR':1,'VEC2':2,'VEC3':3,'VEC4':4,'MAT4':16}
def load(f):
    b=open(f,'rb').read(); n=struct.unpack('<I',b[12:16])[0]; j=json.loads(b[20:20+n])
    o=20+n; bl=struct.unpack('<I',b[o:o+4])[0]; return j,bytearray(b[o+8:o+8+bl])
def acc(j,bin_,i):
    a=j['accessors'][i]; bv=j['bufferViews'][a['bufferView']]; off=bv.get('byteOffset',0)+a.get('byteOffset',0)
    nc=NC[a['type']]; dt=CT[a['componentType']]; stride=bv.get('byteStride',0); isz=np.dtype(dt).itemsize*nc
    if stride and stride!=isz:
        rows=[np.frombuffer(bin_,dt,nc,off+k*stride) for k in range(a['count'])]; return np.array(rows)
    return np.frombuffer(bin_,dt,a['count']*nc,off).reshape(a['count'],nc) if nc>1 else np.frombuffer(bin_,dt,a['count'],off)
def save(f,j,bin_):
    while len(bin_)%4: bin_.append(0)
    j['buffers'][0]['byteLength']=len(bin_)
    js=json.dumps(j,separators=(',',':')).encode()
    while len(js)%4: js+=b' '
    out=struct.pack('<III',0x46546C67,2,12+8+len(js)+8+len(bin_))+struct.pack('<I',len(js))+b'JSON'+js+struct.pack('<I',len(bin_))+b'BIN\x00'+bytes(bin_)
    open(f,'wb').write(out)
def add_view(j,bin_,data,target=None):
    while len(bin_)%4: bin_.append(0)
    off=len(bin_); bin_.extend(data); bv={'buffer':0,'byteOffset':off,'byteLength':len(data)}
    if target: bv['target']=target
    j['bufferViews'].append(bv); return len(j['bufferViews'])-1
