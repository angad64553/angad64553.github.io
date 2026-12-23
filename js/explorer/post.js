/* Renders the scene in high dynamic range, adds bloom, then maps it to the screen. */
import {
    AddEquation, BufferAttribute, BufferGeometry, Camera, CustomBlending, HalfFloatType, LinearFilter, Mesh, NoBlending,
    OneFactor, ShaderMaterial, Vector2, WebGLRenderTarget
} from '../../assets/vendor/three-0.188.0.js';

const vertex = /* glsl */`
varying vec2 vUv;
void main() { vUv = position.xy * 0.5 + 0.5; gl_Position = vec4(position.xy, 0.0, 1.0); }`;

/* Keeps only light above the threshold, and tames single hot pixels so they do not flicker. */
const extract = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
varying vec2 vUv;
vec3 tap(vec2 offset, inout float weight) {
    vec3 c = min(texture2D(uMap, vUv + offset * uTexel).rgb, vec3(12.0));
    float peak = max(c.r, max(c.g, c.b));
    float keep = max(peak - 0.82, 0.0) / max(peak, 1e-4);
    float w = 1.0 / (1.0 + peak);
    weight += w;
    return c * keep * w;
}
void main() {
    float w = 0.0;
    vec3 c = tap(vec2(-1.0, -1.0), w) + tap(vec2(1.0, -1.0), w) + tap(vec2(-1.0, 1.0), w) + tap(vec2(1.0, 1.0), w);
    gl_FragColor = vec4(c / w, 1.0);
}`;

/* Dual-filter blur: five taps on the way down, eight on the way up. */
const down = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
varying vec2 vUv;
void main() {
    vec3 c = texture2D(uMap, vUv).rgb * 4.0;
    c += texture2D(uMap, vUv + uTexel * vec2(-1.0, -1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, -1.0)).rgb;
    c += texture2D(uMap, vUv + uTexel * vec2(-1.0, 1.0)).rgb + texture2D(uMap, vUv + uTexel * vec2(1.0, 1.0)).rgb;
    gl_FragColor = vec4(c / 8.0, 1.0);
}`;

const up = /* glsl */`
uniform sampler2D uMap;
uniform vec2 uTexel;
uniform float uGain;
varying vec2 vUv;
void main() {
    vec2 t = uTexel;
    vec3 c = texture2D(uMap, vUv + vec2(-t.x * 2.0, 0.0)).rgb + texture2D(uMap, vUv + vec2(t.x * 2.0, 0.0)).rgb;
    c += texture2D(uMap, vUv + vec2(0.0, -t.y * 2.0)).rgb + texture2D(uMap, vUv + vec2(0.0, t.y * 2.0)).rgb;
    c += 2.0 * (texture2D(uMap, vUv + vec2(-t.x, t.y)).rgb + texture2D(uMap, vUv + t).rgb);
    c += 2.0 * (texture2D(uMap, vUv - t).rgb + texture2D(uMap, vUv + vec2(t.x, -t.y)).rgb);
    gl_FragColor = vec4(c / 12.0 * uGain, 1.0);
}`;

const composite = /* glsl */`
uniform sampler2D uScene;
uniform sampler2D uBloom;
uniform float uBloomPower;
uniform float uExposure;
uniform float uSeed;
uniform float uAspect;
varying vec2 vUv;

/* Filmic curve (Hable) with a soft shoulder, applied per channel so hot colours turn toward white. */
vec3 curve(vec3 x) {
    return ((x * (0.22 * x + 0.03) + 0.002) / (x * (0.22 * x + 0.30) + 0.06)) - 0.0333;
}
float dither(vec2 p) {
    return fract(52.9829189 * fract(dot(p + uSeed * 5.588238, vec2(0.06711056, 0.00583715))));
}
void main() {
    vec3 c = texture2D(uScene, vUv).rgb + texture2D(uBloom, vUv).rgb * uBloomPower;
    vec2 p = (vUv - 0.5) * vec2(min(uAspect, 1.6), 1.0);
    c *= mix(1.0, 0.66, smoothstep(0.35, 1.05, length(p)));
    c = max(curve(c * uExposure * 2.35), 0.0) / curve(vec3(11.2));
    c = mix(c * 12.92, 1.055 * pow(max(c, 1e-5), vec3(1.0 / 2.4)) - 0.055, step(0.0031308, c));
    // Half a step of ordered noise hides banding in the dark gradients.
    c += (dither(gl_FragCoord.xy) - 0.5) / 255.0 * 1.5;
    gl_FragColor = vec4(c, 1.0);
}`;

export function createPost(renderer, settings) {
    const triangle = new BufferGeometry();
    triangle.setAttribute('position', new BufferAttribute(new Float32Array([-1, -1, 0, 3, -1, 0, -1, 3, 0]), 3));
    const camera = new Camera();
    const quad = new Mesh(triangle);
    quad.frustumCulled = false;

    const pass = (fragmentShader, uniforms, extra = {}) => new ShaderMaterial({
        vertexShader: vertex, fragmentShader, uniforms, depthTest: false, depthWrite: false, blending: NoBlending, ...extra
    });
    const texel = { value: new Vector2() };
    const map = { value: null };
    const materials = {
        extract: pass(extract, { uMap: map, uTexel: texel }),
        down: pass(down, { uMap: map, uTexel: texel }),
        up: pass(up, { uMap: map, uTexel: texel, uGain: { value: 1 } }, { blending: CustomBlending, blendEquation: AddEquation, blendSrc: OneFactor, blendDst: OneFactor, transparent: true }),
        composite: pass(composite, { uScene: { value: null }, uBloom: { value: null }, uBloomPower: { value: 0.55 }, uExposure: { value: 1 }, uSeed: { value: 0 }, uAspect: { value: 1.6 } })
    };

    const target = new WebGLRenderTarget(1, 1, { type: HalfFloatType, samples: settings.samples, minFilter: LinearFilter, magFilter: LinearFilter });
    const levels = Array.from({ length: settings.bloom }, () => new WebGLRenderTarget(1, 1, { type: HalfFloatType, depthBuffer: false, minFilter: LinearFilter, magFilter: LinearFilter }));

    const draw = (material, output) => {
        quad.material = material;
        renderer.setRenderTarget(output);
        renderer.render(quad, camera);
    };

    return {
        exposure: materials.composite.uniforms.uExposure,
        materials,
        quad,
        resize(width, height) {
            target.setSize(width, height);
            let w = width, h = height;
            levels.forEach((level) => {
                w = Math.max(2, Math.round(w / 2));
                h = Math.max(2, Math.round(h / 2));
                level.setSize(w, h);
            });
            materials.composite.uniforms.uAspect.value = width / height;
        },
        render(scene, view) {
            const { autoClear } = renderer;
            renderer.autoClear = true;
            renderer.setRenderTarget(target);
            renderer.render(scene, view);
            renderer.autoClear = false;

            map.value = target.texture;
            texel.value.set(1 / target.width, 1 / target.height);
            draw(materials.extract, levels[0]);
            for (let i = 1; i < levels.length; i += 1) {
                map.value = levels[i - 1].texture;
                texel.value.set(1 / levels[i - 1].width, 1 / levels[i - 1].height);
                draw(materials.down, levels[i]);
            }
            for (let i = levels.length - 1; i > 0; i -= 1) {
                map.value = levels[i].texture;
                texel.value.set(0.5 / levels[i].width, 0.5 / levels[i].height);
                materials.up.uniforms.uGain.value = 0.92;
                draw(materials.up, levels[i - 1]);
            }
            const { uniforms } = materials.composite;
            uniforms.uScene.value = target.texture;
            uniforms.uBloom.value = levels[0].texture;
            uniforms.uSeed.value = (uniforms.uSeed.value + 1) % 64;
            draw(materials.composite, null);
            renderer.autoClear = autoClear;
        },
        dispose() {
            triangle.dispose();
            target.dispose();
            levels.forEach((level) => level.dispose());
            Object.values(materials).forEach((material) => material.dispose());
        }
    };
}
