// Sketch pipeline (docs/design-system.md §3 "Sketch system"): deterministic, within limits, and
// free of anything the CSP or html-validate would reject.
import { createHash } from 'node:crypto';
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import {
  FLOOR_SKETCHES,
  HERO_SKETCHES,
  PROCESS_SKETCHES,
  SERVICE_SKETCHES,
  SKETCHES,
  SKETCH_NAMES,
  isSketchName,
  renderSketch,
  sketchSvg,
  type SketchName,
} from '../../src/lib/sketch';
import { ICONS, ICON_NAMES, isIconName } from '../../src/lib/sketch/icons';
import {
  bar,
  clipPolygon,
  construction,
  dimension,
  hatch,
  herringbone,
  line,
  part,
  polygonArea,
  slab,
  type Drawing,
} from '../../src/lib/sketch/primitives';
import { hatchStrokeWidth, renderDrawing, svgNumber } from '../../src/lib/sketch/render';

/**
 * Limits. Icons (96 viewBox): at most ~40 paths and 4 KB (§3). Hero art (640 × 480) has more
 * parts and longer path data; we hold it to 64 paths and 8 KB (about 3 KB gzipped).
 */
const LIMITS = {
  icon: { paths: 40, bytes: 4096 },
  hero: { paths: 64, bytes: 8192 },
};
const limitsFor = (name: SketchName) => (SKETCHES[name].viewBox[0] === 96 ? LIMITS.icon : LIMITS.hero);

const countPaths = (svg: string): number => (svg.match(/<path\b/g) ?? []).length;

/**
 * Moving parts (§3 "Moving parts"): the table of the spec. Every other drawing has none.
 */
const PARTS: Partial<Record<SketchName, readonly string[]>> = {
  konfigurator: ['links', 'oben', 'rechts', 'unten'],
  montage: ['bus', 'libelle'],
  beratung: ['zollstock'],
  entwurf: ['bleistift'],
  fertigung: ['hobel'],
  pflege: ['lappen'],
  moebel: ['tuer'],
  fenster: ['fluegel'],
  tueren: ['blatt'],
  boeden: ['stab'],
  terrassen: ['diele'],
  altbau: ['gesims'],
};

/**
 * sha256 (first 16 hex digits) of every bare SVG as rendered at b42fa98, before parts existed.
 * A part is a grouping only: with the `<g data-part>` wrappers removed, the output must be the
 * same bytes. Regenerate an entry only when the drawing itself is meant to change.
 */
const STROKES: Record<SketchName, string> = {
  moebel: '2ffb02f9973f6246',
  boeden: 'ff2be7e3fc6bb0a1',
  treppen: 'c5fb584f771753f2',
  fenster: '09a7db21b6bd36c2',
  tueren: 'e83669c618796eb4',
  altbau: 'd7eb9c320a48c781',
  terrassen: 'fa7579355ad97f31',
  beratung: 'dbbdfd3370f008af',
  entwurf: '72bebb597a93400a',
  fertigung: 'f1ad6517d77d7c56',
  montage: '83cae2c22b512b60',
  pflege: '6880206aa73b1f5a',
  'regal-404': 'b8cdb8722da80b53',
  konfigurator: '356983e9fc54f595',
  'boden-stabparkett': '208cc80e4d045bfe',
  'boden-hochkantlamellen': 'f09f75a6b325bc3f',
  'boden-mosaik': '68749d4ca8208665',
  'boden-fertigparkett': 'c193295110b7666e',
  'boden-massivdielen': 'acfa92be292f3ac6',
  'boden-kork-linoleum': 'fc42cffcc0934bfc',
};

/** Removes the part wrappers; a part holds paths only, so the first `</g>` is its own. */
const withoutParts = (svg: string): string => svg.replace(/<g data-part="[^"]*">(.*?)<\/g>/g, '$1');

interface Group {
  depth: number;
  attrs: string;
  paths: number;
}

/** Every `<g>` with its nesting depth (1 = child of the root) and the paths directly inside it. */
function groupsOf(svg: string): Group[] {
  const out: Group[] = [];
  const open: Group[] = [];
  for (const m of svg.matchAll(/<(\/?)(g|path)\b([^>]*)>/g)) {
    const [, closing, tag, attrs = ''] = m;
    if (tag === 'path') {
      const parent = open.at(-1);
      if (parent) parent.paths++;
    } else if (closing) {
      open.pop();
    } else {
      const group = { depth: open.length + 1, attrs, paths: 0 };
      open.push(group);
      out.push(group);
    }
  }
  return out;
}
const names = SKETCH_NAMES.map((name) => [name] as const);

describe('sketch registry', () => {
  it('holds the §3 set: 7 services, 5 process steps, 2 hero drawings, 6 floor minis', () => {
    const groups = [...SERVICE_SKETCHES, ...PROCESS_SKETCHES, ...HERO_SKETCHES, ...FLOOR_SKETCHES];
    expect([...SKETCH_NAMES].sort()).toEqual([...groups].sort());
    expect(SERVICE_SKETCHES).toHaveLength(7);
    expect(PROCESS_SKETCHES).toHaveLength(5);
    expect(FLOOR_SKETCHES).toHaveLength(6);
    expect(isSketchName('boeden')).toBe(true);
    expect(isSketchName('nope')).toBe(false);
  });

  it('uses the §3 sizes and stroke widths', () => {
    for (const name of [...SERVICE_SKETCHES, ...PROCESS_SKETCHES, ...FLOOR_SKETCHES]) {
      expect(SKETCHES[name].viewBox, `${name} viewBox`).toEqual([96, 96]);
      expect(SKETCHES[name].strokeWidth, `${name} stroke`).toBe(1.5);
    }
    for (const name of HERO_SKETCHES) {
      expect(SKETCHES[name].viewBox, `${name} viewBox`).toEqual([640, 480]);
      expect(SKETCHES[name].strokeWidth, `${name} stroke`).toBe(2);
    }
    for (const name of SKETCH_NAMES) expect(SKETCHES[name].seed, `${name} seed`).toBeGreaterThanOrEqual(1);
  });

  it('gives every drawing its own seed', () => {
    const seeds = SKETCH_NAMES.map((name) => SKETCHES[name].seed);
    expect(new Set(seeds).size).toBe(seeds.length);
  });
});

describe.each(names)('sketch %s', (name) => {
  const drawing = SKETCHES[name];
  const svg = renderSketch(name);
  const limits = limitsFor(name);

  it('renders deterministically (same seed → identical SVG)', () => {
    expect(renderDrawing(drawing)).toBe(renderDrawing(drawing));
    expect(renderDrawing(drawing)).toBe(sketchSvg(name));
    expect(renderDrawing({ ...drawing, seed: drawing.seed + 1 })).not.toBe(sketchSvg(name));
  });

  it('stays within the path and size limits', () => {
    const paths = countPaths(svg);
    expect(paths).toBeGreaterThan(0);
    expect(paths, `${name}: ${paths} paths`).toBeLessThanOrEqual(limits.paths);
    const bytes = Buffer.byteLength(svg);
    expect(bytes, `${name}: ${bytes} bytes (${gzipSync(svg).length} gz)`).toBeLessThanOrEqual(limits.bytes);
  });

  it('keeps every point inside the viewBox (allowing for overshoot)', () => {
    const [w, h] = drawing.viewBox;
    const margin = 8;
    const numbers = [...svg.matchAll(/ d="([^"]+)"/g)].flatMap((m) => absolutePoints(m[1] ?? ''));
    expect(numbers.length).toBeGreaterThan(0);
    for (const [x, y] of numbers) {
      expect(x, `${name}: x ${x}`).toBeGreaterThanOrEqual(-margin);
      expect(x, `${name}: x ${x}`).toBeLessThanOrEqual(w + margin);
      expect(y, `${name}: y ${y}`).toBeGreaterThanOrEqual(-margin);
      expect(y, `${name}: y ${y}`).toBeLessThanOrEqual(h + margin);
    }
  });

  it('carries the required root attributes', () => {
    const [w, h] = drawing.viewBox;
    expect(svg.startsWith('<svg ')).toBe(true);
    expect(svg.endsWith('</svg>')).toBe(true);
    expect(svg).toContain(`viewBox="0 0 ${w} ${h}"`);
    expect(svg).toContain(`width="${w}"`);
    expect(svg).toContain(`height="${h}"`);
    expect(svg).toContain('class="sketch"');
    expect(svg).toContain('fill="none"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain(`stroke-width="${drawing.strokeWidth}"`);
    expect(svg).toContain('stroke-linecap="round"');
    expect(svg).toContain('stroke-linejoin="round"');
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
  });

  it('puts pathLength="1" on every path and uses no vector-effect', () => {
    const paths = svg.match(/<path\b[^>]*>/g) ?? [];
    for (const p of paths) expect(p).toContain('pathLength="1"');
    expect(svg).not.toContain('vector-effect');
  });

  it('has no style, script, text or ids', () => {
    expect(svg).not.toMatch(/<style|<script|<text|<title|<desc/);
    expect(svg).not.toMatch(/\sstyle=/);
    expect(svg).not.toMatch(/\sid=/);
    expect(svg).not.toMatch(/\son[a-z]+=/i);
    expect(svg).not.toContain('xlink');
  });

  it('draws in ordered passes, hatching at half stroke and .55, exactly one accent', () => {
    const top = groupsOf(svg).filter((g) => g.depth === 1);
    // Top level: the passes and nothing else, in order, each one once.
    const passes = top.map((g) => Number(/ data-pass="(\d)"/.exec(g.attrs)?.[1]));
    expect(top.some((g) => g.attrs.includes('data-part'))).toBe(false);
    expect(passes.every((p) => p >= 1 && p <= 4)).toBe(true);
    expect(passes).toEqual([...passes].sort());
    expect(new Set(passes).size).toBe(passes.length);
    expect(passes).toContain(1);
    expect(passes).toContain(2);
    expect(countPaths(svg.replace(/<g\b[^>]*>[\s\S]*<\/g>/, '')), 'no path outside a pass').toBe(0);
    const hatchGroup = top.find((g) => g.attrs.includes('data-pass="3"'))?.attrs;
    if (hatchGroup) {
      expect(hatchGroup).toContain(`stroke-width="${svgNumber(hatchStrokeWidth(drawing))}"`);
      expect(hatchGroup).toContain('opacity=".55"');
    }
    const accent = /<g data-pass="4"[^>]*>(.*)$/.exec(svg);
    expect(accent, 'one accent group').not.toBeNull();
    expect(countPaths(accent?.[1] ?? ''), 'one accent path').toBe(1);
    expect(svg.match(/data-pass="4"/g)).toHaveLength(1);
  });

  it('nests moving parts inside the passes: the parts of the §3 table and no others', () => {
    const groups = groupsOf(svg);
    const nested = groups.filter((g) => g.depth > 1);
    // One level only, the part name is the only attribute, and no part is empty.
    expect(nested.every((g) => g.depth === 2)).toBe(true);
    for (const g of nested) {
      expect(g.attrs, `${name}: part group`).toMatch(/^ data-part="[a-z][a-z-]*"$/);
      expect(g.paths, `${name}: paths in${g.attrs}`).toBeGreaterThan(0);
    }
    const found = [...new Set(nested.map((g) => /data-part="([^"]+)"/.exec(g.attrs)?.[1] ?? ''))].sort();
    expect(found).toEqual([...(PARTS[name] ?? [])]);
    expect(svg.match(/data-part=/g) ?? []).toHaveLength(nested.length);
  });

  it('draws the same strokes as before parts existed (wrappers removed: identical bytes)', () => {
    const bare = sketchSvg(name);
    const stripped = withoutParts(bare);
    expect(stripped).not.toContain('data-part');
    expect(countPaths(stripped)).toBe(countPaths(bare));
    expect(createHash('sha256').update(stripped).digest('hex').slice(0, 16), `${name}: strokes changed`).toBe(
      STROKES[name],
    );
    // The same drawing without its part marks renders to exactly that.
    const unmarked: Drawing = {
      ...drawing,
      primitives: drawing.primitives.map(
        ({ part: _part, ...primitive }) => primitive as (typeof drawing.primitives)[number],
      ),
    };
    expect(renderDrawing(unmarked)).toBe(stripped);
  });
});

describe('moving parts', () => {
  const base = { viewBox: [96, 96], strokeWidth: 1.5, seed: 5, roughness: 0.7 } satisfies Omit<Drawing, 'primitives'>;
  const a = line(2, [10, 10], [80, 10]);
  const b = line(2, [10, 30], [80, 30]);
  const c = line(2, [10, 50], [80, 50]);
  /** `[2 (x pp)p]`: pass 2 holds part x with two paths, then one loose path. */
  const structure = (svg: string): string => {
    const closers: string[] = [];
    let out = '';
    for (const [, closing, tag, attrs = ''] of svg.matchAll(/<(\/?)(g|path)\b([^>]*)>/g)) {
      if (tag === 'path') out += 'p';
      else if (closing) out += closers.pop();
      else {
        const pass = /data-pass="(\d)"/.exec(attrs)?.[1];
        out += pass ? `[${pass} ` : `(${/data-part="([^"]*)"/.exec(attrs)?.[1]} `;
        closers.push(pass ? ']' : ')');
      }
    }
    return out;
  };

  it('wraps neighbouring primitives of one pass and part in one group', () => {
    const drawing: Drawing = {
      ...base,
      primitives: [
        construction([4, 88], [92, 88]),
        ...part('x', [a, b]),
        c,
        ...part('x', [
          hatch([
            [10, 60],
            [40, 60],
            [40, 80],
          ]),
        ]),
      ],
    };
    expect(structure(renderDrawing(drawing))).toBe('[1 p][2 (x pp)p][3 (x p)]');
  });

  it('starts a new group when the run is interrupted or the part changes', () => {
    const drawing: Drawing = {
      ...base,
      primitives: [construction([4, 88], [92, 88]), ...part('x', [a]), b, ...part('x', [c])],
    };
    expect(structure(renderDrawing(drawing))).toBe('[1 p][2 (x p)p(x p)]');
    const two: Drawing = { ...base, primitives: [...part('x', [a, b]), ...part('y', [c])] };
    expect(structure(renderDrawing(two))).toBe('[2 (x pp)(y p)]');
  });

  it('never changes a stroke: the index, and with it the seed, stays with the primitive', () => {
    const plain: Drawing = { ...base, primitives: [construction([4, 88], [92, 88]), a, b, c] };
    const marked: Drawing = { ...base, primitives: [construction([4, 88], [92, 88]), a, ...part('x', [b]), c] };
    expect(withoutParts(renderDrawing(marked))).toBe(renderDrawing(plain));
    // Moving a primitive does change it: that is why parts are marked in place.
    const moved: Drawing = { ...base, primitives: [construction([4, 88], [92, 88]), b, a, c] };
    expect(renderDrawing(moved)).not.toBe(renderDrawing(plain));
  });

  it('keeps order and count in part() and rejects names CSS could not select', () => {
    const marked = part('x', [a, b]);
    expect(marked).toHaveLength(2);
    expect(marked.map((p) => p.part)).toEqual(['x', 'x']);
    expect(marked.map((p) => p.from)).toEqual([a.from, b.from]);
    expect(a.part).toBeUndefined();
    expect(() => renderDrawing({ ...base, primitives: part('Tür 1', [a]) })).toThrow(/part name/);
  });
});

describe('hatching stroke', () => {
  it('is half the drawing stroke: .75 on icons, 1 on hero art', () => {
    expect(hatchStrokeWidth(SKETCHES.moebel)).toBe(0.75);
    expect(hatchStrokeWidth(SKETCHES['regal-404'])).toBe(1);
    expect(svgNumber(0.75)).toBe('.75');
    expect(svgNumber(1)).toBe('1');
    // SVGO reorders attributes, so match each one on the pass-3 group.
    const hatchGroup = (name: SketchName) => /<g\b[^>]*data-pass="3"[^>]*>/.exec(sketchSvg(name))?.[0] ?? '';
    expect(hatchGroup('moebel')).toContain('stroke-width=".75"');
    expect(hatchGroup('regal-404')).toContain('stroke-width="1"');
    expect(hatchGroup('konfigurator')).toContain('stroke-width="1"');
    expect(hatchGroup('konfigurator')).toContain('opacity=".55"');
  });
});

describe('renderSketch options', () => {
  it('adds class, data-draw and the size custom property', () => {
    const svg = renderSketch('moebel', { class: 'service-card__sketch', draw: 'scroll', size: '7rem' });
    expect(svg).toContain('class="sketch service-card__sketch"');
    expect(svg).toContain('data-draw="scroll"');
    expect(svg).toContain('style="--sketch-size: 7rem"');
    expect(renderSketch('moebel')).not.toContain('data-draw');
    expect(renderSketch('moebel')).not.toContain('style=');
  });
});

describe('UI icons', () => {
  it('resolve by name and carry one clean path each', () => {
    expect(ICON_NAMES.length).toBeGreaterThanOrEqual(14);
    for (const name of ICON_NAMES) {
      expect(isIconName(name)).toBe(true);
      const d = ICONS[name];
      expect(d, name).toMatch(/^M[\d.\- ]/);
      expect(d, `${name}: path grammar`).toMatch(/^[MmLlHhVvAaCcSsQqTtZz\d.\- ,]+$/);
      expect(name).toMatch(/^[a-z][a-z-]*$/);
    }
    expect(isIconName('nope')).toBe(false);
    for (const needed of ['phone', 'mail', 'map-pin', 'clock', 'arrow-right', 'arrow-left', 'chevron-down', 'close']) {
      expect(isIconName(needed), needed).toBe(true);
    }
    for (const needed of ['menu', 'external', 'check', 'star', 'play', 'plus', 'minus', 'sun', 'moon', 'monitor']) {
      expect(isIconName(needed), needed).toBe(true);
    }
  });

  it('stay inside the 24 px viewBox', () => {
    for (const name of ICON_NAMES) {
      for (const [x, y] of absolutePoints(ICONS[name])) {
        expect(x, `${name} x`).toBeGreaterThanOrEqual(0);
        expect(x, `${name} x`).toBeLessThanOrEqual(24);
        expect(y, `${name} y`).toBeGreaterThanOrEqual(0);
        expect(y, `${name} y`).toBeLessThanOrEqual(24);
      }
    }
  });
});

describe('geometry helpers', () => {
  it('clips a polygon to a rectangle', () => {
    const square: [number, number][] = [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ];
    expect(clipPolygon(square, 0, 0, 5, 5)).toEqual([
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ]);
    expect(clipPolygon(square, 2, 2, 5, 5)).toEqual([]);
    expect(polygonArea(square)).toBe(4);
  });

  it('tiles a herringbone without overlaps and covers the window', () => {
    const planks = herringbone(3, -3, 3, 0, 6);
    expect(planks.length).toBeGreaterThan(10);
    const total = planks.reduce((sum, p) => sum + polygonArea(p), 0);
    expect(total).toBeCloseTo(36, 1); // a gap-free, overlap-free tiling fills the 6 × 6 window
    expect(herringbone(3, -3, 3, 0, 6)).toEqual(planks);
  });

  it('builds bars, slabs and dimension lines', () => {
    expect(polygonArea(bar([0, 0], [10, 0], 4))).toBeCloseTo(40);
    const faces = slab(2, 0, 10, 20, 4, 10);
    expect(faces).toHaveLength(3);
    expect(faces.every((f) => f.pass === 2)).toBe(true);
    expect(polygonArea(faces[1]!.points)).toBeCloseTo(100); // top face: 20 wide, depth 10 → 5 high
    const dim = dimension(4, [0, 50], [100, 50], 3);
    expect(dim.points).toHaveLength(6);
    expect(dim.points[2]).toEqual([0, 50]);
    expect(dim.points[3]).toEqual([100, 50]);
  });
});

/**
 * Absolute end points of a path's drawing commands (enough to bound a drawing; curve control
 * points are included too, which only makes the check stricter).
 */
function absolutePoints(d: string): [number, number][] {
  const out: [number, number][] = [];
  let x = 0;
  let y = 0;
  for (const m of d.matchAll(/([MmLlHhVvCcSsQqTtAaZz])([^MmLlHhVvCcSsQqTtAaZz]*)/g)) {
    const cmd = m[1] ?? '';
    const nums = (m[2] ?? '').match(/-?\d*\.?\d+(?:e-?\d+)?/g)?.map(Number) ?? [];
    const rel = cmd === cmd.toLowerCase();
    const step = { M: 2, L: 2, T: 2, H: 1, V: 1, C: 6, S: 4, Q: 4, A: 7, Z: 0 }[cmd.toUpperCase()] ?? 0;
    for (let i = 0; step > 0 && i + step <= nums.length; i += step) {
      const seg = nums.slice(i, i + step);
      if (cmd.toUpperCase() === 'H') x = rel ? x + seg[0]! : seg[0]!;
      else if (cmd.toUpperCase() === 'V') y = rel ? y + seg[0]! : seg[0]!;
      else {
        const [px, py] = [seg[step - 2]!, seg[step - 1]!];
        x = rel ? x + px : px;
        y = rel ? y + py : py;
      }
      out.push([x, y]);
    }
  }
  return out;
}
