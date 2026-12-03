import * as THREE from "three";
import { OrbitControls } from "three/addons/controls/OrbitControls.js";
import { GLTFLoader } from "three/addons/loaders/GLTFLoader.js";
import { EffectComposer } from "three/addons/postprocessing/EffectComposer.js";
import { RenderPass } from "three/addons/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/addons/postprocessing/UnrealBloomPass.js";

// ============================================================================
// Renderer (Logarithmic Depth Buffer for extreme LY -> orbital surface zoom)
// ============================================================================
const canvas = document.getElementById("space");
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  logarithmicDepthBuffer: true,
  powerPreference: "high-performance"
});
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.12;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0x010207);

const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.004, 24000);
camera.position.set(0, 190, 480);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.rotateSpeed = 0.62;
controls.zoomSpeed = 1.05;
controls.zoomToCursor = true;
controls.enablePan = true;
controls.panSpeed = 0.8;
controls.minDistance = 0.08;
controls.maxDistance = 2400;

const composer = new EffectComposer(renderer);
composer.addPass(new RenderPass(scene, camera));
const bloomPass = new UnrealBloomPass(
  new THREE.Vector2(window.innerWidth, window.innerHeight),
  0.75,
  0.52,
  0.26
);
composer.addPass(bloomPass);

scene.add(new THREE.AmbientLight(0x283658, 0.55));

// ============================================================================
// High-Detail GLSL Noise & Procedural Surface Library
// ============================================================================
const NOISE_GLSL = /* glsl */ `
float hash(vec3 p) {
  p = fract(p * 0.3183099 + 0.1);
  p *= 17.0;
  return fract(p.x * p.y * p.z * (p.x + p.y + p.z));
}

float noise(vec3 x) {
  vec3 i = floor(x);
  vec3 f = fract(x);
  f = f * f * (3.0 - 2.0 * f);
  return mix(
    mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x),
        mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
    mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x),
        mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y),
    f.z
  );
}

float fbm(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    v += a * noise(p);
    p = p * 2.04 + vec3(17.1, 31.7, 11.3);
    a *= 0.5;
  }
  return v;
}

float fbmHi(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 8; i++) {
    v += a * noise(p);
    p = p * 2.06 + vec3(13.7, 29.3, 7.9);
    a *= 0.48;
  }
  return v;
}

float ridged(vec3 p) {
  float v = 0.0;
  float a = 0.5;
  for (int i = 0; i < 6; i++) {
    float n = 1.0 - abs(noise(p) * 2.0 - 1.0);
    v += a * n * n;
    p = p * 2.12 + vec3(5.3, 19.1, 23.7);
    a *= 0.5;
  }
  return v;
}
`;

// ============================================================================
// 1. Deep Space Volumetric Nebula Sky Dome
// ============================================================================
const skyUniforms = { uTime: { value: 0 } };
const skyDome = new THREE.Mesh(
  new THREE.SphereGeometry(10500, 64, 48),
  new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: skyUniforms,
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vDir;
      uniform float uTime;
      ${NOISE_GLSL}
      void main() {
        vec3 d = normalize(vDir);
        float band = exp(-pow(d.y * 2.6 + sin(d.x * 2.2) * 0.35 + cos(d.z * 1.8) * 0.18, 2.0));

        vec3 q = d * 2.6;
        float w1 = fbm(q + vec3(0.0, uTime * 0.003, 0.0));
        float w2 = fbm(q * 2.3 + vec3(w1 * 2.1, -w1 * 1.5, 2.5));
        float w3 = fbmHi(q * 5.0 + vec3(w2 * 1.8));
        float ridge = ridged(q * 3.2 + vec3(w1 * 1.4));

        vec3 col = vec3(0.006, 0.009, 0.022);
        vec3 cCyan = vec3(0.05, 0.48, 0.74);
        vec3 cMagenta = vec3(0.60, 0.11, 0.50);
        vec3 cGold = vec3(0.88, 0.46, 0.16);
        vec3 cIndigo = vec3(0.10, 0.13, 0.42);

        float nebA = smoothstep(0.34, 0.78, w2) * (0.4 + 0.6 * band);
        float nebB = smoothstep(0.40, 0.84, w3) * band;
        float filaments = smoothstep(0.55, 0.92, ridge) * band;
        float dust = smoothstep(0.52, 0.78, fbm(q * 3.8 + 4.2));

        col += cIndigo * w1 * 0.38;
        col += cMagenta * nebA * 0.56;
        col += cCyan * smoothstep(0.45, 0.82, w1 * w2 * 1.95) * 0.65;
        col += cGold * (nebB * 0.35 + filaments * 0.45);
        col *= (1.0 - dust * 0.58 * band);

        gl_FragColor = vec4(col, 1.0);
      }
    `
  })
);
scene.add(skyDome);

// ============================================================================
// 2. 48,000-Star Multi-Scale Blackbody Starfield
// ============================================================================
function createStarfield() {
  const count = 48000;
  const positions = new Float32Array(count * 3);
  const colors = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  const phases = new Float32Array(count);

  const palette = [
    new THREE.Color(0x9bbcff),
    new THREE.Color(0xcad8ff),
    new THREE.Color(0xfff4ea),
    new THREE.Color(0xffd2a1),
    new THREE.Color(0xff9b64)
  ];

  for (let i = 0; i < count; i++) {
    const inNebula = i < 16000;
    if (inNebula) {
      const r = 90 + Math.pow(Math.random(), 0.72) * 860;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi) * 0.4;
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    } else {
      const r = 1300 + Math.random() * 7200;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.acos(2 * Math.random() - 1);
      positions[i * 3] = r * Math.sin(phi) * Math.cos(theta);
      positions[i * 3 + 1] = r * Math.cos(phi);
      positions[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
    }

    const c = palette[Math.floor(Math.pow(Math.random(), 1.2) * palette.length)];
    colors[i * 3] = c.r;
    colors[i * 3 + 1] = c.g;
    colors[i * 3 + 2] = c.b;

    sizes[i] = inNebula ? (1.0 + Math.pow(Math.random(), 3.4) * 5.0) : (0.9 + Math.pow(Math.random(), 3.6) * 4.4);
    phases[i] = Math.random() * Math.PI * 2;
  }

  const geo = new THREE.BufferGeometry();
  geo.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geo.setAttribute("color", new THREE.BufferAttribute(colors, 3));
  geo.setAttribute("aSize", new THREE.BufferAttribute(sizes, 1));
  geo.setAttribute("aPhase", new THREE.BufferAttribute(phases, 1));

  const uniforms = { uTime: { value: 0 }, uPixelRatio: { value: Math.min(window.devicePixelRatio, 2) } };
  const mat = new THREE.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    vertexColors: true,
    uniforms,
    vertexShader: /* glsl */ `
      attribute float aSize;
      attribute float aPhase;
      varying vec3 vColor;
      varying float vTwinkle;
      uniform float uTime;
      uniform float uPixelRatio;
      void main() {
        vColor = color;
        vTwinkle = 0.76 + 0.24 * sin(uTime * 1.7 + aPhase);
        vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
        gl_PointSize = aSize * uPixelRatio * (340.0 / max(-mvPosition.z, 10.0));
        gl_PointSize = clamp(gl_PointSize, 0.7, 11.0);
        gl_Position = projectionMatrix * mvPosition;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vColor;
      varying float vTwinkle;
      void main() {
        float d = length(gl_PointCoord - 0.5) * 2.0;
        if (d > 1.0) discard;
        float core = exp(-d * d * 4.6);
        gl_FragColor = vec4(vColor * vTwinkle * 1.25, core);
      }
    `
  });

  scene.add(new THREE.Points(geo, mat));
  return uniforms;
}
const starfieldUniforms = createStarfield();

// ============================================================================
// 3. 3D Parallax Volumetric Nebula Cloud Filaments
// ============================================================================
function createCloudTexture(seed) {
  const size = 256;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const img = ctx.createImageData(size, size);

  const hash2 = (x, y) => {
    const s = Math.sin(x * 127.1 + y * 311.7 + seed * 74.7) * 43758.5453;
    return s - Math.floor(s);
  };
  const n2 = (x, y) => {
    const ix = Math.floor(x), iy = Math.floor(y);
    const fx = x - ix, fy = y - iy;
    const ux = fx * fx * (3 - 2 * fx), uy = fy * fy * (3 - 2 * fy);
    const a = hash2(ix, iy), b = hash2(ix + 1, iy);
    const c1 = hash2(ix, iy + 1), d = hash2(ix + 1, iy + 1);
    return a + (b - a) * ux + (c1 - a) * uy + (a - b - c1 + d) * ux * uy;
  };
  const fbm2 = (x, y) => {
    let v = 0, a = 0.5;
    for (let i = 0; i < 5; i++) {
      v += a * n2(x, y);
      x *= 2.05; y *= 2.05; a *= 0.5;
    }
    return v;
  };

  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const nx = (x / size) * 2 - 1;
      const ny = (y / size) * 2 - 1;
      const dist = Math.sqrt(nx * nx + ny * ny);
      const radial = Math.max(0, 1 - dist);
      const f = fbm2(nx * 2.8 + 3.1, ny * 2.8 + 1.7);
      const alpha = Math.pow(radial, 2.3) * Math.pow(f, 1.4);
      const idx = (y * size + x) * 4;
      img.data[idx] = 255;
      img.data[idx + 1] = 255;
      img.data[idx + 2] = 255;
      img.data[idx + 3] = Math.min(255, Math.floor(alpha * 255));
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(c);
  tex.needsUpdate = true;
  return tex;
}

function createGlowTexture() {
  const size = 128;
  const c = document.createElement("canvas");
  c.width = size;
  c.height = size;
  const ctx = c.getContext("2d");
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, "rgba(255,255,255,1)");
  g.addColorStop(0.2, "rgba(255,255,255,0.62)");
  g.addColorStop(0.55, "rgba(255,255,255,0.14)");
  g.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

const glowTex = createGlowTexture();
const cloudTextures = [createCloudTexture(1), createCloudTexture(2), createCloudTexture(3), createCloudTexture(4)];
const nebulaClouds = [];

const cloudColors = [0x3b82f6, 0x06b6d4, 0xc026d3, 0x7c3aed, 0xf59e0b, 0xec4899];
for (let i = 0; i < 160; i++) {
  const baseOpacity = 0.065 + Math.random() * 0.08;
  const mat = new THREE.SpriteMaterial({
    map: cloudTextures[i % cloudTextures.length],
    color: cloudColors[i % cloudColors.length],
    transparent: true,
    opacity: baseOpacity,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  });
  const sprite = new THREE.Sprite(mat);
  const angle = Math.random() * Math.PI * 2;
  const radius = 65 + Math.random() * 480;
  sprite.position.set(
    Math.cos(angle) * radius + (Math.random() - 0.5) * 90,
    (Math.random() - 0.5) * 165,
    Math.sin(angle) * radius + (Math.random() - 0.5) * 90
  );
  const s = 120 + Math.random() * 230;
  sprite.scale.set(s, s * (0.65 + Math.random() * 0.5), 1);
  scene.add(sprite);
  nebulaClouds.push({ sprite, baseOpacity });
}

// ============================================================================
// 4. Super-Detailed Shaders: Stars, Planets, Clouds, Atmospheres, Rings
// ============================================================================
const animatedUniforms = [];

function createStarMaterial(coreHex, edgeHex) {
  const uniforms = {
    uTime: { value: 0 },
    uCore: { value: new THREE.Color(coreHex) },
    uEdge: { value: new THREE.Color(edgeHex) }
  };
  animatedUniforms.push(uniforms);
  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;
      void main() {
        vPos = position;
        vNormal = normalize(normalMatrix * normal);
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vViewDir = normalize(-mv.xyz);
        gl_Position = projectionMatrix * mv;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vNormal;
      varying vec3 vPos;
      varying vec3 vViewDir;
      uniform float uTime;
      uniform vec3 uCore;
      uniform vec3 uEdge;
      ${NOISE_GLSL}
      void main() {
        vec3 p = normalize(vPos) * 4.5;
        float n = fbm(p + vec3(uTime * 0.14, -uTime * 0.09, uTime * 0.07));
        float gran = fbmHi(p * 3.8 - vec3(n * 1.8, uTime * 0.12, 0.0));
        float sunspots = smoothstep(0.22, 0.34, gran);
        float fresnel = pow(1.0 - max(dot(normalize(vNormal), normalize(vViewDir)), 0.0), 2.4);
        vec3 col = mix(uEdge * 0.75, uCore, smoothstep(0.28, 0.85, gran));
        col *= (0.65 + 0.35 * sunspots);
        col += uCore * fresnel * 0.9;
        gl_FragColor = vec4(col * 1.45, 1.0);
      }
    `
  });
}

function createPlanetMaterial(cfg, starWorldPosRef) {
  const uniforms = {
    uTime: { value: 0 },
    uType: { value: cfg.shaderType }, // 0=earth/terrestrial, 1=gas, 2=volcanic, 3=ice, 4=desert
    uColA: { value: new THREE.Color(cfg.colA) },
    uColB: { value: new THREE.Color(cfg.colB) },
    uColC: { value: new THREE.Color(cfg.colC) },
    uAtmo: { value: new THREE.Color(cfg.atmo) },
    uSeed: { value: cfg.seed },
    uStarPos: { value: starWorldPosRef }
  };
  animatedUniforms.push(uniforms);

  return new THREE.ShaderMaterial({
    uniforms,
    vertexShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      void main() {
        vLocal = normalize(position);
        vec4 wp = modelMatrix * vec4(position, 1.0);
        vWorldPos = wp.xyz;
        vWorldNormal = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * wp;
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vLocal;
      varying vec3 vWorldPos;
      varying vec3 vWorldNormal;
      uniform float uTime;
      uniform int uType;
      uniform vec3 uColA;
      uniform vec3 uColB;
      uniform vec3 uColC;
      uniform vec3 uAtmo;
      uniform float uSeed;
      uniform vec3 uStarPos;
      ${NOISE_GLSL}

      // Compute procedural heightfield for micro-relief normal perturbation
      float surfaceHeight(vec3 p) {
        if (uType == 0) {
          float cont = fbmHi(p * 1.25);
          float mtns = ridged(p * 4.8) * smoothstep(0.50, 0.68, cont);
          return cont + mtns * 0.22;
        } else if (uType == 2) {
          return fbmHi(p * 2.6) + ridged(p * 6.0) * 0.25;
        } else if (uType == 3) {
          return fbmHi(p * 2.2) - ridged(p * 7.5) * 0.18;
        } else if (uType == 4) {
          return fbmHi(p * 2.4) + ridged(p * 8.0) * 0.16;
        }
        return 0.5;
      }

      void main() {
        vec3 baseNrm = normalize(vWorldNormal);
        vec3 lightDir = normalize(uStarPos - vWorldPos);
        vec3 viewDir = normalize(cameraPosition - vWorldPos);

        vec3 p = vLocal * 3.6 + vec3(uSeed);
        vec3 nrm = baseNrm;

        // Analytic tangent-space bump perturbation for rocky/terrestrial/ice worlds
        if (uType != 1) {
          float eps = 0.012;
          vec3 up = abs(vLocal.y) < 0.98 ? vec3(0.0, 1.0, 0.0) : vec3(1.0, 0.0, 0.0);
          vec3 t1 = normalize(cross(up, vLocal));
          vec3 t2 = cross(vLocal, t1);
          float h0 = surfaceHeight(p);
          float hx = surfaceHeight(p + t1 * eps);
          float hy = surfaceHeight(p + t2 * eps);
          vec3 grad = (t1 * (hx - h0) + t2 * (hy - h0)) / eps;
          nrm = normalize(baseNrm - grad * 0.16);
        }

        float rawDiff = dot(baseNrm, lightDir);
        float diff = max(dot(nrm, lightDir), 0.0);
        float dayMask = smoothstep(-0.14, 0.18, rawDiff);
        float nightMask = smoothstep(0.08, -0.22, rawDiff);
        float fresnel = pow(1.0 - max(dot(baseNrm, viewDir), 0.0), 3.4);

        vec3 surf = uColA;
        vec3 emissiveCol = vec3(0.0);

        if (uType == 0) {
          // Super-detailed Earth-like terrestrial world
          float h = fbmHi(p * 1.25);
          float micro = fbmHi(p * 9.0);
          float mtns = ridged(p * 4.8);
          float lat = abs(vLocal.y);

          float land = smoothstep(0.495, 0.515, h);
          float coast = smoothstep(0.455, 0.50, h) * (1.0 - land);

          // Deep ocean -> shallow turquoise shelf
          vec3 deepSea = uColA * (0.55 + 0.35 * micro);
          vec3 shallowSea = mix(uColA * 1.4, vec3(0.12, 0.62, 0.72), 0.65);
          vec3 ocean = mix(deepSea, shallowSea, coast);

          // Biomes: lush forests -> arid interior -> rocky alpine peaks -> snow
          float arid = smoothstep(0.32, 0.68, fbm(p * 2.1 + 9.2)) * (1.0 - smoothstep(0.45, 0.72, lat));
          vec3 forest = mix(uColB * 0.75, uColB * 1.15, micro);
          vec3 desert = mix(uColC * 0.85, uColC * 1.15, micro);
          vec3 biome = mix(forest, desert, arid);
          vec3 alpine = mix(biome, vec3(0.44, 0.42, 0.40), smoothstep(0.58, 0.74, h + mtns * 0.22));
          float snow = smoothstep(0.73, 0.86, lat + (h - 0.5) * 0.24 + mtns * 0.14);
          vec3 ground = mix(alpine, vec3(0.93, 0.96, 1.0), snow);

          surf = mix(ocean, ground, land);

          // Ocean specular sunglint
          float spec = pow(max(dot(reflect(-lightDir, baseNrm), viewDir), 0.0), 42.0) * (1.0 - land);
          surf += vec3(0.55, 0.75, 1.0) * spec * diff * 0.9;

          // Glowing golden city lights on the night side along temperate coasts & lowlands
          float cityNoise = fbmHi(p * 16.0);
          float cityClusters = smoothstep(0.64, 0.78, cityNoise) * smoothstep(0.50, 0.56, h) * (1.0 - smoothstep(0.64, 0.72, h));
          float temperate = 1.0 - smoothstep(0.55, 0.74, lat);
          emissiveCol += vec3(1.0, 0.74, 0.36) * cityClusters * temperate * nightMask * 1.65;

        } else if (uType == 1) {
          // Gas giant: multi-octave turbulent bands + swirling anticyclonic storm
          float warp1 = fbm(p * 1.6 + vec3(uTime * 0.015, 0.0, 0.0));
          float warp2 = fbmHi(p * 3.8 + vec3(warp1 * 2.2, -warp1 * 1.4, uTime * 0.01));
          float band = sin(vLocal.y * 22.0 + warp1 * 4.5 + warp2 * 2.2) * 0.5 + 0.5;
          float fineBand = cos(vLocal.y * 46.0 - warp2 * 5.0) * 0.5 + 0.5;
          surf = mix(uColA, uColB, band);
          surf = mix(surf, uColC, fineBand * 0.48);

          // Great vortex storm
          vec3 stormCenter = normalize(vec3(0.72, -0.28, 0.63));
          float sd = length(vLocal - stormCenter);
          float storm = smoothstep(0.24, 0.04, sd);
          float swirl = fbmHi(p * 8.0 + vec3(sd * 14.0));
          surf = mix(surf, mix(uColB * 1.35, uColC * 1.2, swirl), storm * 0.85);

        } else if (uType == 2) {
          // Volcanic: dark fractured basalt + pulsing magma rivers
          float h = fbmHi(p * 2.4);
          float micro = fbmHi(p * 12.0);
          float cracks = 1.0 - smoothstep(0.0, 0.075, abs(h - 0.5));
          float fineCracks = 1.0 - smoothstep(0.0, 0.045, abs(fbm(p * 6.5) - 0.5));
          float lava = clamp(cracks + fineCracks * 0.55, 0.0, 1.0);
          float pulse = 0.85 + 0.15 * sin(uTime * 1.8 + h * 16.0);
          surf = mix(uColA, uColB, micro);
          emissiveCol += mix(uColC, vec3(1.0, 0.92, 0.55), lava * 0.55) * lava * 1.9 * pulse;

        } else if (uType == 3) {
          // Cryo ice world: Europa-style criss-crossing tectonic fractures
          float h = fbmHi(p * 2.2);
          float cracks = pow(1.0 - abs(fbmHi(p * 5.8) * 2.0 - 1.0), 4.0);
          float cracks2 = pow(1.0 - abs(fbm(p * 11.0 + 4.1) * 2.0 - 1.0), 5.0);
          surf = mix(uColA, uColB, h);
          surf = mix(surf, uColC, clamp(cracks * 0.75 + cracks2 * 0.55, 0.0, 1.0));
          float iceSpec = pow(max(dot(reflect(-lightDir, nrm), viewDir), 0.0), 32.0);
          surf += vec3(0.6, 0.9, 1.0) * iceSpec * diff * 0.45;

        } else {
          // Arid canyon & cratered desert world
          float h = fbmHi(p * 2.1);
          float micro = fbmHi(p * 10.0);
          float canyons = ridged(p * 5.2);
          surf = mix(uColA, uColB, h);
          surf = mix(surf, uColC, smoothstep(0.55, 0.85, canyons) * 0.6);
          surf *= (0.85 + 0.3 * micro);
        }

        vec3 lit = surf * (0.045 + diff * 1.18 * dayMask) + emissiveCol;
        // Sunset terminator tint + Fresnel atmosphere
        float terminator = smoothstep(-0.18, 0.08, rawDiff) * (1.0 - smoothstep(0.08, 0.35, rawDiff));
        lit += uAtmo * fresnel * (0.14 + 0.95 * dayMask);
        lit += vec3(1.0, 0.42, 0.18) * terminator * fresnel * (uType == 0 ? 0.55 : 0.2);

        gl_FragColor = vec4(lit, 1.0);
      }
    `
  });
}

function createCloudLayer(radius, seed, starWorldPosRef) {
  const uniforms = {
    uTime: { value: 0 },
    uSeed: { value: seed },
    uStarPos: { value: starWorldPosRef }
  };
  animatedUniforms.push(uniforms);

  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.016, 96, 64),
    new THREE.ShaderMaterial({
      transparent: true,
      depthWrite: false,
      uniforms,
      vertexShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vLocal = normalize(position);
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vLocal;
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        uniform float uTime;
        uniform float uSeed;
        uniform vec3 uStarPos;
        ${NOISE_GLSL}
        void main() {
          vec3 p = vLocal * 4.2 + vec3(uSeed + uTime * 0.018, 0.0, -uTime * 0.012);
          float w = fbm(p * 0.8);
          float c = fbmHi(p + vec3(w * 1.4, -w * 0.9, 0.0));
          float alpha = smoothstep(0.52, 0.78, c) * 0.86;
          if (alpha < 0.02) discard;
          vec3 lightDir = normalize(uStarPos - vWorldPos);
          float diff = smoothstep(-0.18, 0.45, dot(normalize(vWorldNormal), lightDir));
          vec3 col = mix(vec3(0.08, 0.11, 0.2), vec3(0.97, 0.99, 1.0), diff);
          gl_FragColor = vec4(col, alpha);
        }
      `
    })
  );
}

function createAtmosphereHalo(radius, colorHex, starWorldPosRef) {
  return new THREE.Mesh(
    new THREE.SphereGeometry(radius * 1.075, 64, 48),
    new THREE.ShaderMaterial({
      side: THREE.BackSide,
      transparent: true,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      uniforms: {
        uColor: { value: new THREE.Color(colorHex) },
        uStarPos: { value: starWorldPosRef }
      },
      vertexShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        void main() {
          vec4 wp = modelMatrix * vec4(position, 1.0);
          vWorldPos = wp.xyz;
          vWorldNormal = normalize(mat3(modelMatrix) * normal);
          gl_Position = projectionMatrix * viewMatrix * wp;
        }
      `,
      fragmentShader: /* glsl */ `
        varying vec3 vWorldPos;
        varying vec3 vWorldNormal;
        uniform vec3 uColor;
        uniform vec3 uStarPos;
        void main() {
          vec3 viewDir = normalize(cameraPosition - vWorldPos);
          vec3 lightDir = normalize(uStarPos - vWorldPos);
          float rim = pow(clamp(1.0 + dot(normalize(vWorldNormal), viewDir), 0.0, 1.0), 3.6);
          float sunSide = smoothstep(-0.35, 0.55, dot(normalize(vWorldNormal), lightDir));
          gl_FragColor = vec4(uColor * (0.25 + 1.05 * sunSide), rim * (0.2 + 0.8 * sunSide));
        }
      `
    })
  );
}

function createRingMesh(innerR, outerR, colorHex, tiltX = 0.35, tiltZ = 0.2) {
  const geo = new THREE.RingGeometry(innerR, outerR, 160);
  const mat = new THREE.ShaderMaterial({
    side: THREE.DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: {
      uColor: { value: new THREE.Color(colorHex) },
      uInner: { value: innerR },
      uOuter: { value: outerR }
    },
    vertexShader: /* glsl */ `
      varying vec3 vPos;
      void main() {
        vPos = position;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      varying vec3 vPos;
      uniform vec3 uColor;
      uniform float uInner;
      uniform float uOuter;
      void main() {
        float r = (length(vPos.xy) - uInner) / (uOuter - uInner);
        float bands = 0.5 + 0.32 * sin(r * 58.0) + 0.18 * cos(r * 145.0);
        float cassini = smoothstep(0.55, 0.58, r) * (1.0 - smoothstep(0.62, 0.65, r));
        float encke = smoothstep(0.82, 0.835, r) * (1.0 - smoothstep(0.845, 0.86, r));
        float edgeFade = smoothstep(0.0, 0.07, r) * (1.0 - smoothstep(0.90, 1.0, r));
        float alpha = edgeFade * bands * (1.0 - cassini * 0.88) * (1.0 - encke * 0.7) * 0.72;
        gl_FragColor = vec4(uColor * (0.82 + 0.35 * bands), alpha);
      }
    `
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.rotation.x = Math.PI / 2 + tiltX;
  mesh.rotation.z = tiltZ;
  return mesh;
}

function createOrbitLine(radius, colorHex = 0x5c85c6) {
  const segs = 160;
  const pts = [];
  for (let i = 0; i <= segs; i++) {
    const a = (i / segs) * Math.PI * 2;
    pts.push(new THREE.Vector3(Math.cos(a) * radius, 0, Math.sin(a) * radius));
  }
  const geo = new THREE.BufferGeometry().setFromPoints(pts);
  const mat = new THREE.LineBasicMaterial({
    color: colorHex,
    transparent: true,
    opacity: 0.22,
    depthWrite: false
  });
  return new THREE.Line(geo, mat);
}

function createAsteroidBelt(parentGroup, innerR, outerR, count = 1400) {
  const geo = new THREE.DodecahedronGeometry(0.11, 0);
  const mat = new THREE.MeshStandardMaterial({
    color: 0x7b7874,
    roughness: 0.92,
    metalness: 0.12
  });
  const inst = new THREE.InstancedMesh(geo, mat, count);
  const dummy = new THREE.Object3D();
  for (let i = 0; i < count; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = innerR + Math.random() * (outerR - innerR);
    const y = (Math.random() - 0.5) * 1.4;
    dummy.position.set(Math.cos(a) * r, y, Math.sin(a) * r);
    dummy.rotation.set(Math.random() * Math.PI, Math.random() * Math.PI, Math.random() * Math.PI);
    const s = 0.35 + Math.pow(Math.random(), 2.5) * 1.8;
    dummy.scale.set(s, s * (0.6 + Math.random() * 0.6), s * (0.6 + Math.random() * 0.6));
    dummy.updateMatrix();
    inst.setMatrixAt(i, dummy.matrix);
  }
  inst.instanceMatrix.needsUpdate = true;
  parentGroup.add(inst);
  return inst;
}

// ============================================================================
// 5. Star Systems & Planetary Architecture
// ============================================================================
const SYSTEMS_DATA = [
  {
    id: "helios",
    name: "Helios Prime",
    swatch: "#ffbe55",
    pos: new THREE.Vector3(0, 0, 0),
    star: { radius: 4.8, core: 0xfff3c4, edge: 0xff8a1f, light: 0xffe4b5, glowScale: 34 },
    asteroidBelt: { inner: 29.5, outer: 33.5 },
    planets: [
      { id: "pyra", name: "Pyra", radius: 0.74, dist: 11, speed: 0.45, shaderType: 2, colA: 0x1b1519, colB: 0x3b231d, colC: 0xff5a1f, atmo: 0xff6229, seed: 1.2 },
      { id: "aether", name: "Aether", radius: 1.25, dist: 18.5, speed: 0.24, shaderType: 0, colA: 0x0b4380, colB: 0x266e43, colC: 0xc2a16b, atmo: 0x4db8ff, seed: 4.7, hasClouds: true, hasMoon: true, hasStation: true },
      { id: "valkyrie", name: "Valkyrie", radius: 0.88, dist: 25.5, speed: 0.17, shaderType: 4, colA: 0x8f4328, colB: 0xc97b4c, colC: 0x562618, atmo: 0xe68b55, seed: 9.4 },
      { id: "kronos", name: "Kronos", radius: 2.45, dist: 40, speed: 0.09, shaderType: 1, colA: 0xc99c6b, colB: 0x8d5b3c, colC: 0xe8d0a8, atmo: 0xe8c493, seed: 14.1, ring: { inner: 3.2, outer: 5.8, color: 0xd9be96 }, hasMoon: true },
      { id: "nereid", name: "Nereid", radius: 1.6, dist: 55, speed: 0.055, shaderType: 3, colA: 0x1c698c, colB: 0x52c7e8, colC: 0xc8f4ff, atmo: 0x5cd8ff, seed: 22.8 }
    ]
  },
  {
    id: "aurelia",
    name: "Aurelia Binary",
    swatch: "#77c5ff",
    pos: new THREE.Vector3(215, 42, -145),
    binary: true,
    star: { radius: 3.8, core: 0xdcf4ff, edge: 0x3b8bff, light: 0x99d6ff, glowScale: 32 },
    starB: { radius: 2.4, core: 0xffdfaa, edge: 0xff6e2b, glowScale: 20 },
    planets: [
      { id: "cinder", name: "Cinder", radius: 0.82, dist: 16, speed: 0.36, shaderType: 2, colA: 0x1c1420, colB: 0x45202e, colC: 0xff4070, atmo: 0xff5a8a, seed: 31.1 },
      { id: "solis", name: "Solis", radius: 1.4, dist: 27, speed: 0.19, shaderType: 0, colA: 0x0e5e6f, colB: 0x3f916a, colC: 0xd6b868, atmo: 0x5ef0d6, seed: 42.3, hasClouds: true, hasMoon: true },
      { id: "tethys", name: "Tethys", radius: 2.15, dist: 42, speed: 0.09, shaderType: 1, colA: 0x26489c, colB: 0x4b87e8, colC: 0x9be2ff, atmo: 0x6ec3ff, seed: 55.6, ring: { inner: 2.9, outer: 5.0, color: 0x8cc9ff } }
    ]
  },
  {
    id: "vespera",
    name: "Vespera Drift",
    swatch: "#ff5c8a",
    pos: new THREE.Vector3(-220, -34, -135),
    star: { radius: 6.2, core: 0xffd0df, edge: 0xd91c5c, light: 0xff7aa8, glowScale: 42 },
    planets: [
      { id: "ember", name: "Ember", radius: 0.92, dist: 16, speed: 0.33, shaderType: 2, colA: 0x211119, colB: 0x4d1d2d, colC: 0xff6b35, atmo: 0xff5577, seed: 63.2 },
      { id: "umbra", name: "Umbra", radius: 2.3, dist: 31, speed: 0.14, shaderType: 1, colA: 0x4a1c6b, colB: 0x8f34a6, colC: 0xf08cd2, atmo: 0xd96bff, seed: 71.9, ring: { inner: 3.1, outer: 5.5, color: 0xc982e8 }, hasMoon: true },
      { id: "erebus", name: "Erebus", radius: 1.05, dist: 46, speed: 0.07, shaderType: 3, colA: 0x2a2448, colB: 0x6c63a8, colC: 0xcfd4ff, atmo: 0x8e8cff, seed: 84.4 }
    ]
  },
  {
    id: "cryo9",
    name: "Cryo-9",
    swatch: "#4df0ff",
    pos: new THREE.Vector3(-155, 76, 205),
    star: { radius: 4.6, core: 0xffffff, edge: 0x16b5ff, light: 0x88e8ff, glowScale: 38 },
    planets: [
      { id: "glacies", name: "Glacies", radius: 1.15, dist: 15, speed: 0.3, shaderType: 3, colA: 0x164a6e, colB: 0x52c4e8, colC: 0xe6fbff, atmo: 0x6ae8ff, seed: 91.5, hasMoon: true },
      { id: "borealis", name: "Borealis", radius: 2.1, dist: 29, speed: 0.13, shaderType: 1, colA: 0x185c8c, colB: 0x2ea6c9, colC: 0xbef5ff, atmo: 0x6eeeff, seed: 103.8, ring: { inner: 2.8, outer: 5.1, color: 0x8beeff } }
    ]
  },
  {
    id: "obsidian",
    name: "Obsidian Singularity",
    swatch: "#ff9b3d",
    pos: new THREE.Vector3(175, -52, 185),
    blackHole: true,
    star: { radius: 3.4, core: 0x000000, edge: 0x000000, light: 0xffa652, glowScale: 28 },
    planets: [
      { id: "horizon", name: "Horizon", radius: 0.98, dist: 19, speed: 0.35, shaderType: 2, colA: 0x140e12, colB: 0x3b1f1a, colC: 0xff8c2b, atmo: 0xff9f45, seed: 118.2 },
      { id: "echo", name: "Echo", radius: 1.28, dist: 33, speed: 0.15, shaderType: 3, colA: 0x1e2b45, colB: 0x5c80b8, colC: 0xdbeaff, atmo: 0x7cb4ff, seed: 129.6, ring: { inner: 1.8, outer: 2.9, color: 0xffb978 } }
    ]
  }
];

const systems = [];
const clickables = [];
const trackableBodies = []; // All stars, planets, moons, stations for cursor-zoom lock & proximity
const orbitLines = [];
const orbitingBodies = [];
const asteroidBelts = [];

for (const sData of SYSTEMS_DATA) {
  const sysGroup = new THREE.Group();
  sysGroup.position.copy(sData.pos);
  scene.add(sysGroup);

  sysGroup.add(new THREE.PointLight(sData.star.light, 2.8, 220, 0.32));

  let binaryPivot = null;
  let starMesh;

  if (sData.blackHole) {
    starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(sData.star.radius, 64, 48),
      new THREE.MeshBasicMaterial({ color: 0x000000 })
    );
    sysGroup.add(starMesh);

    const diskUniforms = { uTime: { value: 0 } };
    animatedUniforms.push(diskUniforms);
    const disk = new THREE.Mesh(
      new THREE.RingGeometry(sData.star.radius * 1.25, sData.star.radius * 4.4, 160),
      new THREE.ShaderMaterial({
        side: THREE.DoubleSide,
        transparent: true,
        depthWrite: false,
        blending: THREE.AdditiveBlending,
        uniforms: diskUniforms,
        vertexShader: /* glsl */ `
          varying vec3 vPos;
          void main() {
            vPos = position;
            gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
          }
        `,
        fragmentShader: /* glsl */ `
          varying vec3 vPos;
          uniform float uTime;
          ${NOISE_GLSL}
          void main() {
            float r = length(vPos.xy);
            float t = clamp((r - 4.25) / 10.6, 0.0, 1.0);
            float ang = atan(vPos.y, vPos.x);
            float swirl = fbmHi(vec3(cos(ang + r * 0.45 - uTime * 0.9) * 2.8, sin(ang + r * 0.45 - uTime * 0.9) * 2.8, r * 0.45));
            vec3 col = mix(vec3(1.0, 0.94, 0.76), vec3(1.0, 0.38, 0.08), t);
            col = mix(col, vec3(0.45, 0.12, 0.55), smoothstep(0.65, 1.0, t));
            float fade = smoothstep(0.0, 0.08, t) * (1.0 - smoothstep(0.65, 1.0, t));
            gl_FragColor = vec4(col * (0.85 + swirl * 1.15), fade * (0.55 + swirl * 0.5));
          }
        `
      })
    );
    disk.rotation.x = Math.PI / 2 - 0.28;
    sysGroup.add(disk);

    const halo = disk.clone();
    halo.rotation.x = 0.18;
    halo.scale.setScalar(0.68);
    sysGroup.add(halo);
  } else if (sData.binary) {
    binaryPivot = new THREE.Group();
    sysGroup.add(binaryPivot);

    starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(sData.star.radius, 64, 48),
      createStarMaterial(sData.star.core, sData.star.edge)
    );
    starMesh.position.x = -4.2;
    binaryPivot.add(starMesh);

    const starB = new THREE.Mesh(
      new THREE.SphereGeometry(sData.starB.radius, 64, 48),
      createStarMaterial(sData.starB.core, sData.starB.edge)
    );
    starB.position.x = 5.4;
    binaryPivot.add(starB);

    const glowB = new THREE.Sprite(new THREE.SpriteMaterial({
      map: glowTex, color: sData.starB.edge, transparent: true, opacity: 0.72, blending: THREE.AdditiveBlending, depthWrite: false
    }));
    glowB.scale.setScalar(sData.starB.glowScale);
    starB.add(glowB);
  } else {
    starMesh = new THREE.Mesh(
      new THREE.SphereGeometry(sData.star.radius, 64, 48),
      createStarMaterial(sData.star.core, sData.star.edge)
    );
    sysGroup.add(starMesh);
  }

  const starGlow = new THREE.Sprite(new THREE.SpriteMaterial({
    map: glowTex,
    color: sData.blackHole ? 0xff8a2b : sData.star.edge,
    transparent: true,
    opacity: 0.82,
    blending: THREE.AdditiveBlending,
    depthWrite: false
  }));
  starGlow.scale.setScalar(sData.star.glowScale);
  starMesh.add(starGlow);

  if (sData.asteroidBelt) {
    asteroidBelts.push(createAsteroidBelt(sysGroup, sData.asteroidBelt.inner, sData.asteroidBelt.outer, 1500));
  }

  const starTarget = {
    kind: "system",
    object: sysGroup,
    radius: sData.star.radius,
    viewDistance: 62
  };
  starMesh.userData.target = starTarget;
  clickables.push(starMesh);
  trackableBodies.push(starTarget);

  for (let idx = 0; idx < sData.planets.length; idx++) {
    const pData = sData.planets[idx];
    const orbit = createOrbitLine(pData.dist, sData.swatch);
    sysGroup.add(orbit);
    orbitLines.push({ line: orbit, systemPos: sData.pos });

    const pivot = new THREE.Group();
    pivot.rotation.y = idx * 1.45 + 0.6;
    sysGroup.add(pivot);

    // High-resolution 128x96 sphere for razor-smooth close-up horizon
    const pMesh = new THREE.Mesh(
      new THREE.SphereGeometry(pData.radius, 128, 96),
      createPlanetMaterial(pData, sData.pos)
    );
    pMesh.position.set(pData.dist, 0, 0);
    pivot.add(pMesh);

    // Separate drifting cloud layer for Earth-like worlds
    let cloudMesh = null;
    if (pData.hasClouds) {
      cloudMesh = createCloudLayer(pData.radius, pData.seed + 3.1, sData.pos);
      pMesh.add(cloudMesh);
    }

    // Outer Rayleigh atmospheric glow shell
    pMesh.add(createAtmosphereHalo(pData.radius, pData.atmo, sData.pos));

    if (pData.ring) {
      pMesh.add(createRingMesh(pData.ring.inner, pData.ring.outer, pData.ring.color));
    }

    const bodyTarget = {
      kind: "planet",
      object: pMesh,
      radius: pData.radius,
      viewDistance: pData.radius * 3.4 + (pData.ring ? 2.6 : 0)
    };
    pMesh.userData.target = bodyTarget;
    clickables.push(pMesh);
    trackableBodies.push(bodyTarget);

    let moonPivot = null;
    if (pData.hasMoon) {
      moonPivot = new THREE.Group();
      pMesh.add(moonPivot);
      const moonR = pData.radius * 0.24;
      const moon = new THREE.Mesh(
        new THREE.SphereGeometry(moonR, 64, 48),
        createPlanetMaterial(
          { shaderType: 4, colA: 0x6f7480, colB: 0xa2a9b5, colC: 0x454952, atmo: 0x8fa2c4, seed: pData.seed + 7.1 },
          sData.pos
        )
      );
      moon.position.set(pData.radius * 2.5, pData.radius * 0.22, 0);
      moonPivot.add(moon);

      const moonTarget = { kind: "moon", object: moon, radius: moonR, viewDistance: moonR * 4.0 };
      moon.userData.target = moonTarget;
      clickables.push(moon);
      trackableBodies.push(moonTarget);
    }

    orbitingBodies.push({ pivot, mesh: pMesh, cloudMesh, speed: pData.speed, moonPivot });

    // Forma-generated 3D Orbital Space Station in Aether's low orbit
    if (pData.hasStation) {
      const stPivot = new THREE.Group();
      pMesh.add(stPivot);
      const stAnchor = new THREE.Group();
      stAnchor.position.set(0, pData.radius * 0.6, pData.radius * 1.75);
      stPivot.add(stAnchor);

      stAnchor.add(new THREE.PointLight(0x66ddff, 0.9, 6));

      const stTarget = {
        kind: "station",
        object: stAnchor,
        radius: 0.25,
        viewDistance: 1.25
      };
      trackableBodies.push(stTarget);

      new GLTFLoader().load("./station.glb", (gltf) => {
        const model = gltf.scene;
        model.scale.setScalar(0.11);
        model.rotation.x = 0.45;
        stAnchor.add(model);
        model.traverse((child) => {
          if (child.isMesh) {
            child.userData.target = stTarget;
            clickables.push(child);
          }
        });
      });

      orbitingBodies.push({ pivot: stPivot, mesh: stAnchor, speed: 0.52, isStation: true });
    }
  }

  systems.push({ data: sData, group: sysGroup, binaryPivot });
}

// ============================================================================
// 6. Zoom-To-Any-Point + Smart Body Lock + Smooth Tracking
// ============================================================================
const overviewTarget = { kind: "overview", object: null, radius: 1, viewDistance: 480 };
let currentFocus = overviewTarget;
let isTransitioning = false;
let transProgress = 0;
const transStartCam = new THREE.Vector3();
const transStartTarget = new THREE.Vector3();
const transEndOffset = new THREE.Vector3();
const lastTrackedPos = new THREE.Vector3();
const tmpWorldPos = new THREE.Vector3();
const raycaster = new THREE.Raycaster();
const pointer = new THREE.Vector2();

function getTargetWorldPos(target, out) {
  if (!target || !target.object) return out.set(0, 0, 0);
  return target.object.getWorldPosition(out);
}

function lockOntoBody(target, smoothFly = false) {
  currentFocus = target;
  getTargetWorldPos(target, lastTrackedPos);
  controls.minDistance = target.kind === "overview" ? 0.08 : target.radius * 1.14;

  if (smoothFly) {
    isTransitioning = true;
    transProgress = 0;
    transStartCam.copy(camera.position);
    transStartTarget.copy(controls.target);

    if (target.kind === "overview") {
      transEndOffset.set(0, 190, 480);
    } else {
      const dir = camera.position.clone().sub(lastTrackedPos);
      if (dir.lengthSq() < 0.001) dir.set(0.6, 0.3, 1.0);
      dir.normalize();
      dir.y = Math.max(dir.y, 0.22);
      dir.normalize();
      transEndOffset.copy(dir.multiplyScalar(target.viewDistance));
    }
  }
}

// Find the closest celestial body under or near the mouse ray (generous angular cone)
function findBodyUnderCursor(clientX, clientY) {
  pointer.x = (clientX / window.innerWidth) * 2 - 1;
  pointer.y = -(clientY / window.innerHeight) * 2 + 1;
  raycaster.setFromCamera(pointer, camera);

  // 1. Direct mesh hit
  const hits = raycaster.intersectObjects(clickables, false);
  if (hits.length > 0 && hits[0].object.userData.target) {
    return hits[0].object.userData.target;
  }

  // 2. Angular proximity pick (so hovering near a small distant planet still locks onto it!)
  let best = null;
  let bestScore = Infinity;
  const rayOrigin = raycaster.ray.origin;
  const rayDir = raycaster.ray.direction;

  for (const b of trackableBodies) {
    getTargetWorldPos(b, tmpWorldPos);
    const toBody = tmpWorldPos.clone().sub(rayOrigin);
    const forwardDist = toBody.dot(rayDir);
    if (forwardDist <= 0.1) continue;

    const perpDist = toBody.cross(rayDir).length();
    const angularErr = perpDist / forwardDist;
    const hitCone = Math.max(0.032, (b.radius * 2.2) / forwardDist);

    if (angularErr < hitCone) {
      // Prefer smaller/closer planets over their parent star when both are in cone
      const score = angularErr * (b.kind === "system" ? 1.8 : 1.0);
      if (score < bestScore) {
        bestScore = score;
        best = b;
      }
    }
  }
  return best;
}

// When scrolling IN toward any planet/star/station, lock onto it so you never fly past it!
renderer.domElement.addEventListener("wheel", (e) => {
  isTransitioning = false;
  if (e.deltaY < 0) {
    const hovered = findBodyUnderCursor(e.clientX, e.clientY);
    if (hovered) {
      if (hovered !== currentFocus) {
        currentFocus = hovered;
        getTargetWorldPos(hovered, lastTrackedPos);
        controls.minDistance = hovered.radius * 1.14;
      }
      // Smoothly pull OrbitControls target toward the body you're zooming into
      getTargetWorldPos(hovered, tmpWorldPos);
      controls.target.lerp(tmpWorldPos, 0.35);
    } else if (currentFocus !== overviewTarget) {
      // Zooming into empty space while focused on a distant body -> unlock free zoom-to-cursor
      const d = camera.position.distanceTo(lastTrackedPos);
      if (d > currentFocus.radius * 22) {
        currentFocus = overviewTarget;
        controls.minDistance = 0.08;
      }
    }
  } else if (e.deltaY > 0 && currentFocus !== overviewTarget) {
    // Zooming far out automatically releases lock back to free space
    const d = camera.position.distanceTo(lastTrackedPos);
    if (d > Math.max(95, currentFocus.radius * 28)) {
      currentFocus = overviewTarget;
      controls.minDistance = 0.08;
    }
  }
}, { passive: true });

// Tap screen to enter fullscreen (first tap) + double-tap/F to toggle fullscreen
let enteredFullscreenOnce = false;
function toggleFullscreen(forceEnter = false) {
  if (!document.fullscreenElement) {
    document.documentElement.requestFullscreen?.().catch(() => {});
  } else if (!forceEnter) {
    document.exitFullscreen?.().catch(() => {});
  }
}

renderer.domElement.addEventListener("dblclick", () => toggleFullscreen(false));

// Click any star, planet, moon, or station to smoothly fly right to it
let downX = 0, downY = 0;
renderer.domElement.addEventListener("pointerdown", (e) => {
  downX = e.clientX;
  downY = e.clientY;
});

renderer.domElement.addEventListener("pointerup", (e) => {
  if (Math.hypot(e.clientX - downX, e.clientY - downY) > 6) return;
  if (!enteredFullscreenOnce && !document.fullscreenElement) {
    enteredFullscreenOnce = true;
    toggleFullscreen(true);
  }
  const picked = findBodyUnderCursor(e.clientX, e.clientY);
  if (picked) lockOntoBody(picked, true);
});

controls.addEventListener("start", () => {
  isTransitioning = false;
});

// ============================================================================
// 7. Keyboard Shortcuts & Resize
// ============================================================================
let timeScale = 0.7;
let paused = false;

window.addEventListener("keydown", (e) => {
  if (e.key === "Escape") lockOntoBody(overviewTarget, true);
  if (e.key.toLowerCase() === "f") toggleFullscreen(false);
  if (e.code === "Space") {
    e.preventDefault();
    paused = !paused;
  }
});

window.addEventListener("resize", () => {
  camera.aspect = window.innerWidth / window.innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(window.innerWidth, window.innerHeight);
  composer.setSize(window.innerWidth, window.innerHeight);
});

// ============================================================================
// 8. Animation Loop & Proximity Auto-Lock
// ============================================================================
const clock = new THREE.Clock();
let simTime = 0;

function animate() {
  requestAnimationFrame(animate);
  const dt = Math.min(clock.getDelta(), 0.05);
  const step = paused ? 0 : dt * timeScale;
  simTime += step;

  skyUniforms.uTime.value = simTime;
  starfieldUniforms.uTime.value = simTime;
  for (const u of animatedUniforms) u.uTime.value = simTime;

  for (const sys of systems) {
    if (sys.binaryPivot) sys.binaryPivot.rotation.y += step * 0.45;
  }

  for (const belt of asteroidBelts) {
    belt.rotation.y += step * 0.018;
  }

  for (const b of orbitingBodies) {
    b.pivot.rotation.y += step * b.speed * 0.35;
    if (b.isStation) {
      b.mesh.rotation.y += step * 0.35;
      b.mesh.rotation.z += step * 0.1;
    } else {
      b.mesh.rotation.y += step * 0.18;
      if (b.cloudMesh) b.cloudMesh.rotation.y += step * 0.05;
      if (b.moonPivot) b.moonPivot.rotation.y += step * 0.85;
    }
  }

  // Keep camera locked cleanly onto moving planet/station as it orbits
  if (currentFocus && currentFocus.object) {
    getTargetWorldPos(currentFocus, tmpWorldPos);
    if (isTransitioning) {
      transProgress = Math.min(1, transProgress + dt * 1.15);
      const ease = 1 - Math.pow(1 - transProgress, 3);
      controls.target.lerpVectors(transStartTarget, tmpWorldPos, ease);
      const goalCam = tmpWorldPos.clone().add(transEndOffset);
      camera.position.lerpVectors(transStartCam, goalCam, ease);
      if (transProgress >= 1) isTransitioning = false;
    } else {
      const delta = tmpWorldPos.clone().sub(lastTrackedPos);
      camera.position.add(delta);
      controls.target.add(delta);
    }
    lastTrackedPos.copy(tmpWorldPos);
  } else if (isTransitioning) {
    transProgress = Math.min(1, transProgress + dt * 1.1);
    const ease = 1 - Math.pow(1 - transProgress, 3);
    controls.target.lerpVectors(transStartTarget, new THREE.Vector3(0, 0, 0), ease);
    camera.position.lerpVectors(transStartCam, transEndOffset, ease);
    if (transProgress >= 1) isTransitioning = false;
  }

  // Softly fade nearby nebula sprites when deep inside a planet's orbit so close-ups stay crystal clear
  for (const c of nebulaClouds) {
    const d = camera.position.distanceTo(c.sprite.position);
    c.sprite.material.opacity = c.baseOpacity * THREE.MathUtils.clamp((d - 28) / 90, 0.08, 1.0);
  }

  // Fade orbit rings cleanly by distance
  for (const o of orbitLines) {
    const d = camera.position.distanceTo(o.systemPos);
    o.line.material.opacity = THREE.MathUtils.clamp(1.0 - (d - 55) / 230, 0.02, 0.24);
  }

  controls.update();
  composer.render();
}

animate();
