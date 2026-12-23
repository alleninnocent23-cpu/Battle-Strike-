
const dec=s=>{const b=atob(s),a=new Uint8Array(b.length);for(let i=0;i<b.length;i++)a[i]=b.charCodeAt(i);return a.buffer};

// ---------- baked world (warehouse): quantised arrays -> merged meshes + tiled collision meshes ----------
function loadWorld(M,tex,scene,opt){
  const b=M.bbox,bmin=[b[0],b[1],b[2]],span=[b[3]-b[0],b[4]-b[1],b[5]-b[2]];
  const mats=M.mats.map(m=>{
    const o={color:new THREE.Color(m.c[0],m.c[1],m.c[2]),side:THREE.DoubleSide,roughness:m.rough,metalness:m.metal};
    if(m.map>=0)o.map=tex(M.imgs[m.map],true);
    if(m.nrm>=0)o.normalMap=tex(M.imgs[m.nrm],false);
    if(m.mr>=0){const t=tex(M.imgs[m.mr],false);o.roughnessMap=t;o.metalnessMap=t}
    if(m.blend){o.transparent=true;o.opacity=Math.min(1,Math.max(.25,m.c[3]));o.depthWrite=false;o.roughness=.15;o.metalness=0}
    return new THREE.MeshStandardMaterial(o)});
  const TILE=opt&&opt.tile||6,tiles=new Map(),tilesK=new Map(),meshes=[];
  for(const gr of M.groups){const kc=(M.mats[gr.k]&&M.mats[gr.k].kind)||0;
    const q=new Uint16Array(dec(gr.pos)),n8=new Int8Array(dec(gr.nrm)),uq=new Uint16Array(dec(gr.uv));
    const idx=gr.i32?new Uint32Array(dec(gr.idx)):new Uint16Array(dec(gr.idx));
    const cnt=q.length/3,pos=new Float32Array(cnt*3),nrm=new Float32Array(cnt*3),uv=new Float32Array(cnt*2);
    for(let i=0;i<cnt;i++){for(let k=0;k<3;k++){pos[i*3+k]=q[i*3+k]/65535*span[k]+bmin[k];nrm[i*3+k]=n8[i*3+k]/127}
      uv[i*2]=uq[i*2]/65535*gr.uvsc[0]+gr.uvmin[0];uv[i*2+1]=uq[i*2+1]/65535*gr.uvsc[1]+gr.uvmin[1]}
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(pos,3));geo.setAttribute('normal',new THREE.BufferAttribute(nrm,3));
    geo.setAttribute('uv',new THREE.BufferAttribute(uv,2));geo.setIndex(new THREE.BufferAttribute(idx,1));
    const mesh=new THREE.Mesh(geo,mats[gr.k]);mesh.castShadow=!mats[gr.k].transparent;mesh.receiveShadow=true;scene.add(mesh);meshes.push(mesh);
    for(let i=0;i<idx.length;i+=3){
      const a=idx[i]*3,c=idx[i+1]*3,d=idx[i+2]*3;
      const k=Math.floor((pos[a]+pos[c]+pos[d])/3/TILE)+','+Math.floor((pos[a+2]+pos[c+2]+pos[d+2])/3/TILE);
      let t=tiles.get(k);if(!t){t=[];tiles.set(k,t)}let tk=tilesK.get(k);if(!tk){tk=[];tilesK.set(k,tk)}tk.push(kc);
      t.push(pos[a],pos[a+1],pos[a+2],pos[c],pos[c+1],pos[c+2],pos[d],pos[d+1],pos[d+2]);
    }
  }
  const colMat=new THREE.MeshBasicMaterial({side:THREE.DoubleSide}),solids=[];
  for(const [key,arr] of tiles){const geo=new THREE.BufferGeometry();geo.setAttribute('position',new THREE.Float32BufferAttribute(arr,3));geo.userData.k=Uint8Array.from(tilesK.get(key));solids.push(new THREE.Mesh(geo,colMat))}
  return {solids,meshes,box:new THREE.Box3(new THREE.Vector3(b[0],b[1],b[2]),new THREE.Vector3(b[3],b[4],b[5]))};
}

// ---------- glTF (skinned) template: parse once, instantiate many ----------
function prepGLTF(g,tex){
  const buf=dec(g.buffers[0].uri.split(',')[1]);
  const TA={5120:Int8Array,5121:Uint8Array,5122:Int16Array,5123:Uint16Array,5125:Uint32Array,5126:Float32Array},NC={SCALAR:1,VEC2:2,VEC3:3,VEC4:4,MAT4:16};
  const acc=i=>{const a=g.accessors[i],bv=g.bufferViews[a.bufferView],T=TA[a.componentType],n=NC[a.type],es=T.BYTES_PER_ELEMENT,
      st=bv.byteStride||es*n,base=(bv.byteOffset||0)+(a.byteOffset||0),out=new T(a.count*n);
    if(st===es*n)out.set(new T(buf.slice(base,base+a.count*n*es)));
    else for(let k=0;k<a.count;k++)out.set(new T(buf.slice(base+k*st,base+k*st+n*es)),k*n);
    return out};
  const img=ti=>g.images[g.textures[ti].source].uri;
  const mats=g.materials.map(m=>{
    const e=(m.extensions||{}).KHR_materials_pbrSpecularGlossiness,p=m.pbrMetallicRoughness||{};
    const o={skinning:true,side:THREE.DoubleSide};
    if(e){o.color=new THREE.Color(1,1,1);o.roughness=.55;o.metalness=.1;if(e.diffuseTexture)o.map=tex(img(e.diffuseTexture.index),true)}
    else{const bc=p.baseColorFactor||[1,1,1,1];o.color=new THREE.Color(bc[0],bc[1],bc[2]);if(p.baseColorTexture)o.map=tex(img(p.baseColorTexture.index),true);
      if(p.metallicRoughnessTexture){const t=tex(img(p.metallicRoughnessTexture.index),false);o.roughnessMap=t;o.metalnessMap=t;o.roughness=p.roughnessFactor!==undefined?p.roughnessFactor:1;o.metalness=p.metallicFactor!==undefined?p.metallicFactor:1}
      else{o.roughness=p.roughnessFactor!==undefined?p.roughnessFactor:.6;o.metalness=p.metallicFactor!==undefined?p.metallicFactor:0}}
    if(m.normalTexture)o.normalMap=tex(img(m.normalTexture.index),false);
    return new THREE.MeshStandardMaterial(o)});
  const geos={};
  const geoOf=(mi,pi)=>{const k=mi+'_'+pi;if(geos[k])return geos[k];
    const p=g.meshes[mi].primitives[pi],at=p.attributes,geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.BufferAttribute(acc(at.POSITION),3));
    if(at.NORMAL!==undefined)geo.setAttribute('normal',new THREE.BufferAttribute(acc(at.NORMAL),3));
    if(at.TEXCOORD_0!==undefined)geo.setAttribute('uv',new THREE.BufferAttribute(acc(at.TEXCOORD_0),2));
    if(p.indices!==undefined)geo.setIndex(new THREE.BufferAttribute(acc(p.indices),1));
    if(at.JOINTS_0!==undefined){
      geo.setAttribute('skinIndex',new THREE.BufferAttribute(Uint16Array.from(acc(at.JOINTS_0)),4));
      const wa=g.accessors[at.WEIGHTS_0],w=Float32Array.from(acc(at.WEIGHTS_0)),d=wa.componentType===5121?255:wa.componentType===5123?65535:1;
      if(d!==1)for(let k=0;k<w.length;k++)w[k]/=d;geo.setAttribute('skinWeight',new THREE.BufferAttribute(w,4));
    }
    return geos[k]=geo};
  const ibms=(g.skins||[]).map(s=>acc(s.inverseBindMatrices));
  const joints=new Set((g.skins||[]).flatMap(s=>s.joints));
  const clips=(g.animations||[]).map(a=>new THREE.AnimationClip(a.name,-1,a.channels.map(c=>{
    const s=a.samplers[c.sampler],t=acc(s.input),v=acc(s.output),nm='n'+c.target.node+'.',P=c.target.path;
    return P==='rotation'?new THREE.QuaternionKeyframeTrack(nm+'quaternion',t,v):new THREE.VectorKeyframeTrack(nm+(P==='translation'?'position':'scale'),t,v)})));
  function instantiate(){
    const nodes=g.nodes.map((n,i)=>{
      const o=joints.has(i)?new THREE.Bone():new THREE.Group();o.name='n'+i;o.userData.nm=n.name;o.userData.hasMesh=n.mesh!==undefined;
      if(n.matrix){o.matrix.fromArray(n.matrix);o.matrix.decompose(o.position,o.quaternion,o.scale)}
      else{if(n.translation)o.position.fromArray(n.translation);if(n.rotation)o.quaternion.fromArray(n.rotation);if(n.scale)o.scale.fromArray(n.scale)}
      return o});
    g.nodes.forEach((n,i)=>(n.children||[]).forEach(c=>nodes[i].add(nodes[c])));
    const root=new THREE.Group();g.scenes[g.scene||0].nodes.forEach(i=>root.add(nodes[i]));
    const skinned=[],meshes=[];
    g.nodes.forEach((n,i)=>{if(n.mesh===undefined)return;
      g.meshes[n.mesh].primitives.forEach((p,pi)=>{const geo=geoOf(n.mesh,pi),sk=n.skin!==undefined&&geo.attributes.skinIndex;
        const m=sk?new THREE.SkinnedMesh(geo,mats[p.material]):new THREE.Mesh(geo,mats[p.material]);
        m.frustumCulled=false;nodes[i].add(m);meshes.push(m);if(sk)skinned.push([m,n.skin])})});
    root.updateMatrixWorld(true);
    const skels={};
    for(const [m,si] of skinned){const s=g.skins[si];
      if(!skels[si])skels[si]=new THREE.Skeleton(s.joints.map(j=>nodes[j]),s.joints.map((_,k)=>new THREE.Matrix4().fromArray(ibms[si],k*16)));
      m.bind(skels[si],new THREE.Matrix4())}
    const byName={};nodes.forEach(o=>{if(o.userData.nm&&!byName[o.userData.nm])byName[o.userData.nm]=o});
    return {root,nodes,byName,meshes,skinned:skinned.map(a=>a[0])};
  }
  return {instantiate,clips,mats};
}

// ---------- terrorist rig: procedural pose / walk cycle (the model only ships a T-pose) ----------
const _va=new THREE.Vector3(),_vb=new THREE.Vector3(),_qa=new THREE.Quaternion(),_qb=new THREE.Quaternion(),_qc=new THREE.Quaternion();
function aimBone(bone,child,dirW){
  bone.getWorldPosition(_va);child.getWorldPosition(_vb);_vb.sub(_va).normalize();
  _qa.setFromUnitVectors(_vb,dirW);
  bone.getWorldQuaternion(_qb);_qb.premultiply(_qa);
  bone.parent.getWorldQuaternion(_qc);_qc.invert().multiply(_qb);
  bone.quaternion.copy(_qc);bone.updateMatrixWorld(true);
}
const RIG_BONES=['hip_01','spine_012','chest_013','neck_061','L_arm_015','L_elbow_016','R_arm_00','R_elbow_039','L_leg_02','L_knee_03','R_leg_07','R_knee_08','L_ankle_04','R_ankle_09','L_foot_05','R_foot_010'];
function makeRig(inst){
  const B=inst.byName,rig={inst,B,rest:{},d:new THREE.Vector3()};
  RIG_BONES.forEach(n=>{if(B[n])rig.rest[n]={q:B[n].quaternion.clone(),p:B[n].position.clone()}});
  return rig;
}
const D3=(x,y,z,q)=>{const v=new THREE.Vector3(x,y,z).normalize();return q?v.applyQuaternion(q):v};
// st: {phase, walk 0..1, lean, aim 0..1, kick 0..1, dead 0..1}; qH = holder world quaternion
function posRig(rig,st,qH){
  const B=rig.B;
  for(const n in rig.rest){B[n].quaternion.copy(rig.rest[n].q);B[n].position.copy(rig.rest[n].p)}
  B.hip_01.position.y=rig.rest.hip_01.p.y-st.walk*1.6-0+Math.abs(Math.sin(st.phase))*st.walk*2.2;
  rig.inst.root.updateMatrixWorld(true);
  const lean=.07+st.lean*.12;
  aimBone(B.spine_012,B.chest_013,D3(0,Math.cos(lean),Math.sin(lean),qH));
  aimBone(B.chest_013,B.neck_061,D3(0,Math.cos(lean*.6),Math.sin(lean*.6),qH));
  const a=Math.max(0,Math.min(1,st.aim)),k=st.kick;
  // arms: two-handed pistol grip in front of the chest (blends to arms-down when aim=0)
  const rU=D3(-.16*a-.05,-.9+.45*a+(-.08*a),.02+.82*a,qH),rF=D3(.02*a,-.55+.62*a+k*.2,.02+.95*a,qH);
  const lU=D3(.2*a+.1,-.9+.4*a,.02+.8*a,qH),lF=D3(-.32*a,-.55+.6*a+k*.15,.02+.95*a,qH);
  if(st.dead>0){}
  aimBone(B.R_arm_00,B.R_elbow_039,rU);aimBone(B.R_elbow_039,rig.B.R_wrist_040,rF);
  aimBone(B.L_arm_015,B.L_elbow_016,lU);aimBone(B.L_elbow_016,rig.B.L_wrist_017,lF);
  // legs
  const s=Math.sin(st.phase)*st.walk,A=.55*s;
  for(const side of ['L','R']){
    const sg=side==='L'?1:-1,sw=sg*A,fw=Math.max(0,Math.cos(st.phase)*sg)*st.walk,kf=.25*st.walk+.85*fw;
    const thigh=B[side+'_leg_'+(side==='L'?'02':'07')],knee=B[side+'_knee_'+(side==='L'?'03':'08')],ank=B[side+'_ankle_'+(side==='L'?'04':'09')],foot=B[side+'_foot_'+(side==='L'?'05':'010')],toes=B[side+'_toes_'+(side==='L'?'06':'011')];
    aimBone(thigh,knee,D3(0,-Math.cos(sw),Math.sin(sw),qH));
    aimBone(knee,ank,D3(0,-Math.cos(sw-kf),Math.sin(sw-kf),qH));
    aimBone(ank,foot,D3(0,-.8,.35,qH));aimBone(foot,toes,D3(0,-.12-.2*fw,1,qH));
  }
}

// moves the holstered pistol into the right hand (call once, holder at identity)
function attachPistol(rig){
  const B=rig.B,P=B.pistolow;if(!P||!B.R_wrist_040)return;
  posRig(rig,{phase:0,walk:0,lean:0,aim:1,kick:0},new THREE.Quaternion());
  rig.inst.root.updateMatrixWorld(true);
  const bb=n=>B[n]?new THREE.Box3().setFromObject(B[n]):null,ctr=b=>b.getCenter(new THREE.Vector3());
  const slide=bb('slide'),trig=bb('trigger'),clip=bb('clip'),all=new THREE.Box3().setFromObject(P);
  const sz=slide.getSize(new THREE.Vector3()),ax=[new THREE.Vector3(1,0,0),new THREE.Vector3(0,1,0),new THREE.Vector3(0,0,1)];
  const fi=sz.x>sz.y&&sz.x>sz.z?0:sz.y>sz.z?1:2;let fw=ax[fi].clone();if(ctr(slide).sub(ctr(trig)).dot(fw)<0)fw.negate();
  let up=ctr(slide).sub(ctr(clip));up.sub(fw.clone().multiplyScalar(up.dot(fw))).normalize();
  const frame=(f,u)=>new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(u,f),u,f));
  const wp=new THREE.Vector3(),el=new THREE.Vector3(),wl=new THREE.Vector3();
  B.R_wrist_040.getWorldPosition(wp);B.R_elbow_039.getWorldPosition(el);B.L_wrist_017.getWorldPosition(wl);
  const F=wp.clone().sub(el).normalize(),U=new THREE.Vector3(0,1,0);U.sub(F.clone().multiplyScalar(U.dot(F))).normalize();
  const delta=frame(F,U).multiply(frame(fw,up).invert());
  const pWorldQ=new THREE.Quaternion(),pWorldP=new THREE.Vector3(),pWorldS=new THREE.Vector3();P.matrixWorld.decompose(pWorldP,pWorldQ,pWorldS);
  const target=wp.clone().add(F.clone().multiplyScalar(7.5)).add(U.clone().multiplyScalar(2.5)).add(wl.clone().sub(wp).multiplyScalar(.2));
  const newQ=delta.clone().multiply(pWorldQ),newP=target.clone().add(pWorldP.clone().sub(ctr(all)).applyQuaternion(delta));
  const world=new THREE.Matrix4().compose(newP,newQ,pWorldS);
  B.R_wrist_040.updateMatrixWorld(true);
  const local=new THREE.Matrix4().copy(B.R_wrist_040.matrixWorld).invert().multiply(world);
  B.R_wrist_040.add(P);P.matrix.copy(local);P.matrix.decompose(P.position,P.quaternion,P.scale);P.updateMatrixWorld(true);
  rig.gunLocal=new THREE.Vector3(0,0,0);rig.muzzleNode=B.slide;rig.gunFwd=fw.clone();
}

// ---------- viewmodel fitting (rifle by part names, pistol by skinned bounds) ----------
function trimClip(c){const ts=c.tracks.flatMap(t=>[t.times[0],t.times[t.times.length-1]]);
  const f0=Math.max(0,Math.floor(Math.min(...ts)*30)-1),f1=Math.ceil(Math.max(...ts)*30)+2;return THREE.AnimationUtils.subclip(c,c.name,f0,f1,30)}
function fitRifle(inst,mixer,acts,pivot,vm,C){
  const V=THREE.Vector3,gun=inst.root;
  if(acts.Draw){acts.Draw.play();acts.Draw.time=acts.Draw.getClip().duration;mixer.update(0)}
  gun.updateMatrixWorld(true);
  const find=n=>{let o=null;gun.traverse(x=>{if(!o&&x.userData.hasMesh&&x.userData.nm===n)o=x});return o};
  const main=find('Main_M4_D_0'),mag=find('Mag1_M4_D_0'),trig=find('Trigger_M4_D_0');
  let f=new V(0,0,1),u=new V(0,1,0),len=.87;
  if(main&&mag&&trig){
    const ctr=o=>new THREE.Box3().setFromObject(o).getCenter(new V()),sz=new THREE.Box3().setFromObject(main).getSize(new V());
    const ax=[new V(1,0,0),new V(0,1,0),new V(0,0,1)],fi=sz.x>sz.y&&sz.x>sz.z?0:sz.y>sz.z?1:2;
    f=ax[fi].clone();if(ctr(mag).sub(ctr(trig)).dot(f)<0)f.negate();
    const d=ctr(main).sub(ctr(mag));let ui=0,best=-1;for(let i=0;i<3;i++)if(i!==fi&&Math.abs(d.getComponent(i))>best){best=Math.abs(d.getComponent(i));ui=i}
    u=ax[ui].clone();if(d.dot(u)<0)u.negate();len=Math.max(sz.x,sz.y,sz.z);
  }
  const Bm=new THREE.Matrix4().makeBasis(new V().crossVectors(f,u),u,f.clone().negate());
  const q=new THREE.Quaternion().setFromRotationMatrix(Bm.clone().transpose());
  q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(C.pitch,C.yaw,0)));
  pivot.quaternion.copy(q);pivot.scale.setScalar(C.len/len);
  vm.position.set(0,0,0);vm.updateMatrixWorld(true);
  const bc=main?new THREE.Box3().setFromObject(main).getCenter(new V()):new V();
  vm.position.set(C.pos[0],C.pos[1],C.pos[2]).sub(bc);
  let muzzle=new V(0,0,-.4);
  if(main){vm.updateMatrixWorld(true);const pts=[],v=new V();let minZ=1e9;
    main.traverse(o=>{if(!o.isMesh)return;o.updateWorldMatrix(true,false);const pa=o.geometry.attributes.position;
      for(let i=0;i<pa.count;i++){v.fromBufferAttribute(pa,i).applyMatrix4(o.matrixWorld);pts.push(v.x,v.y,v.z);if(v.z<minZ)minZ=v.z}});
    const s=new V();let n=0;for(let i=0;i<pts.length;i+=3)if(pts[i+2]<minZ+.03){s.x+=pts[i];s.y+=pts[i+1];s.z+=pts[i+2];n++}
    if(n)muzzle=s.divideScalar(n).sub(vm.position)}
  let sx=0,top=0;if(main){vm.updateMatrixWorld(true);const bb=new THREE.Box3().setFromObject(main);sx=(bb.min.x+bb.max.x)/2;top=bb.max.y}
  if(acts.Draw)acts.Draw.reset();
  return {muzzle,sx,top};
}
function skinBox(m){const b=new THREE.Box3(),v=new THREE.Vector3(),pa=m.geometry.attributes.position;
  for(let i=0;i<pa.count;i+=2){v.fromBufferAttribute(pa,i);m.boneTransform(i,v);v.applyMatrix4(m.matrixWorld);b.expandByPoint(v)}return b}
function fitPistol(inst,mixer,acts,pivot,vm,C){
  const V=THREE.Vector3,a=acts.Aim_Idle;if(a){a.play();a.time=.2;mixer.update(0)}
  inst.root.updateMatrixWorld(true);
  const pb=skinBox(inst.skinned[0]),gb=skinBox(inst.skinned[1]),sz=pb.getSize(new V()),pc=pb.getCenter(new V());
  const ax=[new V(1,0,0),new V(0,1,0),new V(0,0,1)],fi=sz.x>sz.y&&sz.x>sz.z?0:sz.y>sz.z?1:2;
  let f=ax[fi].clone();if(pc.clone().sub(gb.getCenter(new V())).dot(f)<0)f.negate();
  let u=new V(0,1,0);u.sub(f.clone().multiplyScalar(u.dot(f)));if(u.lengthSq()<1e-4)u.set(0,0,1);u.normalize();
  const Bm=new THREE.Matrix4().makeBasis(new V().crossVectors(f,u),u,f.clone().negate());
  const q=new THREE.Quaternion().setFromRotationMatrix(Bm.clone().transpose());
  q.premultiply(new THREE.Quaternion().setFromEuler(new THREE.Euler(C.pitch,C.yaw,0)));
  pivot.quaternion.copy(q);pivot.scale.setScalar(C.len/Math.max(sz.x,sz.y,sz.z));
  vm.position.set(0,0,0);vm.updateMatrixWorld(true);
  const bc=skinBox(inst.skinned[0]).getCenter(new V());vm.position.set(C.pos[0],C.pos[1],C.pos[2]).sub(bc);vm.updateMatrixWorld(true);
  const bb=skinBox(inst.skinned[0]);
  const muzzle=new V((bb.min.x+bb.max.x)/2,bb.max.y-(bb.max.y-bb.min.y)*.25,bb.min.z).sub(vm.position);
  if(a)a.reset();
  return {muzzle,sx:(bb.min.x+bb.max.x)/2,top:bb.max.y};
}

// ---------- post-processing: bloom, FXAA, motion blur, ACES, grade, vignette, grain ----------
function createPost(ren){
  const isGL2=ren.capabilities.isWebGL2,has=n=>{try{return !!ren.extensions.has(n)}catch(e){return false}};
  const hdr=isGL2&&(has('EXT_color_buffer_float')||has('EXT_color_buffer_half_float'));
  const typ=hdr?THREE.HalfFloatType:THREE.UnsignedByteType;
  const opt=d=>({minFilter:THREE.LinearFilter,magFilter:THREE.LinearFilter,format:THREE.RGBAFormat,type:typ,depthBuffer:d,stencilBuffer:false});
  const VS='varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.0,1.0);}';
  const FS_BRIGHT='uniform sampler2D tDiffuse;uniform vec2 uTexel;uniform float uThr;varying vec2 vUv;'+
   'void main(){vec3 c=texture2D(tDiffuse,vUv).rgb*0.4;'+
   'c+=(texture2D(tDiffuse,vUv+uTexel*vec2(-1.0,-1.0)).rgb+texture2D(tDiffuse,vUv+uTexel*vec2(1.0,-1.0)).rgb+texture2D(tDiffuse,vUv+uTexel*vec2(-1.0,1.0)).rgb+texture2D(tDiffuse,vUv+uTexel*vec2(1.0,1.0)).rgb)*0.15;'+
   'float br=dot(c,vec3(0.2126,0.7152,0.0722));float soft=0.6;float k=max(br-uThr,0.0);k=(k*k)/(soft+k);gl_FragColor=vec4(c*k/(br+0.001),1.0);}';
  const FS_BLUR='uniform sampler2D tDiffuse;uniform vec2 uDir;varying vec2 vUv;'+
   'void main(){vec3 c=texture2D(tDiffuse,vUv).rgb*0.227027;'+
   'c+=(texture2D(tDiffuse,vUv+uDir).rgb+texture2D(tDiffuse,vUv-uDir).rgb)*0.1945946;'+
   'c+=(texture2D(tDiffuse,vUv+uDir*2.0).rgb+texture2D(tDiffuse,vUv-uDir*2.0).rgb)*0.1216216;'+
   'c+=(texture2D(tDiffuse,vUv+uDir*3.0).rgb+texture2D(tDiffuse,vUv-uDir*3.0).rgb)*0.054054;'+
   'c+=(texture2D(tDiffuse,vUv+uDir*4.0).rgb+texture2D(tDiffuse,vUv-uDir*4.0).rgb)*0.016216;gl_FragColor=vec4(c,1.0);}';
  const FS_COMP=[
   'uniform sampler2D tScene;uniform sampler2D tBloom;uniform sampler2D tDepth;uniform mat4 uInvVP;uniform mat4 uPrevVP;uniform vec2 uNF;uniform float uShutter;uniform float uMBDepth;uniform vec2 uTexel;uniform vec2 uRes;uniform vec2 uMB;',
   'uniform float uTime,uBloom,uExp,uVig,uGrain,uCA,uSat,uCon,uSharp,uRad,uAA,uHurt;varying vec2 vUv;',
   'vec3 dcd(vec3 c){',' #ifdef SRGB_IN',' return pow(max(c,vec3(0.0)),vec3(2.2));',' #else',' return c;',' #endif','}',
   'vec3 tx(vec2 p){return dcd(texture2D(tScene,clamp(p,vec2(0.001),vec2(0.999))).rgb);}',
   'float lin(float d){float z=d*2.0-1.0;return 2.0*uNF.x*uNF.y/(uNF.y+uNF.x-z*(uNF.y-uNF.x));}',
   'vec3 cmp(vec3 c){return c/(1.0+max(max(c.r,c.g),c.b));}',
   'vec3 ucmp(vec3 c){return c/max(1.0-max(max(c.r,c.g),c.b),0.02);}',
   // Improved ACES fitted curve (Narkowicz)
   'vec3 aces(vec3 x){return clamp((x*(2.51*x+0.03))/(x*(2.43*x+0.59)+0.14),0.0,1.0);}',
   'float hsh(vec2 p){return fract(sin(dot(p,vec2(12.9898,78.233)))*43758.5453);}',
   'float hsh2(vec2 p){return fract(sin(dot(p,vec2(26.6515,9.12731)))*21343.7041);}',
   'vec3 gBlur;',
   // Higher-quality FXAA-style edge AA
   'vec3 aaFetch(vec2 uv){',
   ' vec3 mid=cmp(tx(uv));',
   ' vec3 nw=cmp(tx(uv+vec2(-1.0,-1.0)*uTexel));vec3 ne=cmp(tx(uv+vec2(1.0,-1.0)*uTexel));',
   ' vec3 sw=cmp(tx(uv+vec2(-1.0,1.0)*uTexel));vec3 se=cmp(tx(uv+vec2(1.0,1.0)*uTexel));',
   ' vec3 n=cmp(tx(uv+vec2(0.0,-1.0)*uTexel));vec3 s=cmp(tx(uv+vec2(0.0,1.0)*uTexel));',
   ' vec3 w=cmp(tx(uv+vec2(-1.0,0.0)*uTexel));vec3 e=cmp(tx(uv+vec2(1.0,0.0)*uTexel));',
   ' gBlur=ucmp((nw+ne+sw+se+n+s+w+e)*0.125);',
   ' if(uAA<0.5)return ucmp(mid);',
   ' vec3 lw=vec3(0.2126,0.7152,0.0722);',
   ' float lM=dot(mid,lw);float lNW=dot(nw,lw);float lNE=dot(ne,lw);float lSW=dot(sw,lw);float lSE=dot(se,lw);',
   ' float lN=dot(n,lw);float lS=dot(s,lw);float lW=dot(w,lw);float lE=dot(e,lw);',
   ' float lMin=min(lM,min(lNW,min(lNE,min(lSW,min(lSE,min(lN,min(lS,min(lW,lE))))))));',
   ' float lMax=max(lM,max(lNW,max(lNE,max(lSW,max(lSE,max(lN,max(lS,max(lW,lE))))))));',
   ' vec2 dir;dir.x=-((lNW+lNE)-(lSW+lSE))+ (lW-lE)*0.5;dir.y=((lNW+lSW)-(lNE+lSE))+(lN-lS)*0.5;',
   ' float dr=max((lNW+lNE+lSW+lSE+lN+lS+lW+lE)*0.02,0.005);float rcp=1.0/(min(abs(dir.x),abs(dir.y))+dr);',
   ' dir=clamp(dir*rcp,-8.0,8.0)*uTexel;',
   ' vec3 rA=0.5*(cmp(tx(uv+dir*(1.0/3.0-0.5)))+cmp(tx(uv+dir*(2.0/3.0-0.5))));',
   ' vec3 rB=rA*0.5+0.25*(cmp(tx(uv-dir*0.5))+cmp(tx(uv+dir*0.5)));',
   ' float lB=dot(rB,lw);',
   ' return ucmp((lB<lMin||lB>lMax)?rA:rB);',
   '}',
   'void main(){',
   ' vec2 uv=vUv;vec2 d=uv-0.5;float r2=dot(d,d);',
   // Subtle barrel distortion for cinematic lens feel
   ' float distAmt=0.012;vec2 uvD=uv+d*r2*distAmt;',
   ' vec3 col=aaFetch(uvD);',
   // High-quality chromatic aberration (wavelength-ish)
   ' if(uCA>0.0){',
   '  float ca=uCA*(0.35+r2*6.5);',
   '  vec2 dir=normalize(d+1e-5);',
   '  col.r=tx(uvD+dir*ca*1.15).r;',
   '  col.g=tx(uvD+dir*ca*0.15).g;',
   '  col.b=tx(uvD-dir*ca*1.05).b;',
   ' }',
   // Motion blur by reprojection: where was this world point last frame? streak = per-frame screen velocity x shutter
   ' if(uMBDepth>0.5){',
   '  float dpt=texture2D(tDepth,uvD).r;',
   '  vec4 clip=vec4(uvD*2.0-1.0,dpt*2.0-1.0,1.0);',
   '  vec4 wp=uInvVP*clip;wp/=wp.w;',
   '  vec4 pp=uPrevVP*wp;',
   '  if(pp.w>0.0001){',
   '   pp.xy/=pp.w;',
   '   vec2 vel=(clip.xy-pp.xy)*0.5*uShutter;',            // uv units per exposure
   '   vel=clamp(vel,vec2(-0.04),vec2(0.04));',            // cap streak at ~4% of the screen
   '   vel*=smoothstep(0.6,2.2,length(vel*uRes));',        // below ~1px of streak: stay crisp for aiming
   '   if(dot(vel,vel)>0.0){',
   '    float zc=lin(dpt);',
   '    float nz=fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(0.06711056,0.00583715)))+fract(uTime*7.31));',
   '    vec3 sum=vec3(0.0);float ws=0.0;',
   '    for(int i=0;i<MB_TAPS;i++){',
   '     float f=(float(i)+nz)/float(MB_TAPS)-0.5;',      // jittered taps hide banding
   '     vec2 suv=clamp(uvD+vel*f,vec2(0.001),vec2(0.999));',
   '     float zt=lin(texture2D(tDepth,suv).r);',
   '     float wgt=1.0-smoothstep(0.08,0.35,(zc-zt)/max(zc,0.001));', // depth-aware: nearer geometry must not smear over this pixel
   '     sum+=tx(suv)*wgt;ws+=wgt;',
   '    }',
   '    if(ws>0.001)col=sum/ws;',
   '   }',
   '  }',
   ' }else{',
   ' float mbL=length(uMB)+uRad;',
   ' if(mbL>0.0005){',
   '  vec3 acc=col*0.22;',
   '  vec2 rd=-d*uRad;',
   '  acc+=tx(uvD+uMB*(-0.66)+rd*0.15)*0.18;',
   '  acc+=tx(uvD+uMB*(-0.33)+rd*0.35)*0.20;',
   '  acc+=tx(uvD+uMB*(0.33)+rd*0.55)*0.20;',
   '  acc+=tx(uvD+uMB*(0.66)+rd*0.80)*0.20;',
   '  col=acc;',
   ' }',
   ' }',
   // Unsharp mask sharpening
   ' col+=(col-gBlur)*uSharp;col=max(col,vec3(0.0));',
   // Soft cinematic bloom
   ' vec3 bl=dcd(texture2D(tBloom,uv).rgb);',
   ' col+=bl*uBloom*(1.0+r2*0.4);',
   // Exposure + ACES
   ' col*=uExp;',
   ' col=aces(col);',
   // sRGB encode
   ' col=pow(max(col,vec3(0.0)),vec3(1.0/2.2));',
   // Contrast + slight lift in shadows
   ' col=(col-0.5)*uCon+0.5;',
   ' col=mix(col,smoothstep(0.0,1.0,col),0.12);',
   // War-film desaturation + retained warm fire highlights
   ' float l=dot(col,vec3(0.2126,0.7152,0.0722));',
   ' float warm=max(0.0,col.r-col.b)*max(0.0,col.r-col.g);', // fire/muzzle stays warmer
   ' float desat=mix(0.55,0.85,smoothstep(0.0,0.15,warm));',
   ' col=mix(vec3(l),col,desat*uSat);',
   // Battlefield-style grade: cold ash shadows, dusty mid, hot highlights
   ' vec3 shadowTint=vec3(0.78,0.84,0.90);',
   ' vec3 midTint=vec3(0.96,0.93,0.88);',
   ' vec3 highTint=vec3(1.12,1.02,0.88);',
   ' float sh=smoothstep(0.42,0.0,l);float hi=smoothstep(0.4,0.92,l);',
   ' col*=mix(midTint,shadowTint,sh);',
   ' col*=mix(vec3(1.0),highTint,hi);',
   // Ash / smoke lift in low midtones
   ' col=mix(col,vec3(l)*vec3(0.9,0.92,0.94),0.12*(1.0-hi));',
   // Split tone: cold blue-grey low, amber high (like BF1)
   ' col+=mix(vec3(-0.02,0.01,0.035),vec3(0.04,0.015,-0.02),smoothstep(0.12,0.8,l))*0.85;',
   // Crush blacks slightly for grit
   ' col=pow(max(col,vec3(0.0)),vec3(1.08));',
   // Heavy cinematic vignette
   ' float vig=smoothstep(0.12,0.88,sqrt(r2)*1.65);',
   ' col*=1.0-uVig*vig;',
   // Atmospheric haze toward edges / distance feel
   ' col=mix(col,vec3(0.55,0.56,0.54)*0.85,vig*0.18);',
   // Hurt vignette (red)
   ' col=mix(col,vec3(0.72,0.05,0.04),uHurt*smoothstep(0.08,0.72,sqrt(r2)*1.45));',
   // Heavy film grain
   ' float g=hsh(uv*uRes+vec2(fract(uTime*1.7)*97.0,fract(uTime*1.3)*41.0));',
   ' float g2=hsh2(uv*uRes*1.7+vec2(fract(uTime)*53.0,fract(uTime*0.7)*19.0));',
   ' float grain=((g+g2)*0.5-0.5)*uGrain*(0.75+0.9*(1.0-l));',
   ' col+=vec3(grain);',
   // Soft highlight roll-off already handled by ACES; final clamp
   ' gl_FragColor=vec4(clamp(col,0.0,1.0),1.0);',
   '}'].join('\n');
const mk=(fs,u,def)=>new THREE.ShaderMaterial({vertexShader:VS,fragmentShader:fs,uniforms:u,defines:def||{},depthTest:false,depthWrite:false});
  const U=v=>({value:v});
  const mBright=mk(FS_BRIGHT,{tDiffuse:U(null),uTexel:U(new THREE.Vector2()),uThr:U(hdr?0.85:.65)});
  const mBlur=mk(FS_BLUR,{tDiffuse:U(null),uDir:U(new THREE.Vector2())});
  const mComp=mk(FS_COMP,{tDepth:U(null),uInvVP:U(new THREE.Matrix4()),uPrevVP:U(new THREE.Matrix4()),uNF:U(new THREE.Vector2(.05,800)),uShutter:U(.4),uMBDepth:U(0),tScene:U(null),tBloom:U(null),uTexel:U(new THREE.Vector2()),uRes:U(new THREE.Vector2()),uMB:U(new THREE.Vector2()),uTime:U(0),uBloom:U(.55),uExp:U(1.12),uVig:U(.52),uGrain:U(.035),uCA:U(.0028),uSat:U(0.92),uCon:U(1.14),uSharp:U(.5),uRad:U(0),uAA:U(1),uHurt:U(0)},Object.assign({MB_TAPS:12},hdr?{}:{SRGB_IN:1}));
  const pscene=new THREE.Scene(),pcam=new THREE.OrthographicCamera(-1,1,1,-1,0,1),quad=new THREE.Mesh(new THREE.PlaneGeometry(2,2),mBright);
  quad.frustumCulled=false;pscene.add(quad);
  let rt=null,bA=null,bB=null,sw=2,sh=2,level=3,scale=1,bloomOn=true,blurOn=true,userScale=false,bloomStr=.48;
  const hasDepth=isGL2||has('WEBGL_depth_texture'),vpM=new THREE.Matrix4(),prevVP=new THREE.Matrix4();let mbShutter=.4,histOK=false;
  const enc=hdr?THREE.LinearEncoding:THREE.sRGBEncoding;
  function alloc(){
    [rt,bA,bB].forEach(t=>t&&t.dispose());
    const pr=ren.getPixelRatio();sw=Math.max(2,Math.floor(innerWidth*pr*scale));sh=Math.max(2,Math.floor(innerHeight*pr*scale));
    rt=new THREE.WebGLRenderTarget(sw,sh,opt(true));rt.texture.encoding=enc;
    if(hasDepth){const dt=new THREE.DepthTexture(sw,sh);dt.type=THREE.UnsignedIntType;dt.minFilter=dt.magFilter=THREE.NearestFilter;rt.depthTexture=dt}
    histOK=false;
    const bw=Math.max(8,sw>>2),bh=Math.max(8,sh>>2);bA=new THREE.WebGLRenderTarget(bw,bh,opt(false));bB=new THREE.WebGLRenderTarget(bw,bh,opt(false));
  }
  const P={hdr,on:true,mComp,
    get level(){return level},
    setLevel(L){level=L;if(!userScale)scale=[.6,.75,.85,1][L];bloomOn=L>=1;
      bloomStr=L>=3?.62:L>=2?.52:L>=1?.4:0;
      const u=mComp.uniforms;
      {const nt=L>=3?12:L>=2?10:L>=1?8:6;if(mComp.defines.MB_TAPS!==nt){mComp.defines.MB_TAPS=nt;mComp.needsUpdate=true}}
      u.uAA.value=L>=1?1:0;
      u.uCA.value=L>=2?(L>=3?.003:.002):0;
      u.uSharp.value=L>=3?.55:L>=2?.42:.25;
      u.uGrain.value=L>=3?.04:L>=2?.03:.018;
      u.uVig.value=L>=2?.55:.4;
      u.uSat.value=L>=2?.9:1.0;
      u.uCon.value=L>=3?1.16:L>=2?1.1:1.05;
      u.uExp.value=L>=3?1.14:1.06;
      alloc()},
    setScale(s){userScale=true;scale=s;alloc()},
    setBlur(on){blurOn=!!on},
    setShutter(v){mbShutter=v},
    resetHistory(){histOK=false},
    mbK:1,hasDepth,
    resize(){alloc()},
    render(scene,cam,vmScene,vmCam,drawVm,time,mb,rad,hurt){
      // World only into RT so motion blur / bloom never touch the viewmodel (hands + gun)
      ren.setRenderTarget(rt);ren.clear();ren.render(scene,cam);
      if(bloomOn){
        quad.material=mBright;mBright.uniforms.tDiffuse.value=rt.texture;mBright.uniforms.uTexel.value.set(1/sw,1/sh);ren.setRenderTarget(bA);ren.render(pscene,pcam);
        quad.material=mBlur;const bw=bA.width,bh=bA.height;
        const bl=(s,d,x,y)=>{mBlur.uniforms.tDiffuse.value=s.texture;mBlur.uniforms.uDir.value.set(x/bw,y/bh);ren.setRenderTarget(d);ren.render(pscene,pcam)};
        bl(bA,bB,1.2,0);bl(bB,bA,0,1.2);bl(bA,bB,2.4,0);bl(bB,bA,0,2.4);bl(bA,bB,4.0,0);bl(bB,bA,0,4.0);
      }
      quad.material=mComp;const u=mComp.uniforms;u.tScene.value=rt.texture;u.tBloom.value=bA.texture;
      u.uTexel.value.set(1/sw,1/sh);u.uRes.value.set(sw,sh);u.uTime.value=time;
      cam.updateMatrixWorld();vpM.multiplyMatrices(cam.projectionMatrix,cam.matrixWorldInverse);
      const useD=hasDepth&&blurOn&&histOK&&!!rt.depthTexture;
      u.uMBDepth.value=useD?1:0;
      if(useD){u.tDepth.value=rt.depthTexture;u.uInvVP.value.copy(vpM).invert();u.uPrevVP.value.copy(prevVP);u.uNF.value.set(cam.near,cam.far);u.uShutter.value=mbShutter*P.mbK}
      prevVP.copy(vpM);histOK=true;
      if(blurOn&&!hasDepth){u.uMB.value.copy(mb);u.uRad.value=rad}else{u.uMB.value.set(0,0);u.uRad.value=0}u.uHurt.value=hurt;u.uBloom.value=bloomOn?bloomStr:0;
      ren.setRenderTarget(null);ren.render(pscene,pcam);
      // Viewmodel drawn sharp on top of the finished frame
      if(drawVm){ren.clearDepth();ren.render(vmScene,vmCam);}
    },
    broken(){const bad=[];(ren.info.programs||[]).forEach(p=>{if(p.diagnostics&&p.diagnostics.runnable===false)bad.push((p.diagnostics.fragmentShader&&p.diagnostics.fragmentShader.log)||p.diagnostics.programLog||'shader error')});return bad}
  };
  return P;
}

// ---------- procedural audio: layered, physically-inspired SFX generated at start (no files, works offline) ----------
const AU=(()=>{
  let ctx=null,master=null,sr=44100,vol=.8,voices=0,lis=null,ambSrc=null,ambOn=false,ambWant=false,ready=false;
  const sfx={},R=Math.random,TAU=Math.PI*2,N=()=>R()*2-1;
  class BQ{constructor(t,f,q){this.t=t;this.x1=this.x2=this.y1=this.y2=0;this.set(f,q)}
    set(f,q){const w=TAU*Math.min(f,sr*.45)/sr,c=Math.cos(w),s=Math.sin(w),al=s/(2*q);let b0,b1,b2;
      if(this.t==='lp'){b0=(1-c)/2;b1=1-c;b2=b0}else if(this.t==='hp'){b0=(1+c)/2;b1=-(1+c);b2=b0}else{b0=al;b1=0;b2=-al}
      const a0=1+al;this.b0=b0/a0;this.b1=b1/a0;this.b2=b2/a0;this.a1=-2*c/a0;this.a2=(1-al)/a0}
    p(x){const y=this.b0*x+this.b1*this.x1+this.b2*this.x2-this.a1*this.y1-this.a2*this.y2;this.x2=this.x1;this.x1=x;this.y2=this.y1;this.y1=y;return y}}
  const mk=(sec,fn)=>{const n=Math.max(16,Math.floor(sec*sr)),b=ctx.createBuffer(1,n,sr),d=b.getChannelData(0);fn(d,n);return b};
  const norm=(d,pk)=>{let m=0;for(let i=0;i<d.length;i++){const a=Math.abs(d[i]);if(a>m)m=a}if(m>0){const k=(pk||.9)/m;for(let i=0;i<d.length;i++)d[i]*=k}};
  const soft=(d,k)=>{const t=Math.tanh(k);for(let i=0;i<d.length;i++)d[i]=Math.tanh(d[i]*k)/t};
  function room(d,wet,sc){ // Schroeder room reverb baked into the sample (4 combs + 2 all-passes)
    const n=d.length,out=new Float32Array(n),ds=[.0297,.0371,.0411,.0437].map(t=>Math.floor(t*(sc||1)*sr)),fb=[.8,.78,.77,.75],bf=ds.map(L=>new Float32Array(L)),ix=[0,0,0,0],lp=[0,0,0,0];
    for(let i=0;i<n;i++){let s=0;for(let k=0;k<4;k++){const y=bf[k][ix[k]];lp[k]+=.4*(y-lp[k]);bf[k][ix[k]]=d[i]+lp[k]*fb[k];ix[k]=(ix[k]+1)%ds[k];s+=y}out[i]=s*.25}
    for(const L0 of [Math.floor(.005*sr),Math.floor(.0017*sr)]){const b=new Float32Array(L0);let j=0;for(let i=0;i<n;i++){const wv=out[i]+.5*b[j];const y=-.5*wv+b[j];b[j]=wv;j=(j+1)%L0;out[i]=y}}
    for(let i=0;i<n;i++)d[i]+=out[i]*wet}
  const E=(t,tau)=>Math.exp(-t/tau);
  // ----- generators -----
  function gun(rifle){return mk(rifle?1.9:1.4,(d,n)=>{
    const hp=new BQ('hp',rifle?2400:3300,.7),bm=new BQ('bp',rifle?1700:2600,.9),lb=new BQ('lp',rifle?700:1100,.7),lt=new BQ('lp',2000,.6);let ph=0;
    for(let i=0;i<n;i++){const t=i/sr;
      const crack=hp.p(N())*E(t,.0028)*1.15,mid=bm.p(N())*E(t,rifle?.018:.012)*1.3,body=lb.p(N())*E(t,rifle?.055:.04)*1.4;
      ph+=TAU*((rifle?38:68)+(rifle?190:260)*E(t,.028))/sr;const th=Math.sin(ph)*E(t,rifle?.085:.06)*1.2;
      const tail=lt.p(N())*E(t,rifle?.3:.22)*.16*Math.min(1,t/.012);d[i]=crack+mid+body+th+tail}
    soft(d,1.6);room(d,rifle?.6:.5,1);norm(d,.92)})}
  function step(metal){return mk(.3,(d,n)=>{const bp=new BQ('bp',metal?900:380+R()*140,metal?1.4:1),hp=new BQ('hp',2600,.7),lw=new BQ('lp',200,.8);let ph=0;
    const fr=[420+R()*60,880+R()*100,1530+R()*150];
    for(let i=0;i<n;i++){const t=i/sr;let s=bp.p(N())*E(t,.034)*1.2+hp.p(N())*E(t,.007)*.35;ph+=TAU*(95-35*Math.min(1,t/.09))/sr;s+=Math.sin(ph)*E(t,.06)*.9;
      if(t>.075)s+=lw.p(N())*E(t-.075,.02)*.35+hp.p(N())*E(t-.075,.006)*.15;
      if(metal)for(let k=0;k<3;k++)s+=Math.sin(TAU*fr[k]*t)*E(t,.07+.05*k)*.2;d[i]=s}
    norm(d,.8)})}
  function slideS(){return mk(1,(d,n)=>{const bp=new BQ('bp',1500,1.3),lw=new BQ('lp',150,.7);
    for(let i=0;i<n;i++){const t=i/sr;if(i%96===0)bp.set(1700*Math.pow(.2,Math.min(1,t/.9)),1.3);const env=Math.min(1,t/.04)*E(t,.45);
      d[i]=(bp.p(N())*1.3+lw.p(N())*.9+(R()<.012?N()*.5:0))*env}norm(d,.8)})}
  function cloth(){return mk(.28,(d,n)=>{const bp=new BQ('bp',850,.8),lp=new BQ('lp',2500,.7);for(let i=0;i<n;i++){const t=i/sr;d[i]=(bp.p(N())+lp.p(N())*.5)*Math.sin(Math.PI*Math.min(1,t/.28))*.8}norm(d,.5)})}
  function clickM(){return mk(.2,(d,n)=>{const hp=new BQ('hp',1200,.7),fr=[2100,3450,5600,7900],am=[1,.7,.45,.25],dc=[.014,.02,.028,.04];
    for(let i=0;i<n;i++){const t=i/sr;let s=hp.p(N())*E(t,.0025)*.5;for(let k=0;k<4;k++)s+=Math.sin(TAU*fr[k]*t+k)*am[k]*E(t,dc[k])*.4;d[i]=s}norm(d,.85)})}
  function thunk(){return mk(.25,(d,n)=>{const lp=new BQ('lp',600,.7);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*(85+75*E(t,.03))/sr;d[i]=Math.sin(ph)*E(t,.05)*1.1+lp.p(N())*E(t,.03)*.9+(t<.006?N()*.3:0)}norm(d,.85)})}
  function scrape(){return mk(.22,(d,n)=>{const bp=new BQ('bp',700,1.4);for(let i=0;i<n;i++){const t=i/sr;if(i%64===0)bp.set(600+2200*t/.22,1.4);d[i]=bp.p(N())*Math.sin(Math.PI*Math.min(1,t/.22))*1.2}norm(d,.6)})}
  function iron(ric){return mk(.9,(d,n)=>{const f1=900+R()*900,fr=[f1,f1*2.76,f1*5.4,f1*8.93,f1*1.62],am=[1,.6,.4,.22,.5],dc=[.2,.13,.08,.05,.16],hp=new BQ('hp',3000,.7);let ph=0;
    for(let i=0;i<n;i++){const t=i/sr;let s=hp.p(N())*E(t,.0022)*1.1;for(let k=0;k<5;k++)s+=Math.sin(TAU*fr[k]*t)*am[k]*E(t,dc[k])*.28;
      if(ric&&t>.004){ph+=TAU*(900+4300*E(t,.2))/sr;s+=Math.sin(ph)*E(t,.17)*.22}d[i]=s}
    soft(d,1.3);room(d,.25,.8);norm(d,.9)})}
  function concrete(){return mk(.55,(d,n)=>{const lp=new BQ('lp',900,.7),bp=new BQ('bp',800,.9),hp=new BQ('hp',3000,.7),ch=[];for(let k=0;k<7;k++)ch.push(.02+R()*.28);
    for(let i=0;i<n;i++){const t=i/sr;let s=lp.p(N())*E(t,.012)*1.2+bp.p(N())*E(t,.05)*.7+hp.p(N())*E(t,.0025)*.4;for(const c of ch)if(t>c)s+=hp.p(N())*E(t-c,.002)*.12;d[i]=s}
    room(d,.3,.8);norm(d,.85)})}
  function glass(){return mk(.9,(d,n)=>{const fr=[],dc=[];for(let k=0;k<12;k++){fr.push(2000+R()*7500);dc.push(.03+R()*.14)}const hp=new BQ('hp',4000,.7);
    for(let i=0;i<n;i++){const t=i/sr;let s=hp.p(N())*E(t,.02)*.6;for(let k=0;k<12;k++)s+=Math.sin(TAU*fr[k]*t)*E(t,dc[k])*.11;d[i]=s}norm(d,.8)})}
  function wood(){return mk(.3,(d,n)=>{const bp=new BQ('bp',500,.9),hp=new BQ('hp',2500,.7);for(let i=0;i<n;i++){const t=i/sr;d[i]=Math.sin(TAU*210*t)*E(t,.04)*.9+bp.p(N())*E(t,.03)*.8+hp.p(N())*E(t,.003)*.4}norm(d,.8)})}
  function rubber(){return mk(.25,(d,n)=>{const lp=new BQ('lp',700,.7);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*110/sr;d[i]=lp.p(N())*E(t,.03)*1.1+Math.sin(ph)*E(t,.05)*.8}norm(d,.8)})}
  function flesh(head){return mk(.4,(d,n)=>{const lp=new BQ('lp',500,.7),bp=new BQ('bp',700,1),hp=new BQ('hp',3500,.7);let ph=0;
    for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*90/sr;let s=lp.p(N())*E(t,.03)*1.2+Math.sin(ph)*E(t,.08)*.9+bp.p(N())*E(t,.02)*.5;if(head)s+=hp.p(N())*E(t,.004)*.7+Math.sin(TAU*420*t)*E(t,.02)*.5;d[i]=s}norm(d,.85)})}
  function tick(){return mk(.12,(d,n)=>{for(let i=0;i<n;i++){const t=i/sr;d[i]=(Math.sin(TAU*1700*t)+.5*Math.sin(TAU*2550*t))*E(t,.03)}norm(d,.5)})}
  function whiz(){return mk(.4,(d,n)=>{const bp=new BQ('bp',3000,1.6);for(let i=0;i<n;i++){const t=i/sr;if(i%48===0)bp.set(3800-2500*Math.min(1,t/.3),1.6);d[i]=bp.p(N())*Math.exp(-Math.pow((t-.14)/.07,2))*1.4}norm(d,.7)})}
  function hurt(){return mk(1,(d,n)=>{const lp=new BQ('lp',400,.7);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*70/sr;d[i]=lp.p(N())*E(t,.08)+Math.sin(ph)*E(t,.12)*.9+Math.sin(TAU*3300*t)*E(t,.45)*.12+(t<.004?N()*.4:0)}norm(d,.8)})}
  function die(){return mk(2.4,(d,n)=>{const lp=new BQ('lp',300,.7);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*(35+105*E(t,.5))/sr;d[i]=(Math.sin(ph)*.9+lp.p(N())*.8)*E(t,.9)}norm(d,.85)})}
  function body(){return mk(.55,(d,n)=>{const lp=new BQ('lp',450,.7),bp=new BQ('bp',700,.8);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*70/sr;d[i]=Math.sin(ph)*E(t,.1)+lp.p(N())*E(t,.08)*.9+bp.p(N())*E(t,.15)*.4}norm(d,.85)})}
  function boom(){return mk(1.8,(d,n)=>{const lp=new BQ('lp',500,.7);let ph=0;for(let i=0;i<n;i++){const t=i/sr;ph+=TAU*(26+50*E(t,.25))/sr;
      d[i]=Math.sin(ph)*E(t,.6)+lp.p(N())*E(t,.4)*.7+(Math.sin(TAU*180*t)*E(t,.5)+Math.sin(TAU*440*t)*E(t,.35)*.6+Math.sin(TAU*1100*t)*E(t,.25)*.35)*.18}
    soft(d,1.4);room(d,.5,1.2);norm(d,.9)})}
  function ambient(){return mk(6,(d,n)=>{const lp=new BQ('lp',200,.7),bp=new BQ('bp',700,.6);let br=0;
    for(let i=0;i<n;i++){const t=i/sr;br=(br+N()*.02)*.998;d[i]=lp.p(br*8)*.6+bp.p(N())*(.5+.5*Math.sin(TAU*.13*t))*.07}
    const f=Math.floor(.5*sr);for(let i=0;i<f;i++){const k=i/f;d[i]=d[i]*k+d[n-f+i]*(1-k)}norm(d,.5)})}
  // ----- playback -----
  function play(name,o){o=o||{};if(!ctx||vol<=0)return;let b=sfx[name];if(!b)return;if(Array.isArray(b))b=b[(R()*b.length)|0];if(voices>36)return;
    const src=ctx.createBufferSource();src.buffer=b;src.playbackRate.value=(o.rate||1)*(1+(R()-.5)*(o.jit===undefined?.06:o.jit));
    const g=ctx.createGain();g.gain.value=o.vol===undefined?1:o.vol;let node=src;
    if(o.pos){const dx=o.pos.x-lp.x,dy=o.pos.y-lp.y,dz=o.pos.z-lp.z,dist=Math.sqrt(dx*dx+dy*dy+dz*dz),f=ctx.createBiquadFilter();f.type='lowpass';f.frequency.value=Math.max(2500,16000/(1+dist*.12));src.connect(f);node=f;
      const p=ctx.createPanner();p.panningModel='equalpower';p.distanceModel='inverse';p.refDistance=3;p.rolloffFactor=1.3;p.maxDistance=120;
      if(p.positionX){p.positionX.value=o.pos.x;p.positionY.value=o.pos.y;p.positionZ.value=o.pos.z}else p.setPosition(o.pos.x,o.pos.y,o.pos.z);
      node.connect(g);g.connect(p);p.connect(master)}else{node.connect(g);g.connect(master)}
    voices++;src.onended=()=>{voices--};src.start(ctx.currentTime+(o.delay||0))}
  const lp={x:0,y:0,z:0};
  function startAmb(){if(!ctx||!sfx.amb)return;if(ambWant&&!ambOn){ambSrc=ctx.createBufferSource();ambSrc.buffer=sfx.amb;ambSrc.loop=true;const g=ctx.createGain();g.gain.value=.5;ambSrc.connect(g);g.connect(master);ambSrc.start();ambOn=true}else if(!ambWant&&ambOn){try{ambSrc.stop()}catch(e){}ambOn=false}}
  return {
    init(){if(ctx){ctx.resume&&ctx.resume();return}
      try{ctx=new (window.AudioContext||window.webkitAudioContext)()}catch(e){return}
      sr=ctx.sampleRate||44100;master=ctx.createGain();master.gain.value=vol;
      const comp=ctx.createDynamicsCompressor();comp.threshold.value=-16;comp.ratio.value=5;comp.attack.value=.003;comp.release.value=.2;master.connect(comp);comp.connect(ctx.destination);lis=ctx.listener;
      ctx.resume&&ctx.resume();sfx.ui=clickM();sfx.boom=boom();
      const jobs=[()=>sfx.rifle=gun(true),()=>sfx.pistol=gun(false),()=>sfx.stepC=[step(0),step(0),step(0),step(0)],()=>sfx.stepM=[step(1),step(1),step(1)],()=>sfx.slide=slideS(),()=>sfx.cloth=cloth(),
        ()=>{sfx.click=clickM();sfx.thunk=thunk();sfx.scrape=scrape()},()=>sfx.iron=[iron(false),iron(true),iron(true)],()=>sfx.concrete=[concrete(),concrete()],()=>sfx.glass=[glass(),glass()],()=>{sfx.wood=wood();sfx.rubber=rubber()},
        ()=>{sfx.flesh=[flesh(false),flesh(false)];sfx.headshot=flesh(true)},()=>{sfx.tick=tick();sfx.whiz=whiz()},()=>{sfx.hurt=hurt();sfx.die=die();sfx.body=body()},()=>{sfx.amb=ambient();startAmb()},()=>{ready=true}];
      let i=0;const next=()=>{if(i<jobs.length){try{jobs[i++]()}catch(e){console.warn('audio',e)}setTimeout(next,0)}};setTimeout(next,0)},
    setVol(v){vol=v;if(master)master.gain.value=v},
    listener(pos,yaw,pitch){lp.x=pos.x;lp.y=pos.y;lp.z=pos.z;if(!lis)return;const fx=-Math.sin(yaw)*Math.cos(pitch),fy=Math.sin(pitch),fz=-Math.cos(yaw)*Math.cos(pitch);
      if(lis.positionX){lis.positionX.value=pos.x;lis.positionY.value=pos.y;lis.positionZ.value=pos.z;lis.forwardX.value=fx;lis.forwardY.value=fy;lis.forwardZ.value=fz;lis.upX.value=0;lis.upY.value=1;lis.upZ.value=0}
      else if(lis.setPosition){lis.setPosition(pos.x,pos.y,pos.z);lis.setOrientation(fx,fy,fz,0,1,0)}},
    shot(k){play(k==='rifle'?'rifle':'pistol',{vol:1,jit:.04})},
    enemyShot(p){play('pistol',{pos:p,vol:.75,rate:.88,jit:.05})},
    whiz(p){play('whiz',{pos:p,vol:.9})},
    dry(){play('click',{vol:.55,rate:.9})},
    step(kind,run,scoped){play(kind===1?'stepM':'stepC',{vol:(run?.55:.38)*(scoped?.6:1),rate:run?1.08:.96,jit:.1})},
    land(kind){play(kind===1?'stepM':'stepC',{vol:.95,rate:.72,jit:.05})},
    jump(){play('cloth',{vol:.3,rate:1.1})},
    slide(){play('slide',{vol:.7})},
    reload(k,empty){if(k==='rifle'){play('click',{vol:.8,rate:.7,delay:.3});play('scrape',{vol:.35,delay:.3});play('thunk',{vol:.9,delay:.95});play('click',{vol:.7,rate:.9,delay:.97});
        play('scrape',{vol:.5,rate:.8,delay:1.45});play('click',{vol:.9,rate:.6,delay:1.58});if(empty)play('click',{vol:.7,rate:.75,delay:1.7})}
      else{play('click',{vol:.7,rate:.8,delay:.4});play('thunk',{vol:.8,rate:1.1,delay:.95});play('click',{vol:.6,delay:.98});play('scrape',{vol:.5,rate:1.2,delay:1.4});play('click',{vol:.9,rate:.7,delay:1.52})}},
    swap(){play('cloth',{vol:.5,rate:.8});play('click',{vol:.5,rate:.85,delay:.12})},
    draw(k){play('cloth',{vol:.4,rate:.9});play('click',{vol:.6,rate:k==='rifle'?.7:.95,delay:.22})},
    impact(kind,pos){const n=kind===1?'iron':kind===2?'glass':kind===3?'wood':kind===4?'rubber':'concrete';play(n,{pos,vol:kind===1?1:.9,jit:.12})},
    flesh(pos,head){play('flesh',{pos,vol:1});if(head)play('headshot',{pos,vol:.9})},
    hitTick(head,kill){play('tick',{vol:.5,rate:head?1.25:1,jit:0});if(kill)play('tick',{vol:.45,rate:.7,delay:.06,jit:0})},
    body(pos){play('body',{pos,vol:.9,delay:.25})},
    hurt(n){play('hurt',{vol:Math.min(1,.45+n*.07),jit:.08})},
    die(){play('die',{vol:.9})},
    ui(){play('ui',{vol:.5,jit:.02})},
    boom(){play('boom',{vol:.9,jit:0})},
    ambient(on){ambWant=on;startAmb()}
  };
})();

(async()=>{
const $=id=>document.getElementById(id);
const isTouch=!!window.AndroidMP||matchMedia('(pointer:coarse)').matches||'ontouchstart' in window;
if(isTouch)document.body.classList.add('touch');
const vib=p=>{if(isTouch){try{if(window.AndroidMP&&window.AndroidMP.vibrate){window.AndroidMP.vibrate(Array.isArray(p)?p[0]:p)}else if(navigator.vibrate){navigator.vibrate(p)}}catch(e){}}};
const logEl=$('log'),warn=s=>{console.warn(s);logEl.textContent+=(logEl.textContent?' | ':'')+s};
const rad=d=>d*Math.PI/180,rnd=(a,b)=>a+Math.random()*(b-a);
const V3=THREE.Vector3;
const STAGES=[
 {name:'Warehouse Siege',desc:'Ash and smoke. Daylight cuts through the haze. 6 hostiles.',tag:'NORMAL',n:6,acc:.55,dmg:1,spd:1,sky:'day',su:.58,se:28,sun:2.1,sunCol:0xffe2b0,hemiS:0xb8c0c4,hemiG:0x4a4540,hemi:.48,fog:0x8a8e88,fn:12,ff:70,exp:1.08,flash:false,pv:'linear-gradient(#6a7268,#c4b8a0 55%,#3a3834)'},
 {name:'Midnight Raid',desc:'Blackout. Tracer fire in the dark. 8 hostiles.',tag:'HARD',n:8,acc:.7,dmg:1.1,spd:1.1,sky:'night',su:.25,se:18,sun:0.15,sunCol:0x6a7a9a,hemiS:0x2a3344,hemiG:0x0c0e12,hemi:.42,fog:0x0a0c10,fn:4,ff:42,exp:1.3,flash:true,pv:'linear-gradient(#05070c,#1a2030 60%,#0a0b0e)'},
 {name:'Last Stand',desc:'Burning dusk. Thick smoke, hard light. 10 hostiles.',tag:'EXTREME',n:10,acc:.9,dmg:1.25,spd:1.25,sky:'dusk',su:.1,se:12,sun:2.4,sunCol:0xff8a3c,hemiS:0xd0a070,hemiG:0x3a3028,hemi:.52,fog:0xa07050,fn:8,ff:55,exp:1.12,flash:false,pv:'linear-gradient(#2a3040,#e09050 55%,#2a2218)'}
];
let stageIdx=0,state='menu',started=false,loaded=false,menuActive=false,onLeaveMenu=()=>{};
const MP={on:false,ws:null,fb:false,id:null,name:'Player',roomCode:'',botFill:false,av:new Map(),hitboxes:[],sendT:0,deaths:0,lastSent:'',respawnTimer:null,respawnLeft:0,adsToggle:false,deadUntil:0};
const stagesEl=$('stages');
STAGES.forEach((s,i)=>{const b=document.createElement('button');b.className='stage'+(i===0?' sel':'');
  b.innerHTML='<div class="pv" style="background:'+s.pv+'"></div><div class="tx"><b>'+s.name+'</b><span>'+s.desc+'</span><i>'+s.tag+'</i></div>';
  b.onclick=()=>{stageIdx=i;[...stagesEl.children].forEach((c,k)=>c.classList.toggle('sel',k===i))};stagesEl.appendChild(b)});
$('creditBtn').onclick=()=>{const c=$('credits');c.style.display=c.style.display==='block'?'none':'block'};
// ---------- settings panel ----------
const settingsEl=$('settings');
let settingsOpen=false;
function openSettings(){settingsOpen=true;AU.ui();settingsEl.style.display='flex';if(state==='play'){held=hL=hR=hM=false;scoped=false;try{document.exitPointerLock()}catch(e){}}}
function closeSettings(){settingsOpen=false;settingsEl.style.display='none';if(state==='play'&&!isTouch){try{ren.domElement.requestPointerLock()}catch(e){}}}
$('settingsBtn').onclick=openSettings;
$('settingsClose').onclick=closeSettings;
function selBtns(root,attr,val){[...root.querySelectorAll('button')].forEach(b=>b.classList.toggle('sel',b.getAttribute(attr)==String(val)))}
let post=null;
let fpsCap=0,showFps=false,fpsShown=60,frAcc=0;
$('sfxVol').oninput=e=>AU.setVol(+e.target.value);
$('fpsBtns').onclick=e=>{const b=e.target.closest('button');if(!b)return;fpsCap=+b.dataset.f;frAcc=0;selBtns($('fpsBtns'),'data-f',fpsCap)};
$('fpsShow').onclick=e=>{const b=e.target.closest('button');if(!b)return;showFps=!!+b.dataset.v;$('fpsEl').style.display=showFps?'block':'none';selBtns($('fpsShow'),'data-v',showFps?1:0)};
$('gfxBtns').onclick=e=>{const b=e.target.closest('button');if(!b||!post)return;const L=+b.dataset.l;post.setLevel(L);selBtns($('gfxBtns'),'data-l',L)};
$('blurBtns').onclick=e=>{const b=e.target.closest('button');if(!b||!post)return;const on=+b.dataset.b;post.setBlur(on);selBtns($('blurBtns'),'data-b',on)};
$('mbStr').oninput=e=>{if(post)post.setShutter(+e.target.value)};
$('resBtns').onclick=e=>{const b=e.target.closest('button');if(!b||!post)return;const s=+b.dataset.s;post.setScale(s);selBtns($('resBtns'),'data-s',s)};
function applyCtrlStyle(){
  const t=$('touch');if(!t)return;
  t.style.setProperty('--cs',ctrlScale);
  t.style.opacity=ctrlOpacity;
  // scale individual controls via transform on children
  [...t.querySelectorAll('button,#stick')].forEach(el=>{el.style.transform='scale('+ctrlScale+')';el.style.transformOrigin='center center'});
}
$('ctrlScale').oninput=e=>{ctrlScale=+e.target.value;applyCtrlStyle()};
$('ctrlOpacity').oninput=e=>{ctrlOpacity=+e.target.value;applyCtrlStyle()};
$('lookSens').oninput=e=>{lookSens=+e.target.value;try{window.AndroidMP&&window.AndroidMP.onPrefChange(lookSens,ctrlScale,ctrlOpacity)}catch(_){}};

const tick=()=>new Promise(r=>setTimeout(r,16));
let _ld=0;const setLoad=p=>{_ld=Math.max(_ld,Math.min(100,p));const f=$('loadFill'),t=$('loadPct');if(f)f.style.width=_ld+'%';if(t)t.textContent=Math.round(_ld)+'%'};
function showStageSel(paused){if(menuActive){menuActive=false;document.body.classList.remove('menuOn');try{onLeaveMenu()}catch(e){}}$('menu').style.display='none';$('stageSel').style.display='none';$('over').style.display='none';$('stageSel').style.display='flex';$('resumeBtn').style.display=paused?'inline-block':'none';$('backBtn').style.display=paused?'none':'inline-block'}
try{
// ================= renderer / scene =================
let ren;try{ren=new THREE.WebGLRenderer({antialias:false,powerPreference:'high-performance'})}catch(e){throw new Error('WebGL is not available in this browser')}
ren.setSize(innerWidth,innerHeight);ren.setPixelRatio(Math.min(devicePixelRatio,isTouch?1.5:2));ren.outputEncoding=THREE.sRGBEncoding;ren.autoClear=false;
ren.shadowMap.enabled=true;ren.shadowMap.type=THREE.PCFSoftShadowMap;ren.shadowMap.autoUpdate=false;
document.body.prepend(ren.domElement);
const scene=new THREE.Scene(),vmScene=new THREE.Scene();
const cam=new THREE.PerspectiveCamera(75,innerWidth/innerHeight,.05,800);cam.rotation.order='YXZ';scene.add(cam);
const vmCam=new THREE.PerspectiveCamera(55,innerWidth/innerHeight,.02,10);
const hemi=new THREE.HemisphereLight(0xffffff,0x777777,.6),sun=new THREE.DirectionalLight(0xffffff,1);scene.add(hemi,sun,sun.target);
const spot=new THREE.SpotLight(0xfff2dd,0,38,.5,.6,1.4);cam.add(spot,spot.target);spot.target.position.set(0,0,-1);
const vmAmb=new THREE.AmbientLight(0xffffff,.6),vmHemi=new THREE.HemisphereLight(0xffffff,0x8899aa,.5),vmSun=new THREE.DirectionalLight(0xffffff,1.2);vmSun.position.set(-1,2,1.5);vmScene.add(vmAmb,vmHemi,vmSun);
post=null;try{post=createPost(ren);post.setLevel(isTouch?1:3);
  // sync settings UI defaults
  try{
    const L=isTouch?1:3;
    selBtns($('gfxBtns'),'data-l',L);
    selBtns($('blurBtns'),'data-b',1);
    selBtns($('resBtns'),'data-s',[.6,.75,.85,1][L]);
  }catch(x){}
}catch(e){warn('Post FX unavailable: '+(e.message||e));post=null}
let baseFov=75,baseVm=50,ads=0,scoped=false,vmShift=0,sprintK=0;
const zf=(b,k)=>2*Math.atan(Math.tan(rad(b)/2)/k)*180/Math.PI;
function applyZoom(){cam.fov=zf(baseFov+sprintK*7,1+.8*ads);vmCam.fov=zf(baseVm,1+.25*ads);cam.updateProjectionMatrix();vmCam.updateProjectionMatrix()}
function setFov(){const a=innerWidth/innerHeight;cam.aspect=vmCam.aspect=a;
  baseFov=a>=1?75:Math.min(100,2*Math.atan(Math.tan(rad(35))/a)*180/Math.PI);
  baseVm=a>=1?50:Math.min(105,2*Math.atan(Math.tan(rad(26))/a)*180/Math.PI);vmShift=a>=1?0:-.1;applyZoom()}
setFov();
// ---- sky dome (repainted per stage) ----
const skyC=document.createElement('canvas');skyC.width=2048;skyC.height=1024;
const skyTex=new THREE.CanvasTexture(skyC);skyTex.encoding=THREE.sRGBEncoding;
const envT=new THREE.CanvasTexture(skyC);envT.mapping=THREE.EquirectangularReflectionMapping;envT.encoding=THREE.sRGBEncoding;
const skyMesh=new THREE.Mesh(new THREE.SphereGeometry(400,40,20),new THREE.MeshBasicMaterial({map:skyTex,side:THREE.BackSide,fog:false,depthWrite:false}));
skyMesh.renderOrder=-10;skyMesh.frustumCulled=false;scene.add(skyMesh);
function paintSky(S){const W=2048,H=1024,x=skyC.getContext('2d');
  const st={day:[[0,'#2a66c0'],[.22,'#4f93df'],[.42,'#9cc8f0'],[.5,'#cfe2f3'],[.52,'#c4d4e2'],[1,'#a9b7c4']],
    night:[[0,'#02040a'],[.3,'#070c18'],[.5,'#141c30'],[.52,'#0a0d14'],[1,'#06080c']],
    dusk:[[0,'#233a78'],[.25,'#5a6fb0'],[.42,'#e59a66'],[.5,'#ffc27e'],[.52,'#b8866a'],[1,'#6a5648']]}[S.sky];
  const gr=x.createLinearGradient(0,0,0,H);st.forEach(s=>gr.addColorStop(s[0],s[1]));x.fillStyle=gr;x.fillRect(0,0,W,H);
  let seed=7;const r=()=>(seed=(seed*16807)%2147483647)/2147483647;
  if(S.sky==='night'){for(let i=0;i<500;i++){x.fillStyle='rgba(255,255,255,'+(.25+r()*.7)+')';x.fillRect(r()*W,r()*H*.48,1+r()*1.5,1+r()*1.5)}}
  else for(let i=0;i<80;i++){const cx=r()*W,cy=H*(.12+r()*.34),w=140+r()*320,h=w*(.16+r()*.12),a=.1+r()*.2;
    for(let k=0;k<5;k++){const px=cx+(r()-.5)*w*.8,py=cy+(r()-.5)*h*.6,rr=w*(.18+r()*.22);
      for(const ox of [-W,0,W]){x.save();x.translate(px+ox,py);x.scale(1,h/w*1.6);const rg=x.createRadialGradient(0,0,0,0,0,rr);
        rg.addColorStop(0,S.sky==='dusk'?'rgba(255,200,150,'+a+')':'rgba(255,255,255,'+a+')');rg.addColorStop(1,'rgba(255,255,255,0)');x.fillStyle=rg;x.beginPath();x.arc(0,0,rr,0,7);x.fill();x.restore()}}}
  const sx=S.su*W,sy=(.5-S.se/180)*H,sg=x.createRadialGradient(sx,sy,0,sx,sy,260);
  const c1=S.sky==='night'?'rgba(200,215,255,.9)':'rgba(255,248,225,.95)',c2=S.sky==='night'?'rgba(150,170,230,.25)':'rgba(255,236,190,.45)';
  sg.addColorStop(0,c1);sg.addColorStop(.2,c2);sg.addColorStop(1,'rgba(255,230,170,0)');x.fillStyle=sg;x.fillRect(sx-260,sy-260,520,520);
  x.fillStyle=S.sky==='night'?'#e8eeff':'#fffdf2';x.beginPath();x.arc(sx,sy,S.sky==='night'?20:26,0,7);x.fill();
  skyTex.needsUpdate=true;envT.needsUpdate=true}
// ---- textures (decoded off-thread, optionally down-scaled on phones) ----
const TEXMAX=isTouch?1024:2048,maxA=Math.min(8,ren.capabilities.getMaxAnisotropy()),texMap=new Map();
const mkTex=(uri,srgb)=>{const key=(srgb?'s':'l')+uri;if(texMap.has(key))return texMap.get(key);
  const t=new THREE.Texture();t.flipY=false;t.wrapS=t.wrapT=THREE.RepeatWrapping;t.anisotropy=maxA;if(srgb)t.encoding=THREE.sRGBEncoding;
  const im=new Image();im.onload=()=>{let s=im;const m=Math.max(im.width,im.height);
    if(m>TEXMAX){const c=document.createElement('canvas'),k=TEXMAX/m;c.width=Math.round(im.width*k);c.height=Math.round(im.height*k);c.getContext('2d').drawImage(im,0,0,c.width,c.height);s=c}
    t.image=s;t.needsUpdate=true};im.src=uri;texMap.set(key,t);return t};
const J=async id=>{const r=await fetch('./'+id+'.json');if(!r.ok)throw new Error('Failed to load '+id+' ('+r.status+')');return r.json()};
// ================= load assets =================
setLoad(2);await tick();
let solids=[],box,worldMeshes=[];
try{const w=loadWorld(await J('whdata'),mkTex,scene,{tile:6});solids=w.solids;box=w.box;worldMeshes=w.meshes}
catch(e){warn('Map failed: '+(e.message||e));const fl=new THREE.Mesh(new THREE.PlaneGeometry(60,60),new THREE.MeshStandardMaterial({color:0x667380}));fl.rotation.x=-Math.PI/2;fl.updateMatrixWorld(true);scene.add(fl);solids=[fl];box=new THREE.Box3(new THREE.Vector3(-30,0,-30),new THREE.Vector3(30,8,30))}
setLoad(30);await tick();
let M4T=null,PIT=null,TT=null;
try{M4T=prepGLTF(await J('m4data'),mkTex)}catch(e){warn('Rifle failed: '+(e.message||e))}
setLoad(40);await tick();
try{PIT=prepGLTF(await J('pidata'),mkTex)}catch(e){warn('Pistol failed: '+(e.message||e))}
setLoad(55);await tick();
try{TT=prepGLTF(await J('tedata'),mkTex)}catch(e){warn('Enemy failed: '+(e.message||e))}
setLoad(65);await tick();

// ================= main menu: operator showcase =================
let OPT=null;if(!window.__BS_SKIP_MENU){try{OPT=prepGLTF(await J('opdata'),mkTex)}catch(e){warn('Operator failed: '+(e.message||e))}}
setLoad(67);await tick();
let MENU=null;
const menuGlow=(stops,sz)=>{const c=document.createElement('canvas');c.width=c.height=sz||128;const x=c.getContext('2d'),g=x.createRadialGradient(c.width/2,c.height/2,0,c.width/2,c.height/2,c.width/2);stops.forEach(q=>g.addColorStop(q[0],q[1]));x.fillStyle=g;x.fillRect(0,0,c.width,c.height);const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t};
function menuBackdrop(){
  const W=1280,H=720,c=document.createElement('canvas');c.width=W;c.height=H;const x=c.getContext('2d');
  let sd=11;const R=()=>{sd=(sd*16807)%2147483647;return sd/2147483647};
  const g=x.createLinearGradient(0,0,0,H);g.addColorStop(0,'#0e141b');g.addColorStop(.3,'#26313d');g.addColorStop(.58,'#4c5256');g.addColorStop(.78,'#6d5640');g.addColorStop(1,'#17120e');
  x.fillStyle=g;x.fillRect(0,0,W,H);
  const blob=(cx,cy,r,col,a)=>{const gg=x.createRadialGradient(cx,cy,0,cx,cy,r);gg.addColorStop(0,'rgba('+col+','+a+')');gg.addColorStop(1,'rgba('+col+',0)');x.fillStyle=gg;x.fillRect(cx-r,cy-r,r*2,r*2)};
  blob(W*.5,H*.24,540,'150,172,190',.55);blob(W*.9,H*.72,380,'255,140,50',.6);blob(W*.08,H*.82,320,'255,120,40',.4);
  for(let i=0;i<70;i++)blob(R()*W,H*(.08+R()*.72),90+R()*190,R()<.5?'74,82,90':'26,30,36',.10+R()*.16);
  // ruined skyline on the right, lit windows
  const bl=[];for(let bx=W*.58;bx<W;bx+=16+R()*30){const bw=22+R()*42,bh=60+R()*230*(.55+((bx-W*.58)/(W*.42))*.55);bl.push([bx,H*.8-bh,bw,bh]);}
  x.fillStyle='rgba(9,12,17,.93)';bl.forEach(b=>x.fillRect(b[0],b[1],b[2],b[3]+H*.2));
  x.fillStyle='rgba(255,170,80,.75)';bl.forEach(b=>{for(let k=0;k<5;k++)if(R()<.5)x.fillRect(b[0]+3+R()*(b[2]-8),b[1]+8+R()*Math.max(4,b[3]-16),2,3)});
  blob(W*.8,H*.72,300,'255,120,40',.28);
  // helicopters
  const heli=(cx,cy,sc,al)=>{x.save();x.translate(cx,cy);x.scale(sc,sc);x.globalAlpha=al;x.fillStyle='#06080b';x.beginPath();x.ellipse(0,0,22,8,0,0,7);x.fill();x.fillRect(18,-3,36,4);x.fillRect(50,-11,3,13);x.fillRect(-32,-12,64,1.8);x.fillRect(-2,-12,4,6);x.fillRect(-14,8,28,1.8);x.restore()};
  heli(W*.37,H*.19,1.5,.85);heli(W*.76,H*.25,1.8,.9);heli(W*.9,H*.15,1.1,.8);heli(W*.27,H*.33,.8,.6);heli(W*.83,H*.4,.7,.55);heli(W*.6,H*.1,.6,.5);
  // rocky foreground
  x.fillStyle='#0a0806';x.beginPath();x.moveTo(0,H);x.lineTo(0,H*.72);for(let px=0;px<=W*.42;px+=40)x.lineTo(px,H*(.66+R()*.12+px/W*.35));x.lineTo(W*.42,H);x.fill();
  const fg=x.createLinearGradient(0,H*.78,0,H);fg.addColorStop(0,'rgba(10,8,6,0)');fg.addColorStop(1,'rgba(10,8,6,.9)');x.fillStyle=fg;x.fillRect(0,H*.78,W,H*.22);
  const vg=x.createRadialGradient(W/2,H*.5,H*.35,W/2,H*.5,W*.72);vg.addColorStop(0,'rgba(0,0,0,0)');vg.addColorStop(1,'rgba(0,0,0,.72)');x.fillStyle=vg;x.fillRect(0,0,W,H);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;return t}
function buildMenu(){
  const sc=new THREE.Scene(),mc=new THREE.PerspectiveCamera(28,innerWidth/innerHeight,.1,80);
  sc.background=menuBackdrop();
  try{const ec=document.createElement('canvas');ec.width=256;ec.height=128;const e=ec.getContext('2d');
    const g=e.createLinearGradient(0,0,0,128);g.addColorStop(0,'#6f8499');g.addColorStop(.5,'#b89a7c');g.addColorStop(.52,'#3b342c');g.addColorStop(1,'#15120f');e.fillStyle=g;e.fillRect(0,0,256,128);
    const b=(cx,cy,r,col)=>{const gg=e.createRadialGradient(cx,cy,0,cx,cy,r);gg.addColorStop(0,col);gg.addColorStop(1,'rgba(0,0,0,0)');e.fillStyle=gg;e.fillRect(cx-r,cy-r,r*2,r*2)};
    b(60,40,50,'rgba(150,190,255,.9)');b(200,50,46,'rgba(255,150,70,.9)');b(128,20,40,'rgba(255,255,255,.7)');
    const et=new THREE.CanvasTexture(ec);et.mapping=THREE.EquirectangularReflectionMapping;et.encoding=THREE.sRGBEncoding;
    sc.environment=new THREE.PMREMGenerator(ren).fromEquirectangular(et).texture}catch(e){}
  sc.add(new THREE.HemisphereLight(0x8d9bb0,0x2a241e,.55));
  const key=new THREE.DirectionalLight(0xffe0b8,2.3);key.position.set(2.6,3.2,4);sc.add(key);
  const rimL=new THREE.DirectionalLight(0x7fa8ff,2.1);rimL.position.set(-3.5,2.4,-3);sc.add(rimL);
  const rimR=new THREE.DirectionalLight(0xff8a40,1.6);rimR.position.set(3.5,1.2,-2.5);sc.add(rimR);
  const fill=new THREE.DirectionalLight(0x9fb4d0,.55);fill.position.set(-3,1,3);sc.add(fill);
  const holder=new THREE.Group();sc.add(holder);let mixer=null;
  if(OPT){const inst=OPT.instantiate();holder.add(inst.root);OPT.mats.forEach(m=>{m.envMapIntensity=.85});
    if(OPT.clips[0]){mixer=new THREE.AnimationMixer(inst.root);mixer.clipAction(OPT.clips[0]).play();mixer.update(0)}
    holder.updateMatrixWorld(true);
    const bb=new THREE.Box3(),v=new THREE.Vector3();inst.nodes.forEach(n=>{if(n.isBone){n.getWorldPosition(v);bb.expandByPoint(v)}});
    const h=Math.max(.01,bb.max.y-bb.min.y),k=1.74/h;inst.root.scale.multiplyScalar(k);holder.position.y=-bb.min.y*k+.015}
  const sh=new THREE.Mesh(new THREE.PlaneGeometry(2.8,2.8),new THREE.MeshBasicMaterial({map:menuGlow([[0,'rgba(0,0,0,.8)'],[.55,'rgba(0,0,0,.36)'],[1,'rgba(0,0,0,0)']]),transparent:true,depthWrite:false,toneMapped:false}));
  sh.rotation.x=-Math.PI/2;sh.position.y=.012;sc.add(sh);
  const smokeT=menuGlow([[0,'rgba(210,218,226,.6)'],[.5,'rgba(170,178,186,.2)'],[1,'rgba(130,140,150,0)']],256),smoke=[];
  for(let i=0;i<5;i++){const s=new THREE.Sprite(new THREE.SpriteMaterial({map:smokeT,transparent:true,opacity:.16+.05*(i%3),depthWrite:false,color:i%2?0xb9a58e:0x93a3b5,toneMapped:false}));
    s.position.set(-5+i*2.6,.8+(i%3)*.8,-3.5-(i%2)*1.5);s.scale.setScalar(6+(i%3)*2);s.userData.bx=s.position.x;s.userData.ph=i*1.7;sc.add(s);smoke.push(s)}
  const N=110,pp=new Float32Array(N*3),sp=new Float32Array(N);
  for(let i=0;i<N;i++){pp[i*3]=(Math.random()-.5)*9;pp[i*3+1]=Math.random()*4-.5;pp[i*3+2]=-3+Math.random()*4.5;sp[i]=.15+Math.random()*.5}
  const eg=new THREE.BufferGeometry();eg.setAttribute('position',new THREE.BufferAttribute(pp,3));
  const emb=new THREE.Points(eg,new THREE.PointsMaterial({map:menuGlow([[0,'rgba(255,225,160,1)'],[.4,'rgba(255,140,40,.6)'],[1,'rgba(255,80,0,0)']],64),size:.09,transparent:true,blending:THREE.AdditiveBlending,depthWrite:false,toneMapped:false}));
  emb.frustumCulled=false;sc.add(emb);
  let yawOff=0,drag=false;
  addEventListener('resize',()=>{mc.aspect=innerWidth/innerHeight;mc.updateProjectionMatrix()});
  return {sc,mc,
    spin(dx){yawOff+=dx*.012},setDrag(b){drag=b},
    update(dt,t){
      if(mixer)mixer.update(dt);
      if(!drag)yawOff+=(0-yawOff)*Math.min(1,dt*.35);
      holder.rotation.y=-.28+yawOff+Math.sin(t*.35)*.04;
      mc.position.set(Math.sin(t*.22)*.1,1.05,4.5);mc.lookAt(0,.95,0);
      rimR.intensity=1.5+Math.sin(t*7.3)*.18+Math.sin(t*3.1)*.12;
      const a=eg.attributes.position.array;for(let i=0;i<N;i++){a[i*3+1]+=sp[i]*dt;a[i*3]+=Math.sin(t*.8+i)*.12*dt;if(a[i*3+1]>3.8){a[i*3+1]=-.6;a[i*3]=(Math.random()-.5)*9}}
      eg.attributes.position.needsUpdate=true;
      smoke.forEach(s=>{s.position.x=s.userData.bx+Math.sin(t*.12+s.userData.ph)*.9})}}}
try{MENU=buildMenu()}catch(e){warn('Menu scene failed: '+(e.message||e))}
setLoad(70);await tick();
const opReady=()=>!OPT||OPT.mats.every(m=>(!m.map||m.map.image)&&(!m.normalMap||m.normalMap.image)&&(!m.roughnessMap||m.roughnessMap.image));
function showMenu(){state='menu';menuActive=true;document.body.classList.add('menuOn');$('menu').style.display='block';$('stageSel').style.display='none';$('over').style.display='none';$('touch').classList.remove('on');
  ren.toneMapping=THREE.ACESFilmicToneMapping;ren.toneMappingExposure=1.08}
onLeaveMenu=()=>{ren.toneMapping=THREE.NoToneMapping;ren.toneMappingExposure=1};
function renderMenu(dt,t){ren.setRenderTarget(null);ren.clear();if(MENU){MENU.update(dt,t);ren.render(MENU.sc,MENU.mc)}}
{ $('menuLogo').src=$('loadLogo').src;
  let toastT=0;const toast=m=>{const e=$('toast');e.textContent=m;e.classList.add('on');clearTimeout(toastT);toastT=setTimeout(()=>e.classList.remove('on'),1400)};
  const ui=()=>{try{AU.ui()}catch(e){}},bind=(id,fn)=>{const e=$(id);if(e)e.onclick=fn};
  bind('mbPlay',()=>{ui();showStageSel(false)});
  ['mbOps','mbLoad','mbPass','mbStore','mbSocial','mbArm','tabCareer','tabEvents','tabRanks'].forEach(id=>bind(id,()=>{ui();toast('COMING SOON')}));
  bind('mbSet',()=>openSettings());bind('backBtn',()=>{ui();if(window.AndroidMP&&window.__BS_SKIP_MENU){try{window.AndroidMP.onLeaveMatch()}catch(e){}return}showMenu()});
  const dz=$('menuDrag');let lx=0,dr=false;
  dz.addEventListener('pointerdown',e=>{dr=true;lx=e.clientX;if(MENU)MENU.setDrag(true);try{dz.setPointerCapture(e.pointerId)}catch(_){}});
  dz.addEventListener('pointermove',e=>{if(!dr)return;if(MENU)MENU.spin(e.clientX-lx);lx=e.clientX});
  const up=()=>{dr=false;if(MENU)MENU.setDrag(false)};dz.addEventListener('pointerup',up);dz.addEventListener('pointercancel',up);
  ['pointerdown','keydown'].forEach(ev=>addEventListener(ev,()=>{try{AU.init()}catch(e){}},{once:true,capture:true}));
}
async function finishLoading(){
  setLoad(100);
  for(let i=0;i<60&&!opReady();i++)await new Promise(r=>setTimeout(r,100));
  await new Promise(r=>setTimeout(r,450));
  await new Promise(r=>requestAnimationFrame(()=>requestAnimationFrame(r)));
  const Ld=$('loader');Ld.classList.add('out');clearInterval(window.__tipT);setTimeout(()=>{Ld.style.display='none'},900);
  try{const q=new URLSearchParams(location.search);if(q.has('name')&&/^https?:$/.test(location.protocol)){$('mpName').value=(q.get('name')||'').slice(0,16);showMP();setTimeout(()=>{if(!MP.on&&!MP.ws)joinMP()},900)}}catch(e){}}

const rc=new THREE.Raycaster(),DOWN=new V3(0,-1,0),UP=new V3(0,1,0),o3=new V3(),d3=new V3();
const ctr=box.getCenter(new V3());
let lastGK=0;const kindOf=h=>{const k=h&&h.object&&h.object.geometry&&h.object.geometry.userData.k;return k?(k[h.faceIndex]||0):0};
function groundAt(x,z,fromY,far){rc.set(o3.set(x,fromY,z),DOWN);rc.far=far||30;const h=rc.intersectObjects(solids,false);if(h.length){lastGK=kindOf(h[0]);return h[0].point.y}return null}
// ---- navigation grid for the enemies ----
const NAV={step:2,cells:[],idx:new Map()};
async function buildNav(){
  const st=NAV.step,x0=box.min.x+1,z0=box.min.z+1,nx=Math.floor((box.max.x-box.min.x-2)/st)+1,nz=Math.floor((box.max.z-box.min.z-2)/st)+1;
  for(let i=0;i<nx;i++){for(let j=0;j<nz;j++){const x=x0+i*st,z=z0+j*st,y=groundAt(x,z,2.4,6);
      if(y===null||y>.5||y<-.5)continue;
      rc.set(o3.set(x,y+.2,z),UP);rc.far=1.9;if(rc.intersectObjects(solids,false).length)continue;
      let ok=true;for(const dd of [[.6,0],[-.6,0],[0,.6],[0,-.6]]){d3.set(dd[0],0,dd[1]);rc.set(o3.set(x,y+.9,z),d3);rc.far=.55;if(rc.intersectObjects(solids,false).length){ok=false;break}}
      if(!ok)continue;NAV.idx.set(i+','+j,NAV.cells.length);NAV.cells.push({id:NAV.cells.length,x,y,z,i,j,nb:[]})}
    if(i%3===0){setLoad(65+25*i/nx);await tick()}}
  for(const c of NAV.cells)for(const dd of [[1,0],[0,1],[1,1],[1,-1]]){const k=NAV.idx.get((c.i+dd[0])+','+(c.j+dd[1]));if(k===undefined)continue;const o=NAV.cells[k];
    d3.set(o.x-c.x,0,o.z-c.z);const L=d3.length();d3.normalize();let blk=false;
    for(const h of [.5,1.2]){rc.set(o3.set(c.x,c.y+h,c.z),d3);rc.far=L;if(rc.intersectObjects(solids,false).length){blk=true;break}}
    if(!blk){c.nb.push(o.id);o.nb.push(c.id)}}
}
await buildNav();
const nearestCell=(x,z)=>{let b=-1,bd=1e9;for(const c of NAV.cells){const d=(c.x-x)*(c.x-x)+(c.z-z)*(c.z-z);if(d<bd){bd=d;b=c.id}}return b};
function findPath(a,b){if(a<0||b<0)return null;const C=NAV.cells,g=new Map([[a,0]]),from=new Map(),open=[a],f=new Map([[a,0]]),closed=new Set();
  while(open.length){let bi=0;for(let i=1;i<open.length;i++)if(f.get(open[i])<f.get(open[bi]))bi=i;const cur=open.splice(bi,1)[0];
    if(cur===b){const p=[cur];let c=cur;while(from.has(c)){c=from.get(c);p.push(c)}return p.reverse()}
    closed.add(cur);for(const n of C[cur].nb){if(closed.has(n))continue;const ng=g.get(cur)+Math.hypot(C[n].x-C[cur].x,C[n].z-C[cur].z);
      if(!g.has(n)||ng<g.get(n)){g.set(n,ng);from.set(n,cur);f.set(n,ng+Math.hypot(C[n].x-C[b].x,C[n].z-C[b].z));if(!open.includes(n))open.push(n)}}}
  return null}
if(!NAV.cells.length)warn('No walkable floor found');
setLoad(92);await tick();

// ================= effects =================
function glowTex(star){const c=document.createElement('canvas');c.width=c.height=128;const x=c.getContext('2d');
  const g=x.createRadialGradient(64,64,0,64,64,64);g.addColorStop(0,'rgba(255,255,235,1)');g.addColorStop(.3,'rgba(255,200,90,.85)');g.addColorStop(1,'rgba(255,120,0,0)');x.fillStyle=g;x.fillRect(0,0,128,128);
  if(star){x.strokeStyle='rgba(255,235,170,.95)';x.lineWidth=6;x.lineCap='round';for(let i=0;i<4;i++){x.save();x.translate(64,64);x.rotate(i*Math.PI/4);x.beginPath();x.moveTo(-60,0);x.lineTo(60,0);x.stroke();x.restore()}}
  return new THREE.CanvasTexture(c)}
const glowT=glowTex(false),starT=glowTex(true);
const mkSpr=(t,dt)=>{const s=new THREE.Sprite(new THREE.SpriteMaterial({map:t,blending:THREE.AdditiveBlending,transparent:true,depthTest:dt,depthWrite:false,fog:false}));s.material.color.setScalar(post?2.2:1);return s};
const tracers=[],sparks=[],trGeo=new THREE.BoxGeometry(1,1,1);
const mkTr=(c,o)=>new THREE.MeshBasicMaterial({color:c,transparent:true,opacity:o,blending:THREE.AdditiveBlending,depthWrite:false,fog:false,depthTest:true});
// core + soft glow + faint long trail for more realistic bullet streaks
const TR={p:[mkTr(0xfff8e0,1),mkTr(0xffc878,.55),mkTr(0xff9a2e,.22)],e:[mkTr(0xffe0c0,1),mkTr(0xff7040,.55),mkTr(0xff3a1a,.25)]};
for(const k in TR)TR[k].forEach(m=>m.color.multiplyScalar(post?2.6:1));
function addTracer(a,b,kind,speed){
  const g=new THREE.Group();
  // clone mats so per-tracer opacity fade doesn't affect others
  const core=new THREE.Mesh(trGeo,TR[kind][0].clone());
  const glow=new THREE.Mesh(trGeo,TR[kind][1].clone());glow.scale.set(2.6,2.6,1);
  const trail=new THREE.Mesh(trGeo,TR[kind][2].clone());trail.scale.set(4.2,4.2,1);
  g.add(trail,glow,core);g.frustumCulled=false;core.frustumCulled=glow.frustumCulled=trail.frustumCulled=false;
  const head=mkSpr(glowT,false);head.material=head.material.clone();head.material.opacity=.95;scene.add(g,head);
  const d=b.clone().sub(a),len=Math.max(.5,d.length());
  tracers.push({g,head,core,glow,trail,a:a.clone(),dir:d.normalize(),len,t:0,sp:speed||320,kind});
}
function addSpark(p,vel){const s=mkSpr(glowT,true);s.material=s.material.clone();s.material.color.setHex(0xffc878);s.position.copy(p);s.scale.setScalar(.14+Math.random()*.08);scene.add(s);
  const v=vel?vel.clone():new V3((Math.random()-.5)*.8,.2+Math.random()*.6,(Math.random()-.5)*.8);
  sparks.push({s,t:0,v,life:.18+Math.random()*.12})}

// Atmospheric ash / dust motes (BF1-style floating debris)
const dust=[],DUST_N=140;
function initDust(){
  const g=new THREE.BufferGeometry();
  const pos=new Float32Array(DUST_N*3),size=new Float32Array(DUST_N),alpha=new Float32Array(DUST_N);
  for(let i=0;i<DUST_N;i++){
    pos[i*3]=rnd(-40,40);pos[i*3+1]=rnd(0.3,8);pos[i*3+2]=rnd(-40,40);
    size[i]=rnd(0.8,2.4);alpha[i]=rnd(0.15,0.55);
    dust.push({i,sp:rnd(0.15,0.55),ph:rnd(0,6.28),vy:rnd(0.05,0.25)});
  }
  g.setAttribute('position',new THREE.BufferAttribute(pos,3));
  g.setAttribute('aSize',new THREE.BufferAttribute(size,1));
  const mat=new THREE.PointsMaterial({color:0xc8c0b0,size:0.08,transparent:true,opacity:0.35,depthWrite:false,blending:THREE.AdditiveBlending,sizeAttenuation:true,fog:true});
  const pts=new THREE.Points(g,mat);pts.frustumCulled=false;scene.add(pts);
  window.__dust={pts,pos,g,mat};
}
function updateDust(dt){
  if(!window.__dust)return;const {pos,g,mat}=window.__dust;
  const cx=P.x,cz=P.z;
  for(const d of dust){
    const i=d.i;d.ph+=dt*d.sp;
    pos[i*3]+=Math.sin(d.ph)*0.015;pos[i*3+1]+=d.vy*dt;pos[i*3+2]+=Math.cos(d.ph*0.7)*0.012;
    // recycle around player
    let x=pos[i*3]-cx,z=pos[i*3+2]-cz;
    if(x*x+z*z>55*55||pos[i*3+1]>10){pos[i*3]=cx+rnd(-35,35);pos[i*3+1]=rnd(0.2,3);pos[i*3+2]=cz+rnd(-35,35)}
  }
  g.attributes.position.needsUpdate=true;
  mat.opacity=0.22+(STG.sky==='night'?0.08:0.12);
}
function updateFx(dt){
  for(let i=tracers.length-1;i>=0;i--){
    const T=tracers[i];T.t+=T.sp*dt;
    // longer, tapered streak: bright tip, fading trail
    const streak=Math.min(22,6+T.len*.08);
    const head=Math.min(T.t,T.len),tail=Math.max(0,T.t-streak);
    if(tail>=T.len){scene.remove(T.g,T.head);[T.core,T.glow,T.trail].forEach(m=>{if(m.material)m.material.dispose()});if(T.head.material)T.head.material.dispose();tracers.splice(i,1);continue}
    const seg=Math.max(head-tail,.04),mid=(head+tail)*.5;
    const g=T.g;g.position.copy(T.a).addScaledVector(T.dir,mid);
    const dist=cam.position.distanceTo(g.position);
    const w=.008+dist*.0028; // thinner, more bullet-like
    g.scale.set(w,w,seg);g.lookAt(d3.copy(g.position).add(T.dir));
    // tip brighter / larger
    const tip=T.head;tip.position.copy(T.a).addScaledVector(T.dir,head);
    const life=1-Math.max(0,(T.t-T.len)/8); // fade after impact travel
    tip.scale.setScalar(w*(9+Math.sin(T.t*.4)*1.5));
    tip.material.opacity=Math.max(0,.15)*Math.min(1,life+.2);
    // soft opacity falloff on trail meshes
    if(T.core.material)T.core.material.opacity=.9*Math.min(1,seg/8);
    if(T.glow.material)T.glow.material.opacity=.45*Math.min(1,seg/10);
    if(T.trail.material)T.trail.material.opacity=.18*Math.min(1,seg/14);
  }
  for(let i=sparks.length-1;i>=0;i--){
    const S=sparks[i];S.t+=dt;const life=S.life||.22;const u=S.t/life;
    if(u>=1){scene.remove(S.s);if(S.s.material)S.s.material.dispose();sparks.splice(i,1);continue}
    if(S.v){S.s.position.addScaledVector(S.v,dt);S.v.y-=6*dt;S.v.multiplyScalar(Math.max(0,1-dt*3))}
    S.s.scale.setScalar((.1+u*.5)*(1-u*.3));S.s.material.opacity=(1-u)*.95;
  }
}

// ================= weapons =================
const weapons={};let cur=null,switching=false,reloading=false,lastShot=0,kick=0,flashT=0;
const muzzleLight=new THREE.PointLight(0xffb36b,0,6);muzzleLight.position.set(.05,-.05,-1);vmScene.add(muzzleLight);
function buildWeapon(kind){
  const T=kind==='rifle'?M4T:PIT;if(!T)return null;
  const inst=T.instantiate(),pivot=new THREE.Group(),vm=new THREE.Group();pivot.add(inst.root);vm.add(pivot);vm.visible=false;vmScene.add(vm);
  const mixer=new THREE.AnimationMixer(inst.root),acts={};T.clips.forEach(c=>{const tc=trimClip(c);tc.name=c.name.replace(/^RIG_UE5_Comando_/,'');acts[tc.name]=mixer.clipAction(tc)});
  const w={kind,inst,pivot,vm,mixer,acts,ammo:0,base:new V3(),adsD:new V3(),muz:new V3(0,0,-.4),one:[],loops:[]};
  if(kind==='rifle'){Object.assign(w,{name:'M4A1',mag:30,delay:.085,dmg:34,auto:true,len:1.4,fireTS:3.2});
    const info=fitRifle(inst,mixer,acts,pivot,vm,{len:1.4,pos:[.14,-.14,-.72],yaw:.1,pitch:.03});w.muz=info.muzzle;w.base.copy(vm.position);w.adsD.set(-info.sx,-.01-info.top,.04);w.one=['Fire','Reload','Reload_Empty','Holster'];
  }else{Object.assign(w,{name:'M1911',mag:15,delay:.13,dmg:55,auto:false,fireTS:1.6});
    const info=fitPistol(inst,mixer,acts,pivot,vm,{len:.55,pos:[.14,-.2,-.55],yaw:.06,pitch:.03});w.muz=info.muzzle;w.base.copy(vm.position);w.adsD.set(-info.sx,-.02-info.top,.06);
    w.one=['Aim_Fire','Reload','Equip','Change'];w.loops=['Aim_Idle','Aim_Walk','Run'];
    w.loops.forEach(n=>{if(acts[n]){acts[n].setLoop(THREE.LoopRepeat,Infinity);acts[n].setEffectiveWeight(n==='Aim_Idle'?1:0);acts[n].play()}});
  }
  w.ammo=w.mag;
  const fg=new THREE.Group(),fs=mkSpr(starT,false),fgl=mkSpr(glowT,false),fgl2=mkSpr(glowT,false);
  fs.scale.setScalar(.28);fgl.scale.setScalar(.22);fgl2.scale.setScalar(.4);
  fs.material=fs.material.clone();fgl.material=fgl.material.clone();fgl2.material=fgl2.material.clone();
  fs.material.color.setHex(0xfff0c0);fgl.material.color.setHex(0xff9a40);fgl2.material.color.setHex(0xff6020);
  fs.material.opacity=1;fgl.material.opacity=.9;fgl2.material.opacity=.55;
  fs.renderOrder=fgl.renderOrder=fgl2.renderOrder=20;
  fg.add(fgl2,fgl,fs);fg.position.copy(w.muz);fg.visible=false;vm.add(fg);
  w.flash=fg;w.flashStar=fs;w.flashGlow=fgl;w.flashHalo=fgl2;
  mixer.addEventListener('finished',e=>{if(w.one.includes(e.action.getClip().name)){if(e.action.getClip().name.startsWith('Reload'))finishReload(w);if(w.kind==='pistol')e.action.fadeOut(.12)}});
  return w}
function playOne(w,n,ts){const a=w.acts[n];if(!a)return null;a.reset();a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=w.kind==='pistol';a.timeScale=ts||1;a.fadeIn(.05).play();return a}
const durOf=(w,n,ts)=>w.acts[n]?w.acts[n].getClip().duration/(ts||1):.5;
if(M4T)weapons.rifle=buildWeapon('rifle');if(PIT)weapons.pistol=buildWeapon('pistol');
cur=weapons.rifle||weapons.pistol||null;
function drawWeapon(w){w.vm.visible=true;AU.draw(w.kind);
  if(w.kind==='rifle'){const a=w.acts.Draw;if(a){a.reset();a.setLoop(THREE.LoopOnce,1);a.clampWhenFinished=true;a.timeScale=1.7;a.play()}}
  else playOne(w,'Equip',1.8)}
function hudAmmo(){$('ammo').textContent=reloading?'RELOADING':(cur?cur.ammo+' / '+cur.mag:'');$('wname').textContent=cur?cur.name:''}
function finishReload(w){w.ammo=w.mag;if(w===cur){reloading=false;hudAmmo()}}
function reload(){const w=cur;if(!w||reloading||switching||w.ammo===w.mag)return;reloading=true;hudAmmo();AU.reload(w.kind,w.ammo===0);
  const n=w.kind==='rifle'?(w.ammo===0?'Reload_Empty':'Reload'):'Reload',ts=w.kind==='rifle'?1.8:1.4;
  if(!playOne(w,n,ts))setTimeout(()=>finishReload(w),1000)}
function switchTo(k){const nw=weapons[k];if(!nw||nw===cur||switching||reloading)return;switching=true;AU.swap();const old=cur;
  const hn=old.kind==='rifle'?'Holster':'Change',ts=1.8;playOne(old,hn,ts);
  setTimeout(()=>{old.vm.visible=false;cur=nw;drawWeapon(nw);hudAmmo();setTimeout(()=>{switching=false},Math.max(300,durOf(nw,nw.kind==='rifle'?'Draw':'Equip',nw.kind==='rifle'?1.7:1.8)*1000*.8))},Math.max(180,durOf(old,hn,ts)*1000*.85))}
function toggleWeapon(){if(cur===weapons.rifle&&weapons.pistol)switchTo('pistol');else if(weapons.rifle)switchTo('rifle')}
// per-frame weapon animation
let bobPh=0;
function animWeapon(w,dt,moveAmt,run){
  if(w.kind==='pistol'){let osw=0;w.one.forEach(n=>{const a=w.acts[n];if(a&&a.isRunning())osw=Math.max(osw,a.getEffectiveWeight())});
    const m=Math.min(1,moveAmt),k=1-osw,r=run?1:0;
    const wi=w.acts.Aim_Idle,ww=w.acts.Aim_Walk,wr=w.acts.Run;
    if(wi)wi.setEffectiveWeight(k*(1-m));if(ww)ww.setEffectiveWeight(k*m*(1-r));if(wr)wr.setEffectiveWeight(k*m*r);
  }
  w.mixer.update(dt)}

// ================= player / game state =================
const P=new V3(),S0=new V3();let yaw=0,pitch=0,vy=0,onGround=false,noclip=false,hL=false,hR=false,hM=false,held=false;
let hp=100,lastHit=-9,score=0,kills=0,hurt=0,hitT=0,bob=0,hvx=0,hvz=0,pitchKick=0,stepD=0,shotFired=false,tapQ=0,sliding=false,slideT=0,slideCD=0,eyeH=1.7,lookSens=1,ctrlScale=1,ctrlOpacity=1;
const keys={},mv={x:0,y:0};
const enemies=[],hitboxes=[];let STG=STAGES[0];
function hud(){$('score').textContent='Kills '+kills+'  -  '+score;$('hpFill').style.width=Math.max(0,hp)+'%';$('hpFill').style.background=hp>50?'#4cd964':hp>25?'#ffcc00':'#ff3b30'}
function eyePos(v){return v.set(P.x,P.y+eyeH,P.z)}
function pickSpawn(minD,needHidden){
  const C=NAV.cells;if(!C.length)return new V3(ctr.x,0,ctr.z);let best=null,bd=-1;
  for(let t=0;t<24;t++){const c=C[(Math.random()*C.length)|0],d=Math.hypot(c.x-P.x,c.z-P.z);
    if(d<minD)continue;if(needHidden){const o=eyePos(new V3()),to=new V3(c.x,c.y+1.5,c.z).sub(o),L=to.length();rc.set(o,to.normalize());rc.far=L;if(!rc.intersectObjects(solids,false).length)continue}
    return new V3(c.x,c.y,c.z)}
  for(const c of C){const d=Math.hypot(c.x-P.x,c.z-P.z);if(d>bd){bd=d;best=c}}return new V3(best.x,best.y,best.z)}
// ================= enemies =================
function spawnEnemy(pos){
  if(!TT)return null;const inst=TT.instantiate(),rig=makeRig(inst);attachPistol(rig);
  const holder=new THREE.Group();holder.add(inst.root);inst.root.scale.setScalar(.00973);
  inst.meshes.forEach(m=>{m.castShadow=true});
  const e={holder,inst,rig,st:{phase:rnd(0,6),walk:0,lean:0,aim:1,kick:0,dead:0},pos:(pos||pickSpawn(12,true)).clone(),yaw:rnd(0,6.28),hp:100,dead:false,deadT:0,state:'patrol',path:null,pi:0,pathT:0,losT:0,los:false,lastSeen:new V3(),
    fireT:rnd(.5,1.5),burst:0,shotT:0,strafe:rnd(0,6),hurtT:0,lostT:0,patT:0,hitboxes:[]};
  const body=new THREE.Mesh(new THREE.CylinderGeometry(.34,.34,1.15,8),new THREE.MeshBasicMaterial()),head=new THREE.Mesh(new THREE.SphereGeometry(.17,8,6),new THREE.MeshBasicMaterial());
  body.position.y=.85;head.position.y=1.63;body.visible=head.visible=false;body.userData={e,head:false};head.userData={e,head:true};holder.add(body,head);
  e.hitboxes=[body,head];hitboxes.push(body,head);scene.add(holder);holder.position.copy(e.pos);holder.rotation.y=e.yaw;enemies.push(e);return e}
function killEnemy(e,headshot){AU.body(e.pos);e.dead=true;e.deadT=0;kills++;score+=headshot?150:100;hud();vib(18);
  e.hitboxes.forEach(h=>{const i=hitboxes.indexOf(h);if(i>=0)hitboxes.splice(i,1)});
  setTimeout(()=>{if(state==='play')spawnEnemy()},3500)}
function removeEnemy(e){scene.remove(e.holder);const i=enemies.indexOf(e);if(i>=0)enemies.splice(i,1)}
function hasLOS(e){const o=new V3(e.pos.x,e.pos.y+1.5,e.pos.z),t=eyePos(new V3()),d=t.clone().sub(o),L=d.length();rc.set(o,d.normalize());rc.far=L;const h=rc.intersectObjects(solids,false);return !(h.length&&h[0].distance<L-.4)}
function damagePlayer(n,fromE){if(state!=='play')return;hp-=n;AU.hurt(n);lastHit=performance.now()/1000;hurt=Math.min(1,hurt+.45);hud();vib(35);
  if(hp<=0){hp=0;hud();die()}}
function enemyShoot(e,dist){
  const from=new V3();(e.rig.B.slide||e.rig.B.pistolow).getWorldPosition(from);from.addScaledVector(d3.set(Math.sin(e.yaw),0,Math.cos(e.yaw)),.15);
  const target=eyePos(new V3()),moving=hvx*hvx+hvz*hvz>4;
  const p=Math.max(.08,Math.min(.45,.5-.014*dist))*STG.acc*(moving?.8:1)*(scoped?.9:1),hit=Math.random()<p;
  if(!hit){target.x+=rnd(-1,1)*(.5+dist*.05);target.y+=rnd(-.8,.5);target.z+=rnd(-1,1)*(.5+dist*.05)}
  AU.enemyShot(from);if(!hit)AU.whiz(target);addTracer(from,target,'e',120);e.st.kick=1;
  if(hit)damagePlayer(Math.round(rnd(4,7)*STG.dmg),e)}
function updEnemy(e,dt){
  if(e.dead){e.deadT+=dt;const u=Math.min(1,e.deadT/.55),ez=u*u*(3-2*u);e.st.dead=ez;e.holder.rotation.x=-Math.PI/2*ez;e.holder.position.y=e.pos.y+.1*ez;
    posRig(e.rig,{phase:e.st.phase,walk:0,lean:0,aim:1-ez,kick:0,dead:ez},e.holder.quaternion);if(e.deadT>7)removeEnemy(e);return}
  const dx=P.x-e.pos.x,dz=P.z-e.pos.z,dist=Math.hypot(dx,dz);
  e.losT-=dt;if(e.losT<=0){e.losT=.2+Math.random()*.15;e.los=dist<40&&hasLOS(e)}
  e.hurtT=Math.max(0,e.hurtT-dt);
  if(e.state==='patrol'){
    if(e.los&&dist<24){const ang=Math.atan2(dx,dz),da=Math.abs(((ang-e.yaw+Math.PI*3)%(Math.PI*2))-Math.PI);if(da<1.3||dist<8){e.state='attack';e.lastSeen.copy(P)}}
  }else if(e.los){e.lastSeen.copy(P);e.lostT=0}else e.lostT+=dt;
  if(e.state==='attack'&&e.lostT>7){e.state='patrol';e.path=null}
  let moveDir=null,speed=0;
  e.pathT-=dt;
  if(e.state==='attack'){
    const want=e.los&&dist<11;
    if(!want){if(e.pathT<=0||!e.path){e.pathT=.7;e.path=findPath(nearestCell(e.pos.x,e.pos.z),nearestCell(e.lastSeen.x,e.lastSeen.z));e.pi=1}
      speed=3.4*STG.spd}
    else{e.strafe+=dt;speed=0}
  }else{ // patrol
    if(!e.path||e.pi>=e.path.length){if(e.patT>0){e.patT-=dt}else{const c=NAV.cells[(Math.random()*NAV.cells.length)|0];if(c){e.path=findPath(nearestCell(e.pos.x,e.pos.z),c.id);e.pi=1;e.patT=rnd(1,3)}}}
    speed=1.5}
  if(e.path&&e.pi<e.path.length&&speed>0){const c=NAV.cells[e.path[e.pi]],ddx=c.x-e.pos.x,ddz=c.z-e.pos.z,L=Math.hypot(ddx,ddz);
    if(L<.35){e.pi++}else moveDir={x:ddx/L,z:ddz/L}}
  let walk=0;
  if(moveDir&&speed>0){e.pos.x+=moveDir.x*speed*dt;e.pos.z+=moveDir.z*speed*dt;walk=Math.min(1,speed/3.4*1.2);}
  // facing
  let ty=e.yaw;if(e.state==='attack'&&(e.los||dist<14))ty=Math.atan2(dx,dz);else if(moveDir)ty=Math.atan2(moveDir.x,moveDir.z);
  let dy=((ty-e.yaw+Math.PI*3)%(Math.PI*2))-Math.PI;e.yaw+=dy*Math.min(1,dt*(e.state==='attack'?9:5));
  e.st.phase+=dt*(5+speed*1.5)*(walk>0?1:0);e.st.walk+=(walk-e.st.walk)*Math.min(1,dt*8);e.st.lean+=((speed>2.5?1:0)-e.st.lean)*Math.min(1,dt*5);e.st.kick*=Math.max(0,1-dt*9);
  // shooting
  if(e.state==='attack'&&e.los&&dist<30){e.fireT-=dt;if(e.fireT<=0){e.burst=2+((Math.random()*3)|0);e.fireT=rnd(1.5,3.0)/Math.min(1.4,STG.spd)}}
  if(e.burst>0){e.shotT-=dt;if(e.shotT<=0){e.shotT=.15;e.burst--;enemyShoot(e,dist)}}
  e.holder.position.set(e.pos.x,e.pos.y,e.pos.z);e.holder.rotation.y=e.yaw;e.holder.rotation.x=0;
  e.holder.updateMatrixWorld(true);
  posRig(e.rig,e.st,e.holder.quaternion)}
function alertNear(r){for(const e of enemies){if(e.dead)continue;if(Math.hypot(e.pos.x-P.x,e.pos.z-P.z)<r&&e.state!=='attack'){e.state='attack';e.lastSeen.copy(P);e.lostT=0}}}

// ================= stage / game flow =================
function applyStage(S){STG=S;paintSky(S);
  try{const pm=new THREE.PMREMGenerator(ren);const env=pm.fromEquirectangular(envT).texture;scene.environment=env;vmScene.environment=env}catch(e){scene.environment=null;vmScene.environment=null}
  const K=post&&post.hdr?1.15:.7;
  scene.background=new THREE.Color(S.fog);scene.fog=new THREE.Fog(S.fog,S.fn,S.ff);scene.background=new THREE.Color(S.fog);
  hemi.color.setHex(S.hemiS);hemi.groundColor.setHex(S.hemiG);hemi.intensity=S.hemi*K;
  const phi=S.su*Math.PI*2,el=rad(S.se),dir=new V3(-Math.cos(phi)*Math.cos(el),Math.sin(el),Math.sin(phi)*Math.cos(el));
  sun.color.setHex(S.sunCol);sun.position.copy(ctr).addScaledVector(dir,60);sun.target.position.copy(ctr);sun.target.updateMatrixWorld();
  sun.intensity=S.sun*(post?1:.5);sun.castShadow=S.sun>0;
  const sc=sun.shadow.camera;sc.left=-30;sc.right=30;sc.top=30;sc.bottom=-30;sc.near=1;sc.far=140;sc.updateProjectionMatrix();
  sun.shadow.bias=-.0006;sun.shadow.normalBias=.05;const ms=isTouch?1024:2048;if(sun.shadow.mapSize.x!==ms){if(sun.shadow.map){sun.shadow.map.dispose();sun.shadow.map=null}sun.shadow.mapSize.set(ms,ms)}
  ren.shadowMap.needsUpdate=true;
  spot.intensity=S.flash?3.4*(post?1:.8):0;
  skyMesh.material.color.setScalar((post&&post.hdr?1.15:1)*(S.sky==='night'?.9:1));
  vmAmb.intensity=S.sky==='night'?.25:.6;vmSun.intensity=S.sky==='night'?.5:1.2;vmHemi.intensity=S.sky==='night'?.2:.5;
  if(post){post.mComp.uniforms.uExp.value=S.exp}}
function clearEnemies(){while(enemies.length)removeEnemy(enemies[0]);hitboxes.length=0}
function beginGame(){try{onLeaveMenu()}catch(e){}menuActive=false;document.body.classList.remove('menuOn');try{AU.init();AU.ambient(true)}catch(e){console.warn('audio',e)}
  applyStage(STAGES[stageIdx]);clearEnemies();
  hp=100;kills=0;score=0;hurt=0;state='play';started=true;scoped=false;ads=0;sprintK=0;hvx=hvz=0;vy=0;
  const c=MP.on?mpSpawn():(NAV.cells.length?NAV.cells[nearestCell(ctr.x,ctr.z)]:{x:ctr.x,y:0,z:ctr.z});P.set(c.x,c.y,c.z);S0.copy(P);yaw=0;pitch=0;
  Object.values(weapons).forEach(w=>{w.ammo=w.mag;w.vm.visible=false});cur=weapons.rifle||weapons.pistol;reloading=false;switching=false;
  if(cur)drawWeapon(cur);hud();hudAmmo();
  if(!MP.on||MP.botFill){const bn=MP.on?Math.min(4,STG.n):STG.n;for(let i=0;i<bn;i++)setTimeout(()=>{if(state==='play')spawnEnemy()},i*400);}
  $('menu').style.display='none';$('stageSel').style.display='none';$('over').style.display='none';$('touch').classList.add('on');$('resumeBtn').style.display='none';if(post)post.resetHistory();
  if(isTouch)goFull();else{try{ren.domElement.requestPointerLock()}catch(e){}}}
function goFull(){if(window.AndroidMP)return;try{const d=document.documentElement;(d.requestFullscreen||d.webkitRequestFullscreen||(()=>0)).call(d)}catch(e){}}
function die(){AU.die();AU.ambient(false);state='dead';held=hL=hR=hM=false;scoped=false;vib([60,40,220]);try{document.exitPointerLock()}catch(e){}
  $('overTxt').textContent='Kills '+kills+'  -  Score '+score;$('over').style.display='flex';$('touch').classList.remove('on')}
function pauseGame(){if(state!=='play')return;state='menu';held=hL=hR=hM=false;scoped=false;try{document.exitPointerLock()}catch(e){}
  if(MP.on){$('mpPause').style.display='flex';$('touch').classList.remove('on');return}
  showStageSel(true);$('touch').classList.remove('on')}
function resumeGame(){state='play';$('stageSel').style.display='none';if(post)post.resetHistory();$('touch').classList.add('on');if(!isTouch){try{ren.domElement.requestPointerLock()}catch(e){}}}
/* no start button: loading finishes straight into the main menu */
$('deployBtn').onclick=()=>{try{AU.ui()}catch(e){}if(loaded)beginGame()};$('resumeBtn').onclick=resumeGame;$('retryBtn').onclick=beginGame;
$('menuBtn').onclick=()=>{if(window.AndroidMP&&window.__BS_SKIP_MENU){try{window.AndroidMP.onLeaveMatch()}catch(e){}return}state='menu';showStageSel(false)};


// ================= LAN multiplayer (server: lan-server/server.js) =================
const esc=t=>String(t).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const isHttp=/^https?:$/.test(location.protocol),isHostDev=['localhost','127.0.0.1','[::1]'].includes(location.hostname);
const mpBase=()=>isHttp?location.host:$('mpAddr').value.trim().replace(/^https?:\/\//,'').replace(/\/.*$/,'');
let mpPoll=0,mpFull=false;
function mpToast(m){const e=$('toast');e.textContent=m;e.classList.add('on');setTimeout(()=>e.classList.remove('on'),2400)}
function mpStageSync(i){stageIdx=Math.max(0,Math.min(STAGES.length-1,i|0));[...$('mpStages').children].forEach((b,k)=>b.classList.toggle('sel',k===stageIdx))}
{ const box=$('mpStages');STAGES.forEach((S,i)=>{const b=document.createElement('button');b.textContent=S.name;b.onclick=async()=>{
    if(!isHostDev){return}mpStageSync(i);try{await fetch('/room',{method:'POST',body:JSON.stringify({stage:i})})}catch(e){}};box.appendChild(b)});
  box.classList.toggle('ro',!isHostDev);$('mpStageNote').textContent=isHostDev?'(you are the host - pick one)':'(chosen by the host)';
  $('mpAddrRow').style.display=isHttp?'none':'block';mpStageSync(0)}
async function mpRefresh(){
  const base=mpBase(),dot=$('mpDot'),note=$('mpNote');
  if(!base){dot.className='';$('mpRoomName').textContent='Type the host address';$('mpCount').textContent='';$('mpJoin').disabled=true;note.textContent='Example: 192.168.43.1:3000';return}
  try{const ctl=new AbortController(),tm=setTimeout(()=>ctl.abort(),2500);
    const r=await fetch((isHttp?'':'http://'+base)+'/info',{cache:'no-store',signal:ctl.signal});clearTimeout(tm);const d=await r.json();
    $('mpRoomName').textContent=d.room;mpFull=d.players>=d.max;$('mpCount').textContent=d.players+' / '+d.max+(mpFull?' FULL':'');dot.className='on';
    $('mpJoin').disabled=mpFull||!!MP.ws;note.textContent=mpFull?'This room is full.':'';if(!isHostDev)mpStageSync(d.stage|0)
  }catch(e){dot.className='';$('mpRoomName').textContent='Host not reachable';$('mpCount').textContent='';$('mpJoin').disabled=true;
    note.textContent=isHttp?'Connect to the host\'s hotspot WiFi, then reload this page.':'Connect to the host\'s hotspot WiFi and check the address.'}}
function showMP(){let n='';try{n=localStorage.getItem('playerName')||''}catch(e){}if(!$('mpName').value)$('mpName').value=n;$('mpPanel').style.display='flex';mpRefresh();clearInterval(mpPoll);mpPoll=setInterval(mpRefresh,2000)}
function hideMP(){clearInterval(mpPoll);$('mpPanel').style.display='none'}
function joinMP(){
  const base=mpBase();if(!base||MP.ws)return;
  const name=($('mpName').value.trim()||'Player').slice(0,16);try{localStorage.setItem('playerName',name)}catch(e){}
  MP.name=name;$('mpJoin').disabled=true;$('mpNote').textContent='Connecting...';
  let ws;try{ws=new WebSocket((location.protocol==='https:'?'wss://':'ws://')+base)}catch(e){$('mpNote').textContent='Could not connect.';$('mpJoin').disabled=false;return}
  MP.ws=ws;let opened=false;
  ws.onopen=()=>{opened=true;ws.send(JSON.stringify({t:'join',name}))};
  ws.onmessage=ev=>{let m;try{m=JSON.parse(ev.data)}catch(e){return}mpMsg(m)};
  ws.onerror=()=>{};
  ws.onclose=()=>{if(MP.ws!==ws)return;MP.ws=null;if(MP.on){mpLeave();mpToast('DISCONNECTED FROM HOST')}else{$('mpNote').textContent=opened?'Disconnected.':'Could not connect to the host.';$('mpJoin').disabled=false}}}
function mpSpawn(){const C=NAV.cells;if(!C.length)return{x:ctr.x,y:0,z:ctr.z};let best=C[0],bd=-1;
  for(let t=0;t<16;t++){const c=C[(Math.random()*C.length)|0];let d=1e9;MP.av.forEach(a=>{if(a.hp>0)d=Math.min(d,Math.hypot(a.pos.x-c.x,a.pos.z-c.z))});if(d>bd){bd=d;best=c}}return best}
function mpTag(a,name,hp){
  const showHp=typeof hp==='number'?Math.max(0,Math.min(100,hp)):(typeof a.hp==='number'?a.hp:100);
  const key=name+'|'+Math.round(showHp/5);
  if(a.tag&&a.tagKey===key)return;
  a.tagKey=key;
  const c=document.createElement('canvas');c.width=256;c.height=84;const x=c.getContext('2d');
  x.font='bold 28px system-ui,sans-serif';x.textAlign='center';x.textBaseline='middle';
  x.lineWidth=6;x.strokeStyle='rgba(0,0,0,.9)';x.strokeText(name,128,28);
  x.fillStyle='#ffe28a';x.fillText(name,128,28);
  const bw=148,bh=10,bx=(256-bw)/2,by=54;
  x.fillStyle='rgba(0,0,0,.72)';x.fillRect(bx-2,by-2,bw+4,bh+4);
  x.fillStyle=showHp>50?'#4cd964':showHp>25?'#ffb428':'#ff3b30';
  x.fillRect(bx,by,bw*(showHp/100),bh);
  const t=new THREE.CanvasTexture(c);t.encoding=THREE.sRGBEncoding;
  if(!a.tag){
    a.tag=new THREE.Sprite(new THREE.SpriteMaterial({map:t,transparent:true,depthWrite:false,fog:false}));
    a.tag.scale.set(1.38,.45,1);a.tag.position.y=2.28;a.holder.add(a.tag);
  }else{
    a.tag.material.map.dispose();a.tag.material.map=t;a.tag.material.needsUpdate=true;
  }
  a.nameShown=name;
}
function mpAddAvatar(p){
  if(!TT)return null;const inst=TT.instantiate(),rig=makeRig(inst);attachPistol(rig);
  const holder=new THREE.Group();holder.add(inst.root);inst.root.scale.setScalar(.00973);
  inst.meshes.forEach(m=>{m.castShadow=true});
  const body=new THREE.Mesh(new THREE.CylinderGeometry(.38,.38,1.2,8),new THREE.MeshBasicMaterial());
  const head=new THREE.Mesh(new THREE.SphereGeometry(.22,8,6),new THREE.MeshBasicMaterial());
  body.position.y=.85;head.position.y=1.63;body.visible=head.visible=false;
  const a={id:p.id,holder,inst,rig,st:{phase:0,walk:0,lean:0,aim:1,kick:0,dead:0},
    pos:new V3(p.x||0,p.y||0,p.z||0),yaw:(p.ry||0)+Math.PI,tx:p.x||0,ty:p.y||0,tz:p.z||0,ry:p.ry||0,
    hp:typeof p.hp==='number'?p.hp:100,alive:p.alive!==false,deadT:0,name:p.name||'Player',tag:null,tagKey:'',hitboxes:[body,head],vx:0,vz:0};
  body.userData={mp:a,head:false};head.userData={mp:a,head:true};
  holder.add(body,head);
  MP.hitboxes.push(body,head);
  mpTag(a,a.name,a.hp);scene.add(holder);holder.position.copy(a.pos);MP.av.set(p.id,a);return a;
}
function mpRemoveAvatar(id){
  const a=MP.av.get(id);if(!a)return;
  if(a.hitboxes){a.hitboxes.forEach(h=>{const idx=MP.hitboxes.indexOf(h);if(idx>=0)MP.hitboxes.splice(idx,1)});}
  scene.remove(a.holder);MP.av.delete(id);
}
function mpBoard(list){const s=[...list].sort((a,b)=>b.kills-a.kills||a.deaths-b.deaths).slice(0,5);const hc=$('mpCountHud');if(hc)hc.textContent=list.length+' ONLINE';
  $('mpBoard').innerHTML=s.map(p=>'<div'+(p.id===MP.id?' class="me"':'')+'><b>'+esc(p.name)+'</b><span>'+p.kills+' / '+p.deaths+'</span></div>').join('')}
function mpFeed(k){const f=$('mpFeed'),d=document.createElement('div');d.innerHTML='<b>'+esc(k.killerName)+'</b> x '+esc(k.victimName);f.prepend(d);setTimeout(()=>d.remove(),4500);while(f.children.length>4)f.lastChild.remove()}
function mpState(list){
  const seen=new Set();
  for(const p of list){
    if(p.id===MP.id){if(typeof p.kills==='number'){kills=p.kills;score=kills*100;}if(typeof p.deaths==='number'){MP.deaths=p.deaths;}hud();continue}
    seen.add(p.id);let a=MP.av.get(p.id)||mpAddAvatar(p);if(!a)continue;
    a.tx=p.x;a.ty=p.y;a.tz=p.z;a.ry=p.ry;a.hp=typeof p.hp==='number'?p.hp:100;a.alive=p.alive!==false;a.name=p.name||'Player';mpTag(a,a.name,a.alive?a.hp:0)}
  for(const id of [...MP.av.keys()])if(!seen.has(id))mpRemoveAvatar(id);
  mpBoard(list)}
function mpDie(by,byName,wasHead){const k=MP.av.get(by);const kn=byName||(k?k.name:'ENEMY');AU.die();state='dead';hp=0;hud();held=hL=hR=hM=false;scoped=false;$('bScope')&&$('bScope').classList.remove('on');vib([80,40,220]);try{document.exitPointerLock()}catch(e){}  $('touch').classList.remove('on');MP.deaths=(MP.deaths||0)+1;if(MP.fb&&window.AndroidMP){try{window.AndroidMP.sendKill(by||'',kn,!!wasHead);window.AndroidMP.sendState(+P.x.toFixed(2),+P.y.toFixed(2),+P.z.toFixed(2),+yaw.toFixed(3),+pitch.toFixed(3),cur?cur.kind:'rifle',false,0,kills,MP.deaths)}catch(e){}}  if(MP.respawnTimer)clearInterval(MP.respawnTimer);MP.respawnLeft=3;const upd=()=>{$('mpDeadTxt').textContent='ELIMINATED BY '+kn.toUpperCase()+(wasHead?' (HEADSHOT)':'')+' • RESPAWN IN '+MP.respawnLeft+'S'};upd();$('mpDead').style.display='flex';MP.respawnTimer=setInterval(()=>{MP.respawnLeft--;if(MP.respawnLeft<=0){clearInterval(MP.respawnTimer);MP.respawnTimer=null;if(MP.on&&state==='dead')mpRespawn()}else upd()},1000)}
function mpRespawn(){if(MP.respawnTimer){clearInterval(MP.respawnTimer);MP.respawnTimer=null}const c=mpSpawn();P.set(c.x,c.y,c.z);S0.copy(P);vy=0;hvx=hvz=0;hurt=0;hp=100;state='play';$('mpDead').style.display='none';$('touch').classList.add('on');
  Object.values(weapons).forEach(w=>{w.ammo=w.mag});reloading=false;hudAmmo();hud();MP.lastSent='';if(MP.fb&&window.AndroidMP){try{window.AndroidMP.sendState(+P.x.toFixed(2),+P.y.toFixed(2),+P.z.toFixed(2),+yaw.toFixed(3),+pitch.toFixed(3),cur?cur.kind:'rifle',true,100,kills,MP.deaths)}catch(e){}}if(!isTouch){try{ren.domElement.requestPointerLock()}catch(e){}}}
function mpMsg(m){
  switch(m.t){
    case 'welcome':MP.id=m.id;mpStageSync(m.stage|0);startMP();break;
    case 'full':$('mpNote').textContent='This room is full.';$('mpJoin').disabled=true;break;
    case 'state':if(MP.on)mpState(m.players);break;
    case 'shot':{if(!MP.on||m.id===MP.id)break;const o=new V3(m.ox,m.oy,m.oz),d=new V3(m.dx,m.dy,m.dz);rc.set(o,d);rc.far=120;const h=rc.intersectObjects(solids,false)[0];
      const end=h?h.point.clone():o.clone().addScaledVector(d,120),from=o.clone().addScaledVector(d,.6);from.y-=.15;
      AU.enemyShot(from);addTracer(from,end,'e',160);const a=MP.av.get(m.id);if(a)a.st.kick=1;break}
    case 'hit':{if(!MP.on)break;
      if(m.target===MP.id){if(state==='dead')break;const dmg=typeof m.damage==='number'?m.damage:25;hp=typeof m.hp==='number'?m.hp:Math.max(0,hp-dmg);AU.hurt(dmg);lastHit=performance.now()/1000;hurt=Math.min(1,hurt+.5);hud();vib(45);if(MP.fb&&window.AndroidMP){try{window.AndroidMP.sendState(+P.x.toFixed(2),+P.y.toFixed(2),+P.z.toFixed(2),+yaw.toFixed(3),+pitch.toFixed(3),cur?cur.kind:'rifle',hp>0,hp,kills,MP.deaths)}catch(e){}}if(hp<=0)mpDie(m.by,m.byName,!!m.head)}
      if(m.by===MP.id){const h=$('hit');h.className=m.hp<=0?'kill':'';h.style.opacity=1;setTimeout(()=>{h.style.opacity=0},110);AU.hitTick(!!m.head,m.hp<=0);
        const a=MP.av.get(m.target);if(a)AU.flesh(new V3(a.pos.x,a.pos.y+(m.head?1.6:1.1),a.pos.z),!!m.head)}break}
    case 'kill':if(MP.on)mpFeed(m);break;
    case 'respawn':if(MP.on&&m.id===MP.id&&state==='dead')mpRespawn();break;
    case 'stage':if(typeof m.stage==='number'){stageIdx=Math.max(0,Math.min(STAGES.length-1,m.stage|0));applyStage(STAGES[stageIdx])}break;    case 'botFill':{MP.botFill=!!m.enabled;const bb=$('mpBotsBtn');if(bb)bb.textContent='AI BOTS: '+(MP.botFill?'ON':'OFF');if(MP.on){if(MP.botFill&&enemies.length<3){for(let i=enemies.length;i<3;i++)spawnEnemy()}else if(!MP.botFill){clearEnemies()}}break}    case 'leave':mpRemoveAvatar(m.id);break}}
function startMP(){MP.on=true;hideMP();$('mpHud').style.display='block';$('mpFeed').innerHTML='';beginGame()}
function mpLeave(){if(MP.respawnTimer){clearInterval(MP.respawnTimer);MP.respawnTimer=null}const ws=MP.ws;MP.ws=null;const wasFb=MP.fb;MP.on=false;MP.fb=false;try{ws&&ws.close()}catch(e){}
  for(const id of [...MP.av.keys()])mpRemoveAvatar(id);MP.hitboxes.length=0;clearEnemies();if(wasFb&&window.AndroidMP){try{window.AndroidMP.onLeaveMatch()}catch(e){return}}
  $('mpDead').style.display='none';$('mpPause').style.display='none';$('mpHud').style.display='none';
  try{document.exitPointerLock()}catch(e){}try{AU.ambient(false)}catch(e){}
  held=hL=hR=hM=false;scoped=false;state='menu';$('touch').classList.remove('on');showMenu()}
function mpUpdate(dt){
  for(const a of MP.av.values()){
    const k=Math.min(1,dt*14),ox=a.pos.x,oz=a.pos.z;
    if(Math.hypot(a.tx-a.pos.x,a.tz-a.pos.z)>6)a.pos.set(a.tx,a.ty,a.tz);   // respawn / teleport: snap
    a.pos.x+=(a.tx-a.pos.x)*k;a.pos.y+=(a.ty-a.pos.y)*k;a.pos.z+=(a.tz-a.pos.z)*k;
    const sp=Math.hypot(a.pos.x-ox,a.pos.z-oz)/Math.max(dt,.001),dy=((a.ry+Math.PI-a.yaw+Math.PI*3)%(Math.PI*2))-Math.PI;a.yaw+=dy*Math.min(1,dt*12);
    const walk=Math.min(1,sp/3.4*1.2);
    a.st.phase+=dt*(5+Math.min(sp,9)*1.5)*(walk>.05?1:0);a.st.walk+=(walk-a.st.walk)*Math.min(1,dt*8);a.st.lean+=((sp>5?1:0)-a.st.lean)*Math.min(1,dt*5);a.st.kick*=Math.max(0,1-dt*9);
    if(!a.alive||a.hp<=0){a.deadT+=dt;const u=Math.min(1,a.deadT/.55),ez=u*u*(3-2*u);a.st.dead=ez;a.holder.position.set(a.pos.x,a.pos.y+.1*ez,a.pos.z);a.holder.rotation.set(-Math.PI/2*ez,a.yaw,0,'YXZ');a.holder.updateMatrixWorld(true);
      posRig(a.rig,{phase:a.st.phase,walk:0,lean:0,aim:1-ez,kick:0,dead:ez},a.holder.quaternion)}
    else{a.deadT=0;a.st.dead=0;a.holder.position.copy(a.pos);a.holder.rotation.set(0,a.yaw,0);a.holder.updateMatrixWorld(true);posRig(a.rig,a.st,a.holder.quaternion)}
    a.tag.visible=a.alive&&a.hp>0}
  MP.sendT+=dt;
  if(MP.fb&&window.AndroidMP&&MP.sendT>=.085){
    MP.sendT=0;
    const rx=+P.x.toFixed(2),ry2=+P.y.toFixed(2),rz=+P.z.toFixed(2),rw=+yaw.toFixed(3),rp=+pitch.toFixed(3),wk=cur?cur.kind:'rifle',al=state!=='dead'&&hp>0;
    const sig=rx+','+ry2+','+rz+','+rw+','+wk+','+al+','+hp;
    if(sig!==MP.lastSent){
      MP.lastSent=sig;
      try{window.AndroidMP.sendState(rx,ry2,rz,rw,rp,wk,al,hp,kills,MP.deaths||0)}catch(e){}
    }
  }else if(MP.sendT>=.05&&MP.ws&&MP.ws.readyState===1){
    MP.sendT=0;MP.ws.send(JSON.stringify({t:'state',x:+P.x.toFixed(2),y:+P.y.toFixed(2),z:+P.z.toFixed(2),ry:+yaw.toFixed(3),pitch:+pitch.toFixed(3)}))
  }}
{ const ui=()=>{try{AU.ui()}catch(e){}};
  $('mbMulti').onclick=()=>{ui();showMP()};$('mpBack').onclick=()=>{ui();hideMP();if(MP.ws&&!MP.on){const w=MP.ws;MP.ws=null;try{w.close()}catch(e){}}};
  $('mpJoin').onclick=()=>{ui();joinMP()};$('mpAddr').addEventListener('change',mpRefresh);
  $('mpResume').onclick=()=>{ui();$('mpPause').style.display='none';state='play';$('touch').classList.add('on');if(post)post.resetHistory();if(!isTouch){try{ren.domElement.requestPointerLock()}catch(e){}}};
  $('mpLeave').onclick=()=>{ui();mpLeave()}}

// ================= input =================
function jump(){if(onGround&&!noclip&&!sliding){vy=7.2;onGround=false;AU.jump()}}
function trySlide(){
  if(state!=='play'||sliding||slideCD>0||!onGround||noclip)return;
  const spd=Math.hypot(hvx,hvz);
  if(spd<4.5)return; // need some forward momentum
  sliding=true;AU.slide();slideT=.55;slideCD=1.15;
  // lock direction to current velocity / look
  const len=Math.hypot(hvx,hvz)||1;
  hvx=(hvx/len)*13.5;hvz=(hvz/len)*13.5;
}
document.addEventListener('pointerlockchange',()=>{if(!isTouch&&document.pointerLockElement!==ren.domElement&&state==='play')pauseGame()});
document.addEventListener('click',e=>{if(!isTouch&&state==='play'&&document.pointerLockElement!==ren.domElement&&!e.target.closest('button'))try{ren.domElement.requestPointerLock()}catch(x){}});
document.addEventListener('mousemove',e=>{if(state!=='play'||isTouch||document.pointerLockElement!==ren.domElement)return;const k=1-.55*ads;yaw-=e.movementX*.0022*k*lookSens;pitch=Math.max(-1.5,Math.min(1.5,pitch-e.movementY*.0022*k*lookSens))});
addEventListener('keydown',e=>{keys[e.code]=true;if(state!=='play')return;
  if(e.code==='KeyR')reload();if(e.code==='KeyN')noclip=!noclip;if(e.code==='Space')jump();if(e.code==='ControlLeft'||e.code==='KeyC')trySlide();if(e.code==='Digit1')switchTo('rifle');if(e.code==='Digit2')switchTo('pistol');if(e.code==='KeyQ')toggleWeapon();if(e.code==='KeyF')spot.intensity=spot.intensity>0?0:3.4});
addEventListener('keyup',e=>keys[e.code]=false);
addEventListener('mousedown',e=>{if(state!=='play'||isTouch)return;if(e.button===2)scoped=true;else{hM=true;tapQ=performance.now()}});
addEventListener('mouseup',e=>{if(isTouch)return;if(e.button===2)scoped=false;else hM=false});
addEventListener('contextmenu',e=>e.preventDefault());
if(isTouch){
  const stick=$('stick'),knob=$('knob');
  let stickId=null,lookId=null,fireDragId=null,fireLast={},last={};
  const setStick=t=>{
    const r=stick.getBoundingClientRect();
    let dx=(t.clientX-r.left-r.width/2)/(r.width/2),dy=(t.clientY-r.top-r.height/2)/(r.height/2);
    const l=Math.hypot(dx,dy);if(l>1){dx/=l;dy/=l}
    const dz=0.08;if(l<dz){dx=0;dy=0}
    mv.x=dx;mv.y=dy;
    const maxR=r.width*0.32;
    knob.style.transform='translate('+(dx*maxR)+'px,'+(dy*maxR)+'px)';
    stick.classList.toggle('sprinting',l>0.84&&dy<-0.45);
  };
  const applyLook=(dx,dy)=>{
    const k=1-.56*ads;
    const mag=Math.hypot(dx,dy);
    const accel=1+Math.min(0.65,mag*0.022);
    yaw-=dx*.0056*k*accel*lookSens;
    pitch=Math.max(-1.48,Math.min(1.48,pitch-dy*.0052*k*accel*lookSens));
  };
  const endTouch=id=>{
    if(id===stickId){stickId=null;mv.x=mv.y=0;knob.style.transform='';stick.classList.remove('sprinting')}
    if(id===lookId)lookId=null;
    if(id===fireDragId){fireDragId=null;hL=false;const bf=$('bFireR');bf&&bf.classList.remove('on');const bfl=$('bFireL');bfl&&bfl.classList.remove('on')}
  };
  document.addEventListener('touchstart',e=>{
    if(state!=='play'||settingsOpen)return;
    let used=false;
    for(const t of e.changedTouches){
      if(t.target.closest('button,#settings,#settingsBtn,#credits,#creditBtn,#mpPause,#mpDead'))continue;
      used=true;
      const inStickZone=stick.contains(t.target)||(stickId===null&&t.clientX<innerWidth*0.38&&t.clientY>innerHeight*0.32);
      if(inStickZone){stickId=t.identifier;setStick(t)}
      else if(lookId===null){lookId=t.identifier;last={x:t.clientX,y:t.clientY}}
    }
    if(used)e.preventDefault();
  },{passive:false});
  document.addEventListener('touchmove',e=>{
    if(state!=='play'||settingsOpen)return;
    for(const t of e.changedTouches){
      if(t.identifier===stickId)setStick(t);
      else if(t.identifier===lookId){applyLook(t.clientX-last.x,t.clientY-last.y);last={x:t.clientX,y:t.clientY}}
      else if(t.identifier===fireDragId){applyLook(t.clientX-fireLast.x,t.clientY-fireLast.y);fireLast={x:t.clientX,y:t.clientY}}
    }
    if(stickId!==null||lookId!==null||fireDragId!==null)e.preventDefault();
  },{passive:false});
  const end=e=>{for(const t of e.changedTouches)endTouch(t.identifier)};
  document.addEventListener('touchend',end);document.addEventListener('touchcancel',end);
  const btn=(id,dn,up)=>{const b=$(id);if(!b)return;b.addEventListener('touchstart',e=>{e.preventDefault();e.stopPropagation();dn(e.changedTouches[0],b)},{passive:false});b.addEventListener('touchend',e=>{e.preventDefault();up&&up(e.changedTouches[0],b)},{passive:false});b.addEventListener('touchcancel',()=>up&&up(null,b))};
  const fireDown=(t,b)=>{hL=true;tapQ=performance.now();b&&b.classList.add('on');if(t){fireDragId=t.identifier;fireLast={x:t.clientX,y:t.clientY}}};
  const fireUp=(t,b)=>{if(!t||t.identifier===fireDragId){fireDragId=null;hL=false;b&&b.classList.remove('on')}};
  btn('bFireR',fireDown,fireUp);
  btn('bFireL',fireDown,fireUp);
  btn('bJump',jump);
  btn('bSlide',trySlide);
  btn('bReload',reload);
  btn('bSwap',toggleWeapon);
  btn('bPause',pauseGame);
  btn('bScope',()=>{
    scoped=!scoped;
    hR=scoped;
    $('bScope').classList.toggle('on',scoped);
    vib(10);
  });
}addEventListener('resize',()=>{setFov();ren.setSize(innerWidth,innerHeight);if(post)try{post.resize()}catch(e){}});

// ================= player shooting =================
function shoot(){const w=cur,now=performance.now()/1000;if(!w||switching||reloading||now-lastShot<w.delay)return;
  if(w.ammo<=0){AU.dry();reload();return}
  lastShot=now;w.ammo--;hudAmmo();shotFired=true;AU.shot(w.kind);
  if(w.kind==='rifle')playOne(w,'Fire',w.fireTS);else playOne(w,'Aim_Fire',w.fireTS);
  kick=1;flashT=.08;muzzleLight.intensity=2.2;w.flash.visible=true;
  w.flashStar.material.rotation=Math.random()*6.28;
  w.flashStar.scale.setScalar(.22+Math.random()*.12);
  if(w.flashGlow)w.flashGlow.scale.setScalar(.18+Math.random()*.1);
  if(w.flashHalo)w.flashHalo.scale.setScalar(.32+Math.random()*.14);
  pitchKick+=w.kind==='rifle'?.004:.007;vib(w.kind==='rifle'?9:16);alertNear(30);
  cam.updateMatrixWorld();rc.far=300;const sp=(1-ads)*.01+.0015;rc.setFromCamera({x:rnd(-sp,sp),y:rnd(-sp,sp)},cam);
  const allTargets=(MP.on&&MP.hitboxes.length)?hitboxes.concat(MP.hitboxes.filter(h=>h.userData.mp&&h.userData.mp.alive&&h.userData.mp.hp>0)):hitboxes;
  const th=rc.intersectObjects(allTargets,false)[0],wh=rc.intersectObjects(solids,false)[0],hitE=th&&(!wh||th.distance<=wh.distance);
  const end=hitE?th.point.clone():wh?wh.point.clone():rc.ray.origin.clone().addScaledVector(rc.ray.direction,120);
  if(MP.on){const ro=rc.ray.origin,rd=rc.ray.direction;
    if(MP.fb&&window.AndroidMP){try{window.AndroidMP.sendShot(+ro.x.toFixed(2),+ro.y.toFixed(2),+ro.z.toFixed(2),+rd.x.toFixed(3),+rd.y.toFixed(3),+rd.z.toFixed(3),w.kind)}catch(e){}}
    else if(MP.ws&&MP.ws.readyState===1){MP.ws.send(JSON.stringify({t:'shoot',ox:ro.x,oy:ro.y,oz:ro.z,dx:rd.x,dy:rd.y,dz:rd.z,range:wh?wh.distance:300}))}
  }
  const ndc=w.muz.clone().add(w.vm.position).project(vmCam),sd=new V3(ndc.x,ndc.y,.5).unproject(cam).sub(cam.position).normalize();
  const muzzleWorld=cam.position.clone().addScaledVector(sd,1.15);
  addTracer(muzzleWorld.clone(),end,'p',280);
  // muzzle fire sparks (several small particles bursting from barrel)
  for(let i=0;i<(w.kind==='rifle'?5:4);i++){
    const dir=sd.clone().add(new V3(rnd(-.35,.35),rnd(-.25,.4),rnd(-.35,.35))).normalize();
    addSpark(muzzleWorld.clone().addScaledVector(dir,rnd(.05,.2)), dir.multiplyScalar(rnd(3,8)));
  }
  if(hitE){AU.flesh(end,th.object.userData.head)}else if(wh){AU.impact(kindOf(wh),end)}
  if(hitE||wh){addSpark(end);addSpark(end.clone().add(new V3(rnd(-.1,.1),rnd(0,.15),rnd(-.1,.1))));}
  if(hitE){
    if(th.object.userData.mp){
      const mpTarget=th.object.userData.mp,hs=!!th.object.userData.head;
      const dmg=Math.round(w.dmg*(hs?2.35:1));
      const willKill=(mpTarget.hp-dmg)<=0;
      $('hit').className=willKill?'kill':'';$('hit').style.opacity=1;setTimeout(()=>{$('hit').style.opacity=0},130);
      AU.hitTick(hs,willKill);vib(hs?24:14);
      if(MP.fb&&window.AndroidMP){try{window.AndroidMP.sendHit(mpTarget.id,dmg,hs,w.kind)}catch(e){}}
    }else if(th.object.userData.e){
      const e=th.object.userData.e,hs=!!th.object.userData.head;
      if(!e.dead){e.hp-=w.dmg*(hs?2.4:1);e.hurtT=.25;e.state='attack';e.lastSeen.copy(P);
        $('hit').className='';$('hit').style.opacity=1;setTimeout(()=>{$('hit').style.opacity=0},110);
        AU.hitTick(hs,e.hp<=0);if(e.hp<=0){$('hit').className='kill';killEnemy(e,hs)}}
    }
  }}

// ================= main loop =================
const clock=new THREE.Clock(),mbS=new THREE.Vector2(),mbT=new THREE.Vector2();let lastYaw=0,lastPitch=0,frames=0,fpsT=0,fpsN=0,qChecked=false,postChecked=0,tAll=0,fpsAcc=0,fpsCnt=0,yawV=0,pitchV=0;
function loop(){requestAnimationFrame(loop);frAcc+=clock.getDelta();
  if(fpsCap>0&&frAcc<1/fpsCap-.0025)return;   // optional frame cap (Max = no cap, runs at the screen's refresh rate)
  const dt=Math.min(frAcc,.05);frAcc=0;tAll+=dt;AU.listener(cam.position,yaw,pitch);
  fpsAcc+=dt;fpsCnt++;if(fpsAcc>=.5){fpsShown=fpsCnt/fpsAcc;fpsAcc=0;fpsCnt=0;if(showFps)$('fpsEl').textContent=Math.round(fpsShown)+' FPS'}
  if(state==='play'&&!settingsOpen){
    const kf=(keys.KeyW?1:0)-(keys.KeyS?1:0),ks=(keys.KeyD?1:0)-(keys.KeyA?1:0);let f=kf||-mv.y,s=ks||mv.x;const il=Math.hypot(f,s);if(il>1){f/=il;s/=il}
    const run=(keys.ShiftLeft||Math.hypot(mv.x,mv.y)>.92)&&f>0&&!sliding;
    // slide timers
    if(slideCD>0)slideCD-=dt;
    if(sliding){slideT-=dt;if(slideT<=0||!onGround){sliding=false;slideT=0}}
    const spd=noclip?(run?30:10):(sliding?13.8:(run?9.5:5.5))*(scoped&&!sliding?.6:1);
    const tx=(-Math.sin(yaw)*f+Math.cos(yaw)*s)*spd,tz=(-Math.cos(yaw)*f-Math.sin(yaw)*s)*spd;
    // less steering authority + lower friction while sliding
    const kk=1-Math.exp(-(sliding?4.5:14)*dt);
    if(noclip){const cp=Math.cos(pitch);P.x+=(-Math.sin(yaw)*cp*f+Math.cos(yaw)*s)*spd*dt;P.z+=(-Math.cos(yaw)*cp*f-Math.sin(yaw)*s)*spd*dt;P.y+=(Math.sin(pitch)*f+(keys.Space?1:0)-(keys.ControlLeft?1:0))*spd*dt;vy=0}
    else{
      if(sliding){
        // keep strong forward momentum, light steer
        const len=Math.hypot(hvx,hvz)||1;
        const fx=-Math.sin(yaw),fz=-Math.cos(yaw);
        hvx+=(fx*13.5-hvx)*Math.min(1,dt*3)+(tx*.25);
        hvz+=(fz*13.5-hvz)*Math.min(1,dt*3)+(tz*.25);
      }else{
        hvx+=(tx-hvx)*kk;hvz+=(tz-hvz)*kk;
      }
      const dx=hvx*dt,dz=hvz*dt;
      const blk=(ax,az)=>{const l=Math.hypot(ax,az);if(!l)return false;d3.set(ax/l,0,az/l);for(const h of [sliding?.25:.4,sliding?.7:1.2]){rc.set(o3.set(P.x,P.y+h,P.z),d3);rc.far=l+.35;if(rc.intersectObjects(solids,false).length)return true}return false};
      if(dx&&!blk(dx,0))P.x+=dx;if(dz&&!blk(0,dz))P.z+=dz;
      const g=groundAt(P.x,P.z,P.y+.6,3);vy-=24*dt;P.y+=vy*dt;
      if(g!==null&&P.y<=g+.03&&vy<=0){if(!onGround&&vy<-3.5)AU.land(lastGK);P.y=g;vy=0;onGround=true}else onGround=false;
      if(P.y<box.min.y-20){P.copy(S0);vy=0}}
    held=hL||hR||hM;
    if(cur){const tv=performance.now()-tapQ<160;
      if(cur.auto){if(held||tv){shotFired=false;shoot();if(shotFired)tapQ=0}}
      else if(tv){shotFired=false;shoot();if(shotFired)tapQ=0}}
    if(onGround&&!sliding&&!noclip){const sp2=Math.hypot(hvx,hvz);stepD+=sp2*dt;const run2=sp2>7.5;if(stepD>(run2?2.2:1.7)&&sp2>1.2){stepD=0;AU.step(lastGK,run2,scoped)}}else if(!onGround)stepD=0;
    const now=performance.now()/1000;if(!MP.on&&hp<100&&now-lastHit>5&&hp>0){hp=Math.min(100,hp+12*dt);hud()}
    sprintK+=((run&&Math.hypot(hvx,hvz)>6?1:0)-sprintK)*Math.min(1,dt*6);
    const bSlide=$('bSlide');if(bSlide)bSlide.classList.toggle('on',sliding);
    // smooth eye height (stand 1.7 → slide ~0.95)
    const targetEye=sliding?0.95:1.7;
    eyeH+=(targetEye-eyeH)*Math.min(1,dt*10);
    for(const e of enemies)updEnemy(e,dt);
  }
  // camera / weapon
  const spdNow=Math.hypot(hvx,hvz),moving=state==='play'&&onGround&&spdNow>.8,runNow=spdNow>7.5;
  yaw+=0;pitch=Math.max(-1.5,Math.min(1.5,pitch+pitchKick));pitchKick*=Math.max(0,1-dt*14);
  const adsPrev=ads;ads+=((scoped?1:0)-ads)*Math.min(1,dt*12);
  cam.position.set(P.x,P.y+eyeH+(moving&&!sliding?Math.sin(tAll*(runNow?14:10))*.018*(1-ads):0),P.z);cam.rotation.set(pitch,yaw,(moving?Math.sin(tAll*(runNow?7:5))*.006:0)-(hvx*Math.cos(yaw)-hvz*Math.sin(yaw))*.0008);
  applyZoom();skyMesh.position.copy(cam.position);
  $('scopeFx').style.opacity=ads;$('cross').style.opacity=1-ads*.4;
  kick*=Math.max(0,1-dt*12);
  for(const k in weapons){const w=weapons[k];if(w!==cur)continue;
    const bb=bob;bob+=((moving?1:0)-bob)*Math.min(1,dt*8);const amp=w.kind==='rifle'?bob*(1-ads*.8):bob*.15;
    bobPh+=dt*(runNow?11:7)*(moving?1:0);
    w.vm.position.set(w.base.x+vmShift*(1-ads)+w.adsD.x*ads+Math.sin(bobPh)*.004*amp,w.base.y+w.adsD.y*ads+Math.abs(Math.sin(bobPh))*.006*amp,w.base.z+w.adsD.z*ads+kick*.035*(1-ads*.5));w.vm.rotation.x=kick*.03;
    animWeapon(w,dt,moving?Math.min(1,spdNow/5.5):0,runNow)}
  if(flashT>0){flashT-=dt;
    if(cur&&cur.flash){const u=Math.max(0,flashT/.08);cur.flash.visible=u>0;
      if(cur.flashStar)cur.flashStar.material.opacity=u;
      if(cur.flashGlow)cur.flashGlow.material.opacity=u*.85;
      if(cur.flashHalo)cur.flashHalo.material.opacity=u*.5}
    if(flashT<=0){muzzleLight.intensity=0;if(cur)cur.flash.visible=false}}
  if(MP.on)mpUpdate(dt);
  updateFx(dt);if(state==='play')updateDust(dt);hurt=Math.max(0,hurt-dt*1.2);
  // render
  if(menuActive){renderMenu(dt,tAll)}
  else if(state!=='menu'||!started||MP.on){
   frames++;if(frames%3===0)ren.shadowMap.needsUpdate=true;
   if(post&&post.on){
    const idt=1/Math.max(dt,.004),sm=Math.min(1,dt*16);yawV+=((yaw-lastYaw)*idt-yawV)*sm;pitchV+=((pitch-lastPitch)*idt-pitchV)*sm;lastYaw=yaw;lastPitch=pitch;
    const a=cam.aspect,vf=rad(cam.fov),hf=2*Math.atan(Math.tan(vf/2)*a),fq=Math.max(0,Math.min(1,(fpsShown-32)/26)),SH=.0075;
    mbT.set(-yawV*SH/hf,pitchV*SH/vf).multiplyScalar(fq);mbS.copy(mbT);const L=mbS.length();if(L>.018)mbS.multiplyScalar(.018/L);
    const rad2=fq*Math.min(.012,spdNow/9.5*.003+(runNow?.002:0)+kick*.004+hurt*.003);
    post.mbK=1-ads*.7;
    try{post.render(scene,cam,vmScene,vmCam,!!cur,tAll,mbS,rad2,hurt*.55);
      if(postChecked<4){postChecked++;if(postChecked===3){const bad=post.broken();if(bad.length){warn('Post FX shader failed, using basic rendering: '+String(bad[0]).slice(0,100));post.on=false;applyStage(STG)}}}
    }catch(e){warn('Post FX error: '+(e.message||e));post.on=false;applyStage(STG)}
   }
   if(!post||!post.on){ren.setRenderTarget(null);ren.clear();ren.render(scene,cam);ren.clearDepth();if(cur)ren.render(vmScene,vmCam)}
  }
  // adaptive quality
  if(post&&post.on&&state==='play'){fpsT+=dt;fpsN++;if(fpsT>1.8){const fps=fpsN/fpsT;fpsT=0;fpsN=0;if(fps<44&&post.level>0){post.setLevel(post.level-1);if(post.level<2){sun.castShadow=false;sun.intensity=STG.sun*.45}}}}
}
cur&&(cur.vm.visible=false);
if(0)window.__bs={heal(){hp=100},aimAt(i){const e=enemies[i];const dx=e.pos.x-P.x,dz=e.pos.z-P.z;yaw=Math.atan2(-dx,-dz);pitch=Math.atan2(1.55-1.7,Math.hypot(dx,dz))},get kills(){return kills},enemies,NAV,P,tracers,get state(){return state},get hp(){return hp},get cur(){return cur}};
try{initDust()}catch(e){};loaded=true;
if(!NAV.cells.length||!TT)warn('Some assets failed to load');
applyStage(STAGES[0]);
  window.__mpReceive=function(m){if(!m)return;mpMsg(m)};
  window.__bsStartOnline=function(cfg){
    if(!cfg)return;
    MP.id=cfg.id;MP.name=cfg.name||'Player';MP.roomCode=cfg.roomCode||'';MP.fb=true;MP.botFill=!!cfg.botFill;MP.deaths=0;MP.lastSent='';
    stageIdx=Math.max(0,Math.min(STAGES.length-1,(cfg.stage|0)));
    const rc=$('mpRoomHud');if(rc)rc.textContent=MP.roomCode?('ROOM '+MP.roomCode):'ONLINE';
    const bb=$('mpBotsBtn');if(bb)bb.textContent='AI BOTS: '+(MP.botFill?'ON':'OFF');
    if(typeof cfg.lookSens==='number')lookSens=cfg.lookSens;
    if(typeof cfg.ctrlScale==='number'){ctrlScale=cfg.ctrlScale;applyCtrlStyle()}
    if(typeof cfg.ctrlOpacity==='number'){ctrlOpacity=cfg.ctrlOpacity;applyCtrlStyle()}
    if(typeof cfg.gfxLevel==='number'&&post){post.setLevel(cfg.gfxLevel)}
    startMP();
  };
  window.__bsStartSolo=function(cfg){
    MP.on=false;MP.fb=false;MP.botFill=false;
    stageIdx=Math.max(0,Math.min(STAGES.length-1,(cfg&&cfg.stage|0)||0));
    if(cfg){
      if(typeof cfg.lookSens==='number')lookSens=cfg.lookSens;
      if(typeof cfg.ctrlScale==='number'){ctrlScale=cfg.ctrlScale;applyCtrlStyle()}
      if(typeof cfg.ctrlOpacity==='number'){ctrlOpacity=cfg.ctrlOpacity;applyCtrlStyle()}
      if(typeof cfg.gfxLevel==='number'&&post){post.setLevel(cfg.gfxLevel)}
    }
    $('mpHud').style.display='none';$('mpDead').style.display='none';$('mpPause').style.display='none';
    beginGame();
  };
  window.__bsPauseGame=function(){if(state==='play')pauseGame()};
  const bBots=$('mpBotsBtn');if(bBots)bBots.onclick=()=>{try{AU.ui()}catch(e){}MP.botFill=!MP.botFill;bBots.textContent='AI BOTS: '+(MP.botFill?'ON':'OFF');if(MP.botFill&&enemies.length<3){for(let i=enemies.length;i<3;i++)spawnEnemy()}else if(!MP.botFill){clearEnemies()}};
  if(window.__BS_SKIP_MENU){document.body.classList.remove('menuOn');$('menu').style.display='none';$('stageSel').style.display='none';}
  else{showMenu();}
  loop();await finishLoading();
  if(window.AndroidMP&&window.AndroidMP.onGameReady){try{window.AndroidMP.onGameReady()}catch(e){}}
  if(window.__BS_PENDING_START){const c=window.__BS_PENDING_START;window.__BS_PENDING_START=null;if(c.mode==='online')window.__bsStartOnline(c);else window.__bsStartSolo(c);}
}catch(err){console.error(err);const lt=$('loadTip');if(lt){lt.style.color='#ff8a7a';lt.style.opacity=1;lt.textContent='ERROR: '+String(err&&err.message||err)}$('log').style.color='#ff6a6a';$('log').textContent='Error: '+String(err&&err.message||err)}
})();

