import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  DoubleSide,
  Group,
  LatheGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Points,
  PointsMaterial,
  Quaternion,
  Sprite,
  SpriteMaterial,
  type Texture,
  Vector2,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { SHARDS_PER_VESSEL, type VesselShape } from "@/lib/game/vessel-shapes";
import { vesselSurface, vesselSurfaceShards, type SurfaceShard, type VesselSurface } from "@/lib/game/vessel-surface";
import { C } from "./palette";

/** Metres per drawing unit: the tallest vessel stands about 70cm. */
export const VESSEL_SCALE = 0.0029;
/** How thick the clay is, in drawing units. */
const THICKNESS = 4.4;
const SEAM_WIDTH = 2.7;
const SEAM_LIFT = 0.5;
/** The soft light around each seam, as a multiple of the seam's own width. */
const GLOW_SPREAD = 2.8;

export type VesselMaterials = {
  clay: MeshLambertMaterial;
  gold: MeshLambertMaterial;
  seamGlow: MeshBasicMaterial;
  ghost: MeshBasicMaterial;
  halo: SpriteMaterial;
  sparkle: PointsMaterial;
};

export function vesselMaterials(clay: Texture, glow: Texture): VesselMaterials {
  return {
    clay: new MeshLambertMaterial({ map: clay, vertexColors: true }),
    gold: new MeshLambertMaterial({ color: C.gold, emissive: C.goldBright, emissiveIntensity: 0.6 }),
    seamGlow: new MeshBasicMaterial({
      color: C.goldBright,
      transparent: true,
      opacity: 0.22,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    ghost: new MeshBasicMaterial({
      color: 0xcdb894,
      transparent: true,
      opacity: 0.13,
      depthWrite: false,
      side: DoubleSide,
    }),
    halo: new SpriteMaterial({
      map: glow,
      color: C.goldBright,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
    sparkle: new PointsMaterial({
      map: glow,
      color: C.goldBright,
      size: 0.05,
      transparent: true,
      blending: AdditiveBlending,
      depthWrite: false,
    }),
  };
}

/** One piece's points on the vessel, worked out once and shared by its clay and its gold. */
type Frame = {
  shard: SurfaceShard;
  outer: Vector3[];
  inner: Vector3[];
  normals: Vector3[];
  /** Where the piece sits when it is part of the vessel. */
  center: Vector3;
  /** Which way it drifts when it is loose: outward, and never down into the plinth. */
  away: Vector3;
};

function wallPoint(surface: VesselSurface, u: number, v: number, offset: number, out: Vector3, normal?: Vector3) {
  const angle = surface.angle(u);
  const wall = surface.at(v);
  const sin = Math.sin(angle);
  const cos = Math.cos(angle);
  const r = Math.max(0, wall.r + wall.nr * offset);
  const h = wall.h + wall.nh * offset;
  out.set(r * sin * VESSEL_SCALE, h * VESSEL_SCALE, r * cos * VESSEL_SCALE);
  normal?.set(wall.nr * sin, wall.nh, wall.nr * cos);
}

function frameShard(surface: VesselSurface, shard: SurfaceShard): Frame {
  const outer: Vector3[] = [];
  const inner: Vector3[] = [];
  const normals: Vector3[] = [];
  for (const [u, v] of shard.points) {
    const p = new Vector3();
    const n = new Vector3();
    const q = new Vector3();
    wallPoint(surface, u, v, 0, p, n);
    wallPoint(surface, u, v, -THICKNESS, q);
    outer.push(p);
    normals.push(n);
    inner.push(q);
  }
  const center = new Vector3();
  const normal = new Vector3();
  wallPoint(surface, shard.centroid[0], shard.centroid[1], -THICKNESS / 2, center, normal);
  const angle = surface.angle(shard.centroid[0]);
  const away = new Vector3(Math.sin(angle), 0, Math.cos(angle))
    .multiplyScalar(Math.max(normal.x * Math.sin(angle) + normal.z * Math.cos(angle), 0.55))
    .add(new Vector3(0, Math.max(normal.y, 0.12), 0))
    .normalize();
  return { shard, outer, inner, normals, center, away };
}

const e1 = new Vector3();
const e2 = new Vector3();
const face = new Vector3();

/** The clay of one piece: its outside, its inside, and the broken edge between them. */
function shardGeometry(surface: VesselSurface, frame: Frame): BufferGeometry {
  const { shard, outer, inner, normals, center } = frame;
  const n = shard.points.length;
  const m = shard.outline;
  const count = n * 2 + m * 4;
  const position = new Float32Array(count * 3);
  const normal = new Float32Array(count * 3);
  const color = new Float32Array(count * 3);
  const uv = new Float32Array(count * 2);
  const index: number[] = [];

  const write = (i: number, p: Vector3, nrm: Vector3, flip: number, shade: [number, number, number], from: number) => {
    position.set([p.x, p.y, p.z], i * 3);
    normal.set([nrm.x * flip, nrm.y * flip, nrm.z * flip], i * 3);
    color.set(shade, i * 3);
    const [u, v] = shard.points[from];
    uv.set([(surface.angle(u) / (Math.PI * 2)) * 3, surface.at(v).h / surface.height], i * 2);
  };

  for (let i = 0; i < n; i++) {
    write(i, outer[i], normals[i], 1, [1, 1, 1], i);
    write(n + i, inner[i], normals[i], -1, [0.5, 0.46, 0.44], i);
  }
  for (let t = 0; t < shard.triangles.length; t += 3) {
    const a = shard.triangles[t];
    let b = shard.triangles[t + 1];
    let c = shard.triangles[t + 2];
    e1.subVectors(outer[b], outer[a]);
    e2.subVectors(outer[c], outer[a]);
    if (face.crossVectors(e1, e2).dot(normals[a]) < 0) [b, c] = [c, b];
    index.push(a, b, c, n + a, n + c, n + b);
  }

  // The broken edge, a shade paler than the fired surface.
  for (let k = 0; k < m; k++) {
    const a = k;
    const b = (k + 1) % m;
    const base = n * 2 + k * 4;
    e1.subVectors(outer[b], outer[a]);
    e2.subVectors(inner[a], outer[a]);
    face.crossVectors(e1, e2).normalize();
    const mid = e1.addVectors(outer[a], outer[b]).multiplyScalar(0.5).sub(center);
    const flip = face.dot(mid) < 0 ? -1 : 1;
    const edge: [number, number, number] = [1.16, 1.08, 1];
    write(base, outer[a], face, flip, edge, a);
    write(base + 1, outer[b], face, flip, edge, b);
    write(base + 2, inner[b], face, flip, edge, b);
    write(base + 3, inner[a], face, flip, edge, a);
    if (flip > 0) index.push(base, base + 1, base + 2, base, base + 2, base + 3);
    else index.push(base, base + 2, base + 1, base, base + 3, base + 2);
  }

  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(position, 3));
  geometry.setAttribute("normal", new BufferAttribute(normal, 3));
  geometry.setAttribute("color", new BufferAttribute(color, 3));
  geometry.setAttribute("uv", new BufferAttribute(uv, 2));
  geometry.setIndex(index);
  return geometry;
}

const side = new Vector3();
const lifted = new Vector3();

/** A ribbon of gold along every crack of one piece, in order around its edge so it can be drawn on. */
function seamGeometry(frame: Frame, width: number, lift: number, overlap = 0.08): BufferGeometry | null {
  const { shard, outer, normals } = frame;
  const m = shard.outline;
  const position: number[] = [];
  const normal: number[] = [];
  const half = (width / 2) * VESSEL_SCALE;
  for (let k = 0; k < m; k++) {
    if (!shard.crack[k]) continue;
    const next = (k + 1) % m;
    const a = lifted
      .copy(outer[k])
      .addScaledVector(normals[k], lift * VESSEL_SCALE)
      .clone();
    const b = lifted
      .copy(outer[next])
      .addScaledVector(normals[next], lift * VESSEL_SCALE)
      .clone();
    e1.subVectors(b, a);
    side.crossVectors(normals[k], e1);
    if (side.lengthSq() < 1e-12) continue;
    side.normalize().multiplyScalar(half);
    // Run each step a touch long so neighbouring steps overlap rather than leave pinholes at bends.
    e1.multiplyScalar(overlap);
    a.sub(e1);
    b.add(e1);
    const corners = [
      [a.x - side.x, a.y - side.y, a.z - side.z],
      [b.x - side.x, b.y - side.y, b.z - side.z],
      [b.x + side.x, b.y + side.y, b.z + side.z],
      [a.x + side.x, a.y + side.y, a.z + side.z],
    ];
    for (const i of [0, 1, 2, 0, 2, 3]) {
      position.push(...corners[i]);
      const nrm = i === 1 || i === 2 ? normals[next] : normals[k];
      normal.push(nrm.x, nrm.y, nrm.z);
    }
  }
  if (position.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  return geometry;
}

type Loose = {
  mesh: Mesh;
  rest: Vector3;
  adrift: Vector3;
  tumble: Quaternion;
  period: number;
  phase: number;
};

type Landing = Loose & {
  seam: Mesh | null;
  seamGlow: Mesh | null;
  seamCount: number;
  sparkles: Points;
  velocities: Vector3[];
  origin: Vector3;
  startedAt: number | null;
  /** Spring position: 1 is adrift, 0 is home. */
  p: number;
  speed: number;
  done: boolean;
};

const IDENTITY = new Quaternion();
const axis = new Vector3();

export type VesselOptions = {
  shape: VesselShape;
  seed: string;
  mended: number;
  /** Index of a piece to fly into place. It must be the newest mended one. */
  landing?: number | null;
  materials: VesselMaterials;
  /** Small vessels on the shelf: coarser mesh, no ghost of the missing shape. */
  compact?: boolean;
  /** How strongly the light inside shows, 0..1, set by the time of day. */
  glow?: number;
  still?: boolean;
};

/**
 * A clay vessel in the round, broken into 18 pieces.
 * Mended pieces sit in place with gold in their cracks; the rest drift loosely around it.
 */
export class VesselView {
  readonly group = new Group();
  /** Height of the rim above the base, in metres. */
  readonly height: number;
  readonly radius: number;
  private loose: Loose[] = [];
  private landing: Landing | null = null;
  private halo: Sprite;
  private haloFrom: number;
  private haloTo: number;
  private onLanded: (() => void) | null = null;
  private still: boolean;

  constructor(opts: VesselOptions) {
    const { shape, seed, materials, compact = false } = opts;
    const mended = Math.max(0, Math.min(SHARDS_PER_VESSEL, opts.mended));
    const landingIndex = opts.landing != null && opts.landing === mended - 1 ? opts.landing : null;
    const surface = vesselSurface(shape);
    const frames = vesselSurfaceShards(shape, seed, compact ? 26 : 44).map((s) => frameShard(surface, s));
    this.height = surface.height * VESSEL_SCALE;
    this.radius = surface.maxRadius * VESSEL_SCALE;
    this.still = opts.still ?? false;

    const settled: BufferGeometry[] = [];
    const seams: BufferGeometry[] = [];
    const glows: BufferGeometry[] = [];

    frames.forEach((frame, i) => {
      const geometry = shardGeometry(surface, frame);
      if (i < mended && i !== landingIndex) {
        settled.push(geometry);
        const seam = seamGeometry(frame, SEAM_WIDTH, SEAM_LIFT);
        if (seam) seams.push(seam);
        const glow = compact ? null : seamGeometry(frame, SEAM_WIDTH * GLOW_SPREAD, SEAM_LIFT * 1.6, 0);
        if (glow) glows.push(glow);
        return;
      }

      // A piece that moves is centred on itself so it tumbles about its own middle.
      geometry.translate(-frame.center.x, -frame.center.y, -frame.center.z);
      const mesh = new Mesh(geometry, materials.clay);
      // The clay is thinner than the shadow map can resolve, so it casts shadows but takes none.
      mesh.castShadow = true;
      const drift = (13 + (i % 4) * 4) * VESSEL_SCALE * 1.15;
      const [sx, sy, sz] = frame.shard.spin;
      const piece: Loose = {
        mesh,
        rest: frame.center.clone(),
        adrift: frame.center.clone().addScaledVector(frame.away, drift),
        tumble: new Quaternion().setFromAxisAngle(
          axis.set(sx, sy, sz).normalize(),
          (0.1 + Math.abs(sx) * 0.12) * Math.sign(sy || 1),
        ),
        period: 2.6 + (i % 5) * 0.35,
        phase: (i * 0.7) % 2.4,
      };
      mesh.position.copy(piece.adrift);
      mesh.quaternion.copy(piece.tumble);
      this.group.add(mesh);

      if (i !== landingIndex) {
        this.loose.push(piece);
        return;
      }
      const seamGeo = seamGeometry(frame, SEAM_WIDTH, SEAM_LIFT);
      const glowGeo = seamGeometry(frame, SEAM_WIDTH * GLOW_SPREAD, SEAM_LIFT * 1.6, 0);
      const seam = seamGeo ? new Mesh(seamGeo, materials.gold) : null;
      const seamGlow = glowGeo ? new Mesh(glowGeo, materials.seamGlow) : null;
      for (const s of [seam, seamGlow]) {
        if (!s) continue;
        s.geometry.setDrawRange(0, 0);
        this.group.add(s);
      }
      const whole = mended >= SHARDS_PER_VESSEL;
      const sparkCount = whole ? 22 : 11;
      const sparkGeo = new BufferGeometry();
      sparkGeo.setAttribute("position", new BufferAttribute(new Float32Array(sparkCount * 3), 3));
      const sparkles = new Points(sparkGeo, materials.sparkle.clone());
      sparkles.visible = false;
      sparkles.frustumCulled = false;
      this.group.add(sparkles);
      const origin = frame.center.clone().addScaledVector(frame.away, THICKNESS * VESSEL_SCALE);
      const reach = whole ? 0.24 : 0.13;
      this.landing = {
        ...piece,
        seam,
        seamGlow,
        seamCount: seamGeo ? seamGeo.attributes.position.count : 0,
        sparkles,
        origin,
        velocities: Array.from({ length: sparkCount }, (_, k) => {
          const a = (k / sparkCount) * Math.PI * 2 + (k % 2) * 0.3;
          const lift = ((k * 37) % 10) / 10;
          return new Vector3(Math.cos(a), 0.25 + lift * 0.6, Math.sin(a))
            .addScaledVector(frame.away, 0.7)
            .normalize()
            .multiplyScalar(reach * (0.7 + lift * 0.5));
        }),
        startedAt: null,
        p: 1,
        speed: 0,
        done: false,
      };
    });

    if (settled.length > 0) {
      const body = new Mesh(mergeGeometries(settled), materials.clay);
      body.castShadow = true;
      this.group.add(body);
      for (const g of settled) g.dispose();
    }
    if (seams.length > 0) {
      this.group.add(new Mesh(mergeGeometries(seams), materials.gold));
      for (const g of seams) g.dispose();
    }
    if (glows.length > 0) {
      this.group.add(new Mesh(mergeGeometries(glows), materials.seamGlow));
      for (const g of glows) g.dispose();
    }

    if (!compact && mended < SHARDS_PER_VESSEL) {
      // A faint ghost of the whole shape, so the eye can see what the pieces are becoming.
      const profile: Vector2[] = [];
      for (let i = 0; i <= 48; i++) {
        // Kept just inside the clay, so it never fights with the pieces that are already home.
        const wall = surface.at((surface.length * i) / 48);
        const r = wall.r - wall.nr * THICKNESS * 0.5;
        const h = wall.h - wall.nh * THICKNESS * 0.5;
        profile.push(new Vector2(Math.max(r, 0.001) * VESSEL_SCALE, h * VESSEL_SCALE));
      }
      const ghost = new Mesh(new LatheGeometry(profile.reverse(), 40), materials.ghost);
      ghost.renderOrder = 2;
      this.group.add(ghost);
    }

    // The light inside, brighter with every mended piece.
    const strength = opts.glow ?? 1;
    this.haloTo = ((mended / SHARDS_PER_VESSEL) * 0.9 + 0.1) * strength;
    this.haloFrom = landingIndex === null ? this.haloTo : ((landingIndex / SHARDS_PER_VESSEL) * 0.9 + 0.1) * strength;
    this.halo = new Sprite(materials.halo.clone());
    this.halo.material.opacity = this.haloFrom;
    const spread = Math.max(this.height, this.radius * 2) * (compact ? 1.9 : 2.3);
    this.halo.scale.set(spread, spread, 1);
    this.halo.position.set(0, this.height * 0.5, 0);
    this.halo.renderOrder = 3;
    this.group.add(this.halo);
  }

  /** How much of the vessel is mended right now, 0..1, counting a piece in flight as not yet home. */
  get light(): number {
    return this.halo.material.opacity;
  }

  /** Begins flying the newest piece home. `done` runs once it has settled and its gold is drawn. */
  land(now: number, done: () => void) {
    if (!this.landing) return done();
    this.landing.startedAt = now;
    this.onLanded = done;
  }

  update(now: number, dt: number) {
    if (!this.still) {
      for (const piece of this.loose) {
        const swing = Math.sin(((now + piece.phase) / piece.period) * Math.PI);
        piece.mesh.position.copy(piece.adrift);
        piece.mesh.position.y += swing * 1.6 * VESSEL_SCALE * 1.4;
        piece.mesh.rotation.setFromQuaternion(piece.tumble);
        piece.mesh.rotateY(swing * 0.035);
      }
    }
    const breathe = this.still ? 1 : 0.925 + 0.075 * Math.sin((now / 5) * Math.PI * 2);
    const landing = this.landing;
    if (!landing || landing.startedAt === null) {
      this.halo.material.opacity = (landing ? this.haloFrom : this.haloTo) * breathe;
      return;
    }

    const t = now - landing.startedAt;
    // The piece springs home after a short pause.
    if (t > 0.25 && !landing.done) {
      const step = Math.min(dt, 1 / 30);
      landing.speed += (-70 * landing.p - 14 * landing.speed) * step;
      landing.p += landing.speed * step;
    }
    const p = landing.done ? 0 : landing.p;
    landing.mesh.position.lerpVectors(landing.rest, landing.adrift, p);
    landing.mesh.quaternion.slerpQuaternions(IDENTITY, landing.tumble, Math.max(0, Math.min(1, p)));

    // Then gold runs along its cracks.
    const draw = Math.max(0, Math.min(1, (t - 1.0) / 1.1));
    const eased = draw < 0.5 ? 2 * draw * draw : 1 - Math.pow(-2 * draw + 2, 2) / 2;
    const shown = Math.floor((landing.seamCount / 6) * eased) * 6;
    landing.seam?.geometry.setDrawRange(0, shown);
    landing.seamGlow?.geometry.setDrawRange(0, shown);

    // And a little burst of gold where it landed.
    const burst = (t - 1.05) / 1.2;
    landing.sparkles.visible = burst > 0 && burst < 1;
    if (landing.sparkles.visible) {
      const positions = landing.sparkles.geometry.attributes.position;
      const out = 1 - Math.pow(1 - burst, 3);
      landing.velocities.forEach((v, i) => {
        positions.setXYZ(
          i,
          landing.origin.x + v.x * out,
          landing.origin.y + v.y * out - 0.05 * burst * burst,
          landing.origin.z + v.z * out,
        );
      });
      positions.needsUpdate = true;
      (landing.sparkles.material as PointsMaterial).opacity = burst < 0.2 ? burst / 0.2 : 1 - (burst - 0.2) / 0.8;
    }

    const brighten = Math.max(0, Math.min(1, (t - 0.9) / 1.2));
    this.halo.material.opacity = (this.haloFrom + (this.haloTo - this.haloFrom) * brighten) * breathe;

    if (t > 2.4 && !landing.done) {
      landing.done = true;
      landing.mesh.position.copy(landing.rest);
      landing.mesh.quaternion.copy(IDENTITY);
      this.onLanded?.();
      this.onLanded = null;
    }
  }
}
