import { THREE } from '/three.mjs';

export function makeVortex(scene, radius) {
  const material = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, power: { value: 1 } },
    vertexShader: `
      varying vec2 uvOnDisk;
      void main() {
        uvOnDisk = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: `
      varying vec2 uvOnDisk;
      uniform float time;
      uniform float power;
      void main() {
        vec2 p = (uvOnDisk - 0.5) * 2.0;
        float r = length(p);
        vec2 q = mat2(0.93, -0.36, 0.36, 0.93) * p;
        vec2 disk = vec2(q.x, q.y * 2.15);
        float d = length(disk);
        float angle = atan(disk.y, disk.x);
        float arms = 0.5 + 0.5 * cos(27.0 * d + 6.0 * angle - time * 5.0);
        float dust = 0.65 + 0.35 * sin(13.0 * angle + time * 3.0 + 18.0 * d);
        float diskGlow = exp(-8.0 * abs(d - 0.49)) * dust * (0.28 + 0.72 * pow(arms, 2.5));
        diskGlow *= (1.0 - smoothstep(0.75, 0.98, d)) * smoothstep(0.23, 0.30, r);
        float redHalo = exp(-8.5 * abs(r - 0.265)) * (1.0 - smoothstep(0.43, 0.70, r));
        float ring = exp(-67.0 * abs(r - 0.275));
        float core = 1.0 - smoothstep(0.256, 0.269, r);
        float light = clamp(diskGlow + redHalo * 0.24 + ring * 0.72, 0.0, 1.0);
        vec3 glow = vec3(1.0, 0.17, 0.37) * redHalo * 0.7;
        glow += mix(vec3(0.94, 0.22, 0.07), vec3(1.0, 0.84, 0.49), arms) * diskGlow * 1.65;
        glow += vec3(1.0, 0.71, 0.39) * ring;
        vec3 color = mix(glow / max(0.3, light), vec3(0.005, 0.002, 0.025), core);
        gl_FragColor = vec4(color, power * max(core, light));
      }
    `,
  });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(radius * 2, radius * 2), material);
  mesh.renderOrder = 4;
  scene.add(mesh);
  return mesh;
}
