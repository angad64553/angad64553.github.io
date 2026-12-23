/*
 * Connects the solar system to the page.
 *
 * Scrolling moves the camera from the Sun outward, one stop per section. Choosing
 * a planet opens its panel; links in the menu fly straight to their section.
 * Drawing stops whenever no part of space is on screen.
 */
import { createCalm } from './calm.js';
import { STOPS } from './config.js';
import { createInteractions } from './interactions.js';
import { chooseTier, probe } from './quality.js';
import { createScene } from './scene.js';

const wait = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export async function createExplorer({ host, hero, onLost }) {
    if (!probe()) return null;
    const root = document.documentElement;
    const reduced = matchMedia('(prefers-reduced-motion: reduce)');
    const canvas = document.createElement('canvas');
    host.append(canvas);

    let world;
    try {
        world = await createScene({ canvas, tier: chooseTier(), still: reduced.matches });
    } catch (error) {
        canvas.remove();
        throw error;
    }
    const { rig, clock } = world;

    const stages = STOPS.map((id) => document.querySelector(`[data-stop="${id}"]`));
    const sections = STOPS.map((id, i) => stages[i].closest('section'));
    const panel = document.getElementById('planet-panel');
    const status = document.getElementById('scene-status');
    const hud = hero.querySelector('.hud');
    const part = (name) => panel.querySelector(`[data-panel="${name}"]`);

    let paused = false;
    let visible = true;
    let travelling = false;
    let interval = -1;
    let wanted = null;
    let frameId = 0;
    let last = 0;
    let idle = 0;
    let settled = 0;
    let gone = 0;
    let destroyed = false;

    /* ---------- Reading the page ---------- */
    /* The hero fades as it scrolls away, so its words never slide across the Sun. */
    const fadeHero = (bottom) => {
        const next = Math.round(Math.min(1, Math.max(0, (0.86 - bottom) / 0.28)) * 100) / 100;
        if (next === gone) return;
        gone = next;
        hero.style.setProperty('--gone', gone);
        hero.classList.toggle('is-gone', gone > 0.6);
    };

    const readScroll = () => {
        const height = window.innerHeight;
        let progress = 0;
        let hold = 0;
        visible = false;
        stages.forEach((stage, i) => {
            const rect = stage.getBoundingClientRect();
            if (rect.top < height && rect.bottom > 0) visible = true;
            if (i === 0) { fadeHero(rect.bottom / height); return; }
            const entered = Math.min(1, Math.max(0, (height - rect.top) / height));
            // Without motion the view changes in one step, once a section is mostly in view.
            progress += rig.still ? Number(entered > 0.55) : entered;
            if (entered === 1) hold = Math.min(1, Math.max(0, -rect.top / rect.height));
        });
        if (rig.still && Math.round(progress) !== Math.round(rig.progress)) cut();
        rig.progress = progress;
        rig.hold = hold;

        const now = Math.min(STOPS.length - 1, Math.floor(progress + 0.001));
        if (now !== interval) {
            // Entering a new leg of the trip: turn the next planet, and plan its close-up map.
            const ahead = STOPS[Math.min(STOPS.length - 1, now >= interval ? now + 1 : now)];
            interval = now;
            world.face(ahead);
            wanted = [STOPS[now], ahead];
        }
        // Close-up maps wait until the trip begins, so the first view stays light.
        if (wanted && progress > 0.02) {
            wanted.forEach(world.loadDetail);
            wanted = null;
        }
        if (rig.focus && window.scrollY > height * 0.22) close({ keepFocus: true });
    };

    let cutTimer = 0;
    const cut = () => {
        root.classList.add('is-cutting');
        clearTimeout(cutTimer);
        cutTimer = setTimeout(() => root.classList.remove('is-cutting'), 190);
    };

    /* ---------- Drawing ---------- */
    const frame = (now) => {
        frameId = 0;
        if (destroyed) return;
        const dt = Math.min(0.1, (now - last) / 1000 || 0.016);
        last = now;
        readScroll();
        if (document.hidden || !visible) return;
        const frozen = paused || rig.still;
        const fading = calm.update(dt, { still: rig.still, focused: Boolean(rig.focus), away: travelling, gone: gone > 0.5 });
        world.update(dt, frozen);
        world.render();
        if (rig.shown < 0.6 && !rig.focus) interactions.draw();
        if (!frozen) world.quality.sample((now - settled) / 1000);
        settled = now;
        // When nothing moves, draw a few more frames to finish easing, then rest.
        idle = frozen && !rig.moving && !fading ? idle + 1 : 0;
        if (!frozen || idle < 8) request();
    };
    const request = () => { if (!frameId && !destroyed) frameId = requestAnimationFrame(frame); };
    const wake = () => { idle = 0; if (!frameId) { last = settled = performance.now(); request(); } };

    const calm = createCalm({ header: document.getElementById('site-header'), hero, stages, changed: () => wake() });
    const interactions = createInteractions({
        hero, world, wake,
        isOverview: () => !rig.focus && !travelling && rig.progress < 0.35,
        onSelect: (id) => select(id),
        onHover: (id) => { world.loadDetail(id); }
    });

    /*
     * Tell the camera how much room each text leaves. On upright screens (--upright in
     * home.css) that is the band between the top bar and the text; otherwise it is the
     * text's inner edge, from -1 (left of the screen) to 1 (right).
     */
    const readBands = () => {
        const height = host.clientHeight;
        const top = document.getElementById('site-header').offsetHeight * 0.5 / height;
        const band = (start, block, onRight) => {
            const box = block.getBoundingClientRect();
            return rig.upright ? { top, bottom: (start - 12) / height } : { edge: (onRight ? box.left : box.right) / host.clientWidth * 2 - 1 };
        };
        stages.forEach((stage, i) => {
            const copy = i ? stage.querySelector('.opening-copy') : hero.querySelector('.hero-copy');
            rig.bands[STOPS[i]] = i
                ? band(copy.firstElementChild.offsetTop, copy.querySelector('.intro'), stage.classList.contains('opening-right'))
                : band(copy.offsetTop, copy.querySelector('.hero-name'), false);
        });
        if (!panel.hidden) rig.bands.panel = band(panel.offsetTop, panel, panel.dataset.side === 'right');
    };

    /* Mobile browsers resize as their toolbar hides. Only a real change of shape rebuilds the view. */
    let shape = '';
    const resize = () => {
        const width = host.clientWidth;
        const height = host.clientHeight;
        const upright = getComputedStyle(hero).getPropertyValue('--upright').trim() === '1';
        const next = `${width}x${height}${upright}`;
        if (next !== shape) {
            shape = next;
            world.resize(width, height, upright);
            world.quality.reset();
        }
        readBands();
        calm.measure();
        interactions.measure();
        wake();
    };

    /* ---------- Choosing a planet ---------- */
    const flightTime = () => (rig.still ? 0 : 2.3);

    const describe = (id) => {
        const section = sections[STOPS.indexOf(id)];
        const link = interactions.links.get(id);
        const name = link.querySelector('span').firstChild.textContent.trim();
        part('place').replaceChildren(...[...section.querySelector('.place').childNodes].map((node) => node.cloneNode(true)));
        panel.style.setProperty('--accent', getComputedStyle(section).getPropertyValue('--accent'));
        document.getElementById('panel-title').textContent = name;
        part('lead').textContent = section.querySelector('h2').textContent;
        part('intro').textContent = section.querySelector('.intro').textContent;
        part('explore').textContent = `Explore ${name}`;
        part('explore').href = link.getAttribute('href');
        const index = STOPS.indexOf(id);
        for (const [key, step] of [['previous', -1], ['next', 1]]) {
            const other = STOPS[((index - 1 + step + STOPS.length - 1) % (STOPS.length - 1)) + 1];
            part(key).dataset.go = other;
            part(key).setAttribute('aria-label', `${key === 'next' ? 'Next' : 'Previous'}: ${interactions.links.get(other).querySelector('span').firstChild.textContent.trim()}`);
        }
        // The panel takes the side the planet leaves free.
        panel.dataset.side = section.querySelector('.opening').classList.contains('opening-right') ? 'right' : 'left';
    };

    const select = (id, { quiet = false } = {}) => {
        const wasOpen = Boolean(rig.focus);
        if (rig.focus === id) return;
        // The panel lives at the top of the page. Keyboard users can choose a planet from further down.
        if (window.scrollY > 0) window.scrollTo({ top: 0, behavior: 'instant' });
        interactions.clear();
        describe(id);
        panel.hidden = true;
        void panel.offsetWidth;      // restart the entrance
        panel.hidden = false;
        readBands();
        rig.zoomGoal = 1;
        rig.focus = id;
        if (rig.still) cut(); else rig.fly(wasOpen ? 2.5 : flightTime());
        world.face(id);
        world.loadDetail(id);
        root.classList.add('is-focused');
        interactions.links.forEach((link, key) => {
            if (key === id) link.setAttribute('aria-current', 'true'); else link.removeAttribute('aria-current');
        });
        if (!quiet) document.getElementById('panel-title').focus({ preventScroll: true });
        // The browser's Back button closes the panel.
        if (!wasOpen) history.pushState({ planet: true }, '');
        wake();
    };

    const close = ({ keepFocus = false, fromHistory = false } = {}) => {
        const id = rig.focus;
        if (!id) return;
        rig.zoomGoal = 1;
        rig.focus = null;
        if (rig.still) cut(); else rig.fly(flightTime());
        panel.hidden = true;
        root.classList.remove('is-focused');
        interactions.links.forEach((link) => link.removeAttribute('aria-current'));
        if (!keepFocus) {
            interactions.links.get(id).focus({ preventScroll: true });
            interactions.clear();
            status.textContent = 'Back at the solar system.';
        }
        if (!fromHistory && history.state?.planet) {
            // Going back restores the scroll position, so only do it when the visitor is still at the top.
            if (keepFocus) history.replaceState(null, ''); else history.back();
        }
        wake();
    };

    /* ---------- Travelling to a section ---------- */
    const travel = async (hash) => {
        const target = document.querySelector(hash);
        const index = sections.indexOf(target);
        if (index < 0 || rig.still) return false;
        if (travelling) return true;
        travelling = true;
        interactions.clear();
        root.classList.add('is-travelling');
        await wait(230);
        const from = rig.pose;
        const wasFocus = rig.focus;
        rig.focus = null;
        panel.hidden = true;
        root.classList.remove('is-focused');
        interactions.links.forEach((link) => link.removeAttribute('aria-current'));
        window.scrollTo({ top: target.offsetTop, behavior: 'instant' });
        readScroll();
        world.face(STOPS[index]);
        world.loadDetail(STOPS[index]);
        // Coming from this planet's own panel, the camera is already there.
        const arrived = wasFocus === STOPS[index];
        const goal = rig.stop(index, rig.b, 0);
        const distance = from.position.distanceTo(goal.position);
        const seconds = arrived ? 1.1 : Math.min(2.7, 1.5 + distance * 0.022);
        rig.fly(seconds);
        wake();
        if (location.hash !== hash) history.pushState(null, '', hash === '#home' ? location.pathname : hash);
        const heading = target.querySelector('h1, h2');
        heading.setAttribute('tabindex', '-1');
        heading.focus({ preventScroll: true });
        await wait(arrived ? 120 : seconds * 480);
        root.classList.replace('is-travelling', 'is-arriving');
        travelling = false;
        await wait(900);
        root.classList.remove('is-arriving');
        return true;
    };

    /* ---------- Controls ---------- */
    const setPaused = (value) => {
        paused = value;
        const button = hud.querySelector('[data-view="pause"]');
        button.setAttribute('aria-pressed', String(value));
        button.setAttribute('aria-label', value ? 'Resume motion' : 'Pause motion');
        root.classList.toggle('is-paused', value);
        wake();
    };
    const views = {
        in: () => { rig.zoomGoal = Math.max(0.58, rig.zoomGoal * 0.82); },
        out: () => { rig.zoomGoal = Math.min(1.5, rig.zoomGoal * 1.22); },
        reset: () => {
            rig.yawGoal = rig.pitchGoal = 0;
            rig.zoomGoal = 1;
            close({ keepFocus: true });
            status.textContent = 'View reset.';
        },
        pause: () => setPaused(!paused)
    };
    const listeners = new AbortController();
    const on = (target, type, handler, options = {}) => target.addEventListener(type, handler, { signal: listeners.signal, ...options });
    on(hud, 'click', (event) => {
        const name = event.target.closest('[data-view]')?.dataset.view;
        if (name) { views[name](); wake(); }
    });
    interactions.links.forEach((link, id) => on(link, 'click', (event) => {
        if (event.metaKey || event.ctrlKey || event.shiftKey) return;
        event.preventDefault();
        event.stopPropagation();
        select(id);
    }));
    on(part('close'), 'click', () => close());
    for (const key of ['previous', 'next']) on(part(key), 'click', (event) => { select(event.currentTarget.dataset.go); });
    on(document, 'keydown', (event) => {
        if (!rig.focus || event.defaultPrevented || event.metaKey || event.ctrlKey || event.altKey) return;
        if (document.querySelector('dialog[open], .assistant.is-open')) return;
        if (event.key === 'Escape') close();
        else if (event.key === 'ArrowRight') select(part('next').dataset.go);
        else if (event.key === 'ArrowLeft') select(part('previous').dataset.go);
        else return;
        event.preventDefault();
    });
    on(window, 'popstate', () => { if (rig.focus && !history.state?.planet) close({ fromHistory: true }); });
    on(window, 'scroll', wake, { passive: true });
    on(window, 'resize', resize, { passive: true });
    on(document, 'visibilitychange', () => { if (!document.hidden) { world.quality.reset(); wake(); } });
    on(reduced, 'change', () => { rig.still = reduced.matches; rig.flight = null; wake(); });
    on(canvas, 'webglcontextlost', (event) => { event.preventDefault(); destroy(); onLost?.(); });

    const destroy = () => {
        if (destroyed) return;
        destroyed = true;
        cancelAnimationFrame(frameId);
        listeners.abort();
        close({ keepFocus: true });
        calm.dispose();
        world.dispose();
        canvas.remove();
        hud.hidden = true;
        hero.querySelectorAll('.labels, .leader').forEach((element) => element.remove());
        hero.style.removeProperty('--gone');
        hero.classList.remove('is-gone');
        root.classList.remove('is-live', 'is-focused', 'is-travelling', 'is-arriving');
    };

    /* ---------- First light ---------- */
    hud.hidden = false;
    resize();
    // Text settles once its font arrives, which moves the bands.
    document.fonts?.ready.then(() => { if (!destroyed) { readBands(); wake(); } });
    readScroll();
    rig.shown = rig.progress;
    world.update(0.0001, true);
    if (!rig.still && rig.progress < 0.05) {
        // Open close to the Sun, then pull back until the whole system is in view.
        rig.pose.position.set(-7.5, 1.6, 12.5);
        rig.pose.fov = 46;
        rig.fly(3.6);
    }
    world.render();
    interactions.measure();
    interactions.draw();
    root.classList.add('is-live');
    wake();

    return { world, travel, select, close, setPaused, destroy, wake, get paused() { return paused; }, get still() { return rig.still; } };
}
