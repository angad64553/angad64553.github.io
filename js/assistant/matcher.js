/*
 * Finds the prepared answer that best fits a question.
 *
 * There is no language model here. The question is cleaned up, its words are
 * mapped to shared terms ("cv" becomes "resume"), small typos are repaired, and
 * the result is compared with the example questions in data/assistant.json. The
 * score says how sure the match is. Below a threshold, the assistant says it does
 * not know instead of guessing.
 */

const SURE = 0.68;       // answer directly
const CLOSE = 0.56;      // answer, but say it is only the closest match

const STOP = new Set(`a an the is are was were be been being am do does did done doing have has had having can could would will shall
should may might must he him his she her they them their it its this that these those i me my we us our angad sharma mr sir of in on at to
for from with by about as into over and or but if so than then too also very just any some all each more most other others there here what
which whose please kindly tell show give explain describe list share know knows knowing say get got want wanna need needs like let lets see
view find look looking use uses used using wondering wonder curious interested bit little kind sort type thing things something anything
everything ok okay well hmm um uh actually basically really quick quickly question questions info information detail details regarding
concerning far ever yet still much lot lots etc out possible able one ones another both else elaborate briefly short brief provide overview
summary summarize summarise overall various different during through via while way ways copy currently which whether new latest recent take talk go going im ive id`.split(/\s+/));
const CUES = new Set(['who', 'where', 'when', 'how', 'many', 'long', 'old']);
/* Words that only ask whether he has a skill. Next to a skill name they carry no topic of their own. */
const SKILL_WORDS = new Set(['experience', 'skills', 'work', 'good', 'expert', 'familiar', 'proficient', 'comfortable', 'knowledge', 'developer', 'develop', 'code', 'project', 'write', 'cod', 'hello', 'you', 'strong', 'level']);

const FACETS = {
    code: /\b(code|repo|repos|repository|source|github)\b/,
    stack: /\b(stack|tech|technology|technologies|built with|made with|languages?|frameworks?|databases?|tools?)\b/,
    when: /\b(when|dates?|how long|duration|years?|period)\b/,
    where: /\b(where|located|location|city)\b/,
    more: /\b(more|else|details?|elaborate|continue|go on|further)\b/
};
const FACET_TERMS = { code: ['code', 'github'], stack: ['skills', 'databas', 'built', 'made', 'mad'], when: ['when', 'how', 'long', 'year', 'dat', 'period', 'duration'], where: ['where', 'location'], more: ['continu', 'further'] };
/* "Could you tell me ..." is manners, not a question about the assistant. */
const MANNERS = /\b(can|could|would|will) you (please |kindly )?(?=(tell|show|give|explain|describe|share|list|introduce|summari[sz]e)\b)/g;
const POINTING = /\b(it|its|that|this|there|those|these|them|one)\b/;

export function normalise(text) {
    return ` ${text} `.toLowerCase().normalize('NFKD').replace(/[\u0300-\u036f]/g, '').replace(/[\u2018\u2019`]/g, "'")
        .replace(/'(s|re|ve|ll|d|m)\b/g, '').replace(/n't\b/g, ' not').replace(/'/g, '')
        .replace(/[^a-z0-9+#.]+/g, ' ').replace(/\.(?=\s|$)/g, ' ').replace(/(^|\s)\.(?!net\b)/g, '$1').replace(/\s+/g, ' ').trim();
}

/* A light stemmer: enough to join "develop", "develops" and "developing". */
export function stem(word) {
    if (word.length < 4 || /[^a-z]/.test(word)) return word;
    let w = word;
    if (/ies$/.test(w) && w.length > 4) w = `${w.slice(0, -3)}y`;
    else if (/(s|x|z|ch|sh)es$/.test(w)) w = w.slice(0, -2);
    else if (/[^siu]s$/.test(w)) w = w.slice(0, -1);
    if (/ing$/.test(w) && w.length > 5) w = w.slice(0, -3);
    else if (/ed$/.test(w) && w.length > 4) w = w.slice(0, -2);
    if (/([^ls])\1$/.test(w)) w = w.slice(0, -1);
    return w.length > 4 ? w.replace(/e$/, '') : w;
}

/* Edits needed to turn one word into another, counting swapped neighbours as one. Stops past `limit`. */
function distance(a, b, limit) {
    if (Math.abs(a.length - b.length) > limit) return limit + 1;
    let before = [], last = Array.from({ length: b.length + 1 }, (_, i) => i);
    for (let i = 1; i <= a.length; i += 1) {
        const row = [i];
        for (let j = 1; j <= b.length; j += 1) {
            row[j] = Math.min(last[j] + 1, row[j - 1] + 1, last[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
            if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) row[j] = Math.min(row[j], before[j - 2] + 1);
        }
        if (Math.min(...row) > limit) return limit + 1;
        [before, last] = [last, row];
    }
    return last[b.length];
}

export function createMatcher(knowledge) {
    const entries = new Map(knowledge.entries.map((entry) => [entry.id, entry]));

    /* Every known phrase, longest first: shared terms, skills, and subjects the site does not cover. */
    const phrases = new Map();
    for (const [term, words] of Object.entries(knowledge.synonyms)) for (const word of [term, ...words]) phrases.set(normalise(word), { kind: 'term', key: term });
    for (const skill of knowledge.skills) for (const word of skill.match) phrases.set(normalise(word), { kind: 'skill', key: `skill:${skill.name}`, skill });
    for (const word of knowledge.notListed) phrases.set(normalise(word), { kind: 'other', key: `other:${word}`, name: word });
    for (const word of knowledge.notCovered) phrases.set(normalise(word), { kind: 'private', key: `private:${word}` });
    const longest = Math.max(...[...phrases.keys()].map((phrase) => phrase.split(' ').length));

    let vocabulary = null;
    const readWord = (word) => {
        if (STOP.has(word)) return null;
        if (CUES.has(word)) return { kind: 'cue', key: word };
        return { kind: 'word', key: stem(word), word };
    };
    const repair = (word) => {
        if (word.length < 5 || /\d/.test(word)) return null;
        let best = null, score = word.length > 7 ? 3 : 2;
        for (const known of vocabulary) {
            if (known[0] !== word[0] && known[1] !== word[0]) continue;
            const d = distance(word, known, score - 1);
            if (d < score) { best = known; score = d; }
        }
        return best;
    };

    const tokenise = (text) => {
        const words = normalise(text).replace(MANNERS, '').split(' ').filter(Boolean);
        const found = new Map();
        for (let i = 0; i < words.length;) {
            let step = 1, token = null;
            for (let n = Math.min(longest, words.length - i); n > 0; n -= 1) {
                const phrase = phrases.get(words.slice(i, i + n).join(' '));
                if (phrase) { token = phrase; step = n; break; }
            }
            token ??= readWord(words[i]);
            if (token?.kind === 'word' && vocabulary && !known.has(token.key)) {
                const fixed = repair(words[i]);
                if (fixed) token = phrases.get(fixed) || readWord(fixed);
                else token = { ...token, unknown: true };
            }
            if (token) found.set(token.key, token);
            i += step;
        }
        return found;
    };

    /* Example questions, and how telling each term is: words shared by many topics count less. */
    const examples = knowledge.entries.flatMap((entry) => entry.ask.map((question) => ({ entry, text: normalise(question), tokens: tokenise(question) })));
    const topics = new Map();
    for (const { entry, tokens } of examples) for (const key of tokens.keys()) topics.set(key, (topics.get(key) || new Set()).add(entry.id));
    const known = new Set(topics.keys());
    vocabulary = new Set([...phrases.keys()].filter((phrase) => !phrase.includes(' ')));
    for (const { text } of examples) for (const word of text.split(' ')) if (!STOP.has(word) && word.length > 3) vocabulary.add(word);
    const weight = (token) => (token.kind === 'cue' ? 0.3 : token.unknown ? 1.6 : 1 / Math.sqrt(topics.get(token.key)?.size || 1));

    const compare = (query, example) => {
        let shared = 0, asked = 0, expected = 0, anchored = false;
        for (const [key, token] of query) {
            asked += weight(token);
            if (!example.has(key)) continue;
            shared += weight(token);
            if (token.kind !== 'cue') anchored = true;
        }
        if (!shared || (!anchored && query.size !== example.size)) return 0;
        for (const token of example.values()) expected += weight(token);
        return 0.8 * (shared / asked) + 0.2 * (shared / expected);
    };

    const rank = (query, text = '', facet = null) => {
        const best = new Map();
        // "Which database does the Techpile LMS use?" asks the LMS answer for one detail, so match on the rest.
        const subject = facet ? new Map([...query].filter(([key]) => !FACET_TERMS[facet].includes(key))) : query;
        for (const example of examples) {
            const detail = facet && example.entry.facets?.[facet] ? compare(subject, example.tokens) * 0.97 : 0;
            const score = example.text === text ? 1.01 : Math.max(compare(query, example.tokens), detail);
            if (score > (best.get(example.entry.id) || 0)) best.set(example.entry.id, score);
        }
        return [...best].map(([id, score]) => ({ entry: entries.get(id), score })).sort((a, b) => b.score - a.score);
    };

    /* ---------- Replies ---------- */
    const questionOf = (id) => entries.get(id).ask[0];
    const reply = (entry, confidence, extra = {}) => ({
        id: entry.id, confidence, kind: 'answer',
        text: entry.answer, list: entry.list || [], after: entry.after || [], links: entry.links || [],
        suggestions: (entry.next || []).map(questionOf), ...extra
    });
    const unknown = (ranked = [], subject = '') => {
        const near = ranked.filter(({ score }) => score > 0.3).slice(0, 2).map(({ entry }) => entry.id);
        const ids = [...new Set([...near, 'skills', 'projects', 'contact'])].slice(0, 3);
        return {
            id: null, confidence: ranked[0]?.score || 0, kind: 'unknown', subject,
            text: [knowledge.unknown], list: [], after: [], links: [['Contact Angad', '#contact']], suggestions: ids.map(questionOf)
        };
    };
    const aboutSkills = (skills, others) => {
        const single = skills.length === 1 && !others.length ? skills[0] : null;
        if (single?.entry) return reply(entries.get(single.entry), 1);
        const names = skills.map((skill) => skill.name);
        const said = names.length > 1 ? `${names.slice(0, -1).join(', ')} and ${names.at(-1)}` : names[0];
        const text = single ? [`Yes, ${said} is on Angad’s skills list. ${single.note}`] : [`${said} ${names.length > 1 ? 'are' : 'is'} on Angad’s skills list.`];
        if (others.length) text.push(`I don’t have verified information about ${others.map(({ name }) => name.replace(/^./, (letter) => letter.toUpperCase())).join(' or ')}.`);
        const links = single ? single.links : [['Skills', '#skills']];
        return { id: `skill:${names.join('+')}`, confidence: 1, kind: 'skill', text, list: [], after: [], links, suggestions: ['skills', 'projects', 'contact'].map(questionOf) };
    };

    /* `context` is the id of the previous answer, so follow-ups such as "when was that?" make sense. */
    const ask = (question, context = null) => {
        const text = normalise(question);
        const query = tokenise(question);
        // A greeting in front of a real question is just politeness.
        for (const polite of ['hello', 'thanks']) if (query.size > 1) query.delete(polite);
        const tokens = [...query.values()];
        const facet = Object.keys(FACETS).find((name) => FACETS[name].test(text));
        const previous = entries.get(context);
        const ranked = rank(query, text, facet);
        const top = ranked[0];

        if (tokens.some((token) => token.kind === 'private')) return unknown();

        // Follow-up about the previous answer.
        if (previous && facet && tokens.every((token) => token.kind === 'cue' || FACET_TERMS[facet].includes(token.key))) {
            const own = previous.facets?.[facet];
            const pointing = POINTING.test(text) || facet === 'code' || !top || top.score < 0.9;
            if (own && pointing) return reply(previous, 0.95, { text: own.answer, list: [], after: [], links: own.links || previous.links });
            if (facet === 'more') return reply(previous, 0.8, { text: ['That is the summary I have. The linked section has the full details.'], list: [], after: [] });
        }
        if (!tokens.length) {
            const same = examples.find((example) => example.text === text);
            return same ? reply(same.entry, 1) : /\bangad\b/.test(text) ? reply(entries.get('who'), 1) : unknown();
        }

        // "Does he know Docker?", also for several at once.
        const skills = tokens.filter((token) => token.kind === 'skill').map((token) => token.skill);
        const others = tokens.filter((token) => token.kind === 'other');
        const rest = tokens.filter((token) => token.kind !== 'skill' && token.kind !== 'other' && !SKILL_WORDS.has(token.key));
        if (!(top?.score >= 0.99)) {
            if (skills.length && !rest.length && !(query.has('project') && skills.length === 1 && top?.score >= SURE)) return aboutSkills(skills, others);
            if (others.length && !skills.length) return unknown(ranked, others[0].name);
        }

        // Two clear questions in one sentence get two answers.
        if (!top || top.score < 0.92) {
            const parts = question.split(/[?;,]|\band\b|\balso\b|\bplus\b|&/i).map((part) => ({ part, tokens: tokenise(part) })).filter((item) => [...item.tokens.values()].some((token) => token.kind !== 'cue'));
            const hits = parts.map((item) => rank(item.tokens, normalise(item.part))[0]);
            if (parts.length > 1 && hits.every((hit) => hit?.score >= 0.8) && new Set(hits.map((hit) => hit.entry.id)).size > 1) {
                const [first, second] = [...new Set(hits.map((hit) => hit.entry))];
                return { ...reply(first, 0.8), kind: 'pair', also: reply(second, 0.8) };
            }
        }

        if (!top || top.score < CLOSE) return unknown(ranked);
        const own = facet !== 'more' && facet ? top.entry.facets?.[facet] : null;
        if (own && top.score >= SURE) return reply(top.entry, top.score, { text: own.answer, list: [], after: [], links: own.links || top.entry.links });
        if (top.score < SURE) return reply(top.entry, top.score, { kind: 'closest', text: [knowledge.closest, ...top.entry.answer] });
        return reply(top.entry, Math.min(1, top.score));
    };

    return { ask, questionOf, tokenise, rank };
}
