import {
  DirectionalLight,
  HemisphereLight,
  type Material,
  Mesh,
  MeshBasicMaterial,
  NeutralToneMapping,
  type Object3D,
  PCFShadowMap,
  PerspectiveCamera,
  PointLight,
  Scene,
  type Texture,
  Vector3,
  WebGLRenderer,
} from "three";
import { buildCourtyard, courtyardMaterials, ROOM, SPOTS, tapBox } from "./courtyard";
import { buildLife } from "./life";
import { buildOutside } from "./outside";
import { C, MOODS } from "./palette";
import { buildPhotoWall } from "./photos";
import { Rig } from "./rig";
import { paintTextures } from "./textures";
import { TreeView } from "./tree";
import type { SceneEvents, SceneHandle, SceneInput } from "./types";
import { vesselMaterials, VesselView } from "./vessel";

/**
 * How hard the scene works, from richest to plainest. It steps down by itself when frames run slow,
 * so an older phone gets a calmer picture instead of a stuttering one.
 */
const TIERS = [
  { pixels: 2, shadows: true, ambient: true },
  { pixels: 1.5, shadows: true, ambient: true },
  { pixels: 1.1, shadows: false, ambient: true },
  { pixels: 1, shadows: false, ambient: false },
];

const SHELF_SCALE = 0.4;

/** What browsers call a renderer that draws on the processor because there is no graphics chip to use. */
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render/i;

/**
 * Without a graphics chip the courtyard draws a couple of frames a second and keeps the processor busy
 * doing it, which slows the whole app down. Those devices are better served by the drawn courtyard.
 */
function drawsInSoftware(gl: WebGLRenderingContext | WebGL2RenderingContext): boolean {
  const info = gl.getExtension("WEBGL_debug_renderer_info");
  const name = (info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)) || gl.getParameter(gl.RENDERER);
  return SOFTWARE_RENDERER.test(String(name ?? ""));
}

export function createHomeScene(
  canvas: HTMLCanvasElement,
  input: SceneInput,
  events: SceneEvents,
  opts: { reducedMotion: boolean },
): SceneHandle {
  const still = opts.reducedMotion;
  const mood = MOODS[input.period];

  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: "high-performance" });
  if (drawsInSoftware(renderer.getContext())) {
    renderer.forceContextLoss();
    renderer.dispose();
    throw new Error("WebGL is only available in software here");
  }
  renderer.toneMapping = NeutralToneMapping;
  renderer.toneMappingExposure = mood.exposure;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const scene = new Scene();
  const camera = new PerspectiveCamera(68, 1, 0.1, 220);
  const textures = paintTextures();
  const materials = courtyardMaterials(textures, mood.lamps);
  const pottery = vesselMaterials(textures.clay, textures.glow);
  const unseen = new MeshBasicMaterial({ visible: false });
  const hits: Mesh[] = [];

  // --- Light ---------------------------------------------------------------------------------
  scene.add(new HemisphereLight(mood.ambientSky, mood.ambientGround, mood.ambientPower));
  const sun = new DirectionalLight(mood.sun, mood.sunPower);
  const aim = new Vector3(0, 0.8, 0.6);
  sun.position.copy(aim).addScaledVector(new Vector3(...mood.sunFrom).normalize(), 14);
  sun.target.position.copy(aim);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  sun.shadow.camera.left = sun.shadow.camera.bottom = -4.8;
  sun.shadow.camera.right = sun.shadow.camera.top = 4.8;
  sun.shadow.camera.near = 2;
  sun.shadow.camera.far = 30;
  sun.shadow.bias = -0.0005;
  sun.shadow.normalBias = 0.03;
  sun.shadow.radius = 2.5;
  scene.add(sun, sun.target);

  const [px, py, pz] = SPOTS.plinth;
  const vesselLight = new PointLight(C.goldBright, 0, 4.5, 2);
  vesselLight.position.set(px, py + 0.34, pz);
  const lampLight = new PointLight(C.lamp, 0, 10, 2);
  lampLight.position.set(SPOTS.hangingLantern[0], SPOTS.hangingLantern[1] - 0.1, SPOTS.hangingLantern[2]);
  const candleLight = new PointLight(C.flame, 0, 4.5, 2);
  candleLight.position.set(-0.27, SPOTS.window.sill + 0.34, ROOM.back - 0.05);
  scene.add(vesselLight, lampLight, candleLight);

  // --- The place ---------------------------------------------------------------------------
  const outside = buildOutside({ mood, period: input.period, textures, props: materials.props, still });
  const courtyard = buildCourtyard({ materials, child: input.child });
  const life = buildLife({
    mood,
    period: input.period,
    textures,
    materials,
    candlesLit: input.candlesLit,
    attention: input.attention,
    still,
  });
  scene.add(outside.group, courtyard.group, life.group);

  // --- The vessel on the plinth, and the mended ones on the shelf ---------------------------
  const vessel = input.vessel
    ? new VesselView({
        shape: input.vessel.shape,
        seed: input.vessel.id,
        mended: input.vessel.mended,
        landing: still ? null : input.landing,
        materials: pottery,
        glow: 0.3 + mood.vesselLight * 0.45,
        still,
      })
    : null;
  if (vessel) {
    vessel.group.position.set(px, py, pz);
    scene.add(vessel.group);
  }
  hits.push(tapBox(unseen, [0.95, py + 1.0, 0.95], [px, (py + 1.0) / 2, pz], { station: "vessel" }));

  const [sx, sy, sz] = SPOTS.shelf;
  const shelf = input.shelf.slice(0, 3).map((v, i, all) => {
    const view = new VesselView({
      shape: v.shape,
      seed: v.id,
      mended: 18,
      materials: pottery,
      compact: true,
      glow: 0.16 + mood.vesselLight * 0.3,
      still,
    });
    view.group.scale.setScalar(SHELF_SCALE);
    view.group.position.set(sx + (i - (all.length - 1) / 2) * 0.33, sy, sz);
    // Each is turned a different way, as if set down by hand.
    view.group.rotation.y = i * 2.1 + 0.4;
    scene.add(view.group);
    return view;
  });
  hits.push(tapBox(unseen, [SPOTS.shelfWidth + 0.3, 0.75, 0.5], [sx, sy + 0.12, sz + 0.05], { station: "shelf" }));

  // --- Her tree ----------------------------------------------------------------------------
  const tree = new TreeView({ ...input.tree, wood: materials.props, foliage: materials.foliage, still });
  // The limbs are plain geometry with no colours of their own, so give them a bark-coloured material.
  const bark = materials.foliage.clone();
  bark.color.set(C.woodDark);
  (tree.group.children[0] as Mesh).material = bark;
  const [tx, ty, tz] = SPOTS.tree;
  tree.group.position.set(tx, ty, tz);
  scene.add(tree.group);
  const treeTop = ty + tree.height;
  hits.push(tapBox(unseen, [1.05, treeTop + 0.2, 1.05], [tx, (treeTop + 0.2) / 2, tz], { station: "tree" }));

  // --- Photos ------------------------------------------------------------------------------
  let dirty = true;
  const photoWall = buildPhotoWall({
    photos: input.photos,
    props: materials.props,
    hit: unseen,
    onLoad: () => {
      dirty = true;
    },
  });
  scene.add(photoWall.group);
  hits.push(...photoWall.hits);

  // --- Camera ------------------------------------------------------------------------------
  let busyUntil = 0;
  const wake = () => {
    busyUntil = performance.now() + 1200;
  };
  const rig = new Rig(camera, canvas, hits, events, { reduced: still, treeTop, wake });

  let tier = 0;
  let width = 0;
  let height = 0;
  const inset = { top: 0, bottom: 0, shift: 0, target: 0 };

  const applyTier = () => {
    const t = TIERS[tier];
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, t.pixels));
    sun.castShadow = t.shadows;
    if (width > 0) renderer.setSize(width, height, false);
    dirty = true;
  };

  const resize = () => {
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    if (w === 0 || h === 0 || (w === width && h === height)) return;
    width = w;
    height = h;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // A tall phone screen wants a wide lens; a broad one would stretch the edges with it.
    const narrow = Math.max(0, Math.min(1, (1.3 - camera.aspect) / 0.6));
    camera.fov = 58 + 10 * narrow;
    camera.updateProjectionMatrix();
    rig.reframe();
    dirty = true;
  };
  const observer = new ResizeObserver(resize);
  observer.observe(canvas);
  applyTier();
  resize();

  // --- The loop ----------------------------------------------------------------------------
  let frameId = 0;
  let running = false;
  let lost = false;
  let lostTimer: ReturnType<typeof setTimeout> | null = null;
  let lastTick = 0;
  let lastDraw = 0;
  let clock = 0;
  let first = true;
  let landed = input.landing === null || still || !vessel;
  let wasFull = false;
  const samples: number[] = [];
  let settleFrames = 0;

  const draw = (dt: number) => {
    clock += dt;
    rig.update(dt, clock);
    const ambient = TIERS[tier].ambient;
    if (ambient || first) {
      outside.update(clock, dt);
      life.update(clock, dt);
      tree.update(clock);
      for (const v of shelf) v.update(clock, dt);
    }
    // The piece in flight always gets to land, even on the plainest tier.
    vessel?.update(clock, dt);
    vesselLight.intensity = (vessel?.light ?? 0) * mood.vesselLight * 2.2;
    lampLight.intensity = life.lampGlow * 4.2;
    candleLight.intensity = life.candleGlow * 1.5;

    // Centre the view between the header and the sheet, easing when the sheet moves. When little
    // of the screen is left clear, lean down a touch more so the vessel stays in it.
    const clear = height > 0 ? 1 - (inset.top + inset.bottom) / height : 1;
    const crowded = rig.station === "overview" ? Math.max(0, Math.min(1, (0.68 - clear) / 0.26)) : 0;
    inset.target = (inset.bottom - inset.top) / 2 + crowded * height * 0.06;
    if (Math.abs(inset.target - inset.shift) > 0.5) {
      inset.shift += (inset.target - inset.shift) * (still ? 1 : 1 - Math.exp(-dt * 7));
      dirty = true;
    } else inset.shift = inset.target;
    if (width > 0) camera.setViewOffset(width, height, 0, inset.shift, width, height);

    renderer.render(scene, camera);
    dirty = false;
    if (first) {
      first = false;
      events.onReady();
      if (!landed) {
        vessel?.land(clock + 0.9, () => {
          landed = true;
          events.onLanded();
        });
      }
    }
  };

  /** Steps the quality down when frames are taking too long. */
  const judge = (elapsed: number) => {
    if (settleFrames < 10) {
      settleFrames++;
      return;
    }
    samples.push(elapsed);
    if (samples.length < 24) return;
    const sorted = [...samples].sort((a, b) => a - b);
    const median = sorted[sorted.length >> 1];
    samples.length = 0;
    if (tier >= TIERS.length - 1) return;
    // A steady 30 frames a second is often the phone saving power, not struggling, so leave that be.
    if (median > 120) tier = TIERS.length - 1;
    else if (median > 42) tier += 1;
    else return;
    settleFrames = 0;
    applyTier();
  };

  const loop = (time: number) => {
    frameId = requestAnimationFrame(loop);
    const tick = time - lastTick;
    lastTick = time;
    const ambient = TIERS[tier].ambient && !still;
    const busy =
      rig.moving || time < busyUntil || !landed || first || dirty || Math.abs(inset.target - inset.shift) > 0.5;
    if (!busy) {
      wasFull = false;
      // Nothing is asking for attention: let the room idle at about thirty frames a second, or rest entirely.
      if (!ambient || time - lastDraw < 31) return;
    } else {
      // Long gaps are the browser holding the page back, not the scene being slow.
      if (wasFull && tick < 250) judge(tick);
      wasFull = true;
    }
    const dt = Math.min((time - lastDraw) / 1000, 0.1);
    lastDraw = time;
    draw(dt);
  };

  const start = () => {
    if (running || lost) return;
    running = true;
    lastTick = lastDraw = performance.now();
    wasFull = false;
    // Measure the first second and a half at full pace, so a slow device is found out early.
    busyUntil = lastTick + 1500;
    frameId = requestAnimationFrame(loop);
  };
  const stop = () => {
    running = false;
    cancelAnimationFrame(frameId);
  };

  const onVisibility = () => {
    if (document.hidden) stop();
    else if (wanted) start();
  };
  const onLost = (e: Event) => {
    e.preventDefault();
    lost = true;
    stop();
    lostTimer = setTimeout(() => events.onLost(), 4000);
  };
  const onRestored = () => {
    if (lostTimer) clearTimeout(lostTimer);
    lost = false;
    dirty = true;
    if (wanted && !document.hidden) start();
  };
  let wanted = true;
  document.addEventListener("visibilitychange", onVisibility);
  canvas.addEventListener("webglcontextlost", onLost);
  canvas.addEventListener("webglcontextrestored", onRestored);
  if (!document.hidden) start();

  return {
    goTo(station) {
      rig.goTo(station, false);
    },
    setInsets(top, bottom) {
      inset.top = top;
      inset.bottom = bottom;
      wake();
    },
    pause() {
      wanted = false;
      stop();
    },
    resume() {
      wanted = true;
      resize();
      if (!document.hidden) start();
    },
    dispose() {
      wanted = false;
      stop();
      if (lostTimer) clearTimeout(lostTimer);
      observer.disconnect();
      document.removeEventListener("visibilitychange", onVisibility);
      canvas.removeEventListener("webglcontextlost", onLost);
      canvas.removeEventListener("webglcontextrestored", onRestored);
      rig.dispose();
      photoWall.dispose();
      const seen = new Set<Material>();
      const drop = (object: Object3D) => {
        const mesh = object as Mesh;
        mesh.geometry?.dispose();
        const used = Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [];
        for (const material of used) {
          if (seen.has(material)) continue;
          seen.add(material);
          material.dispose();
        }
      };
      scene.traverse(drop);
      for (const hit of hits) drop(hit);
      for (const material of [...Object.values(pottery), ...Object.values(materials), unseen]) material.dispose();
      for (const texture of Object.values(textures) as Texture[]) texture.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
