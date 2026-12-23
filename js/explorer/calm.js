/*
 * Keeps space quiet behind words. Stars, dust, rocks, orbit lines and far-off bodies fade
 * wherever text is on screen, so none of them reads as a stray dot or runs through a letter.
 */
import { Vector3, Vector4 } from '../../assets/vendor/three-0.188.0.js';

const AREAS = 4;      // the most text areas that can be on screen at once
const SOFT = 0.1;     // how far the fade reaches beyond the text, on the same scale as uCalm

/* Shared by every material that uses CALM, so one update reaches them all. */
export const calmUniforms = {
    uCalm: { value: Array.from({ length: AREAS }, () => new Vector4()) },      // left, bottom, right, top, each from -1 to 1
    uCalmness: { value: new Array(AREAS).fill(0) }                             // how far each area has cleared, 0 to 1
};

export const CALM = /* glsl */`
uniform vec4 uCalm[${AREAS}];
uniform float uCalmness[${AREAS}];
/* 1 behind text, 0 away from it, for a position in clip space. */
float calm(vec4 clip) {
    vec2 p = clip.xy / clip.w;
    float most = 0.0;
    for (int i = 0; i < ${AREAS}; i++) {
        vec2 outside = max(max(uCalm[i].xy - p, p - uCalm[i].zw), 0.0);
        most = max(most, uCalmness[i] * (1.0 - smoothstep(0.0, ${SOFT.toFixed(2)}, length(outside))));
    }
    return most;
}
`;

const point = new Vector3();
/* The same measure for one position in the scene. */
export function calmAt(position, camera) {
    point.copy(position).project(camera);
    let most = 0;
    calmUniforms.uCalm.value.forEach(({ x, y, z, w }, i) => {
        const outside = Math.hypot(Math.max(x - point.x, point.x - z, 0), Math.max(y - point.y, point.y - w, 0));
        const t = Math.min(1, outside / SOFT);
        most = Math.max(most, calmUniforms.uCalmness.value[i] * (1 - t * t * (3 - 2 * t)));
    });
    return most;
}

/* `stages` are the page's openings in travel order; the first one is the hero. */
export function createCalm({ header, hero, stages, changed }) {
    const areas = [
        { stage: hero, items: [...header.children], fixed: true },
        { stage: hero, items: [...hero.querySelector('.hero-copy').children], overview: true },
        { stage: hero, items: [...hero.querySelectorAll('.dock-hint, .dock a')] },
        ...stages.slice(1).map((stage) => {
            const copy = stage.querySelector('.opening-copy');
            return { stage, copy, items: [...copy.children] };
        })
    ];
    areas.forEach((area) => { area.strength = 0; });

    const measure = () => {
        for (const area of areas) {
            const top = area.fixed ? 0 : (area.copy || area.stage).getBoundingClientRect().top;
            const boxes = area.items.map((item) => item.getBoundingClientRect()).filter((box) => box.width && box.height);
            area.box = boxes.length ? {
                left: Math.min(...boxes.map((box) => box.left)), right: Math.max(...boxes.map((box) => box.right)),
                top: Math.min(...boxes.map((box) => box.top)) - top, bottom: Math.max(...boxes.map((box) => box.bottom)) - top
            } : null;
            area.height = area.copy?.offsetHeight;
        }
    };
    // Text changes size when fonts and live figures arrive.
    const observer = new ResizeObserver(() => { measure(); changed(); });
    areas.forEach((area) => area.items.forEach((item) => observer.observe(item)));

    return {
        measure,
        /* Returns true while an area is still fading. */
        update(dt, { still, focused, away, gone }) {
            const width = document.documentElement.clientWidth;
            const height = window.innerHeight;
            const ease = still ? 1 : 1 - Math.exp(-dt * 7);
            let fading = false;
            let slot = 0;
            for (const area of areas) {
                const { top, bottom } = area.stage.getBoundingClientRect();
                const hidden = away || (focused && area.overview) || (gone && area.stage === hero && !area.fixed);
                const shown = Boolean(area.box) && top < height && bottom > 0 && !hidden;
                area.strength += (Number(shown) - area.strength) * ease;
                if (Math.abs(Number(shown) - area.strength) > 0.01) fading = true;
                if (!area.box || area.strength < 0.01 || slot === AREAS) continue;
                // The header stays put. A section's text is pinned while its section fills the screen, and moves with the page otherwise.
                let shift = top;
                if (area.fixed) shift = 0;
                else if (area.copy && top <= 0) shift = Math.min(0, bottom - area.height);
                calmUniforms.uCalm.value[slot].set(
                    area.box.left / width * 2 - 1, 1 - (area.box.bottom + shift) / height * 2,
                    area.box.right / width * 2 - 1, 1 - (area.box.top + shift) / height * 2
                );
                calmUniforms.uCalmness.value[slot] = area.strength;
                slot += 1;
            }
            for (; slot < AREAS; slot += 1) calmUniforms.uCalmness.value[slot] = 0;
            return fading;
        },
        dispose() { observer.disconnect(); }
    };
}
