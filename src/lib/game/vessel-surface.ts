import { Delaunay } from "d3-delaunay";
import { hashString, seededRandom } from "./selection";
import { SHARDS_PER_VESSEL, VIEW_H, vesselProfile, type VesselShape } from "./vessel-shapes";

/**
 * The vessel as a solid of revolution, for the courtyard in three dimensions.
 *
 * The wall is unrolled into a flat sheet: `u` runs around the vessel and `v` runs down the wall
 * from the rim, across the foot, to the middle of the base. The sheet is broken into pieces there,
 * so every piece wraps the vessel properly instead of being a flat silhouette.
 * All lengths are in the same drawing units as the flat art (the vessel is VIEW_H tall at most).
 */

/** A point on the unrolled wall. */
export type UV = [number, number];

/** Where a point of the wall sits: distance from the axis, height above the base, and the outward normal. */
export type WallPoint = { r: number; h: number; nr: number; nh: number };

export type VesselSurface = {
  /** Length of the wall from the rim to the middle of the base. */
  length: number;
  /** Width of the unrolled sheet: one full turn around the vessel. */
  turn: number;
  /** Height of the rim above the base. */
  height: number;
  /** The widest the vessel gets, measured from its axis. */
  maxRadius: number;
  at(v: number): WallPoint;
  /** Angle around the axis, in radians, for a position across the sheet. */
  angle(u: number): number;
};

const BASE_STEPS = 5;
const surfaceCache = new Map<VesselShape, VesselSurface>();

export function vesselSurface(shape: VesselShape): VesselSurface {
  const cached = surfaceCache.get(shape);
  if (cached) return cached;

  const wall = vesselProfile(shape).map(([y, halfWidth]) => [halfWidth, VIEW_H - y] as [number, number]);
  const foot = wall[wall.length - 1][0];
  // Close the vessel underneath so you can't see through it from above.
  const points = [...wall];
  for (let i = 1; i <= BASE_STEPS; i++) points.push([foot * (1 - i / BASE_STEPS), 0]);

  const along = [0];
  for (let i = 1; i < points.length; i++) {
    along.push(along[i - 1] + Math.hypot(points[i][0] - points[i - 1][0], points[i][1] - points[i - 1][1]));
  }
  const length = along[along.length - 1];

  const normals = points.map((_, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const dr = b[0] - a[0];
    const dh = b[1] - a[1];
    const len = Math.hypot(dr, dh) || 1;
    return [-dh / len, dr / len] as [number, number];
  });

  // One turn is as wide as the vessel's average girth, so pieces keep their proportions on the wall.
  let girth = 0;
  for (let i = 1; i < wall.length; i++) {
    girth += ((wall[i][0] + wall[i - 1][0]) / 2) * (along[i] - along[i - 1]);
  }
  const meanRadius = girth / along[wall.length - 1];
  const turn = 2 * Math.PI * meanRadius;

  const surface: VesselSurface = {
    length,
    turn,
    height: wall[0][1],
    maxRadius: Math.max(...wall.map((p) => p[0])),
    at(v) {
      const s = Math.max(0, Math.min(length, v));
      let lo = 0;
      let hi = along.length - 1;
      while (hi - lo > 1) {
        const mid = (lo + hi) >> 1;
        if (along[mid] <= s) lo = mid;
        else hi = mid;
      }
      const span = along[hi] - along[lo] || 1;
      const t = (s - along[lo]) / span;
      const nr = normals[lo][0] + (normals[hi][0] - normals[lo][0]) * t;
      const nh = normals[lo][1] + (normals[hi][1] - normals[lo][1]) * t;
      const len = Math.hypot(nr, nh) || 1;
      return {
        r: points[lo][0] + (points[hi][0] - points[lo][0]) * t,
        h: points[lo][1] + (points[hi][1] - points[lo][1]) * t,
        nr: nr / len,
        nh: nh / len,
      };
    },
    angle(u) {
      return (u / turn) * 2 * Math.PI;
    },
  };
  surfaceCache.set(shape, surface);
  return surface;
}

export type SurfaceShard = {
  /** The piece's outline on the unrolled wall. Always convex. */
  ring: UV[];
  centroid: UV;
  /** Points of the piece's mesh. The first `outline` of them walk its edge in order. */
  points: UV[];
  outline: number;
  /** Triangles of the mesh, as indices into `points`. */
  triangles: number[];
  /** For each edge step, whether it borders another piece (where gold goes) rather than the rim. */
  crack: boolean[];
  /** Three numbers in -1..1 that give the piece its own tumble while it is loose. */
  spin: [number, number, number];
};

/** Signed area: positive when the outline runs counter-clockwise with v pointing up. */
function ringArea(ring: UV[]): number {
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    a += ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
  }
  return a / 2;
}

function ringCentroid(ring: UV[]): UV {
  let x = 0;
  let y = 0;
  let a = 0;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const f = ring[j][0] * ring[i][1] - ring[i][0] * ring[j][1];
    x += (ring[j][0] + ring[i][0]) * f;
    y += (ring[j][1] + ring[i][1]) * f;
    a += f;
  }
  if (a === 0) return ring[0];
  return [x / (3 * a), y / (3 * a)];
}

/** Fills a convex outline with a mesh fine enough to bend around the vessel. */
function tessellate(ring: UV[], length: number, step: number) {
  const eps = length * 1e-6;
  // Work in step-sized units so "one grid cell" means the same thing everywhere.
  const scaled = ring.map(([u, v]) => [u / step, v / step] as UV);
  const points: UV[] = [];
  const crack: boolean[] = [];
  for (let i = 0; i < scaled.length; i++) {
    const a = scaled[i];
    const b = scaled[(i + 1) % scaled.length];
    const onRim = ring[i][1] <= eps && ring[(i + 1) % ring.length][1] <= eps;
    const onPole = ring[i][1] >= length - eps && ring[(i + 1) % ring.length][1] >= length - eps;
    const steps = Math.max(1, Math.ceil(Math.hypot(b[0] - a[0], b[1] - a[1])));
    for (let k = 0; k < steps; k++) {
      points.push([a[0] + ((b[0] - a[0]) * k) / steps, a[1] + ((b[1] - a[1]) * k) / steps]);
      crack.push(!onRim && !onPole);
    }
  }
  const outline = points.length;

  const sign = ringArea(scaled) >= 0 ? 1 : -1;
  const edges = scaled.map((a, i) => {
    const b = scaled[(i + 1) % scaled.length];
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    return { a, dx: (b[0] - a[0]) / len, dy: (b[1] - a[1]) / len };
  });
  /** True when the point is inside the outline and not hugging its edge. */
  const wellInside = (p: UV) => edges.every((e) => sign * (e.dx * (p[1] - e.a[1]) - e.dy * (p[0] - e.a[0])) >= 0.4);

  const us = scaled.map((p) => p[0]);
  const vs = scaled.map((p) => p[1]);
  for (let row = Math.ceil(Math.min(...vs)); row <= Math.max(...vs); row++) {
    const shift = row % 2 === 0 ? 0 : 0.5;
    for (let col = Math.ceil(Math.min(...us) - shift); col + shift <= Math.max(...us); col++) {
      const p: UV = [col + shift, row];
      if (wellInside(p)) points.push(p);
    }
  }

  const triangles: number[] = [];
  const mesh = Delaunay.from(points).triangles;
  for (let i = 0; i < mesh.length; i += 3) {
    const [a, b, c] = [points[mesh[i]], points[mesh[i + 1]], points[mesh[i + 2]]];
    const area = Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1])) / 2;
    // Points along one straight edge make slivers with no area; leave those out.
    if (area > 1e-4) triangles.push(mesh[i], mesh[i + 1], mesh[i + 2]);
  }

  return { points: points.map(([u, v]) => [u * step, v * step] as UV), outline, triangles, crack };
}

const shardCache = new Map<string, SurfaceShard[]>();

/**
 * Breaks a vessel's wall into SHARDS_PER_VESSEL pieces, deterministically from the seed.
 * Like the flat art, pieces are ordered bottom-up so mending builds the vessel from its foot to its rim.
 * `detail` is how many mesh columns go around the vessel.
 */
export function vesselSurfaceShards(shape: VesselShape, seed: string, detail = 44): SurfaceShard[] {
  const key = `${shape}:${seed}:${detail}`;
  const cached = shardCache.get(key);
  if (cached) return cached;

  const surface = vesselSurface(shape);
  const { length, turn } = surface;
  const random = seededRandom(hashString(`surface:${seed}`));

  let sites: UV[] = [];
  while (sites.length < SHARDS_PER_VESSEL) {
    const v = random() * length;
    // Fewer pieces where the vessel is narrow, so they come out similar in size.
    if (random() * surface.maxRadius > surface.at(v).r) continue;
    sites.push([random() * turn, v]);
  }

  // The sheet joins up with itself around the vessel, so lay a copy on either side before dividing it.
  const cellsFor = (pts: UV[]) => {
    const all: UV[] = [];
    for (const k of [-1, 0, 1]) for (const [u, v] of pts) all.push([u + k * turn, v]);
    const voronoi = Delaunay.from(all).voronoi([-turn, 0, 2 * turn, length]);
    return pts.map((_, i) => {
      const cell = voronoi.cellPolygon(pts.length + i) as UV[] | null;
      return cell ? cell.slice(0, -1) : [];
    });
  };

  // Lloyd relaxation evens out piece sizes while keeping an organic look.
  let cells = cellsFor(sites);
  for (let iter = 0; iter < 2; iter++) {
    sites = cells.map((cell, i) => {
      if (cell.length < 3) return sites[i];
      const [u, v] = ringCentroid(cell);
      return [((u % turn) + turn) % turn, v] as UV;
    });
    cells = cellsFor(sites);
  }

  const spin = seededRandom(hashString(`spin:${seed}`));
  const step = turn / detail;
  const shards = cells
    .filter((ring) => ring.length > 2)
    .map((ring) => ({ ring, centroid: ringCentroid(ring) }))
    .sort((a, b) => b.centroid[1] - a.centroid[1] || a.centroid[0] - b.centroid[0])
    .map(({ ring, centroid }) => ({
      ring,
      centroid,
      ...tessellate(ring, length, step),
      spin: [spin() * 2 - 1, spin() * 2 - 1, spin() * 2 - 1] as [number, number, number],
    }));

  shardCache.set(key, shards);
  return shards;
}

/** Area of a piece's outline on the unrolled wall; used by tests. */
export function shardArea(shard: Pick<SurfaceShard, "ring">): number {
  return Math.abs(ringArea(shard.ring));
}
