import { THREE } from '/three.mjs';
import { drawCharacter } from './character.js';
import { pressPose } from './touch-rig.js';
import { makeVortex } from './vortex.js';
import { createSpace } from './space.js';
import {
  ART_HEIGHT, ART_WIDTH, beats, cameraPose, characterYaw, FIELD_OF_VIEW,
  GEM_RADIUS, gemPose, HEIGHT, KIM_PLANE, KIM_POSITION, POD_POSITION, PORTAL_X, smooth, WIDTH,
} from './timing.js';

export function createLab(container, {width=WIDTH,height=HEIGHT,characterArt}={}) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
  renderer.setSize(width, height);
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFShadowMap;
  const display = document.createElement('canvas');
  display.width = width;
  display.height = height;
  display.style.display = 'block';
  container.append(display);
  const displayContext = display.getContext('2d', { alpha: false });
  const frameImage = displayContext.createImageData(width, height);
  const gl = renderer.getContext();
  const rowSize = width * 4;
  const pixels = new Uint8Array(rowSize * height);

  // Publish a complete CPU-backed frame before Remotion takes its screenshot.
  function presentFrame() {
    gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
    for (let y = 0; y < height; y++) {
      const offset = (height - 1 - y) * rowSize;
      frameImage.data.set(pixels.subarray(offset, offset + rowSize), y * rowSize);
    }
    displayContext.putImageData(frameImage, 0, 0);
  }

  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x071319);
  scene.fog = new THREE.FogExp2(0x101d24, 0.032);
  const camera = new THREE.PerspectiveCamera(FIELD_OF_VIEW, width / height, 0.1, 32);
  const basic = color => new THREE.MeshBasicMaterial({ color });
  const metal = (color, roughness = 0.65) => new THREE.MeshStandardMaterial({
    color, roughness, metalness: 0.25,
  });
  const casing = metal(0x30474d);
  const dark = metal(0x172a32);
  const alloy = metal(0x637a79, 0.47);
  const rail = metal(0x0e1e27);
  const warning = metal(0xebb665);
  const mint = basic(0x84dbd7);
  const amber = basic(0xffaf64);
  const rimColor = new THREE.Color(0xffc37e);
  const readyColor = new THREE.Color(0x84dbd7);
  const ringMaterial = basic(readyColor);

  function add(geo, mat, x, y, z, { shadow = true, parent = scene } = {}) {
    const mesh = new THREE.Mesh(geo, mat);
    mesh.position.set(x, y, z);
    mesh.castShadow = shadow;
    mesh.receiveShadow = true;
    parent.add(mesh);
    return mesh;
  }

  function block(w, h, d, x, y, z, mat, settings) {
    return add(new THREE.BoxGeometry(w, h, d), mat, x, y, z, settings);
  }

  function cylinder(rt, rb, h, x, y, z, mat, settings) {
    return add(new THREE.CylinderGeometry(rt, rb, h, 28), mat, x, y, z, settings);
  }

  const ambient = new THREE.HemisphereLight(0xdde7e7, 0x535965, 1.55);
  scene.add(ambient);
  const key = new THREE.DirectionalLight(0xf7f9ff, 1.2);
  key.position.set(-3.4, 6, 4);
  key.target.position.set(0, 0, -0.4);
  key.castShadow = true;
  key.shadow.mapSize.set(768, 768);
  key.shadow.blurSamples = 6;
  key.shadow.camera.left = -5;
  key.shadow.camera.right = 5;
  key.shadow.camera.top = 5;
  key.shadow.camera.bottom = -5;
  key.shadow.normalBias = 0.026;
  scene.add(key, key.target);
  const bounce = new THREE.PointLight(0x6ce3ed, 12, 6, 2);
  bounce.position.set(-1.8, 2.25, 1.15);
  scene.add(bounce);
  const scan = new THREE.PointLight(0xff792e, 0.5, 5.5, 2);
  scan.position.set(0.93, 1.82, 1.03);
  scene.add(scan);

  const ground = new THREE.PlaneGeometry(20, 19);
  add(ground, metal(0x35464b), 0, 0, 1, { shadow: false }).rotation.x = -Math.PI / 2;
  block(10, 4.5, 0.4, 0, 2.1, -2.65, dark);
  block(0.24, 4.5, 7, -4.25, 2.13, 0.78, dark);
  block(0.24, 4.5, 7, 4.25, 2.13, 0.78, rail);
  block(8.5, 0.25, 6.5, 0, 4.15, -0.6, casing, { shadow: false });
  for (let column = -4; column <= 4; column++) {
    for (let row = -3; row <= 7; row++) {
      const tile = (row + column) % 3 === 0 ? alloy : casing;
      block(0.99, 0.045, 0.99, column, -0.011, row, tile, { shadow: false });
    }
  }
  for (const x of [-3.36, 3.36]) {
    block(0.095, 0.02, 8.7, x, 0.025, 1.7, warning, { shadow: false });
    block(0.13, 0.2, 7.6, x, 3.78, 0.74, rail);
    block(0.13, 0.025, 7.6, x, 3.66, 0.74, mint, { shadow: false });
  }
  for (const x of [-3.45, -1.76, 1.76, 3.45]) {
    block(0.125, 3.9, 0.22, x, 1.96, -2.30, alloy);
  }
  for (const y of [0.35, 2.8, 3.66]) block(8.3, 0.095, 0.15, 0, y, -2.24, rail);
  block(8.3, 0.025, 0.12, 0, 3.54, -2.16, mint, { shadow: false });

  // A portal close to camera makes the direction of travel visible immediately.
  block(0.31, 3.82, 0.58, PORTAL_X, 1.91, 1.84, dark);
  block(0.04, 3.3, 0.045, PORTAL_X + 0.20, 1.88, 2.14, mint, { shadow: false });
  block(0.49, 0.18, 0.71, PORTAL_X - 0.01, 0.11, 1.84, alloy);
  for (let i = 0; i < 4; i++) {
    const strip = block(0.27, 0.055, 0.019, PORTAL_X, 0.49 + i * 0.14, 2.139, warning, { shadow: false });
    strip.rotation.z = -0.35;
  }

  const windowFrame = block(2.71, 1.83, 0.19, 0.58, 2.25, -2.28, alloy);
  const viewCanvas = document.createElement('canvas');
  viewCanvas.width = 768;
  viewCanvas.height = 480;
  const view = viewCanvas.getContext('2d');
  const horizon = view.createLinearGradient(0, 0, 520, 480);
  horizon.addColorStop(0, '#192746');
  horizon.addColorStop(0.55, '#285b73');
  horizon.addColorStop(1, '#75b5ad');
  view.fillStyle = horizon;
  view.fillRect(0, 0, 768, 480);
  for (let i = 0; i < 125; i++) {
    const x = (i * 153.469) % 768;
    const y = (i * 37.618) % 345;
    view.fillStyle = i % 7 === 0 ? '#dceee2' : '#89c0c8';
    view.fillRect(x, y, i % 7 === 0 ? 2 : 1, i % 7 === 0 ? 2 : 1);
  }
  view.beginPath();
  view.ellipse(690, 785, 840, 480, -0.30, 0, Math.PI * 2);
  view.fillStyle = '#79bbb9';
  view.fill();
  view.beginPath();
  view.ellipse(690, 797, 840, 470, -0.30, 0, Math.PI * 2);
  view.fillStyle = '#335c73';
  view.fill();
  const vista = new THREE.CanvasTexture(viewCanvas);
  vista.colorSpace = THREE.SRGBColorSpace;
  add(new THREE.PlaneGeometry(2.46, 1.58),
    new THREE.MeshBasicMaterial({ map: vista }), windowFrame.position.x, 2.25, -2.176, { shadow: false });
  block(0.062, 1.6, 0.065, 0.62, 2.25, -2.13, casing);

  for (const x of [-2.62, 2.8]) {
    block(0.99, 0.65, 0.67, x, 0.35, -1.76, dark);
    block(1.09, 0.14, 0.76, x, 0.72, -1.76, alloy);
    block(0.78, 0.034, 0.021, x, 0.51, -1.414, mint, { shadow: false });
  }
  for (let i = 0; i < 6; i++) {
    block(0.18, 0.022, 0.036, 1.86 + 0.22 * i, 0.03, 0.66, warning, { shadow: false });
  }

  // The specimen, its plinth and the room are all three-dimensional geometry.
  const pod = new THREE.Group();
  pod.position.fromArray(POD_POSITION);
  scene.add(pod);
  cylinder(0.47, 0.49, 0.15, 0, 0.09, 0, alloy, { parent: pod });
  cylinder(0.36, 0.41, 0.84, 0, 0.54, 0, dark, { parent: pod });
  cylinder(0.43, 0.39, 0.12, 0, 0.99, 0, casing, { parent: pod });
  cylinder(0.30, 0.30, 0.12, 0, 1.04, 0, rail, { parent: pod });
  const ring = add(new THREE.TorusGeometry(0.293, 0.019, 10, 38), ringMaterial,
    0, 1.12, 0, { parent: pod, shadow: false });
  ring.rotation.x = Math.PI / 2;
  const crystal = new THREE.MeshStandardMaterial({
    color: 0x8de0cf, emissive: 0x3dac89, emissiveIntensity: 0.42, roughness: 0.3, metalness: 0.1, flatShading: true,
  });
  const specimen = add(new THREE.OctahedronGeometry(GEM_RADIUS), crystal, 0, 1.48, 0, { parent: pod, shadow: false });
  specimen.scale.set(0.79, 1.46, 0.79);
  block(0.24, 0.091, 0.021, 0, 0.78, 0.379, rail, { parent: pod });
  const indicators = [0, 1, 2].map(i => block(0.043, 0.025, 0.021, 0.066 * (i - 1), 0.78, 0.394, i === 1 ? amber : mint,
    { parent: pod, shadow: false }));

  const art = document.createElement('canvas');
  art.width = ART_WIDTH;
  art.height = ART_HEIGHT;
  const paint = art.getContext('2d');
  const portrait = new THREE.CanvasTexture(art);
  portrait.colorSpace = THREE.SRGBColorSpace;
  portrait.anisotropy = renderer.capabilities.getMaxAnisotropy();
  const figure = new THREE.MeshStandardMaterial({
    map: portrait, alphaTest: 0.48, side: THREE.DoubleSide, roughness: 1, metalness: 0,
    emissiveMap: portrait, emissive: 0x252525, emissiveIntensity: 0.65,
  });
  const extraWidth = KIM_PLANE[0] * (ART_WIDTH / 640 - 1);
  const characterPlane = new THREE.PlaneGeometry(KIM_PLANE[0] + extraWidth, KIM_PLANE[1]);
  characterPlane.translate(extraWidth * 0.5, 0, 0);
  const kim = add(characterPlane, figure, ...KIM_POSITION);
  kim.customDepthMaterial = new THREE.MeshDepthMaterial({
    map: portrait, alphaTest: 0.48, depthPacking: THREE.RGBADepthPacking, side: THREE.DoubleSide,
  });
  const space = createSpace(renderer, portrait, paint, characterPlane, figure, characterArt);

  const lerp = THREE.MathUtils.lerp;
  const eye = new THREE.Vector3();
  const aim = new THREE.Vector3();
  const subject = new THREE.Vector3();
  const portal = makeVortex(scene, 1.33);
  portal.position.set(POD_POSITION[0], 1.52, POD_POSITION[2] - 0.07);
  const rushLight = new THREE.Color(0xef7668);
  const naturalLight = new THREE.Color(0xff792e);

  const activeCrystal = new THREE.Color(0xffa656);
  const activeGlow = new THREE.Color(0xff751e);
  const pulseMaterial = new THREE.MeshBasicMaterial({ color: 0xffd195, transparent: true, opacity: 0, depthWrite: false });
  const pulse = add(new THREE.TorusGeometry(0.24, 0.009, 8, 40), pulseMaterial,
    0, 1.14, 0, { parent: pod, shadow: false });
  pulse.rotation.x = Math.PI / 2;

  function tunnel(time) {
    const amount = smooth((time - 4.94) / 0.43) * (1 - smooth((time - 5.59) / 0.57));
    if (amount <= 0) return;
    const centerX = width * 0.49;
    const centerY = height * 0.45;
    const gradient = displayContext.createRadialGradient(centerX, centerY, 5, centerX, centerY, Math.min(width,height) * 0.95);
    gradient.addColorStop(0, '#050311');
    gradient.addColorStop(0.67, '#110722');
    gradient.addColorStop(1, '#220a2e');
    displayContext.save();
    // Cover the entire frame before swapping the station and orbit scenes.
    displayContext.globalAlpha = amount;
    displayContext.fillStyle = gradient;
    displayContext.fillRect(0, 0, width, height);
    displayContext.globalAlpha = 1;
    displayContext.translate(centerX, centerY);
    displayContext.rotate(-0.27 + (time - 5) * 2.0);
    for (let line = 0; line < 11; line++) {
      const advance = ((time - 5.03) * 1.84 + line / 11 + 1) % 1;
      const radius = 17 + advance * (Math.min(width,height) * 1.22);
      const start = line * 1.82;
      const alpha = Math.sin(advance * Math.PI) * amount;
      displayContext.beginPath();
      displayContext.ellipse(0, 0, radius, radius * 0.6, 0, start, start + 0.88);
      displayContext.lineWidth = 1 + 3 * advance;
      displayContext.strokeStyle = line % 2 ? `rgba(249,160,112,${alpha * 0.59})` : `rgba(168,111,237,${alpha * 0.62})`;
      displayContext.stroke();
    }
    displayContext.restore();
  }

  function render({shot, time:t, elapsed, portalCue}, action, acting) {
    const portalScene = action === 'portal';
    const inspecting = action === 'inspect';
    if (shot === 'orbit') {
      space.render(t - beats.space, elapsed, acting);
      presentFrame();
      tunnel(t);
      return;
    }
    const pose = cameraPose(t, action);
    const dive = portalScene ? smooth((t - 3.61) / 1.81) : 0;
    const pull = portalScene ? smooth((t - beats.pull) / 1.72) : 0;
    const flight = portalScene ? smooth((t - beats.pull) / 0.57) : 0;
    kim.position.set(
      lerp(KIM_POSITION[0], portal.position.x, pull),
      lerp(KIM_POSITION[1], portal.position.y, pull) + 0.38 * Math.sin(Math.PI * pull),
      lerp(KIM_POSITION[2], portal.position.z - 0.21, pull)
    );
    kim.scale.setScalar(portalScene ? 1 - 0.90 * smooth((t - 4.23) / 1.17) : 1);
    kim.visible = !portalScene || t < 5.40;

    eye.fromArray(pose.eye);
    aim.fromArray(pose.aim);
    if (portalScene) {
      // Lead Kim toward the portal while keeping the face in the useful part of the frame.
      subject.copy(kim.position);
      subject.y += 0.30 * kim.scale.y;
      subject.lerp(portal.position, lerp(0.26, 0.78, dive));
      aim.lerp(subject, smooth((t - beats.followShot) / 0.88));
    }
    camera.position.copy(eye);
    camera.lookAt(aim);
    kim.rotation.y = characterYaw(eye.toArray());
    kim.rotation.z = -0.16 * flight - 1.12 * pull;

    const charge = inspecting ? 0 : smooth((t - beats.touch) / (beats.flare - beats.touch));
    const open = portalScene ? smooth((t - (portalCue ? beats.portalOpen : 3.03)) / 0.70) : 0;
    const warmth = charge * (1 - 0.26 * open);
    scan.intensity = 0.15 + 14 * warmth + open * 2;
    scan.color.copy(naturalLight).lerp(rushLight, open);
    bounce.intensity = 8.5 - 4 * warmth;
    crystal.emissive.set(0x3dac89).lerp(activeGlow, charge);
    crystal.emissiveIntensity = 0.48 + warmth * 1.03;
    crystal.color.set(0x8de0cf).lerp(activeCrystal, charge);
    const gem = gemPose(inspecting ? Math.min(t, 1.6) : t);
    specimen.position.y = gem.height;
    specimen.rotation.y = gem.yaw;
    specimen.scale.set(0.79, 1.46, 0.79).multiplyScalar(1 - open);
    specimen.visible = open < 0.999;
    portal.scale.setScalar(0.13 + 0.92 * open + 0.28 * dive);
    portal.lookAt(camera.position);
    portal.material.uniforms.power.value = open;
    portal.material.uniforms.time.value = t;
    portal.visible = open > 0;
    ringMaterial.color.copy(readyColor).lerp(rimColor, charge);
    const pulseTime = smooth((t - beats.touch) / 1.03);
    pulse.visible = !inspecting && t >= beats.touch && pulseTime < 1;
    pulse.scale.setScalar(lerp(0.73, 1.85, pulseTime));
    pulse.position.y = lerp(1.12, 1.70, pulseTime);
    pulseMaterial.opacity = Math.sin(pulseTime * Math.PI) * 0.62;
    indicators[2].material = charge > 0.58 ? amber : mint;

    const emotion = acting.emotion || (t >= 5.65 && !portalScene ? 'smile' :
      t >= 3.05 && !inspecting ? 'surprise' : t >= beats.glance ? 'focus' : 'calm');
    const blink = Math.abs((elapsed + 0.9) % 2.45 - 1.6) < 0.05;
    const bob = 1.5 * Math.sin(elapsed * 3.2);
    const kick = Math.sin((t - beats.pull) * 13) * flight;
    const hand = pressPose(inspecting ? 0 : t, eye, kim.rotation.y, bob);
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, art.width, art.height);
    paint.setTransform(2, 0, 0, 2, -84, bob);
    drawCharacter(paint, characterArt, {
      emotion, blink,
      look: lerp(0.14, 0.95, Math.max(acting.gaze,smooth((t - beats.glance) / 0.62) * (1 - smooth((t - 4.6) / 1.09)))),
      tilt: -0.045 + 0.105 * charge + 0.027 * Math.sin(t * 1.9) + 0.08 * acting.accent,
      speechMouth:acting.mouth,
      hand, flying: flight, kick,
    });
    portrait.needsUpdate = true;
    renderer.render(scene, camera);
    presentFrame();
    if (portalScene) tunnel(t);
  }

  function dispose() {
    const geometries = new Set();
    const materials = new Set([mint, amber, ringMaterial]);
    scene.traverse(object => {
      if (object.geometry) geometries.add(object.geometry);
      if (object.material) materials.add(object.material);
      if (object.customDepthMaterial) materials.add(object.customDepthMaterial);
    });
    geometries.forEach(geometry => geometry.dispose());
    materials.forEach(material => material.dispose());
    portrait.dispose();
    vista.dispose();
    key.shadow.dispose();
    renderer.dispose();
    display.remove();
  }

  return { render, dispose };
}
