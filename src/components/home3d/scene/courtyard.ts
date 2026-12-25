import {
  BoxGeometry,
  ConeGeometry,
  ExtrudeGeometry,
  Group,
  IcosahedronGeometry,
  type Material,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  Path,
  PlaneGeometry,
  Shape,
  TorusGeometry,
} from "three";
import { seededRandom } from "@/lib/game/selection";
import { Kit, tint } from "./kit";
import { C } from "./palette";
import type { Textures } from "./textures";

/** The courtyard's measurements, in metres. The floor is y = 0 and the back wall faces +z. */
export const ROOM = {
  halfW: 2.3,
  back: -2.0,
  front: 3.7,
  wallH: 3.0,
  thick: 0.35,
};

export const SPOTS = {
  /** Middle of the plinth's top, where the vessel stands. */
  plinth: [0, 0.8, 0.05] as const,
  /** Where the tree's trunk leaves the soil. */
  tree: [1.3, 0.33, -1.15] as const,
  /** Middle of the shelf's top surface. */
  shelf: [1.25, 2.02, ROOM.back + 0.14] as const,
  shelfWidth: 1.05,
  window: { x: 0, sill: 1.12, w: 1.1, h: 1.5 },
  door: { x: -1.5, w: 0.92, h: 2.2 },
  /** Middle of the photo wall, on the left-hand wall. */
  gallery: [-ROOM.halfW, 1.72, 1.15] as const,
  /** Two candles on the window sill. */
  candles: [
    [-0.36, 1.12, ROOM.back - 0.13],
    [-0.19, 1.12, ROOM.back - 0.2],
  ] as const,
  hangingLantern: [0.25, 2.34, 0.95] as const,
  /** Lanterns that stand about: [x, y, z, size]. */
  lanterns: [
    [1.62, 0, 2.62, 1],
    [-1.92, 0, 2.3, 0.85],
    [-2.12, 0.8, 1.72, 0.6],
  ] as const,
  sconce: [-0.8, 1.98, ROOM.back + 0.1] as const,
  /** Where the bird likes to sit, on top of the back wall. */
  perch: [-0.95, ROOM.wallH + 0.09, ROOM.back - 0.14] as const,
};

/** Traces an opening with a round top: flat bottom at y0, `w` wide and `h` tall overall. */
function archPath<T extends Path>(path: T, cx: number, y0: number, w: number, h: number): T {
  const r = w / 2;
  path.moveTo(cx - r, y0);
  path.lineTo(cx + r, y0);
  path.lineTo(cx + r, y0 + h - r);
  path.absarc(cx, y0 + h - r, r, 0, Math.PI, false);
  path.lineTo(cx - r, y0);
  return path;
}

/** A band of stone around an arched opening. */
function archTrim(cx: number, y0: number, w: number, h: number, band: number, depth: number): ExtrudeGeometry {
  // One outline, up the outside and back down the inside: the band is open at the bottom.
  const r = w / 2;
  const outer = r + band;
  const spring = y0 + h - r;
  const shape = new Shape();
  shape.moveTo(cx + r, y0);
  shape.lineTo(cx + outer, y0);
  shape.lineTo(cx + outer, spring);
  shape.absarc(cx, spring, outer, 0, Math.PI, false);
  shape.lineTo(cx - outer, y0);
  shape.lineTo(cx - r, y0);
  shape.lineTo(cx - r, spring);
  shape.absarc(cx, spring, r, Math.PI, 0, true);
  shape.lineTo(cx + r, y0);
  return new ExtrudeGeometry(shape, { depth, bevelEnabled: false, curveSegments: 14 });
}

function slab(from: number, to: number, height: number): ExtrudeGeometry {
  const shape = new Shape();
  shape.moveTo(from, 0);
  shape.lineTo(to, 0);
  shape.lineTo(to, height);
  shape.lineTo(from, height);
  shape.closePath();
  return new ExtrudeGeometry(shape, { depth: ROOM.thick, bevelEnabled: false });
}

export type CourtyardMaterials = {
  /** Vertex-coloured, lit: nearly everything solid. */
  props: MeshLambertMaterial;
  /** Lit material without vertex colours, for instanced leaves and fruit. */
  foliage: MeshLambertMaterial;
  wall: MeshLambertMaterial;
  floor: MeshLambertMaterial;
  rug: MeshLambertMaterial;
  /** The panes of every lantern: dull by day, glowing after dark. */
  lampGlass: MeshBasicMaterial;
  shade: MeshBasicMaterial;
};

export function courtyardMaterials(textures: Textures, lamps: number): CourtyardMaterials {
  textures.wall.repeat.set(1 / 2.4, 1 / 2.4);
  const glass = new MeshBasicMaterial({ color: 0xb9ab86, toneMapped: false });
  glass.color.lerp(glass.color.clone().set(0xffdd9c), Math.min(1, lamps * 1.2));
  return {
    props: new MeshLambertMaterial({ vertexColors: true }),
    foliage: new MeshLambertMaterial(),
    wall: new MeshLambertMaterial({ map: textures.wall }),
    floor: new MeshLambertMaterial({ map: textures.floor }),
    rug: new MeshLambertMaterial({ map: textures.rug }),
    lampGlass: glass,
    shade: new MeshBasicMaterial({
      map: textures.shade,
      color: 0x2a1c10,
      transparent: true,
      opacity: 0.3,
      depthWrite: false,
    }),
  };
}

/** A lantern with four panes. Returns nothing; its frame and glass go into the two kits. */
function lantern(frame: Kit, glass: Kit, x: number, y: number, z: number, s: number) {
  frame.box(0.2 * s, 0.03 * s, 0.2 * s, C.iron, { at: [x, y + 0.015 * s, z] });
  glass.box(0.14 * s, 0.24 * s, 0.14 * s, 0xffffff, { at: [x, y + 0.15 * s, z] });
  for (const [dx, dz] of [
    [-1, -1],
    [1, -1],
    [1, 1],
    [-1, 1],
  ]) {
    frame.box(0.018 * s, 0.25 * s, 0.018 * s, C.iron, { at: [x + dx * 0.075 * s, y + 0.15 * s, z + dz * 0.075 * s] });
  }
  frame.box(0.19 * s, 0.02 * s, 0.19 * s, C.iron, { at: [x, y + 0.28 * s, z] });
  frame.add(new ConeGeometry(0.135 * s, 0.09 * s, 4), C.iron, {
    at: [x, y + 0.335 * s, z],
    turn: [0, Math.PI / 4, 0],
  });
  frame.add(new TorusGeometry(0.035 * s, 0.006 * s, 5, 10), C.iron, { at: [x, y + 0.41 * s, z] });
}

/** A clay pot with soil in it. Its rim is `h` above its base. */
function pot(kit: Kit, x: number, y: number, z: number, r: number, h: number, color: number) {
  kit.lathe(
    [
      [r * 0.02, 0],
      [r * 0.72, 0],
      [r * 0.95, h * 0.62],
      [r, h * 0.9],
      [r * 1.1, h * 0.9],
      [r * 1.1, h],
      [r * 0.92, h],
      [r * 0.9, h * 0.88],
    ],
    color,
    { at: [x, y, z] },
    16,
  );
  kit.cyl(r * 0.9, r * 0.9, 0.02, C.woodDark, { at: [x, y + h * 0.88, z] }, 12);
}

export type Courtyard = {
  group: Group;
};

/**
 * The fixed parts of the courtyard: limestone walls, the arched window, the blue door with its
 * scroll case, the plinth and shelf, and everything that makes the place feel lived in.
 */
export function buildCourtyard(opts: { materials: CourtyardMaterials; child: boolean }): Courtyard {
  const { materials } = opts;
  const group = new Group();
  const random = seededRandom(41);
  const { halfW, back, front, wallH, thick } = ROOM;
  const win = SPOTS.window;
  const door = SPOTS.door;

  // --- Walls -------------------------------------------------------------------------------
  const reach = halfW + thick;
  const backShape = new Shape();
  const dr = door.w / 2;
  backShape.moveTo(-reach, 0);
  backShape.lineTo(door.x - dr, 0);
  backShape.lineTo(door.x - dr, door.h - dr);
  backShape.absarc(door.x, door.h - dr, dr, Math.PI, 0, true);
  backShape.lineTo(door.x + dr, 0);
  backShape.lineTo(reach, 0);
  backShape.lineTo(reach, wallH);
  backShape.lineTo(-reach, wallH);
  backShape.closePath();
  backShape.holes.push(archPath(new Path(), win.x, win.sill, win.w, win.h));

  const wall = (geometry: ExtrudeGeometry, x: number, z: number, turn: number) => {
    const mesh = new Mesh(geometry, materials.wall);
    mesh.position.set(x, 0, z);
    mesh.rotation.y = turn;
    mesh.receiveShadow = true;
    group.add(mesh);
  };
  wall(new ExtrudeGeometry(backShape, { depth: thick, bevelEnabled: false, curveSegments: 16 }), 0, back - thick, 0);
  wall(slab(-(front + thick), -(back - thick), wallH), -halfW - thick, 0, Math.PI / 2);
  wall(slab(back - thick, front + thick, wallH), halfW + thick, 0, -Math.PI / 2);
  wall(slab(-halfW, halfW, wallH), 0, front + thick, Math.PI);

  // --- Floor and rug -----------------------------------------------------------------------
  const floorW = halfW * 2 + thick * 2;
  const floorD = front - back + thick * 2;
  materials.floor.map?.repeat.set(floorW / 2, floorD / 2);
  const floor = new Mesh(new PlaneGeometry(floorW, floorD), materials.floor);
  floor.rotation.x = -Math.PI / 2;
  floor.position.set(0, 0, (front + back) / 2);
  floor.receiveShadow = true;
  group.add(floor);

  const rug = new Mesh(new PlaneGeometry(2.3, 1.5), materials.rug);
  rug.rotation.x = -Math.PI / 2;
  rug.position.set(0.3, 0.012, 1.42);
  rug.receiveShadow = true;
  group.add(rug);

  // Soft shade where the walls meet the floor, so the room feels grounded.
  const shadeStrip = (w: number, d: number, x: number, y: number, z: number, turn: number, upright: boolean) => {
    const geometry = new PlaneGeometry(w, d);
    if (!upright) geometry.rotateX(-Math.PI / 2);
    const strip = new Mesh(geometry, materials.shade);
    strip.position.set(x, y, z);
    strip.rotation.y = turn;
    strip.renderOrder = 1;
    group.add(strip);
  };
  const depth = front - back;
  const midZ = (front + back) / 2;
  shadeStrip(halfW * 2, 0.7, 0, 0.004, back + 0.35, Math.PI, false);
  shadeStrip(halfW * 2, 0.7, 0, 0.004, front - 0.35, 0, false);
  shadeStrip(depth, 0.7, -halfW + 0.35, 0.004, midZ, -Math.PI / 2, false);
  shadeStrip(depth, 0.7, halfW - 0.35, 0.004, midZ, Math.PI / 2, false);
  shadeStrip(halfW * 2, 0.8, 0, 0.4, back + 0.004, 0, true);
  shadeStrip(depth, 0.8, -halfW + 0.004, 0.4, midZ, Math.PI / 2, true);
  shadeStrip(depth, 0.8, halfW - 0.004, 0.4, midZ, -Math.PI / 2, true);

  const kit = new Kit();
  const glass = new Kit();

  // --- Coping along the tops of the walls --------------------------------------------------
  const cap = thick + 0.1;
  kit.box(reach * 2 + 0.1, 0.09, cap, C.wallShade, { at: [0, wallH + 0.045, back - thick / 2] }, 0.02);
  kit.box(reach * 2 + 0.1, 0.09, cap, C.wallShade, { at: [0, wallH + 0.045, front + thick / 2] }, 0.02);
  kit.box(cap, 0.09, depth + thick * 2, C.wallShade, { at: [-halfW - thick / 2, wallH + 0.045, midZ] }, 0.02);
  kit.box(cap, 0.09, depth + thick * 2, C.wallShade, { at: [halfW + thick / 2, wallH + 0.045, midZ] }, 0.02);

  // --- Window: stone surround, deep sill, painted mullions ---------------------------------
  kit.add(archTrim(win.x, win.sill, win.w, win.h, 0.1, 0.05), C.wallShade, { at: [0, 0, back] });
  kit.box(
    win.w + 0.36,
    0.08,
    thick + 0.16,
    C.wallShade,
    { at: [win.x, win.sill - 0.04, back - thick / 2 + 0.06] },
    0.015,
  );
  const spring = win.sill + win.h - win.w / 2;
  kit.box(0.045, win.h - 0.02, 0.04, C.door, { at: [win.x, win.sill + win.h / 2, back - thick + 0.05] });
  kit.box(win.w, 0.045, 0.04, C.door, { at: [win.x, spring, back - thick + 0.05] });
  kit.box(win.w, 0.04, 0.05, C.door, { at: [win.x, win.sill + 0.02, back - thick + 0.05] });

  // --- The blue door, with a small scroll case on its doorpost -----------------------------
  kit.add(archTrim(door.x, 0, door.w, door.h, 0.1, 0.05), C.wallShade, { at: [0, 0, back] });
  const leaf = archPath(new Shape(), door.x, 0, door.w, door.h);
  kit.add(new ExtrudeGeometry(leaf, { depth: 0.06, bevelEnabled: false, curveSegments: 14 }), C.door, {
    at: [0, 0, back - 0.16],
  });
  const doorFace = back - 0.1;
  for (const i of [1, 2, 3]) {
    const dx = -dr + (door.w / 4) * i;
    const top = door.h - dr + Math.sqrt(Math.max(0, dr * dr - dx * dx)) - 0.03;
    kit.box(0.014, top, 0.01, C.doorDark, { at: [door.x + dx, top / 2, doorFace] });
  }
  for (const y of [0.62, 1.52]) {
    kit.box(door.w - 0.08, 0.055, 0.014, C.doorDark, { at: [door.x, y, doorFace + 0.004] });
    for (const dx of [-0.34, -0.12, 0.12, 0.34])
      kit.ball(0.012, C.brass, { at: [door.x + dx, y, doorFace + 0.014] }, 5);
  }
  kit.cyl(
    0.03,
    0.03,
    0.012,
    C.brassDark,
    { at: [door.x + dr - 0.11, 1.08, doorFace + 0.006], turn: [Math.PI / 2, 0, 0] },
    10,
  );
  kit.ball(0.03, C.brass, { at: [door.x + dr - 0.11, 1.08, doorFace + 0.04] }, 8);
  kit.box(0.036, 0.14, 0.026, C.brass, { at: [door.x + dr + 0.05, 1.56, back + 0.062], turn: [0, 0, 0.31] }, 0.01);
  kit.box(door.w + 0.36, 0.07, 0.34, C.wallShade, { at: [door.x, 0.035, back + 0.15] }, 0.015);
  kit.box(0.72, 0.014, 0.42, C.straw, { at: [door.x, 0.007, back + 0.62] });
  kit.box(0.64, 0.016, 0.34, tint(C.straw, -0.08), { at: [door.x, 0.008, back + 0.62] });

  // Sandals left by the door: two pairs, and a tiny pair if there is a little one.
  const sandal = (x: number, z: number, s: number, strap: number, turn: number) => {
    kit.box(0.085 * s, 0.022 * s, 0.24 * s, C.woodLight, { at: [x, 0.011 * s, z], turn: [0, turn, 0] }, 0.01 * s);
    kit.box(0.09 * s, 0.03 * s, 0.03 * s, strap, { at: [x, 0.03 * s, z + 0.035 * s], turn: [0, turn, 0] }, 0.008 * s);
  };
  sandal(-0.72, back + 0.72, 1, C.woodDark, 0.12);
  sandal(-0.6, back + 0.7, 1, C.woodDark, 0.02);
  sandal(-0.45, back + 0.66, 0.9, C.pomegranate, -0.1);
  sandal(-0.34, back + 0.7, 0.9, C.pomegranate, 0.18);
  if (opts.child) {
    sandal(-0.22, back + 0.6, 0.46, C.goldBright, 0.3);
    sandal(-0.16, back + 0.66, 0.46, C.goldBright, -0.12);
  }

  // --- Plinth and shelf --------------------------------------------------------------------
  const [px, py, pz] = SPOTS.plinth;
  kit.box(0.54, py - 0.1, 0.54, C.wallShade, { at: [px, (py - 0.1) / 2, pz] }, 0.02);
  kit.box(0.6, 0.05, 0.6, tint(C.wallShade, -0.03), { at: [px, 0.025, pz] }, 0.012);
  kit.box(0.68, 0.1, 0.68, C.wall, { at: [px, py - 0.05, pz] }, 0.022);

  const [sx, sy, sz] = SPOTS.shelf;
  kit.box(SPOTS.shelfWidth, 0.045, 0.28, C.wood, { at: [sx, sy - 0.0225, sz] }, 0.008);
  for (const dx of [-0.38, 0.38]) {
    kit.box(0.04, 0.2, 0.04, C.woodDark, { at: [sx + dx, sy - 0.145, back + 0.02] });
    kit.box(0.04, 0.24, 0.035, C.woodDark, { at: [sx + dx, sy - 0.13, back + 0.11], turn: [-0.83, 0, 0] });
  }

  // --- Pergola: a beam from wall to wall, rafters back to the house wall, thin laths on top --
  kit.box(reach * 2, 0.15, 0.13, C.wood, { at: [0, wallH + 0.165, 1.25] });
  for (let i = 0; i < 9; i++) {
    const x = -2 + i * 0.5;
    kit.box(0.07, 0.11, 3.65, i % 2 ? C.wood : tint(C.wood, -0.05), { at: [x, wallH + 0.145, -0.37] });
  }
  for (const z of [-1.7, -1.1, -0.5, 0.1, 0.7, 1.3]) {
    kit.box(4.35, 0.03, 0.05, C.woodDark, { at: [0, wallH + 0.215, z] });
  }

  // --- Stone bench along the right wall, with cushions --------------------------------------
  const benchX = halfW - 0.28;
  kit.box(0.56, 0.4, 2.6, C.wallShade, { at: [benchX, 0.2, 1.1] }, 0.03);
  kit.box(0.62, 0.05, 2.68, C.wall, { at: [benchX - 0.01, 0.425, 1.1] }, 0.02);
  kit.box(0.52, 0.11, 2.44, C.door, { at: [benchX, 0.505, 1.1] }, 0.05);
  kit.box(0.525, 0.03, 2.46, tint(C.door, 0.12), { at: [benchX, 0.475, 1.1] }, 0.012);
  const pillows: [number, number, number][] = [
    [0.28, C.pomegranate, 0.06],
    [1.02, C.straw, -0.05],
    [1.74, C.linen, 0.08],
  ];
  for (const [z, color, lean] of pillows) {
    kit.box(0.15, 0.4, 0.6, color, { at: [halfW - 0.12, 0.77, z], turn: [lean, 0, -0.24] }, 0.07);
  }
  kit.box(0.13, 0.3, 0.44, C.cream, { at: [halfW - 0.24, 0.72, 2.12], turn: [0.1, 0.25, -0.32] }, 0.06);
  // A folded throw over the near end, and an open book left where someone was reading.
  kit.box(0.46, 0.05, 0.42, C.olive, { at: [benchX, 0.585, -0.02] }, 0.022);
  kit.box(0.05, 0.3, 0.42, C.olive, { at: [benchX - 0.27, 0.44, -0.02] }, 0.022);
  kit.box(0.44, 0.012, 0.03, C.cream, { at: [benchX, 0.612, 0.1] });
  kit.box(0.15, 0.012, 0.2, C.cream, { at: [benchX - 0.1, 0.574, 0.72], turn: [0, 0.3, 0.1] });
  kit.box(0.15, 0.012, 0.2, C.cream, { at: [benchX + 0.045, 0.574, 0.675], turn: [0, 0.3, -0.1] });
  kit.box(0.31, 0.008, 0.21, C.pomegranate, { at: [benchX - 0.028, 0.565, 0.698], turn: [0, 0.3, 0] });

  // --- Low brass table with tea ------------------------------------------------------------
  const [tx, tz] = [0.95, 1.28];
  kit.lathe(
    [
      [0.001, 0],
      [0.36, 0],
      [0.385, 0.04],
      [0.37, 0.04],
      [0.35, 0.014],
      [0.001, 0.014],
    ],
    C.brass,
    { at: [tx, 0.4, tz] },
    28,
  );
  for (let i = 0; i < 3; i++) {
    const a = (i / 3) * Math.PI * 2 + 0.5;
    kit.cyl(0.016, 0.022, 0.43, C.woodDark, {
      at: [tx + Math.cos(a) * 0.17, 0.2, tz + Math.sin(a) * 0.17],
      turn: [Math.sin(a) * 0.32, 0, -Math.cos(a) * 0.32],
    });
  }
  kit.lathe(
    [
      [0.001, 0],
      [0.055, 0],
      [0.082, 0.035],
      [0.078, 0.085],
      [0.045, 0.118],
      [0.028, 0.126],
      [0.034, 0.136],
      [0.001, 0.15],
    ],
    C.brass,
    { at: [tx - 0.1, 0.414, tz - 0.06] },
    14,
  );
  kit.ball(0.012, C.brassDark, { at: [tx - 0.1, 0.57, tz - 0.06] }, 5);
  kit.cyl(0.008, 0.014, 0.11, C.brass, { at: [tx - 0.02, 0.5, tz - 0.06], turn: [0, 0, -0.9] }, 6);
  kit.add(new TorusGeometry(0.038, 0.007, 5, 10, Math.PI), C.brass, {
    at: [tx - 0.178, 0.48, tz - 0.06],
    turn: [0, 0, Math.PI / 2],
  });
  for (const [dx, dz] of [
    [0.1, 0.1],
    [0.02, 0.19],
  ]) {
    kit.cyl(0.027, 0.021, 0.075, C.tea, { at: [tx + dx, 0.452, tz + dz] }, 10);
    kit.cyl(0.029, 0.029, 0.008, C.cream, { at: [tx + dx, 0.492, tz + dz] }, 10);
  }
  kit.cyl(0.08, 0.06, 0.014, C.cream, { at: [tx + 0.17, 0.421, tz - 0.12] }, 14);
  for (const [dx, dz] of [
    [0.15, -0.13],
    [0.19, -0.1],
    [0.18, -0.15],
  ]) {
    kit.ball(0.018, C.wood, { at: [tx + dx, 0.438, tz + dz], scale: [1, 0.7, 1.4] }, 5);
  }

  // A leather pouf to pull up.
  kit.ball(0.3, C.woodLight, { at: [0.12, 0.17, 2.0], scale: [1, 0.56, 1] }, 12);
  kit.cyl(0.1, 0.1, 0.012, C.cream, { at: [0.12, 0.337, 2.0] }, 12);

  // --- Console under the photo wall --------------------------------------------------------
  const [, , gz] = SPOTS.gallery;
  const cx = -halfW + 0.2;
  kit.box(0.4, 0.04, 1.5, C.wood, { at: [cx, 0.78, gz] }, 0.008);
  kit.box(0.34, 0.03, 1.4, C.woodDark, { at: [cx, 0.24, gz] });
  for (const dz of [-0.7, 0.7]) {
    for (const dx of [-0.16, 0.16]) kit.box(0.045, 0.76, 0.045, C.woodDark, { at: [cx + dx, 0.38, gz + dz] });
  }
  kit.cyl(0.17, 0.14, 0.22, C.straw, { at: [cx, 0.365, gz - 0.35] }, 12);
  kit.cyl(0.15, 0.15, 0.012, tint(C.straw, -0.12), { at: [cx, 0.476, gz - 0.35] }, 12);
  const books: [number, number, number][] = [
    [0.3, C.door, 0],
    [0.27, C.pomegranate, 0.2],
    [0.24, C.linen, -0.15],
  ];
  books.forEach(([w, color, turn], i) => {
    kit.box(0.2, 0.035, w, color, { at: [cx, 0.818 + i * 0.036, gz - 0.42], turn: [0, turn, 0] }, 0.004);
  });
  kit.lathe(
    [
      [0.001, 0],
      [0.045, 0],
      [0.09, 0.035],
      [0.098, 0.06],
      [0.09, 0.06],
      [0.04, 0.012],
      [0.001, 0.012],
    ],
    C.cream,
    { at: [cx, 0.8, gz + 0.08] },
    14,
  );

  // --- Pots and plants ---------------------------------------------------------------------
  const [treeX, treeY, treeZ] = SPOTS.tree;
  pot(kit, treeX, 0, treeZ, 0.27, treeY / 0.88, C.clay);

  // Lavender in a tall jar beside the door.
  pot(kit, -0.74, 0, back + 0.3, 0.19, 0.44, C.clayLight);
  for (let i = 0; i < 16; i++) {
    const a = random() * Math.PI * 2;
    const lean = 0.12 + random() * 0.3;
    const h = 0.3 + random() * 0.2;
    const sx0 = -0.74 + Math.cos(a) * 0.05;
    const sz0 = back + 0.3 + Math.sin(a) * 0.05;
    kit.cyl(
      0.004,
      0.006,
      h,
      C.olive,
      {
        at: [sx0 + Math.cos(a) * lean * h * 0.5, 0.4 + h * 0.48, sz0 + Math.sin(a) * lean * h * 0.5],
        turn: [Math.sin(a) * lean, 0, -Math.cos(a) * lean],
      },
      4,
    );
    kit.ball(
      0.02,
      random() > 0.5 ? C.lavender : tint(C.lavender, 0.08),
      {
        at: [sx0 + Math.cos(a) * lean * h, 0.4 + h * 0.96, sz0 + Math.sin(a) * lean * h],
        scale: [1, 2.3, 1],
      },
      5,
    );
  }

  // An aloe in the corner by the door.
  pot(kit, -2.0, 0, back + 0.92, 0.17, 0.3, C.clay);
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    const lean = i % 2 ? 0.75 : 0.4;
    const len = i % 2 ? 0.3 : 0.38;
    kit.add(new ConeGeometry(0.035, len, 5), i % 2 ? C.leaf : C.olive, {
      at: [
        -2.0 + Math.cos(a) * Math.sin(lean) * len * 0.45,
        0.27 + Math.cos(lean) * len * 0.5,
        back + 0.92 + Math.sin(a) * Math.sin(lean) * len * 0.45,
      ],
      turn: [Math.sin(a) * lean, 0, -Math.cos(a) * lean],
      scale: [1, 1, 0.5],
    });
  }

  // Geraniums on the sill, opposite the candles.
  pot(kit, 0.34, win.sill, back - 0.15, 0.075, 0.11, C.clay);
  kit.add(new IcosahedronGeometry(0.1, 0), C.olive, { at: [0.34, win.sill + 0.17, back - 0.15], scale: [1, 0.75, 1] });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    kit.add(new IcosahedronGeometry(0.03, 0), i % 2 ? C.pomegranate : C.pomegranateLight, {
      at: [0.34 + Math.cos(a) * 0.075, win.sill + 0.22 + (i % 3) * 0.02, back - 0.15 + Math.sin(a) * 0.06],
    });
  }

  // Rosemary at the far end of the bench.
  pot(kit, 1.86, 0, -0.52, 0.16, 0.28, C.clayLight);
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * Math.PI * 2;
    kit.add(new ConeGeometry(0.07, 0.36 + (i % 3) * 0.06, 5), i % 2 ? C.oliveDark : C.olive, {
      at: [1.86 + Math.cos(a) * 0.07, 0.42 + (i % 3) * 0.03, -0.52 + Math.sin(a) * 0.07],
      turn: [Math.sin(a) * 0.25, 0, -Math.cos(a) * 0.25],
    });
  }

  // A succulent on the console.
  pot(kit, cx, 0.8, gz + 0.42, 0.06, 0.08, C.clayLight);
  kit.add(new IcosahedronGeometry(0.06, 0), C.leaf, { at: [cx, 0.9, gz + 0.42], scale: [1, 0.6, 1] });

  // Bougainvillea climbing the back corner and spilling along the pergola.
  pot(kit, 2.02, 0, back + 0.26, 0.2, 0.34, C.clay);
  kit.cyl(0.018, 0.028, 2.85, C.woodDark, { at: [2.1, 1.7, back + 0.2], turn: [0.03, 0, -0.03] }, 5);
  // Each cluster is a loose spray of papery bracts with a few leaves showing through.
  const cluster = (x: number, y: number, z: number, r: number) => {
    const count = 5 + Math.floor(random() * 3);
    for (let k = 0; k < count; k++) {
      const leafy = random() < 0.26;
      const color = leafy ? (random() < 0.5 ? C.leaf : C.olive) : random() < 0.4 ? C.blossomLight : C.blossom;
      kit.add(new OctahedronGeometry(r * (0.36 + random() * 0.24), 0), color, {
        at: [x + (random() - 0.5) * r * 1.8, y + (random() - 0.5) * r * 1.25, z + (random() - 0.5) * r * 1.8],
        turn: [random() * 3, random() * 3, random() * 3],
        scale: [1, 0.5, 0.82],
      });
    }
  };
  for (let i = 0; i < 26; i++) {
    cluster(2.08 - random() * 0.3, 1.5 + random() * 1.6, back + 0.1 + random() * 0.28, 0.09 + random() * 0.08);
  }
  for (let i = 0; i < 44; i++) {
    const along = random();
    const depthIn = random();
    cluster(
      2.15 - along * 2.1,
      wallH + 0.2 + random() * 0.1 - (depthIn < 0.25 ? random() * 0.4 : 0),
      back + 0.1 + depthIn * (1.7 - along * 0.9),
      0.1 + random() * 0.1,
    );
  }
  for (let i = 0; i < 12; i++) {
    cluster(2.2 - random() * 0.12, wallH + 0.05 - random() * 0.5, back + 0.3 + random() * 1.6, 0.08 + random() * 0.06);
  }

  // --- Small things that say somebody lives here -------------------------------------------
  // A broom in the corner.
  kit.cyl(0.012, 0.012, 1.3, C.woodLight, { at: [-2.14, 0.72, back + 0.2], turn: [0.1, 0, -0.1] }, 6);
  kit.add(new ConeGeometry(0.09, 0.24, 8), C.straw, { at: [-2.21, 0.13, back + 0.13], turn: [0.1, 0, -0.1] });

  // A watering can by her tree.
  kit.cyl(0.09, 0.1, 0.18, C.door, { at: [0.74, 0.09, back + 0.52] }, 12);
  kit.cyl(0.012, 0.02, 0.22, C.door, { at: [0.61, 0.15, back + 0.52], turn: [0, 0, 0.9] }, 6);
  kit.add(new ConeGeometry(0.03, 0.03, 8), C.doorDark, { at: [0.52, 0.225, back + 0.52], turn: [0, 0, 0.9 + Math.PI] });
  kit.add(new TorusGeometry(0.065, 0.009, 5, 10, Math.PI), C.doorDark, {
    at: [0.83, 0.12, back + 0.52],
    turn: [0, 0, -Math.PI / 2],
  });

  if (opts.child) {
    // Wooden blocks and a pull-along duck, left out on the rug.
    const blocks: [number, number, number, number, number][] = [
      [-0.5, 0.047, 1.05, C.door, 0.3],
      [-0.42, 0.047, 1.07, C.pomegranate, -0.2],
      [-0.46, 0.117, 1.06, C.goldBright, 0.6],
      [-0.28, 0.047, 1.22, C.olive, 1.1],
      [-0.58, 0.047, 1.26, C.cream, 0.5],
    ];
    for (const [x, y, z, color, turn] of blocks) {
      kit.box(0.07, 0.07, 0.07, color, { at: [x, y, z], turn: [0, turn, 0] }, 0.008);
    }
    const [dx, dz] = [-0.18, 1.62];
    kit.ball(0.06, C.goldBright, { at: [dx, 0.1, dz], scale: [1.25, 0.9, 0.85] }, 8);
    kit.ball(0.04, C.goldBright, { at: [dx + 0.065, 0.16, dz] }, 8);
    kit.add(new ConeGeometry(0.016, 0.04, 6), C.clay, { at: [dx + 0.11, 0.155, dz], turn: [0, 0, -Math.PI / 2] });
    kit.ball(0.007, C.ink, { at: [dx + 0.09, 0.172, dz + 0.026] }, 4);
    kit.ball(0.007, C.ink, { at: [dx + 0.09, 0.172, dz - 0.026] }, 4);
    for (const [wx, wz] of [
      [-0.04, 0.05],
      [0.04, 0.05],
      [-0.04, -0.05],
      [0.04, -0.05],
    ]) {
      kit.cyl(0.025, 0.025, 0.014, C.pomegranate, { at: [dx + wx, 0.037, dz + wz], turn: [Math.PI / 2, 0, 0] }, 10);
    }
    kit.ball(0.055, C.pomegranateLight, { at: [0.82, 0.067, 2.02] }, 8);
  }

  // --- Lanterns ----------------------------------------------------------------------------
  for (const [x, y, z, s] of SPOTS.lanterns) lantern(kit, glass, x, y, z, s);
  const [scx, scy, scz] = SPOTS.sconce;
  kit.box(0.1, 0.2, 0.03, C.iron, { at: [scx, scy, back + 0.015] }, 0.01);
  kit.box(0.03, 0.03, 0.1, C.iron, { at: [scx, scy + 0.06, back + 0.06] });
  glass.box(0.09, 0.14, 0.09, 0xffffff, { at: [scx, scy - 0.03, scz] });
  kit.box(0.11, 0.02, 0.11, C.iron, { at: [scx, scy + 0.045, scz] });
  kit.box(0.11, 0.02, 0.11, C.iron, { at: [scx, scy - 0.105, scz] });

  // --- Candles in brass holders on the sill (their flames are lit elsewhere) ---------------
  for (const [x, y, z] of SPOTS.candles) {
    kit.cyl(0.045, 0.05, 0.012, C.brass, { at: [x, y + 0.006, z] }, 12);
    kit.cyl(0.01, 0.014, 0.05, C.brassDark, { at: [x, y + 0.035, z] }, 8);
    kit.cyl(0.03, 0.016, 0.022, C.brass, { at: [x, y + 0.07, z] }, 10);
    kit.cyl(0.015, 0.016, 0.17, C.cream, { at: [x, y + 0.165, z] }, 10);
    kit.cyl(0.002, 0.002, 0.014, C.ink, { at: [x, y + 0.257, z] }, 4);
  }

  const props = kit.mesh(materials.props, true);
  props.castShadow = true;
  props.receiveShadow = true;
  group.add(props);
  group.add(glass.mesh(materials.lampGlass));

  return { group };
}

/** An unseen box that marks where a tap counts as touching something. */
export function tapBox(
  material: Material,
  size: [number, number, number],
  at: readonly [number, number, number],
  data: Record<string, unknown>,
): Mesh {
  const box = new Mesh(new BoxGeometry(...size), material);
  box.position.set(at[0], at[1], at[2]);
  Object.assign(box.userData, data);
  box.updateMatrixWorld();
  return box;
}
