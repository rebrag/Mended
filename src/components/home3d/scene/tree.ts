import {
  BufferAttribute,
  BufferGeometry,
  CatmullRomCurve3,
  Color,
  ConeGeometry,
  Group,
  InstancedMesh,
  type Material,
  Matrix4,
  Mesh,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
} from "three";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";
import { hashString, seededRandom } from "@/lib/game/selection";
import { C } from "./palette";

const MAX_FRUIT = 21;

/** A limb that narrows towards its tip, following a curve. */
function limb(curve: CatmullRomCurve3, from: number, to: number, steps: number, sides = 6): BufferGeometry {
  const frames = curve.computeFrenetFrames(steps, false);
  const position: number[] = [];
  const normal: number[] = [];
  const index: number[] = [];
  const p = new Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, p);
    const radius = from + (to - from) * t;
    for (let s = 0; s < sides; s++) {
      const a = (s / sides) * Math.PI * 2;
      const nx = Math.cos(a) * frames.normals[i].x + Math.sin(a) * frames.binormals[i].x;
      const ny = Math.cos(a) * frames.normals[i].y + Math.sin(a) * frames.binormals[i].y;
      const nz = Math.cos(a) * frames.normals[i].z + Math.sin(a) * frames.binormals[i].z;
      position.push(p.x + nx * radius, p.y + ny * radius, p.z + nz * radius);
      normal.push(nx, ny, nz);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let s = 0; s < sides; s++) {
      const a = i * sides + s;
      const b = i * sides + ((s + 1) % sides);
      const c = a + sides;
      const d = b + sides;
      index.push(a, c, b, b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setAttribute("normal", new BufferAttribute(new Float32Array(normal), 3));
  geometry.setIndex(index);
  return geometry;
}

export type TreeOptions = {
  /** 0..1: how grown the tree is. */
  growth: number;
  /** One pomegranate per milestone (shown up to a limit). */
  fruit: number;
  seed: string;
  wood: Material;
  /** Material for leaves and fruit; it must honour per-instance colours. */
  foliage: Material;
  still?: boolean;
};

/**
 * A young pomegranate tree. It grows with the little one and bears fruit for her milestones.
 * The origin is where the trunk leaves the soil.
 */
export class TreeView {
  readonly group = new Group();
  /** Height of the crown above the soil, in metres. */
  readonly height: number;
  readonly spread: number;
  private still: boolean;

  constructor(opts: TreeOptions) {
    const growth = Math.max(0, Math.min(1, opts.growth));
    const random = seededRandom(hashString(`tree:${opts.seed}`));
    this.still = opts.still ?? false;

    const height = 0.42 + growth * 1.12;
    const girth = 0.014 + growth * 0.03;
    const bendX = (random() - 0.5) * 0.16;
    const bendZ = (random() - 0.5) * 0.12;
    const top = new Vector3((random() - 0.5) * 0.1, height, (random() - 0.5) * 0.08);
    const trunk = new CatmullRomCurve3([
      new Vector3(0, -0.04, 0),
      new Vector3(bendX * 0.6, height * 0.4, bendZ * 0.6),
      new Vector3(top.x - bendX * 0.5, height * 0.72, top.z - bendZ * 0.5),
      top,
    ]);
    const wood: BufferGeometry[] = [limb(trunk, girth, girth * 0.42, 10)];

    const branchCount = 2 + Math.round(growth * 5);
    const anchors: Vector3[] = [top.clone()];
    const start = new Vector3();
    for (let i = 0; i < branchCount; i++) {
      const t = 0.42 + (i / Math.max(1, branchCount - 1)) * 0.5;
      trunk.getPointAt(t, start);
      const around = i * 2.4 + random() * 0.8;
      const length = (0.16 + growth * 0.36) * (1 - t * 0.35) * (0.8 + random() * 0.4);
      const out = new Vector3(Math.cos(around), 0, Math.sin(around));
      const tip = start
        .clone()
        .addScaledVector(out, length)
        .add(new Vector3(0, length * (0.45 + random() * 0.35), 0));
      const elbow = start
        .clone()
        .addScaledVector(out, length * 0.5)
        .add(new Vector3(0, length * 0.08, 0));
      wood.push(limb(new CatmullRomCurve3([start.clone(), elbow, tip]), girth * 0.45, girth * 0.16, 6, 5));
      anchors.push(tip, elbow.clone().lerp(tip, 0.5));
    }

    const branches = new Mesh(mergeGeometries(wood), opts.wood);
    for (const g of wood) g.dispose();
    branches.castShadow = true;
    this.group.add(branches);

    // Leaves cluster around the crown and the branch tips.
    const leafCount = 46 + Math.round(growth * 250);
    const spread = 0.085 + growth * 0.16;
    const leaves = new InstancedMesh(new OctahedronGeometry(1, 0), opts.foliage, leafCount);
    const matrix = new Matrix4();
    const turn = new Quaternion();
    const where = new Vector3();
    const size = new Vector3();
    const axis = new Vector3();
    const color = new Color();
    const within = (anchor: Vector3, reach: number, flatten: number) => {
      // A random point inside a slightly squashed ball around the anchor.
      const a = random() * Math.PI * 2;
      const up = random() * 2 - 1;
      const r = Math.cbrt(random()) * reach;
      const ring = Math.sqrt(1 - up * up);
      return where.set(
        anchor.x + Math.cos(a) * ring * r,
        anchor.y + up * r * flatten,
        anchor.z + Math.sin(a) * ring * r,
      );
    };
    for (let i = 0; i < leafCount; i++) {
      within(anchors[i % anchors.length], spread, 0.8);
      turn.setFromAxisAngle(axis.set(random() - 0.5, random() - 0.5, random() - 0.5).normalize(), random() * Math.PI);
      const s = 0.03 + growth * 0.018 + random() * 0.014;
      size.set(s, s * 0.22, s * 0.5);
      leaves.setMatrixAt(i, matrix.compose(where, turn, size));
      const pick = random();
      leaves.setColorAt(i, color.set(pick < 0.42 ? C.oliveDark : pick < 0.84 ? C.olive : C.leaf));
    }
    leaves.castShadow = true;
    leaves.instanceMatrix.needsUpdate = true;
    if (leaves.instanceColor) leaves.instanceColor.needsUpdate = true;
    this.group.add(leaves);

    // Pomegranates, each with its little crown.
    const shown = Math.min(Math.max(0, Math.floor(opts.fruit)), MAX_FRUIT);
    const spots = Array.from({ length: MAX_FRUIT }, (_, i) =>
      within(anchors[(i + 1) % anchors.length], spread * 0.85, 0.7).clone(),
    );
    if (shown > 0) {
      const body = new SphereGeometry(1, 10, 8);
      const crown = new ConeGeometry(0.34, 0.5, 6, 1, true);
      crown.rotateX(Math.PI);
      crown.translate(0, -1.08, 0);
      const shape = mergeGeometries([body, crown]);
      body.dispose();
      crown.dispose();
      const fruit = new InstancedMesh(shape, opts.foliage, shown);
      const fruitSize = 0.036 + growth * 0.02;
      for (let i = 0; i < shown; i++) {
        where.copy(spots[i]);
        where.y -= fruitSize * 0.6;
        turn.setFromAxisAngle(axis.set(random() - 0.5, 0, random() - 0.5).normalize(), random() * 0.35);
        size.setScalar(fruitSize * (0.9 + random() * 0.2));
        fruit.setMatrixAt(i, matrix.compose(where, turn, size));
        fruit.setColorAt(i, color.set(random() < 0.5 ? C.pomegranate : C.pomegranateLight));
      }
      fruit.castShadow = true;
      fruit.instanceMatrix.needsUpdate = true;
      if (fruit.instanceColor) fruit.instanceColor.needsUpdate = true;
      this.group.add(fruit);
    }

    this.height = height + spread;
    this.spread = spread + (0.16 + growth * 0.36);
  }

  /** The whole tree sways from the base of its trunk, as if in a light breeze. */
  update(now: number) {
    if (this.still) return;
    this.group.rotation.z = Math.sin((now / 5.5) * Math.PI * 2) * 0.02;
    this.group.rotation.x = Math.sin((now / 7.3) * Math.PI * 2 + 1.3) * 0.012;
  }
}
