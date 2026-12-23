/*
 * The asteroid belt: thousands of instances of two rock shapes. A detailed one is
 * kept for the few large rocks that drift close to the camera.
 *
 * When live GitHub data arrives, one rock lights up for each contribution.
 */
import {
    Group, IcosahedronGeometry, InstancedBufferAttribute, InstancedBufferGeometry, Mesh, ShaderMaterial, Vector3
} from '../../assets/vendor/three-0.188.0.js';
import { CALM, calmUniforms } from './calm.js';
import { NOISE } from './glsl.js';
import { BELT, TAU } from './config.js';

const vertex = /* glsl */`
attribute vec4 place;   // orbit radius, start angle, height, size
attribute vec4 spin;    // axis, speed
attribute vec2 trait;   // shade, order in which it lights up
uniform float uTime;
uniform float uLit;
uniform float uClear;   // rocks closer than this shrink away
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying float vShade;
varying float vLit;
${CALM}
vec3 turn(vec3 v, vec3 axis, float a) {
    return v * cos(a) + cross(axis, v) * sin(a) + axis * dot(axis, v) * (1.0 - cos(a));
}
void main() {
    float angle = place.y + uTime * 0.0135 * pow(27.0 / place.x, 1.5);
    vec3 centre = vec3(cos(angle) * place.x, place.z, -sin(angle) * place.x);
    vec3 stretch = vec3(1.0, 0.66 + trait.x * 0.3, 0.80);
    float roll = uTime * spin.w + trait.x * 40.0;
    float size = place.w * smoothstep(uClear * 0.45, uClear, distance(centre, cameraPosition));
    size *= 1.0 - calm(projectionMatrix * viewMatrix * vec4(centre, 1.0));
    vec3 world = centre + turn(position * stretch, spin.xyz, roll) * size;
    vNormal = turn(normal / stretch, spin.xyz, roll);
    vWorld = world;
    vLocal = position * 2.0 + trait.x * 30.0;
    vShade = trait.x;
    vLit = smoothstep(0.0, 6.0, uLit - trait.y);
    gl_Position = projectionMatrix * viewMatrix * vec4(world, 1.0);
}`;

const fragment = /* glsl */`
uniform float uTime;
varying vec3 vNormal;
varying vec3 vWorld;
varying vec3 vLocal;
varying float vShade;
varying float vLit;
${NOISE}
void main() {
    vec3 sun = normalize(-vWorld);
    vec3 view = normalize(cameraPosition - vWorld);
    // Pits and dust break up the surface at two scales.
    vec3 q = vLocal * 3.1;
    vec3 bumps = vec3(noise(q), noise(q + 9.0), noise(q - 7.0));
    #if ROCK_DETAIL > 1
    vec3 r = vLocal * 9.0;
    bumps += 0.55 * vec3(noise(r), noise(r + 9.0), noise(r - 7.0));
    #endif
    vec3 n = normalize(normalize(vNormal) + bumps * 0.62);
    float light = pow(clamp(dot(n, sun) * 1.02, 0.0, 1.0), 0.85);
    float grain = 0.72 + 0.5 * noise(vLocal * 6.0);
    vec3 rock = mix(vec3(0.090, 0.078, 0.072), vec3(0.265, 0.232, 0.200), vShade * vShade) * grain;
    vec3 colour = rock * light * 1.75 + rock * vec3(0.050, 0.066, 0.125);
    colour += vec3(0.03, 0.05, 0.11) * pow(1.0 - clamp(dot(n, view), 0.0, 1.0), 3.0) * 0.6;
    // Lit rocks glow from their cracks.
    float cracks = smoothstep(0.085, 0.0, abs(noise(vLocal * 1.35 + 3.0)));
    float pulse = 0.85 + 0.15 * sin(uTime * 0.9 + vShade * 40.0);
    colour += vec3(0.30, 0.66, 1.0) * vLit * pulse * (0.07 + cracks * 2.6);
    gl_FragColor = vec4(colour, 1.0);
}`;

/* Distance from the centre to the surface in a given direction: lumps, dents and a few craters. */
const CRATERS = [[0.6, 0.5, 0.62, 0.52], [-0.7, 0.25, 0.67, 0.42], [0.1, -0.85, 0.52, 0.46], [-0.3, 0.75, -0.6, 0.38], [0.85, -0.2, -0.48, 0.40]];
function surface(v) {
    let r = 1 + 0.17 * Math.sin(v.x * 2.6 + 1.7) * Math.cos(v.y * 2.3 - 0.6) + 0.11 * Math.sin(v.y * 4.1 + v.z * 3.3)
        + 0.055 * Math.cos(v.z * 7.7 - v.x * 5.9) + 0.030 * Math.sin(v.x * 13.0 + v.y * 11.0);
    for (const [x, y, z, size] of CRATERS) {
        const d = Math.hypot(v.x - x, v.y - y, v.z - z) / size;
        if (d < 1.25) r += d < 1 ? -0.13 * (1 - d * d) + 0.025 : 0.025 * (1.25 - d) * 4;
    }
    return r;
}

function rockGeometry(detail) {
    const geometry = new IcosahedronGeometry(1, detail);
    const { position, normal } = geometry.attributes;
    const v = new Vector3(), a = new Vector3(), b = new Vector3(), pa = new Vector3(), pb = new Vector3(), p = new Vector3();
    for (let i = 0; i < position.count; i += 1) {
        v.fromBufferAttribute(position, i).normalize();
        // Normals come from the surface itself, so shared corners shade smoothly.
        a.set(-v.z, 0.001, v.x).normalize();
        b.crossVectors(v, a);
        const step = 0.04;
        pa.copy(v).addScaledVector(a, step).normalize();
        pb.copy(v).addScaledVector(b, step).normalize();
        pa.multiplyScalar(surface(pa));
        pb.multiplyScalar(surface(pb));
        p.copy(v).multiplyScalar(surface(v));
        position.setXYZ(i, p.x, p.y, p.z);
        pa.sub(p);
        pb.sub(p).cross(pa).normalize();
        if (pb.dot(v) < 0) pb.negate();
        normal.setXYZ(i, pb.x, pb.y, pb.z);
    }
    return geometry;
}

export function createBelt(settings, random) {
    const count = settings.belt;
    const order = Array.from({ length: count }, (_, i) => i);
    for (let i = count - 1; i > 0; i -= 1) {
        const j = Math.floor(random() * (i + 1));
        [order[i], order[j]] = [order[j], order[i]];
    }
    const axis = new Vector3();
    const rocks = Array.from({ length: count }, (_, i) => {
        const middle = (random() + random() + random()) / 3;
        axis.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize();
        return {
            size: 0.012 + random() * 0.020 + random() ** 10 * 0.15,
            place: [BELT.inner + (BELT.outer - BELT.inner) * middle, random() * TAU, (random() + random() + random() - 1.5) * BELT.height],
            spin: [axis.x, axis.y, axis.z, 0.05 + random() * 0.32],
            trait: [random(), order[i]]
        };
    });

    const group = new Group();
    const shared = { uTime: { value: 0 }, uLit: { value: 0 }, uClear: { value: 2 }, ...calmUniforms };
    const parts = [];
    const add = (list, detail) => {
        const base = rockGeometry(detail);
        const geometry = new InstancedBufferGeometry();
        geometry.setAttribute('position', base.attributes.position);
        geometry.setAttribute('normal', base.attributes.normal);
        const fill = (name, size, read) => {
            const data = new Float32Array(list.length * size);
            list.forEach((rock, i) => data.set(read(rock), i * size));
            geometry.setAttribute(name, new InstancedBufferAttribute(data, size));
        };
        fill('place', 4, (rock) => [...rock.place, rock.size]);
        fill('spin', 4, (rock) => rock.spin);
        fill('trait', 2, (rock) => rock.trait);
        geometry.instanceCount = list.length;
        const mesh = new Mesh(geometry, new ShaderMaterial({ vertexShader: vertex, fragmentShader: fragment, uniforms: shared, defines: { ROCK_DETAIL: detail } }));
        mesh.frustumCulled = false;
        group.add(mesh);
        parts.push(mesh, base);
    };
    add(rocks.filter((rock) => rock.size < 0.05), 1);
    add(rocks.filter((rock) => rock.size >= 0.05), settings.rock);

    let target = 0;
    return {
        group,
        capacity: count,
        /* Light `n` rocks. Returns how many could be lit, so the page never overstates it. */
        light(n) {
            target = Math.min(count, Math.max(0, Math.round(n))) + (n > 0 ? 6 : 0);
            return Math.min(count, n);
        },
        /*
         * `near` is 1 while the camera visits the belt. Elsewhere, close rocks stay out of the view.
         * `beyond` is 1 at Jupiter, where rocks would otherwise cross its face like specks of dirt.
         */
        update(t, dt, near, beyond) {
            shared.uTime.value = t;
            shared.uClear.value = 2.1 + (1 - near) * 13 + beyond * 13;
            shared.uLit.value += (target - shared.uLit.value) * (1 - Math.exp(-dt * 0.9));
        },
        finish() { shared.uLit.value = target; },
        dispose() {
            for (const part of parts) {
                if (part.geometry) { part.geometry.dispose(); part.material.dispose(); } else part.dispose();
            }
        }
    };
}
