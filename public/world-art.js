// ===== Tower workshop. Shared, metre-scaled surface atlases, generated once per client.
// Canvas origin is the NW corner. The slab extends 20 cm beyond the walls.
export function workshopDeck(g, w, h, lines) {
  g.scale(w/24, h/24);
  const rect = (x,y,a,b,c) => { g.fillStyle=c; g.fillRect(x,y,a,b); };
  rect(0,0,24,24,'#95a9bd');
  // A darker aisle separates the two banks. Keep all text clear of console interaction pads.
  rect(10,0,4,24,'#768ba2');
  for (const x of [10,13.8]) {
    rect(x,0,.20,24,'#293951');
    rect(x+.06,0,.075,24,'#f5b13f');
    for(let z=.3;z<24;z+=2) rect(x+.05,z,.095,.46,'#b6edff');
  }
  for(let z=2;z<24;z+=4) {
    g.strokeStyle='#bbd3dc';g.lineWidth=.105;
    for(const k of [0,.27]){
      g.beginPath();g.moveTo(11.56,z+k);g.lineTo(12,z+k-.22);g.lineTo(12.44,z+k);g.stroke();
    }
  }
  for(const [bank,x] of lines.X0.entries()) for (const [bay,row] of lines.ROWS.entries()) {
    const y=row+.5, a=x-.12, len=lines.LEN+.24;
    rect(a,y-.75,len,1.5,'#526678');
    for(const edge of [y-.78,y+.73]){
      rect(a,edge,len,.055,'#efab48');
      for(let i=0;i<9;i++)rect(x+i+.42,edge-.025,.16,.105,'#293949');
    }
    for(const end of [a,a+len-.65]){
      for(let i=0;i<4;i++){
        g.save();g.translate(end+.12+i*.135,y+.55);g.transform(1,0,-.42,1,0,0);
        rect(0,0,.075,.17,'#ffbf48');g.restore();
      }
    }
    g.fillStyle='#dee8e8';g.font='900 0.52px Arial';g.textAlign='center';
    g.fillText((bank?'B':'A')+'–0'+(bay+1),x+lines.LEN-1.25,y+1.48);
    rect(x+1.8,y+1.22,4.9,.044,'#d2e1eb');
  }
  // Bake broad light pools and wall occlusion so they survive the handheld graphics preset.
  for(let y=2;y<24;y+=4)for(let x=2;x<24;x+=4){
    const p=g.createRadialGradient(x,y,0,x,y,2.7);
    p.addColorStop(0,'rgba(226,245,255,.29)');p.addColorStop(1,'rgba(180,211,255,0)');
    rect(x-2.7,y-2.7,5.4,5.4,p);
  }
  for(let i=0;i<4;i++){
    const fall=g.createLinearGradient(0,0,0,1.4);
    fall.addColorStop(0,'rgba(9,17,28,.62)');fall.addColorStop(1,'rgba(9,17,28,0)');
    rect(0,0,24,1.4,fall);g.translate(24,0);g.rotate(Math.PI/2);
  }
}

// One four-metre cassette. The emissive mask drives the reflected strips as well.
export function workshopCeiling(g,w,h,light=false) {
  g.scale(w/256,h/256);
  const rect=(x,y,a,b,c)=>{g.fillStyle=c;g.fillRect(x,y,a,b);};
  rect(0,0,256,256,light?'black':'#172433');
  if(!light){
    for(const y of [6,166]){
      const p=g.createLinearGradient(0,y,0,y+84);
      p.addColorStop(0,'#28394a');p.addColorStop(.35,'#637789');p.addColorStop(1,'#34495e');
      rect(6,y,244,84,p);
      for(const x of [10,240])rect(x,y,5,84,'#223040');
      for(let x=92;x<166;x+=5)rect(x,y+29,3,26,'#1e2b36');
      for(const x of [22,230])for(const dy of [7,72])rect(x,y+dy,4,4,'#a2afbd');
    }
    rect(0,94,256,68,'#314357');rect(0,98,256,60,'#101b29');
    rect(0,100,256,2,'#ba8142');rect(0,154,256,2,'#ba8142');
    rect(20,105,216,46,'#647887');rect(23,107,210,42,'#182a3b');
  }else{
    const p=g.createRadialGradient(128,128,12,128,128,122);
    p.addColorStop(0,'#6a9bbe');p.addColorStop(.8,'#132839');p.addColorStop(1,'black');
    rect(0,0,256,256,p);
  }
  for(const x of [28,131]) for(const y of [111,130]){
    rect(x,y,97,15,light?'#a8dfff':'#7994a4');
    rect(x+2,y+2,93,11,light?'#fff5da':'#d7e8ef');
  }
  for(const x of [9,242])rect(x,119,5,18,'#ff9f29');
}

// Shipping cases and drive treads use the existing animated mesh UVs.
export function cargoSkin(g) {
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
  r(0,0,128,128,'#263447');
  r(6,6,116,116,'#c2621d');
  for(let y=10;y<119;y+=22){
    r(8,y,112,18,'#ef9030');r(8,y,112,2,'#ffcd6b');r(8,y+17,112,3,'#94411a');
  }
  for(const x of [17,97]){
    r(x-2,0,18,128,'#492917');r(x,0,14,128,'#384458');r(x,0,3,128,'#9fb6bc');
    for(const y of [11,109])r(x+5,y,6,6,'#cadbe0');
  }
  r(40,44,48,40,'#ffebc8');r(44,48,29,5,'#132031');
  for(let x=44;x<84;x+=5)r(x,59,x%3+1,18,'#253749');
}

export function driveTread(g,colour,tier) {
  const r=(x,y,w,h,c)=>{g.fillStyle=c;g.fillRect(x,y,w,h);};
  r(0,0,128,128,'#0a1019');
  for(let x=0;x<128;x+=16){
    r(x+1,0,14,128,'#25303d');r(x+1,0,2,128,'#435060');
    for(const y of [7,111]){
      r(x+3,y,10,10,'#151c23');r(x+5,y+2,6,5,'#758290');
    }
  }
  for(const y of [23,102])r(0,y,128,3,colour);
  g.strokeStyle=colour;g.lineWidth=10+tier;g.lineJoin='miter';
  for(const x of tier>=2?[19,62,104]:[31,95]){
    g.beginPath();g.moveTo(x-12,36);g.lineTo(x+10,64);g.lineTo(x-12,92);g.stroke();
  }
}

// Bright horizon strips in the reflection probe create directional highlights on brushed metal.
// These meshes are only in the occasional PMREM capture, never in the player's scene.
export function workshopProbe(T, scene) {
  const panel=new T.PlaneGeometry(1,1);
  for(const [x,y,z,w,h,r,g,b] of [
    [-22,8,6,16,2,3,5,7],[6,6,-24,19,1.2,6,4,2],
    [20,5,-6,3,10,3,4,6],[-4,12,23,16,2,4,5,6]
  ]){
    const m=new T.Mesh(panel,new T.MeshBasicMaterial({color:new T.Color(r,g,b)}));
    m.scale.set(w,h,1);m.position.set(x,y,z);m.lookAt(0,0,0);scene.add(m);
  }
}
