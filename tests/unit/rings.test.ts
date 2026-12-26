// Jahresringe generator (docs/design-system.md §3, plan §4.4): deterministic, small, and free of
// anything the CSP, html-validate or the a11y gates would reject.
import { gzipSync } from 'node:zlib';
import { describe, expect, it } from 'vitest';
import { buildRings, mulberry32, renderRings } from '../../src/lib/rings';

const YEAR = new Date().getFullYear();
const DEMO = { from: 2010, to: YEAR, milestones: [2010, 2018, 2023] };
/** ≤ ~6 KB per the task; the gz size is what the page actually pays. */
const MAX_BYTES = 6 * 1024;
/** The tree the limits were set for: 17 rings. Every further year adds about 350 B (90 B gz). */
const SIZED = { from: 2010, to: 2026 };

const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => from + i);
/** The path classes by year. The years are nested, so the paths come out from the bark inwards. */
const pathClasses = (svg: string) => [...svg.matchAll(/<path class="([^"]+)"/g)].map((m) => m[1]!).reverse();

describe('mulberry32', () => {
  it('is deterministic and uniform-ish in [0, 1)', () => {
    const a = mulberry32(42);
    const b = mulberry32(42);
    const seq = Array.from({ length: 1000 }, () => a());
    expect(Array.from({ length: 1000 }, () => b())).toEqual(seq);
    expect(Math.min(...seq)).toBeGreaterThanOrEqual(0);
    expect(Math.max(...seq)).toBeLessThan(1);
    const mean = seq.reduce((s, v) => s + v, 0) / seq.length;
    expect(mean).toBeGreaterThan(0.4);
    expect(mean).toBeLessThan(0.6);
  });
});

describe('buildRings', () => {
  it('renders the same SVG for the same input, a different one for another seed', () => {
    expect(renderRings(DEMO)).toBe(renderRings(DEMO));
    expect(renderRings({ ...DEMO, seed: 7 })).not.toBe(renderRings(DEMO));
    expect(renderRings({ ...DEMO, milestones: [2015] })).not.toBe(renderRings(DEMO));
  });

  it('draws one ring per year, radii strictly increasing, inside the box', () => {
    const { rings, size } = buildRings(DEMO);
    expect(rings).toHaveLength(YEAR - 2010 + 1);
    expect(rings.map((r) => r.year)).toEqual(Array.from({ length: rings.length }, (_, i) => 2010 + i));
    for (let i = 1; i < rings.length; i++) {
      expect(rings[i]!.radius).toBeGreaterThan(rings[i - 1]!.radius + 4);
    }
    expect(rings.at(-1)!.radius).toBeLessThan(size / 2);
    const numbers = rings.flatMap((r) => r.d.match(/-?\d+/g)!.map(Number));
    expect(numbers.every((n) => Number.isInteger(n))).toBe(true);
    expect(rings.every((r) => !r.d.includes('-0'))).toBe(true);
    // Centred on 0 0 (the SVG moves the tree to the middle of the box): each ring starts on the x axis.
    for (const ring of rings) {
      const [mx, my] = ring.d
        .match(/^M(-?\d+) (-?\d+)/)!
        .slice(1)
        .map(Number);
      expect(mx! / ring.radius).toBeGreaterThan(0.9);
      expect(mx! / ring.radius).toBeLessThan(1.1);
      expect(my).toBe(0);
    }
    const svg = renderRings(DEMO);
    expect(svg).toContain(`<g transform="translate(${size / 2} ${size / 2})"><circle class="rings__pith" r="2.5"/>`);
    expect(svg.match(/<path /g)).toHaveLength(rings.length);
  });

  it('marks the milestones and nothing else', () => {
    const { svg, rings } = buildRings(DEMO);
    expect(rings.filter((r) => r.milestone).map((r) => [r.year, r.milestone])).toEqual([
      [2010, 1],
      [2018, 2],
      [2023, 3],
    ]);
    const classes = pathClasses(svg);
    expect(classes).toHaveLength(rings.length);
    classes.forEach((cls, i) => {
      const mark = [2010, 2018, 2023].includes(2010 + i);
      expect(cls, String(2010 + i)).toBe(mark ? 'rings__ring rings__ring--mark' : 'rings__ring');
    });
  });

  it('groups the years by the milestone they lead up to', () => {
    const { groups, rings } = buildRings(DEMO);
    // The years after the last milestone join its group.
    expect(groups).toEqual([
      { milestone: 1, years: [2010] },
      { milestone: 2, years: range(2011, 2018) },
      { milestone: 3, years: range(2019, YEAR) },
    ]);
    expect(groups.flatMap((g) => g.years)).toEqual(rings.map((r) => r.year));
    for (const ring of rings)
      expect(ring.group, String(ring.year)).toBe(ring.year <= 2010 ? 1 : ring.year <= 2018 ? 2 : 3);
    // Years before the first milestone lead up to it.
    expect(buildRings({ from: 2010, to: 2020, milestones: [2014] }).groups).toEqual([
      { milestone: 1, years: range(2010, 2020) },
    ]);
  });

  it('keeps the milestone index of the caller, whatever the order', () => {
    const { groups, rings } = buildRings({ from: 2010, to: 2024, milestones: [2023, 2010, 2018, 2018] });
    expect(groups.map((g) => [g.milestone, g.years[0], g.years.at(-1)])).toEqual([
      [2, 2010, 2010],
      [3, 2011, 2018],
      [1, 2019, 2024],
    ]);
    expect(rings.find((r) => r.year === 2018)!.milestone).toBe(3);
    expect(buildRings({ from: 2010, to: 2012 }).groups).toEqual([]);
    expect(renderRings({ from: 2010, to: 2012 })).not.toContain('data-milestone');
  });

  it('nests the years inside out, the first year of each group naming its milestone', () => {
    const { svg, rings } = buildRings(DEMO);
    const years = [
      ...svg.matchAll(
        /<g data-year="(\d+)"(?: data-milestone="(\d+)")? transform="scale\(([\d.]+)\)"><g transform="scale\(([\d.]+)\)">/g,
      ),
    ];
    expect(years.map((m) => Number(m[1]))).toEqual(rings.map((r) => r.year));
    expect(years.filter((m) => m[2]).map((m) => [Number(m[1]), Number(m[2])])).toEqual([
      [2010, 1],
      [2011, 2],
      [2019, 3],
    ]);
    // Every year opens before the first path and closes after its own: 2 groups per year plus the root.
    expect(svg.indexOf('<path')).toBeGreaterThan(svg.lastIndexOf('<g '));
    expect(svg.match(/<g /g)).toHaveLength(2 * rings.length + 1);
    expect(svg.match(/<\/g>/g)).toHaveLength(2 * rings.length + 1);
    expect(svg.endsWith('</g></g></g></svg>')).toBe(true);
  });

  it('gives each year two scales that cancel: grown it is the path data, without the outer one it lies on the ring before', () => {
    const { svg, rings } = buildRings(DEMO);
    const pairs = [...svg.matchAll(/transform="scale\(([\d.]+)\)"><g transform="scale\(([\d.]+)\)"/g)].map(
      (m) => [Number(m[1]), Number(m[2])] as const,
    );
    expect(pairs).toHaveLength(rings.length);
    let drift = 1;
    pairs.forEach(([grow, shrink], i) => {
      const before = i === 0 ? 2.5 : rings[i - 1]!.radius;
      expect(grow).toBeGreaterThan(1);
      expect(grow, String(rings[i]!.year)).toBeCloseTo(rings[i]!.radius / before, 4);
      expect(Math.abs(grow * shrink - 1)).toBeLessThan(5e-5);
      drift *= grow * shrink;
    });
    // Nested, the rounding errors multiply: the outermost ring still lands within 1/20 of a unit.
    expect(Math.abs(drift - 1) * rings.at(-1)!.radius).toBeLessThan(0.05);
  });

  it('stays small', () => {
    const svg = renderRings({ ...DEMO, ...SIZED });
    const bytes = Buffer.byteLength(svg);
    expect(bytes, `${bytes} bytes (${gzipSync(svg).length} gz)`).toBeLessThanOrEqual(MAX_BYTES);
    expect(gzipSync(svg).length).toBeLessThanOrEqual(3 * 1024);
  });

  it('carries the presentation and a11y attributes and nothing the CSP rejects', () => {
    const svg = renderRings(DEMO);
    expect(svg.startsWith('<svg class="rings" viewBox="0 0 480 480"')).toBe(true);
    expect(svg).toContain('aria-hidden="true"');
    expect(svg).toContain('focusable="false"');
    expect(svg).toContain('stroke="currentColor"');
    expect(svg).toContain('fill="none"');
    expect(svg).not.toMatch(/<style|<script|<text|<title|\sstyle=|\sid=|\son[a-z]+=/i);
  });

  it('rejects an empty range and milestones outside it', () => {
    expect(() => renderRings({ from: 2020, to: 2010 })).toThrow(/range/);
    expect(() => renderRings({ from: 2010, to: 2020, milestones: [2021] })).toThrow(/outside/);
    expect(() => renderRings({ from: 2010.5, to: 2020 })).toThrow();
  });

  it('handles a single year', () => {
    const { rings } = buildRings({ from: 2026, to: 2026 });
    expect(rings).toHaveLength(1);
    expect(rings[0]!.milestone).toBe(0);
    expect(rings[0]!.group).toBe(0);
  });
});
