import {
  Group,
  type Material,
  Mesh,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  SRGBColorSpace,
  type Texture,
  TextureLoader,
  Vector3,
} from "three";
import { seededRandom } from "@/lib/game/selection";
import { SPOTS, tapBox } from "./courtyard";
import { Kit } from "./kit";
import { C } from "./palette";
import { MAX_PHOTOS, type ScenePhoto } from "./types";

/** Where frames hang: [across, height, widest, tallest]. "Across" runs left to right as you face the wall. */
const SLOTS: [number, number, number, number][] = [
  [0, 1.72, 0.66, 0.58],
  [-0.64, 1.97, 0.38, 0.42],
  [0.64, 1.93, 0.38, 0.44],
  [-0.63, 1.45, 0.38, 0.4],
  [0.64, 1.41, 0.38, 0.4],
  [0.02, 2.31, 0.4, 0.33],
];

const FRAMES = [C.woodDark, C.brass, C.wood, C.door, C.woodLight, C.iron];
const BORDER = 0.032;
const MAT = 0.026;
const DEPTH = 0.03;

const X_AXIS = new Vector3(1, 0, 0);
const Y_AXIS = new Vector3(0, 1, 0);

export type PhotoWall = {
  group: Group;
  hits: Mesh[];
  /** Stops any photos still on their way from being shown after the scene has gone. */
  dispose(): void;
};

/**
 * The newest photos from the album, framed on the wall above the console.
 * With no photos yet, a few empty frames hang there, waiting.
 */
export function buildPhotoWall(opts: {
  photos: ScenePhoto[];
  props: Material;
  hit: Material;
  /** Called when a photo arrives, so a paused scene can draw it. */
  onLoad(): void;
}): PhotoWall {
  const group = new Group();
  const hits: Mesh[] = [];
  const textures: Texture[] = [];
  let gone = false;
  const random = seededRandom(1907);
  const [wallX, , wallZ] = SPOTS.gallery;
  const kit = new Kit();
  const loader = new TextureLoader();

  const empty = opts.photos.length === 0;
  const hung: (ScenePhoto | null)[] = empty ? [null, null, null] : opts.photos.slice(0, MAX_PHOTOS);
  const slots = empty ? [SLOTS[0], SLOTS[1], SLOTS[4]] : SLOTS;

  hung.forEach((photo, i) => {
    const [across, y, maxW, maxH] = slots[i];
    const aspect = photo ? photo.width / photo.height : i === 0 ? 1.25 : 0.8;
    const w = Math.min(maxW, maxH * aspect);
    const h = w / aspect;
    const z = wallZ - across;
    // Nothing hangs perfectly straight.
    const tilt = (random() - 0.5) * 0.05;
    const outerW = w + (BORDER + MAT) * 2;
    const outerH = h + (BORDER + MAT) * 2;
    kit.box(
      DEPTH,
      outerH,
      outerW,
      FRAMES[i % FRAMES.length],
      { at: [wallX + DEPTH / 2, y, z], turn: [tilt, 0, 0] },
      0.006,
    );
    kit.box(0.006, h + MAT * 2, w + MAT * 2, C.cream, { at: [wallX + DEPTH + 0.001, y, z], turn: [tilt, 0, 0] });

    const material = new MeshLambertMaterial({ color: photo ? 0xd9cdb8 : C.linen });
    const print = new Mesh(new PlaneGeometry(w, h), material);
    print.position.set(wallX + DEPTH + 0.0055, y, z);
    print.quaternion.setFromAxisAngle(X_AXIS, tilt).multiply(new Quaternion().setFromAxisAngle(Y_AXIS, Math.PI / 2));
    print.receiveShadow = true;
    group.add(print);

    if (!photo) return;
    hits.push(
      tapBox(opts.hit, [0.14, outerH + 0.06, outerW + 0.06], [wallX + 0.07, y, z], {
        station: "photos",
        photoId: photo.id,
      }),
    );
    loader.load(
      photo.thumb,
      (texture) => {
        if (gone) return texture.dispose();
        texture.colorSpace = SRGBColorSpace;
        texture.anisotropy = 4;
        textures.push(texture);
        material.map = texture;
        // Keep a little of the photo's own light, so it still reads after dark.
        material.emissiveMap = texture;
        material.emissive.set(0xffffff);
        material.emissiveIntensity = 0.14;
        material.color.set(0xffffff);
        material.needsUpdate = true;
        opts.onLoad();
      },
      undefined,
      () => {
        // A photo that fails to load simply stays a blank print.
      },
    );
  });

  const frames = kit.mesh(opts.props);
  frames.castShadow = true;
  frames.receiveShadow = true;
  group.add(frames);

  // The whole wall, console included, counts as the way to the photos.
  hits.push(tapBox(opts.hit, [0.5, 2.5, 2.1], [wallX + 0.25, 1.3, wallZ], { station: "photos" }));

  return {
    group,
    hits,
    dispose() {
      gone = true;
      for (const texture of textures) texture.dispose();
    },
  };
}
