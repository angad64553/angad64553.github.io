/*
 * Picks a starting quality from what the device reports, then keeps the frame
 * rate smooth by lowering (or carefully raising) the rendering resolution.
 */
export const TIERS = {
    high: { pixels: 2.9e6, dpr: 2, samples: 4, bloom: 5, stars: 13000, dust: 420, belt: 4200, rock: 5, sky: 896, sun: 5, base: 1024, detail: 2048 },
    medium: { pixels: 1.35e6, dpr: 1.75, samples: 4, bloom: 4, stars: 7000, dust: 200, belt: 1700, rock: 3, sky: 640, sun: 4, base: 512, detail: 1024 },
    low: { pixels: 0.62e6, dpr: 1.25, samples: 2, bloom: 3, stars: 3600, dust: 90, belt: 800, rock: 2, sky: 384, sun: 3, base: 512, detail: 512 }
};

/* Returns null when WebGL 2 is missing or runs in software. */
export function probe() {
    const canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2', { failIfMajorPerformanceCaveat: true });
    if (!gl) return null;
    const info = gl.getExtension('WEBGL_debug_renderer_info');
    const gpu = String(info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER));
    const hdr = Boolean(gl.getExtension('EXT_color_buffer_float') || gl.getExtension('EXT_color_buffer_half_float'));
    gl.getExtension('WEBGL_lose_context')?.loseContext();
    if (!hdr || /swiftshader|llvmpipe|softpipe|basic render/i.test(gpu)) return null;
    return { gpu };
}

export function chooseTier() {
    const forced = new URLSearchParams(location.search).get('quality');
    if (TIERS[forced]) return forced;
    const touch = matchMedia('(pointer: coarse)').matches;
    const small = Math.min(screen.width, screen.height) < 820;
    const memory = navigator.deviceMemory || 8;
    const cores = navigator.hardwareConcurrency || 4;
    if (navigator.connection?.saveData || memory <= 2 || cores <= 2) return 'low';
    if (touch || small || memory <= 4 || cores <= 4) return 'medium';
    return 'high';
}

export class Quality {
    constructor(tier, onChange) {
        this.tier = tier;
        this.settings = TIERS[tier];
        this.onChange = onChange;
        this.scale = 1;
        this.reset();
    }

    reset() {
        this.elapsed = 0;
        this.frames = 0;
        this.warmup = 40;
        this.calm = 0;
        this.previous = 0;
        this.stuck = 0;
        this.locked = false;
    }

    /* Device pixels per CSS pixel for a view of this size. */
    pixelRatio(width, height) {
        const cap = Math.min(window.devicePixelRatio || 1, this.settings.dpr);
        const budget = Math.sqrt(this.settings.pixels / Math.max(1, width * height));
        return Math.max(0.6, Math.min(cap, budget) * this.scale);
    }

    /* Call once per rendered frame with the frame time in seconds. */
    sample(dt) {
        if (this.locked || dt > 0.25) return;
        if (this.warmup > 0) { this.warmup -= 1; return; }
        this.elapsed += dt;
        this.frames += 1;
        if (this.frames < 45) return;
        const average = this.elapsed / this.frames;
        this.elapsed = 0;
        this.frames = 0;
        if (average > 0.0215 && this.scale > 0.5) {
            // Battery savers cap the display itself. If fewer pixels do not help, give them back.
            this.stuck = this.previous && average > this.previous * 0.93 ? this.stuck + 1 : 0;
            this.previous = average;
            if (this.stuck >= 2) {
                this.scale = 0.9;
                this.locked = true;
                this.onChange();
                return;
            }
            this.scale = Math.max(0.5, this.scale * (average > 0.032 ? 0.72 : 0.85));
            this.calm = 0;
            this.warmup = 20;
            this.onChange();
        } else if (average < 0.0175 && this.scale < 1) {
            // Only climb back after a long smooth stretch, so quality does not bounce.
            this.calm += 1;
            if (this.calm < 12) return;
            this.scale = Math.min(1, this.scale * 1.12);
            this.calm = 0;
            this.warmup = 20;
            this.onChange();
        } else {
            this.calm = 0;
        }
    }
}
