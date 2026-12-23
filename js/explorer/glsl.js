/* Shader code shared by several materials. */

/* Gradient noise from a sine-free hash, so results match across GPUs. */
export const NOISE = /* glsl */`
vec3 hash3(vec3 p) {
    p = fract(p * vec3(0.1031, 0.1030, 0.0973));
    p += dot(p, p.yxz + 33.33);
    return fract((p.xxy + p.yxx) * p.zyx) * 2.0 - 1.0;
}
float noise(vec3 p) {
    vec3 i = floor(p), f = fract(p);
    vec3 u = f * f * f * (f * (f * 6.0 - 15.0) + 10.0);
    return mix(mix(mix(dot(hash3(i), f),
                       dot(hash3(i + vec3(1, 0, 0)), f - vec3(1, 0, 0)), u.x),
                   mix(dot(hash3(i + vec3(0, 1, 0)), f - vec3(0, 1, 0)),
                       dot(hash3(i + vec3(1, 1, 0)), f - vec3(1, 1, 0)), u.x), u.y),
               mix(mix(dot(hash3(i + vec3(0, 0, 1)), f - vec3(0, 0, 1)),
                       dot(hash3(i + vec3(1, 0, 1)), f - vec3(1, 0, 1)), u.x),
                   mix(dot(hash3(i + vec3(0, 1, 1)), f - vec3(0, 1, 1)),
                       dot(hash3(i + vec3(1, 1, 1)), f - vec3(1, 1, 1)), u.x), u.y), u.z);
}
float fbm(vec3 p, int octaves) {
    float total = 0.0, amp = 0.5;
    for (int i = 0; i < 7; i++) {
        if (i >= octaves) break;
        total += amp * noise(p);
        p = p * 2.03 + 17.17;
        amp *= 0.5;
    }
    return total;
}
`;

/*
 * Distance from a sphere's centre to the view ray, in radii (1.0 is the limb).
 * `nearest` receives the direction from the centre to that closest point.
 * Exact at any camera distance, unlike a flat glow sprite.
 */
export const LIMB = /* glsl */`
float limbDistance(vec3 world, vec3 centre, float radius, out vec3 nearest) {
    vec3 ray = normalize(world - cameraPosition);
    vec3 toCentre = centre - cameraPosition;
    vec3 offset = ray * dot(toCentre, ray) - toCentre;
    float d = length(offset);
    nearest = offset / max(d, 1e-5);
    return d / radius;
}
`;
