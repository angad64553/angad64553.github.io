/*
 * Builds the solar system and draws it.
 *
 * Nothing here knows about the page: `index.js` connects this to scrolling,
 * buttons and labels.
 */
import {
    ImageBitmapLoader, LinearMipmapLinearFilter, LinearSRGBColorSpace, NoColorSpace, NoToneMapping, PerspectiveCamera,
    RepeatWrapping, Scene, SRGBColorSpace, Texture, Vector3, WebGLRenderer
} from '../../assets/vendor/three-0.188.0.js';
import { createBelt } from './belt.js';
import { CameraRig } from './camera.js';
import { BELT, PLANETS, RAD, STATIONS, SUN_RADIUS, TAU } from './config.js';
import { createOrbits } from './orbits.js';
import { createPlanets } from './planets.js';
import { createPost } from './post.js';
import { Quality } from './quality.js';
import { createSky } from './sky.js';
import { createSun } from './sun.js';

const TEXTURES = new URL('../../assets/planets/', import.meta.url);
const DATA_MAPS = new Set(['earth-clouds', 'earth-lights']);
/* Maps that have no 2048-pixel version. */
const LARGEST = { 'earth-lights': 1024 };

/* Small seeded generator, so the sky and belt look the same on every visit. */
function seeded(seed) {
    let a = seed;
    return () => {
        a = (a + 0x6D2B79F5) | 0;
        let t = Math.imul(a ^ (a >>> 15), 1 | a);
        t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

export async function createScene({ canvas, tier, still, onProgress }) {
    const renderer = new WebGLRenderer({ canvas, antialias: false, alpha: false, depth: false, stencil: false, powerPreference: 'high-performance' });
    renderer.toneMapping = NoToneMapping;
    renderer.outputColorSpace = LinearSRGBColorSpace;
    renderer.autoClear = true;
    renderer.debug.checkShaderErrors = new URLSearchParams(location.search).has('debug');
    const anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());

    const view = { width: 1, height: 1, ratio: 1 };
    const quality = new Quality(tier, () => applySize());
    const { settings } = quality;

    const loader = new ImageBitmapLoader();
    loader.setOptions({ imageOrientation: 'flipY', premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    /* One dropped request should not cost the visitor the whole scene, so try again before giving up. */
    const fetchBitmap = async (url, attempts = 3) => {
        for (let attempt = 1; ; attempt += 1) {
            try { return await loader.loadAsync(url); } catch (error) {
                if (attempt === attempts) throw error;
                await new Promise((resolve) => { setTimeout(resolve, 350 * attempt); });
            }
        }
    };
    const load = async (name, size) => {
        const width = Math.min(size, LARGEST[name] || 2048);
        const bitmap = await fetchBitmap(new URL(`${name}-${width}.webp`, TEXTURES).href);
        const texture = new Texture(bitmap);
        texture.flipY = false;
        texture.colorSpace = DATA_MAPS.has(name) ? NoColorSpace : SRGBColorSpace;
        texture.wrapS = RepeatWrapping;
        texture.minFilter = LinearMipmapLinearFilter;
        texture.anisotropy = anisotropy;
        texture.needsUpdate = true;
        return texture;
    };

    // Start with small maps. The large ones load when the camera heads for a planet.
    const names = ['mercury', 'venus', 'earth', 'earth-clouds', 'earth-lights', 'mars', 'jupiter', 'moon', 'galilean'];
    const textures = new Map();
    let loaded = 0;
    await Promise.all(names.map(async (name) => {
        const small = name === 'galilean' ? 256 : 512;
        const size = name === 'jupiter' ? settings.base : small;
        textures.set(name, await load(name, size));
        loaded += 1;
        onProgress?.(loaded / (names.length + 1));
    }));

    const random = seeded(64553);
    const scene = new Scene();
    const camera = new PerspectiveCamera(36, 1.6, 0.12, 400);
    const sky = createSky(renderer, settings, random);
    const sun = createSun(settings);
    const orbits = createOrbits();
    const planets = createPlanets(textures);
    const belt = createBelt(settings, random);
    const post = createPost(renderer, settings);
    scene.add(sky.group, sun.group, orbits.group, planets.group, belt.group);

    const rig = new CameraRig(camera, planets.bodies);
    rig.still = still;

    const clock = { orbit: 0, surface: 0, speed: 1, goal: 1 };
    let highlighted = null;
    let first = true;

    /* `frozen` stops the planets but still lets the camera move. */
    const update = (dt, frozen = false) => {
        const step = frozen ? 0 : dt;
        clock.speed += (clock.goal - clock.speed) * (1 - Math.exp(-dt * 5));
        clock.surface += step;
        clock.orbit += step * clock.speed;
        planets.update(clock.orbit, clock.surface, step, rig.presence, rig.still || first || frozen, camera);
        first = false;
        orbits.update(clock.orbit, dt, highlighted);
        sun.update(clock.surface);
        sky.update(clock.surface);
        rig.update(dt, clock.surface);
        belt.update(clock.surface, dt, rig.presence('belt'), rig.presence('jupiter'));
    };

    const applySize = () => {
        view.ratio = quality.pixelRatio(view.width, view.height);
        const w = Math.max(2, Math.round(view.width * view.ratio));
        const h = Math.max(2, Math.round(view.height * view.ratio));
        renderer.setPixelRatio(1);
        renderer.setSize(w, h, false);
        post.resize(w, h);
        orbits.resize(w, h, view.ratio);
        sky.resize(view.ratio);
    };

    const detailed = new Map();
    /* Fetch the close-up maps for one planet. Safe to call repeatedly. */
    const loadDetail = (id) => {
        if (!PLANETS[id] || detailed.has(id) || settings.detail <= 512) return detailed.get(id) || Promise.resolve();
        const jobs = [['uMap', PLANETS[id].texture]];
        if (id === 'earth') jobs.push(['uClouds', 'earth-clouds'], ['uLights', 'earth-lights']);
        const work = Promise.all(jobs.map(async ([uniform, name]) => {
            const texture = await load(name, settings.detail);
            // Upload before first use so the swap does not stall a frame mid-flight.
            renderer.initTexture(texture);
            planets.setMap(id, uniform, texture);
            const old = textures.get(name);
            textures.set(name, texture);
            old?.dispose();
        })).catch(() => { detailed.delete(id); });
        detailed.set(id, work);
        return work;
    };

    const point = new Vector3();
    const side = new Vector3();
    /* Where a body appears on the page: centre, radius and depth in CSS pixels. */
    const project = (id, out = {}) => {
        const body = id === 'sun' ? null : planets.bodies[id];
        const radius = body ? body.radius * body.size : SUN_RADIUS;
        if (body) point.copy(body.position); else point.set(0, 0, 0);
        const depth = point.distanceTo(camera.position);
        side.setFromMatrixColumn(camera.matrixWorld, 0).multiplyScalar(radius).add(point);
        point.project(camera);
        side.project(camera);
        out.x = (point.x * 0.5 + 0.5) * view.width;
        out.y = (0.5 - point.y * 0.5) * view.height;
        out.r = Math.hypot((side.x - point.x) * 0.5 * view.width, (side.y - point.y) * 0.5 * view.height);
        out.depth = depth;
        out.ahead = point.z < 1;
        return out;
    };

    /* Turn a planet so the chosen longitude faces the camera at its stop. */
    const face = (id) => {
        const body = planets.bodies[id];
        const wanted = STATIONS[id]?.face;
        if (!body || wanted === undefined) return;
        const pose = rig.station(id, rig.b, 0);
        point.copy(pose.position).sub(body.position);
        body.axis.updateMatrixWorld(true);
        side.copy(body.axis.worldToLocal(point.add(body.position)));
        const spin = Math.atan2(-side.z, side.x) - wanted * RAD;
        const turn = spin - body.spin;
        body.owed = turn - Math.round(turn / TAU) * TAU;
    };

    /* A point in the asteroid belt for its label, and a test for pointing at the belt itself. */
    const beltPoint = (degrees, out = {}) => {
        const angle = degrees * RAD;
        const r = (BELT.inner + BELT.outer) / 2;
        point.set(Math.cos(angle) * r, 0, -Math.sin(angle) * r);
        out.depth = point.distanceTo(camera.position);
        point.project(camera);
        out.x = (point.x * 0.5 + 0.5) * view.width;
        out.y = (0.5 - point.y * 0.5) * view.height;
        out.r = 4;
        out.ahead = point.z < 1;
        return out;
    };
    const overBelt = (x, y) => {
        side.set((x / view.width) * 2 - 1, 1 - (y / view.height) * 2, 0.5).unproject(camera).sub(camera.position);
        if (Math.abs(side.y) < 1e-4) return false;
        const t = -camera.position.y / side.y;
        if (t < 0) return false;
        const r = Math.hypot(camera.position.x + side.x * t, camera.position.z + side.z * t);
        return r > BELT.inner - 0.6 && r < BELT.outer + 0.6;
    };

    await renderer.compileAsync(scene, camera);
    onProgress?.(1);

    return {
        renderer, scene, camera, rig, quality, planets, belt, sun, post, clock, view, settings,
        update, project, beltPoint, overBelt, loadDetail, face,
        set highlight(id) { highlighted = id; },
        get highlight() { return highlighted; },
        resize(width, height, upright) { view.width = width; view.height = height; rig.resize(width, height, upright); applySize(); },
        render() { post.render(scene, camera); },
        dispose() {
            for (const part of [sky, sun, orbits, planets, belt, post]) part.dispose();
            textures.forEach((texture) => { texture.dispose(); texture.image?.close?.(); });
            renderer.dispose();
            if (!renderer.getContext().isContextLost()) renderer.forceContextLoss();
        }
    };
}
