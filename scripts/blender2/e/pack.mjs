// node q.mjs [--plain] files... : smaller files (quantized; without --plain also meshopt-packed: needs the decoder in bsm-models.js)
import {NodeIO} from '@gltf-transform/core';import {quantize,dedup,prune,weld,meshopt} from '@gltf-transform/functions';import {ALL_EXTENSIONS} from '@gltf-transform/extensions';import {MeshoptEncoder,MeshoptDecoder} from 'meshoptimizer';
await MeshoptEncoder.ready;await MeshoptDecoder.ready;const a=process.argv.slice(2),plain=a[0]==='--plain';if(plain)a.shift();
const io=new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({'meshopt.decoder':MeshoptDecoder,'meshopt.encoder':MeshoptEncoder});
for(const f of a){const d=await io.read(f);await d.transform(dedup(),weld(),prune({keepLeaves:true}),plain?quantize({quantizePosition:14,quantizeNormal:8,quantizeColor:8}):meshopt({encoder:MeshoptEncoder,level:'high'}));await io.write(f,d)}
