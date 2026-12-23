/* Deep space: a baked nebula, real-looking stars, one far galaxy, and dust close enough to drift past. */
import {
    AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CubeCamera, Group, LinearFilter,
    Mesh, PlaneGeometry, Points, Scene, ShaderMaterial, SphereGeometry, Vector3, WebGLCubeRenderTarget
} from '../../assets/vendor/three-0.188.0.js';
import { CALM, calmUniforms } from './calm.js';
import { NOISE } from './glsl.js';
import { TAU } from './config.js';

/* The Milky Way runs along the plane facing this direction. */
const BAND = new Vector3(0.36, 0.86, -0.36).normalize();
const bandGLSL = `vec3(${BAND.x.toFixed(5)}, ${BAND.y.toFixed(5)}, ${BAND.z.toFixed(5)})`;

const directionVertex = /* glsl */`
varying vec3 vDirection;
void main() {
    vDirection = position;
    gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
}`;

const nebulaFragment = /* glsl */`
varying vec3 vDirection;
${NOISE}
void main() {
    vec3 d = normalize(vDirection);
    float across = dot(d, ${bandGLSL});
    vec3 warp = vec3(fbm(d * 2.6, 5), fbm(d * 2.6 + 8.0, 5), fbm(d * 2.6 - 5.0, 5));
    vec3 curl = vec3(fbm(d * 6.5 + warp * 2.0 + 31.0, 4), fbm(d * 6.5 + warp * 2.0 - 12.0, 4), 0.0);
    float bend = across + warp.x * 0.30;
    float band = exp(-bend * bend * 13.0);
    float cloud = fbm(d * 4.6 + warp * 2.4 + curl * 0.7, 7) + 0.5;
    float lanes = smoothstep(0.46, 0.70, fbm(d * 7.0 + warp * 3.0 + curl + 3.0, 7) + 0.5) * exp(-bend * bend * 46.0);
    float glow = band * smoothstep(0.34, 0.92, cloud);

    vec3 indigo = vec3(0.115, 0.120, 0.420);
    vec3 blue = vec3(0.045, 0.190, 0.500);
    vec3 cyan = vec3(0.060, 0.330, 0.480);
    float hue = clamp(fbm(d * 1.5 + 21.0, 3) + 0.5, 0.0, 1.0);
    vec3 colour = mix(indigo, blue, smoothstep(0.34, 0.62, hue)) * glow * 0.118;
    colour += cyan * pow(max(glow - 0.42, 0.0), 1.6) * 0.20 * smoothstep(0.45, 0.75, hue);

    // Two quieter clouds away from the band keep the rest of the sky from going flat.
    float patchA = exp(-pow(max(0.0, 1.0 - dot(d, normalize(vec3(-0.62, 0.20, -0.76)))) * 4.2, 1.25));
    float patchB = exp(-pow(max(0.0, 1.0 - dot(d, normalize(vec3(0.74, -0.10, -0.66)))) * 5.4, 1.25));
    float wisps = smoothstep(0.38, 0.92, fbm(d * 5.2 + warp * 3.2 + curl * 0.9 + 40.0, 7) + 0.5);
    colour += indigo * patchA * wisps * 0.120 + blue * patchB * wisps * 0.075;

    colour *= 1.0 - lanes * 0.86;
    colour += vec3(0.0011, 0.0016, 0.0042);
    // Square root keeps eight bits smooth in the darks. The noise hides what steps remain.
    vec3 stored = sqrt(colour * 4.0) + (fract(sin(dot(gl_FragCoord.xy, vec2(12.9898, 78.233))) * 43758.5453) - 0.5) / 255.0;
    gl_FragColor = vec4(stored, 1.0);
}`;

const skyFragment = /* glsl */`
uniform samplerCube uSky;
varying vec3 vDirection;
void main() {
    vec3 s = textureCube(uSky, vec3(-vDirection.x, vDirection.yz)).rgb;
    gl_FragColor = vec4(s * s * 0.25, 1.0);
}`;

const starVertex = /* glsl */`
attribute vec3 tint;
attribute vec2 look;  // brightness, twinkle phase
uniform float uTime;
uniform float uRatio;
varying vec3 vTint;
varying float vPower;
${CALM}
void main() {
    float twinkle = 1.0 + 0.22 * sin(uTime * (0.5 + look.y * 1.4) + look.y * 80.0) * step(0.35, look.x);
    vPower = look.x * twinkle;
    gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * vec4(position, 1.0);
    vTint = tint * (1.0 - calm(gl_Position));
    gl_Position.z = gl_Position.w * 0.99999;
    gl_PointSize = (1.75 + 3.6 * look.x * look.x) * max(uRatio, 1.0);
}`;

const starFragment = /* glsl */`
varying vec3 vTint;
varying float vPower;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float d = dot(p, p);
    float core = exp(-d * 5.5);
    gl_FragColor = vec4(vTint * core * (0.13 + vPower * vPower * 2.4) * smoothstep(1.0, 0.7, d), 1.0);
}`;

const dustVertex = /* glsl */`
attribute float seed;
uniform float uTime;
uniform float uRatio;
varying float vFade;
${CALM}
void main() {
    vec3 p = position + vec3(sin(uTime * 0.05 + seed * 40.0), cos(uTime * 0.04 + seed * 25.0), sin(uTime * 0.045 + seed * 60.0)) * 0.35;
    vec4 view = viewMatrix * vec4(p, 1.0);
    float depth = -view.z;
    vFade = smoothstep(1.0, 5.0, depth) * smoothstep(60.0, 16.0, depth) * (0.4 + 0.6 * seed);
    gl_PointSize = clamp(26.0 / max(depth, 0.5), 1.0, 7.0) * uRatio;
    gl_Position = projectionMatrix * view;
    vFade *= 1.0 - calm(gl_Position);
}`;

const dustFragment = /* glsl */`
varying float vFade;
void main() {
    vec2 p = gl_PointCoord * 2.0 - 1.0;
    float soft = smoothstep(1.0, 0.0, dot(p, p));
    gl_FragColor = vec4(vec3(0.42, 0.56, 0.92) * soft * soft * vFade * 0.13, 1.0);
}`;

const galaxyVertex = /* glsl */`
varying vec2 vPoint;
void main() {
    vPoint = position.xy * 2.0;
    gl_Position = projectionMatrix * mat4(mat3(viewMatrix)) * modelMatrix * vec4(position, 1.0);
    gl_Position.z = gl_Position.w * 0.99998;
}`;

const galaxyFragment = /* glsl */`
varying vec2 vPoint;
${NOISE}
void main() {
    vec2 p = vPoint;
    float r = length(p);
    float a = atan(p.y, p.x);
    float arms = 0.5 + 0.5 * cos(2.0 * (a - log(max(r, 0.02)) * 2.6));
    float grain = noise(vec3(p * 9.0, 2.0)) * 0.5 + 0.5;
    float disc = exp(-r * 3.4) * mix(0.30, 1.0, arms * arms) * mix(0.55, 1.2, grain);
    float core = exp(-r * r * 60.0);
    vec3 colour = mix(vec3(0.34, 0.46, 0.95), vec3(1.0, 0.82, 0.62), exp(-r * 6.0)) * disc * 0.34 + vec3(1.0, 0.86, 0.70) * core * 0.55;
    gl_FragColor = vec4(colour * smoothstep(1.0, 0.55, r), 1.0);
}`;

export function createSky(renderer, settings, random) {
    const group = new Group();
    const time = { value: 0 };
    const ratio = { value: 1 };

    // Bake the nebula once; afterwards the whole background costs one texture lookup per pixel.
    const cube = new WebGLCubeRenderTarget(settings.sky, { minFilter: LinearFilter, magFilter: LinearFilter, generateMipmaps: false });
    const shell = new SphereGeometry(1, 32, 16);
    const nebula = new Mesh(shell, new ShaderMaterial({ vertexShader: directionVertex, fragmentShader: nebulaFragment, side: BackSide, depthTest: false }));
    nebula.frustumCulled = false;
    const bakeScene = new Scene();
    bakeScene.add(nebula);
    new CubeCamera(0.1, 10, cube).update(renderer, bakeScene);
    nebula.material.dispose();

    const sky = new Mesh(shell, new ShaderMaterial({
        vertexShader: directionVertex, fragmentShader: skyFragment, uniforms: { uSky: { value: cube.texture } },
        side: BackSide, depthTest: false, depthWrite: false
    }));
    sky.frustumCulled = false;
    sky.renderOrder = -10;

    // Stars crowd toward the Milky Way and follow real colour classes, from blue-white to orange.
    const classes = [[0.62, 0.74, 1.0], [0.78, 0.86, 1.0], [0.97, 0.97, 1.0], [1.0, 0.93, 0.80], [1.0, 0.80, 0.58]];
    const count = settings.stars;
    const position = new Float32Array(count * 3);
    const tint = new Float32Array(count * 3);
    const look = new Float32Array(count * 2);
    const v = new Vector3();
    for (let i = 0; i < count;) {
        const y = random() * 2 - 1;
        const a = random() * TAU;
        const flat = Math.sqrt(1 - y * y);
        v.set(Math.cos(a) * flat, y, Math.sin(a) * flat);
        if (random() > 0.26 + 0.74 * Math.exp(-(v.dot(BAND) ** 2) * 9)) continue;
        position.set([v.x * 50, v.y * 50, v.z * 50], i * 3);
        tint.set(classes[Math.min(4, Math.floor(random() ** 1.15 * 5))], i * 3);
        look.set([0.16 + random() ** 11 * 0.84, random()], i * 2);
        i += 1;
    }
    const starGeometry = new BufferGeometry();
    starGeometry.setAttribute('position', new BufferAttribute(position, 3));
    starGeometry.setAttribute('tint', new BufferAttribute(tint, 3));
    starGeometry.setAttribute('look', new BufferAttribute(look, 2));
    const stars = new Points(starGeometry, new ShaderMaterial({
        vertexShader: starVertex, fragmentShader: starFragment, uniforms: { uTime: time, uRatio: ratio, ...calmUniforms },
        transparent: true, depthWrite: false, blending: AdditiveBlending
    }));
    stars.frustumCulled = false;
    stars.renderOrder = -9;

    const galaxy = new Mesh(new PlaneGeometry(1, 1), new ShaderMaterial({
        vertexShader: galaxyVertex, fragmentShader: galaxyFragment, transparent: true, depthWrite: false, blending: AdditiveBlending
    }));
    galaxy.position.set(-17, 13, -45);
    galaxy.lookAt(0, 0, 0);
    galaxy.rotateZ(0.5);
    galaxy.rotateX(1.02);
    galaxy.scale.setScalar(5.4);
    galaxy.frustumCulled = false;
    galaxy.renderOrder = -8;

    const dustCount = settings.dust;
    const dustPosition = new Float32Array(dustCount * 3);
    const seed = new Float32Array(dustCount);
    for (let i = 0; i < dustCount; i += 1) {
        const r = 6 + random() ** 0.6 * 38;
        const a = random() * TAU;
        dustPosition.set([Math.cos(a) * r, (random() - 0.5) * (4 + r * 0.5), Math.sin(a) * r], i * 3);
        seed[i] = random();
    }
    const dustGeometry = new BufferGeometry();
    dustGeometry.setAttribute('position', new BufferAttribute(dustPosition, 3));
    dustGeometry.setAttribute('seed', new BufferAttribute(seed, 1));
    const dust = new Points(dustGeometry, new ShaderMaterial({
        vertexShader: dustVertex, fragmentShader: dustFragment, uniforms: { uTime: time, uRatio: ratio, ...calmUniforms },
        transparent: true, depthWrite: false, blending: AdditiveBlending
    }));
    dust.frustumCulled = false;
    dust.renderOrder = 5;

    group.add(sky, stars, galaxy, dust);
    return {
        group,
        update(t) { time.value = t; },
        resize(dpr) { ratio.value = dpr; },
        dispose() {
            cube.dispose();
            shell.dispose();
            for (const item of [sky, stars, galaxy, dust]) { item.geometry.dispose(); item.material.dispose(); }
        }
    };
}
