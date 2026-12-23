/* Runs on every page: theme, menu, reading progress, copy buttons, search and the assistant. */
const root = document.documentElement;
const base = new URL('../', import.meta.url);
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
window.__siteReady = true;

/* ---------- Theme of the reading sections ---------- */
const themeButtons = [...document.querySelectorAll('[data-theme-toggle]')];
const applyTheme = (theme) => {
    root.setAttribute('data-theme', theme);
    themeButtons.forEach((button) => button.setAttribute('aria-label', `Use ${theme === 'light' ? 'dark' : 'light'} reading sections`));
};
export const toggleTheme = () => {
    const theme = root.getAttribute('data-theme') === 'light' ? 'dark' : 'light';
    applyTheme(theme);
    try { localStorage.setItem('theme', theme); } catch (error) { /* storage blocked: the choice lasts for this page */ }
};
applyTheme(root.getAttribute('data-theme') === 'light' ? 'light' : 'dark');
themeButtons.forEach((button) => button.addEventListener('click', toggleTheme));

/* ---------- Header and reading progress ---------- */
const header = document.getElementById('site-header');
const isHome = document.body.classList.contains('home');
let queued = false;
const readPage = () => {
    queued = false;
    const range = root.scrollHeight - window.innerHeight;
    header?.style.setProperty('--read', range > 0 ? Math.min(1, window.scrollY / range).toFixed(4) : '0');
    header?.classList.toggle('is-solid', window.scrollY > (isHome ? window.innerHeight * 0.6 : 20));
};
const queueRead = () => { if (!queued) { queued = true; requestAnimationFrame(readPage); } };
addEventListener('scroll', queueRead, { passive: true });
addEventListener('resize', queueRead, { passive: true });
readPage();

/* ---------- Small-screen menu ---------- */
const menuButton = document.querySelector('.menu-toggle');
const menu = document.getElementById('site-nav');
const setMenu = (open, { focus = true } = {}) => {
    if (!menu || !menuButton || (menuButton.getAttribute('aria-expanded') === 'true') === open) return;
    menu.classList.toggle('is-open', open);
    menuButton.setAttribute('aria-expanded', String(open));
    menuButton.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
    root.classList.toggle('has-menu', open);
    for (const element of document.querySelectorAll('main, .site-footer, .assistant')) element.toggleAttribute('inert', open);
    if (open) menu.querySelector('a').focus({ preventScroll: true });
    else if (focus) menuButton.focus({ preventScroll: true });
};
menuButton?.addEventListener('click', () => setMenu(menuButton.getAttribute('aria-expanded') !== 'true'));
menu?.addEventListener('click', (event) => { if (event.target.closest('a')) setMenu(false, { focus: false }); });
addEventListener('keydown', (event) => { if (event.key === 'Escape') setMenu(false); });
matchMedia('(min-width: 1041px)').addEventListener('change', () => setMenu(false, { focus: false }));

/* ---------- Reveal on scroll ---------- */
const reveals = [...document.querySelectorAll('[data-reveal], [data-span]')];
if (root.classList.contains('motion') && 'IntersectionObserver' in window) {
    const observer = new IntersectionObserver((entries) => {
        for (const entry of entries) {
            if (!entry.isIntersecting) continue;
            entry.target.classList.add('is-in');
            observer.unobserve(entry.target);
        }
    }, { rootMargin: '0px 0px -7% 0px', threshold: 0.06 });
    reveals.forEach((element) => observer.observe(element));
}
reduced.addEventListener('change', () => { if (reduced.matches) root.classList.remove('motion'); });

/* ---------- Copy buttons ---------- */
document.addEventListener('click', async (event) => {
    const button = event.target.closest('[data-copy]');
    if (!button) return;
    const label = button.getAttribute('aria-label');
    let copied = true;
    try { await navigator.clipboard.writeText(button.dataset.copy); } catch (error) { copied = false; }
    button.setAttribute('aria-label', copied ? 'Copied' : 'Copying is blocked in this browser');
    button.classList.toggle('is-copied', copied);
    button.querySelector('use')?.setAttribute('href', `${new URL('assets/icons.svg', base).pathname}#${copied ? 'check' : 'copy'}`);
    setTimeout(() => {
        button.setAttribute('aria-label', label);
        button.classList.remove('is-copied');
        button.querySelector('use')?.setAttribute('href', `${new URL('assets/icons.svg', base).pathname}#copy`);
    }, 1900);
});

document.querySelectorAll('[data-year]').forEach((element) => { element.textContent = String(new Date().getFullYear()); });
document.querySelectorAll('[data-print]').forEach((button) => button.addEventListener('click', () => print()));

/* ---------- Search and jump (Ctrl or Command K) ---------- */
if (/Mac|iPhone|iPad/.test(navigator.platform)) document.querySelectorAll('.tool-key').forEach((key) => { key.textContent = '⌘ K'; });
let palette;
const openPalette = async () => {
    palette ??= import('./palette.js').then((module) => module.createPalette({ base, toggleTheme }));
    (await palette).open();
};
document.querySelectorAll('[data-open-palette]').forEach((button) => button.addEventListener('click', openPalette));
addEventListener('keydown', (event) => {
    if ((event.metaKey || event.ctrlKey) && !event.shiftKey && !event.altKey && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        openPalette();
    }
});

/* ---------- Portfolio assistant ---------- */
const later = window.requestIdleCallback ? (task) => requestIdleCallback(task, { timeout: 2500 }) : (task) => setTimeout(task, 600);
const loadAssistant = () => later(() => import('./assistant/assistant-ui.js').then((module) => module.mountAssistant({ base })));
if (document.readyState === 'complete') loadAssistant(); else addEventListener('load', loadAssistant, { once: true });
