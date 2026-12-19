import { THREE } from '/three.mjs';
import { drawCharacter } from './character.js';
import { smooth } from './timing.js';
import { makeVortex } from './vortex.js';

function randomSeed(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function earthTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext('2d');
  const ocean = ctx.createLinearGradient(0, 0, 0, 512);
  ocean.addColorStop(0, '#79c8e4');
  ocean.addColorStop(0.25, '#197abe');
  ocean.addColorStop(0.48, '#146db6');
  ocean.addColorStop(0.8, '#0e57a4');
  ocean.addColorStop(1, '#9be1f0');
  ctx.fillStyle = ocean;
  ctx.fillRect(0, 0, 1024, 512);

  function coast(points, fill) {
    ctx.beginPath();
    for (const [lon, lat] of points) ctx.lineTo((lon + 180) / 360 * 1024, (90 - lat) / 180 * 512);
    ctx.closePath();
    ctx.strokeStyle = '#59bec2';
    ctx.lineWidth = 3.5;
    ctx.stroke();
    ctx.fillStyle = fill;
    ctx.fill();
  }

  const land = ctx.createLinearGradient(0, 50, 0, 430);
  land.addColorStop(0, '#a5d9cc');
  land.addColorStop(0.24, '#83b985');
  land.addColorStop(0.46, '#7aa675');
  land.addColorStop(0.54, '#d5c080');
  land.addColorStop(0.60, '#5fa881');
  land.addColorStop(1, '#92bd8c');
  coast([[-167,65],[-139,69],[-106,75],[-79,73],[-58,55],[-70,47],[-74,36],[-81,26],[-89,20],[-81,9],[-92,13],[-106,21],[-115,30],[-123,40],[-127,52],[-149,58],[-163,53]], land);
  coast([[-80,11],[-68,12],[-59,7],[-49,2],[-35,-6],[-44,-23],[-53,-32],[-66,-54],[-73,-49],[-77,-34],[-72,-17],[-81,-4]], land);
  coast([[-11,36],[-1,34],[8,37],[21,32],[31,30],[42,12],[52,11],[44,-3],[39,-14],[33,-25],[23,-35],[14,-32],[12,-22],[14,-9],[5,4],[-11,6],[-18,15],[-17,24]], land);
  coast([[-10,43],[-9,56],[4,58],[12,66],[19,70],[34,69],[51,72],[75,73],[101,75],[138,63],[169,63],[150,50],[140,43],[123,36],[114,20],[106,10],[98,7],[92,22],[84,21],[78,7],[72,12],[67,24],[55,28],[47,29],[49,13],[40,14],[35,31],[29,41],[22,37],[16,45],[6,45],[0,42]], land);
  coast([[112,-22],[122,-17],[132,-12],[144,-13],[153,-25],[149,-36],[137,-40],[123,-34],[115,-35]], '#baab75');
  coast([[-53,82],[-26,76],[-24,68],[-40,60],[-53,66],[-62,74]], '#d4eef0');
  coast([[-10,51],[-7,59],[1,55],[0,50]], '#85b78d');
  coast([[47,-13],[50,-18],[46,-26],[43,-21]], '#6dac80');
  coast([[129,31],[135,38],[141,43],[145,40],[140,34]], '#7ab482');
  coast([[-180,-72],[-140,-73],[-100,-77],[-59,-64],[-53,-77],[-5,-72],[40,-75],[102,-72],[152,-70],[180,-73],[180,-90],[-180,-90]], '#dcf0ef');
  const random = randomSeed(41);
  for (let band = 0; band < 99; band++) {
    const x = random() * 1024;
    const y = 38 + random() * 438;
    const w = 9 + random() * 52;
    ctx.fillStyle = `rgba(224,246,255,${0.07 + random() * 0.32})`;
    ctx.beginPath();
    ctx.ellipse(x, y, w, 2 + random() * 5, (random() - 0.5) * 0.44, 0, Math.PI * 2);
    ctx.fill();
  }
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

export function createSpace(renderer, portrait, paint, plane, figure, characterArt) {
  const scene = new THREE.Scene();
  scene.background = new THREE.Color(0x050a20);
  const camera = new THREE.PerspectiveCamera(45, renderer.domElement.width / renderer.domElement.height, 0.1, 180);
  const random = randomSeed(685);
  const positions = [];
  const colors = [];
  const color = new THREE.Color();
  for (let i = 0; i < 820; i++) {
    positions.push((random() - 0.5) * 82, (random() - 0.5) * 89, -10 - random() * 105);
    color.set(i % 11 ? 0xaecaff : 0xffcfaa).multiplyScalar(0.37 + random() * 0.60);
    colors.push(color.r, color.g, color.b);
  }
  const stars = new THREE.BufferGeometry();
  stars.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  stars.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  scene.add(new THREE.Points(stars, new THREE.PointsMaterial({ size: 0.14, vertexColors: true, sizeAttenuation: true })));

  const earth = new THREE.Mesh(
    new THREE.SphereGeometry(2.55, 56, 38),
    new THREE.MeshStandardMaterial({ map: earthTexture(), roughness: 0.86, metalness: 0 })
  );
  earth.position.set(-1.28, -2.03, -5.32);
  scene.add(earth);
  const atmosphere = new THREE.Mesh(
    new THREE.SphereGeometry(2.615, 48, 34),
    new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, side: THREE.BackSide, blending: THREE.AdditiveBlending,
      vertexShader: `
        varying vec3 normalView;
        varying vec3 viewPosition;
        void main() {
          normalView = normalMatrix * normal;
          vec4 p = modelViewMatrix * vec4(position, 1.0);
          viewPosition = -p.xyz;
          gl_Position = projectionMatrix * p;
        }
      `,
      fragmentShader: `
        varying vec3 normalView;
        varying vec3 viewPosition;
        void main() {
          float horizon = pow(max(0.0, 1.0 - abs(dot(normalize(normalView), normalize(viewPosition)))), 3.0);
          gl_FragColor = vec4(0.14, 0.67, 1.0, horizon * 0.72);
        }
      `,
    })
  );
  atmosphere.position.copy(earth.position);
  scene.add(atmosphere);

  const exit = makeVortex(scene, 0.95);
  exit.position.set(-0.57, 0.39, -2.7);
  const actor = new THREE.Mesh(plane, figure);
  scene.add(actor);
  scene.add(new THREE.HemisphereLight(0xa7c9ff, 0x4c5781, 2.2));
  const sun = new THREE.DirectionalLight(0xffe8ca, 2.5);
  sun.position.set(-3, 4, 4.5);
  scene.add(sun);
  const rim = new THREE.PointLight(0xb47aff, 3.6, 5);
  rim.position.copy(exit.position);
  scene.add(rim);
  const facing = new THREE.Vector3();

  function render(time, elapsed, acting) {
    const growth = smooth(time / 1.75);
    const outbound = 1 - Math.exp(-time * 0.54);
    const reveal = smooth((time - 1.15) / 4.10);
    actor.position.set(-0.47 + outbound * 0.92,
      0.12 + outbound * 1.02 + 0.10 * Math.sin(elapsed * 1.44) * reveal, -2.10 + outbound * 7.55);
    const size = 0.24 + 0.57 * growth;
    actor.scale.setScalar(size);
    camera.position.set(actor.position.x - 0.66 + 1.63 * outbound, actor.position.y + 0.26 + 0.22 * reveal,
      actor.position.z + 5.2 + 2.2 * reveal);
    camera.lookAt(actor.position.x - 0.16 - 0.12 * reveal, actor.position.y - 0.14 - 0.40 * reveal, actor.position.z - 0.08);
    actor.lookAt(facing.copy(camera.position));
    const roll = 0.85 * Math.exp(-time * 0.84) * Math.cos(time * 3.0) + 0.09 * Math.sin(elapsed * 1.7);
    actor.rotateZ(roll);
    earth.rotation.set(0.11, 1.05 + elapsed * 0.05, 0.27);
    exit.lookAt(camera.position);
    exit.material.uniforms.time.value = time + 4.9;
    exit.material.uniforms.power.value = 1 - smooth((time - 0.5) / 1.18);
    exit.scale.setScalar(0.94 - 0.56 * smooth((time - 0.4) / 1.10));
    exit.visible = time < 1.70;
    const wave = Math.sin(time * 6.5) * Math.exp(-time * 0.8) + 0.13 * reveal * Math.sin(elapsed * 2);
    paint.setTransform(1, 0, 0, 1, 0, 0);
    paint.clearRect(0, 0, paint.canvas.width, paint.canvas.height);
    paint.setTransform(2, 0, 0, 2, -84, 0);
    drawCharacter(paint, characterArt, {
      emotion: acting.emotion || (time < 2.20 ? 'surprise' : 'smile'),
      look: -0.62,
      tilt: -0.06 + 0.12 * wave + 0.08 * acting.accent,
      speechMouth: acting.mouth,
      blink: Math.abs(elapsed % 2.35 - 1.52) < 0.055,
      flying: 1,
      kick: wave,
    });
    portrait.needsUpdate = true;
    renderer.render(scene, camera);
  }
  return { render };
}
