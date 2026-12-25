import {
  AdditiveBlending,
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Group,
  type Material,
  Mesh,
  MeshBasicMaterial,
  Points,
  PointsMaterial,
  ShaderMaterial,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  Vector3,
} from "three";
import { seededRandom } from "@/lib/game/selection";
import type { DayPeriod } from "@/lib/time";
import { Kit } from "./kit";
import { C, type Mood } from "./palette";
import type { Textures } from "./textures";

const SKY_VERTEX = /* glsl */ `
  varying vec3 vDir;
  void main() {
    vDir = position;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const SKY_FRAGMENT = /* glsl */ `
  uniform vec3 zenith;
  uniform vec3 sky;
  uniform vec3 horizon;
  uniform vec3 glow;
  uniform vec3 glowDir;
  uniform float glowStrength;
  varying vec3 vDir;
  void main() {
    vec3 d = normalize(vDir);
    float h = clamp(d.y, 0.0, 1.0);
    vec3 c = mix(horizon, sky, smoothstep(0.0, 0.3, h));
    c = mix(c, zenith, smoothstep(0.22, 0.95, h));
    float toward = max(dot(normalize(vec3(d.x, d.y * 1.8, d.z)), glowDir), 0.0);
    c = mix(c, glow, pow(toward, 5.0) * glowStrength * (1.0 - smoothstep(0.0, 0.55, h)));
    gl_FragColor = vec4(c, 1.0);
    #include <colorspace_fragment>
  }
`;

/** Rolling hills as a flat silhouette all the way round, like the ones in the window of the flat art. */
function ridge(radius: number, low: number, high: number, seed: number): BufferGeometry {
  const random = seededRandom(seed);
  const steps = 72;
  const phase = [random() * 6, random() * 6, random() * 6];
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * Math.PI * 2;
    const wave =
      0.5 + 0.28 * Math.sin(a * 3 + phase[0]) + 0.16 * Math.sin(a * 7 + phase[1]) + 0.06 * Math.sin(a * 13 + phase[2]);
    const h = low + (high - low) * Math.max(0, Math.min(1, wave));
    position.push(Math.cos(a) * radius, h, Math.sin(a) * radius, Math.cos(a) * radius, -2, Math.sin(a) * radius);
    if (i < steps) {
      const k = i * 2;
      index.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(new Float32Array(position), 3));
  geometry.setIndex(index);
  return geometry;
}

export type Outside = {
  group: Group;
  update(now: number, dt: number): void;
};

/** Everything beyond the courtyard walls: sky, stars, clouds, hills, cypresses and a few far rooftops. */
export function buildOutside(opts: {
  mood: Mood;
  period: DayPeriod;
  textures: Textures;
  props: Material;
  still: boolean;
}): Outside {
  const { mood, period, textures, still } = opts;
  const group = new Group();
  const random = seededRandom(97);

  const dome = new Mesh(
    new SphereGeometry(90, 24, 16),
    new ShaderMaterial({
      vertexShader: SKY_VERTEX,
      fragmentShader: SKY_FRAGMENT,
      side: BackSide,
      depthWrite: false,
      toneMapped: false,
      uniforms: {
        zenith: { value: new Color(mood.zenith) },
        sky: { value: new Color(mood.sky) },
        horizon: { value: new Color(mood.horizon) },
        glow: { value: new Color(mood.glow) },
        glowDir: { value: new Vector3(period === "dawn" ? -0.3 : 0.25, 0.12, -1).normalize() },
        glowStrength: { value: mood.glowStrength },
      },
    }),
  );
  dome.renderOrder = -10;
  dome.frustumCulled = false;
  group.add(dome);

  // Stars come out in three sets that twinkle out of step with each other.
  const starSets: PointsMaterial[] = [];
  if (mood.stars > 0) {
    for (let set = 0; set < 3; set++) {
      const count = 80;
      const positions = new Float32Array(count * 3);
      for (let i = 0; i < count; i++) {
        const a = random() * Math.PI * 2;
        const up = 0.08 + random() * 0.9;
        const flat = Math.sqrt(1 - up * up);
        positions.set([Math.cos(a) * flat * 80, up * 80, Math.sin(a) * flat * 80], i * 3);
      }
      const geometry = new BufferGeometry();
      geometry.setAttribute("position", new BufferAttribute(positions, 3));
      const material = new PointsMaterial({
        map: textures.glow,
        color: 0xffffff,
        size: set === 0 ? 5 : 3.4,
        sizeAttenuation: false,
        transparent: true,
        opacity: mood.stars,
        blending: AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
      });
      const stars = new Points(geometry, material);
      stars.renderOrder = -9;
      stars.frustumCulled = false;
      starSets.push(material);
      group.add(stars);
    }
  }

  const lightInSky = (
    map: typeof textures.glow,
    color: number,
    from: [number, number, number],
    size: number,
    opacity: number,
  ) => {
    const sprite = new Sprite(
      new SpriteMaterial({
        map,
        color,
        transparent: true,
        opacity,
        depthWrite: false,
        toneMapped: false,
        blending: map === textures.moon ? undefined : AdditiveBlending,
      }),
    );
    sprite.position
      .set(...from)
      .normalize()
      .multiplyScalar(78);
    sprite.scale.set(size, size, 1);
    sprite.renderOrder = -8;
    group.add(sprite);
  };
  if (period === "night") {
    lightInSky(textures.glow, 0x9fb6e8, [0.34, 0.5, -1], 34, 0.35);
    lightInSky(textures.moon, 0xffffff, [0.34, 0.5, -1], 8, 1);
  } else if (period === "dawn" || period === "dusk") {
    // A low sun, placed to sit in the window as you first look at the courtyard.
    const from: [number, number, number] = period === "dawn" ? [-0.085, 0.085, -1] : [0.02, 0.09, -1];
    lightInSky(textures.glow, period === "dawn" ? 0xffd9a0 : 0xffb070, from, 30, 0.9);
    lightInSky(textures.glow, 0xfff3d6, from, 9, 1);
  }

  // Clouds drift slowly round the sky.
  const clouds = new Group();
  if (mood.cloudOpacity > 0) {
    for (let i = 0; i < 7; i++) {
      const sprite = new Sprite(
        new SpriteMaterial({
          map: textures.cloud,
          color: mood.cloud,
          transparent: true,
          opacity: mood.cloudOpacity * (0.6 + random() * 0.4),
          depthWrite: false,
          toneMapped: false,
        }),
      );
      const a = (i / 7) * Math.PI * 2 + random() * 0.5;
      const up = 0.2 + random() * 0.42;
      const flat = Math.sqrt(1 - up * up);
      sprite.position.set(Math.cos(a) * flat * 70, up * 70, Math.sin(a) * flat * 70);
      const size = 20 + random() * 16;
      sprite.scale.set(size, size * 0.5, 1);
      sprite.renderOrder = -7;
      clouds.add(sprite);
    }
    group.add(clouds);
  }

  const flat = (geometry: BufferGeometry, color: number) => {
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ color, side: DoubleSide, toneMapped: false }));
    group.add(mesh);
    return mesh;
  };
  flat(ridge(64, 2.6, 6.4, 3), mood.hillFar);
  flat(ridge(40, 1.5, 3.3, 8), mood.hillNear);
  const land = flat(new CircleGeometry(70, 32), mood.land);
  land.rotation.x = -Math.PI / 2;
  land.position.y = -0.06;

  // Cypresses standing behind the walls, and a few limestone houses on the near hill.
  const kit = new Kit();
  const cypress = (x: number, z: number, h: number) => {
    const r = 0.5 + random() * 0.28;
    const cone = new ConeGeometry(r, h, 7, 3);
    kit.add(cone, random() > 0.5 ? mood.cypress : new Color(mood.cypress).offsetHSL(0, 0, 0.03), {
      at: [x, h / 2 + 0.3, z],
      turn: [0, random() * 3, 0],
    });
    kit.cyl(0.09, 0.11, 0.6, C.woodDark, { at: [x, 0.3, z] }, 6);
  };
  for (const [x, z, h] of [
    [-5.4, -6.2, 8.6],
    [-3.6, -7.4, 9.8],
    [-2.3, -5.6, 7.4],
    [2.2, -6.6, 9.2],
    [3.5, -5.4, 7.8],
    [5.2, -7.2, 10.2],
    [6.6, -4.4, 8.4],
    [-7.2, -3.2, 9.4],
    [-6.4, 1.6, 10.4],
    [6.8, 2.2, 10.8],
  ] as const) {
    cypress(x, z, h);
  }
  const homeLights: number[] = [];
  for (const [x, z, w, h, domed] of [
    [-3.2, -24, 3.2, 2.5, false],
    [0.4, -27, 3.8, 3.1, true],
    [3.8, -23, 2.8, 2.3, false],
    [-0.9, -21.5, 2.4, 1.9, false],
    [2.2, -30, 4.4, 3.4, false],
    [-5.6, -28, 3.4, 2.8, true],
  ] as const) {
    kit.box(w, h, w * 0.9, random() > 0.5 ? C.wall : C.wallShade, { at: [x, h / 2, z] });
    if (domed) kit.ball(w * 0.3, C.linen, { at: [x, h, z], scale: [1, 0.8, 1] }, 8);
    homeLights.push(x - w * 0.2, h * 0.55, z + w * 0.46, x + w * 0.22, h * 0.6, z + w * 0.46);
  }
  group.add(kit.mesh(opts.props));

  if (mood.lamps > 0.5) {
    const geometry = new BufferGeometry();
    geometry.setAttribute("position", new BufferAttribute(new Float32Array(homeLights), 3));
    const windows = new Points(
      geometry,
      new PointsMaterial({
        map: textures.glow,
        color: C.lamp,
        size: 5,
        sizeAttenuation: false,
        transparent: true,
        depthWrite: false,
        blending: AdditiveBlending,
        toneMapped: false,
      }),
    );
    group.add(windows);
  }

  return {
    group,
    update(now, dt) {
      if (still) return;
      clouds.rotation.y += dt * 0.0045;
      starSets.forEach((material, i) => {
        material.opacity = mood.stars * (0.62 + 0.38 * Math.sin(now * (0.9 + i * 0.37) + i * 2.1));
      });
    },
  };
}
