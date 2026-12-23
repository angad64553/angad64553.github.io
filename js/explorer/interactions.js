/* Pointing, dragging and the labels that follow each planet across the hero. */
import { STOPS } from './config.js';

const TARGETS = STOPS.slice(1);
/* Where along the belt its label sits (degrees, see `start` in config.js). */
const BELT_LABEL = 142;
const SVG = 'http://www.w3.org/2000/svg';

export function createInteractions({ hero, world, isOverview, onSelect, onHover, wake }) {
    const { rig } = world;
    const links = new Map([...hero.querySelectorAll('[data-planet]')].map((link) => [link.dataset.planet, link]));

    /* ---------- Labels, reticle and the line from the name to the Sun ---------- */
    const layer = document.createElement('div');
    layer.className = 'labels';
    layer.setAttribute('aria-hidden', 'true');
    const labels = new Map();
    for (const id of TARGETS) {
        const link = links.get(id);
        const label = document.createElement('div');
        label.className = 'label';
        const planet = document.createElement('small');
        planet.textContent = link.querySelector('small').textContent;
        label.append(link.querySelector('span').firstChild.textContent.trim(), planet);
        layer.append(label);
        labels.set(id, { element: label, at: {}, width: 0, slot: 0, shown: false });
    }
    const reticle = document.createElement('div');
    reticle.className = 'reticle';
    const ring = document.createElementNS(SVG, 'svg');
    ring.setAttribute('viewBox', '0 0 100 100');
    const circle = document.createElementNS(SVG, 'circle');
    for (const [key, value] of [['cx', 50], ['cy', 50], ['r', 48.5]]) circle.setAttribute(key, value);
    ring.append(circle);
    reticle.append(ring);
    layer.append(reticle);
    hero.prepend(layer);

    const leader = document.createElementNS(SVG, 'svg');
    leader.setAttribute('class', 'leader');
    leader.setAttribute('aria-hidden', 'true');
    const line = document.createElementNS(SVG, 'path');
    const dot = document.createElementNS(SVG, 'circle');
    dot.setAttribute('r', '2.2');
    leader.append(line, dot);
    hero.prepend(leader);

    let blocked = [];
    let nameEdge = null;
    const measure = () => {
        const origin = hero.getBoundingClientRect();
        const box = (element, pad) => {
            const r = element.getBoundingClientRect();
            return { left: r.left - pad, right: r.right + pad, top: r.top - origin.top - pad, bottom: r.bottom - origin.top + pad };
        };
        blocked = [hero.querySelector('.hero-copy'), hero.querySelector('.dock'), hero.querySelector('.hud')].filter(Boolean).map((e) => box(e, 10));
        blocked.push({ left: 0, right: origin.width, top: 0, bottom: 74 });
        labels.forEach((label) => { label.width = label.element.offsetWidth; });
        const range = document.createRange();
        range.selectNodeContents(hero.querySelector('.hero-name'));
        const r = range.getBoundingClientRect();
        nameEdge = { x: r.right + 18, y: r.top - origin.top + r.height * 0.56 };
    };

    /* The canvas is fixed to the window while these overlays scroll with the hero. */
    const place = (id, out) => {
        if (id === 'belt') world.beltPoint(BELT_LABEL, out); else world.project(id, out);
        out.y += window.scrollY - hero.offsetTop;
        return out;
    };

    const sun = {};
    const drawLeader = () => {
        place('sun', sun);
        if (!nameEdge || sun.x - sun.r < nameEdge.x + 30) { line.setAttribute('d', ''); dot.setAttribute('cx', -20); return; }
        const angle = Math.atan2(nameEdge.y - sun.y, nameEdge.x + 60 - sun.x);
        const reach = sun.r * 1.02;
        const x = sun.x + Math.cos(angle) * reach;
        const y = sun.y + Math.sin(angle) * reach;
        const bend = Math.min(x - 12, nameEdge.x + Math.max(24, (x - nameEdge.x) * 0.42));
        line.setAttribute('d', `M${nameEdge.x.toFixed(1)} ${nameEdge.y.toFixed(1)}H${bend.toFixed(1)}L${x.toFixed(1)} ${y.toFixed(1)}`);
        dot.setAttribute('cx', x.toFixed(1));
        dot.setAttribute('cy', y.toFixed(1));
    };

    let hovered = null;
    /* Corners a label may take: right or left of its planet, above or below. */
    const SLOTS = [[1, -1], [-1, -1], [1, 1], [-1, 1]];
    const covers = (disc, box) => Math.hypot(Math.max(box.left - disc.x, 0, disc.x - box.right), Math.max(box.top - disc.y, 0, disc.y - box.bottom)) < disc.r * 0.96;
    const hits = (a, b) => a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

    const drawLabels = () => {
        const { width, height } = world.view;
        place('sun', sun);
        const taken = [];
        const order = [];
        for (const [id, label] of labels) {
            place(id, label.at);
            order.push([id, label]);
        }
        // The chosen planet first, then the nearest: they win when labels collide.
        order.sort(([a, x], [b, y]) => (b === hovered) - (a === hovered) || x.at.depth - y.at.depth);
        for (const [id, label] of order) {
            const { at } = label;
            const target = id === hovered;
            const behindSun = at.depth > sun.depth && Math.hypot(at.x - sun.x, at.y - sun.y) < sun.r * 0.96;
            const outside = !at.ahead || at.x < 8 || at.y < 8 || at.x > width - 8 || at.y > height - 8;
            const boxAt = (slot) => {
                const [sx, sy] = SLOTS[slot];
                const left = sx > 0 ? at.x + at.r * 0.74 + 4 : at.x - at.r * 0.74 - 4 - label.width;
                const top = sy < 0 ? at.y - at.r * 0.74 - 14 : at.y + at.r * 0.74 - 6;
                return { left: left - 4, right: left + label.width + 4, top: top - 2, bottom: top + 22, x: left, y: top };
            };
            const free = (box) => box.left > 8 && box.right < width - 8 && !taken.some((b) => hits(box, b)) && !blocked.some((b) => hits(box, b))
                && !order.some(([other, { at: o }]) => other !== id && other !== 'belt' && o.ahead && covers(o, box)) && !covers(sun, box);
            // Keep the current corner while it is free, so labels do not hop about.
            let slot = label.slot;
            let clear = free(boxAt(slot));
            for (let i = 0; i < SLOTS.length && !clear; i += 1) if (free(boxAt(i))) { slot = i; clear = true; }
            if (!clear && target) slot = at.x + at.r + label.width + 20 < width ? 0 : 1;
            const box = boxAt(slot);
            const show = !outside && !behindSun && (target || clear);
            if (show) taken.push(box);
            if (slot !== label.slot) { label.slot = slot; label.element.classList.toggle('is-left', SLOTS[slot][0] < 0); }
            label.element.style.transform = `translate3d(${box.x.toFixed(1)}px, ${box.y.toFixed(1)}px, 0)`;
            if (show !== label.shown) { label.shown = show; label.element.classList.toggle('is-shown', show); }
            label.element.classList.toggle('is-target', target);
        }
        const at = hovered && hovered !== 'belt' ? labels.get(hovered).at : null;
        reticle.classList.toggle('is-shown', Boolean(at && at.ahead));
        if (at) {
            const size = (at.r + 11) * 2;
            reticle.style.transform = `translate3d(${(at.x - size / 2).toFixed(1)}px, ${(at.y - size / 2).toFixed(1)}px, 0) scale(${(size / 100).toFixed(4)})`;
            reticle.style.transformOrigin = '0 0';
        }
    };

    const setHovered = (id) => {
        if (id === hovered) return;
        hovered = id;
        world.highlight = id;
        world.clock.goal = id ? 0.12 : 1;
        hero.classList.toggle('has-target', Boolean(id));
        links.forEach((link, key) => link.classList.toggle('is-target', key === id));
        if (id) onHover(id);
        wake();
    };

    const point = {};
    /*
     * The planet under a point, with room to spare around small ones. The highlighted planet
     * gets extra room, so a drifting planet does not slip away from a resting pointer.
     */
    const pick = (x, y, reach) => {
        let best = null;
        let bestScore = 1;
        world.project('sun', sun);
        for (const id of TARGETS) {
            if (id === 'belt') continue;
            world.project(id, point);
            if (!point.ahead) continue;
            const distance = Math.hypot(point.x - x, point.y - y);
            const score = distance / (Math.max(point.r + 8, reach) * (id === hovered ? 1.4 : 1));
            if (point.depth > sun.depth && Math.hypot(point.x - sun.x, point.y - sun.y) < sun.r) continue;
            if (score < bestScore) { best = id; bestScore = score; }
        }
        if (!best && Math.hypot(x - sun.x, y - sun.y) > sun.r && world.overBelt(x, y)) best = 'belt';
        return best;
    };

    /* ---------- Pointer ---------- */
    const isControl = (target) => target.closest('a, button, .hero-copy, .dock, .panel');
    let drag = null;

    hero.addEventListener('pointerdown', (event) => {
        if (event.button !== 0 || isControl(event.target)) return;
        drag = { id: event.pointerId, x: event.clientX, y: event.clientY, lastX: event.clientX, lastY: event.clientY, moved: false, touch: event.pointerType !== 'mouse' };
    });
    window.addEventListener('pointermove', (event) => {
        if (event.pointerType === 'mouse') {
            rig.lean.goalX = (event.clientX / window.innerWidth) * 2 - 1;
            rig.lean.goalY = (event.clientY / window.innerHeight) * 2 - 1;
            wake();
        }
        if (!drag || event.pointerId !== drag.id) {
            if (event.pointerType !== 'mouse' || !isOverview()) return;
            const inside = hero.contains(event.target) && !isControl(event.target);
            const overLink = event.target.closest?.('[data-planet]');
            setHovered(overLink ? overLink.dataset.planet : inside ? pick(event.clientX, event.clientY, 26) : null);
            return;
        }
        const dx = event.clientX - drag.lastX;
        const dy = event.clientY - drag.lastY;
        if (!drag.moved && Math.hypot(event.clientX - drag.x, event.clientY - drag.y) > 6) {
            drag.moved = true;
            hero.classList.add('is-dragging');
            setHovered(null);
        }
        if (!drag.moved) return;
        drag.lastX = event.clientX;
        drag.lastY = event.clientY;
        if (isOverview()) {
            rig.yawGoal -= dx * 0.22;
            // On touch, vertical movement belongs to the page.
            if (!drag.touch) rig.pitchGoal = Math.max(-14, Math.min(46, rig.pitchGoal + dy * 0.16));
        } else if (rig.focus && world.planets.bodies[rig.focus]) {
            const body = world.planets.bodies[rig.focus];
            body.spin += dx * 0.006;
            body.push = Math.max(-2.4, Math.min(2.4, dx * 0.10));
        }
        wake();
    }, { passive: true });
    const release = (event) => {
        if (!drag || event.pointerId !== drag.id) return;
        const { moved, touch } = drag;
        drag = null;
        hero.classList.remove('is-dragging');
        if (moved || event.type === 'pointercancel' || !isOverview()) return;
        // With a mouse, open whatever is highlighted, even if it has drifted a little since.
        const id = (!touch && hovered) || pick(event.clientX, event.clientY, touch ? 34 : 26);
        if (id) onSelect(id);
    };
    // A tap ends with a simulated mouse press, which would take focus away from the panel it just opened.
    hero.addEventListener('mousedown', (event) => { if (!isControl(event.target)) event.preventDefault(); });
    window.addEventListener('pointerup', release);
    window.addEventListener('pointercancel', release);
    document.documentElement.addEventListener('pointerleave', () => { setHovered(null); });

    // Keyboard and pointer focus on the dock point at the same planets.
    links.forEach((link, id) => {
        link.addEventListener('focus', () => { if (isOverview()) setHovered(id); });
        link.addEventListener('blur', () => setHovered(null));
    });

    return {
        links,
        measure,
        draw() { drawLabels(); drawLeader(); },
        clear() { setHovered(null); }
    };
}
