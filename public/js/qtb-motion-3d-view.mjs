import {THREE, GLTFLoader, RoomEnvironment} from './vendor/qtb-motion-3d-deps.mjs';

export const MODEL_MAX_BYTES = 25 * 1024 * 1024;
const TAU = Math.PI * 2;

function validateEmbeddedGlb(data) {
  if (!(data instanceof ArrayBuffer) || data.byteLength < 20 || data.byteLength > MODEL_MAX_BYTES) {
    throw Error('Chọn tệp GLB có dung lượng tối đa 25 MB.');
  }
  const header = new DataView(data);
  const jsonLength = header.getUint32(12, true);
  if (header.getUint32(0, true) !== 0x46546c67 || header.getUint32(4, true) !== 2 ||
      header.getUint32(8, true) !== data.byteLength || header.getUint32(16, true) !== 0x4e4f534a ||
      jsonLength < 2 || jsonLength > Math.min(2 * 1024 * 1024, data.byteLength - 20)) {
    throw Error('Tệp cần là mô hình GLB 2.0 hợp lệ.');
  }
  let manifest;
  try {manifest = JSON.parse(new TextDecoder().decode(new Uint8Array(data, 20, jsonLength)));}
  catch {throw Error('Không đọc được dữ liệu mô hình GLB.');}
  if (manifest?.asset?.version !== '2.0') throw Error('Tệp cần là mô hình GLB 2.0 hợp lệ.');
  if ([...(manifest.buffers || []), ...(manifest.images || [])].some(resource => resource?.uri !== undefined)) {
    throw Error('Xuất lại GLB với hình học và texture nhúng trong tệp.');
  }
  const compression = ['KHR_draco_mesh_compression', 'EXT_meshopt_compression', 'KHR_texture_basisu'];
  if (compression.some(extension => manifest.extensionsUsed?.includes(extension))) {
    throw Error('Hãy xuất lại GLB với Draco, Meshopt và KTX2 tắt.');
  }
  if ((manifest.nodes?.length || 0) > 2000 || (manifest.meshes?.length || 0) > 600 ||
      (manifest.images?.length || 0) > 32 ||
      (manifest.accessors || []).reduce((count, accessor) => count + Math.max(0, Number(accessor.count) || 0), 0) > 8_000_000) {
    throw Error('Mô hình quá phức tạp. Giảm số mặt lưới hoặc texture rồi thử lại.');
  }
}

export async function parseModel(data) {
  validateEmbeddedGlb(data);
  const manager = new THREE.LoadingManager();
  manager.setURLModifier(url => {
    if (!url.startsWith('blob:')) throw Error('Nguồn texture cần được nhúng trong GLB.');
    return url;
  });
  const {scene} = await new GLTFLoader(manager).parseAsync(data, '');
  if (!scene) throw Error('Tệp GLB chưa có cảnh để hiển thị.');
  return scene;
}

export function makeSample() {
  const group = new THREE.Group();
  const part = (geometry, color, metalness, position) => {
    const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({color, metalness, roughness:.38}));
    mesh.position.set(...position);
    group.add(mesh);
  };
  part(new THREE.CapsuleGeometry(.52, 1.03, 18, 48), '#29ad9f', .45, [0, 0, 0]);
  part(new THREE.CylinderGeometry(.36, .40, .29, 40), '#e1d4a6', .75, [0, 1.01, 0]);
  part(new THREE.CylinderGeometry(.315, .315, .075, 40), '#b1835c', .65, [0, 1.19, 0]);
  part(new THREE.BoxGeometry(.4, .52, .085, 2, 2, 1), '#f4e9ce', .14, [0, -.02, .49]);
  part(new THREE.BoxGeometry(.22, .042, .024), '#1c4a50', .25, [0, .08, .545]);
  part(new THREE.BoxGeometry(.14, .042, .024), '#da8368', .25, [0, -.055, .545]);
  return group;
}

export function disposeModel(model) {
  const textures = new Set(),materials = new Set(), geometries = new Set();
  model.traverse(object => {
    if (object.geometry) geometries.add(object.geometry);
    for (const material of [].concat(object.material || [])) {
      materials.add(material);
      for (const field of Object.values(material)) if (field?.isTexture) textures.add(field);
    }
  });
  for (const texture of textures) {
    texture.dispose();
    texture.source?.data?.close?.();
  }
  for (const material of materials) material.dispose();
  for (const geometry of geometries) geometry.dispose();
}

const themes = {
  night:['#131a2a','#283148','#d8f2ff'],
  studio:['#e3e4e9','#ced2df','#ffffff'],
  warm:['#402820','#5b3a2d','#ffe2b3'],
};

export function createTurntable(canvas) {
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(30, 1, .01, 50);
  const rotor = new THREE.Group();
  scene.add(rotor);
  const renderer = new THREE.WebGLRenderer({canvas, antialias:true, preserveDrawingBuffer:true});
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.15;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;

  const environment = new RoomEnvironment();
  const generator = new THREE.PMREMGenerator(renderer);
  const environmentTexture = generator.fromScene(environment, .04);
  scene.environment = environmentTexture.texture;
  scene.environmentIntensity = .8;
  environment.dispose();
  generator.dispose();

  scene.add(new THREE.HemisphereLight('#e0ecff', '#655454', 1.3));
  const key = new THREE.DirectionalLight('#fff6ed', 2.6);
  key.position.set(3.5, 5, 3);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  key.shadow.normalBias = .016;
  key.shadow.camera.left = key.shadow.camera.bottom = -3;
  key.shadow.camera.right = key.shadow.camera.top = 3;
  scene.add(key);
  const rim = new THREE.DirectionalLight('#c4e4ff', 1.9);
  rim.position.set(-2.5, 2, -4);
  scene.add(rim);
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(180, 180), new THREE.MeshStandardMaterial({roughness:.95}));
  floor.rotation.x = -Math.PI / 2;
  floor.receiveShadow = true;
  scene.add(floor);
  let current = null;
  let progress = 0;

  function draw(fraction = progress) {
    progress = fraction;
    rotor.rotation.y = .35 + fraction * TAU;
    renderer.render(scene, camera);
  }

  function configure(ratio, theme) {
    const wide = ratio === '16:9';
    const width = wide ? 1280 : 720, height = wide ? 720 : 1280;
    renderer.setSize(width, height, false);
    camera.aspect = width / height;
    const halfAngle = Math.atan(Math.tan(camera.fov * Math.PI / 360) * Math.min(1,camera.aspect));
    const distance = 1.3 / Math.sin(halfAngle);
    camera.position.set(0, distance * .22, distance * .975);
    camera.lookAt(0, 0, 0);
    camera.updateProjectionMatrix();
    const [background, surface, light] = themes[theme] || themes.night;
    scene.background = new THREE.Color(background);
    floor.material.color.set(surface);
    rim.color.set(light);
    draw();
  }

  function setModel(model) {
    model.updateMatrixWorld(true);
    const bounds = new THREE.Box3().setFromObject(model);
    if (bounds.isEmpty()) throw Error('Mô hình cần có ít nhất một vật thể nhìn thấy.');
    const center = bounds.getCenter(new THREE.Vector3());
    const radius = bounds.getBoundingSphere(new THREE.Sphere()).radius;
    if (!Number.isFinite(radius) || radius <= 0 || !Number.isFinite(center.length())) {
      throw Error('Không xác định được kích thước mô hình.');
    }
    const fitted = new THREE.Group();
    fitted.scale.setScalar(1 / radius);
    fitted.position.copy(center).multiplyScalar(-1 / radius);
    fitted.add(model);
    model.traverse(object => {
      if (object.isMesh) object.castShadow = true;
    });
    if (current) {
      rotor.remove(current);
      disposeModel(current);
    }
    current = fitted;
    rotor.add(fitted);
    floor.position.y = (bounds.min.y - center.y) / radius - .017;
    draw(0);
  }

  configure('9:16', 'night');
  canvas.addEventListener('webglcontextlost', event => event.preventDefault());
  return {configure, setModel, draw};
}
