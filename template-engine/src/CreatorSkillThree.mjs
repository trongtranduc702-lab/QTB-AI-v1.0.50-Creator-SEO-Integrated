import {THREE} from '../../public/js/vendor/qtb-motion-3d-deps.mjs';

const turn = Math.PI * 2;
const material = (color, options) => new THREE.MeshStandardMaterial({color, roughness:.54, ...options});

function box(root, geometry, surface, x, y, z) {
  const mesh = new THREE.Mesh(geometry, surface);
  mesh.position.set(x, y, z);
  root.add(mesh);
  return mesh;
}

function makeCity(root, accent, secondary, clay) {
  box(root, new THREE.BoxGeometry(3,.17,2.25), material(secondary,{roughness:.8}), 0,-.11,0);
  for (const [i, [x,z,h]] of [[-.89,-.51,1.18],[.81,-.52,1.55],[-.81,.50,.76],[.81,.49,.97],[0,-.42,.7]].entries()) {
    const color = i%2===0 ? accent : secondary;
    box(root,new THREE.BoxGeometry(.56,h,.56),material(color),x,h/2,z);
    if (clay) {
      const roof=box(root,new THREE.ConeGeometry(.51,.36,4),material(secondary),x,h+.18,z);
      roof.rotation.y=Math.PI/4;
    } else {
      for(let level=.18;level<h-.12;level+=.29) {
        box(root,new THREE.BoxGeometry(.29,.08,.022),material('#cde6ec',{emissive:'#6d888b',emissiveIntensity:.2}),x,level,z+.287);
      }
    }
  }
}

function makeBlocks(root, accent, secondary) {
  box(root,new THREE.BoxGeometry(2.8,.18,2.2),material(secondary),0,-.14,0);
  for (const [i,[x,z,height]] of [[-.62,.34,.68],[.24,-.42,1.58],[.68,.42,1.05]].entries()){
    box(root,new THREE.BoxGeometry(.62,height,.62),material(i%2?secondary:accent),x,height/2,z);
    box(root,new THREE.BoxGeometry(.45,.13,.45),material(i%2?accent:secondary),x,height+.055,z);
  }
}

function makeCharacter(root, accent, secondary) {
  box(root,new THREE.CapsuleGeometry(.51,.48,10,24),material(secondary),0,.64,0);
  box(root,new THREE.SphereGeometry(.49,28,18),material(accent),0,1.52,0);
  for(const sign of [-1,1]){
    box(root,new THREE.SphereGeometry(.117,20,12),material('#eef7f8'),sign*.165,1.57,.437);
    box(root,new THREE.SphereGeometry(.058,16,12),material('#23283d'),sign*.165,1.58,.535);
    box(root,new THREE.SphereGeometry(.19,15,12),material(accent),sign*.46,1.8,-.03);
    box(root,new THREE.SphereGeometry(.22,16,12),material(accent),sign*.28,.15,.24);
  }
}

function makeSculpture(root, accent, secondary) {
  const ring=box(root,new THREE.TorusKnotGeometry(.66,.23,96,18,2,3),material(accent,{metalness:.45,roughness:.31}),0,1.04,0);
  ring.rotation.set(.32,.36,.48);
  box(root,new THREE.CylinderGeometry(1.04,1.16,.16,48),material(secondary,{metalness:.2}),0,.03,0);
}

function makePaperDiorama(root,accent,secondary) {
  function layer(points,y,z,color,parent=root){
    const shape=new THREE.Shape();
    shape.moveTo(...points[0]);
    for(const point of points.slice(1))shape.lineTo(...point);
    shape.closePath();
    return box(parent,new THREE.ExtrudeGeometry(shape,{depth:.035,bevelEnabled:false,curveSegments:1}),material(color,{roughness:.96}),0,y,z);
  }
  layer([[-2.05,0],[2.05,0],[2.05,2.9],[-2.05,2.9]],0,-1.33,'#e0bd94');
  layer([[-2,0],[-2,1.01],[-1.1,1.97],[-.54,1.45],[.36,2.14],[1.08,1.46],[2,1.92],[2,0]],0,-.98,'#bb7769');
  layer([[-2,0],[-2,.88],[-1.33,1.56],[-.68,.98],[.04,1.55],[.75,1.05],[1.32,1.51],[2,1.13],[2,0]],0,-.61,secondary);
  layer([[-2,0],[-2,.82],[-1.28,1.03],[-.68,.78],[.38,1.18],[1.13,.8],[2,1.04],[2,0]],0,-.24,'#769886');
  layer([[-2,0],[-2,.36],[-1.24,.53],[-.64,.35],[.25,.56],[.98,.36],[2,.58],[2,0]],0,.76,accent);

  const sun=box(root,new THREE.CircleGeometry(.32,36),material('#ffdf9e'),1.18,2.31,-.87);
  sun.material.side=THREE.DoubleSide;
  const cloud=layer([[-.54,0],[-.56,.11],[-.47,.22],[-.32,.21],[-.24,.36],[-.06,.41],[.09,.36],[.15,.22],[.38,.24],[.51,.13],[.51,0]],2.19,-.78,'#f3e0c3');
  cloud.position.x=-.83;
  for (const [x,z,h,color] of [[-1.26,.28,1.07,'#eeb48b'],[-.75,.03,.86,'#f7e3ac'],[1.12,.19,1.32,'#d69678'],[1.57,.04,.9,'#e5ba86']]){
    box(root,new THREE.BoxGeometry(.36,h,.12),material(color),x,.42+h/2,z);
    for(let y=.56;y<.42+h-.09;y+=.21){
      box(root,new THREE.BoxGeometry(.16,.082,.025),material('#fff0c7'),x,y,z+.075);
    }
  }
  const boat=new THREE.Group();
  boat.position.set(0,.48,.92);
  root.add(boat);
  layer([[-.34,.17],[.47,.17],[.29,0],[-.23,0]],0,0,'#f7e2bb',boat);
  layer([[-.01,.72],[.22,.21],[-.01,.21]],0,.02,'#fff2d4',boat);
  layer([[-.04,.62],[-.04,.21],[-.28,.21]],0,.02,'#dca679',boat);
  const wake=layer([[-1,.06],[-.51,.02],[-.22,0],[.32,.03],[1,.09],[.28,.06],[-.21,.036],[-.52,.049]],.42,1,'#d2e0b6');
  box(root,new THREE.BoxGeometry(4.1,.22,2.33),material('#be9165'),0,-.09,-.19);
  return {boat,cloud,wake};
}

export async function createSkillStage({canvas, width, height, mode, colors, imageUrl}) {
  const [background,accent,secondary]=colors;
  const scene=new THREE.Scene();
  scene.background=new THREE.Color(background);
  const graphics=document.createElement('canvas');
  const output=canvas.getContext('2d',{alpha:false});
  if(!output)throw Error('Không khởi tạo được khung hình 3D.');
  const renderer=new THREE.WebGLRenderer({canvas:graphics,antialias:true,preserveDrawingBuffer:true});
  renderer.setSize(width,height,false);
  renderer.toneMapping=THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure=1.18;
  const root=new THREE.Group();
  const paper=mode==='paper-diorama';
  scene.add(root);
  const camera=new THREE.PerspectiveCamera(33,width/height,.1,40);
  scene.add(new THREE.HemisphereLight('#e7f2fa','#6d5463',1.7));
  const key=new THREE.DirectionalLight('#fff3df',3);
  key.position.set(4,5,3);
  const fill=new THREE.DirectionalLight(secondary,2.6);
  fill.position.set(-3,2,-4);
  scene.add(key,fill);

  const dispose=()=>{
    const geometries=new Set(),materials=new Set(),textures=new Set();
    root.traverse(o=>{
      if(o.geometry)geometries.add(o.geometry);
      if(o.material){
        materials.add(o.material);
        if(o.material.map)textures.add(o.material.map);
      }
    });
    for(const geometry of geometries)geometry.dispose();
    for(const surface of materials)surface.dispose();
    for(const texture of textures)texture.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  };

  try {
    const product=['glass-product','orbit-product','space-product'].includes(mode);
    if (mode==='city' || mode==='clay-town') makeCity(root,accent,secondary,mode==='clay-town');
    if (mode==='blocks') makeBlocks(root,accent,secondary);
    if (mode==='cartoon') makeCharacter(root,accent,secondary);
    const paperActors=paper?makePaperDiorama(root,accent,secondary):null;
    if (mode==='sculpture') makeSculpture(root,accent,secondary);

    if (imageUrl) {
      const texture=await new THREE.TextureLoader().loadAsync(imageUrl);
      texture.colorSpace=THREE.SRGBColorSpace;
      const ratio=texture.image.width/texture.image.height;
      const limit=paper?1.30:product?2.20:1.38;
      const pictureWidth=Math.min(limit,limit*ratio);
      const pictureHeight=Math.min(limit,limit/ratio);
      const x=paper?0:product?0:1.13, y=paper?1.28:product?pictureHeight/2+.22:.84, z=paper?.44:product?0:.77;
      box(root,new THREE.BoxGeometry(pictureWidth+.12,pictureHeight+.12,.12),material(accent,{metalness:.25,roughness:.36}),x,y,z);
      box(root,new THREE.PlaneGeometry(pictureWidth,pictureHeight),new THREE.MeshBasicMaterial({map:texture,toneMapped:false,transparent:imageUrl.endsWith('.png'),alphaTest:.01}),x,y,z+.066);
      if(product){
        box(root,new THREE.CylinderGeometry(1.42,1.56,.17,56),material(secondary,{roughness:.33,metalness:.18}),0,.03,0);
        if(mode!=='glass-product'){
          const ring=box(root,new THREE.TorusGeometry(1.48,.022,8,72),new THREE.MeshBasicMaterial({color:accent}),0,.83,-.13);
          ring.rotation.set(1.16,0,-.32);
          if(mode==='space-product'){
            const rear=box(root,new THREE.TorusGeometry(1.71,.022,8,72),new THREE.MeshBasicMaterial({color:secondary}),0,1.07,-.31);
            rear.rotation.set(.78,0,.46);
          }
        }else{
          box(root,new THREE.BoxGeometry(2.58,.14,.74),material(accent,{opacity:.45,transparent:true,metalness:.21}),0,pictureHeight+.41,-.10);
        }
      }
    } else if (product) {
      makeSculpture(root,accent,secondary);
    }

    if(paper){
      renderer.shadowMap.enabled=true;
      renderer.shadowMap.type=THREE.PCFShadowMap;
      key.castShadow=true;
      key.shadow.mapSize.set(1024,1024);
      key.shadow.normalBias=.018;
      root.traverse(item=>{if(item.isMesh){item.castShadow=true;item.receiveShadow=true;}});
    }
    const bounds=new THREE.Box3().setFromObject(root);
    const center=bounds.getCenter(new THREE.Vector3());
    const radius=bounds.getBoundingSphere(new THREE.Sphere()).radius;
    if(!(radius>0))throw Error('Không có vật thể để dựng 3D.');
    for(const child of [...root.children])child.position.sub(center);
    const paperOrigins=paperActors?{
      boat:paperActors.boat.position.clone(),cloud:paperActors.cloud.position.clone(),wake:paperActors.wake.position.clone(),
    }:null;
    const halfFov=Math.atan(Math.tan(camera.fov*Math.PI/360)*Math.min(1,camera.aspect));
    const distance=radius*(paper?.97:1.06)/Math.sin(halfFov);
    const elevation=paper?.25:product?.17:.41;
    const draw=progress=>{
      const angle=paper?-.35+.63*progress:product?-.22+.44*progress:-.47+progress*.96;
      const glide=paper?distance*(1.06-.16*progress):distance;
      camera.position.set(glide*Math.sin(angle),glide*(elevation+(paper?.04*Math.sin(progress*Math.PI):0)),glide*Math.cos(angle));
      camera.lookAt(paper?-.28+.56*progress:0,0,0);
      if(paperActors&&paperOrigins){
        const sway=Math.sin(progress*turn*2);
        paperActors.boat.position.x=paperOrigins.boat.x-.82+1.64*progress;
        paperActors.boat.position.y=paperOrigins.boat.y+.055*sway;
        paperActors.boat.rotation.z=.092*sway;
        paperActors.cloud.position.x=paperOrigins.cloud.x+1.13*progress;
        paperActors.wake.position.x=paperOrigins.wake.x-.63+1.04*progress;
        paperActors.wake.scale.x=.60+.36*progress;
      }
      if(mode==='space-product') root.rotation.z=Math.sin(progress*turn)*.025;
      renderer.render(scene,camera);
      output.drawImage(graphics,0,0);
    };
    return {draw, dispose};
  } catch (error) {
    dispose();
    throw error;
  }
}
