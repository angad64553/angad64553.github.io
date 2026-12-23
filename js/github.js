/*
 * Live GitHub activity. Every number on the page comes from a response; when one
 * is missing, the page shows a dash instead of a guess.
 *
 * Repositories are the ones listed in index.html (`data-repo`). To show another
 * one, add it there.
 */
const HOUR = 3600e3;
const FRESH = HOUR / 12;       // reuse a stored answer for five minutes
const FALLBACK = 24 * HOUR;    // and for a day if GitHub cannot be reached

const number = new Intl.NumberFormat('en-US');
const longDate = new Intl.DateTimeFormat('en', { weekday: 'long', month: 'long', day: 'numeric', year: 'numeric' });
const month = new Intl.DateTimeFormat('en', { month: 'short' });
const ago = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });
const isoDay = (date) => `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
const plural = (count, word) => `${number.format(count)} ${word}${count === 1 ? '' : 's'}`;

function createStore(prefix) {
    const read = (url) => {
        try {
            const saved = JSON.parse(localStorage.getItem(prefix + url));
            return saved?.at && saved.data ? saved : null;
        } catch (error) { return null; }
    };
    const write = (url, data, etag) => {
        try { localStorage.setItem(prefix + url, JSON.stringify({ at: Date.now(), etag, data })); } catch (error) { /* works without storage */ }
    };
    return async (url, { headers = {}, trim = (data) => data, force = false } = {}) => {
        const saved = read(url);
        const age = saved ? Date.now() - saved.at : Infinity;
        if (!force && age < FRESH) return saved.data;
        try {
            const response = await fetch(url, {
                cache: 'no-cache',
                signal: AbortSignal.timeout(10000),
                headers: saved?.etag ? { ...headers, 'If-None-Match': saved.etag } : headers
            });
            if (response.status === 304 && saved) { write(url, saved.data, saved.etag); return saved.data; }
            if (!response.ok) throw new Error(`HTTP ${response.status}`);
            const data = trim(await response.json());
            write(url, data, response.headers.get('etag') || '');
            return data;
        } catch (error) {
            if (age < FALLBACK) return saved.data;
            throw error;
        }
    };
}

function relative(value) {
    const seconds = (new Date(value) - Date.now()) / 1000;
    const units = [['year', 31536000], ['month', 2592000], ['week', 604800], ['day', 86400], ['hour', 3600], ['minute', 60]];
    const [unit, size] = units.find(([, length]) => Math.abs(seconds) >= length) || ['second', 1];
    return ago.format(Math.round(seconds / size), unit);
}

/* Days in a row with a contribution, counting back from today (or yesterday, if today is still empty). */
export function currentStreak(days, today = isoDay(new Date())) {
    let index = days.findIndex((day) => day.date === today);
    if (index < 0) return 0;
    if (!days[index].count) index -= 1;
    let streak = 0;
    while (index >= 0 && days[index].count > 0) { streak += 1; index -= 1; }
    return streak;
}

export function startGithub(section, { onContributions } = {}) {
    if (!section) return;
    const user = encodeURIComponent(section.dataset.githubUser);
    const board = section.querySelector('#github-dashboard');
    const get = createStore(`github:v3:${user}:`);
    const listed = new Map([...section.querySelectorAll('[data-repo]')].map((item) => [item.dataset.repo, item]));
    const byId = (id) => document.getElementById(id);
    const setText = (id, value) => { byId(id).textContent = value; };
    const headers = { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' };
    let loadedAt = 0;
    let loading = false;

    const tip = document.createElement('div');
    tip.className = 'day-tip';
    tip.setAttribute('aria-hidden', 'true');
    document.body.append(tip);

    const drawCalendar = (days, year, total) => {
        const calendar = byId('calendar');
        const grid = calendar.querySelector('.calendar-days');
        const months = calendar.querySelector('.calendar-months');
        const today = isoDay(new Date());
        const lead = new Date(year, 0, 1).getDay();
        const cells = document.createDocumentFragment();
        for (let i = 0; i < lead; i += 1) cells.append(Object.assign(document.createElement('i'), { className: 'day is-empty' }));
        for (const day of days) {
            const cell = document.createElement('i');
            cell.className = 'day';
            cell.dataset.level = day.level;
            cell.dataset.day = day.date;
            if (total !== null) cell.dataset.count = day.count;
            if (day.date === today) cell.classList.add('is-today');
            if (day.date > today) cell.classList.add('is-future');
            cells.append(cell);
        }
        grid.replaceChildren(cells);
        months.replaceChildren(...Array.from({ length: 12 }, (_, i) => {
            const label = document.createElement('span');
            const dayOfYear = Math.round((new Date(year, i, 1, 12) - new Date(year, 0, 1, 12)) / 86400e3);
            label.textContent = month.format(new Date(year, i, 1));
            label.style.gridColumn = `${Math.floor((lead + dayOfYear) / 7) + 1} / span 4`;
            label.style.gridRow = '1';
            return label;
        }));
        grid.setAttribute('aria-label', total === null ? `Contribution calendar for ${year}, not loaded` : `${plural(total, 'contribution')} in ${year}`);
        // On narrow screens, start at the recent end.
        const scroller = calendar.querySelector('.calendar-scroll');
        const now = grid.querySelector('.is-today');
        if (now) scroller.scrollLeft = now.offsetLeft - scroller.clientWidth + 60;
    };

    byId('calendar').addEventListener('pointerover', (event) => {
        const cell = event.target.closest('[data-day]');
        if (!cell || cell.classList.contains('is-future') || !cell.dataset.count) { tip.classList.remove('is-shown'); return; }
        tip.textContent = `${plural(Number(cell.dataset.count), 'contribution')}, ${longDate.format(new Date(`${cell.dataset.day}T12:00:00`))}`;
        const box = cell.getBoundingClientRect();
        const x = Math.min(innerWidth - tip.offsetWidth - 10, Math.max(10, box.left + box.width / 2 - tip.offsetWidth / 2));
        tip.style.transform = `translate(${x}px, ${box.top - tip.offsetHeight - 9}px)`;
        tip.classList.add('is-shown');
    });
    byId('calendar').addEventListener('pointerleave', () => tip.classList.remove('is-shown'));
    addEventListener('scroll', () => tip.classList.remove('is-shown'), { passive: true });

    const showProfile = (profile) => {
        setText('github-name', profile.name || profile.login);
        setText('github-handle', `@${profile.login}`);
        setText('github-repos', number.format(profile.repos));
        const avatar = byId('github-avatar');
        avatar.src = `${profile.avatar}${profile.avatar.includes('?') ? '&' : '?'}s=112`;
        avatar.hidden = false;
    };

    const fullYear = (year, known = new Map()) => {
        const days = [];
        for (const day = new Date(year, 0, 1, 12); day.getFullYear() === year; day.setDate(day.getDate() + 1)) {
            const date = isoDay(day);
            days.push(known.get(date) || { date, count: 0, level: 0 });
        }
        return days;
    };

    const showContributions = ({ days: source, total: reported }, year) => {
        const days = fullYear(year, new Map(source.map((day) => [day.date, day])));
        const total = Number.isFinite(reported) ? reported : days.reduce((sum, day) => sum + day.count, 0);
        setText('contribution-label', `Contributions in ${year}`);
        setText('github-total', number.format(total));
        setText('github-streak', number.format(currentStreak(days)));
        drawCalendar(days, year, total);
        onContributions?.(total, year);
    };

    /* Adds stars and the last update to the listed repositories, most recent first. */
    const showRepositories = (repos) => {
        const found = repos.filter((repo) => listed.has(repo.name)).sort((a, b) => new Date(b.pushed) - new Date(a.pushed));
        for (const repo of found) {
            const item = listed.get(repo.name);
            const detail = item.querySelector('span');
            detail.dataset.kind ??= detail.textContent;
            detail.textContent = [detail.dataset.kind, repo.stars ? plural(repo.stars, 'star') : '', `updated ${relative(repo.pushed)}`].filter(Boolean).join(', ');
            item.parentElement.append(item);
        }
    };

    const showCommit = (commit) => {
        setText('latest-commit-message', commit.message);
        setText('latest-commit-repo', commit.repo);
        const time = byId('latest-commit-time');
        time.dateTime = commit.date;
        time.textContent = relative(commit.date);
        time.title = longDate.format(new Date(commit.date));
    };

    const load = async (force = false) => {
        if (loading) return;
        loading = true;
        board.setAttribute('aria-busy', 'true');
        const year = new Date().getFullYear();
        const api = 'https://api.github.com';
        const steps = [
            get(`${api}/users/${user}`, { headers, force, trim: (d) => ({ login: d.login, name: d.name, repos: d.public_repos, avatar: d.avatar_url }) }).then(showProfile),
            get(`${api}/users/${user}/repos?per_page=100&sort=updated`, { headers, force, trim: (d) => d.filter((r) => listed.has(r.name)).map((r) => ({ name: r.name, stars: r.stargazers_count, pushed: r.pushed_at })) }).then(showRepositories),
            get(`https://github-contributions-api.jogruber.de/v4/${user}?y=${year}`, { force, trim: (d) => ({ total: Number(d.total?.[year]), days: d.contributions.map((c) => ({ date: c.date, count: Number(c.count) || 0, level: Math.min(4, Number(c.level) || 0) })) }) }).then((data) => showContributions(data, year)),
            get(`${api}/search/commits?q=${encodeURIComponent([`author:${user}`, ...[...listed.keys()].map((name) => `repo:${user}/${name}`)].join(' '))}&sort=committer-date&order=desc&per_page=1`, { headers, force, trim: (d) => ({ total: d.incomplete_results ? null : d.total_count, latest: d.items[0] ? { message: d.items[0].commit.message.split('\n')[0], repo: d.items[0].repository.name, date: d.items[0].commit.committer.date } : null }) }).then(({ total, latest }) => {
                if (typeof total === 'number') setText('github-commits', number.format(total));
                if (latest) showCommit(latest); else throw new Error('no commit');
            })
        ];
        const results = await Promise.allSettled(steps);
        const failed = results.filter((result) => result.status === 'rejected').length;
        if (results[3].status === 'rejected' && !byId('latest-commit-repo').textContent) setText('latest-commit-message', 'Not available right now');
        setText('github-status', failed === 0 ? '' : failed === results.length
            ? 'GitHub can’t be reached right now. The profile link above still works.'
            : 'Some live details are missing because GitHub limits how often they can be read.');
        board.setAttribute('aria-busy', 'false');
        loadedAt = Date.now();
        loading = false;
    };

    // An empty calendar holds the space, so nothing moves when the data arrives.
    drawCalendar(fullYear(new Date().getFullYear()), new Date().getFullYear(), null);

    // Wait until the section is near, then keep it fresh while the page stays open.
    const watch = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        watch.disconnect();
        load();
        setInterval(() => { if (!document.hidden) load(true); }, 10 * 60e3);
        document.addEventListener('visibilitychange', () => { if (!document.hidden && Date.now() - loadedAt > FRESH) load(true); });
    }, { rootMargin: '1400px 0px' });
    watch.observe(section);
}
