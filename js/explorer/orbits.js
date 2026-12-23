/* Orbital positions and the fine paths that show them. */
import {
    AdditiveBlending, BufferAttribute, BufferGeometry, Color, DoubleSide, Group, Mesh, ShaderMaterial, Vector2
} from '../../assets/vendor/three-0.188.0.js';
import { CALM, calmUniforms } from './calm.js';
import { PLANETS, RAD, TAU } from './config.js';

/* Circular orbit, counter-clockwise seen from above, tilted about its line of nodes. */
export function orbitPosition(out, radius, inclination, node, degrees) {
    const angle = (degrees - node) * RAD;
    const tilt = inclination * RAD;
    const turn = node * RAD;
    const x = Math.cos(angle) * radius;
    const flat = -Math.sin(angle) * radius;
    const y = -flat * Math.sin(tilt);
    const z = flat * Math.cos(tilt);
    return out.set(x * Math.cos(turn) + z * Math.sin(turn), y, -x * Math.sin(turn) + z * Math.cos(turn));
}

const vertex = /* glsl */`
attribute float along;
attribute float side;
uniform float uRadius;
uniform float uTilt;
uniform float uNode;
uniform float uWidth;
uniform vec2 uResolution;
varying float vAlong;
varying float vSide;
varying float vDepth;
varying float vClear;
${CALM}
vec4 at(float f) {
    float a = f * ${TAU.toFixed(6)};
    float x = cos(a) * uRadius, flat_ = -sin(a) * uRadius;
    float y = -flat_ * sin(uTilt), z = flat_ * cos(uTilt);
    vec3 p = vec3(x * cos(uNode) + z * sin(uNode), y, -x * sin(uNode) + z * cos(uNode));
    return projectionMatrix * viewMatrix * vec4(p, 1.0);
}
void main() {
    vec4 here = at(along), next = at(along + 0.0015);
    vec2 heading = (next.xy / next.w - here.xy / here.w) * uResolution;
    vec2 normal = length(heading) > 1e-6 ? normalize(vec2(-heading.y, heading.x)) : vec2(0.0);
    // Widen by a pixel so the soft edge has room.
    here.xy += normal * side * (uWidth + 1.0) / uResolution * here.w;
    vAlong = along;
    vSide = side;
    vDepth = here.w;
    vClear = 1.0 - 0.9 * calm(here);
    gl_Position = here;
}`;

const fragment = /* glsl */`
uniform vec3 uColor;
uniform float uPhase;
uniform float uWidth;
uniform float uGlow;
uniform float uOpacity;
uniform float uRadius;
uniform float uClear;
varying float vAlong;
varying float vSide;
varying float vDepth;
varying float vClear;
void main() {
    float across = abs(vSide) * (uWidth + 1.0);
    float line = 1.0 - smoothstep(uWidth - 0.5, uWidth + 0.7, across);
    float behind = fract(uPhase - vAlong);
    float trail = exp(-behind * 5.5);
    vec3 colour = mix(vec3(0.20, 0.27, 0.48), uColor, clamp(trail * 1.1 + uGlow * 0.8, 0.0, 1.0));
    float strength = 0.17 + trail * 0.55 + uGlow * 0.42;
    strength *= smoothstep(4.0, 17.0, vDepth) * vClear;
    // Leave a gap around the planet, so its own path never crosses its face.
    float apart = min(behind, 1.0 - behind) * 6.283185 * uRadius;
    strength *= smoothstep(uClear * 1.15, uClear * 2.4, apart);
    gl_FragColor = vec4(colour * line * strength * uOpacity, 1.0);
}`;

const SEGMENTS = 288;

export function createOrbits() {
    const group = new Group();
    const along = new Float32Array((SEGMENTS + 1) * 2);
    const side = new Float32Array((SEGMENTS + 1) * 2);
    const index = [];
    for (let i = 0; i <= SEGMENTS; i += 1) {
        along[i * 2] = along[i * 2 + 1] = i / SEGMENTS;
        side[i * 2] = -1;
        side[i * 2 + 1] = 1;
        if (i < SEGMENTS) index.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(new Float32Array((SEGMENTS + 1) * 6), 3));
    geometry.setAttribute('along', new BufferAttribute(along, 1));
    geometry.setAttribute('side', new BufferAttribute(side, 1));
    geometry.setIndex(index);

    const resolution = { value: new Vector2(1, 1) };
    const width = { value: 1 };
    const opacity = { value: 1 };
    const paths = {};
    for (const [id, data] of Object.entries(PLANETS)) {
        const material = new ShaderMaterial({
            vertexShader: vertex,
            fragmentShader: fragment,
            uniforms: {
                uRadius: { value: data.orbit },
                uTilt: { value: data.inclination * RAD },
                uNode: { value: data.node * RAD },
                uColor: { value: new Color(data.accent) },
                uPhase: { value: 0 },
                uGlow: { value: 0 },
                uClear: { value: data.radius },
                uOpacity: opacity, uWidth: width, uResolution: resolution, ...calmUniforms
            },
            side: DoubleSide, transparent: true, depthWrite: false, blending: AdditiveBlending
        });
        const mesh = new Mesh(geometry, material);
        mesh.frustumCulled = false;
        group.add(mesh);
        paths[id] = { material, glow: 0 };
    }

    return {
        group,
        opacity,
        update(orbit, dt, highlighted) {
            for (const [id, path] of Object.entries(paths)) {
                const data = PLANETS[id];
                const phase = (data.start - data.node) / 360 + orbit / data.period;
                path.material.uniforms.uPhase.value = phase - Math.floor(phase);
                path.glow += ((id === highlighted ? 1 : 0) - path.glow) * (1 - Math.exp(-dt * 7));
                path.material.uniforms.uGlow.value = path.glow;
            }
        },
        resize(w, h, ratio) {
            resolution.value.set(w, h);
            width.value = Math.max(0.8, 0.62 * ratio);
        },
        dispose() {
            geometry.dispose();
            Object.values(paths).forEach((path) => path.material.dispose());
        }
    };
}
