/*
 * Checks the portfolio assistant: the questions it must answer, the ones it must
 * refuse to guess at, and that every fact it states still appears on the site.
 *
 *   node tests/verify_assistant.mjs
 */
import { readFileSync, existsSync } from 'node:fs';
import { createMatcher } from '../js/assistant/matcher.js';

const root = new URL('../', import.meta.url);
const read = (path) => readFileSync(new URL(path, root), 'utf8');
const knowledge = JSON.parse(read('data/assistant.json'));
const cases = JSON.parse(read('tests/assistant-cases.json'));
const { ask } = createMatcher(knowledge);
const problems = [];
let checks = 0;
const check = (ok, message) => { checks += 1; if (!ok) problems.push(message); };
const said = (reply) => [...reply.text, ...reply.list, ...reply.after].join(' ');

for (const group of ['required', 'paraphrases', 'skills', 'typos', 'about_itself']) {
    for (const [question, id] of cases[group]) {
        const reply = ask(question);
        check(reply.id === id, `[${group}] "${question}" gave ${reply.id} (${reply.confidence.toFixed(2)}, ${reply.kind}), expected ${id}`);
        if (group === 'required') {
            check(reply.kind !== 'closest', `[required] "${question}" was answered without certainty`);
            check(reply.links.length > 0, `[required] "${question}" has no link to a section`);
        }
    }
}
for (const question of cases.unknown) {
    const reply = ask(question);
    check(reply.kind === 'unknown', `[unknown] "${question}" was answered with ${reply.id} (${reply.confidence.toFixed(2)}, ${reply.kind})`);
    check(reply.text[0] === knowledge.unknown && reply.suggestions.length > 0, `[unknown] "${question}" lacks the standard wording or suggestions`);
}
for (const [first, second] of cases.follow_ups) {
    const before = ask(first[0]);
    check(before.id === first[1], `[follow-up] "${first[0]}" gave ${before.id}`);
    const after = ask(second[0], before.id);
    check(after.id === second[1] && (said(after) + JSON.stringify(after.links)).includes(second[2]), `[follow-up] "${first[0]}" then "${second[0]}" gave ${after.id}: ${said(after)}`);
}
for (const [question, id, text] of cases.facets) {
    const reply = ask(question);
    check(reply.id === id && said(reply).includes(text), `[facet] "${question}" gave ${reply.id}: ${said(reply)}`);
}
for (const [question, first, second] of cases.pairs) {
    const reply = ask(question);
    check(reply.kind === 'pair' && reply.id === first && reply.also.id === second, `[pair] "${question}" gave ${reply.id} + ${reply.also?.id}`);
}

/* Every example question must lead to its own entry. */
for (const entry of knowledge.entries) {
    for (const question of entry.ask) {
        const reply = ask(question);
        check(reply.id === entry.id || knowledge.skills.some((skill) => reply.id === `skill:${skill.name}`), `[example] "${question}" gave ${reply.id}, expected ${entry.id}`);
    }
    for (const next of entry.next || []) check(knowledge.entries.some(({ id }) => id === next), `[next] ${entry.id} points to missing "${next}"`);
}

/* Facts must appear on the page they come from, and links must lead somewhere. */
const pages = new Map();
const textOf = (page) => {
    if (!pages.has(page)) {
        const html = read(page);
        const text = html.replace(/<(script|style)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').replace(/ ([,.;:)])/g, '$1');
        pages.set(page, { html, text });
    }
    return pages.get(page);
};
for (const entry of knowledge.entries) {
    for (const fact of entry.facts || []) check(textOf(entry.source).text.toLowerCase().includes(fact.toLowerCase()), `[fact] ${entry.id}: "${fact}" is not on ${entry.source}`);
}
const links = [...knowledge.entries, ...knowledge.skills].flatMap((item) => [...(item.links || []), ...Object.values(item.facets || {}).flatMap((facet) => facet.links || [])]);
for (const [, href] of links) {
    if (/^(https?|mailto|tel):/.test(href)) { check(!/onslate/i.test(href), `[link] ${href} belongs to another site`); continue; }
    const [path, hash] = href.split('#');
    const page = path || 'index.html';
    const exists = existsSync(new URL(page, root));
    check(exists, `[link] ${href}: ${page} does not exist`);
    if (exists && hash) check(textOf(page).html.includes(`id="${hash}"`), `[link] ${href}: no element with id "${hash}"`);
}

if (problems.length) {
    console.error(`${problems.length} of ${checks} assistant checks failed:\n- ${problems.join('\n- ')}`);
    process.exit(1);
}
console.log(`Assistant: all ${checks} checks passed (${knowledge.entries.length} answers, ${knowledge.skills.length} skills).`);
