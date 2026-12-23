/*
 * The skills sky. Each star is a skill; each place where the skills were used
 * joins its own stars into a constellation. The plain lists below it on the page
 * hold the same information.
 *
 * To add a skill: give it a star with a position for wide and narrow screens,
 * then add its key to every place that uses it, in the order the line should run.
 * A line may pass a star twice; it is drawn once.
 */
const STARS = {
    // Positions on a 1100 x 470 (wide) and a 360 x 520 (tall) sky. The label goes to the right unless a side is given.
    moodle: { name: 'Moodle', wide: [235, 117, 'left'], tall: [92, 70, 'left'], size: 6 },
    php: { name: 'PHP', wide: [432, 186], tall: [196, 122], size: 6 },
    mysql: { name: 'MySQL', wide: [270, 306, 'left'], tall: [140, 239], size: 6 },
    reporting: { name: 'SQL reporting', wide: [148, 202, 'left'], tall: [121, 133, 'left'], size: 3.5 },
    schema: { name: 'Schema design', wide: [222, 422], tall: [64, 250, 'top'], size: 3.5 },
    tuning: { name: 'Query tuning', wide: [415, 365], tall: [156, 300, 'left'], size: 3.5 },
    docker: { name: 'Docker', wide: [477, 63], tall: [280, 44], size: 4.5 },
    js: { name: 'JavaScript', wide: [535, 272, 'left'], tall: [240, 285], size: 6 },
    git: { name: 'Git & GitHub', wide: [550, 388, 'left'], tall: [246, 391], size: 4.5 },
    actions: { name: 'GitHub Actions', wide: [691, 438, 'left'], tall: [130, 440, 'left'], size: 3 },
    html: { name: 'HTML5', wide: [707, 354], tall: [206, 338, 'left'], size: 4 },
    css: { name: 'CSS3', wide: [717, 178], tall: [246, 233, 'top'], size: 4 },
    jquery: { name: 'jQuery', wide: [832, 261], tall: [282, 199], size: 4 },
    bootstrap: { name: 'Bootstrap', wide: [905, 336], tall: [232, 142], size: 3.5 },
    csharp: { name: 'C#', wide: [890, 86], tall: [143, 181, 'top'], size: 4.5 },
    mvc: { name: '.NET MVC', wide: [980, 172], tall: [44, 157, 'bottom'], size: 4.5 },
    sqlserver: { name: 'SQL Server', wide: [641, 86, 'left'], tall: [116, 271, 'left'], size: 4.5 },
    linux: { name: 'Linux', wide: [806, 422], tall: [40, 396], size: 3.5 },
    aws: { name: 'AWS EC2', wide: [944, 444], tall: [58, 470], size: 3.5 },
    rest: { name: 'REST APIs', wide: [84, 60], tall: [170, 30], size: 3 },
    java: { name: 'Java', wide: [1011, 51, 'left'], tall: [192, 492, 'left'], size: 3 }
};

/* Only skills backed by the role descriptions or the linked repositories. */
const PLACES = {
    aerobay: {
        path: ['schema', 'mysql', 'tuning', 'mysql', 'reporting', 'moodle', 'php', 'mysql', 'php', 'js', 'git'],
        note: 'AeroBay, 2026 to present: Moodle, PHP, MySQL and JavaScript, with schema design, query tuning and SQL reporting.'
    },
    techpile: {
        path: ['sqlserver', 'csharp', 'mvc', 'bootstrap', 'jquery', 'csharp', 'jquery', 'js'],
        note: 'Techpile, 2024: C#, .NET MVC and SQL Server, with JavaScript, jQuery and Bootstrap on the front end.'
    },
    docker: {
        path: ['mysql', 'php', 'docker', 'moodle', 'php'],
        note: 'Moodle in Docker: PHP 8.3 and MySQL 8.0 containers that run a Moodle codebase locally.'
    },
    portfolio: {
        path: ['git', 'html', 'js', 'css'],
        note: 'This portfolio: HTML, CSS and JavaScript with Three.js, published from GitHub.'
    }
};

/* Where a label sits next to a star of a given size. */
const LABEL = {
    right: (size) => [size + 9, 5, 'start'],
    left: (size) => [-size - 9, 5, 'end'],
    top: (size) => [0, -size - 11, 'middle'],
    bottom: (size) => [0, size + 21, 'middle']
};

const SVG = 'http://www.w3.org/2000/svg';
const make = (name, attributes, parent) => {
    const element = document.createElementNS(SVG, name);
    for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
    parent?.append(element);
    return element;
};

export function drawSky(sky) {
    if (!sky) return;
    const map = sky.querySelector('.sky-map');
    const note = sky.querySelector('.sky-note');
    const buttons = [...sky.querySelectorAll('[data-place]')];
    const narrow = matchMedia('(max-width: 700px)');
    let chosen = 'aerobay';
    let stars = {};
    let lines;

    const show = (place) => {
        chosen = place;
        buttons.forEach((button) => button.setAttribute('aria-pressed', String(button.dataset.place === place)));
        note.textContent = PLACES[place].note;
        const { path } = PLACES[place];
        const layout = narrow.matches ? 'tall' : 'wide';
        lines.replaceChildren();
        const drawn = new Set();
        for (let i = 1; i < path.length; i += 1) {
            const pair = [path[i - 1], path[i]].sort().join();
            if (drawn.has(pair)) continue;
            drawn.add(pair);
            const [x1, y1] = STARS[path[i - 1]][layout];
            const [x2, y2] = STARS[path[i]][layout];
            const length = Math.hypot(x2 - x1, y2 - y1);
            // Stop short of each star so the line never touches it.
            const gap = 13 / length;
            const line = make('path', {
                class: 'sky-line', pathLength: 1,
                d: `M${x1 + (x2 - x1) * gap} ${y1 + (y2 - y1) * gap}L${x2 - (x2 - x1) * gap} ${y2 - (y2 - y1) * gap}`
            }, lines);
            line.style.animationDelay = `${(drawn.size - 1) * 0.09}s`;
        }
        for (const [key, star] of Object.entries(stars)) star.classList.toggle('is-lit', path.includes(key));
    };

    const describe = (key) => {
        const used = buttons.filter((button) => PLACES[button.dataset.place].path.includes(key)).map((button) => button.textContent.trim());
        note.textContent = used.length ? `${STARS[key].name}: used at ${used.join(', ').replace(/, ([^,]*)$/, ' and $1')}.` : `${STARS[key].name}: part of the wider toolkit.`;
    };

    const draw = () => {
        const layout = narrow.matches ? 'tall' : 'wide';
        const [width, height] = narrow.matches ? [360, 520] : [1100, 470];
        const svg = make('svg', { viewBox: `0 0 ${width} ${height}` });
        lines = make('g', {}, svg);
        stars = {};
        for (const [key, star] of Object.entries(STARS)) {
            const [x, y, side = 'right'] = star[layout];
            const size = narrow.matches ? star.size * 0.8 : star.size;
            const group = make('g', { class: 'star', transform: `translate(${x} ${y})` }, svg);
            make('circle', { class: 'halo', r: size * 3.4 }, group);
            make('circle', { r: size }, group);
            // Invisible, but easier to point at than the star itself.
            make('circle', { r: 22, class: 'reach' }, group);
            const [dx, dy, anchor] = LABEL[side](size);
            const text = make('text', { x: dx, y: dy, 'text-anchor': anchor }, group);
            text.textContent = star.name;
            group.addEventListener('pointerenter', () => describe(key));
            group.addEventListener('pointerleave', () => { note.textContent = PLACES[chosen].note; });
            stars[key] = group;
        }
        map.replaceChildren(svg);
        show(chosen);
    };

    buttons.forEach((button) => button.addEventListener('click', () => show(button.dataset.place)));
    narrow.addEventListener('change', draw);
    sky.hidden = false;
    draw();

    // Draw the first constellation when it scrolls into view, not before.
    if ('IntersectionObserver' in window) {
        new IntersectionObserver((entries, observer) => {
            if (!entries.some((entry) => entry.isIntersecting)) return;
            observer.disconnect();
            show(chosen);
        }, { threshold: 0.35 }).observe(map);
    }
}
