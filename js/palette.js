/*
 * Search and jump: Ctrl K (Command K on a Mac) opens a list of every section,
 * project, link and action. Anything it cannot find can be passed to the assistant.
 */
const SVG = 'http://www.w3.org/2000/svg';

const PLACES = [
    ['Home', 'sun', '#home', 'The Sun', 'start top intro solar system'],
    ['About', 'mercury', '#about', 'Mercury', 'profile bio who approach'],
    ['Experience', 'venus', '#experience', 'Venus', 'work jobs career aerobay techpile internship timeline'],
    ['Skills', 'earth', '#skills', 'Earth', 'technologies stack php moodle mysql constellation'],
    ['Projects', 'mars', '#projects', 'Mars', 'work portfolio code'],
    ['Education', 'mars', '#education', '', 'degree btech college university study'],
    ['Certifications', 'mars', '#credentials', '', 'certificates ibm octanet codtech'],
    ['GitHub activity', 'belt', '#github', 'Asteroid belt', 'contributions commits repositories'],
    ['Contact', 'jupiter', '#contact', 'Jupiter', 'email phone whatsapp message hire'],
    ['Résumé', 'right', 'resume.html', '', 'cv resume print pdf download']
];
const PROJECTS = [
    ['Moodle LMS Customization Platform', 'projects/moodle-lms.html', 'php plugins aerobay', 'LMS-AeroBay'],
    ['Learning Management System', 'projects/techpile-lms.html', 'asp.net mvc c# sql server techpile dotnet', 'LMS-by-Techpile'],
    ['Moodle Docker Environment', 'projects/moodle-docker.html', 'containers compose mysql php', 'aerobay-lms-docker'],
    ['This Portfolio', 'projects/portfolio.html', 'three.js webgl 3d how built', 'angad64553.github.io']
];
const EMAIL = 'angad64553@gmail.com';

export async function createPalette({ base, toggleTheme }) {
    const root = document.documentElement;
    const at = (path) => new URL(path, base).href;
    const isHome = document.body.classList.contains('home');
    const make = (tag, className, text) => {
        const element = document.createElement(tag);
        if (className) element.className = className;
        if (text) element.textContent = text;
        return element;
    };
    const icon = (name) => {
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('class', 'icon');
        svg.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS(SVG, 'use');
        use.setAttribute('href', `${new URL('assets/icons.svg', base).pathname}#${name}`);
        svg.append(use);
        return svg;
    };
    await new Promise((resolve) => {
        const sheet = Object.assign(make('link'), { rel: 'stylesheet', href: at('css/palette.css'), onload: resolve, onerror: resolve });
        document.head.append(sheet);
    });

    /* ---------- What the list offers ---------- */
    const go = (href) => () => {
        const link = isHome && href.startsWith('#') ? document.querySelector(`a[href="${href}"]`) : null;
        if (link) link.click(); else location.href = at(href);
    };
    const visit = (href) => () => window.open(href, '_blank', 'noopener');
    const assistant = async (question) => {
        const { mountAssistant } = await import('./assistant/assistant-ui.js');
        (await mountAssistant({ base })).open(question);
    };
    const pauseButton = () => (root.classList.contains('is-live') ? document.querySelector('[data-view="pause"]') : null);
    const items = () => [
        ...PLACES.map(([label, symbol, href, note, words]) => ({ group: 'Go to', label, symbol, note, words, run: go(href) })),
        ...PROJECTS.map(([label, href, words]) => ({ group: 'Projects', label, symbol: 'right', words: `project ${words}`, run: go(href) })),
        ...PROJECTS.map(([, , words, repo]) => ({ group: 'Code on GitHub', label: repo, symbol: 'github', words: `code repository source ${words}`, run: visit(`https://github.com/angad64553/${repo}`) })),
        { group: 'Contact', label: 'Copy email address', symbol: 'copy', note: EMAIL, words: 'mail contact', keep: true, run: async (row) => {
            let text = 'Copied';
            try { await navigator.clipboard.writeText(EMAIL); } catch (error) { text = 'Copying is blocked here'; }
            row.querySelector('small').textContent = text;
        } },
        { group: 'Contact', label: 'Email Angad', symbol: 'mail', words: 'contact message', run: () => { location.href = `mailto:${EMAIL}`; } },
        { group: 'Contact', label: 'WhatsApp', symbol: 'whatsapp', words: 'contact phone chat message', run: visit('https://wa.me/917052478516') },
        { group: 'Contact', label: 'LinkedIn', symbol: 'linkedin', words: 'contact social profile', run: visit('https://www.linkedin.com/in/angad-sharma-64553-') },
        { group: 'Actions', label: 'Ask the assistant', symbol: 'chat', words: 'chat bot help question', run: () => assistant() },
        { group: 'Actions', label: `Use ${root.getAttribute('data-theme') === 'light' ? 'dark' : 'light'} reading sections`, symbol: 'day', words: 'theme dark light mode', run: toggleTheme },
        ...(pauseButton() ? [{ group: 'Actions', label: root.classList.contains('is-paused') ? 'Resume motion' : 'Pause motion', symbol: root.classList.contains('is-paused') ? 'play' : 'pause', words: 'stop animation 3d', run: () => pauseButton().click() }] : [])
    ];

    /* ---------- Structure ---------- */
    const dialog = make('dialog', 'palette');
    dialog.setAttribute('aria-label', 'Search and jump');
    const field = make('div', 'palette-field');
    const input = Object.assign(make('input'), { type: 'text', placeholder: 'Search sections, projects and actions', autocomplete: 'off', spellcheck: false });
    for (const [name, value] of [['role', 'combobox'], ['aria-expanded', 'true'], ['aria-controls', 'palette-list'], ['aria-autocomplete', 'list'], ['aria-label', 'Search sections, projects and actions'], ['enterkeyhint', 'go']]) input.setAttribute(name, value);
    const cancel = make('button', 'palette-close', matchMedia('(pointer: coarse)').matches ? 'Close' : 'Esc');
    cancel.type = 'button';
    cancel.setAttribute('aria-label', 'Close search');
    field.append(icon('search'), input, cancel);
    const list = make('div', 'palette-list');
    list.id = 'palette-list';
    list.setAttribute('role', 'listbox');
    list.setAttribute('aria-label', 'Results');
    dialog.append(field, list);
    document.body.append(dialog);

    /* ---------- Searching ---------- */
    let all = [];
    let rows = [];
    let active = 0;
    const plain = (text) => text.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '');
    const search = (query) => {
        const words = plain(query).split(/\s+/).filter(Boolean);
        if (!words.length) return all;
        return all.map((item, order) => {
            const label = plain(item.label);
            const rest = plain(`${item.note || ''} ${item.words || ''} ${item.group}`);
            let score = 0;
            for (const word of words) {
                if (label.startsWith(word)) score += 6;
                else if (label.includes(` ${word}`)) score += 4;
                else if (label.includes(word)) score += 3;
                else if (` ${rest}`.includes(` ${word}`)) score += 2;
                else return null;
            }
            return { item, score, order };
        }).filter(Boolean).sort((a, b) => b.score - a.score || a.order - b.order).map(({ item }) => item);
    };
    const mark = (index) => {
        active = (index + rows.length) % rows.length;
        rows.forEach(({ row }, i) => row.setAttribute('aria-selected', String(i === active)));
        input.setAttribute('aria-activedescendant', rows[active].row.id);
        rows[active].row.scrollIntoView({ block: 'nearest' });
    };
    const run = async ({ item, row }) => {
        if (item.keep) { await item.run(row); return; }
        dialog.close();
        // Let focus return to the page before moving on.
        requestAnimationFrame(() => item.run(row));
    };
    const draw = () => {
        const query = input.value.trim();
        const found = search(query);
        if (query) found.push({ group: 'Not here?', label: `Ask the assistant: “${query}”`, symbol: 'chat', run: () => assistant(query) });
        list.replaceChildren();
        rows = [];
        const groups = new Map();
        for (const item of found) {
            // While searching, the best match comes first; groups follow in that order.
            if (!groups.has(item.group)) {
                const group = make('div', 'palette-group');
                group.setAttribute('role', 'group');
                const heading = make('p', '', item.group);
                heading.id = `palette-group-${groups.size}`;
                group.setAttribute('aria-labelledby', heading.id);
                group.append(heading);
                list.append(group);
                groups.set(item.group, group);
            }
            const row = make('div', 'palette-row');
            row.setAttribute('role', 'option');
            row.append(icon(item.symbol), make('span', '', item.label), make('small', '', item.note || ''));
            groups.get(item.group).append(row);
            rows.push({ item, row });
        }
        rows = [...list.querySelectorAll('.palette-row')].map((row) => rows.find((entry) => entry.row === row));
        rows.forEach((entry, i) => {
            entry.row.id = `palette-row-${i}`;
            entry.row.addEventListener('pointermove', () => { if (active !== i) mark(i); });
            entry.row.addEventListener('click', () => run(entry));
        });
        mark(0);
        list.scrollTop = 0;
    };

    input.addEventListener('input', draw);
    dialog.addEventListener('keydown', (event) => {
        if (event.key === 'ArrowDown') mark(active + 1);
        else if (event.key === 'ArrowUp') mark(active - 1);
        else if (event.key === 'Enter' && event.target === input) run(rows[active]);
        else return;
        event.preventDefault();
    });
    cancel.addEventListener('click', () => dialog.close());
    dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });

    return {
        open() {
            if (dialog.open) { dialog.close(); return; }
            all = items();
            input.value = '';
            dialog.showModal();
            draw();
            input.focus();
        }
    };
}
