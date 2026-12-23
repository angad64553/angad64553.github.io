/*
 * The solar system in numbers.
 *
 * Distances and sizes are compressed so every planet is visible in one view.
 * Order, orbital direction, axial tilts and the direction of each inclination
 * follow the real planets, and inner planets move faster than outer ones.
 *
 * Angles are in degrees, periods in seconds, lengths in scene units.
 * `start` is the planet's opening position around the Sun (76 is the far side as
 * first seen, 346 the right, 166 the left). These keep all five clear of the name,
 * the Sun and each other for the first seconds on common screen sizes.
 */
export const SUN_RADIUS = 4.2;

export const PLANETS = {
    mercury: {
        radius: 0.78, orbit: 8.8, inclination: 7, node: 48, start: 144, period: 58,
        tilt: 0.03, day: 260, kind: 'rock', bump: 1.5, light: 1.95, wrap: 0.02, night: 3.4,
        texture: 'mercury', accent: '#cdbba6', halo: null
    },
    venus: {
        radius: 1.28, orbit: 12.6, inclination: 3.4, node: 76, start: 294, period: 98,
        tilt: 177.4, day: 340, kind: 'venus', bump: 0, light: 1.02, wrap: 0.16,
        texture: 'venus', accent: '#f1cd94',
        halo: { color: '#ffd9a0', size: 0.075, strength: 0.55 }
    },
    earth: {
        radius: 1.38, orbit: 17, inclination: 0, node: 0, start: 27, period: 154,
        tilt: 23.4, day: 210, kind: 'earth', bump: 1.1, light: 1.18, wrap: 0.05,
        texture: 'earth', accent: '#7fc4ff',
        halo: { color: '#4d9dff', size: 0.085, strength: 1.15 }
    },
    mars: {
        radius: 1.02, orbit: 21.6, inclination: 1.9, node: 49, start: 106, period: 222,
        tilt: 25.2, day: 215, kind: 'rock', bump: 1.15, light: 1.22, wrap: 0.04,
        texture: 'mars', accent: '#f0906a',
        halo: { color: '#e8a27c', size: 0.045, strength: 0.45 }
    },
    jupiter: {
        radius: 3.2, orbit: 34, inclination: 1.3, node: 100, start: 78, period: 440,
        tilt: 3.1, day: 170, kind: 'jupiter', bump: 0, light: 1.02, wrap: 0.10,
        texture: 'jupiter', accent: '#efc09a',
        halo: { color: '#f3c79d', size: 0.03, strength: 0.4 }
    }
};

/* Earth's Moon, then Jupiter's four Galilean moons. `row` is the strip in galilean.webp. */
export const MOONS = {
    moon: { parent: 'earth', radius: 0.27, orbit: 3.4, inclination: 5, start: 200, period: 46, texture: 'moon', light: 1.1 },
    io: { parent: 'jupiter', radius: 0.075, orbit: 1.62, inclination: 1.5, start: 20, period: 30, row: 0, light: 1.15 },
    europa: { parent: 'jupiter', radius: 0.065, orbit: 2.02, inclination: 2, start: 140, period: 48, row: 1, light: 1.15 },
    ganymede: { parent: 'jupiter', radius: 0.1, orbit: 2.46, inclination: 1, start: 250, period: 76, row: 2, light: 1.15 },
    callisto: { parent: 'jupiter', radius: 0.09, orbit: 2.9, inclination: 1.2, start: 330, period: 118, row: 3, light: 1.2 }
};

export const BELT = { inner: 25.2, outer: 29.2, height: 0.9, view: 27 };

/*
 * How the camera frames each stop.
 *   phase  angle at the planet between the Sun and the camera (0 full, 90 half lit, 180 dark)
 *   side   which side of the planet the camera sits on (+1 ahead of its motion, -1 behind)
 *   lift   camera height above the orbit, in degrees
 *   far    distance in planet radii
 *   at     where the planet's centre lands on screen, from -1 to 1 on each axis
 *   face   map longitude turned toward the camera on arrival
 * At the belt there is no planet to frame, so the camera stands `back` from its outer edge, `rise`
 * above its plane, and looks at a point `aside` the Sun at the height `aim`.
 * `tall` overrides values for upright screens. There the distance and height come from
 * the free space above the text, so only the horizontal place in `at` counts.
 */
export const STATIONS = {
    mercury: { phase: 119, side: 1, lift: 9, far: 4.0, fov: 52, at: [0.24, 0.0], roll: -7, face: 40, tall: { at: [0.1, 0], phase: 104, fov: 44 } },
    venus: { phase: 58, side: 1, lift: 17, far: 4.7, at: [-0.42, 0.0], roll: 5, face: 0, tall: { at: [-0.08, 0] } },
    earth: { phase: 84, side: -1, lift: 19, far: 4.7, at: [0.40, 0.0], roll: -8, face: 66, tall: { at: [0.1, 0] } },
    mars: { phase: 56, side: 1, lift: 21, far: 4.8, at: [-0.42, 0.0], roll: 6, face: -60, tall: { at: [-0.1, 0] } },
    belt: { roll: -9, fov: 44, at: [0.2, 0.08], aside: 12.5, back: 0.5, rise: 1.15, aim: -0.6, tall: { fov: 54, at: [0, 0], aside: 3, back: 2.2, rise: 0, aim: 0 } },
    jupiter: { phase: 52, side: -1, lift: 9, far: 4.3, at: [0.46, 0.02], roll: -5, face: -44, tall: { at: [0.06, 0] } }
};

/* Away from the overview, every planet but the one being visited shrinks to this share of its size. */
export const DISTANT = 0.24;

/* Order of travel, outward from the Sun. */
export const STOPS = ['sun', 'mercury', 'venus', 'earth', 'mars', 'belt', 'jupiter'];

export const TAU = Math.PI * 2;
export const RAD = Math.PI / 180;
