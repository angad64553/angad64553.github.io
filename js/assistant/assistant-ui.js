/*
 * The floating assistant: a button on every page and the chat it opens.
 *
 * Questions are answered in the browser by matcher.js. Nothing is sent, stored or
 * inserted as HTML. Minimizing keeps the conversation; closing clears it.
 */
const SVG = 'http://www.w3.org/2000/svg';

function el(tag, attributes = {}, ...children) {
    const element = document.createElement(tag);
    for (const [name, value] of Object.entries(attributes)) {
        if (name === 'class') element.className = value;
        else if (name.startsWith('on')) element.addEventListener(name.slice(2), value);
        else if (value === true) element.setAttribute(name, '');
        else if (value !== false && value !== null && value !== undefined) element.setAttribute(name, value);
    }
    element.append(...children);
    return element;
}

let mounted;
export function mountAssistant(options) {
    mounted ??= mount(options);
    return mounted;
}

async function mount({ base }) {
    const at = (path) => new URL(path, base).href;
    const icon = (name) => {
        const svg = document.createElementNS(SVG, 'svg');
        svg.setAttribute('class', 'icon');
        svg.setAttribute('aria-hidden', 'true');
        const use = document.createElementNS(SVG, 'use');
        use.setAttribute('href', `${new URL('assets/icons.svg', base).pathname}#${name}`);
        svg.append(use);
        return svg;
    };
    const small = matchMedia('(max-width: 600px)');
    const calm = matchMedia('(prefers-reduced-motion: reduce)');
    const touch = matchMedia('(pointer: coarse)');
    const isHome = document.body.classList.contains('home');

    await new Promise((resolve) => {
        const sheet = el('link', { rel: 'stylesheet', href: at('css/assistant.css'), onload: resolve, onerror: resolve });
        document.head.append(sheet);
    });

    /* ---------- Structure ---------- */
    const orbit = (half) => el('span', { class: `assistant-orbit is-${half}` }, el('i'));
    const button = el('button', { class: 'assistant-button', type: 'button', 'aria-expanded': 'false', 'aria-controls': 'assistant-chat', onclick: () => (open ? minimise() : show()) },
        orbit('back'), el('span', { class: 'assistant-disc' }, icon('chat'), icon('chevron')), orbit('front'));
    const hint = el('span', { class: 'assistant-hint', 'aria-hidden': 'true' }, 'Ask about Angad');
    const title = el('h2', { id: 'assistant-title', tabindex: '-1' }, 'Angad’s Portfolio Assistant');
    const status = el('p', { class: 'chat-status' }, el('i'), 'Getting ready');
    const log = el('div', { class: 'chat-log', role: 'log', 'aria-live': 'polite', 'aria-label': 'Conversation', tabindex: '0' });
    const input = el('input', { id: 'assistant-input', type: 'text', maxlength: '240', autocomplete: 'off', enterkeyhint: 'send', placeholder: 'Ask about his work', 'aria-describedby': 'assistant-note' });
    const send = el('button', { class: 'chat-send', type: 'submit', 'aria-label': 'Send question', disabled: true }, icon('send'));
    const form = el('form', { class: 'chat-form', onsubmit: (event) => { event.preventDefault(); submit(input.value); } },
        el('label', { class: 'visually-hidden', for: 'assistant-input' }, 'Your question'), input, send);
    const note = el('p', { class: 'chat-note', id: 'assistant-note' });
    const chat = el('section', { class: 'chat', id: 'assistant-chat', role: 'dialog', 'aria-labelledby': 'assistant-title', inert: true },
        el('header', { class: 'chat-head' },
            el('span', { class: 'chat-mark', 'aria-hidden': 'true' }, icon('chat')),
            el('div', {}, title, status),
            el('button', { class: 'tool', type: 'button', 'aria-label': 'Minimize, keep the chat', title: 'Minimize', onclick: () => minimise() }, icon('minus')),
            el('button', { class: 'tool', type: 'button', 'aria-label': 'Close and clear the chat', title: 'Close and clear', onclick: () => { minimise(); reset(); } }, icon('close'))),
        log, form, note);
    const shade = el('div', { class: 'assistant-shade', onclick: () => minimise() });
    const root = el('aside', { class: 'assistant', 'aria-label': 'Portfolio assistant' }, shade, chat, hint, button);

    /* ---------- State ---------- */
    let open = false;
    let started = false;
    let context = null;
    let busy = false;
    let matcher = null;
    let knowledge = null;
    let loading = null;

    const label = () => button.setAttribute('aria-label', open ? 'Minimize the assistant' : started ? 'Continue chatting with Angad’s portfolio assistant' : 'Open Angad’s portfolio assistant');

    /* The answers load on first use, so they cost other visitors nothing. */
    const prepare = () => {
        loading ??= Promise.all([
            fetch(at('data/assistant.json')).then((response) => { if (!response.ok) throw new Error(`HTTP ${response.status}`); return response.json(); }),
            import('./matcher.js')
        ]).then(([data, { createMatcher }]) => {
            knowledge = data;
            matcher = createMatcher(data);
            status.replaceChildren(el('i', { class: 'is-ready' }), data.status);
            note.textContent = data.note;
        }).catch((error) => { loading = null; throw error; });
        return loading;
    };

    /* ---------- Messages ---------- */
    /* Links within the site put the chat away (and keep it), because it would cover what they lead to. */
    const link = ([text, href]) => {
        const outside = /^https?:/.test(href);
        const direct = outside || /^(mailto|tel):/.test(href);
        const url = direct ? href : href.startsWith('#') && isHome ? href : at(href);
        return el('a', { href: url, ...(outside ? { target: '_blank', rel: 'noopener noreferrer' } : {}), onclick: () => { if (!direct) minimise({ focus: false }); } },
            text, icon(outside ? 'out' : 'right'));
    };
    const scroll = (target) => {
        const top = target.offsetTop - log.offsetTop - 14;
        log.scrollTo({ top, behavior: calm.matches ? 'auto' : 'smooth' });
    };
    const addUser = (text) => {
        const message = el('div', { class: 'message is-user' }, el('span', { class: 'visually-hidden' }, 'You: '), el('p', {}, text));
        log.append(message);
        scroll(message);
        return message;
    };
    const body = ({ text, list = [], after = [], links = [] }) => [
        ...text.map((part) => el('p', {}, part)),
        ...(list.length ? [el('ul', {}, ...list.map((item) => el('li', {}, item)))] : []),
        ...after.map((part) => el('p', {}, part)),
        ...(links.length ? [el('p', { class: 'message-links' }, ...links.map(link))] : [])
    ];
    const addReply = (reply, anchor) => {
        log.querySelectorAll('.chips').forEach((old) => old.remove());
        const message = el('div', { class: 'message is-bot' }, el('span', { class: 'visually-hidden' }, 'Assistant: '), ...body(reply));
        if (reply.also) message.append(el('hr'), ...body(reply.also));
        log.append(message);
        if (reply.suggestions?.length) {
            log.append(el('div', { class: 'chips', role: 'group', 'aria-label': 'Suggested questions' },
                ...reply.suggestions.slice(0, 5).map((question) => el('button', { type: 'button', class: 'chip', onclick: () => submit(question) }, question))));
        }
        if (anchor) scroll(anchor);
    };

    const submit = async (question) => {
        const text = question.trim().slice(0, 240);
        if (!text || busy) return;
        busy = true;
        input.value = '';
        send.disabled = true;
        const asked = addUser(text);
        const typing = el('div', { class: 'typing', 'aria-hidden': 'true' }, el('i'));
        log.append(typing);
        try {
            const pause = new Promise((resolve) => { setTimeout(resolve, calm.matches ? 0 : 380); });
            await prepare();
            const reply = matcher.ask(text, context);
            await pause;
            typing.remove();
            if (reply.id) context = reply.also?.id || reply.id;
            addReply(reply, asked);
        } catch (error) {
            typing.remove();
            addReply({ kind: 'unknown', text: ['The answers could not be loaded. Please try again, or email Angad directly.'], links: [['Email Angad', 'mailto:angad64553@gmail.com']] }, asked);
        }
        busy = false;
        send.disabled = !input.value.trim();
        // On a phone, leave the keyboard alone.
        if (!touch.matches && open) input.focus({ preventScroll: true });
    };

    const welcome = () => addReply({ kind: 'answer', text: [knowledge.welcome], suggestions: knowledge.starters.map(matcher.questionOf) });
    const reset = () => {
        log.replaceChildren();
        context = null;
        started = false;
        root.classList.remove('has-chat');
        label();
    };

    /* ---------- Opening and closing ---------- */
    const setBackground = () => {
        // On a phone the chat covers the page, so take the page out of reach meanwhile.
        const covered = open && small.matches;
        document.querySelectorAll('main, .site-header, .site-footer').forEach((element) => element.toggleAttribute('inert', covered));
    };
    const show = async (question) => {
        open = true;
        root.classList.add('is-open');
        chat.inert = false;
        button.setAttribute('aria-expanded', 'true');
        label();
        setBackground();
        (touch.matches ? title : input).focus({ preventScroll: true });
        if (!started) {
            started = true;
            try { await prepare(); if (!log.childElementCount) welcome(); } catch (error) {
                started = false;
                addReply({ kind: 'unknown', text: ['The answers could not be loaded. You can still email Angad directly.'], links: [['Email Angad', 'mailto:angad64553@gmail.com']] });
            }
        }
        if (typeof question === 'string') submit(question);
    };
    const minimise = ({ focus = true } = {}) => {
        if (!open) return;
        open = false;
        root.classList.remove('is-open');
        root.classList.toggle('has-chat', Boolean(log.querySelector('.is-user')));
        button.setAttribute('aria-expanded', 'false');
        label();
        setBackground();
        if (focus) button.focus({ preventScroll: true });
        chat.inert = true;
    };

    input.addEventListener('input', () => { send.disabled = busy || !input.value.trim(); });
    for (const type of ['pointerenter', 'focus']) button.addEventListener(type, () => { prepare().catch(() => {}); }, { once: true });
    document.addEventListener('keydown', (event) => {
        if (event.key !== 'Escape' || !open || document.querySelector('dialog[open]')) return;
        event.preventDefault();
        event.stopPropagation();
        minimise();
    }, true);
    small.addEventListener('change', setBackground);

    /* Keep the chat above an on-screen keyboard. */
    const view = window.visualViewport;
    const fit = () => {
        root.style.setProperty('--room', `${Math.round(view.height)}px`);
        root.style.setProperty('--lift', `${Math.max(0, Math.round(window.innerHeight - view.height - view.offsetTop))}px`);
    };
    if (view) { view.addEventListener('resize', fit); view.addEventListener('scroll', fit); fit(); }

    label();
    document.body.append(root);
    return { open: show, minimise, get isOpen() { return open; } };
}
