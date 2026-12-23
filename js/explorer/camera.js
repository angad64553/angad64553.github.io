/*
 * The camera rig.
 *
 * Every view is a "pose": where the camera is, what it looks at, its roll, lens
 * and where that target lands on screen. Poses follow moving planets, so they are
 * recomputed each frame. Changing view flies along a path between two poses that
 * goes around the Sun, never through it.
 */
import { Vector3 } from '../../assets/vendor/three-0.188.0.js';
import { BELT, PLANETS, RAD, STATIONS, STOPS, SUN_RADIUS } from './config.js';

const UP = new Vector3(0, 1, 0);
const clamp = (value, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const mix = (a, b, t) => a + (b - a) * t;
const smoother = (t) => t * t * t * (t * (t * 6 - 15) + 10);

export class Pose {
    constructor() {
        this.position = new Vector3();
        this.target = new Vector3();
        this.roll = 0;
        this.fov = 36;
        this.x = 0;
        this.y = 0;
    }

    copy(pose) {
        this.position.copy(pose.position);
        this.target.copy(pose.target);
        this.roll = pose.roll;
        this.fov = pose.fov;
        this.x = pose.x;
        this.y = pose.y;
        return this;
    }
}

const OVERVIEW = {
    wide: { yaw: -14, lift: 21, far: 47, roll: 11, at: [0.29, 0.10], fov: 36 },
    tall: { yaw: -14, lift: 34, far: 74, roll: 20, at: [0.04, 0.33], fov: 36 }
};

export class CameraRig {
    constructor(camera, bodies) {
        this.camera = camera;
        this.bodies = bodies;
        this.upright = false;    // the page puts its text below the planets instead of beside them
        this.bands = {};         // room left by each text: { top, bottom } above it when upright, else its inner { edge }
        this.aspect = 1.6;
        this.progress = 0;       // where the page asks us to be, in stops
        this.shown = 0;          // where we are, easing toward `progress`
        this.hold = 0;           // how far the reader has scrolled past the current stop
        this.focus = null;       // planet opened from the overview
        this.flight = null;
        this.still = false;      // reduced motion: cut instead of flying
        this.yaw = 0; this.pitch = 0; this.zoom = 1;      // visitor adjustments to the overview
        this.yawGoal = 0; this.pitchGoal = 0; this.zoomGoal = 1;
        this.lean = { x: 0, y: 0, goalX: 0, goalY: 0 };   // pointer parallax
        this.time = 0;
        this.pose = new Pose();
        this.a = new Pose(); this.b = new Pose(); this.goal = new Pose();
        this.presence = (id) => this.weigh(id);
        this.v = new Vector3(); this.radial = new Vector3(); this.tangent = new Vector3();
    }

    resize(width, height, upright) {
        this.aspect = width / height;
        this.upright = upright;
    }

    /* Upright: centre a ball in the free band and return the distance at which it fills `share` of it. */
    fit(id, radius, share, out) {
        const { top, bottom } = this.bands[id] || { top: 0.04, bottom: 0.46 };
        const free = Math.max(0.2, bottom - top);
        out.y = 1 - 2 * top - free;
        const size = Math.min(free * share, this.aspect * 0.9);
        return radius * Math.hypot(1, 1 / (size * Math.tan(out.fov * RAD / 2)));
    }

    /*
     * Side by side: keep the planned size and place if they clear the text, otherwise
     * move the planet outward, then shrink it. Returns the distance to use.
     */
    beside(id, radius, view, out) {
        const side = Math.sign(view.at[0]);
        const lens = Math.tan(out.fov * RAD / 2);
        const text = side * (this.bands[id]?.edge ?? -0.1 * side) + 0.03;
        const size = Math.min(1 / (lens * Math.sqrt(view.far ** 2 - 1) * this.aspect), (1 - text) * 0.53);
        out.x = side * Math.max(Math.abs(view.at[0]), text + size);
        return radius * Math.hypot(1, 1 / (size * this.aspect * lens));
    }

    /* Side by side: move the Sun outward, then step back, until Mercury's orbit clears the name. Returns the distance. */
    clearName(view, out) {
        const reach = (PLANETS.mercury.orbit + PLANETS.mercury.radius) / (Math.tan(out.fov * RAD / 2) * this.aspect);
        const text = (this.bands.sun?.edge ?? -0.1) + 0.02;
        out.x = clamp(text + reach / view.far, view.at[0], 0.35);
        return Math.max(view.far, reach / (out.x - text));
    }

    overview(out) {
        const view = this.upright ? OVERVIEW.tall : OVERVIEW.wide;
        const yaw = (view.yaw + this.yaw + this.lean.x * 2.2) * RAD;
        const lift = clamp(view.lift + this.pitch + this.lean.y * 1.4, 5, 72) * RAD;
        out.target.set(0, 0, 0);
        out.roll = view.roll;
        out.fov = view.fov;
        [out.x, out.y] = view.at;
        const far = (this.upright ? clamp(this.fit('sun', SUN_RADIUS, 0.4, out), 74, 112) : this.clearName(view, out)) * this.zoom;
        out.position.set(Math.sin(yaw) * Math.cos(lift) * far, Math.sin(lift) * far, Math.cos(yaw) * Math.cos(lift) * far);
        return out;
    }

    station(id, out, hold = 0) {
        const view = this.upright ? { ...STATIONS[id], ...STATIONS[id].tall } : STATIONS[id];
        const drift = this.still ? 0 : Math.sin(this.time * 0.11) * 1.6;
        out.roll = view.roll;
        out.fov = view.fov || 36;

        if (id === 'belt') {
            // From the outer edge of the belt, looking back through the rocks toward the Sun.
            const angle = 1.15 + (this.still ? 0 : this.time * 0.006) + hold * 0.05 + this.lean.x * 0.02;
            const r = BELT.outer + view.back;
            out.position.set(Math.cos(angle) * r, view.rise + this.lean.y * 0.12, -Math.sin(angle) * r);
            // Aim beside the Sun, so it sits near the edge of the frame.
            out.target.set(Math.sin(angle) * view.aside, view.aim, Math.cos(angle) * view.aside);
            [out.x, out.y] = view.at;
            if (this.upright) this.fit(id, 1, 1, out);
            return out;
        }

        const body = this.bodies[id];
        this.radial.copy(body.position).normalize();
        this.tangent.set(this.radial.z, 0, -this.radial.x).normalize();   // direction of travel
        const phase = (view.phase + drift + hold * 9 + this.lean.x * 3.4) * RAD;
        const lift = (view.lift + this.lean.y * 2.4) * RAD;
        [out.x, out.y] = view.at;
        const zoom = this.focus === id ? 1 + (this.zoom - 1) * 0.7 : 1;
        const text = this.focus === id ? 'panel' : id;
        const near = this.upright ? this.fit(text, body.radius, 0.98, out) : this.beside(text, body.radius, view, out);
        const far = near * (1 - hold * 0.05) * zoom;
        this.v.copy(this.radial).multiplyScalar(-Math.cos(phase))
            .addScaledVector(this.tangent, Math.sin(phase) * view.side)
            .multiplyScalar(Math.cos(lift))
            .addScaledVector(UP, Math.sin(lift));
        out.position.copy(body.position).addScaledVector(this.v, far);
        out.target.copy(body.position);
        return out;
    }

    stop(index, out, hold = 0) {
        const id = STOPS[clamp(index, 0, STOPS.length - 1)];
        return id === 'sun' ? this.overview(out) : this.station(id, out, hold);
    }

    /* 1 for a planet that should be shown at full size, 0 for one that is only scenery. */
    weigh(id) {
        if (this.focus) return id === this.focus ? 1 : 0;
        const index = Math.floor(this.shown);
        const f = smoother(this.shown - index);
        const here = STOPS[index], next = STOPS[index + 1];
        let weight = 0;
        if (here === 'sun' || here === id) weight += 1 - f;
        if (next === id) weight += f;
        return weight;
    }

    /* Blend two poses along an arc around the Sun. `t` runs from 0 to 1. */
    path(a, b, t, out) {
        const move = smoother(t);
        const look = smoother(clamp(t * 1.18));
        const ra = Math.hypot(a.position.x, a.position.z), rb = Math.hypot(b.position.x, b.position.z);
        const ta = Math.atan2(a.position.z, a.position.x), tb = Math.atan2(b.position.z, b.position.x);
        let turn = tb - ta;
        turn -= Math.round(turn / (Math.PI * 2)) * Math.PI * 2;
        const span = a.position.distanceTo(b.position);
        const angle = ta + turn * move;
        const bow = Math.sin(move * Math.PI);
        const radius = mix(ra, rb, move) + bow * Math.abs(turn) * 1.2;
        const height = mix(a.position.y, b.position.y, move) + bow * Math.min(7, span * 0.13);
        out.position.set(Math.cos(angle) * radius, height, Math.sin(angle) * radius);
        out.target.lerpVectors(a.target, b.target, look);
        out.roll = mix(a.roll, b.roll, move) + bow * clamp(turn, -1, 1) * -6;
        out.fov = mix(a.fov, b.fov, move) + bow * Math.min(9, span * 0.22);
        out.x = mix(a.x, b.x, look);
        out.y = mix(a.y, b.y, look);
        return out;
    }

    journey(at, out) {
        const index = Math.floor(at);
        const f = at - index;
        if (f < 0.0005) return this.stop(index, out, this.hold);
        this.stop(index, this.a, 1);
        this.stop(index + 1, this.b, 0);
        return this.path(this.a, this.b, f, out);
    }

    /* Fly from wherever the camera is now to the current goal. */
    fly(seconds) {
        if (this.still) { this.flight = null; this.shown = this.progress; return; }
        this.flight = { from: new Pose().copy(this.pose), t: 0, seconds };
        this.shown = this.progress;
    }

    get moving() {
        return Boolean(this.flight) || Math.abs(this.progress - this.shown) > 0.0008
            || Math.abs(this.yawGoal - this.yaw) > 0.02 || Math.abs(this.pitchGoal - this.pitch) > 0.02
            || Math.abs(this.zoomGoal - this.zoom) > 0.001 || Math.abs(this.lean.goalX - this.lean.x) > 0.004
            || Math.abs(this.lean.goalY - this.lean.y) > 0.004;
    }

    update(dt, time) {
        this.time = time;
        const ease = (rate) => (this.still ? 1 : 1 - Math.exp(-dt * rate));
        this.yaw += (this.yawGoal - this.yaw) * ease(6);
        this.pitch += (this.pitchGoal - this.pitch) * ease(6);
        this.zoom += (this.zoomGoal - this.zoom) * ease(5);
        this.lean.x += (this.lean.goalX - this.lean.x) * ease(2.6);
        this.lean.y += (this.lean.goalY - this.lean.y) * ease(2.6);

        // A long jump (End key, a link) becomes a direct flight instead of a tour of every planet.
        const gap = Math.abs(this.progress - this.shown);
        if (!this.flight && !this.focus && gap > 1.25) this.fly(1.9);
        else this.shown += (this.progress - this.shown) * ease(5.2);

        if (this.focus) this.station(this.focus, this.goal);
        else this.journey(this.shown, this.goal);

        if (this.flight) {
            this.flight.t += dt / this.flight.seconds;
            if (this.flight.t >= 1) { this.flight = null; this.pose.copy(this.goal); }
            else this.path(this.flight.from, this.goal, this.flight.t, this.pose);
        } else {
            this.pose.copy(this.goal);
        }
        this.apply();
    }

    apply() {
        const { camera, pose } = this;
        camera.position.copy(pose.position);
        camera.up.copy(UP);
        camera.lookAt(pose.target);
        camera.rotateZ(pose.roll * RAD);
        camera.fov = pose.fov;
        camera.aspect = this.aspect;
        camera.updateProjectionMatrix();
        // Shift the lens rather than turning the camera, so planets stay round off-centre.
        camera.projectionMatrix.elements[8] = -pose.x;
        camera.projectionMatrix.elements[9] = -pose.y;
        camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert();
        camera.updateMatrixWorld();
        camera.matrixWorldInverse.copy(camera.matrixWorld).invert();
    }
}

export { clamp, mix };
