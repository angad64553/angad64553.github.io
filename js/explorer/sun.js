/* The Sun: a boiling procedural surface, a corona, limb flames and arching prominences. */
import {
    AdditiveBlending, BackSide, BufferAttribute, BufferGeometry, CatmullRomCurve3, DoubleSide, Group, Mesh, ShaderMaterial, SphereGeometry, Vector3
} from '../../assets/vendor/three-0.188.0.js';
import { LIMB, NOISE } from './glsl.js';
import { SUN_RADIUS } from './config.js';

const surfaceVertex = /* glsl */`
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vWorld;
void main() {
    vLocal = normalize(position);
    vNormal = normalize(mat3(modelMatrix) * normal);
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const surfaceFragment = /* glsl */`
uniform float uTime;
uniform float uPower;
varying vec3 vLocal;
varying vec3 vNormal;
varying vec3 vWorld;
${NOISE}
vec3 plasma(float heat) {
    vec3 c = mix(vec3(0.10, 0.006, 0.0), vec3(0.72, 0.075, 0.004), smoothstep(0.05, 0.36, heat));
    c = mix(c, vec3(1.0, 0.245, 0.022), smoothstep(0.30, 0.56, heat));
    c = mix(c, vec3(1.0, 0.56, 0.135), smoothstep(0.54, 0.80, heat));
    return mix(c, vec3(1.0, 0.90, 0.62), smoothstep(0.80, 1.10, heat));
}
void main() {
    vec3 p = normalize(vLocal);
    float t = uTime;
    // Large slow currents bend everything above them.
    vec3 warp = vec3(noise(p * 1.9 + vec3(0.0, t * 0.021, 0.0)),
                     noise(p * 1.9 + vec3(5.2, -t * 0.017, 1.3)),
                     noise(p * 1.9 + vec3(-3.7, 2.8, t * 0.019)));
    vec3 q = p + warp * 0.42;
    float regions = fbm(q * 2.4 + 4.0, 4) * 1.25 + 0.46;
    // Ridged noise gives thin bright threads between dark cells.
    float threads = 1.0 - abs(noise(q * 10.5 + vec3(0.0, 0.0, t * 0.055))) * 2.3;
    threads = max(threads, 0.0);
    float cells = noise(q * 23.0 + warp * 2.0 + vec3(t * 0.08, 0.0, 0.0));
    float fine = 0.0;
    #if SUN_DETAIL > 3
    fine = noise(p * 54.0 + warp * 5.0 - vec3(0.0, t * 0.14, 0.0));
    #endif
    float active_ = smoothstep(0.55, 0.86, regions);
    float heat = 0.10 + regions * 0.46 + threads * threads * 0.21 + cells * 0.24 + fine * 0.17 + active_ * 0.30;
    // Dark, narrow filaments.
    float filament = smoothstep(0.045, 0.0, abs(noise(q * 2.7 + 11.0))) * smoothstep(0.52, 0.30, regions);
    heat -= filament * 0.30;

    vec3 view = normalize(cameraPosition - vWorld);
    float mu = clamp(dot(normalize(vNormal), view), 0.0, 1.0);
    vec3 colour = plasma(heat) * mix(0.26, 1.0, pow(mu, 0.70));
    colour += vec3(1.0, 0.30, 0.05) * pow(1.0 - mu, 4.0) * 0.85;
    gl_FragColor = vec4(colour * (0.86 + heat * heat * 1.55) * uPower, 1.0);
}`;

const coronaVertex = /* glsl */`
varying vec3 vWorld;
void main() {
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const coronaFragment = /* glsl */`
uniform float uTime;
uniform float uPower;
uniform float uRadius;
varying vec3 vWorld;
${NOISE}
${LIMB}
void main() {
    vec3 nearest;
    float d = limbDistance(vWorld, vec3(0.0), uRadius, nearest);
    if (d < 0.96) discard;
    float h = d - 1.0;
    float t = uTime;
    float reach = clamp(1.0 - (d - 1.0) / 2.6, 0.0, 1.0);

    // Broad glow, tightest at the limb.
    float glow = exp(-h * 9.0) * 0.62 + exp(-h * 2.6) * 0.17 + pow(reach, 3.0) * 0.030;

    // Streamers: noise stretched outward along each direction.
    float streams = fbm(nearest * 3.1 + vec3(0.0, 0.0, h * 0.5 - t * 0.020), 3) * 1.5 + 0.55;
    float rays = noise(nearest * 11.0 + vec3(h * 0.9 - t * 0.035)) * 0.5 + 0.5;
    glow *= mix(0.55, 1.55, clamp(streams, 0.0, 1.0)) * mix(0.82, 1.18, rays);

    // Short flames that lick just above the surface.
    float lick = noise(nearest * 15.0 + vec3(0.0, h * 9.0 - t * 0.16, 0.0)) + 0.5 * noise(nearest * 31.0 + vec3(h * 15.0 - t * 0.24));
    float flames = smoothstep(0.02, 0.62, lick + 0.22) * exp(-max(h, 0.0) * 26.0);

    vec3 colour = mix(vec3(1.0, 0.23, 0.035), vec3(1.0, 0.58, 0.22), exp(-h * 7.0)) * glow;
    colour += vec3(1.0, 0.34, 0.07) * flames * 1.05;
    colour *= smoothstep(-0.04, 0.0, h) * reach;
    gl_FragColor = vec4(colour * uPower, 1.0);
}`;

/* A ribbon that always turns its broad side to the camera. */
const arcVertex = /* glsl */`
attribute vec3 heading;
attribute vec2 place;  // along the loop, across it
uniform float uWidth;
varying vec2 vPlace;
void main() {
    vPlace = place;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vec3 along = normalize(mat3(modelMatrix) * heading);
    vec3 across = cross(along, normalize(cameraPosition - world.xyz));
    across /= max(length(across), 0.12);
    world.xyz += across * place.y * uWidth * mix(0.55, 1.0, sin(place.x * 3.14159));
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const arcFragment = /* glsl */`
uniform float uTime;
uniform float uLife;
uniform float uSeed;
uniform float uPower;
varying vec2 vPlace;
${NOISE}
void main() {
    float x = vPlace.x;
    // Fine strands wander across the ribbon, thickest where plasma gathers.
    float y = vPlace.y + noise(vec3(x * 3.2, uSeed, uTime * 0.03)) * 0.55;
    float strands = 0.0;
    for (int i = 0; i < 4; i++) {
        float f = float(i);
        float centre = (f - 1.5) * 0.30 + noise(vec3(x * 5.0 + f * 3.1, uSeed + f, uTime * 0.05)) * 0.38;
        strands += exp(-pow((y - centre) * (9.0 + f * 2.0), 2.0)) * (0.55 + 0.45 * noise(vec3(x * 8.0 - uTime * 0.25, f * 5.0, uSeed)));
    }
    float haze = exp(-y * y * 5.0) * 0.16;
    float gather = smoothstep(-0.35, 0.55, noise(vec3(x * 4.0 - uTime * 0.12, uSeed + 9.0, 1.0)));
    float edge = smoothstep(1.0, 0.55, abs(vPlace.y));
    float feet = smoothstep(0.0, 0.07, x) * smoothstep(1.0, 0.93, x);
    float a = (max(strands, 0.0) * 0.62 + haze) * mix(0.18, 1.0, gather) * edge * feet * uLife;
    gl_FragColor = vec4(vec3(1.0, 0.25, 0.055) * a * 1.15 * uPower, 1.0);
}`;

/* A magnetic loop: both feet on the surface, its crown lifted above it. */
function loopGeometry(spread, height, lean) {
    const points = [];
    for (let i = 0; i <= 12; i += 1) {
        const f = i / 12;
        const across = (f - 0.5) * spread;
        const lift = Math.sin(f * Math.PI) ** 0.72;
        const radius = SUN_RADIUS * (0.985 + height * lift);
        points.push(new Vector3(
            Math.sin(across) * radius,
            Math.cos(across) * radius * Math.cos(lean * lift),
            Math.sin(lean * lift) * radius
        ));
    }
    const curve = new CatmullRomCurve3(points);
    const steps = 56;
    const position = new Float32Array((steps + 1) * 6);
    const heading = new Float32Array((steps + 1) * 6);
    const place = new Float32Array((steps + 1) * 4);
    const index = [];
    const at = new Vector3(), along = new Vector3();
    for (let i = 0; i <= steps; i += 1) {
        curve.getPoint(i / steps, at);
        curve.getTangent(i / steps, along);
        for (const side of [0, 1]) {
            position.set([at.x, at.y, at.z], (i * 2 + side) * 3);
            heading.set([along.x, along.y, along.z], (i * 2 + side) * 3);
            place.set([i / steps, side * 2 - 1], (i * 2 + side) * 2);
        }
        if (i < steps) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(position, 3));
    geometry.setAttribute('heading', new BufferAttribute(heading, 3));
    geometry.setAttribute('place', new BufferAttribute(place, 2));
    geometry.setIndex(index);
    return geometry;
}

export function createSun(settings) {
    const group = new Group();
    const time = { value: 0 };
    const power = { value: 1 };

    const surface = new Mesh(new SphereGeometry(SUN_RADIUS, 96, 64), new ShaderMaterial({
        vertexShader: surfaceVertex,
        fragmentShader: surfaceFragment,
        uniforms: { uTime: time, uPower: power },
        defines: { SUN_DETAIL: settings.sun }
    }));

    const corona = new Mesh(new SphereGeometry(SUN_RADIUS * 3.4, 48, 32), new ShaderMaterial({
        vertexShader: coronaVertex,
        fragmentShader: coronaFragment,
        uniforms: { uTime: time, uPower: power, uRadius: { value: SUN_RADIUS } },
        side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending
    }));
    corona.renderOrder = 1;

    const loops = new Group();
    const shapes = [loopGeometry(0.34, 0.15, 0.10), loopGeometry(0.20, 0.09, -0.18), loopGeometry(0.50, 0.22, 0.22)];
    const widths = [0.052, 0.034, 0.066];
    const arcs = [];
    const count = settings.sun > 3 ? 9 : 6;
    for (let i = 0; i < count; i += 1) {
        const material = new ShaderMaterial({
            vertexShader: arcVertex,
            fragmentShader: arcFragment,
            uniforms: { uTime: time, uPower: power, uLife: { value: 0 }, uSeed: { value: i * 7.31 }, uWidth: { value: SUN_RADIUS * widths[i % widths.length] } },
            side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending
        });
        const mesh = new Mesh(shapes[i % shapes.length], material);
        mesh.renderOrder = 2;
        arcs.push({ mesh, life: material.uniforms.uLife, offset: i / count, span: 26 + (i * 5) % 17, place: -1 });
        loops.add(mesh);
    }

    group.add(surface, corona, loops);

    // Deterministic pseudo-random placement, so a loop keeps its spot for its whole life.
    const random = (n) => { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); };

    return {
        group,
        power,
        update(t) {
            time.value = t;
            surface.rotation.y = t * 0.011;
            for (const [index, arc] of arcs.entries()) {
                const phase = t / arc.span + arc.offset;
                const turn = Math.floor(phase);
                const f = phase - turn;
                if (arc.place !== turn) {
                    arc.place = turn;
                    const seed = index * 17 + turn * 3.7;
                    arc.mesh.rotation.set((random(seed) - 0.5) * 2.2, random(seed + 1) * 6.283, random(seed + 2) * 6.283, 'YXZ');
                }
                // Rise, hold, fade.
                arc.life.value = Math.min(1, f * 5) * Math.min(1, (1 - f) * 3.2);
                const grow = 0.9 + 0.1 * Math.min(1, f * 4);
                arc.mesh.scale.setScalar(grow + f * 0.03);
            }
        },
        dispose() {
            surface.geometry.dispose(); surface.material.dispose();
            corona.geometry.dispose(); corona.material.dispose();
            shapes.forEach((shape) => shape.dispose());
            arcs.forEach((arc) => arc.mesh.material.dispose());
        }
    };
}
