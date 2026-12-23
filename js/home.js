/* Home page: starts the 3D system, routes section links through it, and wires up each section. */
import { startContactForm } from './contact.js';
import { drawSky } from './constellation.js';
import { startGithub } from './github.js';

const root = document.documentElement;
const host = document.getElementById('space');
const hero = document.getElementById('home');
let explorer = null;

/* ---------- 3D ---------- */
const MODULES = ['index', 'config', 'calm', 'interactions', 'quality', 'scene', 'belt', 'camera', 'orbits', 'planets', 'post', 'sky', 'sun', 'glsl'];

const useStills = () => {
    root.classList.remove('is-live');
    root.classList.add('no-3d');
};

const startExplorer = async () => {
    // Ask for every module at once instead of discovering them level by level.
    for (const file of [...MODULES.map((name) => `js/explorer/${name}.js`), 'assets/vendor/three-0.188.0.js']) {
        const link = document.createElement('link');
        link.rel = 'modulepreload';
        link.href = file;
        document.head.append(link);
    }
    try {
        const { createExplorer } = await import('./explorer/index.js');
        explorer = await createExplorer({ host, hero, onLost: () => { explorer = null; useStills(); } });
        if (!explorer) useStills();
        else if (belt.count) lightBelt(belt.count, belt.year);
    } catch (error) {
        console.warn('The 3D view could not start, so stills are shown instead.', error);
        useStills();
    }
    document.dispatchEvent(new CustomEvent('explorer:ready'));
};

/* Text and layout come first. The scene starts once they are on screen. */
const soon = window.requestIdleCallback ? (task) => requestIdleCallback(task, { timeout: 900 }) : (task) => setTimeout(task, 200);
const begin = () => requestAnimationFrame(() => soon(startExplorer));
if (document.readyState === 'complete') begin(); else addEventListener('load', begin, { once: true });

/* ---------- Section links ---------- */
document.addEventListener('click', async (event) => {
    const link = event.target.closest('a[href^="#"]');
    if (!link || event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || link.classList.contains('skip-link')) return;
    const hash = link.getAttribute('href');
    if (!explorer || hash.length < 2) return;
    if (document.querySelector(hash)?.matches('.hero, .chapter')) {
        if (explorer.still) return;
        event.preventDefault();
        await explorer.travel(hash);
    }
});

const menuLinks = [...document.querySelectorAll('.site-nav a[href^="#"]')];
const chapters = menuLinks.map((link) => document.querySelector(link.getAttribute('href')));
let current = '';
const spy = () => {
    const line = window.innerHeight * 0.45;
    const active = chapters.filter((section) => section.getBoundingClientRect().top <= line).at(-1)?.id || '';
    if (active === current) return;
    current = active;
    menuLinks.forEach((link) => {
        if (link.getAttribute('href') === `#${active}`) link.setAttribute('aria-current', 'location');
        else link.removeAttribute('aria-current');
    });
};
addEventListener('scroll', () => requestAnimationFrame(spy), { passive: true });
spy();

/* ---------- Contact moons: pointing at a contact highlights its moon ---------- */
document.querySelectorAll('[data-moon]').forEach((item) => {
    const moon = item.dataset.moon;
    for (const type of ['pointerenter', 'focusin']) item.addEventListener(type, () => explorer?.world.planets.point(moon));
    for (const type of ['pointerleave', 'focusout']) item.addEventListener(type, () => explorer?.world.planets.point(null));
});

/* ---------- Timeline: pointing at a role lights its bar ---------- */
document.querySelectorAll('.role').forEach((role) => {
    const bar = document.querySelector(`[data-role="${role.id.replace('role-', '')}"]`);
    if (!bar) return;
    role.addEventListener('pointerenter', () => bar.classList.add('is-lit'));
    role.addEventListener('pointerleave', () => bar.classList.remove('is-lit'));
});

/* ---------- The belt shows this year's contributions ---------- */
const belt = { count: 0, year: 0 };
const lightBelt = (count, year) => {
    belt.count = count;
    belt.year = year;
    if (!count) return;
    const text = document.getElementById('belt-count');
    const lit = explorer ? explorer.world.belt.light(count) : 0;
    explorer?.wake();
    const number = document.createElement('strong');
    number.textContent = count.toLocaleString('en-US');
    const note = lit === count ? ' Each lit rock in the belt is one of them.' : lit > 0 ? ` ${lit.toLocaleString('en-US')} of them are lit in the belt.` : '';
    text.replaceChildren(number, `contributions in ${year}.${note}`);
    text.classList.add('is-in');
};

drawSky(document.getElementById('sky'));
startGithub(document.getElementById('github'), { onContributions: lightBelt });
startContactForm(document.getElementById('contact-form'));
