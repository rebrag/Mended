import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  InstancedMesh,
  Line,
  LineBasicMaterial,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { seededRandom } from "@/lib/game/selection";
import type { DayPeriod } from "@/lib/time";
import { ROOM, SPOTS, type CourtyardMaterials } from "./courtyard";
import { Kit } from "./kit";
import { C, type Mood } from "./palette";
import type { Textures } from "./textures";

export type Life = {
  group: Group;
  /** Brightness of the candles right now, 0..1, for the light they cast. */
  candleGlow: number;
  /** Brightness of the lanterns right now, 0..1. */
  lampGlow: number;
  update(now: number, dt: number): void;
};

/** A point along a string hung between two hooks, sagging in the middle. */
function hang(a: Vector3, b: Vector3, sag: number, t: number, out: Vector3): Vector3 {
  out.lerpVectors(a, b, t);
  out.y -= 4 * sag * t * (1 - t);
  return out;
}

/**
 * The small moving things: candle flames, lantern light, string lights, drifting motes or fireflies,
 * a glow on the plinth when today's moment is waiting, and a sparrow on the wall by day.
 */
export function buildLife(opts: {
  mood: Mood;
  period: DayPeriod;
  textures: Textures;
  materials: CourtyardMaterials;
  candlesLit: boolean;
  attention: boolean;
  still: boolean;
}): Life {
  const { mood, period, textures, materials, still } = opts;
  const group = new Group();
  const random = seededRandom(733);
  const lampsOn = mood.lamps > 0.05;

  const halo = (at: readonly [number, number, number], size: number, color: number, opacity: number) => {
    const sprite = new Sprite(
      new SpriteMaterial({
        map: textures.glow,
        color,
        transparent: true,
        opacity,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    sprite.position.set(at[0], at[1], at[2]);
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = 4;
    group.add(sprite);
    return sprite;
  };

  // --- Candles -----------------------------------------------------------------------------
  const flames: Sprite[] = [];
  const candleHalos: Sprite[] = [];
  if (opts.candlesLit) {
    for (const [x, y, z] of SPOTS.candles) {
      const flame = new Sprite(
        new SpriteMaterial({ map: textures.flame, transparent: true, depthWrite: false, toneMapped: false }),
      );
      flame.center.set(0.5, 0.06);
      flame.position.set(x, y + 0.262, z);
      flame.scale.set(0.034, 0.075, 1);
      flame.renderOrder = 5;
      group.add(flame);
      flames.push(flame);
      candleHalos.push(halo([x, y + 0.3, z], 0.62, C.goldBright, 0.5));
    }
  }

  // --- Lantern light -----------------------------------------------------------------------
  const lampHalos: Sprite[] = [];
  if (lampsOn) {
    for (const [x, y, z, s] of SPOTS.lanterns) {
      lampHalos.push(halo([x, y + 0.15 * s, z], 1.0 * s, C.lamp, 0.5 * mood.lamps));
    }
    lampHalos.push(halo([SPOTS.sconce[0], SPOTS.sconce[1] - 0.03, SPOTS.sconce[2]], 0.75, C.lamp, 0.45 * mood.lamps));
  }

  // The lantern hanging from the pergola sways a little, so it is its own small piece.
  const [hx, hy, hz] = SPOTS.hangingLantern;
  const hanging = new Group();
  hanging.position.set(hx, ROOM.wallH + 0.09, hz);
  const drop = ROOM.wallH + 0.09 - hy;
  const frame = new Kit();
  frame.cyl(0.005, 0.005, drop - 0.14, C.iron, { at: [0, -(drop - 0.14) / 2, 0] }, 5);
  frame.add(new ConeGeometry(0.13, 0.1, 6), C.brassDark, { at: [0, -drop + 0.13, 0] });
  frame.cyl(0.105, 0.105, 0.018, C.brassDark, { at: [0, -drop + 0.075, 0] }, 6);
  frame.cyl(0.105, 0.07, 0.03, C.brassDark, { at: [0, -drop - 0.155, 0] }, 6);
  frame.ball(0.018, C.brass, { at: [0, -drop - 0.185, 0] }, 5);
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + Math.PI / 6;
    frame.box(0.012, 0.22, 0.012, C.brassDark, { at: [Math.cos(a) * 0.098, -drop - 0.035, Math.sin(a) * 0.098] });
  }
  const frameMesh = frame.mesh(materials.props);
  frameMesh.castShadow = true;
  hanging.add(frameMesh);
  const pane = new Mesh(new CylinderGeometry(0.09, 0.09, 0.2, 6), materials.lampGlass);
  pane.position.y = -drop - 0.035;
  hanging.add(pane);
  group.add(hanging);
  const hangingHalo = lampsOn ? halo([hx, hy - 0.03, hz], 1.5, C.lamp, 0.55 * mood.lamps) : null;

  // --- String lights -----------------------------------------------------------------------
  const top = ROOM.wallH;
  const strands: [Vector3, Vector3, number][] = [
    [new Vector3(-2.26, top - 0.22, 1.2), new Vector3(2.26, top - 0.28, -0.25), 0.34],
    [new Vector3(2.26, top - 0.28, -0.25), new Vector3(-2.26, top - 0.24, -1.72), 0.34],
    [new Vector3(-2.26, top - 0.1, 3.2), new Vector3(2.26, top - 0.16, 1.32), 0.48],
  ];
  const bulbSpots: Vector3[] = [];
  const wire = new LineBasicMaterial({ color: C.ink });
  const point = new Vector3();
  for (const [a, b, sag] of strands) {
    const path: number[] = [];
    for (let i = 0; i <= 28; i++) {
      hang(a, b, sag, i / 28, point);
      path.push(point.x, point.y, point.z);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(path), 3));
    group.add(new Line(geometry, wire));
    const count = Math.round(a.distanceTo(b) / 0.31);
    for (let i = 1; i < count; i++) {
      hang(a, b, sag, i / count, point);
      bulbSpots.push(new Vector3(point.x, point.y - 0.035, point.z));
    }
  }
  const bulbMaterial = new MeshBasicMaterial({ color: lampsOn ? 0xfff0c8 : 0xcfc7b0, toneMapped: false });
  const bulbs = new InstancedMesh(new SphereGeometry(0.027, 8, 6), bulbMaterial, bulbSpots.length);
  const matrix = new Matrix4();
  bulbSpots.forEach((spot, i) => bulbs.setMatrixAt(i, matrix.makeTranslation(spot.x, spot.y, spot.z)));
  bulbs.instanceMatrix.needsUpdate = true;
  group.add(bulbs);
  let bulbGlow: PointsMaterial | null = null;
  if (lampsOn) {
    const geometry = new BufferGeometry();
    geometry.setAttribute(
      "position",
      new BufferAttribute(new Float32Array(bulbSpots.flatMap((s) => [s.x, s.y, s.z])), 3),
    );
    bulbGlow = new PointsMaterial({
      map: textures.glow,
      color: C.lamp,
      size: 0.34,
      transparent: true,
      opacity: 0.6 * mood.lamps,
      blending: AdditiveBlending,
      depthWrite: false,
    });
    const glows = new Points(geometry, bulbGlow);
    glows.renderOrder = 4;
    group.add(glows);
  }

  // --- A warm pool of light on the plinth when today's moment is waiting -------------------
  let pool: Mesh | null = null;
  if (opts.attention) {
    pool = new Mesh(
      new PlaneGeometry(1.7, 1.7),
      new MeshBasicMaterial({
        map: textures.glow,
        color: C.goldBright,
        transparent: true,
        opacity: 0.5,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    );
    pool.rotation.x = -Math.PI / 2;
    pool.position.set(SPOTS.plinth[0], SPOTS.plinth[1] + 0.004, SPOTS.plinth[2]);
    pool.renderOrder = 3;
    group.add(pool);
  }

  // --- Dust in the light by day, fireflies after dark --------------------------------------
  const night = period === "dusk" || period === "night";
  const moteCount = night ? 16 : 26;
  const homes = Array.from({ length: moteCount }, () => ({
    x: (random() * 2 - 1) * (ROOM.halfW - 0.4),
    y: 0.35 + random() * 2.2,
    z: ROOM.back + 0.5 + random() * 4.4,
    a: random() * 6.28,
    b: random() * 6.28,
    speed: 0.25 + random() * 0.4,
  }));
  const moteGeometry = new BufferGeometry();
  moteGeometry.setAttribute("position", new BufferAttribute(new Float32Array(moteCount * 3), 3));
  const moteMaterial = new PointsMaterial({
    map: textures.glow,
    color: night ? 0xf2e58a : 0xfff4dc,
    size: night ? 0.075 : 0.03,
    transparent: true,
    opacity: night ? 0.9 : 0.34,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const motes = new Points(moteGeometry, moteMaterial);
  motes.frustumCulled = false;
  motes.renderOrder = 4;
  group.add(motes);
  const placeMotes = (now: number) => {
    const positions = moteGeometry.attributes.position;
    homes.forEach((m, i) => {
      positions.setXYZ(
        i,
        m.x + Math.sin(now * m.speed * 0.5 + m.a) * 0.35,
        m.y + Math.sin(now * m.speed * 0.7 + m.b) * 0.22,
        m.z + Math.cos(now * m.speed * 0.4 + m.a + m.b) * 0.35,
      );
    });
    positions.needsUpdate = true;
  };
  placeMotes(0);

  // --- A sparrow on the wall, by day -------------------------------------------------------
  let bird: Group | null = null;
  if (period === "day" || period === "dawn") {
    bird = new Group();
    const body = new Kit();
    body.ball(0.05, 0x8a6a4a, { at: [0, 0.055, 0], scale: [1, 0.9, 1.35] }, 8);
    body.ball(0.034, 0x6f5238, { at: [0, 0.105, 0.045] }, 8);
    body.ball(0.03, C.linen, { at: [0, 0.045, 0.03], scale: [1, 0.8, 1.2] }, 6);
    body.add(new ConeGeometry(0.011, 0.03, 5), C.goldBright, { at: [0, 0.1, 0.085], turn: [Math.PI / 2, 0, 0] });
    body.box(0.03, 0.008, 0.07, 0x5a4330, { at: [0, 0.06, -0.08], turn: [0.35, 0, 0] });
    body.ball(0.005, C.ink, { at: [0.021, 0.115, 0.065] }, 4);
    body.ball(0.005, C.ink, { at: [-0.021, 0.115, 0.065] }, 4);
    const mesh = body.mesh(materials.props);
    mesh.castShadow = true;
    bird.add(mesh);
    bird.position.set(SPOTS.perch[0], SPOTS.perch[1], SPOTS.perch[2]);
    bird.rotation.y = 0.5;
    group.add(bird);
  }
  // The bird's next hop: when it starts, where it faces before and after, and how far along the wall it lands.
  let hop: { at: number; from: number; to: number; x0: number; x1: number } = {
    at: 3.5,
    from: 0.5,
    to: 0.5,
    x0: SPOTS.perch[0],
    x1: SPOTS.perch[0],
  };

  const life: Life = {
    group,
    candleGlow: opts.candlesLit ? 1 : 0,
    lampGlow: mood.lamps,
    update(now) {
      if (still) return;
      // Flames lean and stretch; no two quite in time.
      flames.forEach((flame, i) => {
        const f =
          Math.sin(now * (9 + i * 2.3)) * 0.5 + Math.sin(now * (15.7 + i)) * 0.3 + Math.sin(now * 3.1 + i) * 0.2;
        flame.scale.set(0.034 * (1 - f * 0.06), 0.075 * (1 + f * 0.09), 1);
        flame.material.rotation = f * 0.06;
        candleHalos[i].material.opacity = 0.46 + f * 0.07;
      });
      if (flames.length > 0) life.candleGlow = 0.92 + Math.sin(now * 9) * 0.05 + Math.sin(now * 15.7) * 0.03;

      const flicker = 0.95 + Math.sin(now * 6.1) * 0.025 + Math.sin(now * 13.3) * 0.02;
      life.lampGlow = mood.lamps * flicker;
      lampHalos.forEach((h, i) => {
        h.material.opacity =
          (i === lampHalos.length - 1 ? 0.45 : 0.5) * mood.lamps * (0.94 + Math.sin(now * 7 + i * 2) * 0.06);
      });
      hanging.rotation.z = Math.sin(now * 0.9) * 0.022;
      hanging.rotation.x = Math.sin(now * 0.63 + 1) * 0.016;
      if (hangingHalo) {
        hangingHalo.material.opacity = 0.55 * mood.lamps * flicker;
        hangingHalo.position.x = hx - Math.sin(now * 0.9) * 0.022 * drop;
      }
      if (bulbGlow) bulbGlow.opacity = 0.6 * mood.lamps * (0.95 + Math.sin(now * 2.2) * 0.05);

      if (pool) {
        const pulse = 0.5 + 0.5 * Math.sin((now / 2.6) * Math.PI * 2);
        (pool.material as MeshBasicMaterial).opacity = 0.28 + pulse * 0.34;
        pool.scale.setScalar(0.94 + pulse * 0.1);
      }

      placeMotes(now);
      if (night) moteMaterial.opacity = 0.55 + 0.4 * Math.sin(now * 1.3);

      if (bird) {
        const t = (now - hop.at) / 0.34;
        if (t >= 1) {
          bird.rotation.y = hop.to;
          bird.position.x = hop.x1;
          bird.position.y = SPOTS.perch[1];
          const next = hop.x1 + (random() - 0.5) * 0.5;
          hop = {
            at: now + 2.2 + random() * 4.5,
            from: hop.to,
            to: hop.to + (random() - 0.5) * 2.2,
            x0: hop.x1,
            x1: Math.max(SPOTS.perch[0] - 0.6, Math.min(SPOTS.perch[0] + 0.5, next)),
          };
        } else if (t > 0) {
          bird.rotation.y = hop.from + (hop.to - hop.from) * t;
          bird.position.x = hop.x0 + (hop.x1 - hop.x0) * t;
          bird.position.y = SPOTS.perch[1] + Math.sin(t * Math.PI) * 0.045;
        } else {
          // Between hops it bobs and looks about.
          bird.rotation.z = Math.sin(now * 2.1) * 0.05;
        }
      }
    },
  };
  return life;
}
