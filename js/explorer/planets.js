/* Planets, their atmospheres and moons. The Sun sits at the origin and is the only light. */
import {
    AdditiveBlending, BackSide, Color, Group, Mesh, ShaderMaterial, SphereGeometry, Vector3, Vector4
} from '../../assets/vendor/three-0.188.0.js';
import { calmAt } from './calm.js';
import { LIMB } from './glsl.js';
import { DISTANT, MOONS, PLANETS, RAD, TAU } from './config.js';
import { orbitPosition } from './orbits.js';

const vertex = /* glsl */`
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vWorld;
void main() {
    vUv = uv;
    vNormal = normalize(mat3(modelMatrix) * normal);
    vEast = mat3(modelMatrix) * normalize(vec3(normal.z, 0.0, -normal.x) + vec3(1e-5, 0.0, 0.0));
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

/*
 * One program per KIND. Shared: relief from the map's brightness, a soft day/night
 * edge, faint sky light on the night side and a coloured rim where air is thick.
 */
const fragment = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uTime;
uniform float uBump;
uniform float uLight;
uniform float uWrap;
uniform float uNight;
uniform vec3 uRim;
uniform float uRimPower;
uniform float uQuiet;
varying vec2 vUv;
varying vec3 vNormal;
varying vec3 vEast;
varying vec3 vWorld;

#ifdef KIND_EARTH
uniform sampler2D uClouds;
uniform sampler2D uLights;
#endif
#ifdef KIND_JUPITER
uniform vec4 uMoons[4];
#endif
#ifdef KIND_MOON
uniform vec2 uStrip;
uniform float uGlow;
#endif

float square(float x) { return x * x; }
float height(vec2 uv) { return dot(texture2D(uMap, uv).rgb, vec3(0.35, 0.45, 0.20)); }

void main() {
    vec3 n = normalize(vNormal);
    vec3 view = normalize(cameraPosition - vWorld);
    vec3 sun = normalize(-vWorld);
    float mu = clamp(dot(n, view), 0.0, 1.0);
    float facing = dot(n, sun);
    float cosLat = max(0.16, cos((vUv.y - 0.5) * 3.14159265));

    vec2 uv = vUv;
    vec3 colour;

    #if defined(KIND_JUPITER)
        // Bands drift at their own speeds. Two overlapping cycles hide the reset.
        float lat = vUv.y * 180.0 - 90.0;
        float wind = 0.9 * exp(-square(lat / 7.0)) - 0.38 * exp(-square((abs(lat) - 17.0) / 4.5)) + 0.30 * exp(-square((abs(lat) - 27.0) / 5.0));
        float cycle = uTime / 34.0;
        float a = fract(cycle), b = fract(cycle + 0.5);
        vec3 bandA = texture2D(uMap, uv + vec2((a - 0.5) * wind * 0.020, 0.0)).rgb;
        vec3 bandB = texture2D(uMap, uv + vec2((b - 0.5) * wind * 0.020, 0.0)).rgb;
        colour = mix(bandA, bandB, abs(a - 0.5) * 2.0);
    #elif defined(KIND_VENUS)
        vec3 upper = texture2D(uMap, uv + vec2(uTime * 0.0011, 0.0)).rgb;
        vec3 lower = texture2D(uMap, vec2(uv.x * 1.0 + 0.37 - uTime * 0.0006, uv.y)).rgb;
        colour = mix(upper, lower, 0.42);
    #elif defined(KIND_MOON)
        uv.y = uStrip.x + clamp(vUv.y, 0.012, 0.988) * uStrip.y;
        colour = texture2D(uMap, uv).rgb;
    #else
        colour = texture2D(uMap, uv).rgb;
    #endif

    vec3 relief = n;
    #if defined(KIND_ROCK) || defined(KIND_EARTH)
        vec3 east = normalize(vEast);
        vec3 north = cross(n, east);
        vec2 e = uTexel * 1.25;
        float du = height(uv + vec2(e.x, 0.0)) - height(uv - vec2(e.x, 0.0));
        float dv = height(uv + vec2(0.0, e.y)) - height(uv - vec2(0.0, e.y));
        relief = normalize(n - uBump * (du / cosLat * east + dv * north));
    #endif

    float lit = dot(relief, sun);
    // Relief must not light ground the Sun cannot reach.
    float edge = smoothstep(-uWrap - 0.02, uWrap + 0.10, facing);
    float day = pow(clamp((lit + uWrap) / (1.0 + uWrap), 0.0, 1.0), 0.86) * edge;

    #if defined(KIND_EARTH)
        float water = smoothstep(0.004, 0.05, colour.b - colour.r * 1.15) * smoothstep(0.42, 0.20, colour.r);
        day = mix(day, pow(clamp((facing + uWrap) / (1.0 + uWrap), 0.0, 1.0), 0.86) * edge, water);
        vec2 drift = vec2(uTime * 0.00042, 0.0);
        float cloud = smoothstep(0.10, 0.96, texture2D(uClouds, uv + drift).r);
        vec2 toSun = vec2(dot(sun, east) / cosLat, dot(sun, north) * 2.0) * 0.0032;
        float shade = texture2D(uClouds, uv + drift + toSun).r;
        vec3 ground = colour * 1.22 * (1.0 - 0.55 * shade * edge);
        vec3 halfway = normalize(sun + view);
        float glint = pow(max(dot(n, halfway), 0.0), 90.0) * 1.25 + pow(max(dot(n, halfway), 0.0), 14.0) * 0.10;
        vec3 sunlight = mix(vec3(1.0, 0.50, 0.24), vec3(1.0), smoothstep(0.0, 0.34, facing));
        vec3 lightOnGround = ground * day * sunlight;
        lightOnGround += sunlight * vec3(1.0, 0.86, 0.68) * glint * water * (1.0 - cloud) * edge;
        vec3 lightOnCloud = vec3(0.96, 0.98, 1.0) * sunlight * pow(clamp((facing + 0.06) / 1.06, 0.0, 1.0), 0.80) * smoothstep(-0.10, 0.12, facing);
        vec3 result = mix(lightOnGround, lightOnCloud, cloud * 0.90) * uLight;
        // City lights show through thin cloud after dusk.
        float night = smoothstep(0.06, -0.16, facing);
        float city = texture2D(uLights, uv).r;
        result += vec3(1.0, 0.66, 0.31) * city * city * night * (1.0 - cloud * 0.72) * 2.1;
        result += (colour * 0.35 + cloud * 0.10) * vec3(0.024, 0.036, 0.070) * night;
    #else
        #if defined(KIND_JUPITER)
            for (int i = 0; i < 4; i++) {
                vec3 toMoon = uMoons[i].xyz - vWorld;
                float along = dot(toMoon, sun);
                float miss = length(toMoon - sun * along);
                day *= 1.0 - 0.92 * smoothstep(uMoons[i].w * 1.12, uMoons[i].w * 0.72, miss) * step(0.0, along);
            }
        #endif
        #if defined(KIND_VENUS) || defined(KIND_JUPITER)
            // Thick air darkens toward the limb.
            day *= mix(0.62, 1.0, pow(mu, 0.45));
        #endif
        vec3 result = colour * day * uLight;
        result += colour * vec3(0.012, 0.017, 0.034) * uNight;
        #if defined(KIND_MOON)
            result += (colour * 0.55 + vec3(1.0, 0.82, 0.62) * pow(1.0 - mu, 2.0) * 1.6) * uGlow;
        #endif
    #endif

    // Air glowing along the sunlit rim, plus a whisper of blue so dark limbs separate from space.
    float rim = pow(1.0 - mu, 3.2);
    result += uRim * rim * uRimPower * smoothstep(-0.28, 0.55, facing);
    result += vec3(0.030, 0.052, 0.120) * pow(1.0 - mu, 4.0) * 0.55;
    gl_FragColor = vec4(result * uQuiet, 1.0);
}`;

const haloVertex = /* glsl */`
varying vec3 vWorld;
varying vec3 vCentre;
void main() {
    vCentre = (modelMatrix * vec4(0.0, 0.0, 0.0, 1.0)).xyz;
    vec4 world = modelMatrix * vec4(position, 1.0);
    vWorld = world.xyz;
    gl_Position = projectionMatrix * viewMatrix * world;
}`;

const haloFragment = /* glsl */`
uniform vec3 uColor;
uniform float uRadius;
uniform float uSize;
uniform float uStrength;
varying vec3 vWorld;
varying vec3 vCentre;
${LIMB}
void main() {
    vec3 nearest;
    float d = limbDistance(vWorld, vCentre, uRadius, nearest);
    float h = max(d - 1.0, 0.0);
    vec3 sun = normalize(-vCentre);
    float lit = smoothstep(-0.42, 0.62, dot(nearest, sun));
    // Backlit air scatters forward and brightens.
    float back = pow(max(dot(normalize(vCentre - cameraPosition), sun), 0.0), 3.0);
    float air = exp(-h / uSize * 2.6) * (lit + back * 0.8);
    air *= smoothstep(uSize * 3.4, uSize * 0.6, h);
    gl_FragColor = vec4(uColor * air * uStrength, 1.0);
}`;

const KINDS = { rock: 'KIND_ROCK', earth: 'KIND_EARTH', venus: 'KIND_VENUS', jupiter: 'KIND_JUPITER', moon: 'KIND_MOON' };

export function createPlanets(textures) {
    const group = new Group();
    const sphere = new SphereGeometry(1, 128, 72);
    const smallSphere = new SphereGeometry(1, 40, 24);
    const time = { value: 0 };
    const bodies = {};
    const materials = [];

    const makeMaterial = (kind, map, options) => {
        const material = new ShaderMaterial({
            vertexShader: vertex,
            fragmentShader: fragment,
            defines: { [KINDS[kind]]: 1 },
            uniforms: {
                uMap: { value: map },
                uTexel: { value: { x: 1 / 1024, y: 1 / 512 } },
                uTime: time,
                uBump: { value: options.bump || 0 },
                uLight: { value: options.light },
                uWrap: { value: options.wrap ?? 0.03 },
                uNight: { value: options.night || 1 },
                uRim: { value: new Color(options.rim || '#000000') },
                uRimPower: { value: options.rimPower || 0 },
                uQuiet: { value: 1 }
            }
        });
        materials.push(material);
        return material;
    };

    const makeHalo = (parent, radius, halo) => {
        const material = new ShaderMaterial({
            vertexShader: haloVertex,
            fragmentShader: haloFragment,
            uniforms: {
                uColor: { value: new Color(halo.color) },
                uRadius: { value: radius },
                uSize: { value: halo.size },
                uStrength: { value: halo.strength }
            },
            side: BackSide, transparent: true, depthWrite: false, blending: AdditiveBlending
        });
        const mesh = new Mesh(sphere, material);
        mesh.scale.setScalar(radius * (1 + halo.size * 3.6));
        mesh.renderOrder = 3;
        parent.add(mesh);
        materials.push(material);
        return material.uniforms;
    };

    for (const [id, data] of Object.entries(PLANETS)) {
        const anchor = new Group();
        const material = makeMaterial(data.kind, textures.get(data.texture), {
            bump: data.bump, light: data.light, wrap: data.wrap, night: data.night,
            rim: data.halo?.color, rimPower: data.halo ? data.halo.strength * 0.62 : 0
        });
        if (data.kind === 'earth') {
            material.uniforms.uClouds = { value: textures.get('earth-clouds') };
            material.uniforms.uLights = { value: textures.get('earth-lights') };
        }
        if (data.kind === 'jupiter') material.uniforms.uMoons = { value: [0, 1, 2, 3].map(() => new Vector4()) };
        const mesh = new Mesh(sphere, material);
        mesh.scale.setScalar(data.radius);
        // Lean the axis, then spin about it.
        const axis = new Group();
        axis.rotation.z = -data.tilt * RAD;
        axis.add(mesh);
        anchor.add(axis);
        const halo = data.halo ? makeHalo(anchor, data.radius, data.halo) : null;
        group.add(anchor);
        bodies[id] = { id, data, anchor, axis, mesh, material, halo, position: anchor.position, radius: data.radius, size: 1, spin: 0, spinSpeed: TAU / data.day, push: 0, owed: 0 };
    }

    const strips = 4;
    for (const [id, data] of Object.entries(MOONS)) {
        const parent = bodies[data.parent];
        const own = id === 'moon';
        const material = makeMaterial(own ? 'rock' : 'moon', textures.get(own ? 'moon' : 'galilean'), { bump: own ? 1.6 : 0, light: data.light, wrap: 0.02 });
        if (!own) {
            material.uniforms.uStrip = { value: { x: 1 - (data.row + 1) / strips, y: 1 / strips } };
            material.uniforms.uGlow = { value: 0 };
        }
        const mesh = new Mesh(smallSphere, material);
        const radius = data.radius * parent.radius;
        mesh.scale.setScalar(radius);
        group.add(mesh);
        bodies[id] = { id, data, mesh, material, position: mesh.position, radius, parent, size: 1, isMoon: true };
    }

    const local = new Vector3();
    const jupiterMoons = ['io', 'europa', 'ganymede', 'callisto'].map((id) => bodies[id]);
    let pointed = null;

    return {
        group,
        bodies,
        /*
         * `orbit` is the clock for orbits, `t` for surfaces; hovering slows only the first.
         * `presence(id)` says how fully each planet is shown, from 0 (distant) to 1.
         */
        update(orbit, t, dt, presence, instant, camera) {
            time.value = t;
            const settle = instant ? 1 : 1 - Math.exp(-dt * 2.6);
            for (const body of Object.values(bodies)) {
                if (body.isMoon) continue;
                const goal = DISTANT + (1 - DISTANT) * presence(body.id);
                body.size += (goal - body.size) * settle;
                body.anchor.scale.setScalar(body.size);
                if (body.halo) {
                    body.halo.uRadius.value = body.radius * body.size;
                    // Scenery keeps only a trace of air, so a planet crossing the Sun stays a clean dark disc.
                    body.halo.uStrength.value = body.data.halo.strength * Math.min(1, Math.max(0.08, (body.size - DISTANT) / (1 - DISTANT)));
                }
            }
            for (const moon of jupiterMoons) {
                const glow = moon.material.uniforms.uGlow;
                glow.value += ((moon.id === pointed ? 1 : 0) - glow.value) * (instant ? 1 : 1 - Math.exp(-Math.max(dt, 0.016) * 9));
            }
            for (const body of Object.values(bodies)) {
                if (body.isMoon) {
                    const { data, parent } = body;
                    body.size = parent.size;
                    orbitPosition(local, data.orbit * parent.radius * body.size, data.inclination, 0, data.start + (t / data.period) * 360);
                    body.position.copy(parent.position).add(local);
                    // A moon that swings close to the camera shrinks, so it never fills the screen.
                    const room = Math.min(1, Math.max(0, (body.position.distanceTo(camera.position) / parent.radius - 0.8) / 1.3));
                    body.mesh.scale.setScalar(body.radius * body.size * room * (1 + (body.material.uniforms.uGlow?.value || 0) * 0.7));
                    // Large moons keep one face toward their planet.
                    body.mesh.rotation.y = Math.atan2(-local.z, local.x) + Math.PI;
                } else {
                    orbitPosition(body.position, body.data.orbit, body.data.inclination, body.data.node, body.data.start + (orbit / body.data.period) * 360);
                    body.spin += (body.spinSpeed + body.push) * dt;
                    body.push *= Math.exp(-dt * 1.6);
                    // Extra rotation still owed so the right side faces the camera on arrival.
                    const turn = body.owed * (instant ? 1 : 1 - Math.exp(-dt * 2));
                    body.owed -= turn;
                    body.spin += turn;
                    body.mesh.rotation.y = body.spin;
                }
            }
            // Moons and far-off planets dim while they pass behind words. The planet being visited never does.
            for (const { isMoon, material, position, size } of Object.values(bodies)) {
                const { uGlow, uQuiet } = material.uniforms;
                const importance = isMoon ? (uGlow?.value || 0) * 0.5 : (size - DISTANT) / (1 - DISTANT);
                uQuiet.value = 1 - 0.8 * calmAt(position, camera) * (1 - importance);
            }
            const shadow = bodies.jupiter.material.uniforms.uMoons.value;
            jupiterMoons.forEach((moon, i) => shadow[i].set(moon.position.x, moon.position.y, moon.position.z, moon.radius * moon.size));
        },
        /* Light up one of Jupiter's moons, or none. */
        point(id) { pointed = id; },
        setMap(id, name, texture) {
            const { uniforms } = bodies[id].material;
            uniforms[name].value = texture;
            if (name === 'uMap' && texture.image) uniforms.uTexel.value = { x: 1 / texture.image.width, y: 1 / texture.image.height };
        },
        dispose() {
            sphere.dispose();
            smallSphere.dispose();
            materials.forEach((material) => material.dispose());
        }
    };
}
