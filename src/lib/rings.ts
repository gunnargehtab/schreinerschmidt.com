// Jahresringe (docs/design-system.md §3 "Generated in code", §8 Über uns; plan §4.4).
// One growth ring per year from `from` to `to`, drawn as a closed polyline with a seeded wobble so
// the output is deterministic per build. No <style>, no text, no ids: the component supplies
// colours and motion via CSS (Jahresringe.astro).
//
// Groups: the years after the previous milestone up to and including a milestone form one group,
// which grows on that milestone's view timeline. Years after the last milestone join its group.
//
// Markup, built for the growth scene. The rings are nested, one year inside the other:
//
//   <g data-year="…" [data-milestone="n"] transform="scale(k)">   k = r / r_previous
//     <g transform="scale(1/k)">
//       …the next year, nested the same way…
//       <path class="rings__ring" d="…"/>
//     </g>
//   </g>
//
// The two scales cancel, so the drawing is exactly the path data. CSS can only animate towards
// values it knows, and it cannot read a per-ring number without `style=""`: the keyframe therefore
// says `from { transform: none }`, which takes the outer scale away and leaves the inner one. That
// shrinks the year and everything outside it onto the previous ring. A year that has not grown yet
// lies on the edge of the trunk (hidden until its turn), and growing moves that edge outwards,
// like a tree putting on a year. `data-milestone` (1-based, the order of the `milestones` array)
// sits on the first year of each group; the nesting hands it down to the rest. Inner rings are
// painted last, so a red milestone ring covers a year that is just leaving it.

export interface RingsOptions {
  /** First year (the pith). */
  from: number;
  /** Last year (the bark), inclusive. */
  to: number;
  /** Years to mark; unknown years (outside from…to) throw. */
  milestones?: readonly number[];
  /** PRNG seed; the same seed always yields the same SVG. */
  seed?: number;
  /** viewBox edge length. */
  size?: number;
}

/** Points per ring: 10° steps keep the polyline within a pixel of a true curve at display size. */
const STEPS = 36;
/** Low-frequency wobble shared by all rings (the trunk's shape) and a per-ring high-frequency ripple. */
const WOBBLE = [
  { harmonic: 2, amplitude: 0.04 },
  { harmonic: 3, amplitude: 0.022 },
  { harmonic: 5, amplitude: 0.01 },
] as const;
const RIPPLE_AMPLITUDE = 0.0045;
/** Radius the first ring grows from, the share of the box the rings may fill, and the dot. */
const PITH = 5;
const FILL = 0.92;
const PITH_DOT = PITH * 0.5;

/** mulberry32: small, seedable, good enough for wobble. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export interface Ring {
  year: number;
  /** Mean radius in viewBox units. */
  radius: number;
  /** 1-based milestone index if this year is a milestone, or 0. */
  milestone: number;
  /** 1-based index of the milestone whose group this year belongs to, or 0 without milestones. */
  group: number;
  /** Path data (`M … Z`, integer-rounded, relative segments, centred on 0 0). */
  d: string;
}

export interface RingGroup {
  /** 1-based milestone index (the order of the `milestones` array). */
  milestone: number;
  /** The years of the group, ascending. */
  years: number[];
}

export interface RingsResult {
  svg: string;
  rings: Ring[];
  /** Groups in growth order (inside out). */
  groups: RingGroup[];
  size: number;
}

/** Annual growth: wide early years, narrower later, with seeded variation (a tree, not a target). */
function growths(count: number, rand: () => number): number[] {
  const raw: number[] = [];
  for (let i = 0; i < count; i++) {
    const age = i / Math.max(count - 1, 1);
    raw.push((1.35 - 0.6 * age) * (0.7 + 0.6 * rand()));
  }
  return raw;
}

/** A closed ring around 0 0. */
function ringPath(radius: number, phases: readonly number[], ripplePhase: number): string {
  const points: [number, number][] = [];
  for (let i = 0; i < STEPS; i++) {
    const theta = (i / STEPS) * Math.PI * 2;
    let r = radius;
    WOBBLE.forEach(({ harmonic, amplitude }, k) => {
      r += radius * amplitude * Math.sin(harmonic * theta + (phases[k] ?? 0));
    });
    r += radius * RIPPLE_AMPLITUDE * Math.sin(11 * theta + ripplePhase);
    // `+ 0`: no negative zero in the path data.
    points.push([Math.round(r * Math.cos(theta)) + 0, Math.round(r * Math.sin(theta)) + 0]);
  }
  const [first] = points;
  if (!first) return '';
  let d = `M${first[0]} ${first[1]}`;
  for (let i = 1; i < points.length; i++) {
    const prev = points[i - 1];
    const cur = points[i];
    if (!prev || !cur) continue;
    const dx = cur[0] - prev[0];
    const dy = cur[1] - prev[1];
    d += `l${dx}${dy < 0 ? '' : ' '}${dy}`;
  }
  return `${d}z`;
}

/** The milestone whose group a year belongs to: the next one from that year on, else the last one. */
function groupOf(year: number, milestones: readonly number[]): number {
  let next = -1;
  let last = -1;
  milestones.forEach((m, i) => {
    const best = milestones[next];
    if (m >= year && (best === undefined || m < best)) next = i;
    const latest = milestones[last];
    if (latest === undefined || m > latest) last = i;
  });
  return (next === -1 ? last : next) + 1;
}

/** Five decimals: the rounding error of 30 nested pairs stays far below a tenth of a pixel. */
const scale = (value: number): string => String(Number(value.toFixed(5))).replace(/^0\./, '.');

/** Builds the rings; throws on an empty range or a milestone outside it. */
export function buildRings(options: RingsOptions): RingsResult {
  const { from, to, milestones = [], seed = 2010, size = 480 } = options;
  if (!Number.isInteger(from) || !Number.isInteger(to) || to < from) {
    throw new Error(`rings: invalid range ${from}–${to}`);
  }
  for (const year of milestones) {
    if (year < from || year > to) throw new Error(`rings: milestone ${year} is outside ${from}–${to}`);
  }
  const count = to - from + 1;
  const rand = mulberry32(seed);
  const phases = WOBBLE.map(() => rand() * Math.PI * 2);
  const raw = growths(count, rand);
  const total = raw.reduce((sum, g) => sum + g, 0);
  const outer = (size / 2) * FILL;
  const unit = (outer - PITH) / total;

  const rings: Ring[] = [];
  const groups: RingGroup[] = [];
  let radius = PITH;
  for (let i = 0; i < count; i++) {
    radius += (raw[i] ?? 0) * unit;
    const year = from + i;
    const group = groupOf(year, milestones);
    rings.push({
      year,
      radius,
      milestone: milestones.indexOf(year) + 1,
      group,
      d: ringPath(radius, phases, rand() * Math.PI * 2),
    });
    const current = groups.at(-1);
    if (current && current.milestone === group) current.years.push(year);
    else if (group) groups.push({ milestone: group, years: [year] });
  }

  // From the bark inwards, so each year wraps the years outside it.
  let nested = '';
  for (let i = rings.length - 1; i >= 0; i--) {
    const ring = rings[i];
    if (!ring) continue;
    const inner = rings[i - 1];
    const grow = ring.radius / (inner ? inner.radius : PITH_DOT);
    const starts = ring.group && ring.group !== inner?.group ? ` data-milestone="${ring.group}"` : '';
    const mark = ring.milestone ? ' rings__ring--mark' : '';
    nested =
      `<g data-year="${ring.year}"${starts} transform="scale(${scale(grow)})"><g transform="scale(${scale(1 / grow)})">` +
      `${nested}<path class="rings__ring${mark}" d="${ring.d}"/></g></g>`;
  }

  const centre = size / 2;
  const svg =
    `<svg class="rings" viewBox="0 0 ${size} ${size}" width="${size}" height="${size}" ` +
    'fill="none" stroke="currentColor" stroke-width="1.25" stroke-linejoin="round" ' +
    `aria-hidden="true" focusable="false"><g transform="translate(${centre} ${centre})">` +
    `<circle class="rings__pith" r="${PITH_DOT}"/>${nested}</g></svg>`;
  return { svg, rings, groups, size };
}

/** The inline SVG for the given years. */
export function renderRings(options: RingsOptions): string {
  return buildRings(options).svg;
}
