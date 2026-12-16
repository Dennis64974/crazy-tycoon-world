// Browser graphics controls. Only committed preferences enter ct3_settings.
import * as T from 'three';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { SMAAPass } from 'three/addons/postprocessing/SMAAPass.js';
import { FXAAShader } from 'three/addons/shaders/FXAAShader.js';
import { FullScreenQuad } from 'three/addons/postprocessing/Pass.js';

const clamp = (v,a,b) => Math.max(a,Math.min(b,v));
const mobile = matchMedia('(pointer:coarse)');
const defaults = {
  output:0, aspect:'Auto', menu:30, background:0, target:60, min:60, max:100,
  aa:'Preset', spatial:'Linear', af:16, texture:0, lod:100, foliage:100, particles:100,
  budget:mobile.matches?256:768, shake:100, motion:'System', bob:true, lean:true, sprint:true,
  tone:'AgX', assist:'Off', strength:80, vignette:-1, grain:0, fringe:0, flare:0,
  indirect:'Environment', reflect:'Environment', fog:0, rays:0, contacts:0, blur:0, focus:0,
  surface:'Standard', glass:'Full', light:105, shadows:1, trails:false, portal:0, hud:false
};
const group = {
  Output:[
    ['output','Output ceiling',[0,720,900,1080,1440,2160],'Limit the longest display dimension to a matching 16∶9 resolution. Menus stay sharp.','GPU · High'],
    ['aspect','Picture shape',['Auto','16:9','16:10','21:9','4:3'],'Fit the game inside your window with black bars.','GPU · Low'],
    ['fpsCap','Gameplay FPS',[0,30,40,45,60,75,90,120,144,165,240],'Lower this to reduce heat. Your browser controls presentation.','Power'],
    ['menu','Menu FPS',[0,20,30,40,60],'Limit the world behind passive menus.','Power'],
    ['background','Unfocused FPS',[0,5,10,15,30],'Pause or slow drawing when another window has focus. Hidden tabs can sleep.','Power'],
    ['hud','Performance overlay',true,'Show frame timing and scene resolution during play.','CPU · Low'],
    ['budget','Memory budget · MiB',[128,256,384,512,768,1024,2048,4096,8192],'A personal warning limit. Browsers do not expose reliable free graphics memory.','Memory']
  ],
  Resolution:[
    ['res','Scene scale',[.33,1.5,.01],'Render fewer pixels or supersample for sharper edges.','GPU · High'],
    ['resCap','Pixel density cap',[1,1.25,1.5,2,2.5,3,4],'Limit pixels per screen point on high-density screens.','Memory · High'],
    ['spatial','Spatial filter',['Linear','Crisp'],'Crisp uses a four-tap cubic reconstruction at output resolution.','GPU · Medium'],
    ['dyn','Adaptive resolution',true,'Adjust the scene scale as performance changes.','GPU · High'],
    ['target','Target FPS',[30,40,45,60,75,90,120,144,165],'Aim for a sustainable rate within the gameplay cap.','GPU · High'],
    ['min','Adaptive floor · %',[33,100,1],'Lowest percentage of the scene scale during busy moments.','GPU · Medium'],
    ['max','Adaptive ceiling · %',[50,100,1],'Highest percentage of the scene scale when performance recovers.','GPU · High'],
    ['aa','Edge smoothing',['Preset','Off','FXAA','SMAA','Temporal','MSAA 2×','MSAA 4×','MSAA 8×'],'FXAA is fast. SMAA preserves fine lines. Temporal blends reprojected frames.','GPU · High'],
    ['sharp','Sharpening',[0,1.2,.05],'Recover texture detail. Reduce if edges glow.','GPU · Low']
  ],
  World:[
    ['texture','Surface textures',[0,512,1024,2048,4096],'Limit loaded surface image size. Signs and interface graphics are preserved.','Memory · High'],
    ['af','Anisotropic filter',[1,2,4,8,16],'Keep angled roads and floors sharp.','GPU · Medium'],
    ['surface','Material detail',['Simple','Standard'],'Simple skips fine surface lighting and normal detail.','GPU · Medium'],
    ['detail','Surface strength',[0,2,.05],'Adjust grain and relief on roads, metal and wood.','GPU · Low'],
    ['view','World distance',[.5,5,.05],'Stream a wider neighborhood. Server limits still apply.','CPU · High'],
    ['lod','Geometry range · %',[50,200,5],'Keep full tower meshes and machines farther from the camera.','CPU · Medium'],
    ['props','Street details',[.5,3,.05],'Keep small scenery visible farther away.','CPU · Medium'],
    ['foliage','Foliage · %',[0,25,50,75,100],'Thin decorative ground cover on wild lots.','GPU · Medium'],
    ['particles','Particles · %',[0,25,50,75,100],'Reduce drifting dust and cosmetic motes.','GPU · Low'],
    ['glass','Transparent surfaces',['Full','Single pass'],'Draw both sides of transparent materials in one pass for speed.','GPU · Medium'],
    ['portal','Portal quality',[0,1,2,3,4],'Override the preset for live views through doors.','GPU · High'],
    ['life','Ambient life',true,'Show decorative passersby and wildlife.','CPU · Low'],
    ['clouds','Clouds',true,'Draw drifting clouds in the sky.','GPU · Low']
  ],
  Lighting:[
    ['shadows','Shadow cascades',[1,2,3],'Concentrate extra shadow maps near you. Requires sun shadows.','GPU · High'],
    ['shadow','Sun shadow size',[0,1024,2048,4096,8192],'Higher sizes improve edge detail and use more memory.','Memory · High'],
    ['shdist','Shadow range · m',[20,300,5],'Shorter distances concentrate detail nearby.','GPU · High'],
    ['soft','Soft shadow edges',true,'Smooth the outline of cast shadows.','GPU · Medium'],
    ['shHz','Shadow updates',[20,30,60],'Refresh moving shadows more often.','CPU · Medium'],
    ['contacts','Contact shading',[0,1,2],'Trace short shadows in screen depth near objects.','GPU · High'],
    ['ao','Ambient occlusion',['off','low','high','ultra'],'Add shadows where surfaces meet. Painted shading stays visible.','GPU · High'],
    ['aoFull','Full resolution AO',true,'Increase detail in contact shadows.','GPU · High'],
    ['light','Environment light · %',[0,150,5],'Set the strength of ambient room lighting.','GPU · Low'],
    ['indirect','Indirect lighting',['Ambient','Environment','Screen bounce'],'Use room lighting or sample nearby screen colors for a subtle bounce.','GPU · High'],
    ['reflect','Reflections',['Off','Environment','Screen trace','Planar ground'],'Planar ground mirrors nearby objects on your tower floor or the ground outside. It draws the scene twice.','GPU · High'],
    ['fog','Mist density',[0,1,.05],'Layer height-dependent haze over the ordinary distance fog.','GPU · Medium'],
    ['rays','Sun shafts',[0,1,.05],'Sample sky visibility toward the sun for light shafts.','GPU · Medium']
  ],
  Look:[
    ['tone','Tone mapping',['AgX','Neutral','Filmic','Linear'],'Adjust how bright signs and sunlight roll off.','GPU · Low'],
    ['exposure','Brightness',[.6,1.6,.01],'Adjust world brightness independently of menus.','GPU · Low'],
    ['grade','Color grade',['normal','soft','vivid','off'],'Choose the richness and contrast of the scene.','GPU · Low'],
    ['bloom','Bloom',[0,1.5,.05],'Make neon and lights glow.','GPU · Medium'],
    ['vignette','Vignette · %',[-1,100,1],'Darken corners. −1 follows your color grade.','GPU · Low'],
    ['trails','Moving object blur',true,'Estimate moving edges from previous frames. Requires motion blur.','GPU · High'],
    ['blur','Camera motion blur',[0,1,.05],'Smooth movement using depth and the previous camera position.','GPU · High'],
    ['focus','Focus distance · m',[0,100,1],'Blur scenery outside a focal distance for photos. Zero keeps everything sharp.','GPU · High'],
    ['fringe','Color fringe',[0,1,.05],'Add colored lens edges.','GPU · Low'],
    ['grain','Film grain',[0,1,.05],'Add a subtle film texture.','GPU · Low'],
    ['flare','Lens flare',[0,1,.05],'Add light rings when the sun is visible.','GPU · Low']
  ],
  Comfort:[
    ['fov','Field of view',[62,102,1],'Vertical angle and the equivalent horizontal angle.','GPU · Medium'],
    ['assist','Color assistance',['Off','Protanopia','Deuteranopia','Tritanopia'],'Shift difficult colors apart in the world and interface.','GPU · Low'],
    ['strength','Color strength · %',[0,100,5],'Blend the original colors with the selected correction.','GPU · Low'],
    ['motion','Reduced motion',['System','On','Off'],'Suppress shake, blur, bob, sprint zoom and lean.','Comfort'],
    ['shake','Camera shake · %',[0,100,5],'Reduce camera jolts during action and tower events.','Comfort'],
    ['camfx','Camera movement',true,'Enable running and movement effects.','Comfort'],
    ['bob','Head bob',true,'Move the view slightly with each step.','Comfort'],
    ['lean','Camera lean',true,'Tilt when moving sideways.','Comfort'],
    ['sprint','Sprint zoom',true,'Widen the view when running.','Comfort']
  ]
};
const fields=Object.values(group).flat();
const sliders=new Set('res sharp min max detail view lod props shdist light fog rays exposure bloom vignette blur focus fringe grain flare fov strength shake'.split(' '));
const kb=1024*1024;
const percentile=(a,q)=>a.length?[...a].sort((x,y)=>x-y)[Math.floor((a.length-1)*q)]:0;
const mean=a=>a.reduce((x,y)=>x+y,0)/Math.max(1,a.length);

// Screen-space effects run directly after world color, before the first-person overlay.
function effects(composer,camera,sun,grade) {
  const lastEye=new T.Vector3(),lastAim=new T.Quaternion();
  const targets=[composer.renderTarget1,composer.renderTarget2];
  let history=null, valid=false, smaa=null, fxaa=null;
  const pass=new ShaderPass({
    uniforms:Object.fromEntries(Object.entries({
      tDiffuse:null,zMap:null,prior:null,inv:new T.Matrix4(),prev:new T.Matrix4(),vp:new T.Matrix4(),
      eye:new T.Vector3(),sunUV:new T.Vector3(),px:new T.Vector2(),lightDir:new T.Vector3(),
      fx:new T.Vector4(),lens:new T.Vector4(),temporal:0,canRead:0,trails:0
    }).map(([k,value])=>[k,{value}])),
    vertexShader:grade.material.vertexShader,
    fragmentShader:`
    varying vec2 vUv;
    uniform sampler2D tDiffuse,zMap,prior;
    uniform vec3 eye,sunUV,lightDir;
    uniform vec2 px;
    uniform mat4 inv,prev,vp;
    uniform vec4 fx,lens;
    uniform float temporal,canRead,trails;
    vec3 world(vec2 uv){
      vec4 p=inv*vec4(uv*2.-1.,texture2D(zMap,uv).x*2.-1.,1.);
      return p.xyz/max(p.w,0.000001);
    }
    bool inside(vec2 q){return all(greaterThan(q,vec2(0.)))&&all(lessThan(q,vec2(1.)));}
    void main(){
      vec2 uv=vUv; vec3 col=texture2D(tDiffuse,uv).rgb;
      vec3 p=world(uv), v=p-eye; float dist=length(v);
      vec3 n=normalize(cross(dFdx(p),dFdy(p)));
      bool solid=texture2D(zMap,uv).r<.999999;
      if(solid && (fx.x>0. || fx.y>0.)){
        vec3 bounce=vec3(0.); float shade=0.;
        for(int i=1;i<=10;i++){
          float t=float(i);
          if(fx.x>0. && t<=fx.x*5.){
            vec3 q=p+n*.04+lightDir*t*.16;
            vec4 clip=vp*vec4(q,1.);vec2 u=clip.xy/clip.w*.5+.5;
            if(inside(u)){float gap=length(q-eye)-length(world(u)-eye);if(gap>.04&&gap<.7)shade=.16;}
          }
          if(fx.y>0.){
            vec2 u=uv+vec2(cos(t*2.4),sin(t*2.4))*px*(3.+t*1.6);
            vec3 delta=world(u)-p;
            bounce+=texture2D(tDiffuse,u).rgb*max(0.,dot(n,delta))/(.1+dot(delta,delta));
          }
        }
        col=col*(1.-shade)+min(bounce*.025,vec3(.16))*col;
      }
      if(fx.z>0.&&solid&&n.y>.65){
        vec3 dir=reflect(normalize(v),n);
        for(int i=1;i<=20;i++){
          vec3 q=p+n*.04+dir*.08*float(i*i);vec4 clip=vp*vec4(q,1.);
          vec2 u=clip.xy/clip.w*.5+.5;if(clip.w<=0.||!inside(u))break;
          float d=length(q-eye)-length(world(u)-eye);
          if(d>.04 && d<.6){col=mix(col,texture2D(tDiffuse,u).rgb,.14*(1.-abs(dot(n,dir))));break;}
        }
      }
      if(fx.w>0.){
        float haze=0.;
        for(int i=0;i<12;i++)haze+=exp(-abs(eye.y+v.y*(float(i)+.5)/12.)*.065);
        col=mix(col,vec3(.57,.67,.82),min(.62,fx.w*haze*min(dist,400.)*.00022));
      }
      if(sunUV.z>0.&&(lens.x>0.||lens.y>0.)){
        vec2 ds=sunUV.xy-uv;float illum=0.;
        if(lens.x>0.)for(int i=0;i<16;i++)illum+=step(.999999,texture2D(zMap,uv+ds*float(i)/16.).r);
        float halo=exp(-80.*length(uv-(.5+(.5-sunUV.xy)*.7)))+.15*exp(-45.*abs(length(ds)-.18));
        col+=vec3(1.,.86,.55)*(illum*.013*lens.x*max(0.,1.-length(ds)*1.5)+halo*lens.y*step(.999999,texture2D(zMap,sunUV.xy).r));
      }
      vec4 back=prev*vec4(p,1.);vec2 old=back.xy/max(.0001,back.w)*.5+.5;
      bool ok=canRead>.5&&inside(old)&&length(old-uv)<.18;
      if(lens.z>0.||lens.w>0.){
        vec2 vel=ok?(old-uv)*lens.z:vec2(0.);
        if(ok&&trails>.5&&lens.z>0.){
          vec3 ref=texture2D(prior,old).rgb;
          float best=dot(ref-col,ref-col);
          vec2 flow=vec2(0.);
          for(int j=0;j<12;j++){
            float a=float(j)*1.570796+floor(float(j)/4.)*.3927;
            vec2 stepUV=vec2(cos(a),sin(a))*px*(2.+floor(float(j)/4.)*4.);
            vec3 diff=texture2D(prior,old+stepUV).rgb-col;
            float err=dot(diff,diff)+.001;
            if(err<best){best=err;flow=stepUV;}
          }
          vel+=flow*lens.z;
        }
        float blur=lens.w>0.?clamp(abs(dist-lens.w)/max(dist,1.)*8.,0.,6.):0.;
        vec3 sum=vec3(0.);
        for(int i=0;i<8;i++){float a=float(i)*.7854;sum+=texture2D(tDiffuse,uv+vel*(float(i)-3.5)*.07+px*blur*vec2(cos(a),sin(a))).rgb;}
        col=mix(col,sum*.125,clamp(blur+length(vel/px),0.,.86));
      }
      if(temporal>.5&&ok){
        vec3 lo=col,hi=col;
        for(int i=0;i<4;i++){float a=float(i)*1.5708;vec3 c=texture2D(tDiffuse,uv+px*vec2(cos(a),sin(a))).rgb;lo=min(lo,c);hi=max(hi,c);}
        col=mix(col,clamp(texture2D(prior,old).rgb,lo,hi),.72);
      }
      gl_FragColor=vec4(col,1.);
    }`
  });
  pass.enabled=false; composer.insertPass(pass,1);
  const u=pass.uniforms, draw=pass.render.bind(pass);
  const copy=new FullScreenQuad(new T.ShaderMaterial({uniforms:{tex:{value:null}},vertexShader:grade.material.vertexShader,fragmentShader:'uniform sampler2D tex; varying vec2 vUv; void main(){gl_FragColor=texture2D(tex,vUv);}',depthTest:false,depthWrite:false}));
  pass.render=(renderer,out,input)=>{
    u.zMap.value=input.depthTexture;
    u.px.value.set(1/input.width,1/input.height);
    u.vp.value.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse);
    u.inv.value.copy(u.vp.value).invert();u.eye.value.copy(camera.position);
    const dir=u.lightDir.value.subVectors(sun.position,sun.target.position).normalize();
    const uv=u.sunUV.value.copy(camera.position).addScaledVector(dir,100).project(camera);
    uv.set(uv.x*.5+.5,uv.y*.5+.5,uv.z<1&&uv.z>0&&Math.abs(uv.x)<1&&Math.abs(uv.y)<1?1:0);
    if(history&&(history.width!==input.width||history.height!==input.height)){history.setSize(input.width,input.height);valid=false;}
    if(camera.position.distanceTo(lastEye)>12||Math.abs(camera.quaternion.dot(lastAim))<.95)valid=false;
    lastEye.copy(camera.position);lastAim.copy(camera.quaternion);
    u.canRead.value=valid?1:0;u.prior.value=history?.texture||input.texture;
    draw(renderer,out,input);
    if(history){
      copy.material.uniforms.tex.value=out.texture;
      renderer.setRenderTarget(history);copy.render(renderer);renderer.setRenderTarget(out);
    }
    valid=true;u.prev.value.copy(u.vp.value);
  };
  const gm=grade.material;
  Object.assign(grade.uniforms,{lensFx:{value:new T.Vector3()},clockFx:{value:0}});
  gm.fragmentShader='uniform vec3 lensFx; uniform float clockFx; '+gm.fragmentShader
    .replace('vec3 wt = -amp * sharp * 0.2;','vec3 wt = -amp * sharp * 0.12;')
    .replace('c *= mix(vec3(0.95, 0.99, 1.07), vec3(1.05, 1.0, 0.93), smoothstep(0.1, 0.85, l));','c *= mix(vec3(0.985, 0.994, 1.014), vec3(1.015, 1.005, 0.99), smoothstep(0.12, 0.88, l));')
    .replace('void main(){ vec4 t = texture2D(tDiffuse, vUv);',()=>`
    vec4 spatial(vec2 uv){
      if(lensFx.z<.5)return texture2D(tDiffuse,uv);
      vec2 p=uv/texel-.5, f=fract(p), m=1.-f;
      vec2 a=m*m*m/6., b=(3.*f*f*f-6.*f*f+4.)/6., d=f*f*f/6., c=1.-a-b-d;
      vec2 g=a+b, l=(floor(p)-.5+b/g)*texel, h=(floor(p)+1.5+d/(c+d))*texel;
      return mix(mix(texture2D(tDiffuse,h),texture2D(tDiffuse,vec2(l.x,h.y)),g.x),mix(texture2D(tDiffuse,vec2(h.x,l.y)),texture2D(tDiffuse,l),g.x),g.y);
    }
    void main(){vec4 t=spatial(vUv);
      if(lensFx.x>0.){vec2 shift=(vUv-.5)*texel*lensFx.x*4.;t.r=texture2D(tDiffuse,vUv+shift).r;t.b=texture2D(tDiffuse,vUv-shift).b;}
      if(lensFx.y>0.)t.rgb+=(fract(sin(dot(vUv+clockFx,vec2(12.9898,78.233)))*43758.545)-.5)*lensFx.y*.085;
    `);
  gm.needsUpdate=true;
  return {
    reset(){valid=false;},
    frame(t,w,h,cam){camera=cam;grade.uniforms.clockFx.value=(t%1000)*.001;if(fxaa)fxaa.uniforms.resolution.value.set(1/w,1/h);},
    configure(p,reduced){
      valid=false;
      if(p.aa==='SMAA'&&!smaa){smaa=new SMAAPass(1,1);composer.insertPass(smaa,composer.passes.indexOf(grade));}
      if(p.aa==='FXAA'&&!fxaa){fxaa=new ShaderPass(FXAAShader);composer.insertPass(fxaa,composer.passes.indexOf(grade));}
      if(smaa)smaa.enabled=p.aa==='SMAA';
      if(fxaa)fxaa.enabled=p.aa==='FXAA';
      u.fx.value.set(p.contacts,+(p.indirect==='Screen bounce'),+(p.reflect==='Screen trace'),p.fog);
      u.lens.value.set(p.rays,p.flare,reduced?0:p.blur,p.focus);u.temporal.value=+(p.aa==='Temporal');
      pass.enabled=!!(u.fx.value.lengthSq()+u.lens.value.lengthSq()+u.temporal.value);
      u.trails.value=+(p.trails&&p.blur>0&&!reduced);
      if((u.temporal.value||u.trails.value)&&!history)history=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthBuffer:false});
      if(!u.temporal.value&&!u.trails.value&&history){history.dispose();history=null;}
      for(const rt of targets)if(!!rt.depthTexture!==pass.enabled){
        rt.dispose();rt.depthTexture=pass.enabled?new T.DepthTexture(rt.width,rt.height,T.UnsignedIntType):null;
      }
      grade.uniforms.lensFx.value.set(p.fringe,p.grain,+(p.spatial==='Crisp'));
      if(p.vignette>=0)grade.uniforms.vig.value=p.vignette*.0025;
    }, get active(){return pass.enabled||smaa?.enabled||fxaa?.enabled;},
    get bytes(){return (history?history.width*history.height*8:0)+(smaa?.enabled?smaa.edgesRT.width*smaa.edgesRT.height*8:0);}
  };
}

// Fixed local fixtures. No game state, networking, random() or inputs enter their transforms.
const routes=['Capital plaza','Factory lines','Skyline','Mine dust','Neon parkour','Basement'];
function fixture(){
  const stages=[], cam=new T.PerspectiveCamera(55,1,.25,30000);
  let seed=0x435457;
  const rand=()=>((seed=(Math.imul(seed,1664525)+1013904223)>>>0)/4294967296);
  const cube=new T.BoxGeometry(), agent=new T.CapsuleGeometry(.4,1,3,6);
  for(let i=0;i<6;i++){
    const scene=new T.Scene(), dark=i>=3, mat=new T.MeshStandardMaterial({roughness:.6});
    scene.background=new T.Color(dark?0x131229:0x97c4eb);
    scene.add(new T.HemisphereLight(0xffffff,0xad8cf0,dark?1:2));
    const light=new T.DirectionalLight(0xffebcf,2);light.position.set(25,45,25);scene.add(light);
    const colors=[0xedaa43,0x4dbebe,0x9584ed,0xe1688c,0xea8063,0x7bbacc];
    function batch(n,shape,material,fn){
      const mesh=new T.InstancedMesh(shape,material,n), obj=new T.Object3D();
      mesh.castShadow=mesh.receiveShadow=true;mesh.frustumCulled=false;
      for(let j=0;j<n;j++){fn(obj,j);obj.updateMatrix();mesh.setMatrixAt(j,obj.matrix);mesh.setColorAt(j,new T.Color(colors[j%6]));}
      scene.add(mesh);return mesh;
    }
    const floor=new T.Mesh(cube,new T.MeshStandardMaterial({color:dark?0x212339:0x758798}));
    floor.scale.set(200,.2,200);floor.receiveShadow=true;scene.add(floor);
    batch([120,1000,1550,460,130,210][i],cube,mat,(o,j)=>{
      if(i===2){o.position.set(0,j*3.2,0);o.scale.set(24,2.85,24);}
      else if(i===1){o.position.set((j%20-10)*2,Math.floor(j/20)*3.2,0);o.scale.set(1.8,2.5,8);}
      else if(i===4){o.position.set(6*Math.sin(j*.32),j*.2,-j*2);o.scale.set(4,.4,1.8);}
      else {const h=rand()*(i===0?18:6);o.position.set((j%2?1:-1)*(8+rand()*30),h*.5,rand()*90-45);o.scale.set(2+rand()*4,h,3);}
    });
    const actors=batch([48,500,0,500,50,32][i],i===0||i===5?agent:cube,mat,()=>{});
    if(dark){
      const neon=new T.MeshBasicMaterial({color:new T.Color(2.5,.4,3)});
      batch(80,cube,neon,(o,j)=>{o.position.set((j%2?1:-1)*6,2,-Math.floor(j/2)*3);o.scale.set(.2,3,.3);});
    }
    stages.push({scene,actors,light});
  }
  const obj=new T.Object3D();
  return {cam,stages, pose(time,g,p){
    const i=Math.min(5,Math.floor(time/10)),t=Math.floor((time-i*10)*120)/120;
    const {scene,actors,light}=stages[i];
    light.castShadow=!!g.shadow&&i!==2;
    if(light.castShadow){light.shadow.mapSize.setScalar(Math.min(2048,g.shadow));Object.assign(light.shadow.camera,{left:-35,right:35,top:35,bottom:-35,far:150});light.shadow.camera.updateProjectionMatrix();}
    actors.count=Math.floor(actors.instanceMatrix.count*(i===3?p.particles/100:1));
    for(let j=0;j<actors.count;j++){
      const a=t+j*1.73;
      obj.position.set(5*Math.sin(a),i===3?3+Math.sin(a*2)*2:1,35-j*1.5%72);
      if(i===1)obj.position.set((j%10-5)*3+Math.sin(t),Math.floor(j/10)*3.2,4.5);
      if(i===4)obj.position.set(6*Math.sin(j*.64),j*.4+1,-j*4);
      obj.scale.setScalar(i===3?.13:1);obj.updateMatrix();actors.setMatrixAt(j,obj.matrix);
    }
    actors.instanceMatrix.needsUpdate=true;
    cam.position.set(3*Math.sin(t),4,43-t*6);cam.lookAt(0,2,28-t*6);
    if(i===1){cam.position.set(10*Math.sin(t),5+t*14,18);cam.lookAt(0,5+t*14,0);}
    if(i===2){const d=100+560*t;cam.position.set(d*Math.sin(t*.314),30+270*t,d*Math.cos(t*.314));cam.lookAt(0,230*t,0);}
    if(i===4){cam.position.set(6*Math.sin(t*1.6),4+t,-10*t+5);cam.lookAt(6*Math.sin(t*1.6+1),t,-10*t-6);}
    return scene;
  },dispose(){
    for(const {scene} of stages)scene.traverse(o=>{o.geometry?.dispose();o.material?.dispose();o.shadow?.dispose();if(o.isInstancedMesh)o.dispose();});
  }};
}
function timings(gl){
  let ext=gl.getExtension('EXT_disjoint_timer_query_webgl2'), pending=[],active=null;
  return {
    reset(){pending=[];active=null;ext=gl.getExtension('EXT_disjoint_timer_query_webgl2');},
    start(frame){
      if(!ext||gl.isContextLost())return;
      if(gl.getParameter(ext.GPU_DISJOINT_EXT)){for(const [q] of pending)gl.deleteQuery(q);pending=[];}
      while(pending.length&&gl.getQueryParameter(pending[0][0],gl.QUERY_RESULT_AVAILABLE)){
        const [q,f]=pending.shift();f.gpu=gl.getQueryParameter(q,gl.QUERY_RESULT)/1e6;gl.deleteQuery(q);
      }
      if(pending.length>=8||gl.getQuery(ext.TIME_ELAPSED_EXT,gl.CURRENT_QUERY))return;
      const q=gl.createQuery();if(!q)return;
      gl.beginQuery(ext.TIME_ELAPSED_EXT,q);active=[q,frame];
    },
    end(){if(active){gl.endQuery(ext.TIME_ELAPSED_EXT);pending.push(active);active=null;}}
  };
}
function summarize(frames,duration){
  const times=frames.map(f=>f.dt).sort((a,b)=>b-a);
  const low=k=>1000/mean(times.slice(0,Math.max(1,Math.ceil(times.length*k))));
  const limits={CPU:0,GPU:0,Mixed:0,Display:0,Unknown:0};
  const n=Math.ceil(duration/500);
  for(let i=0;i<n;i++){
    const bin=frames.filter(f=>Math.floor(f.at/500)===i),valid=bin.filter(f=>f.gpu>0);
    if(!bin.length||valid.length<bin.length*.7){limits.Unknown++;continue;}
    const c=mean(valid.map(f=>f.cpu)),g=mean(valid.map(f=>f.gpu)),t=mean(valid.map(f=>f.dt));
    const key=Math.max(c,g)<t*.75?(Math.abs(t-16.67)<1||Math.abs(t-8.33)<.7?'Display':'Unknown'):g>c*1.15?'GPU':c>g*1.15?'CPU':'Mixed';
    limits[key]++;
  }
  return {fps:frames.length*1000/duration,low1:low(.01),low01:low(.001),p95:percentile(times,.95),p99:percentile(times,.99),
    stalls:times.filter(v=>v>50).length,limits:Object.fromEntries(Object.entries(limits).map(([k,v])=>[k,v*100/n])),
    scenes:routes.map((name,i)=>({name,fps:frames.filter(f=>Math.floor(f.at/10000)===i).length/10}))};
}

// Count unique source allocations without reading back GPU data.
function inventory(scene,policy,originals,apply,detail){
  const textures=new Set(),arrays=new Set(),mats=new Set();
  let bytes=0;
  function attr(a){if(a?.array)arrays.add(a.array.buffer);}
  scene.traverse(o=>{
    if(o.geometry){for(const a of Object.values(o.geometry.attributes))attr(a);attr(o.geometry.index);attr(o.instanceMatrix);attr(o.instanceColor);}
    if(o.material)for(const m of Array.isArray(o.material)?o.material:[o.material])mats.add(m);
  });
  for(const d of Object.values(detail||{}))mats.add({map:d.map?.value,normalMap:d.nor?.value});
  for(const m of mats){
    if(apply&&m.transparent&&m.side===T.DoubleSide){
      if(!originals.has(m))originals.set(m,m.forceSinglePass);
      m.forceSinglePass=policy.glass==='Single pass'||originals.get(m);
    }
    for(const key of ['map','normalMap','emissiveMap','roughnessMap','metalnessMap','aoMap','alphaMap','bumpMap','envMap']){
      const t=m[key];if(!t?.isTexture||textures.has(t)||t.isRenderTargetTexture)continue;
      textures.add(t);
      if(apply&&t.image?.width&&t.image?.height&&!t.isVideoTexture&&!t.isCompressedTexture&&!t.isDataTexture&&!t.isCubeTexture){
        const cap=policy.texture;
        const img=originals.get(t)||t.image;
        if(img instanceof HTMLImageElement||(typeof ImageBitmap!=='undefined'&&img instanceof ImageBitmap)){
          const scale=cap?Math.min(1,cap/Math.max(img.width,img.height)):1;
          if(scale<1&&Math.max(t.image.width,t.image.height)!==cap){
            const canvas=document.createElement('canvas');
            canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale));
            canvas.getContext('2d').drawImage(img,0,0,canvas.width,canvas.height);
            originals.set(t,img);t.dispose();t.image=canvas;t.needsUpdate=true;
          }else if(scale===1&&originals.has(t)){t.dispose();t.image=img;t.needsUpdate=true;originals.delete(t);}
        }
        if(t.anisotropy!==policy.af&&t.generateMipmaps){t.anisotropy=policy.af;t.needsUpdate=true;}
      }
      bytes+=(t.image?.width||0)*(t.image?.height||0)*(t.type===T.HalfFloatType?8:4)*(t.generateMipmaps?4/3:1);
    }
  }
  return {textures:bytes,geometry:[...arrays].reduce((s,b)=>s+b.byteLength,0)};
}


// Concentric directional coverage. Three orders shadow casters by light id, so
// the original sun is the outer square. Blend inward where smaller maps cover.
function coverage(scene,sun) {
  const lights=[];
  const anchor='directionalLightShadow = directionalLightShadows[ i ];';
  const chunk=T.ShaderChunk.lights_fragment_begin;
  if(chunk.includes(anchor))T.ShaderChunk.lights_fragment_begin=chunk.replace(anchor,()=>anchor+`
    #if NUM_DIR_LIGHT_SHADOWS == 2 || NUM_DIR_LIGHT_SHADOWS == 3
      {
        vec3 cc1=vDirectionalShadowCoord[1].xyz/vDirectionalShadowCoord[1].w;
        float w1=1.-smoothstep(.405,.49,max(abs(cc1.x-.5),abs(cc1.y-.5)));
        #if UNROLLED_LOOP_INDEX == 0
          directLight.color*=1.-w1;
        #elif NUM_DIR_LIGHT_SHADOWS == 2
          directLight.color*=w1;
        #else
          vec3 cc2=vDirectionalShadowCoord[2].xyz/vDirectionalShadowCoord[2].w;
          float w2=1.-smoothstep(.405,.49,max(abs(cc2.x-.5),abs(cc2.y-.5)));
          #if UNROLLED_LOOP_INDEX == 1
            directLight.color*=w1*(1.-w2);
          #else
            directLight.color*=w1*w2;
          #endif
        #endif
      }
    #endif
  `);
  let mirror=null;
  return {
    config(g,p){
      const count=chunk.includes(anchor)&&g.shadow?+p.shadows:1;
      while(lights.length+1>count){
        const l=lights.pop();scene.remove(l,l.target);l.shadow.dispose();
      }
      while(lights.length+1<count){
        const l=new T.DirectionalLight();l.castShadow=true;l.shadow.copy(sun.shadow);
        l.shadow.mapSize.setScalar(Math.min(2048,g.shadow));lights.push(l);scene.add(l,l.target);
      }
      lights.forEach((l,i)=>{
        const d=g.shdist/(i===0?2.5:6);
        Object.assign(l.shadow.camera,{left:-d,right:d,top:d,bottom:-d});l.shadow.camera.updateProjectionMatrix();
        l.shadow.radius=sun.shadow.radius;l.shadow.bias=sun.shadow.bias;l.shadow.normalBias=sun.shadow.normalBias;
        const size=Math.min(2048,g.shadow);
        if(size!==l.shadow.mapSize.x){l.shadow.dispose();l.shadow.map=null;l.shadow.mapSize.setScalar(size);}
      });
      if(p.reflect==='Planar ground'&&!mirror){
        mirror=new Reflector(new T.PlaneGeometry(100,100),{textureWidth:512,textureHeight:512,multisample:0,clipBias:.002,color:0x888888});
        mirror.rotation.x=-Math.PI/2;mirror.material.transparent=true;mirror.material.depthWrite=false;
        mirror.material.fragmentShader=mirror.material.fragmentShader.replace('blendOverlay( base.rgb, color ), 1.0','blendOverlay( base.rgb, color ), 0.16');
        scene.add(mirror);
      }else if(mirror&&p.reflect!=='Planar ground'){scene.remove(mirror);mirror.geometry.dispose();mirror.dispose();mirror=null;}
    },
    update(cam,world,deck){
      for(const l of lights){
        l.visible=sun.visible;l.intensity=sun.intensity;l.color.copy(sun.color);
        l.position.copy(sun.position);l.target.position.copy(sun.target.position);
      }
      if(mirror){
        const y=deck?.y??.012;
        mirror.visible=world&&cam.position.y>y&&cam.position.y-y<65;
        mirror.scale.setScalar(deck ? .24 : 1);
        mirror.position.set(deck?.x??cam.position.x,y,deck?.z??cam.position.z);
      }
    },
    bytes(){return lights.reduce((v,l)=>v+l.shadow.mapSize.x**2*4,mirror?512*512*12:0);}
  };
}

// Preference controller and render loop integration.
export function createGraphics(env){
  const {renderer,composer,scene,camera,sun,grade,settings,perf,ao,vm,preset,auto,save}=env;
  const gl=renderer.getContext(), timer=timings(gl), fx=effects(composer,camera,sun,grade);
  const bloom=composer.passes.find(x=>x&&typeof x.strength==='number'&&typeof x.threshold==='number'&&typeof x.radius==='number')||null;
  const shadows=coverage(scene,sun);
  const maxAF=Math.max(1,renderer.capabilities.getMaxAnisotropy()), originals=new WeakMap();
  const samples=Array.from(gl.getInternalformatParameter(gl.RENDERBUFFER,gl.RGBA16F,gl.SAMPLES)||[]);
  const maxSize=Math.min(gl.getParameter(gl.MAX_RENDERBUFFER_SIZE),gl.getParameter(gl.MAX_TEXTURE_SIZE));
  const screen=renderer.domElement, systemMotion=matchMedia('(prefers-reduced-motion: reduce)');
  let draft=null, data=null, effective={}, ratio=1, lastFrame=0, next=0, lastInfo=0, lastSample=0;
  let stats={textures:0,geometry:0}, record=[], run=null, report=null, ui=null, tab='Quick', validating=false, rollback=0, pending=0, filter='';
  let frameIndex=0, peak=0, variants='', uploaded='', lost=false;
  const baseMode=()=>settings.quality==='custom'?'Custom':settings.quality;
  const prefs=()=>draft||data;
  function sanitize(p){
    for(const [key,,opts] of fields){
      if(!(key in defaults))continue;
      if(sliders.has(key))p[key]=Number.isFinite(+p[key])?clamp(+p[key],opts[0],opts[1]):defaults[key];
      else if(opts===true)p[key]=!!p[key];
      else if(!opts.includes(p[key]))p[key]=defaults[key];
    }
    p.min=Math.min(p.min,p.max);p.af=Math.min(p.af,maxAF);
    return p;
  }
  data=sanitize({...defaults,...settings.graphics2});
  function snapshot(){
    const look=settings.look||{};
    return {...data,...env.current(),quality:baseMode(),level:env.level(),fpsCap:settings.fpsCap||0,camfx:settings.camfx!==false,life:settings.life!==false,
      exposure:look.exposure||1,grade:look.grade||'normal',fov:72+(look.fov||0)};
  }
  function reduced(){return prefs().motion==='On'||(prefs().motion==='System'&&systemMotion.matches);}
  function viewport(){
    const [a,b]=prefs().aspect.split(':').map(Number),k=a/b||innerWidth/innerHeight;
    return [Math.round(Math.min(innerWidth,innerHeight*k)),Math.round(Math.min(innerHeight,innerWidth/k))];
  }
  function resolve(g){
    const p=prefs(),v={...g};
    if(p.aa!=='Preset')v.msaa=p.aa.startsWith('MSAA')?parseInt(p.aa.slice(5)):0;
    v.msaa=v.msaa?Math.min(v.msaa,Math.max(0,...samples)):0;
    if(v.shadow>4096&&p.budget<1024)v.shadow=4096;
    if(v.shadow>maxSize)v.shadow=2**Math.floor(Math.log2(maxSize));
    if(p.surface==='Simple')v.detail=0;
    effective=v;return v;
  }
  function dimensions(g,dyn){
    const [w,h]=viewport(),p=prefs();
    const out=Math.min(devicePixelRatio||1,g.resCap||4,p.output?p.output*16/9/Math.max(w,h):4,maxSize/Math.max(w,h));
    const requested=out*g.res*(g.dyn?clamp(dyn,p.min/100,p.max/100):1);
    const perPixel=24*(1+g.msaa)+(g.bloom?9:0)+(g.ao!=='off'?30:0);
    const allowed=Math.max(1048576,Math.min(16777216,p.budget*kb*.66/perPixel));
    const ceiling=Math.min(4,maxSize/Math.max(w,h),Math.sqrt(allowed/(w*h)));
    return [w,h,Math.min(out,ceiling),Math.min(requested,ceiling)];
  }
  function resize(g,dyn){
    const [w,h,out,scale]=dimensions(g,dyn);ratio=scale;
    const pixels=out;
    const output=usesComposer()?pixels:scale;
    if(renderer.getPixelRatio()!==output)renderer.setPixelRatio(output);
    renderer.setSize(w,h,false);
    Object.assign(screen.style,{width:w+'px',height:h+'px',margin:'auto'});
    camera.aspect=w/h;camera.updateProjectionMatrix();
    composer.setPixelRatio(scale);composer.setSize(w,h);
    grade.uniforms.texel.value.set(1/(w*scale),1/(h*scale));
    fx.reset();
    return scale;
  }
  function usesComposer(){
    const p=prefs();
    return env.level()>0||effective.msaa>0||effective.bloom>0||effective.ao!=='off'||effective.sharp>0||p.spatial==='Crisp'||p.grain||p.fringe||p.vignette>0||fx.active||((draft?.grade||settings.look?.grade||'normal')!=='normal');
  }
  function configure(){
    const p=prefs();
    renderer.toneMapping=({AgX:T.AgXToneMapping,Neutral:T.NeutralToneMapping,Filmic:T.ACESFilmicToneMapping,Linear:T.LinearToneMapping})[p.tone];
    const exp=(draft?draft.exposure:settings.look?.exposure)||1;
    renderer.toneMappingExposure=({AgX:1.05,Neutral:1.04,Filmic:1.02,Linear:1.0}[p.tone]||1.05)*exp;
    const gradeMode=(draft?draft.grade:settings.look?.grade)||'normal';
    const studioGrade={off:[1,1,0],soft:[1.02,1.01,0.03],vivid:[1.22,1.06,0.11]}[gradeMode]||[1.08,1.03,0.06];
    grade.uniforms.sat.value=studioGrade[0];
    grade.uniforms.con.value=studioGrade[1];
    grade.uniforms.vig.value=studioGrade[2];
    if(bloom){
      bloom.threshold=1.04;
      bloom.radius=0.24;
      bloom.strength=(effective.bloom||0)*0.58;
    }
    if(ao)ao.blendIntensity=0.56;
    sun.shadow.radius=effective.soft?2.6:1.0;
    sun.shadow.bias=-0.00055;
    sun.shadow.normalBias=0.034;
    fx.configure(p,reduced());shadows.config(effective,p);
    const variant=[effective.soft,!!effective.shadow,p.shadows,p.tone,p.surface,p.reflect].join('/');
    if(variant!==variants){variants=variant;env.rewarm();}
    const key=[p.af,p.texture,p.glass].join('/');
    if(key!==uploaded){uploaded=key;stats=inventory(scene,p,originals,true,env.textures());}
    document.body.classList.toggle('ct-steady',reduced());
    colorAssist(p);
  }
  function apply(){
    clearTimeout(pending);
    const p=draft;if(!p)return;
    perf.dyn=clamp(perf.dyn,p.min/100,p.max/100);
    env.apply(p.level);
    updateMeter();
  }
  function accept(){
    if(!draft||run)return;
    apply();
    const p=draft;
    settings.graphics2=Object.fromEntries(Object.keys(defaults).map(k=>[k,p[k]]));
    data=sanitize({...settings.graphics2});
    settings.quality=p.quality==='Custom'?'custom':p.quality;
    if(settings.quality==='custom'){settings.gfxBase=p.level;settings.gfx=Object.fromEntries(Object.keys(preset(2)).map(k=>[k,p[k]]));}
    Object.assign(settings,{camfx:p.camfx,life:p.life,fpsCap:p.fpsCap});
    Object.assign(settings.look||={}, {fov:p.fov-72,grade:p.grade==='normal'?'':p.grade,exposure:p.exposure});
    save();close();
  }
  function close(){
    clearTimeout(pending);clearTimeout(rollback);
    if(run)stop(false);
    draft=null;filter='';
    ui.close();document.body.classList.remove('ct-studio');
    ui.querySelector('.gx-ref').width=1;
    perf.dyn=clamp(1,data.min/100,data.max/100);
    env.apply(settings.quality==='auto'?auto:settings.quality==='custom'?settings.gfxBase??2:env.id(settings.quality)??2);
    env.refresh();
  }
  function limit(now,menu){
    const p=prefs();
    if(lost||document.hidden)return false;
    if(run)return true;
    let cap=(draft?draft.fpsCap:settings.fpsCap)||Infinity;
    if(unfocused&&!ui?.open){if(!p.background)return false;cap=Math.min(cap,p.background);}
    else if(menu&&!draft&&p.menu)cap=Math.min(cap,p.menu);
    if(now<next-1)return false;
    const period=1000/cap;
    next=(now-next>period?now:next)+period;
    return true;
  }
  function memory(){
    const [w,h,out,s]=dimensions(effective,perf.dyn),px=w*h*s*s;
    const rt=usesComposer()?px*2*(12+12*effective.msaa):0;
    const post=fx.bytes+(effective.bloom?px*9:0)+(effective.ao!=='off'?px*30*(effective.aoFull?1:.25):0);
    const shadowBytes=effective.shadow**2*4+shadows.bytes();
    const total=(rt+post+shadowBytes+stats.geometry+stats.textures+w*h*out*out*8)/kb;
    return {total,textures:stats.textures/kb,geometry:stats.geometry/kb,targets:(rt+post+shadowBytes+w*h*out*out*8)/kb};
  }
  function render(now,cpuStart){
    const p=prefs(),f={dt:now-lastFrame,at:0,cpu:0,gpu:null};
    lastFrame=now;
    if(run){
      if(run.warm<6){run.t0=now;run.prev=now;}
      else if(run.warm===6){run.t0=now;run.prev=now;run.warm++;}
      const elapsed=now-run.t0;
      if(elapsed>=60000){stop(true);return;}
      const demo=run.demo,world=demo.pose(run.warm<6?run.warm*10:elapsed/1000,effective,p);
      demo.cam.aspect=camera.aspect;demo.cam.updateProjectionMatrix();
      if(run.warm<6){run.warm++;run.t0=now;}
      else if(elapsed>0){f.at=elapsed;f.dt=now-run.prev;run.prev=now;run.frames.push(f);}
      f.start=performance.now();
      timer.start(f);
      const rp=composer.passes[0], old=rp.scene, oldCam=rp.camera;
      const orig=vm.enabled, origAO=ao.enabled;
      try{
        rp.scene=world;rp.camera=demo.cam;vm.enabled=false;ao.scene=world;ao.camera=demo.cam;
        fx.frame(now,composer.renderTarget1.width,composer.renderTarget1.height,demo.cam);
        if(usesComposer())composer.render();else renderer.render(world,demo.cam);
      }finally{timer.end();rp.scene=old;rp.camera=oldCam;vm.enabled=orig;ao.enabled=origAO;ao.scene=scene;ao.camera=camera;}
      f.cpu=performance.now()-f.start;
      const text=run.warm<=6?'Preparing scenes':routes[Math.floor(elapsed/10000)]+' · '+(elapsed/1000).toFixed(1)+' / 60 s';
      ui.querySelector('.gx-time').textContent=text;
      return;
    }
    if(p.hud||draft||effective.dyn)timer.start(f);
    shadows.update(camera,env.world(),p.reflect==='Planar ground' ? env.mirrorFloor?.() : null);
    const intensity=scene.environmentIntensity,environment=scene.environment;
    const jitter=p.aa==='Temporal'&&!reduced()&&usesComposer(), proj=camera.projectionMatrix.elements;
    const x0=proj[8],y0=proj[9];
    if(jitter){
      const i=(frameIndex++)%4;
      proj[8]+=[-.75,.25,.75,-.25][i]/composer.renderTarget1.width;
      proj[9]+=[-.25,-.75,.25,.75][i]/composer.renderTarget1.height;
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
    }
    try{
      scene.environmentIntensity=intensity*p.light/100*(p.indirect==='Ambient'?.45:1);
      if(p.reflect==='Off')scene.environment=null;
      fx.frame(now,composer.renderTarget1.width,composer.renderTarget1.height,camera);
      if(usesComposer())composer.render();else {renderer.render(scene,camera);env.drawHands();}
    }finally{
      if(jitter){proj[8]=x0;proj[9]=y0;camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();}
      scene.environmentIntensity=intensity;scene.environment=environment;timer.end();}
    f.cpu=performance.now()-cpuStart;
    if(f.dt>0&&f.dt<2000)record.push(f);
    if(record.length>120)record.shift();
    if(draft&&ui.open&&ui.dataset.capture==='yes'){
      const c=ui.querySelector('canvas'),k=Math.min(1,1536/screen.width);
      c.width=screen.width*k;c.height=screen.height*k;c.getContext('2d').drawImage(screen,0,0,c.width,c.height);
      ui.dataset.capture='no';
    }
    if(now-lastInfo>450){lastInfo=now;updateMeter();}
  }
  function gpuTime(){const nums=record.slice(-60).filter(f=>f.gpu>0).map(f=>f.gpu);return nums.length>=5?percentile(nums,.9):0;}
  function adaptive(goal){
    const gpu=gpuTime(), cpu=mean(record.slice(-30).map(f=>f.cpu));
    if(!gpu)return perf.fps/goal;
    if(cpu>gpu*1.15&&perf.fps<goal*.85)return .9;
    return Math.min(perf.fps/goal,900/(gpu*goal));
  }
  function updateMeter(){
    const p=prefs();
    if(!draft&&!p.hud){overlay.hidden=true;return;}
    const t=performance.now(),gpu=gpuTime(),cpu=mean(record.slice(-30).map(f=>f.cpu));
    const rt=composer.renderTarget1;
    const line=Math.round(perf.fps)+' FPS  ·  '+cpu.toFixed(1)+' ms CPU  ·  GPU '+(gpu?gpu.toFixed(1)+' ms':'n/a')+'  ·  '+(usesComposer()?Math.floor(rt.width)+'×'+Math.floor(rt.height):screen.width+'×'+screen.height);
    overlay.hidden=!p.hud||!!draft;
    if(!overlay.hidden)overlay.textContent=line;
    if(!draft)return;
    if(t-lastSample>2200){stats=inventory(scene,p,originals,false,env.textures());lastSample=t;}
    const m=memory(),fraction=m.total/p.budget;
    peak=Math.max(peak,m.total);
    ui.querySelector('.gx-stats').textContent=line;
    ui.querySelector('.gx-budget').textContent='Est. '+Math.round(m.total)+' / '+p.budget+' MiB  ·  '+(fraction>1?'Over budget — lower shadows or scale':fraction>.8?'Tight':'Within budget');
    ui.querySelector('meter').value=Math.min(1,fraction);
    ui.querySelector('.gx-extra').textContent='Effective shadows '+effective.shadow+' px · MSAA '+effective.msaa+'× · Textures '+Math.round(m.textures)+' · geometry '+Math.round(m.geometry)+' · buffers '+Math.round(m.targets)+' MiB · peak '+Math.round(peak)+' MiB. Approximate scene allocations. Physical VRAM unknown.';
  }
  const overlay=document.createElement('div');
  overlay.style.cssText='position:fixed;z-index:100;bottom:6px;left:6px;background:#091522de;padding:6px;color:#adffe9;font:12px monospace;pointer-events:none';
  overlay.hidden=true;document.body.append(overlay);
  function invalidate(){
    record=[];lastFrame=next=0;fx.reset();
    if(run)stop(false);
  }
  document.addEventListener('visibilitychange',invalidate);
  addEventListener('resize',()=>{invalidate();if(draft){ui.dataset.capture='yes';ui.querySelector('canvas').hidden=true;}});
  let unfocused=false;
  addEventListener('blur',()=>{unfocused=true;});
  addEventListener('focus',()=>{unfocused=false;next=0;});
  screen.addEventListener('webglcontextlost',e=>{e.preventDefault();lost=true;invalidate();});
  screen.addEventListener('webglcontextrestored',()=>{lost=false;timer.reset();uploaded='';env.apply(env.level());});
  systemMotion.addEventListener?.('change',()=>configure());

  function choose(id){
    const level=id==='auto'?auto:id==='Handheld'?1:id==='Battery'?0:env.id(id);
    if(level==null)return;
    const base=preset(level);
    Object.assign(draft,id==='max'?env.max:base,{quality:id,level,aa:'Preset',min:60,max:100,spatial:'Linear',
      lod:100,af:Math.min(maxAF,[2,4,8,16,16][level]),foliage:[25,50,75,100,100][level],
      particles:[25,50,75,100,100][level],surface:level?'Standard':'Simple',texture:[512,1024,2048,4096,4096][level],
      contacts:0,rays:0,fog:0,shadows:1,indirect:'Environment',reflect:'Environment',portal:0,glass:level?'Full':'Single pass'});
    if(id==='Handheld'||id==='Battery'){
      const deck=id==='Handheld';
      Object.assign(draft,{quality:'Custom',output:720,res:deck?.9:.75,resCap:1,aa:deck?'FXAA':'Off',shdist:35,props:.65,
        bloom:deck?.2:0,target:deck?40:30,fpsCap:deck?40:30,min:deck?72:73});
    }
    perf.dyn=1;apply();paint();
  }
  function suggest(){
    const target=draft.target, m=memory(), base=report?.fps||perf.fps;
    const rate=report?Math.min(base,report.low1/.8):base;
    let level=rate<target*.65?0:rate<target*.94?Math.max(0,draft.level-1):Math.min(3,draft.level+(rate>target*1.3?1:0));
    if(m.total>draft.budget*.85)level=Math.min(level,1);
    const id=['low','medium','high','ultra'][level];
    const cpu=report&&report.limits.CPU>report.limits.GPU&&report.limits.CPU>30;
    choose(id);
    if(cpu){draft.lod=70;draft.props=.6;draft.quality='Custom';apply();paint();}
    note((report?'Benchmark':'Quick estimate')+' · '+id+' preview. '+(cpu?'Reduced model range for CPU load. ':m.total>draft.budget*.85?'Memory headroom is low. ':'')+'Run a benchmark to validate before saving.');
  }
  function start(validate=false){
    if(run)return;
    validating=validate===true;
    if(validating)suggest();
    apply();
    run={demo:fixture(),frames:[],warm:0,t0:0,prev:0};
    ui.classList.add('gx-running');ui.querySelector('canvas').hidden=true;ui.querySelector('.gx-time').textContent='Preparing scenes';
    fx.reset();
  }
  function stop(done){
    if(!run)return;
    const r=run;run=null;r.demo.dispose();
    ui.classList.remove('gx-running');fx.reset();next=0;record=[];
    if(done&&r.frames.length){
      report={...summarize(r.frames,60000),seed:'435457',duration:60,version:1,width:screen.width,height:screen.height,settings:{...draft},peakMiB:Math.round(peak)};
      try{localStorage.setItem('ct3_benchmark',JSON.stringify(report));}catch{}
      tab='Test';paint();
      const target=Math.min(draft.target,draft.fpsCap||240), pass=report.fps>=target*.97&&report.low1>=target*.8&&report.p95<=1150/target&&memory().total<=draft.budget;
      note((validating?'Recommended settings · ':'')+(pass?'Target met. Apply to save.':'Below target. Try a lower preset or FPS goal.'));
    }else note('Benchmark cancelled. No scores recorded.');
  }
  function note(text){ui.querySelector('.gx-note').textContent=text;}
  function button(text,fn,title=''){
    const b=document.createElement('button');b.type='button';b.textContent=text;b.onclick=fn;b.title=title;return b;
  }
  function row([key,name,options,tip,cost]){
    const label=document.createElement('label');label.className='gx-row';
    label.innerHTML='<span><b></b><small></small></span><div></div><em></em>';
    label.querySelector('b').textContent=name;
    label.querySelector('small').textContent=tip;
    label.querySelector('em').textContent=cost;
    const slider=sliders.has(key),select=!slider&&options!==true,c=document.createElement(select?'select':'input');
    c.setAttribute('aria-label',name);c.dataset.field=key;
    const out=document.createElement('output');
    const show=()=>{
      if(key==='fov')out.textContent=draft.fov+'° V · '+Math.round(Math.atan(Math.tan(draft.fov*Math.PI/360)*camera.aspect)*360/Math.PI)+'° H';
      else if(key==='view')out.textContent=Math.round(Math.min(1250,380*draft.view))+' m · '+clamp(Math.round(draft.view*6),4,16)+' chunks';
      else out.textContent=key==='res'?Math.round(draft.res*100)+'%':draft[key];
    };
    if(select){
      for(const v of [...new Set([...options,draft[key]])]){
        const zero={background:'Pause',output:'Auto',texture:'Original',menu:'Inherit',fpsCap:'Display',portal:'Preset',foliage:'0%',particles:'0%'};
        const option=new Option(v===0?(zero[key]||'Off'):String(v),v);
        if(key==='af'&&v>maxAF||key==='aa'&&String(v).startsWith('MSAA')&&parseInt(v.slice(5))>Math.max(0,...samples)||key==='shadow'&&v>maxSize)option.disabled=true;
        c.append(option);
      }
      c.value=draft[key];
    }else if(slider){c.type='range';[c.min,c.max,c.step]=options;c.value=draft[key];show();}
    else{c.type='checkbox';c.checked=!!draft[key];}
    c.oninput=()=>{
      draft[key]=options===true?c.checked:slider||typeof options[0]==='number'?+c.value:c.value;
      if(key==='min'&&draft.min>draft.max)draft.min=draft.max;
      if(key==='max'&&draft.max<draft.min)draft.max=draft.min;
      if(slider){c.value=draft[key];show();}
      if(key in preset(2)||['aa','texture','surface','lod','particles','foliage','glass','af','reflect','indirect','portal','contacts','rays','fog'].includes(key))draft.quality='Custom';
      clearTimeout(pending);pending=setTimeout(apply,slider?160:5);
      note('Preview only · Apply to save or Cancel to restore.');
    };
    const wrap=label.querySelector('div');wrap.append(c);if(slider)wrap.append(out);
    return label;
  }
  function paint(){
    const list=ui.querySelector('.gx-list');list.replaceChildren();list.scrollTop=0;
    for(const b of ui.querySelectorAll('nav button'))b.setAttribute('aria-pressed',String(b.textContent===tab&&!filter));
    const add=(txt,cls='p')=>{const el=document.createElement(cls);el.textContent=txt;list.append(el);return el;};
    if(filter||group[tab]){
      const rows=filter?fields.filter(([k,n,,tip])=>(k+' '+n+' '+tip).toLowerCase().includes(filter)):group[tab];
      if(!rows.length)add('No matching controls.');
      for(const r of rows)list.append(row(r));
      if(tab==='Output'&&!filter){
        add('Your browser manages the monitor, refresh rate, V-Sync and variable refresh. SDR output.');
        if(document.fullscreenEnabled)list.append(button('Toggle fullscreen',async()=>{try{if(document.fullscreenElement)await document.exitFullscreen();else await document.documentElement.requestFullscreen();}catch{note('Fullscreen was blocked by your browser.');}}));
      }
      if(tab==='Resolution'&&!filter){
        add('Scale shortcuts','h3');
        for(const [name,res] of Object.entries({'Ultra performance':.33,Performance:.5,Balanced:.59,Quality:.67,'Ultra quality':.77,'Native AA':1})){
          list.append(button(name,()=>{Object.assign(draft,{res,spatial:res===1?'Linear':'Crisp',aa:'FXAA',dyn:false,quality:'Custom'});apply();paint();}));
        }
      }
    }else if(tab==='Quick'){
      add('Quality preset','h3');
      const grid=add('','div');grid.className='gx-presets';
      for(const id of ['auto','low','medium','high','ultra','extreme','max','Handheld','Battery']){
        const b=button(id[0].toUpperCase()+id.slice(1),()=>choose(id));b.setAttribute('aria-pressed',String(draft.quality===id));grid.append(b);
      }
      add('Current profile · '+draft.quality+'   /   '+draft.target+' FPS target');
      list.append(button('Recommend settings',suggest),button('Restore defaults',()=>{Object.assign(draft,defaults,{camfx:true,life:true,fpsCap:0,fov:72,exposure:1,grade:'normal'});choose('auto');}));
      add('Live comparison','h3');
      add('Slide across the world to reveal the original frame on the left. The right side keeps rendering.');
      const slider=document.createElement('input');slider.type='range';slider.min=0;slider.max=100;slider.value=0;slider.setAttribute('aria-label','Reveal original frame');slider.style.width='100%';
      slider.oninput=()=>split(+slider.value);list.append(slider);
      add('The 60-second test uses a private scene. No gameplay actions are sent by the test.');
    }else{
      add('Performance test','h3');add('Six scripted 10-second scenes. Keep this window visible. The game stays online. Results reflect browser pacing and this synthetic workload.');
      list.append(button('Run 60 s benchmark',start),button('Recommend settings',suggest),button('Auto-detect & test · 60 s',()=>start(true)));
      if(report){
        add('Latest result','h3');
        add(report.fps.toFixed(1)+' FPS average · '+report.low1.toFixed(1)+' FPS 1% low · '+report.low01.toFixed(1)+' FPS 0.1% low');
        add('P95 '+report.p95.toFixed(1)+' ms · P99 '+report.p99.toFixed(1)+' ms · '+report.stalls+' frames over 50 ms');
        add(report.limits.Unknown===100?'GPU timing unavailable. CPU and GPU shares unknown.':Object.entries(report.limits).map(([k,v])=>k+' '+v.toFixed(1)+'%').join(' · '));
        for(const s of report.scenes){const line=add(s.name+' · '+s.fps.toFixed(1)+' FPS','div');line.className='gx-chart';line.style.setProperty('--w',Math.min(100,s.fps/report.settings.target*100)+'%');}
        list.append(button('Export JSON',()=>{const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(report,null,2)],{type:'application/json'}));a.download='crazy-tycoon-benchmark.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),2000);}));
      }
      add('Diagnostics','h3');add(env.gpu+' · WebGL 2 · max '+maxSize+' px · '+maxAF+'× AF');
      add('Programs '+(renderer.info.programs?.length||0)+' · '+renderer.info.memory.textures+' textures · '+renderer.info.memory.geometries+' geometries');
      add('Shader warm-up · '+env.warm()+' · '+(parallel?'parallel linking':'staged linking'));
      add('Hardware VRAM, driver settings and proprietary frame generation are unavailable through this renderer.');
    }
  }
  function split(v){
    const c=ui.querySelector('canvas');c.hidden=!v;c.style.clipPath='inset(0 '+(100-v)+'% 0 0)';
    ui.querySelector('.gx-divider').style.left=v+'%';ui.querySelector('.gx-divider').hidden=!v;
  }
  function open(){
    if(draft)return;
    if(!ui){
      const style=document.createElement('style');style.textContent=styles;document.head.append(style);
      ui=document.createElement('dialog');ui.id='graphicsStudio';
      ui.innerHTML=`<canvas class="gx-ref" hidden></canvas><i class="gx-divider" hidden></i><div class="gx-panel">
        <header><div><small>CRAZY TYCOON   /   DISPLAY</small><h2>Graphics</h2></div><button class="gx-preview">Compare</button></header>
        <div class="gx-stats"></div><details><summary class="gx-budget"></summary><div class="gx-extra"></div></details>
        <meter min="0" low=".8" high=".94" optimum=".4" max="1" aria-label="Estimated graphics memory"></meter>
        <nav></nav><input type="search" placeholder="Find a graphics setting" aria-label="Search graphics">
        <div class="gx-list"></div><div class="gx-note" role="status"></div><footer></footer></div>
        <div class="gx-bar"><span class="gx-time"></span><input type="range" min="0" max="100" value="50" aria-label="Compare original and preview"><button>Back</button></div>`;
      document.body.append(ui);
      for(const name of ['Quick',...Object.keys(group),'Test'])ui.querySelector('nav').append(button(name,()=>{filter='';ui.querySelector('input[type=search]').value='';tab=name;split(0);paint();}));
      ui.querySelector('input[type=search]').oninput=e=>{filter=e.target.value.trim().toLowerCase();paint();};
      ui.querySelector('.gx-preview').onclick=()=>{ui.classList.add('gx-wide');ui.querySelector('.gx-time').textContent='Original / Live';split(+ui.querySelector('.gx-bar input').value);};
      ui.querySelector('.gx-bar input').oninput=e=>split(+e.target.value);
      const back=()=>{if(run)stop(false);else if(ui.classList.contains('gx-wide')){ui.classList.remove('gx-wide');split(0);}else close();};
      ui.querySelector('.gx-bar button').onclick=back;
      ui.oncancel=e=>{e.preventDefault();back();};
      ui.querySelector('footer').append(button('Cancel',close),button('Revert',()=>{draft=snapshot();apply();paint();note('Saved preferences restored.');}),button('Apply',()=>{
        if(rollback){accept();rollback=0;return;}
        if(draft.aspect===data.aspect&&draft.output===data.output){accept();return;}
        const b=ui.querySelector('footer button:last-child');b.textContent='Keep changes';note('Confirm the new display in 15 seconds or it will revert.');
        rollback=setTimeout(()=>{rollback=0;close();},15000);
      }));
      addEventListener('keydown',e=>{if(ui.open){e.stopImmediatePropagation();if(e.key==='Escape'){e.preventDefault();back();}}},true);
    }
    try{const saved=JSON.parse(localStorage.getItem('ct3_benchmark'));if(saved?.version===1&&saved.scenes?.length===6&&Number.isFinite(saved.fps))report=saved;}catch{}
    draft=snapshot();tab='Quick';peak=0;rollback=0;
    ui.querySelector('input[type=search]').value='';ui.querySelector('footer button:last-child').textContent='Apply';
    document.body.classList.add('ct-studio');ui.showModal();ui.dataset.capture='yes';split(0);paint();note('Live preview · Changes stay local until applied.');updateMeter();
  }
  // Three r170 programs expose a nonblocking completion poll on KHR_parallel_shader_compile.
  const parallel=gl.getExtension('KHR_parallel_shader_compile');
  let waiting=[];
  function afterCompile(){
    if(parallel)waiting=(renderer.info.programs||[]).filter(p=>p.isReady&&!p.isReady());
  }
  function canWarm(){
    if(!parallel)return true;
    waiting=waiting.filter(p=>p.program&&p.isReady&&!p.isReady());
    return waiting.length<4;
  }
  return {open,render,limit,resize,configure,resolve,adaptive,viewport,invalidate,canWarm,afterCompile,
    get testing(){return !!run;},get editing(){return !!draft;},get work(){return draft;},
    get policy(){return prefs();},get reduced(){return reduced();},get shake(){return reduced()?0:prefs().shake/100;},
    get floor(){return Math.min(prefs().min/100,prefs().max/100);},get ceiling(){return prefs().max/100;},
    get scale(){return ratio;},get goal(){return Math.min(prefs().target,(draft?.fpsCap??settings.fpsCap)||240);}
  };
}

function colorAssist(p){
  // Shift confusing channels toward a distinct third channel. Apply equally to DOM and canvas.
  let svg=document.getElementById('ctVision');
  if(!svg){
    svg=document.createElementNS('http://www.w3.org/2000/svg','svg');svg.id='ctVision';
    svg.setAttribute('width','0');svg.setAttribute('height','0');svg.style.position='absolute';
    svg.innerHTML='<filter id="ctContrast" color-interpolation-filters="sRGB"><feColorMatrix type="matrix"/></filter>';
    document.body.append(svg);
  }
  const k=p.strength/100;
  const colors={Protanopia:[1,0,0,0,0,k*.55,1-k*.55,0,0,0,k*.5,-k*.5,1,0,0],
    Deuteranopia:[1-k*.5,k*.5,0,0,0,0,1,0,0,0,-k*.65,k*.65,1,0,0],
    Tritanopia:[1,-k*.5,k*.5,0,0,0,1-k*.45,k*.45,0,0,0,0,1,0,0]};
  if(colors[p.assist])svg.querySelector('feColorMatrix').setAttribute('values',[...colors[p.assist],0,0,0,1,0].join(' '));
  document.documentElement.style.filter=colors[p.assist]&&k?'url(#ctContrast)':'';
}
const styles=`
body.ct-studio #modal,body.ct-studio #hud,body.ct-studio #touchUI{visibility:hidden!important}
body.ct-steady *,body.ct-steady *::before,body.ct-steady *::after{scroll-behavior:auto!important;transition-duration:0s!important;animation-duration:.001ms!important;animation-iteration-count:1!important}
#graphicsStudio{position:fixed;inset:0;width:100%;height:100%;max-width:none;max-height:none;border:0;margin:0;padding:0;color:#eff6ff;background:transparent;overflow:hidden;text-align:left;font:14px/1.4 system-ui,sans-serif}
#graphicsStudio::backdrop{background:#040a1215}
#graphicsStudio *{box-sizing:border-box}
#graphicsStudio [hidden]{display:none!important}
#graphicsStudio .gx-panel{position:absolute;inset:14px auto 14px 14px;width:min(474px,calc(100% - 28px));display:flex;flex-direction:column;gap:9px;padding:18px;background:linear-gradient(160deg,rgba(20,31,46,.94),rgba(11,18,30,.96));backdrop-filter:blur(14px) saturate(1.12);border-radius:16px;border:1px solid rgba(255,255,255,.14);box-shadow:inset 0 1px 0 rgba(255,255,255,.1),0 18px 54px rgba(2,7,18,.58)}
#graphicsStudio header,#graphicsStudio footer,#graphicsStudio .gx-bar{display:flex;align-items:center;justify-content:space-between;gap:8px}
#graphicsStudio header small{color:#73ebcd;font:bold 10px monospace;letter-spacing:2px}
#graphicsStudio h2{margin:2px 0;font:800 26px/1.1 system-ui;color:white}
#graphicsStudio h3{font-size:16px;margin:10px 0;color:#f9fbff}
#graphicsStudio button,#graphicsStudio input,#graphicsStudio select{font:600 13px system-ui;accent-color:#55edc7;border-radius:9px;color:#eef6ff;background:#20354e;border:1px solid #a5d1ff35;min-height:36px;padding:6px 10px;max-width:100%;cursor:pointer}
#graphicsStudio input[type=range]{padding:0;width:100%;min-height:25px}
#graphicsStudio input[type=checkbox]{width:20px}
#graphicsStudio input[type=search]{cursor:text;width:100%;background:#0b1727}
#graphicsStudio input::placeholder{color:#9fb3cf}
#graphicsStudio button:hover{filter:brightness(1.2)}
#graphicsStudio button[aria-pressed=true],#graphicsStudio footer button:last-child{background:#64edc4;color:#062d2c}
#graphicsStudio nav{display:flex;gap:4px;flex-wrap:wrap}
#graphicsStudio nav button{flex:1;padding:5px 7px}
#graphicsStudio .gx-list{flex:1;overflow-y:auto;overscroll-behavior:contain;padding:0 7px 10px 0;scrollbar-color:#456589 #0c1d2d;scrollbar-width:thin}
#graphicsStudio .gx-list p,#graphicsStudio .gx-extra,#graphicsStudio .gx-note{font-size:12px;color:#bed0e5;margin:4px 0}
#graphicsStudio .gx-list button{margin:2px}
#graphicsStudio .gx-presets{display:grid;grid-template-columns:repeat(3,1fr)}
#graphicsStudio .gx-row{display:grid;grid-template-columns:1.4fr 1fr;column-gap:12px;align-items:center;padding:12px 0;border-bottom:1px solid #93c1e529}
#graphicsStudio .gx-row small{display:block;color:#bdcce2;line-height:1.4;margin:4px 0}
#graphicsStudio .gx-row em{font:11px monospace;color:#f9cc79}
#graphicsStudio .gx-row div{text-align:right;min-width:0}
#graphicsStudio output{color:#7ef1d3;font-size:12px}
#graphicsStudio meter{width:100%;height:12px;margin-top:-8px}
#graphicsStudio .gx-stats,#graphicsStudio summary{font:12px/1.35 monospace;color:#a6f8de;cursor:pointer}
#graphicsStudio footer button{flex:1;min-height:42px}
#graphicsStudio .gx-bar{display:none;position:absolute;bottom:max(14px,env(safe-area-inset-bottom));left:50%;transform:translateX(-50%);max-width:96%;padding:10px;background:#0b1727ee;border-radius:12px;white-space:nowrap}
#graphicsStudio.gx-wide .gx-panel,#graphicsStudio.gx-running .gx-panel,#graphicsStudio.gx-running .gx-bar input{display:none}
#graphicsStudio.gx-wide .gx-bar,#graphicsStudio.gx-running .gx-bar{display:flex}
#graphicsStudio .gx-ref{position:absolute;inset:0;margin:auto;width:100%;height:100%;object-fit:contain;background:#050a13}
#graphicsStudio .gx-divider{position:absolute;top:0;bottom:0;border-left:2px solid #73ebcd}
#graphicsStudio .gx-chart{padding:5px 9px;margin:5px 0;background:linear-gradient(to right,#205664 var(--w),#182d44 var(--w));border-radius:6px}
@media(max-width:600px),(max-height:640px){#graphicsStudio .gx-panel{inset:0 auto 0 0;width:min(460px,100%);padding:max(10px,env(safe-area-inset-top)) 12px max(10px,env(safe-area-inset-bottom));border-radius:0;gap:5px}#graphicsStudio button{min-height:40px}#graphicsStudio nav button{font-size:12px}#graphicsStudio .gx-bar{white-space:normal;width:94%}}
@media(max-height:560px){#graphicsStudio .gx-panel{overflow:auto;display:block}#graphicsStudio .gx-list{overflow:visible}#graphicsStudio nav{margin:8px 0}#graphicsStudio footer{position:sticky;bottom:0;background:#091321;padding:4px}}
`;

