import {
  BoxGeometry,
  BufferAttribute,
  type BufferGeometry,
  Color,
  CylinderGeometry,
  Euler,
  LatheGeometry,
  type Material,
  Matrix4,
  Mesh,
  Quaternion,
  SphereGeometry,
  Vector2,
  Vector3,
} from "three";
import { RoundedBoxGeometry } from "three/addons/geometries/RoundedBoxGeometry.js";
import { mergeGeometries } from "three/addons/utils/BufferGeometryUtils.js";

export type Place = {
  at?: [number, number, number];
  /** Rotation in radians around x, y, z. */
  turn?: [number, number, number];
  scale?: number | [number, number, number];
};

const position = new Vector3();
const rotation = new Quaternion();
const euler = new Euler();
const size = new Vector3();

export function placeMatrix(place: Place, target = new Matrix4()): Matrix4 {
  const [x, y, z] = place.at ?? [0, 0, 0];
  const [rx, ry, rz] = place.turn ?? [0, 0, 0];
  const s = place.scale ?? 1;
  position.set(x, y, z);
  rotation.setFromEuler(euler.set(rx, ry, rz, "YXZ"));
  if (typeof s === "number") size.set(s, s, s);
  else size.set(s[0], s[1], s[2]);
  return target.compose(position, rotation, size);
}

/**
 * Builds many small coloured shapes and bakes them into one mesh.
 * The whole courtyard's furniture is drawn in a handful of draw calls this way.
 */
export class Kit {
  private parts: BufferGeometry[] = [];
  private matrix = new Matrix4();
  private color = new Color();

  /** Adds any geometry, painted one colour. The geometry is consumed. */
  add(geometry: BufferGeometry, color: number | Color, place: Place = {}): this {
    let part = geometry;
    if (geometry.index) {
      part = geometry.toNonIndexed();
      geometry.dispose();
    }
    part.applyMatrix4(placeMatrix(place, this.matrix));
    for (const name of Object.keys(part.attributes)) {
      if (name !== "position" && name !== "normal") part.deleteAttribute(name);
    }
    this.color.set(color);
    const count = part.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      colors[i * 3] = this.color.r;
      colors[i * 3 + 1] = this.color.g;
      colors[i * 3 + 2] = this.color.b;
    }
    part.setAttribute("color", new BufferAttribute(colors, 3));
    this.parts.push(part);
    return this;
  }

  /** A box centred on `at`. With a radius its edges are rounded off. */
  box(w: number, h: number, d: number, color: number, place: Place = {}, radius = 0): this {
    const r = Math.min(radius, w / 2, h / 2, d / 2);
    return this.add(r > 0 ? new RoundedBoxGeometry(w, h, d, 3, r) : new BoxGeometry(w, h, d), color, place);
  }

  /** An upright cylinder (or cone) centred on `at`. */
  cyl(top: number, bottom: number, h: number, color: number, place: Place = {}, sides = 14): this {
    return this.add(new CylinderGeometry(top, bottom, h, sides), color, place);
  }

  ball(r: number, color: number, place: Place = {}, detail = 10): this {
    return this.add(new SphereGeometry(r, detail + 2, detail), color, place);
  }

  /** A turned shape: [radius, height] pairs from bottom to top, spun around the upright axis. */
  lathe(profile: [number, number][], color: number, place: Place = {}, sides = 18): this {
    return this.add(
      new LatheGeometry(
        profile.map(([r, h]) => new Vector2(r, h)),
        sides,
      ),
      color,
      place,
    );
  }

  get empty(): boolean {
    return this.parts.length === 0;
  }

  /**
   * Bakes everything added so far into one mesh.
   * With `grounded`, things darken a little where they meet the floor, as if light struggles to reach there.
   */
  mesh(material: Material, grounded = false): Mesh {
    const merged = mergeGeometries(this.parts);
    for (const part of this.parts) part.dispose();
    this.parts = [];
    if (grounded) {
      const pos = merged.attributes.position;
      const col = merged.attributes.color;
      for (let i = 0; i < pos.count; i++) {
        const lift = Math.min(1, Math.max(0, pos.getY(i) / 0.3));
        const k = 0.74 + 0.26 * lift * (2 - lift);
        col.setXYZ(i, col.getX(i) * k, col.getY(i) * k, col.getZ(i) * k);
      }
    }
    return new Mesh(merged, material);
  }
}

/** A colour nudged lighter or darker, for giving neighbouring pieces a hand-made unevenness. */
export function tint(hex: number, by: number): number {
  const c = new Color(hex);
  c.offsetHSL(0, 0, by);
  return c.getHex();
}
